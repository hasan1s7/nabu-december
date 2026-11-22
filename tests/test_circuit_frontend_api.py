"""Real HTTP/SQLite tests of learner-facing commands and the shared scorer."""
import json
from pathlib import Path
import sqlite3
import subprocess
import uuid

import pytest

from test_social import env, PASSWORD
from test_circuit_backend import successful, catalogue, scene, set_preferences, intake


@pytest.fixture(autouse=True)
def immutable_test_release(monkeypatch):
    # Parallel UI development must not simulate a release halfway through an
    # attempt. The existing backend suite separately exercises real code pins.
    import circuit_backend
    monkeypatch.setattr(circuit_backend, 'implementation_hash', lambda: 'test-release')


def start(client, source, **changes):
    body = {'requestId': str(uuid.uuid4()), 'language': source['language'],
            'contentId': source['contentId'], 'sessionId': str(uuid.uuid4()),
            'taskRef': source['reviewedTasks'][0]['taskRef']}
    body.update(changes)
    return client.post('/api/circuit/practice/start', json=body)


def action(client, item, operation, **changes):
    body = {'requestId': str(uuid.uuid4()), 'expectedRevision': item['revision'], **changes}
    return client.post('/api/circuit/practice/' + item['id'] + '/' + operation, json=body)


def event_rows(client):
    return successful(client.get('/api/content-progress'))['events']


@pytest.fixture(scope='module')
def correct_choices():
    program = "import {SUPPORT_TASKS} from './public/nabu-support-tasks.js';console.log(JSON.stringify(Object.fromEntries(SUPPORT_TASKS.map(t=>[t.id,t.correctChoice]))));"
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', program], cwd=Path(__file__).resolve().parents[1], text=True))


@pytest.mark.parametrize('language', ['en', 'ar', 'zh-CN', 'fr', 'ru', 'es', 'de', 'it', 'ja', 'ko', 'pt', 'tr'])
def test_registered_languages_have_real_help_save_answer_and_return(env, correct_choices, language):
    _, new, _ = env
    client = new('circuit_learner')
    source = scene(client, language)
    kept = successful(client.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': source['contentId'], 'mode': 'practice'}))
    item = successful(start(client, source))['attempt']
    assert item['task']['language'] == language
    assert 'correctChoice' not in item['task'] and 'rubric' not in item['task']
    assert all('text' not in cue for cue in item['task']['supports'] if cue['visibility'] == 'hidden')
    response = successful(action(client, item, 'answer', response={'choice': correct_choices[item['task']['taskRef']['id']]}))
    assert response['result']['scoring']['outcome'] == 'correct'
    assert response['result']['independent'] is True
    assert response['snapshot']['ladder']['reading']['retention']['status'] == 'not-yet-due'
    readonly = successful(start(client, source, readOnly=True))['attempt']
    helped = successful(action(client, readonly, 'support', supportId='translation'))
    assert helped['support']['text']
    saved = successful(client.get('/api/circuit/saved', params={'language': language}))
    assert len(saved['items']) == 1 and saved['items'][0]['language'] == language
    assert saved['items'][0]['dueAt'] == kept['dueAt']
    assert saved['items'][0]['source']['previewOnly'] is True
    assert len([row for row in event_rows(client) if row.get('cycle', {}).get('observation') == 'response']) == 1


def test_language_parameterization_matches_authoritative_registry(env):
    _, new, _ = env
    client = new('circuit_learner')
    assert {x['code'] for x in catalogue(client)['languages']} == {'en','ar','zh-CN','fr','ru','es','de','it','ja','ko','pt','tr'}


def test_assistance_is_recorded_before_answer_and_frozen_after_feedback(env, correct_choices):
    _, new, _ = env
    client = new('circuit_learner'); source = scene(client)
    item = successful(start(client, source))['attempt']
    item = successful(action(client, item, 'support', supportId='translation'))['attempt']
    result = successful(action(client, item, 'answer', response={'choice': correct_choices[item['task']['taskRef']['id']]}))
    assert result['result']['independent'] is False
    assert 'translation' in result['result']['assistance']['extra']
    assert result['snapshot']['ladder']['reading']['demonstratedContexts'] == 0
    before = next(row for row in event_rows(client) if row['id'] == result['result']['eventId'])
    successful(action(client, result['attempt'], 'support', supportId='translation'))
    after = next(row for row in event_rows(client) if row['id'] == result['result']['eventId'])
    assert after == before


def test_read_only_help_is_not_presented_as_practice_and_cannot_be_graded(env):
    _, new, _ = env
    client = new('circuit_learner'); item = successful(start(client, scene(client), readOnly=True))['attempt']
    assert action(client, item, 'answer', response={'choice': 0}).status_code == 422
    rows = event_rows(client)
    assert any(row['cycle']['observation'] == 'encounter' for row in rows)
    assert not any(row['cycle']['observation'] in ('task-presented', 'response') for row in rows)


def test_start_and_answer_retry_once_and_conflicting_answers_are_rejected(env, correct_choices):
    _, new, _ = env
    client = new('circuit_learner'); source = scene(client)
    request_id = str(uuid.uuid4()); session_id = str(uuid.uuid4())
    first = successful(start(client, source, requestId=request_id, sessionId=session_id))
    assert successful(start(client, source, requestId=request_id, sessionId=session_id)) == first
    item = first['attempt']; command_id = str(uuid.uuid4())
    response = {'choice': correct_choices[item['task']['taskRef']['id']]}
    first_answer = successful(action(client, item, 'answer', requestId=command_id, response=response))
    assert successful(action(client, item, 'answer', requestId=command_id, response=response)) == first_answer
    assert action(client, item, 'answer', requestId=command_id, response={'choice': 99}).status_code == 409
    assert action(client, first_answer['attempt'], 'answer', response=response).status_code == 409
    assert sum(row.get('cycle', {}).get('observation') == 'response' for row in event_rows(client)) == 1


def test_owner_isolation_saved_pagination_and_cancel_without_runtime(env, monkeypatch):
    import circuit_backend
    _, new, _ = env
    client, other = new('circuit_learner'), new('circuit_other')
    sources = catalogue(client)['scenes'][:2]
    for source in sources:
        successful(client.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': source['contentId'], 'mode': 'reference'}))
    saved = successful(client.get('/api/circuit/saved', params={'limit': 1}))
    assert saved['total'] == 2 and saved['nextOffset'] == 1
    assert successful(other.get('/api/circuit/saved'))['items'] == []
    item = successful(start(client, sources[0]))['attempt']
    assert other.get('/api/circuit/practice/' + item['id']).status_code == 404
    assert action(other, item, 'support', supportId='translation').status_code == 404
    monkeypatch.setattr(circuit_backend, 'run_worker', lambda _: (_ for _ in ()).throw(RuntimeError('down')))
    monkeypatch.setattr(circuit_backend, 'implementation_hash', lambda: (_ for _ in ()).throw(FileNotFoundError()))
    cancelled = successful(action(client, item, 'cancel'))
    assert cancelled['attempt']['status'] == 'cancelled' and cancelled['learningEvidenceCreated'] is False


def test_arbitrary_source_cannot_borrow_authored_task_and_valid_source_locator_returns(env):
    _, new, _ = env
    client = new('circuit_learner'); authored = scene(client)
    raw = intake(client, sourceUrl='https://example.org/read#part-two', seconds=42)
    assert raw['source']['sourceUrl'] == 'https://example.org/read#part-two'
    assert raw['source']['seconds'] == 42
    assert start(client, authored, contentId=raw['contentId']).status_code == 422
    assert intake(client, title='Same text, other source', sourceUrl='https://example.org/other')['contentId'] != raw['contentId']
    for url in ['javascript:alert(1)', 'https://user:pass@example.org/', 'file:///tmp/private']:
        assert client.post('/api/circuit/intake', json={'requestId': str(uuid.uuid4()), 'language': 'es', 'text': 'hola', 'sourceUrl': url}).status_code == 422


def test_attempts_are_cleared_with_circuit_history_and_account_deletion(env):
    app, new, _ = env
    client = new('circuit_learner'); item = successful(start(client, scene(client)))['attempt']
    successful(client.request('DELETE', '/api/circuit/history', json={'confirm': 'delete-circuit-history'}))
    assert client.get('/api/circuit/practice/' + item['id']).status_code == 404
    assert event_rows(client), 'History deletion must preserve existing evidence in its original store.'
    successful(start(client, scene(client)))
    successful(client.request('DELETE', '/api/account', json={'password': PASSWORD}))
    with sqlite3.connect(app.state.db_path) as connection:
        assert connection.execute('SELECT COUNT(*) FROM circuit_attempts').fetchone()[0] == 0


def test_user_goal_and_direction_preferences_gate_requested_practice(env):
    _, new, _ = env
    client = new('circuit_learner'); source = scene(client)
    set_preferences(client, directions=['speaking'])
    assert start(client, source).status_code == 422
    assert start(client, source, readOnly=True).status_code == 200


def test_cancelling_a_revealed_check_preserves_help_without_recording_a_failed_answer(env):
    _, new, _ = env
    client = new('practice_cancelled')
    source = scene(client, 'ar')
    item = successful(start(client, source))['attempt']
    revealed = successful(action(client, item, 'support', supportId='translation'))
    assert revealed['learningEvidenceCreated'] is False
    item = revealed['attempt']
    before = event_rows(client)
    assert any(event.get('cycle', {}).get('observation') == 'support-opened' for event in before)
    body = {'requestId': str(uuid.uuid4()), 'expectedRevision': item['revision']}
    path = '/api/circuit/practice/' + item['id'] + '/cancel'
    closed = successful(client.post(path, json=body))
    assert successful(client.post(path, json=body)) == closed, 'Lost closure receipts replay exactly.'
    assert closed['attempt']['status'] == 'cancelled'
    assert closed['attempt']['result'] is None and closed['learningEvidenceCreated'] is False
    assert event_rows(client) == before, 'Cancellation must not change assistance or invent a response.'
    assert action(client, closed['attempt'], 'answer', response={'choice': 0}).status_code == 409
    snapshot = successful(client.post('/api/circuit/snapshot', json={
        'sessionId': str(uuid.uuid4()), 'language': source['language'], 'contentId': source['contentId']}))
    assert snapshot['belief']['directJointObservations'] == 0
    assert all(value['demonstratedContexts'] == 0 for value in snapshot['ladder'].values())


def test_abandoned_unanswered_attempt_survives_service_reconstruction_without_an_outcome(env):
    from fastapi.testclient import TestClient
    from server import create_app

    app, new, _ = env
    client = new('practice_abandoned')
    source = scene(client, 'ja')
    opened = successful(start(client, source))['attempt']
    before = event_rows(client)
    assert not any(event.get('cycle', {}).get('observation') == 'response' for event in before)
    # Abruptly leaving a client cannot promise a cancellation acknowledgement.
    # Reconstruct the actual service over the same SQLite file without sending
    # an answer/cancel command, then inspect the persisted exact attempt.
    rebuilt = create_app(app.state.db_path, 'http://testserver', invite='', translation_key='')
    with TestClient(rebuilt, headers={'Origin': 'http://testserver'}) as resumed:
        login = successful(resumed.post('/api/login', json={'handle': 'practice_abandoned', 'password': PASSWORD}))
        resumed.headers['X-CSRF-Token'] = login['csrf']
        resumed.headers['X-Nabu-Account'] = login['user']['id']
        attempt = successful(resumed.get('/api/circuit/practice/' + opened['id']))['attempt']
        assert attempt == opened and attempt['status'] == 'open' and attempt['result'] is None
        assert event_rows(resumed) == before
        snapshot = successful(resumed.post('/api/circuit/snapshot', json={
            'sessionId': str(uuid.uuid4()), 'language': source['language'], 'contentId': source['contentId']}))
        assert snapshot['belief']['directJointObservations'] == 0
        assert all(value['demonstratedContexts'] == 0 for value in snapshot['ladder'].values())
        cancelled = successful(action(resumed, attempt, 'cancel'))
        assert cancelled['learningEvidenceCreated'] is False and cancelled['attempt']['result'] is None
        assert event_rows(resumed) == before
