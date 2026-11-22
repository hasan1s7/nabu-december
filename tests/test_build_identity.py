"""Identity must detect changed packages without inspecting private user data."""
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from build_identity import (IdentityError, ROOT, generate_manifest, installation_id,
                            public_identity, release_config, runtime_identity, source_files)


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args], stderr=subprocess.DEVNULL,
                                   text=True).strip()


def commit(root, message='fixture'):
    git(root, 'add', '-A')
    git(root, '-c', 'user.name=Identity Fixture', '-c', 'user.email=fixture@example.invalid',
        'commit', '-qm', message)
    return git(root, 'rev-parse', 'HEAD')


@pytest.fixture
def checkout(tmp_path):
    root = tmp_path / 'app'
    root.mkdir()
    (root / 'public').mkdir()
    (root / 'tools').mkdir()
    (root / 'data').mkdir()
    (root / 'release.json').write_text((ROOT / 'release.json').read_text())
    version = release_config(root)['version']
    (root / 'package.json').write_text(json.dumps({'name': 'fixture', 'version': version}))
    (root / 'package-lock.json').write_text(json.dumps({'name': 'fixture', 'version': version,
                                                       'packages': {'': {'version': version}}}))
    (root / 'server.py').write_text('APP = "fixture"\n')
    (root / 'public/index.html').write_text('<h1>Nabu fixture</h1>')
    (root / 'public/reader.js').write_text('export const mode = null;\n')
    (root / 'data/catalogue.json').write_text('{"sources": []}')
    (root / '.gitignore').write_text('.data/\n.env.local\n*.sqlite3*\n')
    git(root, 'init', '-q')
    commit(root)
    return root


def test_repeat_generation_is_deterministic_and_not_release_acceptance(checkout):
    first = generate_manifest(checkout, require_clean=True)
    first_bytes = (checkout / 'BUILD_MANIFEST.json').read_bytes()
    second = generate_manifest(checkout, require_clean=True)
    assert first == second
    assert first_bytes == (checkout / 'BUILD_MANIFEST.json').read_bytes()
    assert first['applicationVersion'] == '1.18.0'
    assert first['targetRelease'] == '1.18.1'
    assert first['releaseAccepted'] is False
    assert first['sourceDirtyAtBuild'] is False
    assert first['sourceCommit'] == git(checkout, 'rev-parse', 'HEAD')
    assert runtime_identity(checkout)['integrityStatus'] == 'matched'
    assert json.loads((checkout / 'public/build-info.json').read_text()) == public_identity(first)
    assert (checkout / 'build-info.json').read_bytes() == (checkout / 'public/build-info.json').read_bytes()


@pytest.mark.parametrize('operation', ['change', 'add', 'delete'])
def test_source_changes_are_not_certified_by_old_manifest(checkout, operation):
    manifest = generate_manifest(checkout)
    if operation == 'change':
        (checkout / 'public/reader.js').write_text('export const mode = "changed";\n')
    elif operation == 'add':
        (checkout / 'tools/new_operation.py').write_text('print("new code")\n')
    else:
        (checkout / 'server.py').unlink()
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'mismatch'
    assert 'source-files-mismatch' in identity['integrityIssues']
    assert identity['sourceDirty'] is True
    assert identity['observedSourceFingerprint'] != manifest['sourceFingerprint']


def test_private_runtime_data_never_enters_identity(checkout):
    generate_manifest(checkout)
    before = runtime_identity(checkout)
    for name in ['.data/nabu.sqlite3', '.data/notes.txt', '.env.local', 'public/.env',
                 'public/private.sqlite3-wal', 'public/credentials.json',
                 'tools/secrets.json', 'tools/nabu-recovery-code.txt']:
        path = checkout / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('PRIVATE_SENTINEL_DO_NOT_READ')
    after = runtime_identity(checkout)
    assert after['integrityStatus'] == 'matched'
    assert after['sourceFingerprint'] == before['sourceFingerprint']
    assert 'PRIVATE_SENTINEL' not in json.dumps(after)
    assert not any('sqlite' in name or 'credentials' in name or '.env.local' == name for name in source_files(checkout))


def test_archive_checks_bytes_and_retains_declared_provenance(checkout, tmp_path):
    manifest = generate_manifest(checkout)
    archive = tmp_path / 'recovered'
    shutil.copytree(checkout, archive, ignore=shutil.ignore_patterns('.git'))
    identity = runtime_identity(archive)
    assert identity['integrityStatus'] == 'matched'
    assert identity['provenance'] == 'manifest-declared-archive'
    assert identity['currentCommit'] is None
    assert identity['sourceCommit'] == manifest['sourceCommit']
    (archive / 'public/reader.js').write_text('stale asset')
    assert runtime_identity(archive)['integrityStatus'] == 'mismatch'


def test_frontend_from_another_build_is_detected(checkout):
    generate_manifest(checkout)
    path = checkout / 'public/build-info.json'
    front = json.loads(path.read_text())
    front['buildId'] = 'different-build'
    path.write_text(json.dumps(front))
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'mismatch'
    assert identity['frontendMatchesBackend'] is False
    assert 'frontend-build-mismatch' in identity['integrityIssues']


def test_static_mirror_from_another_build_is_detected(checkout):
    generate_manifest(checkout)
    (checkout / 'build-info.json').write_text('{}')
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'mismatch'
    assert identity['frontendMatchesBackend'] is True
    assert identity['staticMirrorMatchesBackend'] is False
    assert 'static-build-mismatch' in identity['integrityIssues']


def test_package_versions_are_generated_from_release_config(checkout):
    config = release_config(checkout)
    config['version'] = '1.18.0-dev.2'
    (checkout / 'release.json').write_text(json.dumps(config))
    manifest = generate_manifest(checkout)
    assert manifest['applicationVersion'] == '1.18.0-dev.2'
    assert manifest['sourceDirtyAtBuild'] is True
    for filename in ['package.json', 'package-lock.json']:
        assert json.loads((checkout / filename).read_text())['version'] == '1.18.0-dev.2'
    assert json.loads((checkout / 'package-lock.json').read_text())['packages']['']['version'] == '1.18.0-dev.2'
    assert runtime_identity(checkout)['integrityStatus'] == 'matched'


@pytest.mark.parametrize('filename,payload', [
    ('package.json', []),
    ('package.json', 'PRIVATE_PACKAGE_SENTINEL'),
    ('package-lock.json', []),
    ('package-lock.json', {'packages': []}),
    ('package-lock.json', {'packages': {'': None}}),
])
def test_malformed_package_shapes_return_safe_failure(checkout, filename, payload):
    generate_manifest(checkout)
    (checkout / filename).write_text(json.dumps(payload))
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'unavailable'
    assert identity['integrityIssues'] == ['package-metadata-invalid']
    assert 'PRIVATE_PACKAGE_SENTINEL' not in json.dumps(identity)
    with pytest.raises(IdentityError, match='package-metadata-invalid'):
        generate_manifest(checkout)


def test_clean_generation_rejects_uncommitted_source(checkout):
    (checkout / 'server.py').write_text('APP = "changed"\n')
    with pytest.raises(IdentityError, match='build-source-not-committed'):
        generate_manifest(checkout, require_clean=True)
    assert not (checkout / 'BUILD_MANIFEST.json').exists()


def test_documentation_delivery_commit_does_not_misidentify_source(checkout):
    manifest = generate_manifest(checkout)
    (checkout / 'docs').mkdir()
    (checkout / 'docs/ACCEPTANCE.md').write_text('Linux only; Windows remains unverified.')
    delivery_commit = commit(checkout, 'record delivery evidence')
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'matched'
    assert identity['sourceCommit'] == manifest['sourceCommit']
    assert identity['currentCommit'] == delivery_commit
    assert identity['currentCommit'] != identity['sourceCommit']


def test_fabricated_commit_is_not_reported_as_git_provenance(checkout):
    manifest = generate_manifest(checkout)
    old = manifest['sourceCommit']
    manifest['sourceCommit'] = 'a' * 40
    manifest['buildId'] = manifest['buildId'].replace(old[:12], 'a' * 12)
    (checkout / 'BUILD_MANIFEST.json').write_text(json.dumps(manifest))
    (checkout / 'public/build-info.json').write_text(json.dumps(public_identity(manifest)))
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'mismatch'
    assert 'declared-source-commit-unavailable' in identity['integrityIssues']


def test_manifest_cannot_read_an_outside_path(checkout, tmp_path):
    manifest = generate_manifest(checkout)
    outside = tmp_path / 'private.txt'
    outside.write_text('PRIVATE_PATH_SENTINEL')
    manifest['files']['../private.txt'] = '0' * 64
    (checkout / 'BUILD_MANIFEST.json').write_text(json.dumps(manifest))
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'mismatch'
    assert identity['integrityIssues'] == ['build-manifest-invalid']
    assert 'PRIVATE_PATH_SENTINEL' not in json.dumps(identity)


def test_source_symlinks_are_not_followed(checkout, tmp_path):
    outside = tmp_path / 'secret.py'
    outside.write_text('PRIVATE_SYMLINK_SENTINEL')
    try:
        (checkout / 'public/secret-code.py').symlink_to(outside)
    except (OSError, NotImplementedError):
        pytest.skip('Symbolic links unavailable in this test environment.')
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'unavailable'
    assert identity['integrityIssues'] == ['source-file-is-symlink']
    assert 'PRIVATE_SYMLINK_SENTINEL' not in json.dumps(identity)


def test_archive_does_not_adopt_ancestor_repository_identity(checkout):
    generate_manifest(checkout)
    nested = checkout / 'recovered-copy'
    shutil.copytree(checkout, nested, ignore=shutil.ignore_patterns('.git', 'recovered-copy'))
    identity = runtime_identity(nested)
    assert identity['integrityStatus'] == 'matched'
    assert identity['currentCommit'] is None
    assert identity['provenance'] == 'manifest-declared-archive'


def test_missing_manifest_is_unpackaged_not_falsely_accepted(checkout):
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'unpackaged'
    assert identity['integrityIssues'] == ['build-manifest-missing']
    assert identity['releaseAccepted'] is False


def test_declared_schema_version_must_match_actual_contract(checkout):
    (checkout / 'lexa_contracts.py').write_text('STATE_VERSION = 3\nCONTRACT_VERSION = 1\n')
    (checkout / 'word_links.py').write_text('SCHEMA = "PRAGMA user_version=4;"\n')
    commit(checkout, 'include current schemas')
    generate_manifest(checkout, require_clean=True)
    (checkout / 'lexa_contracts.py').write_text('STATE_VERSION = 4\nCONTRACT_VERSION = 1\n')
    identity = runtime_identity(checkout)
    assert identity['integrityStatus'] == 'mismatch'
    assert 'lexa-schema-version-mismatch' in identity['integrityIssues']
    with pytest.raises(IdentityError, match='lexa-schema-version-mismatch'):
        generate_manifest(checkout)


def test_installation_identifier_distinguishes_copies_without_paths(checkout, tmp_path):
    identity = installation_id(checkout)
    assert identity == installation_id(checkout / '.')
    assert len(identity) == 16
    assert identity != installation_id(tmp_path / 'other')
    assert str(checkout) not in identity


def test_docker_inputs_preserve_complete_identity_and_exclude_nested_private_data(tmp_path):
    """Stage the declared inputs, not an OCI build or native runtime acceptance."""
    from tools.check_packaged_runtime import stage_inputs

    context = tmp_path / 'context'
    context.mkdir()
    expected = source_files(ROOT)
    for name in expected:
        target = context / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / name, target)
    git(context, 'init', '-q')
    commit(context, 'public package input fixture')
    manifest = generate_manifest(context, require_clean=True)
    private = (
        '.env.local', '.env.production', '.data/nabu.sqlite3', '.git/PRIVATE_SENTINEL',
        'public/.env.local', 'public/new-private-directory/.env.local',
        'public/credentials.json', 'data/private.sqlite3-wal',
        'tools/backups/private.json', 'tools/secret.fixture',
        'tests/nabu-recovery-code.txt', 'tests/fixtures/credentials.json',
        'lexa/src/.env.local', 'chrome-extension/secrets.json',
    )
    for name in private:
        target = context / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text('PRIVATE_SENTINEL_DO_NOT_PACKAGE')
    assert source_files(context) == expected

    staged = tmp_path / 'staged'
    copied = stage_inputs(context, staged)
    assert 'server.py' in copied and 'tests' in copied and 'lexa/src' in copied
    assert (staged / '.env.example').is_file()
    assert (staged / '.env.local.example').is_file()
    assert source_files(staged) == expected
    assert not any((staged / name).exists() for name in private)
    identity = runtime_identity(staged)
    assert identity['integrityStatus'] == 'matched', identity['integrityIssues']
    assert identity['sourceFingerprint'] == manifest['sourceFingerprint']
    assert identity['sourceCommit'] == manifest['sourceCommit']
    assert identity['provenance'] == 'manifest-declared-archive'
    assert identity['releaseAccepted'] is False
