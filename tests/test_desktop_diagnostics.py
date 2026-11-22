"""Real API redaction/capability boundaries for the foundations delivery."""
import json
import hashlib
import subprocess

from fastapi.testclient import TestClient

from build_identity import ROOT, installation_id, release_config
from server import create_app
import server
import circuit_runtime


def test_diagnostics_is_content_free_and_health_identifies_running_copy(tmp_path, monkeypatch):
    marker = 'DO-NOT-EXPORT-PRIVATE-VALUE-8931'
    monkeypatch.setenv('DEEPL_API_KEY', marker)
    monkeypatch.setenv('NABU_LEXA_ANTHROPIC_API_KEY', marker)
    monkeypatch.setenv('NABU_BACKUP_KEY', marker)
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'false')
    monkeypatch.setenv('NABU_LAUNCH_ID', 'foundation-launch-8931')
    origin = 'http://127.0.0.1:8000'
    app = create_app(tmp_path / marker / 'private.sqlite3', origin=origin, invite='')
    with TestClient(app, base_url=origin, headers={'Origin': origin}) as client:
        identity = client.post('/api/register', json={'handle': 'private_fixture', 'password': marker})
        assert identity.status_code == 201
        report = client.get('/api/diagnostics')
        assert report.status_code == 200
        assert report.headers['cache-control'] == 'no-store'
        data = report.json()
        for private in (marker, str(tmp_path), identity.json()['user']['id'], identity.json()['csrf'], 'private_fixture'):
            assert private not in report.text
        assert data['productMode'] is None
        assert data['accounts']['guestImport'] == 'explicit-confirmation'
        assert data['backup']['enabled'] is False
        assert data['providers']['translation']['configured'] is True
        assert all(not p['liveVerified'] for p in data['providers'].values())
        assert data['desktopAlphaAccepted'] is False
        health = client.get('/api/health').json()
        assert health['instanceId'] == 'foundation-launch-8931'
        assert health['installationId'] == installation_id(ROOT)
        assert health['version'] == release_config(ROOT)['version'] == app.version
        assert health['build']['sourceFingerprint'] == data['build']['sourceFingerprint']
        assert health['build']['productMode'] is None


def test_disabled_reader_is_not_an_advertised_working_entry(tmp_path, monkeypatch):
    monkeypatch.setenv('NABU_LEXA_ENABLED', 'false')
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'false')
    app = create_app(tmp_path / 'fixture.sqlite3', invite='')
    with TestClient(app, base_url='http://127.0.0.1:8000') as client:
        data = client.get('/api/diagnostics').json()
        assert client.get('/api/config').json()['lexaEnabled'] is False
        assert client.get('/lexa').status_code == 404
        lexa = next(e for e in data['entryPoints'] if e['id'] == 'lexa')
        assert lexa['available'] is False
        assert data['providers']['readerHelp']['configured'] is False
        assert data['providers']['readerHelp']['reasonCode'] == 'reader_disabled'
        assert [e['id'] for e in data['entryPoints']] == ['explore', 'lexa', 'read', 'saved', 'practice', 'capture']


def test_diagnostics_language_coverage_tracks_the_registry(tmp_path, monkeypatch):
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'false')
    registry = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
        "import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(([c])=>c)));"], cwd=ROOT, text=True))
    with TestClient(create_app(tmp_path / 'fixture.sqlite3'), base_url='http://127.0.0.1:8000') as client:
        assert client.get('/api/diagnostics').json()['languages'] == sorted(registry)


def test_invalid_launch_token_is_never_echoed(tmp_path, monkeypatch):
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'false')
    monkeypatch.setenv('NABU_LAUNCH_ID', 'private/path?secret=bad')
    with TestClient(create_app(tmp_path / 'fixture.sqlite3'), base_url='http://127.0.0.1:8000') as client:
        data = client.get('/api/health').json()
        assert len(data['instanceId']) == 32
        assert 'private/path' not in json.dumps(data)


def test_missing_decision_runtime_has_actionable_private_status(tmp_path, monkeypatch):
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'false')
    monkeypatch.setenv('NABU_NODE_BIN', '/PRIVATE/DO-NOT-EXPORT/node')
    monkeypatch.setattr(circuit_runtime, 'node_binary', lambda: None)
    with TestClient(create_app(tmp_path / 'fixture.sqlite3'), base_url='http://127.0.0.1:8000') as client:
        response = client.get('/api/diagnostics')
        runtime = response.json()['prerequisites']['decisionRuntime']
        assert runtime['detected'] is False
        assert runtime['versionChecked'] is False
        assert runtime['executedForDiagnostics'] is False
        assert 'Install a supported Node version' in runtime['nextAction']
        assert 'ordinary reading and existing saves remain available' in runtime['nextAction']
        assert '/PRIVATE/' not in response.text


def test_diagnostics_refresh_detects_files_changed_after_process_start(tmp_path, monkeypatch):
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'false')
    source = tmp_path / 'fixture-source.js'
    source.write_text('original executable bytes')
    original = hashlib.sha256(source.read_bytes()).hexdigest()
    def identity(_root):
        observed = hashlib.sha256(source.read_bytes()).hexdigest()
        return {'applicationVersion': '1.18.0', 'buildId': 'fixture-build',
                'sourceFingerprint': original, 'observedSourceFingerprint': observed,
                'integrityStatus': 'matched' if observed == original else 'mismatch',
                'integrityIssues': [] if observed == original else ['source-files-mismatch'],
                'frontendMatchesBackend': True, 'productMode': None}
    monkeypatch.setattr(server, 'runtime_identity', identity)
    with TestClient(create_app(tmp_path / 'fixture.sqlite3'), base_url='http://127.0.0.1:8000') as client:
        assert client.get('/api/diagnostics').json()['build']['integrityStatus'] == 'matched'
        source.write_text('changed executable bytes')
        report = client.get('/api/diagnostics').json()['build']
        assert report['integrityStatus'] == 'mismatch'
        assert 'source-files-mismatch' in report['integrityIssues']
        assert report['frontendMatchesBackend'] is False
        # Health remains the startup snapshot used to identify this process.
        assert client.get('/api/health').json()['build']['integrityStatus'] == 'matched'
