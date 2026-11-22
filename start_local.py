#!/usr/bin/env python3
"""Start Nabu locally. First run creates .venv and installs pinned dependencies.
Never exposes the service to the network or runs database reset commands.
"""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
import venv
import webbrowser
from local_data import database_path, prepare_local_database

ROOT = Path(__file__).resolve().parent
ALLOWED = ('NABU_', 'DEEPL_', 'ELEVENLABS_', 'AWS_')


def load_local_env(path: Path):
    """Minimal literal dotenv reader: no shell evaluation or variable expansion."""
    values = {}
    if not path.exists():
        return values
    for number, raw in enumerate(path.read_text(encoding='utf-8-sig').splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        if '=' not in line:
            raise ValueError(f'{path.name}:{number}: expected NAME=value (value omitted from error).')
        key, value = line.split('=', 1)
        key, value = key.strip(), value.strip()
        if not re.fullmatch(r'[A-Z][A-Z0-9_]*', key) or not (key.startswith(ALLOWED) or key == 'PORT'):
            raise ValueError(f'{path.name}:{number}: unsupported configuration name.')
        if value.startswith(('"', "'")):
            if len(value) < 2 or value[-1] != value[0]:
                raise ValueError(f'{path.name}:{number}: unmatched quote (value omitted from error).')
            value = value[1:-1]
        values[key] = value
    return values


def dependency_fingerprint():
    digest = hashlib.sha256()
    for name in ('requirements.txt', 'requirements-lock.txt'):
        digest.update(name.encode('utf-8') + b'\0' + (ROOT / name).read_bytes() + b'\0')
    return digest.hexdigest()


def bootstrap(argv, *, offline=False):
    executable = ROOT / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    requirements = ROOT / 'requirements.txt'
    constraints = ROOT / 'requirements-lock.txt'
    digest = dependency_fingerprint()
    marker = ROOT / '.venv' / '.nabu-requirements-sha256'
    if offline and (not executable.is_file() or not marker.exists() or marker.read_text().strip() != digest):
        raise RuntimeError('Offline startup needs an already prepared environment for this build. Run Start-Nabu.cmd (Windows) or start-local.sh once with internet, then retry --offline. No user data was changed.')
    if not executable.is_file():
        print('Creating the local Python environment...', flush=True)
        venv.EnvBuilder(with_pip=True).create(ROOT / '.venv')
    if not marker.exists() or marker.read_text().strip() != digest:
        print('Installing Nabu dependencies (internet is needed for this first setup)...', flush=True)
        subprocess.run([str(executable), '-m', 'pip', 'install', '--disable-pip-version-check',
                        '-r', str(requirements), '-c', str(constraints)], check=True)
        marker.write_text(digest)
    return subprocess.call([str(executable), str(ROOT / 'start_local.py'), '--ready', *argv], cwd=ROOT)


def prepare_environment(port=None):
    shell_database = os.environ.get('NABU_DB')
    config = ROOT / '.env.local'
    if not config.exists():
        # Exclusive creation; never replace a user's private configuration.
        fd = os.open(config, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write((ROOT / '.env.local.example').read_text(encoding='utf-8'))
    values = load_local_env(config)
    for key, value in values.items():
        os.environ.setdefault(key, value)
    try:
        actual_port = int(port if port is not None else os.environ.get('PORT', '8000'))
    except (TypeError, ValueError):
        raise ValueError('PORT must be an integer between 1024 and 65535 (configured value omitted).') from None
    if not 1024 <= actual_port <= 65535:
        raise ValueError('Use a port between 1024 and 65535.')
    # Keep every browser request same-origin and local, regardless of shell config.
    origin = f'http://127.0.0.1:{actual_port}'
    os.environ.update(NABU_HOST='127.0.0.1', NABU_ORIGIN=origin, PORT=str(actual_port))
    setting = os.environ.get('NABU_DB')
    # Recognize the previous generated default, without overriding a shell path
    # or any custom filename. Its legacy DB is copied on real startup below.
    if not shell_database and setting == '.data/nabu.sqlite3':
        setting = None
    os.environ['NABU_EXPLICIT_DB'] = 'true' if setting else ''
    database = database_path(ROOT, setting)
    os.environ['NABU_DB'] = str(database.resolve())
    return actual_port, origin, database.resolve()


def open_when_ready(origin, launch_id, install_id):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(30):
        try:
            with opener.open(origin + '/api/health', timeout=1) as response:
                body = json.loads(response.read(65536))
                if (response.status == 200 and body.get('service') == 'nabu'
                        and body.get('instanceId') == launch_id
                        and body.get('installationId') == install_id):
                    webbrowser.open(origin + '/explore')
                    return
        except (OSError, ValueError, TypeError, AttributeError):
            pass
        time.sleep(0.5)


def verify_installation():
    """Check shipped startup essentials without installing or opening user data."""
    required = ('server.py', 'requirements.txt', 'requirements-lock.txt', '.env.local.example',
                'package.json', 'package-lock.json',
                'release.json', 'build_identity.py', 'desktop_diagnostics.py',
                'public/index.html', 'public/nabu-core.js', 'public/lexa.html',
                'public/lexa.js', 'public/capture-demo.html',
                'public/capture-demo.css', 'public/capture-demo.js',
                'public/nabu-diagnostics.html', 'public/nabu-diagnostics.js', 'public/nabu-diagnostics.css')
    if (ROOT / 'BUILD_MANIFEST.json').exists():
        required += ('public/build-info.json', 'build-info.json')
    missing = [name for name in required if not (ROOT / name).is_file()]
    if missing:
        raise RuntimeError('The extracted application is incomplete. Extract the whole consolidated ZIP to a writable folder. Missing: ' + ', '.join(missing))


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, help='Local port; defaults to 8000')
    parser.add_argument('--no-browser', action='store_true', help='Do not open the browser automatically')
    parser.add_argument('--check', action='store_true', help='Check configuration without opening the database or starting the app')
    parser.add_argument('--offline', action='store_true', help='Use prepared dependencies without downloading packages; first setup still needs internet')
    parser.add_argument('--ready', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if sys.version_info < (3, 11):
        parser.error('Python 3.11 or newer is required.')
    os.chdir(ROOT)
    verify_installation()
    if not args.ready:
        return bootstrap(argv, offline=args.offline)
    port, origin, database = prepare_environment(args.port)
    for module in ('fastapi', 'uvicorn', 'httpx'):
        if importlib.util.find_spec(module) is None:
            (ROOT / '.venv' / '.nabu-requirements-sha256').unlink(missing_ok=True)
            raise RuntimeError('Dependencies are missing. Run start_local.py without --ready or --offline while online to repair the prepared environment. User data is unchanged.')
    from build_identity import runtime_identity, installation_id
    identity = runtime_identity(ROOT)
    install_id = installation_id(ROOT)
    if not all(isinstance(identity.get(key), str) and identity[key] for key in ('applicationVersion', 'channel', 'buildId')):
        raise RuntimeError('Build identity could not be read. Re-extract the complete application package, preserving .data and .env.local; do not replace private data.')
    print('\nNabu ' + identity['applicationVersion'] + ' - local application (' + identity['channel'] + ')', flush=True)
    print('Build: ' + identity['buildId'] + '\nInstallation: ' + install_id + '\nApplication folder: ' + str(ROOT), flush=True)
    print('Build integrity: ' + identity.get('integrityStatus', 'unavailable') + '. See About / diagnostics for exact source and acceptance status.', flush=True)
    print(f'Open: {origin}/explore\nDatabase: {database}\nPrivate configuration: .env.local', flush=True)
    print('DeepL: ' + ('key configured (not validated)' if os.environ.get('DEEPL_API_KEY') else 'off; built-in bank works without a key'))
    print('Cloud speech: ' + ('key configured (not validated)' if os.environ.get('ELEVENLABS_API_KEY') else 'off; device voices can be selected in Settings'))
    print('Keep the same browser profile and exact origin when returning. A new port, localhost, and 127.0.0.1 have separate browser storage.', flush=True)
    if args.check:
        print('Configuration OK. No database was created or modified.')
        return 0
    # A bind-only preflight mistakes sockets in TIME_WAIT for active servers.
    # Probe for an actual listener; uvicorn remains responsible for the bind.
    try:
        probe = socket.create_connection(('127.0.0.1', port), timeout=0.4)
    except OSError:
        pass
    else:
        probe.close()
        raise RuntimeError(f'Port {port} is in use. Stop the existing process or choose an unused port with --port (1024–65535). Changing the origin does not move browser-only work; preserve the old profile and origin. No existing process was stopped.')
    print('Keep this terminal open. Press Ctrl+C to stop.\n', flush=True)
    launch_id = uuid.uuid4().hex
    os.environ['NABU_LAUNCH_ID'] = launch_id
    # Explicit paths are never migrated. The default survives ZIP/folder updates.
    if not os.environ.get('NABU_EXPLICIT_DB'):
        prepare_local_database(ROOT, database)
    import uvicorn
    from server import app
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(origin, launch_id, install_id), daemon=True).start()
    uvicorn.run(app, host='127.0.0.1', port=port, proxy_headers=False)
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(0)
    except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
        # Do not dump configuration or provider credentials in diagnostics.
        print(f'Nabu could not start: {error}', file=sys.stderr)
        raise SystemExit(1)
