"""Build identity for the complete desktop source delivery.

Identity is a byte inventory, not a security signature or a release-acceptance
claim. Private runtime data is outside the inventory. A ZIP can verify its bytes
against the delivered manifest but cannot independently prove its Git ancestry.
"""
from __future__ import annotations

import ast
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
MANIFEST = 'BUILD_MANIFEST.json'
PUBLIC_MANIFEST = 'public/build-info.json'
STATIC_MANIFEST = 'build-info.json'
POLICY = 'nabu-desktop-source-v2'
OUTPUTS = {MANIFEST, PUBLIC_MANIFEST, STATIC_MANIFEST}
SOURCE_DIRECTORIES = ('public', 'data', 'icons', 'chrome-extension', 'lexa/src', 'lexama', 'labs/arabic_morphology', 'tools', 'tests')
ROOT_SUFFIXES = {'.py', '.js', '.mjs', '.css', '.html', '.svg', '.vtt', '.webmanifest', '.cmd', '.command', '.sh'}
ROOT_NAMES = {'release.json', 'package.json', 'package-lock.json', 'capacitor.config.json',
              'compose.yaml', 'render.yaml', 'Dockerfile', '.dockerignore', '.python-version',
              'pytest.ini', '.env.example', '.env.local.example', 'patrick-profile.json'}
PRIVATE_DIRECTORIES = {'.git', '.data', '.venv', 'node_modules', '__pycache__', '.pytest_cache',
                       'backups', 'verification', 'artifacts', 'test-results', 'samples'}
PRIVATE_NAMES = {'nabu-recovery-code.txt', 'nabu-pending-changes.json', 'credentials.json',
                 'secrets.json', 'secrets.yaml', 'secrets.yml', 'credentials.txt'}
PRIVATE_SUFFIXES = {'.sqlite', '.sqlite3', '.db', '.fernet', '.pem', '.key', '.p12', '.pfx',
                    '.jks', '.keystore', '.mobileprovision', '.log', '.pyc'}
HEX = re.compile(r'^[0-9a-f]{64}$')
COMMIT = re.compile(r'^[0-9a-f]{40}(?:[0-9a-f]{24})?$')
SAFE_FIELDS = ('schemaVersion', 'applicationVersion', 'targetRelease', 'channel', 'releaseAccepted',
               'buildId', 'sourceCommit', 'sourceFingerprint', 'sourceFileCount', 'sourceDirtyAtBuild',
               'schemaVersions', 'fingerprintPolicy', 'productMode')


class IdentityError(ValueError):
    """A safe diagnostic code; never include private paths or file contents."""


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode('utf-8')


def installation_id(root=ROOT):
    """Identify a resolved installation directory without disclosing its path."""
    path = os.path.normcase(str(Path(root).resolve()))
    return hashlib.sha256(path.encode('utf-8')).hexdigest()[:16]


def _read_json(path):
    if path.is_symlink():
        raise IdentityError('identity-file-is-symlink')
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, UnicodeError, json.JSONDecodeError):
        raise IdentityError('identity-file-unreadable') from None


def release_config(root=ROOT):
    config = _read_json(Path(root) / 'release.json')
    if not isinstance(config, dict) or config.get('schemaVersion') != 1:
        raise IdentityError('invalid-release-config')
    if not all(isinstance(config.get(k), str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.\-]{0,79}', config[k])
               for k in ('version', 'targetRelease', 'channel')):
        raise IdentityError('invalid-release-label')
    versions = config.get('schemaVersions')
    if not isinstance(versions, dict) or not versions or any(type(v) is not int or v < 1 for v in versions.values()):
        raise IdentityError('invalid-schema-versions')
    if type(config.get('accepted')) is not bool:
        raise IdentityError('invalid-release-acceptance')
    return config


def _private(path):
    parts = path.parts
    name = path.name.lower()
    return (any(p in PRIVATE_DIRECTORIES or p.endswith('-test-results') for p in parts)
            or name in PRIVATE_NAMES or path.suffix.lower() in PRIVATE_SUFFIXES
            or '.sqlite' in name or name.endswith(('-wal', '-shm', '-journal'))
            or name.startswith('.env') and name not in {'.env.example', '.env.local.example'}
            or name.startswith(('secret.', 'credentials.', 'recovery-code.')))


def is_source_path(name):
    """The same allowlist applies to Git trees, clean directories, and ZIPs."""
    if not isinstance(name, str) or '\\' in name:
        return False
    path = PurePosixPath(name)
    if path.is_absolute() or '..' in path.parts or str(path) != name or name in OUTPUTS or _private(path):
        return False
    # Large public data assets are covered by the tracked dictionary manifest.
    # OpenDictionary verifies each shard's exact size/hash before serving it.
    # Keep the source identity inexpensive and keep downloaded data out of Git.
    if name in {f'lexama/data/words-{i:02d}.lexdb' for i in range(16)} | {'lexama/data/redirects.lexdb'}:
        return False
    if len(path.parts) == 1:
        return (name in ROOT_NAMES or path.suffix.lower() in ROOT_SUFFIXES
                or name.startswith('requirements') and path.suffix == '.txt')
    return any(name.startswith(prefix + '/') for prefix in SOURCE_DIRECTORIES)


def source_files(root=ROOT):
    root = Path(root).resolve()
    paths = [p for p in root.iterdir() if not p.is_dir() and is_source_path(p.name)]
    for directory in SOURCE_DIRECTORIES:
        parent = root / directory
        if parent.is_symlink():
            raise IdentityError('source-directory-is-symlink')
        if not parent.is_dir():
            continue
        for base, dirs, files in os.walk(parent, followlinks=False):
            base = Path(base)
            dirs[:] = sorted(d for d in dirs if not _private(PurePosixPath((base / d).relative_to(root).as_posix())))
            if any((base / d).is_symlink() for d in dirs):
                raise IdentityError('source-directory-is-symlink')
            paths.extend(base / name for name in files if is_source_path((base / name).relative_to(root).as_posix()))
    result = {}
    for path in sorted(set(paths)):
        if path.is_symlink():
            raise IdentityError('source-file-is-symlink')
        if not path.is_file():
            raise IdentityError('source-file-unavailable')
        try:
            result[path.relative_to(root).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
        except OSError:
            raise IdentityError('source-file-unreadable') from None
    return result


def fingerprint(files):
    return hashlib.sha256(canonical({'policy': POLICY, 'files': files})).hexdigest()


def _git(root, args):
    try:
        return subprocess.check_output(['git', '-C', str(root), *args], stderr=subprocess.DEVNULL,
                                       timeout=10).decode('utf-8').strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return None


def _git_source_names(root, commit):
    names = _git(root, ['ls-tree', '-r', '--name-only', '-z', commit])
    if names is None:
        raise IdentityError('git-source-tree-unavailable')
    return {name for name in names.split('\0') if name and is_source_path(name)}


def git_context(root=ROOT, files=None):
    root = Path(root).resolve()
    top = _git(root, ['rev-parse', '--show-toplevel'])
    if not top or Path(top).resolve() != root:
        return {'commit': None, 'branch': None, 'sourceDirty': None, 'workingTreeDirty': None}
    commit = _git(root, ['rev-parse', 'HEAD'])
    if not commit or not COMMIT.fullmatch(commit):
        return {'commit': None, 'branch': None, 'sourceDirty': None, 'workingTreeDirty': None}
    changed = _git(root, ['diff', '--name-only', '-z', 'HEAD', '--'])
    untracked = _git(root, ['ls-files', '--others', '--exclude-standard', '-z'])
    if changed is None or untracked is None:
        raise IdentityError('git-state-unavailable')
    names = {n for n in (changed + '\0' + untracked).split('\0') if n and n not in OUTPUTS}
    inventory_changed = files is not None and set(files) != _git_source_names(root, commit)
    return {'commit': commit, 'branch': _git(root, ['branch', '--show-current']) or None,
            'sourceDirty': inventory_changed or any(is_source_path(n) for n in names),
            'workingTreeDirty': inventory_changed or bool(names)}


def _build_id(config, commit, digest, dirty):
    identity = (commit or 'uncommitted')[:12]
    return f"nabu-{config['version']}-{config['channel']}-{identity}-{digest[:12]}" + ('-modified' if dirty else '')


def _labels(config, commit, files, dirty):
    digest = fingerprint(files)
    return {'schemaVersion': 1, 'applicationVersion': config['version'], 'targetRelease': config['targetRelease'],
            'channel': config['channel'], 'releaseAccepted': config['accepted'],
            'buildId': _build_id(config, commit, digest, dirty), 'sourceCommit': commit,
            'sourceFingerprint': digest, 'sourceFileCount': len(files), 'sourceDirtyAtBuild': dirty,
            'schemaVersions': config['schemaVersions'], 'fingerprintPolicy': POLICY, 'productMode': None}


def public_identity(manifest):
    return {key: manifest[key] for key in SAFE_FIELDS}


def _atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        raise IdentityError('identity-file-is-symlink')
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent,
                                         prefix='.' + path.name + '.', suffix='.tmp', delete=False) as stream:
            temporary = Path(stream.name)
            json.dump(value, stream, ensure_ascii=False, indent=2, sort_keys=True)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def _package_json(path):
    package = _read_json(path)
    if not isinstance(package, dict):
        raise IdentityError('package-metadata-invalid')
    if path.name == 'package-lock.json' and (
            not isinstance(package.get('packages'), dict)
            or not isinstance(package['packages'].get(''), dict)):
        raise IdentityError('package-metadata-invalid')
    return package


def sync_package_versions(root=ROOT):
    root = Path(root)
    config = release_config(root)
    # Validate both shapes before changing either version label.
    packages = [(root / name, _package_json(root / name))
                for name in ('package.json', 'package-lock.json')]
    for path, package in packages:
        updated = package.get('version') != config['version']
        package['version'] = config['version']
        if path.name == 'package-lock.json':
            updated = updated or package['packages'][''].get('version') != config['version']
            package['packages']['']['version'] = config['version']
        if updated:
            _atomic_json(path, package)


def schema_issues(root, config):
    """Check declared versions against existing authoritative source constants."""
    root = Path(root)
    issues = []
    contract = root / 'lexa_contracts.py'
    if contract.exists():
        try:
            constants = {}
            for node in ast.parse(contract.read_text(encoding='utf-8')).body:
                if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant):
                    for target in node.targets:
                        if isinstance(target, ast.Name):
                            constants[target.id] = node.value.value
            if constants.get('STATE_VERSION') != config['schemaVersions'].get('lexaState') or constants.get('CONTRACT_VERSION') != config['schemaVersions'].get('lexaContract'):
                issues.append('lexa-schema-version-mismatch')
        except (OSError, UnicodeError, SyntaxError):
            issues.append('lexa-schema-unreadable')
    sqlite_versions = []
    for name in ('server.py', 'social.py', 'upgrades.py', 'word_links.py'):
        path = root / name
        if path.exists():
            try:
                sqlite_versions.extend(int(v) for v in re.findall(r'PRAGMA\s+user_version\s*=\s*(\d+)\s*;', path.read_text(encoding='utf-8'), re.I))
            except (OSError, UnicodeError):
                issues.append('sqlite-schema-unreadable')
    if sqlite_versions and max(sqlite_versions) != config['schemaVersions'].get('sqliteUserVersion'):
        issues.append('sqlite-schema-version-mismatch')
    return issues


def generate_manifest(root=ROOT, *, require_clean=False):
    root = Path(root).resolve()
    sync_package_versions(root)
    config, files = release_config(root), source_files(root)
    schema_errors = schema_issues(root, config)
    if schema_errors:
        raise IdentityError(schema_errors[0])
    context = git_context(root, files)
    if not context['commit']:
        raise IdentityError('build-requires-git-source')
    if require_clean and context['sourceDirty']:
        raise IdentityError('build-source-not-committed')
    manifest = _labels(config, context['commit'], files, context['sourceDirty'])
    manifest.update(sourceBranch=context['branch'], workingTreeDirtyAtBuild=context['workingTreeDirty'], files=files,
                    provenance='git-at-generation', acceptanceBoundary='Build identity does not establish release acceptance.')
    _atomic_json(root / MANIFEST, manifest)
    _atomic_json(root / PUBLIC_MANIFEST, public_identity(manifest))
    _atomic_json(root / STATIC_MANIFEST, public_identity(manifest))
    return manifest


def _valid_manifest(manifest):
    if not isinstance(manifest, dict) or any(key not in manifest for key in SAFE_FIELDS):
        return False
    files = manifest.get('files')
    return (manifest.get('schemaVersion') == 1 and manifest.get('fingerprintPolicy') == POLICY
            and isinstance(files, dict) and 0 < len(files) <= 50000
            and all(is_source_path(n) and isinstance(d, str) and HEX.fullmatch(d) for n, d in files.items())
            and manifest.get('sourceFingerprint') == fingerprint(files)
            and manifest.get('sourceFileCount') == len(files)
            and isinstance(manifest.get('sourceCommit'), str) and COMMIT.fullmatch(manifest['sourceCommit'])
            and type(manifest.get('sourceDirtyAtBuild')) is bool)


def runtime_identity(root=ROOT):
    """Compute current identity once at startup, or explicitly refresh diagnostics.

    A matching archive only proves equality to its included, unsigned manifest.
    The current Git delivery commit can differ from the source commit after a
    documentation/manifest-only commit; both identities remain explicit.
    """
    root = Path(root).resolve()
    try:
        config, files = release_config(root), source_files(root)
        context = git_context(root, files)
        actual = _labels(config, context['commit'], files, context['sourceDirty'])
        result = {**actual, 'currentCommit': context['commit'], 'currentBranch': context['branch'],
                  'sourceDirty': context['sourceDirty'], 'workingTreeDirty': context['workingTreeDirty'],
                  'provenance': 'git' if context['commit'] else 'unpackaged',
                  'integrityStatus': 'unpackaged', 'integrityIssues': ['build-manifest-missing'],
                  'frontendMatchesBackend': False, 'staticMirrorMatchesBackend': False}
        if not (root / MANIFEST).exists():
            return result
        manifest = _read_json(root / MANIFEST)
        if not _valid_manifest(manifest):
            result.update(integrityStatus='mismatch', integrityIssues=['build-manifest-invalid'])
            return result
        issues = schema_issues(root, config)
        expected = _labels(config, manifest['sourceCommit'], manifest['files'], manifest['sourceDirtyAtBuild'])
        if public_identity(manifest) != expected:
            issues.append('release-label-mismatch')
        if manifest['files'] != files:
            issues.append('source-files-mismatch')
        if context['commit']:
            if _git(root, ['cat-file', '-t', manifest['sourceCommit']]) != 'commit':
                issues.append('declared-source-commit-unavailable')
            elif not manifest['sourceDirtyAtBuild']:
                changes = _git(root, ['diff', '--name-only', '-z', manifest['sourceCommit'], '--'])
                if changes is None or any(is_source_path(n) for n in changes.split('\0') if n) or set(manifest['files']) != _git_source_names(root, manifest['sourceCommit']):
                    issues.append('source-commit-mismatch')
        try:
            front = _read_json(root / PUBLIC_MANIFEST)
            frontend_matches = front == public_identity(manifest)
        except IdentityError:
            frontend_matches = False
        if not frontend_matches:
            issues.append('frontend-build-mismatch')
        try:
            static_matches = _read_json(root / STATIC_MANIFEST) == public_identity(manifest)
        except IdentityError:
            static_matches = False
        if not static_matches:
            issues.append('static-build-mismatch')
        for name in ('package.json', 'package-lock.json'):
            package = _package_json(root / name)
            if package.get('version') != config['version'] or name == 'package-lock.json' and package.get('packages', {}).get('', {}).get('version') != config['version']:
                issues.append('package-version-mismatch')
                break
        result.update(public_identity(manifest))
        result.update(integrityStatus='mismatch' if issues else 'matched', integrityIssues=issues,
                      frontendMatchesBackend=frontend_matches, staticMirrorMatchesBackend=static_matches,
                      observedSourceFingerprint=fingerprint(files),
                      provenance='git' if context['commit'] else 'manifest-declared-archive')
        return result
    except (IdentityError, OSError) as error:
        issue = str(error) if isinstance(error, IdentityError) else 'identity-files-unavailable'
        return {'schemaVersion': 1, 'integrityStatus': 'unavailable', 'integrityIssues': [issue],
                'frontendMatchesBackend': False, 'staticMirrorMatchesBackend': False,
                'releaseAccepted': False, 'productMode': None}
