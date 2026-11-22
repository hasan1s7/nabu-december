"""Interleave an actual recovery commit between verification and a protected write.

These are disposable accounts. No external provider or real identity is involved.
"""
import sqlite3

import pytest
from fastapi.testclient import TestClient

import server

ORIGIN = 'http://testserver'
OLD_PASSWORD = 'Former account password 42!'
NEW_PASSWORD = 'Replacement account password 73!'


@pytest.fixture
def account(tmp_path):
    app = server.create_app(tmp_path / 'race.sqlite3', ORIGIN, invite='', translation_key='')
    with TestClient(app, headers={'Origin': ORIGIN}) as owner:
        registered = owner.post('/api/register', json={'handle': 'alice', 'password': OLD_PASSWORD})
        assert registered.status_code == 201
        data = registered.json()
        owner.headers['X-CSRF-Token'] = data['csrf']
        yield app, owner, data['recoveryCode']


def reset_during_password_check(monkeypatch, app, code):
    original = server.password_matches
    completed = []
    recovery_client = TestClient(app, headers={'Origin': ORIGIN})

    def interleaved(password, encoded):
        matched = original(password, encoded)
        if matched and password == OLD_PASSWORD and not completed:
            # Simulates a second request committing its reset after the first
            # request read/verified the old hash but before its protected write.
            completed.append(True)
            result = recovery_client.post('/api/recover', json={
                'handle': 'alice', 'code': code, 'password': NEW_PASSWORD,
            })
            assert result.status_code == 200, result.text
        return matched

    monkeypatch.setattr(server, 'password_matches', interleaved)
    return completed


def test_old_password_cannot_mint_a_session_after_recovery_commits(account, monkeypatch):
    app, owner, code = account
    completed = reset_during_password_check(monkeypatch, app, code)
    login = TestClient(app, headers={'Origin': ORIGIN})
    result = login.post('/api/login', json={'handle': 'alice', 'password': OLD_PASSWORD})
    assert completed
    assert result.status_code == 401
    assert login.get('/api/session').json()['user'] is None
    assert owner.get('/api/session').json()['user'] is None
    with sqlite3.connect(app.state.db_path) as db:
        assert db.execute('SELECT count(*) FROM sessions').fetchone()[0] == 0
    assert login.post('/api/login', json={'handle': 'alice', 'password': NEW_PASSWORD}).status_code == 200


def test_old_password_cannot_delete_account_after_recovery_commits(account, monkeypatch):
    app, owner, code = account
    completed = reset_during_password_check(monkeypatch, app, code)
    result = owner.request('DELETE', '/api/account', json={'password': OLD_PASSWORD})
    assert completed
    assert result.status_code == 403
    with sqlite3.connect(app.state.db_path) as db:
        assert db.execute('SELECT count(*) FROM users').fetchone()[0] == 1
        assert db.execute('SELECT count(*) FROM sessions').fetchone()[0] == 0
    fresh = TestClient(app, headers={'Origin': ORIGIN})
    assert fresh.post('/api/login', json={'handle': 'alice', 'password': NEW_PASSWORD}).status_code == 200
