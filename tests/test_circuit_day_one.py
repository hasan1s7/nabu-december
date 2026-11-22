"""Day One resume/goal integration against authenticated HTTP and real SQLite.

No real accounts, external providers, or fabricated learning outcomes are used.
"""
import copy
import json
import sqlite3
import uuid

import pytest
from fastapi.testclient import TestClient

from server import create_app
from test_social import env, PASSWORD, put
from test_intents import team, content, saved as save_intent, edit as edit_intent
from test_circuit_backend import (successful, intake, scene, catalogue, prepared,
                                 command, set_preferences, snapshot)


@pytest.fixture(autouse=True)
def fixed_release_for_parallel_work(monkeypatch):
    import circuit_backend
    monkeypatch.setattr(circuit_backend, 'implementation_hash', lambda: 'day-one-test-release')


def ref(source):
    return {k: source[k] for k in ('contentId', 'version', 'language')}


def workspace(client, tenant=None):
    return successful(client.get('/api/circuit/workspace', params={'tenantId': tenant} if tenant else {}))


def workspace_body(client, source=None, tenant=None, **changes):
    current = workspace(client, tenant)
    value = copy.deepcopy(current['workspace'])
    value['intentRef'] = current['goal']['intentRef'] if current['goal'] else None
    if source is not None:
        value['sourceRef'] = ref(source)
    value.update(changes)
    return {'requestId': str(uuid.uuid4()), 'expectedRevision': current['revision'],
            'tenantId': tenant, 'workspace': value}


def goal_body(**changes):
    body = {'requestId': str(uuid.uuid4()), 'tenantId': None, 'expectedIntentRef': None,
            'goal': {'activity': 'Understand the words in this song.',
                     'destination': 'Recognize the chorus without translation',
                     'timeHorizon': 'In two days', 'language': 'zh-CN',
                     'modalities': ['listening'], 'minutes': 10,
                     'explanationLanguage': 'en', 'sourceRef': None}}
    body.update(changes)
    return body


def login(client, handle):
    result = successful(client.post('/api/login', json={'handle': handle, 'password': PASSWORD}))
    client.headers['X-CSRF-Token'] = result['csrf']
    client.headers['X-Nabu-Account'] = result['user']['id']


def test_workspace_and_goal_require_existing_auth_csrf_and_account_guards(env):
    _, new, anonymous = env
    assert anonymous.get('/api/circuit/workspace').status_code == 401
    assert anonymous.post('/api/circuit/goal', json=goal_body()).status_code == 401
    owner = new('day_one_owner')
    body = workspace_body(owner)
    csrf = owner.headers.pop('X-CSRF-Token')
    assert owner.put('/api/circuit/workspace', json=body).status_code == 403
    owner.headers['X-CSRF-Token'] = csrf
    owner.headers['X-Nabu-Account'] = str(uuid.uuid4())
    assert owner.get('/api/circuit/workspace').status_code == 409


def test_default_workspace_is_unmapped_and_read_has_no_side_effect(env):
    app, new, _ = env
    owner = new('day_one_owner')
    with sqlite3.connect(app.state.db_path) as conn:
        before = list(conn.iterdump())
    result = workspace(owner)
    assert result['revision'] == 0 and result['updatedAt'] is None
    assert result['workspace']['productMode'] is None
    assert result['workspace']['sourceRef'] is None and result['goal'] is None
    assert result['productModeMapping'] == 'unverified'
    with sqlite3.connect(app.state.db_path) as conn:
        assert list(conn.iterdump()) == before
    features = catalogue(owner)['features']
    assert features['workspace'] == {'schemaVersion': 1, 'method': 'PUT'}
    assert features['goal'] == {'schemaVersion': 1, 'method': 'POST', 'supportsDeadline': True}


def test_resume_is_idempotent_revision_guarded_and_owner_private(env):
    app, new, _ = env
    owner, other = new('day_one_owner'), new('day_one_other')
    source = intake(owner, language='zh-CN', text='你好😀世界', selectionStart=2, selectionEnd=4)['source']
    body = workspace_body(owner, source, position={'selectionStart': 2, 'selectionEnd': 4, 'seconds': 42, 'scrollFraction': .4}, minutes=10, explanationLanguage='en')
    first = successful(owner.put('/api/circuit/workspace', json=body))
    assert first['revision'] == 1 and first['workspace']['sourceRef'] == ref(source)
    assert successful(owner.put('/api/circuit/workspace', json=body)) == first
    changed = copy.deepcopy(body); changed['workspace']['space'] = 'saved'
    assert owner.put('/api/circuit/workspace', json=changed).status_code == 409
    changed['requestId'] = str(uuid.uuid4())
    assert owner.put('/api/circuit/workspace', json=changed).status_code == 409
    assert workspace(other)['revision'] == 0
    assert other.put('/api/circuit/workspace', json=workspace_body(other, source)).status_code == 404
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM content_events').fetchone()[0] == 0


@pytest.mark.parametrize('change,status', [
    ({'position': {'selectionStart': 3, 'selectionEnd': 4}}, 422),
    ({'position': {'selectionStart': 0, 'selectionEnd': 200}}, 422),
    ({'position': {'selectionStart': 0}}, 422),
    ({'position': {'seconds': -1}}, 422),
    ({'position': {'scrollFraction': 1.5}}, 422),
    ({'productMode': 'invented-mode'}, 422),
    ({'minutes': 0}, 422),
    ({'explanationLanguage': 'xx'}, 422),
])
def test_workspace_rejects_invalid_locators_or_unverified_modes(env, change, status):
    _, new, _ = env
    owner = new('day_one_owner')
    source = intake(owner, text='你好😀世界', language='zh-CN')['source']
    body = workspace_body(owner, source, **change)
    assert owner.put('/api/circuit/workspace', json=body).status_code == status
    assert workspace(owner)['revision'] == 0


def test_source_versions_and_changes_preserve_original_capture_and_saved_event(env):
    app, new, _ = env
    owner = new('day_one_owner')
    original = intake(owner, text='今天我想听歌。', language='zh-CN', sourceUrl='https://example.org/song', seconds=42)['source']
    successful(owner.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': original['contentId'], 'mode': 'reference'}))
    before = successful(owner.get('/api/content-progress'))['events']
    old = successful(owner.put('/api/circuit/workspace', json=workspace_body(owner, original)))
    stale = workspace_body(owner, original)
    stale['workspace']['sourceRef']['version'] += 1
    assert owner.put('/api/circuit/workspace', json=stale).status_code == 409
    wrong_language = workspace_body(owner, original)
    wrong_language['workspace']['sourceRef']['language'] = 'es'
    assert owner.put('/api/circuit/workspace', json=wrong_language).status_code == 422
    revised = intake(owner, text='今天我想学这首歌。', language='zh-CN', sourceUrl='https://example.org/song', seconds=42)['source']
    assert revised['contentId'] != original['contentId']
    assert successful(owner.put('/api/circuit/workspace', json=workspace_body(owner, revised)))['revision'] == old['revision'] + 1
    assert successful(owner.get('/api/content-progress'))['events'] == before
    with sqlite3.connect(app.state.db_path) as conn:
        stored = json.loads(conn.execute('SELECT payload FROM circuit_inputs WHERE content_id=?', (original['contentId'],)).fetchone()[0])
    assert stored == original


def test_goals_use_existing_intents_and_preserve_unknowns_and_retry_identity(env):
    app, new, _ = env
    owner = new('day_one_owner')
    body = goal_body()
    first = successful(owner.post('/api/circuit/goal', json=body))
    assert first['intent']['revision'] == 1
    assert first['intent']['timeHorizon'] == 'In two days'
    assert first['intent']['constraints'] == ['time-budget-seconds:600']
    assert first['intent']['preferences'] == ['explanation-language:en']
    assert first['learningEvidenceCreated'] is False
    assert successful(owner.post('/api/circuit/goal', json=body)) == first
    current = workspace(owner)
    assert current['goal']['minutes'] == 10 and current['goal']['explanationLanguage'] == 'en'
    intents = successful(owner.get('/api/intents'))
    assert len(intents['intents']) == 1 and intents['selection']['intentId'] == first['intent']['id']
    assert intents['intents'][0] == first['intent']
    changed = goal_body(expectedIntentRef=first['goal']['intentRef'])
    changed['goal']['destination'] = None
    changed['goal']['timeHorizon'] = None
    second = successful(owner.post('/api/circuit/goal', json=changed))
    assert second['intent']['id'] == first['intent']['id'] and second['intent']['revision'] == 2
    assert second['intent']['destination'] is None
    assert second['intent']['objectiveStatus'] == 'explicit', 'The immediate activity is explicit even without a broader destination.'
    assert second['intent']['provenance']['fields']['destination'] == {'status': 'unknown', 'source': 'none', 'evidence': None}
    assert owner.post('/api/circuit/goal', json=goal_body(expectedIntentRef=first['goal']['intentRef'])).status_code == 409
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM content_events').fetchone()[0] == 0


def test_goal_facade_preserves_unrelated_constraints_and_checks_source_ownership(env):
    _, new, _ = env
    owner, other = new('day_one_owner'), new('day_one_other')
    prior = save_intent(owner, content(constraints=['no interruptions'], preferences=['large text']))
    private = intake(other, text='今天我想听歌。', language='zh-CN')['source']
    body = goal_body(expectedIntentRef={'id': prior['id'], 'revision': prior['revision']})
    body['goal']['sourceRef'] = ref(private)
    assert owner.post('/api/circuit/goal', json=body).status_code == 404
    body['goal']['sourceRef'] = None
    result = successful(owner.post('/api/circuit/goal', json=body))
    assert result['intent']['constraints'] == ['no interruptions', 'time-budget-seconds:600']
    assert result['intent']['preferences'] == ['large text', 'explanation-language:en']
    state = snapshot(owner, language='zh-CN', context={'boundary': True})
    assert state['selected']['action'] == 'continue'
    assert 'goal-excludes-interruptions' in state['selected']['reasonCodes']


def test_goal_and_workspace_registry_coverage(env):
    _, new, _ = env
    owner = new('day_one_owner')
    data = catalogue(owner)
    previous = None
    covered = set()
    for language in data['languages']:
        code = language['code']
        source = next(row for row in data['scenes'] if row['language'] == code)
        body = goal_body(expectedIntentRef=previous)
        body['goal'].update(language=code, explanationLanguage=code, sourceRef=ref(source), modalities=['reading'])
        goal = successful(owner.post('/api/circuit/goal', json=body))
        previous = goal['goal']['intentRef']
        saved = successful(owner.put('/api/circuit/workspace', json=workspace_body(owner, source, explanationLanguage=code)))
        assert saved['workspace']['sourceRef']['language'] == code
        assert saved['goal']['language'] == code
        covered.add(code)
    assert covered == {row['code'] for row in data['languages']}


def test_compact_goal_form_preserves_inferred_provenance_and_fails_atomically_at_limits(env):
    _, new, _ = env
    owner = new('day_one_owner')
    original = content(constraints=['provider suggestion'])
    original['provenance']['fields']['constraints'] = {'status': 'inferred', 'source': 'provider'}
    prior = save_intent(owner, original)
    changed = successful(owner.post('/api/circuit/goal', json=goal_body(expectedIntentRef={'id': prior['id'], 'revision': prior['revision']})))
    assert changed['intent']['provenance']['fields']['constraints']['status'] == 'inferred'
    assert changed['intent']['constraints'] == ['provider suggestion', 'time-budget-seconds:600']
    full = save_intent(owner, content(constraints=['rule-' + str(i) for i in range(12)]))
    body = goal_body(expectedIntentRef={'id': full['id'], 'revision': full['revision']})
    assert owner.post('/api/circuit/goal', json=body).status_code == 422
    assert workspace(owner)['intentContext']['immediateIntent'] == full


@pytest.mark.parametrize('change_through', ['circuit', 'existing-intent-api', 'explore'])
def test_goal_change_cancels_old_offer_from_actual_stored_selection(env, monkeypatch, change_through):
    import circuit_backend
    _, new, _ = env
    owner = new('day_one_owner')
    initial = successful(owner.post('/api/circuit/goal', json=goal_body()))
    source = scene(owner, 'zh-CN')
    record = prepared(owner, mode='live', language='zh-CN', contentId=source['contentId'], context={'requested': True, 'goalMode': 'practice'})
    if change_through == 'circuit':
        changed = goal_body(expectedIntentRef=initial['goal']['intentRef'])
        changed['goal']['activity'] = 'Just understand the meaning now.'
        successful(owner.post('/api/circuit/goal', json=changed))
    elif change_through == 'existing-intent-api':
        successful(edit_intent(owner, initial['intent'], timeHorizon='Tomorrow'))
    else:
        successful(owner.post('/api/circuit/goal', json=goal_body(expectedIntentRef=initial['goal']['intentRef'], goal=None)))
    monkeypatch.setattr(circuit_backend, 'run_worker', lambda _: (_ for _ in ()).throw(RuntimeError('inference unavailable')))
    result = successful(command(owner, record, 'deliver', context={'requested': True, 'goalMode': 'practice'}))
    assert result['intervention']['status'] == 'cancelled'
    assert result['decision']['result']['selected']['reasonCodes'] == ['goal-changed-since-preparation']
    assert result['learningEvidenceCreated'] is False
    assert successful(owner.post('/api/circuit/decisions/' + result['decision']['id'] + '/replay', json={}))['matched'] is True


def test_workspace_rejects_stale_goal_without_silently_overwriting_it(env):
    _, new, _ = env
    owner = new('day_one_owner')
    old_body = workspace_body(owner)
    saved_goal = successful(owner.post('/api/circuit/goal', json=goal_body()))
    assert owner.put('/api/circuit/workspace', json=old_body).status_code == 409
    fresh = workspace_body(owner)
    assert successful(owner.put('/api/circuit/workspace', json=fresh))['workspace']['intentRef'] == saved_goal['goal']['intentRef']
    successful(owner.post('/api/circuit/goal', json=goal_body(expectedIntentRef=saved_goal['goal']['intentRef'], goal=None)))
    state = workspace(owner)
    assert state['goal'] is None and state['intentStatus'] == 'changed'


def test_goal_deletion_does_not_leave_private_text_in_retry_receipts(env):
    app, new, _ = env
    owner = new('day_one_owner')
    request = goal_body()
    request['goal']['activity'] = 'PRIVATE DAY ONE GOAL TEXT FOR DELETION'
    saved = successful(owner.post('/api/circuit/goal', json=request))
    resume = workspace_body(owner, scene(owner))
    first = successful(owner.put('/api/circuit/workspace', json=resume))
    with sqlite3.connect(app.state.db_path) as conn:
        receipts = [row[0] for row in conn.execute('SELECT result FROM circuit_commands WHERE owner_user_id=?', (owner.headers['X-Nabu-Account'],))]
    assert all(request['goal']['activity'] not in row for row in receipts)
    successful(owner.request('DELETE', '/api/intents/' + saved['intent']['id'], json={'revision': saved['intent']['revision']}))
    assert workspace(owner)['goal'] is None
    assert owner.post('/api/circuit/goal', json=request).status_code == 409
    retry = successful(owner.put('/api/circuit/workspace', json=resume))
    assert retry['revision'] == first['revision'] and retry['workspace'] == first['workspace']
    assert retry['goal'] is None and retry['intentStatus'] == 'changed'
    assert request['goal']['activity'] not in json.dumps(retry)


def test_revoked_team_cannot_read_mutate_or_retry_workspace_and_goal(env):
    app, new, _ = env
    owner, member = new('day_one_owner'), new('day_one_member')
    team(owner, 'day-one-team', member)
    goal_request = goal_body(tenantId='day-one-team')
    successful(member.post('/api/circuit/goal', json=goal_request))
    body = workspace_body(member, scene(member), tenant='day-one-team')
    successful(member.put('/api/circuit/workspace', json=body))
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('DELETE FROM decision_memberships WHERE tenant_id=? AND user_id=?', ('day-one-team', member.headers['X-Nabu-Account']))
    assert member.get('/api/circuit/workspace', params={'tenantId': 'day-one-team'}).status_code == 403
    assert member.put('/api/circuit/workspace', json=body).status_code == 403
    assert member.post('/api/circuit/goal', json=goal_request).status_code == 403


def test_resume_goals_and_keep_survive_server_restart(env):
    app, new, _ = env
    owner = new('day_one_owner')
    source = intake(owner, text='今天我想听歌。', language='zh-CN', sourceUrl='https://example.org/song', seconds=42)['source']
    goal = goal_body(); goal['goal']['sourceRef'] = ref(source)
    successful(owner.post('/api/circuit/goal', json=goal))
    successful(owner.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': source['contentId'], 'mode': 'reference'}))
    expected = successful(owner.put('/api/circuit/workspace', json=workspace_body(owner, source, position={'seconds': 48})))
    second = create_app(app.state.db_path, 'http://testserver', invite='', translation_key='')
    with TestClient(second, headers={'Origin': 'http://testserver'}) as client:
        login(client, 'day_one_owner')
        assert workspace(client) == expected
        saved = successful(client.get('/api/circuit/saved'))['items']
        assert len(saved) == 1 and saved[0]['contentId'] == source['contentId']
        assert snapshot(client, contentId=source['contentId'], language='zh-CN')['card']['source']['text'] == source['text']


def test_additive_upgrade_of_populated_database_copy_retains_cards_events_and_version(env, tmp_path):
    app, new, _ = env
    owner = new('day_one_owner')
    card = put(owner)
    source = scene(owner)
    successful(owner.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': source['contentId'], 'mode': 'reference'}))
    original_events = successful(owner.get('/api/content-progress'))['events']
    target = tmp_path / 'pre-day-one-copy.sqlite3'
    with sqlite3.connect(app.state.db_path) as before, sqlite3.connect(target) as older:
        before.backup(older)
        older.execute('DROP TABLE circuit_workspaces')
        original_version = older.execute('PRAGMA user_version').fetchone()[0]
    upgraded = create_app(target, 'http://testserver', invite='', translation_key='')
    with TestClient(upgraded, headers={'Origin': 'http://testserver'}) as client:
        login(client, 'day_one_owner')
        assert successful(client.get('/api/library'))['cards'][0] == card
        assert successful(client.get('/api/content-progress'))['events'] == original_events
        assert workspace(client)['revision'] == 0
        successful(client.put('/api/circuit/workspace', json=workspace_body(client, source)))
    with sqlite3.connect(target) as after:
        assert after.execute('PRAGMA user_version').fetchone()[0] == original_version
        assert after.execute('SELECT COUNT(*) FROM circuit_workspaces').fetchone()[0] == 1


def test_history_deletion_and_account_deletion_cover_new_data(env):
    app, new, _ = env
    owner, other = new('day_one_owner'), new('day_one_other')
    uid = owner.headers['X-Nabu-Account']
    for client in (owner, other):
        successful(client.post('/api/circuit/goal', json=goal_body()))
        successful(client.put('/api/circuit/workspace', json=workspace_body(client, scene(client))))
    assert successful(owner.get('/api/circuit/export'))['workspaces']
    successful(owner.request('DELETE', '/api/circuit/history', json={'confirm': 'delete-circuit-history'}))
    assert workspace(owner)['revision'] == 0 and workspace(owner)['goal'] is not None
    assert workspace(other)['revision'] == 1
    successful(owner.put('/api/circuit/workspace', json=workspace_body(owner, scene(owner))))
    successful(owner.request('DELETE', '/api/account', json={'password': PASSWORD}))
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM circuit_workspaces WHERE owner_user_id=?', (uid,)).fetchone()[0] == 0
        assert conn.execute('SELECT COUNT(*) FROM nabu_intents WHERE owner_user_id=?', (uid,)).fetchone()[0] == 0
    assert workspace(other)['revision'] == 1


def test_explicit_goal_budget_caps_optional_help_without_claiming_media_time(env):
    _, new, _ = env
    owner = new('day_one_owner')
    body = goal_body(); body['goal'].update(language='es', modalities=['reading'], minutes=1)
    successful(owner.post('/api/circuit/goal', json=body))
    set_preferences(owner, maxSecondsPerSession=180)
    state = snapshot(owner)
    assert state['preferences']['maxSecondsPerSession'] == 60
    assert state['burden']['estimatedSeconds'] == 0
    assert state['evidenceSummary']['responses'] == 0
    assert state['evidenceSummary']['knowledgeFromNonClicks'] is False


def test_practice_start_records_replayable_choice_once_and_keeps_requested_task_distinct(env):
    app, new, _ = env
    owner = new('day_one_owner')
    source = scene(owner)
    initial = snapshot(owner, contentId=source['contentId'], context={'goalMode': 'practice', 'requested': True})
    candidates = [c for c in initial['candidates'] if c['eligible'] and c.get('taskRef')]
    requested = next((c for c in candidates if c['taskRef'] != initial['selected'].get('taskRef')), candidates[0])
    body = {'requestId': str(uuid.uuid4()), 'language': source['language'], 'contentId': source['contentId'],
            'sessionId': str(uuid.uuid4()), 'taskRef': requested['taskRef']}
    first = successful(owner.post('/api/circuit/practice/start', json=body))
    assert first['decision']['stage'] == 'practice-start' and first['decision']['interventionId'] is None
    assert first['attempt']['decisionId'] == first['decision']['id']
    assert first['requestedTaskRef'] == requested['taskRef']
    assert first['attempt']['task']['taskRef'] == requested['taskRef']
    assert first['recommendationFollowed'] is (first['decision']['result']['selected'].get('taskRef') == requested['taskRef'])
    assert successful(owner.post('/api/circuit/practice/start', json=body)) == first
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM circuit_decisions WHERE stage='practice-start'").fetchone()[0] == 1
    fetched = successful(owner.get('/api/circuit/decisions/' + first['attempt']['decisionId']))
    assert fetched == first['decision']
    replay = successful(owner.post('/api/circuit/decisions/' + first['attempt']['decisionId'] + '/replay', json={}))
    assert replay['matched'] is True
    assert replay['result'] == first['decision']['result']
    assert not any(e.get('cycle', {}).get('observation') == 'response' for e in successful(owner.get('/api/content-progress'))['events'])


def test_legacy_attempt_without_decision_reference_remains_readable(env):
    app, new, _ = env
    owner = new('day_one_owner')
    source = scene(owner)
    body = {'requestId': str(uuid.uuid4()), 'language': source['language'], 'contentId': source['contentId'],
            'sessionId': str(uuid.uuid4()), 'taskRef': source['reviewedTasks'][0]['taskRef']}
    item = successful(owner.post('/api/circuit/practice/start', json=body))['attempt']
    with sqlite3.connect(app.state.db_path) as conn:
        payload = json.loads(conn.execute('SELECT payload FROM circuit_attempts WHERE id=?', (item['id'],)).fetchone()[0])
        payload.pop('decisionId')
        conn.execute('UPDATE circuit_attempts SET payload=? WHERE id=?', (json.dumps(payload), item['id']))
    old = successful(owner.get('/api/circuit/practice/' + item['id']))['attempt']
    assert old['decisionId'] is None and old['task'] == item['task'] and old['status'] == 'open'
