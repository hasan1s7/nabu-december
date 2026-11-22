"""Beta feedback is an explicit note, never a response or automatic source copy."""
import json
import sqlite3
import uuid

from test_social import env, PASSWORD


def note(**extra):
    return {'requestId': str(uuid.uuid4()), 'category': 'confusing',
            'message': 'I expected the saved passage to reopen here.', **extra}


def test_feedback_is_private_idempotent_and_separate_from_learning(env):
    _, new, anonymous = env
    body = note()
    assert anonymous.post('/api/circuit/feedback', json=body).status_code == 401
    owner, other = new('feedback_owner'), new('feedback_other')
    before = owner.get('/api/content-progress').json()
    first = owner.post('/api/circuit/feedback', json=body)
    assert first.status_code == 200, first.text
    assert first.json()['status'] == 'received'
    assert owner.post('/api/circuit/feedback', json=body).json() == first.json()
    changed = {**body, 'message': 'Different note using the same identifier.'}
    assert owner.post('/api/circuit/feedback', json=changed).status_code == 409
    listing = owner.get('/api/circuit/feedback').json()
    assert listing['total'] == 1 and listing['items'][0]['context'] == {}
    assert listing['items'][0]['message'] == body['message']
    assert other.get('/api/circuit/feedback').json()['items'] == []
    assert owner.get('/api/content-progress').json() == before


def test_feedback_does_not_accept_implicit_private_attachments(env):
    _, new, _ = env
    owner = new('feedback_owner')
    body = note(context={'space': 'read', 'language': 'ar'})
    assert owner.post('/api/circuit/feedback', json=body).status_code == 200
    attached = note(context={'space': 'read', 'sourceText': 'PRIVATE PASSAGE'})
    assert owner.post('/api/circuit/feedback', json=attached).status_code == 422
    assert owner.post('/api/circuit/feedback', json=note(answer='PRIVATE ANSWER')).status_code == 422
    csrf = owner.headers.pop('X-CSRF-Token')
    assert owner.post('/api/circuit/feedback', json=note()).status_code == 403
    owner.headers['X-CSRF-Token'] = csrf
    assert owner.get('/api/circuit/feedback').json()['total'] == 1


def test_feedback_supports_unicode_limits_and_explicit_deletion(env):
    _, new, _ = env
    owner, other = new('feedback_owner'), new('feedback_other')
    body = note(message='😀' * 1000, context={'space': 'practice', 'language': 'zh-CN'})
    response = owner.post('/api/circuit/feedback', content=json.dumps(body, ensure_ascii=True), headers={'Content-Type': 'application/json'})
    assert response.status_code == 200, response.text
    assert owner.post('/api/circuit/feedback', json=note(message='😀' * 1001)).status_code == 422
    assert other.post('/api/circuit/feedback', json=note()).status_code == 200
    assert owner.request('DELETE', '/api/circuit/feedback', json={'confirm': 'delete-feedback'}).status_code == 200
    assert owner.get('/api/circuit/feedback').json()['total'] == 0
    assert other.get('/api/circuit/feedback').json()['total'] == 1


def test_account_deletion_removes_feedback(env):
    app, new, _ = env
    owner = new('feedback_owner')
    assert owner.post('/api/circuit/feedback', json=note()).status_code == 200
    assert owner.request('DELETE', '/api/account', json={'password': PASSWORD}).status_code == 200
    with sqlite3.connect(app.state.db_path) as connection:
        assert connection.execute('SELECT COUNT(*) FROM circuit_feedback').fetchone()[0] == 0
