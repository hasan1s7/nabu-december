"""Disposable databases only: restart, renewal, migration, expiry and revocation."""
import hashlib
import json
import sqlite3
import time

import pytest
from fastapi.testclient import TestClient
from server import create_app, SESSION_SECONDS, SESSION_ABSOLUTE_SECONDS
from test_server import env, register, PASSWORD
from local_data import database_path, prepare_local_database
import start_local


def test_browser_reopen_and_server_restart_keep_same_account_and_cookie(tmp_path):
    path = tmp_path / 'accounts.sqlite3'
    with TestClient(create_app(path, 'http://testserver', invite=''), headers={'Origin': 'http://testserver'}) as client:
        original = register(client).json()
        cookie = client.cookies.get('nabu_session')
    with TestClient(create_app(path, 'http://testserver', invite='')) as reopened:
        reopened.cookies.set('nabu_session', cookie)
        restored = reopened.get('/api/session').json()
        assert restored['user'] == original['user'] and restored['csrf'] == original['csrf']


def test_active_session_renews_without_csrf_rotation_or_per_request_writes(env):
    app, client = env
    original = register(client).json()
    cookie = client.cookies.get('nabu_session')
    now = int(time.time())
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('UPDATE sessions SET created_at=?,expires=?', (now-2*86400, now+5*86400))
    response = client.get('/api/session')
    assert response.json()['csrf'] == original['csrf']
    assert client.cookies.get('nabu_session') == cookie
    assert 'HttpOnly' in response.headers['set-cookie'] and 'SameSite=strict' in response.headers['set-cookie']
    with sqlite3.connect(app.state.db_path) as conn:
        expiry = conn.execute('SELECT expires FROM sessions').fetchone()[0]
    assert abs(expiry - (now+SESSION_SECONDS)) < 3
    assert 'set-cookie' not in client.get('/api/session').headers


@pytest.mark.parametrize('expired,too_old', [(True, False), (False, True)])
def test_expired_and_absolute_limit_sessions_cannot_be_renewed(env, expired, too_old):
    app, client = env
    register(client)
    now = int(time.time())
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('UPDATE sessions SET created_at=?,expires=?',
                     (now-SESSION_ABSOLUTE_SECONDS-1 if too_old else now, now-1 if expired else now+100))
    response = client.get('/api/session')
    assert response.json()['user'] is None and 'set-cookie' not in response.headers
    assert client.get('/api/exchanges').status_code == 401


def test_renewed_session_still_obeys_logout_and_account_binding(env):
    _, client = env
    registered = register(client).json()
    cookie = client.cookies.get('nabu_session')
    assert client.get('/api/exchanges', headers={'X-Nabu-Account': 'different'}).status_code == 409
    assert client.post('/api/logout', json={}).status_code == 200
    client.cookies.set('nabu_session', cookie)
    assert client.get('/api/session').json()['user'] is None
    assert client.get('/api/exchanges', headers={'X-Nabu-Account': registered['user']['id']}).status_code == 401


def test_new_release_folders_resolve_the_same_private_database(tmp_path, monkeypatch):
    monkeypatch.setenv('NABU_DATA_DIR', str(tmp_path / 'private'))
    assert database_path(tmp_path / 'release1') == database_path(tmp_path / 'release2')
    assert database_path(tmp_path, 'custom.sqlite3') == tmp_path / 'custom.sqlite3'


def test_legacy_wal_database_is_copied_without_losing_accounts_or_source(tmp_path):
    root = tmp_path / 'old-app'
    legacy = root / '.data' / 'nabu.sqlite3'
    legacy.parent.mkdir(parents=True)
    target = tmp_path / 'persistent' / 'nabu.sqlite3'
    with sqlite3.connect(legacy) as conn:
        conn.execute('PRAGMA journal_mode=WAL')
        conn.execute('CREATE TABLE accounts (id TEXT, source TEXT)')
        conn.execute('INSERT INTO accounts VALUES (?,?)', ('same-user', 'فكلمتلكياهم 😀'))
        conn.commit()
        assert prepare_local_database(root, target)
        with sqlite3.connect(target) as copied:
            assert copied.execute('SELECT * FROM accounts').fetchone() == ('same-user', 'فكلمتلكياهم 😀')
        assert conn.execute('SELECT COUNT(*) FROM accounts').fetchone()[0] == 1
    assert prepare_local_database(root, target) is False
    assert legacy.exists()
    if __import__('os').name != 'nt':
        assert target.stat().st_mode & 0o077 == 0


def test_different_existing_databases_are_never_silently_selected_or_merged(tmp_path):
    root = tmp_path / 'old'
    legacy = root / '.data' / 'nabu.sqlite3'
    legacy.parent.mkdir(parents=True)
    legacy.write_bytes(b'old preserved')
    target = tmp_path / 'new' / 'nabu.sqlite3'
    target.parent.mkdir()
    target.write_bytes(b'new preserved')
    with pytest.raises(RuntimeError, match='Two local account databases'):
        prepare_local_database(root, target)
    assert legacy.read_bytes() == b'old preserved' and target.read_bytes() == b'new preserved'


def test_previous_generated_default_is_resolved_without_mutation_in_check_mode(tmp_path, monkeypatch):
    monkeypatch.setattr(start_local, 'ROOT', tmp_path)
    monkeypatch.delenv('NABU_DB', raising=False)
    monkeypatch.setenv('NABU_DATA_DIR', str(tmp_path / 'persistent'))
    (tmp_path / '.env.local').write_text('NABU_DB=.data/nabu.sqlite3\nPORT=8000\n')
    _, _, selected = start_local.prepare_environment()
    assert selected == tmp_path / 'persistent' / 'nabu.sqlite3'
    assert not selected.parent.exists()
