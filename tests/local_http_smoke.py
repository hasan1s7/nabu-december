"""Actual local launcher/loopback HTTP/SQLite acceptance on disposable data.

This is not a browser, Windows installation, or live-provider acceptance test.
Run after assets and build identity are regenerated:
    python tests/local_http_smoke.py --output NEW_RESULTS.json
"""
from contextlib import ExitStack
from copy import deepcopy
from datetime import datetime, timezone
import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import platform
import re
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import uuid

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.backup_database import backup
from backup_service import restore
from build_identity import installation_id, release_config, runtime_identity


def digest(value):
    return hashlib.sha256(value).hexdigest()


def valid(response, expected=200):
    # Never echo authentication responses, credentials, or private fixture text.
    assert response.status_code == expected, (
        f'{response.request.method} {response.request.url.path}: '
        f'expected HTTP {expected}, received {response.status_code}')
    return response.json()


def wait_until(predicate, label, seconds=8):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(.05)
    raise TimeoutError(label)


def fixture_environment(database):
    # Child settings cannot inherit a live provider, invitation, backup, origin,
    # or database from the parent shell or replace these through .env.local.
    environment = {k: v for k, v in os.environ.items()
                   if not k.startswith(('NABU_', 'DEEPL_', 'ELEVENLABS_', 'AWS_')) and k != 'PORT'}
    environment.update(
        NABU_DB=str(database), NABU_BACKUP_ENABLED='false', NABU_BACKUP_BUCKET='',
        NABU_BACKUP_KEY='', NABU_BACKUP_DIR=str(database.parent / 'backups'),
        NABU_INVITE_CODE='', NABU_LEXA_ENABLED='true', NABU_LEXA_PROVIDER='disabled',
        NABU_LEXA_ANTHROPIC_API_KEY='', NABU_LEXA_MODEL='', NABU_LEXA_ALLOWED_MODELS='',
        NABU_LEXA_DEMO_WORKER='0', DEEPL_API_KEY='', ELEVENLABS_API_KEY='',
        NABU_COOKIE_SECURE='false', PYTHONUNBUFFERED='1')
    return environment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path,
                        default=ROOT / 'docs/desktop-foundations/http-integration-results.json')
    args = parser.parse_args()
    output = args.output.resolve()
    logfile = output.with_suffix('.log')
    if output.exists() or logfile.exists():
        parser.error('Choose a new output path; prior integration evidence is not overwritten.')
    output.parent.mkdir(parents=True, exist_ok=True)
    checks, progress, operations = [], [], []
    phase = 'initial-identity'
    before = runtime_identity(ROOT)
    config = release_config(ROOT)
    receipt = {
        'schemaVersion': 1, 'generatedAt': datetime.now(timezone.utc).isoformat(),
        'status': 'running', 'command': [sys.executable, 'tests/local_http_smoke.py', '--output', str(output)],
        'environment': {'os': platform.system(), 'platform': platform.platform(),
                        'python': platform.python_version()},
        'sourceBefore': before, 'checks': checks, 'operations': operations,
        'scope': 'Actual local launcher, loopback HTTP, cookies and SQLite on a disposable copy of the inventoried desktop source.',
        'packageRecoveryBoundary': 'Source files are copied from the verified inventory; this is not recovery of a final delivered ZIP.',
        'synthetic': True, 'realBrowserVerified': False, 'windowsInstallationVerified': False,
        'nativeClientVerified': False, 'humanLearningEvidence': False,
        'providerMode': 'disabled', 'externalProviderCalls': 0,
        'pendingClientSimulation': 'A command JSON file survives server restart; this does not exercise browser storage.',
    }
    server_log = ''
    secrets = []
    temporary_path = None
    staged_root = None

    def check(label, ok=True):
        nonlocal phase
        phase = label
        if not ok:
            raise AssertionError(label)
        checks.append(label)
        progress.append('PASS ' + label)
        print('PASS', label, flush=True)

    def observe(response):
        operations.append({'method': response.request.method, 'path': response.request.url.path,
                           'status': response.status_code})

    try:
        check('Source identity matches the generated manifests before HTTP acceptance',
              before.get('integrityStatus') == 'matched')
        with tempfile.TemporaryDirectory(prefix='nabu-http-foundations-') as directory, ExitStack() as stack:
            temporary_path = directory
            db = Path(directory) / 'fixture.sqlite3'
            # A unique installed-copy ID prevents a port-reuse race from ever
            # directing synthetic account writes to another running installation.
            # The original application configuration is neither read nor changed.
            staged_root = Path(directory) / 'application'
            manifest = json.loads((ROOT / 'BUILD_MANIFEST.json').read_text(encoding='utf-8'))
            for name in [*manifest['files'], 'BUILD_MANIFEST.json', 'public/build-info.json', 'build-info.json']:
                destination = staged_root / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(ROOT / name, destination)
            staged_identity = runtime_identity(staged_root)
            check('A disposable source copy preserves every inventoried byte and declares archive provenance',
                  staged_identity['integrityStatus'] == 'matched'
                  and staged_identity['sourceFingerprint'] == before['sourceFingerprint']
                  and staged_identity['provenance'] == 'manifest-declared-archive')
            receipt['stagedIdentity'] = staged_identity
            with socket.socket() as reservation:
                reservation.bind(('127.0.0.1', 0))
                port = reservation.getsockname()[1]
            origin = f'http://127.0.0.1:{port}'
            env = fixture_environment(db)
            server_log_path = Path(directory) / 'server.log'
            stream = stack.enter_context(server_log_path.open('w', encoding='utf-8'))
            proc = None

            def start():
                nonlocal proc, phase
                phase = 'launcher-startup'
                proc = subprocess.Popen(
                    [sys.executable, str(staged_root / 'start_local.py'), '--ready', '--no-browser', '--port', str(port)],
                    cwd=staged_root, env=env, stdout=stream, stderr=subprocess.STDOUT)
                for _ in range(120):
                    try:
                        response = httpx.get(origin + '/api/health', timeout=1, trust_env=False)
                        if response.status_code == 200:
                            health = response.json()
                            if health.get('service') == 'nabu' and health.get('installationId') == installation_id(staged_root):
                                return health
                    except (httpx.HTTPError, ValueError):
                        pass
                    if proc.poll() is not None:
                        raise RuntimeError('Local launcher exited before the expected installation became ready.')
                    time.sleep(.1)
                raise TimeoutError('Expected local application did not become ready.')

            def stop():
                if proc and proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait(timeout=5)

            def client():
                return stack.enter_context(httpx.Client(
                    base_url=origin, headers={'Origin': origin}, trust_env=False, timeout=10,
                    event_hooks={'response': [observe]}))

            def db_receipt(request_id, owner):
                with sqlite3.connect(db) as connection:
                    row = connection.execute('SELECT result FROM lexa_commands WHERE owner_user_id=? AND request_id=?',
                                             (owner, request_id)).fetchone()
                    return json.loads(row[0]) if row else None

            try:
                first_health = start()
                a, b, anonymous = client(), client(), client()
                health = valid(a.get('/api/health'))
                check('Launcher health identifies canonical version, exact build, installation and process',
                      health['version'] == config['version']
                      and health['build']['buildId'] == before['buildId']
                      and health['build']['sourceFingerprint'] == before['sourceFingerprint']
                      and health['build']['integrityStatus'] == 'matched'
                      and health['installationId'] == installation_id(staged_root)
                      and health['instanceId'] == first_health['instanceId']
                      and bool(re.fullmatch(r'[0-9a-f]{32}', health['instanceId'])))
                front = valid(a.get('/build-info.json'))
                diagnostic_response = a.get('/api/diagnostics')
                diagnostics = valid(diagnostic_response)
                check('Frontend, health and fresh diagnostics report one matching build without accepting Desktop Alpha',
                      front['buildId'] == health['build']['buildId'] == diagnostics['build']['buildId']
                      and front['sourceFingerprint'] == diagnostics['build']['sourceFingerprint']
                      and diagnostics['build']['integrityStatus'] == 'matched'
                      and diagnostics['installationId'] == health['installationId']
                      and diagnostics['instanceId'] == health['instanceId']
                      and diagnostics['databaseSchemaVersion'] == config['schemaVersions']['sqliteUserVersion']
                      and diagnostics['productMode'] is None
                      and not diagnostics['desktopAlphaAccepted'] and not diagnostics['windowsAcceptance']
                      and 'no-store' in diagnostic_response.headers.get('cache-control', ''))
                check('All external provider capabilities are disabled and backup status is explicit',
                      all(not value['configured'] for value in diagnostics['providers'].values())
                      and diagnostics['backup']['enabled'] is False)

                html = a.get('/')
                check('HTTP serves the exact generated standalone document with strict CSP',
                      html.status_code == 200 and digest(html.content) == digest((ROOT / 'public/index.html').read_bytes())
                      and 'Content-Security-Policy' in html.headers
                      and "script-src-attr 'none'" in html.headers['Content-Security-Policy'])
                match = re.search(r'data-nabu-build="([^"]+)"', html.text)
                assert match, 'The served shell has no build marker.'
                marker = match[1]
                runtime = re.search(r'<script id="nabu-application">([\s\S]*?)</script>', html.text).group(1)
                startup = re.search(r'<script id="nabu-startup-guard">([\s\S]*?)</script>', html.text).group(1)
                css = re.search(r'<style>([\s\S]*?)</style>', html.text).group(1)
                # Match the builder's text-mode newline normalization; the
                # separate byte checks still require exact shipped file bytes.
                runtime, startup, css = (part.replace('\r\n', '\n') for part in (runtime, startup, css))
                template = (ROOT / 'tools/index.template.html').read_text(encoding='utf-8')
                expected_marker = ('nabu-pages-' + config['version'] + '-' + config['channel'] + '-'
                                   + digest((template + '\0' + runtime + '\0' + startup + '\0' + css).encode())[:12])
                worker = a.get('/nabu-sw.js')
                check('Template version, channel and content hash agree with the served shell and service worker',
                      marker == expected_marker and '__NABU_VERSION__' not in html.text
                      and worker.status_code == 200 and "const BUILD = '" + marker + "';" in worker.text)
                receipt['shellBuildMarker'] = marker
                assets = ['/lexa', '/lexa.js', '/capture-demo.html', '/capture-demo.js', '/capture-demo.css',
                          '/nabu-diagnostics.html', '/nabu-diagnostics.js', '/nabu-diagnostics.css']
                for path in assets:
                    response = a.get(path)
                    source = 'lexa.html' if path == '/lexa' else path.lstrip('/')
                    assert response.status_code == 200 and digest(response.content) == digest((ROOT / 'public' / source).read_bytes()), 'Advertised asset is missing or stale: ' + path
                check('Lexa, Capture and diagnostics assets are served with the expected bytes')
                check('Private configuration, code and database paths are not served',
                      all(a.get(path).status_code == 404 for path in
                          ['/.env.local', '/server.py', '/.data/nabu.sqlite3', '/translation_memory.py', '/BUILD_MANIFEST.json']))

                password = 'Disposable HTTP password 123!'
                aa = valid(a.post('/api/register', json={'handle': 'alphatest', 'password': password}), 201)
                a.headers.update({'X-CSRF-Token': aa['csrf'], 'X-Nabu-Account': aa['user']['id']})
                bb = valid(b.post('/api/register', json={'handle': 'betatest', 'password': password}), 201)
                b.headers.update({'X-CSRF-Token': bb['csrf'], 'X-Nabu-Account': bb['user']['id']})
                secrets.extend([password, aa['csrf'], bb['csrf'], aa['recoveryCode'], bb['recoveryCode'],
                                aa['user']['id'], bb['user']['id'], 'alphatest', 'betatest'])
                check('Real HTTP cookies bind two isolated accounts with empty new libraries',
                      bool(a.cookies) and bool(b.cookies) and aa['user']['id'] != bb['user']['id']
                      and valid(a.get('/api/lexa/state'))['state']['texts'] == []
                      and valid(b.get('/api/lexa/state'))['state']['texts'] == [])
                valid(a.post('/api/logout', json={}))
                check('Logout clears the HTTP account session', valid(a.get('/api/session'))['user'] is None)
                logged = valid(a.post('/api/login', json={'handle': 'alphatest', 'password': password}))
                a.headers.update({'X-CSRF-Token': logged['csrf'], 'X-Nabu-Account': logged['user']['id']})
                secrets.append(logged['csrf'])
                check('Relogin restores the same account with a current CSRF token', logged['user']['id'] == aa['user']['id'])

                now = int(time.time() * 1000)
                note = 'SYNTHETIC_PRIVATE_NOTE_' + uuid.uuid4().hex
                secrets.append(note)
                card = {'id': str(uuid.uuid4()), 'front': 'water', 'back': 'agua', 'sourceLang': 'en', 'targetLang': 'es',
                        'context': 'A glass of water', 'note': note, 'deck': 'Travel', 'tags': ['travel'],
                        'conceptId': 'food.water', 'createdAt': now, 'updatedAt': now, 'revision': 0, 'archived': False,
                        'learningMode': 'learning', 'schedule': {'algorithm': 'nabu-srs-v1', 'state': 'new', 'step': 0,
                        'due': now, 'interval': 0, 'ease': 2.5, 'reps': 0, 'lapses': 0, 'lastReview': None}}
                saved = valid(a.post('/api/library/translations', json={'card': card, 'provider': 'Word graph'}))['card']
                check('Account libraries remain isolated over real HTTP sessions', not valid(b.get('/api/library'))['cards'])
                friend = valid(a.post('/api/friends', json={'handle': 'betatest'}), 201)
                valid(b.patch('/api/friends/' + friend['id'], json={'status': 'accepted'}))
                check('Friend request and acceptance persist', len(valid(a.get('/api/friends'))['friends']) == 1)
                public_card = {key: card[key] for key in ['front', 'back', 'sourceLang', 'targetLang', 'context']}
                valid(a.post('/api/exchanges', json={'recipient': 'betatest', 'card': public_card,
                           'message': 'A synthetic test word', 'requestId': str(uuid.uuid4())}), 201)
                inbox = valid(b.get('/api/exchanges'))
                check('Word exchange reaches its recipient without the private note',
                      len(inbox['inbox']) == 1 and note not in json.dumps(inbox))
                shared = valid(a.post('/api/shared-libraries', json={'title': 'Synthetic collection', 'description': 'Local fixture',
                               'cardIds': [saved['id']], 'recipients': ['betatest']}), 201)
                view = valid(b.get('/api/shared-libraries/' + shared['id']))
                check('Permissioned library preview omits private learner notes', len(view['cards']) == 1 and note not in json.dumps(view))
                valid(a.post('/api/library/cards/' + saved['id'] + '/review', json={
                    'revision': 0, 'rating': 4, 'durationMs': 850, 'practiceMode': 'production'}))
                check('Existing review logs retain practice-mode semantics', valid(a.get('/api/library'))['logs'][0]['practiceMode'] == 'production')

                # Submit a real command then close the socket before receiving its
                # response. Wait on the fixture DB to distinguish committed-but-
                # unacknowledged work from a request that never reached the server.
                phase = 'unacknowledged-lexa-save'
                text = '  Je comprends e\u0301 😀.\n'
                client_id = str(uuid.uuid4())
                position = {'start': 2, 'end': 4, 'unit': 'term', 'kind': 'term', 'anchorStart': 2, 'anchorEnd': 4}
                document = {'id': client_id, 'title': 'Synthetic French source', 'language': 'French', 'lang': 'latin',
                            'text': text, 'sub': '', 'tags': [], 'audio': '', 'gloss': {}, 'status': {'Je': 2},
                            'lines': {}, 'notes': {'Je': note}, 'added': now, 'opened': now}
                pending = {'requestId': str(uuid.uuid4()), 'expectedRevision': 0,
                           'state': {'v': 3, 'sys': 'en', 'texts': [document], 'positions': {client_id: position}}}
                pending_file = Path(directory) / 'pending-command.json'
                pending_file.write_text(json.dumps(pending, ensure_ascii=False), encoding='utf-8')
                request = a.build_request('POST', '/api/lexa/state', json=pending)
                connection = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
                try:
                    connection.request('POST', '/api/lexa/state', body=request.content, headers=dict(request.headers))
                    operations.append({'method': 'POST', 'path': '/api/lexa/state', 'status': 'response-not-read'})
                    # Keep the request socket open until the committed receipt is
                    # visible. The client never reads response headers or body;
                    # disconnecting earlier can cancel a request before commit.
                    wait_until(lambda: db_receipt(pending['requestId'], aa['user']['id']) is not None,
                               'Unacknowledged Lexa command did not commit in the fixture database.')
                finally:
                    connection.close()
                stored_receipt = db_receipt(pending['requestId'], aa['user']['id'])
                check('Lexa commits a real request whose response was not read by the client', stored_receipt['revision'] == 1)

                stop()
                second_health = start()
                check('Restart at the same origin changes the process ID but preserves installation and build identity',
                      second_health['instanceId'] != first_health['instanceId']
                      and second_health['installationId'] == first_health['installationId']
                      and second_health['build']['buildId'] == first_health['build']['buildId'])
                check('Restart preserves existing cookies, accounts, cards, notes and review history',
                      valid(a.get('/api/session'))['user']['id'] == aa['user']['id']
                      and valid(a.get('/api/library'))['cards'][0]['note'] == note
                      and len(valid(a.get('/api/library'))['logs']) == 1
                      and valid(b.get('/api/session'))['user']['id'] == bb['user']['id'])
                pending_after_restart = json.loads(pending_file.read_text(encoding='utf-8'))
                retried = valid(a.post('/api/lexa/state', json=pending_after_restart))
                retried_again = valid(a.post('/api/lexa/state', json=pending_after_restart))
                check('Persisted pending command retries return the exact committed receipt after restart',
                      retried == stored_receipt == retried_again and retried['learningEvidenceCreated'] is False)
                changed = deepcopy(pending_after_restart)
                changed['state']['texts'][0]['title'] = 'A different payload'
                check('Reusing an idempotency key for changed content conflicts without overwriting',
                      a.post('/api/lexa/state', json=changed).status_code == 409)
                stale = deepcopy(pending_after_restart)
                stale['requestId'] = str(uuid.uuid4())
                check('A new stale-revision save is rejected instead of overwriting',
                      a.post('/api/lexa/state', json=stale).status_code == 409)
                with sqlite3.connect(db) as connection:
                    counts = {table: connection.execute('SELECT COUNT(*) FROM ' + table + ' WHERE owner_user_id=?',
                              (aa['user']['id'],)).fetchone()[0] for table in ('lexa_commands', 'lexa_documents', 'circuit_inputs')}
                check('Retry creates exactly one command receipt, one Lexa document and one source',
                      counts == {'lexa_commands': 1, 'lexa_documents': 1, 'circuit_inputs': 1})
                current = valid(a.get('/api/lexa/state'))
                saved_document = current['state']['texts'][0]
                check('Source bytes, note, manual mark and exact reading position survive restart and retry',
                      saved_document['text'] == text and saved_document['notes'] == {'Je': note}
                      and saved_document['status'] == {'Je': 2} and current['state']['positions'][client_id] == position
                      and saved_document['_nabu']['manualMarksAreAssessment'] is False
                      and valid(b.get('/api/lexa/state'))['state']['texts'] == [])
                receipt['pendingRetryCounts'] = counts

                redacted = valid(a.get('/api/diagnostics'))
                secrets.extend([text, str(db), str(ROOT), str(staged_root), directory])
                check('Authenticated diagnostics exclude account IDs, credentials, private text and local paths',
                      not any(secret and secret in json.dumps(redacted) for secret in secrets))
                report_input = {'frontend': front, 'backend': {**redacted, 'session': aa, 'privatePath': str(db),
                                'sources': [text], 'pending': [pending_after_restart]}, 'account': 'signed-in'}
                script = "import fs from 'node:fs'; import {supportReport} from './public/nabu-diagnostics.js'; const x=JSON.parse(fs.readFileSync(0,'utf8')); process.stdout.write(JSON.stringify(supportReport(x.frontend,x.backend,x.account,'loopback')));"
                rendered = subprocess.run(['node', '--input-type=module', '-e', script], cwd=ROOT,
                                          input=json.dumps(report_input), capture_output=True, text=True, timeout=10, check=True)
                exported = json.loads(rendered.stdout)
                check('The actual diagnostic-export function drops injected session, pending and private data',
                      exported['identityMatched'] is True and exported['containsCredentials'] is False
                      and exported['containsLearnerContent'] is False
                      and not any(secret and secret in json.dumps(exported) for secret in secrets))
                receipt['redactedSupportReport'] = exported

                snapshot = backup(db, Path(directory) / 'snapshot.sqlite3')
                recovered = restore(snapshot, Path(directory) / 'restore.sqlite3')
                with sqlite3.connect(recovered) as connection:
                    recovered_state = json.loads(connection.execute('SELECT payload FROM lexa_states WHERE owner_user_id=?',
                                                   (aa['user']['id'],)).fetchone()[0])
                    restore_ok = (connection.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 2
                                  and connection.execute('SELECT COUNT(*) FROM sessions').fetchone()[0] == 0
                                  and connection.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
                                  and recovered_state == current['state']
                                  and connection.execute('SELECT COUNT(*) FROM lexa_commands WHERE owner_user_id=?',
                                                         (aa['user']['id'],)).fetchone()[0] == 1
                                  and connection.execute('SELECT COUNT(*) FROM cloud_logs WHERE owner_id=?',
                                                         (aa['user']['id'],)).fetchone()[0] == 1
                                  and json.loads(connection.execute('SELECT body FROM cloud_cards WHERE owner_id=?',
                                                                    (aa['user']['id'],)).fetchone()[0])['note'] == note)
                check('Local snapshot restores accounts, Lexa notes/positions and receipts while revoking restored sessions', restore_ok)
                recovery_password = 'Changed disposable password 456!'
                recovered_account = valid(anonymous.post('/api/recover', json={
                    'handle': 'alphatest', 'code': aa['recoveryCode'], 'password': recovery_password}))
                check('Recovery rotates its code and invalidates old real HTTP sessions',
                      recovered_account['recoveryCode'] != aa['recoveryCode']
                      and valid(a.get('/api/session'))['user'] is None)
                login = valid(anonymous.post('/api/login', json={'handle': 'alphatest', 'password': recovery_password}))
                anonymous.headers.update({'X-CSRF-Token': login['csrf'], 'X-Nabu-Account': login['user']['id']})
                check('Recovered login retains both the classic library and Lexa source',
                      len(valid(anonymous.get('/api/library'))['cards']) == 1
                      and valid(anonymous.get('/api/lexa/state'))['state'] == current['state'])
                check('A missing translation provider fails visibly without a fabricated result',
                      b.post('/api/translate', json={'text': 'outside bank', 'sourceLang': 'en', 'targetLang': 'fr'}).status_code == 503)
                receipt['restart'] = {'sameOrigin': True, 'sameInstallation': True, 'newProcessIdentity': True,
                                      'sessionsPreserved': True, 'pendingCommandExactlyOnce': True}
            finally:
                stop()
                stream.flush()
                server_log = server_log_path.read_text(encoding='utf-8', errors='replace')
        after = runtime_identity(ROOT)
        receipt['sourceAfter'] = after
        unchanged = (before.get('observedSourceFingerprint', before.get('sourceFingerprint'))
                     == after.get('observedSourceFingerprint', after.get('sourceFingerprint')))
        receipt['sourceUnchangedDuringRun'] = unchanged
        check('Source and generated identity remained unchanged through the integration run',
              unchanged and after.get('integrityStatus') == 'matched')
        receipt.update(status='passed', passed=len(checks), temporaryDataRemoved=True)
    except Exception as error:
        receipt.update(status='failed', passed=len(checks), error={'type': type(error).__name__, 'phase': phase},
                       temporaryDataRemoved=True, sourceAfter=runtime_identity(ROOT))
        progress.append('FAIL ' + type(error).__name__ + ': ' + phase)
        print(progress[-1], flush=True)
    finally:
        # Evidence retains commands/statuses, never synthetic credentials or raw
        # private fixture payloads. Server output contains only ordinary startup
        # paths and HTTP routes; scrub paths and all known fixture markers too.
        cleaned = server_log.replace(str(ROOT), '<source-root>')
        if temporary_path:
            cleaned = cleaned.replace(temporary_path, '<disposable-data>')
        for secret in sorted(set(secrets), key=len, reverse=True):
            if secret:
                cleaned = cleaned.replace(secret, '<redacted-fixture>')
        logfile.write_text('\n'.join(progress) + '\n\nSERVER OUTPUT (paths and fixture markers redacted)\n' + cleaned,
                           encoding='utf-8')
        receipt['log'] = logfile.name
        receipt['logSha256'] = digest(logfile.read_bytes())
        output.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(json.dumps({'status': receipt['status'], 'passed': receipt['passed'], 'output': str(output)}), flush=True)
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
