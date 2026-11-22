"""Independent scientific contract checks over authenticated APIs and SQLite.

All users, answers and clock jumps here are test fixtures. A controlled two-year
clock jump tests projection semantics; it is not an elapsed learner outcome.
"""
from __future__ import annotations

import json
import sqlite3
import time

import pytest

from test_social import env
from test_research_backend import analyze, imported, start, snap, ok, key, ref
from test_circuit_backend import scene
from test_circuit_frontend_api import (
    start as circuit_start,
    action as circuit_action,
    correct_choices,
)


DAY = 86400000


@pytest.fixture(autouse=True)
def frozen_test_implementation(monkeypatch):
    # Other agents edit the shared source during integration. Runtime-pin race
    # behavior is covered by the separate release/backend tests. This module
    # isolates inference, temporal semantics and immutable-evidence transport.
    import circuit_backend
    import research_backend
    monkeypatch.setattr(circuit_backend, 'implementation_hash', lambda: 'science-bridge-test-implementation')
    monkeypatch.setattr(research_backend, 'implementation_hash', lambda: 'science-bridge-test-implementation')


def clock(monkeypatch):
    import research_backend
    value = [int(time.time()*1000)+1000]
    monkeypatch.setattr(research_backend, 'now_ms', lambda: value[0])
    return value


def original_events(app):
    with sqlite3.connect(app.state.db_path) as db:
        return db.execute('SELECT user_id,event_id,payload,received_at FROM content_events ORDER BY event_id').fetchall()


def research_records(app):
    with sqlite3.connect(app.state.db_path) as db:
        return db.execute('SELECT id,occurred_at,received_at,payload,payload_hash FROM research_observations ORDER BY id').fetchall()


def means(result):
    return {(m['nodeId'], m['modality']): m['mean'] for m in result['marginals']}


def answer(client, attempt, response='a', **extra):
    body = {'requestId': key(), 'expectedRevision': attempt['revision'], **extra}
    if response is not None:
        body['response'] = response
    return ok(client.post('/api/research/attempts/' + attempt['id'] + '/answer', json=body))


def original_response(client, correct_choices, assisted=False, language='fr'):
    source = scene(client, language)
    attempt = ok(circuit_start(client, source))['attempt']
    if assisted:
        attempt = ok(circuit_action(client, attempt, 'support', supportId='translation'))['attempt']
    response = ok(circuit_action(client, attempt, 'answer', response={
        'choice': correct_choices[attempt['task']['taskRef']['id']]}))
    assert response['result']['scoring']['outcome'] == 'correct'
    assert response['result']['independent'] is (not assisted)
    return source, response


def bridge(client, analysis, original, **extra):
    return client.post('/api/research/observations', json={
        'requestId': key(), 'analysisId': analysis['id'],
        'circuitAttemptId': original['attempt']['id'], **extra})


def test_reviewed_circuit_bridge_preserves_original_event_and_has_no_constituent_transfer(env, correct_choices, monkeypatch):
    app, new, _ = env
    owner = new('science_bridge_owner')
    source, original = original_response(owner, correct_choices)
    clock(monkeypatch)
    analysis = analyze(owner, source)
    before = snap(owner, analysis)['result']
    original_rows = original_events(app)
    result = ok(bridge(owner, analysis, original))
    after = result['posteriorReceipt']['result']

    assert result['originalEvidenceModified'] is False
    assert result['constituentCredit'] is False
    assert means(after) == means(before), 'An unmapped whole-task score must not move constituent beliefs, even through a shared prior.'
    assert all(m['evidence']['unassistedResponses'] == 0 for m in after['marginals'])
    assert all(m['inferenceStatus'] == 'prior-only' for m in after['marginals'])
    aggregate = after['legacyAggregatePosterior']
    assert aggregate and aggregate['trace']['admittedObservationIds']
    direct = [m for m in aggregate['marginals'] if m['evidence']['unassistedResponses']]
    assert len(direct) == 1 and direct[0]['modality'] == 'recognition'
    assert direct[0]['mean'] > .5
    assert direct[0]['nodeId'].startswith('task-aggregate:')
    assert original_events(app) == original_rows
    stored = json.loads(research_records(app)[0][3])
    original_event = next(json.loads(r[2]) for r in original_rows if r[1] == original['result']['eventId'])
    assert stored['originalEvent'] == original_event
    assert stored['originalScore'] == original['result']
    assert stored['provenance']['scope'] == 'exact-original-task-aggregate'


def test_supported_original_response_remains_supported_after_bridge(env, correct_choices, monkeypatch):
    app, new, _ = env
    owner = new('science_bridge_supported')
    source, original = original_response(owner, correct_choices, assisted=True)
    clock(monkeypatch)
    analysis = analyze(owner, source)
    before = snap(owner, analysis)['result']
    original_rows = original_events(app)
    after = ok(bridge(owner, analysis, original))['posteriorReceipt']['result']
    assert means(after) == means(before)
    aggregate = after['legacyAggregatePosterior']
    assert aggregate
    assert all(m['evidence']['unassistedResponses'] == 0 for m in aggregate['marginals'])
    recognition = next(m for m in aggregate['marginals'] if m['modality'] == 'recognition')
    assert recognition['mean'] == pytest.approx(.5)
    assert recognition['evidence']['supportedResponses'] == 1
    assert original_events(app) == original_rows
    record = json.loads(research_records(app)[0][3])
    assert record['observation']['assistance']['strength'] == 1
    assert record['originalScore']['independent'] is False


def test_bridge_retries_do_not_duplicate_imported_evidence_or_mutate_original(env, correct_choices, monkeypatch):
    app, new, _ = env
    owner = new('science_bridge_retry')
    source, original = original_response(owner, correct_choices)
    clock(monkeypatch)
    analysis = analyze(owner, source)
    body = {'requestId': key(), 'analysisId': analysis['id'], 'circuitAttemptId': original['attempt']['id']}
    event_rows = original_events(app)
    first = ok(owner.post('/api/research/observations', json=body))
    assert ok(owner.post('/api/research/observations', json=body)) == first
    again = ok(owner.post('/api/research/observations', json={**body, 'requestId': key()}))
    assert again['observationId'] == first['observationId']
    assert len(research_records(app)) == 1
    assert original_events(app) == event_rows
    replay = ok(owner.get('/api/research/receipts/' + first['posteriorReceipt']['id'] + '/replay'))
    assert replay['historicalResultVerified'] and replay['recomputedMatches'] is True


def test_bridge_requires_actual_owner_source_and_submitted_attempt(env, correct_choices, monkeypatch):
    app, new, _ = env
    owner, other = new('science_bridge_scope'), new('science_bridge_other')
    source, original = original_response(owner, correct_choices)
    clock(monkeypatch)
    correct_analysis = analyze(owner, source)
    other_analysis = analyze(other, source)
    wrong_source = analyze(owner, imported(owner, 'ar'))
    assert bridge(other, other_analysis, original).status_code == 404
    assert bridge(owner, wrong_source, original).status_code == 404
    assert bridge(other, correct_analysis, original).status_code == 404
    unsubmitted = ok(circuit_start(owner, source))
    assert bridge(owner, correct_analysis, unsubmitted).status_code == 422
    readonly = ok(circuit_start(owner, source, readOnly=True))
    assert bridge(owner, correct_analysis, readonly).status_code == 422
    forged = bridge(owner, correct_analysis, original, correct=1, independent=True)
    assert forged.status_code == 422
    assert research_records(app) == []


def test_french_supported_compound_moves_only_conditional_evidence_not_certification(env, monkeypatch):
    app, new, _ = env
    owner = new('science_french_supported')
    clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    before = snap(owner, analysis)['result']
    attempt = start(owner, analysis, family='supported-interpretation')
    assert attempt['assistance']['providedNodeIds']
    reply = answer(owner, attempt)
    assert reply['result']['synthetic'] is True
    assert reply['result']['scoring']['score'] == 1
    after = reply['posteriorReceipt']['result']
    supplied = set(attempt['assistance']['providedNodeIds'])
    assert len(after['nodeStates']) == 5
    assert all(m['evidence']['unassistedResponses'] == 0 for m in after['marginals'])
    assert all(m['evidence']['independentCertification'] is False for m in after['marginals'])
    assert any(m['mean'] != means(before)[(m['nodeId'], m['modality'])] for m in after['marginals'])
    for m in after['marginals']:
        if m['modality'] == 'recognition' and m['nodeId'] not in supplied:
            assert m['evidence']['directUnaidedComponentResponses'] == 1
        else:
            assert m['evidence']['directUnaidedComponentResponses'] == 0
    assert all(n['globalMastery'] is None for n in after['ladder']['nodes'])
    assert original_events(app) == []


def test_explicit_full_support_and_skip_leave_all_availability_means_unchanged(env, monkeypatch):
    app, new, _ = env
    owner = new('science_full_support')
    clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    prior = snap(owner, analysis)['result']
    attempt = start(owner, analysis)
    assisted = ok(owner.post('/api/research/attempts/' + attempt['id'] + '/support', json={
        'requestId': key(), 'expectedRevision': attempt['revision']}))['attempt']
    assert assisted['assistance']['strength'] == 1
    after = answer(owner, assisted)['posteriorReceipt']['result']
    assert means(after) == pytest.approx(means(prior))
    assert all(m['evidence']['unassistedResponses'] == 0 for m in after['marginals'])
    skipped = answer(owner, start(owner, analysis), response=None, outcome='skip')['posteriorReceipt']['result']
    assert means(skipped) == pytest.approx(means(prior))
    assert any(x['kind'] == 'skip' for x in skipped['trace']['excluded'] if x['reason'] == 'not-performance-evidence')
    assert original_events(app) == []


def test_support_opened_elsewhere_in_same_source_prevents_false_independence(env, monkeypatch):
    _, new, _ = env
    owner = new('science_support_again')
    now = clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    first = start(owner, analysis)
    supported = ok(owner.post('/api/research/attempts/' + first['id'] + '/support', json={'requestId': key(), 'expectedRevision': 1}))['attempt']
    ok(owner.post('/api/research/attempts/' + supported['id'] + '/cancel', json={'requestId': key(), 'expectedRevision': supported['revision']}))
    second = start(owner, analysis, sessionId=key())
    assert second['assistance']['strength'] == 1
    after = answer(owner, second)['posteriorReceipt']['result']
    assert all(m['evidence']['unassistedResponses'] == 0 for m in after['marginals'])
    # This does not establish independence after the window; it verifies the
    # current documented in-app exposure boundary, not external assistance.
    now[0] += 31*60*1000
    third = start(owner, analysis, sessionId=key())
    assert third['assistance']['strength'] == 0


def test_cancelled_task_with_already_supplied_gloss_still_counts_as_exposure(env, monkeypatch):
    _, new, _ = env
    owner = new('science_gloss_cancel')
    clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    shown = start(owner, analysis, family='supported-interpretation')
    assert shown['assistance']['providedNodeIds']
    assert 'I understand and I love/like' in shown['item']['prompt']
    ok(owner.post('/api/research/attempts/' + shown['id'] + '/cancel', json={
        'requestId': key(), 'expectedRevision': shown['revision']}))
    later = start(owner, analysis)
    assert later['assistance']['strength'] > 0, 'Cancellation cannot erase a gloss already returned in the task prompt.'
    result = answer(owner, later)['posteriorReceipt']['result']
    assert all(m['evidence']['unassistedResponses'] == 0 for m in result['marginals'])


def test_same_day_cross_session_repeat_is_preserved_but_not_counted_twice(env, monkeypatch):
    app, new, _ = env
    owner = new('science_dependence')
    now = clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    first = answer(owner, start(owner, analysis))['posteriorReceipt']['result']
    # Preserve the intended chronological order. Exactly simultaneous events
    # use the model's deterministic ID tie-break, not Python call order.
    now[0] += 1
    second = answer(owner, start(owner, analysis), response='b')['posteriorReceipt']['result']
    assert means(second) == pytest.approx(means(first))
    assert len(second['trace']['admittedObservationIds']) == 1
    assert any(x['reason'] == 'dependent-repeat' for x in second['trace']['excluded'])
    assert len(research_records(app)) == 2
    assert all(n['properties']['unaidedRecognition']['successfulParticipations'] == 1 for n in second['ladder']['nodes'])
    now[0] += DAY
    third = answer(owner, start(owner, analysis))['posteriorReceipt']['result']
    assert len(third['trace']['admittedObservationIds']) == 2
    assert all(m['evidence']['retentionChecks'] == 0 for m in third['marginals'])
    assert original_events(app) == []


def test_two_year_projection_retains_original_evidence_and_receipt(env, monkeypatch):
    app, new, _ = env
    owner = new('science_long_return')
    now = clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    first = answer(owner, start(owner, analysis))['posteriorReceipt']
    before = first['result']
    rows = research_records(app)
    assert all(json.loads(r[3])['provenance']['synthetic'] for r in rows)
    # Simulated clock exclusively for software testing. No real delay claimed.
    now[0] += 730*DAY
    later = snap(owner, analysis)['result']
    assert later['asOf']-before['asOf'] == 730*DAY
    assert any(m['modality'] == 'recognition' and m['mean'] < means(before)[(m['nodeId'],m['modality'])] for m in later['marginals'])
    original_evidence = {(m['nodeId'],m['modality']):m['evidence'] for m in before['marginals']}
    assert all(m['evidence'] == original_evidence[(m['nodeId'],m['modality'])] for m in later['marginals'])
    assert research_records(app) == rows
    replay = ok(owner.get('/api/research/receipts/' + first['id'] + '/replay'))
    assert replay['historicalResult'] == before
    assert replay['historicalResultVerified'] and replay['recomputedMatches'] is True
    assert original_events(app) == []


def test_ordinary_snapshot_cannot_claim_future_retention(env, monkeypatch):
    _, new, _ = env
    owner = new('science_future_guard')
    now = clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    response = owner.post('/api/research/posterior/snapshot', json={
        'requestId': key(), 'analysisId': analysis['id'], 'asOf': now[0]+730*DAY})
    assert response.status_code == 422
    assert 'future projections' in response.text


def test_root_pattern_diagnostic_has_scoped_direct_credit(env, monkeypatch):
    app, new, _ = env
    owner = new('science_root_pattern')
    clock(monkeypatch)
    analysis = analyze(owner, imported(owner, language='ar'), fixture=True)
    node = 'ar:root:k-t-b'
    diagnostic = next(i for i in analysis['graph']['exercises'] if i['id'].endswith(':root-probe'))
    attempted = start(owner, analysis, itemId=diagnostic['id'])
    result = answer(owner, attempted, response='writing')['posteriorReceipt']['result']
    root = result['nodeStates'][node]['recognition']
    assert root['evidence']['isolatedUnaidedResponses'] == 1
    assert root['evidence']['jointUnaidedResponses'] == 0
    assert result['nodeStates']['ar:pattern:CaaCiC']['recognition']['evidence']['unassistedResponses'] == 0
    assert result['nodeStates']['ar:pattern:CaaCiC']['recognition']['inferenceStatus'] == 'shared-prior-inference-only'
    assert original_events(app) == []


def delayed_candidate(client, analysis):
    proposed = ok(client.post('/api/research/exercises/propose', json={
        'analysisId': analysis['id'], 'timeBudgetSeconds': 120}))['proposal']
    return next(c for c in proposed['candidates'] if c['item']['family'] == 'delayed-check')


@pytest.mark.parametrize('history', ['unscored', 'abstained', 'supported', 'recognition', 'partial-overlap'])
def test_noncomparable_or_unscored_history_cannot_unlock_delayed_retention(env, monkeypatch, history):
    app, new, _ = env
    owner = new('science_anchor')
    now = clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=history != 'unscored')
    family = 'unassisted-recognition' if history == 'recognition' else 'cross-context-transfer' if history == 'partial-overlap' else 'contextual-retrieval'
    attempt = start(owner, analysis, family=family)
    if history == 'supported':
        attempt = ok(owner.post('/api/research/attempts/' + attempt['id'] + '/support', json={
            'requestId': key(), 'expectedRevision': attempt['revision']}))['attempt']
    response = 'a' if history == 'recognition' else 'comprends;et' if history == 'partial-overlap' else 'not the canonical response' if history == 'abstained' else 'comprends;aime'
    answer(owner, attempt, response=response)
    now[0] += 2*DAY
    delayed = delayed_candidate(owner, analysis)
    assert delayed['eligible'] is False
    assert any(reason['code'] == 'delay-not-observed' for reason in delayed['reasons'])
    assert delayed['retentionAnchorAt'] is None
    rejected = owner.post('/api/research/attempts/start', json={
        'requestId': key(), 'analysisId': analysis['id'], 'itemId': delayed['item']['id'], 'sessionId': key()})
    assert rejected.status_code == 422
    assert all(m['evidence']['retentionChecks'] == 0 for m in snap(owner, analysis)['result']['marginals'])
    assert original_events(app) == []


def test_matching_unaided_recall_unlocks_delayed_check_only_after_recorded_interval(env, monkeypatch):
    app, new, _ = env
    owner = new('science_matching')
    now = clock(monkeypatch)
    analysis = analyze(owner, imported(owner), fixture=True)
    anchor_time = now[0]
    earlier = answer(owner, start(owner, analysis, family='contextual-retrieval'), response='comprends;aime')
    assert earlier['result']['scoring']['score'] == 1
    assert earlier['result']['assistance']['strength'] == 0
    now[0] += DAY-1
    assert delayed_candidate(owner, analysis)['eligible'] is False
    now[0] += 1
    delayed = delayed_candidate(owner, analysis)
    assert delayed['eligible'] is True
    assert delayed['retentionAnchorAt'] == anchor_time
    result = answer(owner, start(owner, analysis, family='delayed-check'), response='comprends;aime')
    assert result['result']['synthetic'] is True
    after = result['posteriorReceipt']['result']
    target_ids = {l['nodeId'] for l in delayed['item']['loadings']}
    for node_id, states in after['nodeStates'].items():
        assert states['recall']['evidence']['retentionChecks'] == (1 if node_id in target_ids else 0)
        assert states['recall']['evidence']['independentCertification'] is False
    record = next(json.loads(r[3]) for r in research_records(app) if json.loads(r[3])['observation']['id'] == result['result']['eventId'])
    assert record['observation']['retentionDelayMs'] == DAY
    assert record['provenance']['retentionAnchorEventId'] == earlier['result']['eventId']
    assert record['provenance']['synthetic'] is True
    assert original_events(app) == []


@pytest.mark.parametrize('history', [
    'unknown-item', 'legacy-aggregate', 'unknown-assistance',
    'missing-assistance', 'obsolete-item-version', 'different-source',
])
def test_worker_retention_does_not_use_an_unknown_or_unmapped_response(history):
    """Synthetic worker inputs isolate mapping and assistance boundaries.

    The real API bridge tests above verify where legacy records come from. Here
    a nominal prior-practice time is deliberately present so this test detects
    an unsafe fallback even when the per-item anchor map is empty.
    """
    from research_backend import research_call

    graph = research_call('analyze', source={
        'id': 'synthetic:retention-boundary', 'revision': '1',
        'language': 'fr', 'text': "Je comprends et j'aime",
    })
    item = next(i for i in graph['exercises'] if i['family'] == 'contextual-retrieval')
    valid = {
        'id': 'synthetic-anchor', 'itemId': item['id'], 'itemVersion': item['version'],
        'sourceId': item['sourceId'], 'at': DAY, 'kind': 'response', 'correct': 1,
        'assistance': {'known': True, 'strength': 0, 'providedNodeIds': []},
    }
    belief = research_call('posterior', graph=graph, records=[], asOf=3*DAY)

    def propose(observation):
        result = research_call('propose', graph=graph, posterior=belief,
                               observations=[observation], now=3*DAY,
                               lastPracticeAt=DAY, timeBudgetSeconds=120,
                               allowUnreviewed=True)
        delayed = next(c for c in result['candidates'] if c['item']['family'] == 'delayed-check')
        return result, delayed

    positive, delayed = propose(valid)
    assert delayed['eligible'] is True
    assert positive['retentionAnchorEvents'][delayed['id']] == valid['id']

    invalid = json.loads(json.dumps(valid))
    if history == 'unknown-item':
        invalid['itemId'] = 'unknown-task'
    elif history == 'legacy-aggregate':
        invalid['itemId'] = 'task-aggregate:reviewed-original-task'
    elif history == 'unknown-assistance':
        invalid['assistance']['known'] = False
    elif history == 'missing-assistance':
        del invalid['assistance']
    elif history == 'obsolete-item-version':
        invalid['itemVersion'] += 1
    elif history == 'different-source':
        invalid['sourceId'] = 'synthetic:other-source'
    negative, delayed = propose(invalid)
    assert negative['retentionAnchorEvents'] == {}
    assert delayed['retentionAnchorAt'] is None
    assert delayed['eligible'] is False
    assert any(r['code'] == 'delay-not-observed' for r in delayed['reasons'])
