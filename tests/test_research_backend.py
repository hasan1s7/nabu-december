"""Real authenticated SQLite + bounded Node integration; synthetic accounts only."""
from __future__ import annotations
import copy
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sqlite3
import time
import uuid

import pytest

from test_social import env, PASSWORD
from test_circuit_backend import set_preferences
from test_circuit_day_one import goal_body, workspace_body


SAMPLES = {'en': 'I read and I write.', 'ar': 'كاتب', 'zh-CN': '我读书，也写字。', 'fr': "Je comprends et j'aime",
           'ru': 'Я читаю и пишу.', 'es': 'Leo y escribo.', 'de': 'Ich lese und schreibe.', 'it': 'Leggo e scrivo.',
           'ja': '私は本を読み、字を書きます。', 'ko': '나는 책을 읽고 글을 쓴다.', 'pt': 'Eu leio e escrevo.', 'tr': 'Okurum ve yazarım.'}


def key():
    return str(uuid.uuid4())


def ok(response):
    assert response.status_code in (200, 201), response.text
    return response.json()


def imported(client, language='fr', text=None, **changes):
    body = {'requestId': key(), 'language': language, 'text': text if text is not None else SAMPLES[language], 'title': 'Synthetic test source'}
    body.update(changes)
    return ok(client.post('/api/circuit/intake', json=body))['source']


def ref(source):
    return {k: source[k] for k in ('contentId', 'version', 'language')}


def analyze(client, source, fixture=False, **changes):
    body = {'requestId': key(), 'sourceRef': ref(source), 'assessmentMode': 'synthetic-fixture' if fixture else 'unscored'}
    body.update(changes)
    return ok(client.post('/api/research/sources/analyze', json=body))['analysis']


def snap(client, analysis):
    return ok(client.post('/api/research/posterior/snapshot', json={'requestId': key(), 'analysisId': analysis['id']}))['receipt']


def start(client, analysis, family='unassisted-recognition', **changes):
    item = next(i for i in analysis['graph']['exercises'] if i['family'] == family)
    body = {'requestId': key(), 'analysisId': analysis['id'], 'itemId': item['id'], 'sessionId': key()}
    body.update(changes)
    return ok(client.post('/api/research/attempts/start', json=body))['attempt']


def prepare(client, analysis, source, **changes):
    context = {'sourceRef': ref(source), 'requested': True, 'requestedAction': 'practice', 'boundary': True, 'timeBudgetSeconds': 60}
    context.update(changes.pop('context', {}))
    body = {'requestId': key(), 'analysisId': analysis['id'], 'sessionId': key(), 'context': context, **changes}
    return ok(client.post('/api/research/interventions/prepare', json=body)), context


def transition(client, plan, context, operation='deliver', **changes):
    body = {'requestId': key(), 'expectedRevision': plan['revision'], 'context': context, **changes}
    return client.post('/api/research/interventions/' + plan['id'] + '/' + operation, json=body)


def test_anonymous_csrf_account_binding_and_owner_boundaries(env):
    _, new, anonymous = env
    assert anonymous.get('/api/research/capabilities').status_code == 401
    owner, other = new('research_owner'), new('research_other')
    source = imported(owner)
    assert other.post('/api/research/sources/analyze', json={'requestId': key(), 'sourceRef': ref(source)}).status_code == 404
    analysis = analyze(owner, source)
    assert other.get('/api/research/analyses/' + analysis['id']).status_code == 404
    csrf = owner.headers.pop('X-CSRF-Token')
    assert owner.post('/api/research/posterior/snapshot', json={'requestId': key(), 'analysisId': analysis['id']}).status_code == 403
    owner.headers['X-CSRF-Token'] = csrf
    owner.headers.pop('X-Nabu-Account')
    assert owner.get('/api/research/analyses/' + analysis['id']).status_code == 409


@pytest.mark.parametrize('language', sorted(SAMPLES))
def test_registry_source_graph_required_occurrence_proposal_and_replay(env, language):
    _, new, _ = env
    owner = new('language_' + language.replace('-', '_'))
    source = imported(owner, language)
    analysis = analyze(owner, source)
    assert analysis['graph']['source']['language'] == language
    assert analysis['graph']['productMode'] is None
    size = len(source['text'].encode('utf-16-le')) // 2
    resolved = ok(owner.post('/api/research/occurrences/resolve', json={'analysisId': analysis['id'], 'span': {'start': 0, 'end': size}}))
    assert resolved
    assert owner.get('/api/research/analyses/' + analysis['id'] + '/required-nodes').status_code == 200
    proposal = ok(owner.post('/api/research/exercises/propose', json={'analysisId': analysis['id'], 'timeBudgetSeconds': 60}))
    assert proposal['proposal']['selected']
    assert all(c['item']['language'] == language and not c['scoreAllowed'] for c in proposal['proposal']['selected'])
    receipt = snap(owner, analysis)
    replay = ok(owner.get('/api/research/receipts/' + receipt['id'] + '/replay'))
    assert replay['historicalResultVerified'] and replay['recomputedMatches'] is True
    assert ok(owner.get('/api/content-progress'))['events'] == []


def test_analysis_retries_and_reanalysis_do_not_reset_the_same_graph(env):
    app, new, _ = env
    owner = new('research_dedupe')
    source = imported(owner)
    body = {'requestId': key(), 'sourceRef': ref(source), 'assessmentMode': 'synthetic-fixture'}
    first = ok(owner.post('/api/research/sources/analyze', json=body))
    assert ok(owner.post('/api/research/sources/analyze', json=body)) == first
    assert analyze(owner, source, fixture=True)['id'] == first['analysis']['id']
    assert owner.post('/api/research/sources/analyze', json={**body, 'assessmentMode': 'unscored'}).status_code == 409
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_analyses').fetchone()[0] == 1


def test_default_draft_is_unscored_and_scoring_key_is_not_disclosed(env):
    _, new, _ = env
    owner = new('unscored_source')
    analysis = analyze(owner, imported(owner))
    assert all('expected' not in item['scoring'] for item in analysis['graph']['exercises'])
    attempt = start(owner, analysis)
    answer = ok(owner.post('/api/research/attempts/' + attempt['id'] + '/answer', json={
        'requestId': key(), 'expectedRevision': attempt['revision'], 'response': 'a'}))
    assert answer['result']['scoring']['score'] is None
    assert answer['posteriorReceipt']['result']['trace']['admittedObservationIds'] == []


def test_authored_fixture_gate_cannot_grade_unseen_material(env):
    _, new, _ = env
    owner = new('fixture_gate')
    source = imported(owner, text='An arbitrary new private passage.')
    response = owner.post('/api/research/sources/analyze', json={'requestId': key(), 'sourceRef': ref(source), 'assessmentMode': 'synthetic-fixture'})
    assert response.status_code == 422
    analysis = analyze(owner, source)
    assert all(i['reviewStatus'] == 'unscored' for i in analysis['graph']['exercises'])


def test_invalid_choice_rolls_back_and_lost_ack_retries_the_original_once(env):
    app, new, _ = env
    owner = new('answer_retry')
    analysis = analyze(owner, imported(owner), fixture=True)
    attempt = start(owner, analysis)
    path = '/api/research/attempts/' + attempt['id'] + '/answer'
    invalid = {'requestId': key(), 'expectedRevision': 1, 'response': 'not-an-offered-choice'}
    assert owner.post(path, json=invalid).status_code == 422
    assert ok(owner.get('/api/research/attempts/' + attempt['id']))['attempt']['status'] == 'open'
    body = {'requestId': key(), 'expectedRevision': 1, 'response': 'a'}
    first = ok(owner.post(path, json=body))
    # The server committed; pretend the client lost that acknowledgement.
    assert ok(owner.post(path, json=body)) == first
    assert owner.post(path, json={**body, 'response': 'b'}).status_code == 409
    assert owner.post(path, json={**body, 'requestId': key()}).status_code == 409
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 1
        assert conn.execute('SELECT COUNT(*) FROM content_events').fetchone()[0] == 0


def test_competing_duplicate_offline_answers_commit_one_observation(env):
    app, new, _ = env
    owner = new('parallel_answer')
    analysis = analyze(owner, imported(owner), fixture=True)
    attempt = start(owner, analysis)
    body = {'requestId': key(), 'expectedRevision': 1, 'response': 'b'}
    path = '/api/research/attempts/' + attempt['id'] + '/answer'
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: ok(owner.post(path, json=body)), range(2)))
    assert results[0] == results[1]
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 1


def test_exact_production_unknown_variant_abstains(env):
    _, new, _ = env
    owner = new('production_variant')
    analysis = analyze(owner, imported(owner), fixture=True)
    attempt = start(owner, analysis, family='construction-substitution')
    answer = ok(owner.post('/api/research/attempts/' + attempt['id'] + '/answer', json={
        'requestId': key(), 'expectedRevision': 1, 'response': 'Nous comprenons et nous aimons !'}))
    assert answer['result']['scoring']['score'] is None
    assert answer['result']['scoring']['status'] == 'abstained-unrecognized-variant'


def test_requested_help_is_only_support_when_unsolicited_disabled(env):
    _, new, _ = env
    owner = new('requested_help')
    source = imported(owner)
    analysis = analyze(owner, source)
    prepared, context = prepare(owner, analysis, source, context={'requestedAction': 'support'})
    result = prepared['receipt']['result']
    assert result['selected']['action'] == 'requested-support'
    assert all(c['item']['family'] == 'supported-interpretation' for c in result['proposal']['selected'])
    delivered = ok(transition(owner, prepared['plan'], context))
    assert delivered['plan']['status'] == 'delivered'


def test_explicit_zero_vs_unknown_time_and_no_consent_upgrade(env):
    _, new, _ = env
    owner = new('zero_time')
    source = imported(owner)
    analysis = analyze(owner, source)
    zero, _ = prepare(owner, analysis, source, context={'timeBudgetSeconds': 0})
    assert zero['receipt']['result']['selected']['action'] == 'no-intervention'
    unknown, _ = prepare(owner, analysis, source, context={'timeBudgetSeconds': None})
    assert unknown['receipt']['result']['proposal']['budget']['known'] is False
    unsolicited, context = prepare(owner, analysis, source, context={'requested': False, 'requestedAction': None})
    assert 'unsolicited-not-permitted' in unsolicited['receipt']['result']['constraints']['blockers']
    assert transition(owner, unsolicited['plan'], {**context, 'requested': True, 'requestedAction': 'practice'}).status_code == 409


def test_delivery_rechecks_lower_budget_and_permission_revocation(env):
    _, new, _ = env
    owner = new('delivery_recheck')
    source = imported(owner)
    analysis = analyze(owner, source)
    prepared, context = prepare(owner, analysis, source)
    cancelled = ok(transition(owner, prepared['plan'], {**context, 'timeBudgetSeconds': 0}))
    assert cancelled['plan']['status'] == 'cancelled'
    assert cancelled['receipt']['result']['selected']['estimatedSeconds'] == 0
    set_preferences(owner, unsolicitedEnabled=True)
    prepared, context = prepare(owner, analysis, source, context={'requested': False, 'requestedAction': None})
    set_preferences(owner, unsolicitedEnabled=False)
    cancelled = ok(transition(owner, prepared['plan'], context))
    assert cancelled['plan']['status'] == 'cancelled'
    assert 'unsolicited-not-permitted' in cancelled['receipt']['result']['constraints']['blockers']


def test_current_goal_and_workspace_source_changes_cancel_stale_work(env):
    _, new, _ = env
    owner = new('stale_goal')
    source = imported(owner)
    analysis = analyze(owner, source, fixture=True)
    attempt = start(owner, analysis)
    prepared, context = prepare(owner, analysis, source)
    other = imported(owner, 'ar')
    ok(owner.put('/api/circuit/workspace', json=workspace_body(owner, source=other)))
    assert owner.post('/api/research/attempts/' + attempt['id'] + '/answer', json={'requestId': key(), 'expectedRevision': 1, 'response': 'a'}).status_code == 409
    cancelled = ok(transition(owner, prepared['plan'], context))
    assert 'source-position-changed' in cancelled['receipt']['result']['constraints']['blockers']
    assert cancelled['plan']['status'] == 'cancelled'
    ok(owner.post('/api/research/attempts/' + attempt['id'] + '/cancel', json={'requestId': key(), 'expectedRevision': 1}))


def test_goal_change_has_its_own_cancellation_reason(env):
    _, new, _ = env
    owner = new('goal_changed')
    source = imported(owner)
    analysis = analyze(owner, source)
    prepared, context = prepare(owner, analysis, source)
    body = goal_body()
    body['goal'].update(language='fr', modalities=['reading'], sourceRef=ref(source))
    ok(owner.post('/api/circuit/goal', json=body))
    result = ok(transition(owner, prepared['plan'], context))
    assert 'goal-changed' in result['receipt']['result']['constraints']['blockers']


def test_direct_attempt_cannot_bypass_direction_preferences(env):
    _, new, _ = env
    owner = new('direction_guard')
    analysis = analyze(owner, imported(owner), fixture=True)
    set_preferences(owner, directions=['listening'])
    item = next(i for i in analysis['graph']['exercises'] if i['family'] == 'unassisted-recognition')
    response = owner.post('/api/research/attempts/start', json={'requestId': key(), 'analysisId': analysis['id'], 'itemId': item['id'], 'sessionId': key()})
    assert response.status_code == 422


def test_source_correction_records_exact_span_mapping_and_preserves_old_graph(env):
    _, new, _ = env
    owner = new('source_revision')
    source = imported(owner, text='A😀B', selectionStart=1, selectionEnd=3)
    original = analyze(owner, source)
    revised = ok(owner.post('/api/circuit/sources/revise', json={'requestId': key(), 'sourceRef': ref(source), 'text': 'X A😀B', 'reason': 'Synthetic correction'}))['source']
    updated = analyze(owner, revised)
    assert original['graph']['source']['id'] == updated['graph']['source']['id']
    assert updated['graph']['source']['revision'] == '2'
    mapping = updated['graph']['revisionMappings'][0]
    assert mapping['status'] == 'exact' and mapping['from']['text'] == mapping['to']['text'] == '😀'
    resolved = ok(owner.post('/api/research/occurrences/resolve', json={'analysisId': updated['id'], 'sourceRevision': '1', 'span': {'start': 1, 'end': 3}}))
    assert resolved
    assert ok(owner.get('/api/research/analyses/' + original['id']))['analysis'] == original


def test_revoked_session_between_dependency_and_transaction_cannot_write(env, monkeypatch):
    import research_backend
    app, new, _ = env
    owner = new('reset_race')
    source = imported(owner)
    clock = research_backend.now_ms
    def revoke_after_authentication():
        with sqlite3.connect(app.state.db_path) as conn:
            conn.execute('DELETE FROM sessions WHERE user_id=?', (owner.headers['X-Nabu-Account'],))
        return clock()
    monkeypatch.setattr(research_backend, 'now_ms', revoke_after_authentication)
    response = owner.post('/api/research/sources/analyze', json={'requestId': key(), 'sourceRef': ref(source)})
    assert response.status_code == 401
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_analyses').fetchone()[0] == 0


def test_data_export_history_clear_and_backup_restore_keep_correct_scope(env, tmp_path):
    from tools.backup_database import backup
    from backup_service import restore
    app, new, _ = env
    owner, other = new('research_export'), new('research_private')
    source = imported(owner)
    analysis = analyze(owner, source)
    snap(owner, analysis)
    second = analyze(other, imported(other, 'ar'))
    exported = ok(owner.get('/api/circuit/export'))
    assert len(exported['research']['analyses']) == 1
    assert exported['research']['analyses'][0]['id'] == analysis['id']
    copied = tmp_path / 'backup.sqlite3'
    backup(app.state.db_path, copied)
    restored = tmp_path / 'restored.sqlite3'
    restore(copied, restored)
    with sqlite3.connect(restored) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_analyses').fetchone()[0] == 2
        assert conn.execute('SELECT COUNT(*) FROM research_receipts').fetchone()[0] == 1
        assert conn.execute('SELECT COUNT(*) FROM sessions').fetchone()[0] == 0
    cleared = owner.request('DELETE', '/api/research/history', json={'confirmation': 'DELETE_MY_RESEARCH_DATA'})
    assert cleared.status_code == 200
    assert owner.get('/api/research/analyses/' + analysis['id']).status_code == 404
    assert other.get('/api/research/analyses/' + second['id']).status_code == 200
    assert ok(owner.get('/api/circuit/export'))['inputs']


def test_opt_in_reinterpretation_preserves_exact_original_history_and_receipt(env):
    app, new, _ = env
    owner = new('reinterpret_history')
    analysis = analyze(owner, imported(owner), fixture=True)
    original = snap(owner, analysis)
    attempt = start(owner, analysis)
    ok(owner.post('/api/research/attempts/' + attempt['id'] + '/answer', json={
        'requestId': key(), 'expectedRevision': 1, 'response': 'a'}))
    path = '/api/research/receipts/' + original['id'] + '/reinterpret'
    body = {'requestId': key(), 'targetModelVersion': 'nabu-joint-finite-v1', 'confirmReinterpretation': True}
    assert owner.post(path, json={**body, 'confirmReinterpretation': False}).status_code == 422
    updated = ok(owner.post(path, json=body))
    assert ok(owner.post(path, json=body)) == updated
    assert updated['originalReceiptPreserved'] and updated['originalObservationsModified'] is False
    assert updated['sameHistoryAndTime'] and updated['newEvidenceIncorporated'] is False
    assert updated['receipt']['id'] != original['id']
    assert updated['receipt']['supersedes'] == original['id']
    assert updated['receipt']['result'] == original['result']
    with sqlite3.connect(app.state.db_path) as conn:
        previous = conn.execute('SELECT inputs,result FROM research_receipts WHERE id=?', (original['id'],)).fetchone()
        revised = conn.execute('SELECT inputs,result FROM research_receipts WHERE id=?', (updated['receipt']['id'],)).fetchone()
        assert previous == revised
        assert conn.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 1
    assert ok(owner.get('/api/research/receipts/' + original['id'] + '/replay'))['historicalResult'] == original['result']


def test_preparation_readiness_and_exact_expiry_are_rechecked(env, monkeypatch):
    import research_backend
    _, new, _ = env
    owner = new('time_window')
    source = imported(owner)
    analysis = analyze(owner, source)
    current = [int(time.time()*1000)]
    monkeypatch.setattr(research_backend, 'now_ms', lambda: current[0])
    prepared, context = prepare(owner, analysis, source, executeAfterMs=100, expiresAfterMs=200)
    evaluated = ok(transition(owner, prepared['plan'], context, operation='evaluate'))
    assert evaluated['plan']['status'] == 'prepared'
    assert evaluated['receipt']['result']['selected']['action'] == 'no-intervention'
    assert 'preparation-not-ready' in evaluated['receipt']['result']['constraints']['blockers']
    current[0] += 200
    body = {'requestId': key(), 'expectedRevision': evaluated['plan']['revision'], 'context': context}
    path = '/api/research/interventions/' + prepared['plan']['id'] + '/deliver'
    expired = ok(owner.post(path, json=body))
    assert expired['plan']['status'] == 'expired' and expired['plan']['deliveredAt'] is None
    assert 'preparation-expired' in expired['receipt']['result']['constraints']['blockers']
    assert ok(owner.post(path, json=body)) == expired


def test_new_implementation_preserves_historical_replay_and_cancels_prepared_action(env, monkeypatch):
    import research_backend
    _, new, _ = env
    owner = new('build_change')
    source = imported(owner)
    analysis = analyze(owner, source)
    historical = snap(owner, analysis)
    prepared, context = prepare(owner, analysis, source)
    monkeypatch.setattr(research_backend, 'implementation_hash', lambda: 'different-reviewed-build')
    replay = ok(owner.get('/api/research/receipts/' + historical['id'] + '/replay'))
    assert replay['historicalResultVerified'] and replay['historicalResult'] == historical['result']
    assert replay['implementationMatches'] is False and replay['recomputedMatches'] is None
    assert replay['interpretationChanged'] is False
    cancelled = ok(transition(owner, prepared['plan'], context))
    assert cancelled['plan']['status'] == 'cancelled'
    assert 'implementation-changed' in cancelled['receipt']['result']['constraints']['blockers']


def test_short_automatic_offer_fits_the_session_and_only_delivery_reserves_time(env):
    _, new, _ = env
    owner = new('short_arabic_session')
    source = imported(owner, 'ar')
    analysis = analyze(owner, source)
    set_preferences(owner, unsolicitedEnabled=True, minGapMs=0, maxSecondsPerSession=25)
    session = key()
    context = {'requested': False, 'requestedAction': None, 'boundary': True, 'timeBudgetSeconds': 90}
    draft, here = prepare(owner, analysis, source, sessionId=session, context=context)
    result = draft['receipt']['result']
    assert result['constraints']['effectiveSeconds'] == 25
    assert result['proposal']['budget']['suppliedSeconds'] == 90
    assert result['proposal']['budget']['sessionRemainingSeconds'] == 25
    assert result['selected']['estimatedSeconds'] == 20
    assert result['learningEvidenceCreated'] is False
    assert ok(transition(owner, draft['plan'], here))['plan']['status'] == 'delivered'
    second, _ = prepare(owner, analysis, source, sessionId=session, context=context)
    left = second['receipt']['result']
    assert left['constraints']['sessionSecondsSpent'] == 20
    assert left['constraints']['effectiveSeconds'] == 5
    assert left['selected']['action'] == 'no-intervention'
    assert not left['evidenceIds']
