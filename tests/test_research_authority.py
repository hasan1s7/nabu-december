"""Independent authority/integration regressions using real SQLite and Node.

Synthetic accounts only. These tests do not claim an installed browser client,
provider access, or human learning outcomes.
"""
from __future__ import annotations

import json
from pathlib import Path
import sqlite3
import subprocess

import pytest
from fastapi import HTTPException

from test_social import env, put
from test_media_services import issue, ext, ORIGIN
from test_content_progress import event, send
from test_intents import team
from test_circuit_backend import (
    set_preferences, scene, snapshot as circuit_snapshot,
    prepared as circuit_prepared, command as circuit_command,
)
from test_research_backend import (
    SAMPLES, key, ok, imported, ref, analyze, snap, start, prepare, transition,
)


ROOT = Path(__file__).resolve().parents[1]


def registry_codes():
    """Read the maintained JS registry, not a duplicated hard-coded language list."""
    script = "import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(([code])=>code)));"
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', script], cwd=ROOT, text=True))


def extension_body(source, **changes):
    return {'requestId': key(), 'sourceRef': ref(source), **changes}


def unsolicited_research(client, analysis, source, session_id):
    return prepare(client, analysis, source, sessionId=session_id,
                   context={'requested': False, 'requestedAction': None,
                            'boundary': True, 'timeBudgetSeconds': 60})


def circuit_practice(client, source, session_id):
    context = {'goalMode': 'practice', 'requested': False,
               'boundary': True, 'busy': False}
    prepared = circuit_prepared(client, mode='live', language=source['language'],
                                contentId=source['contentId'], sessionId=session_id,
                                context=context)
    return prepared, context


def kept_circuit_scene(client):
    source = scene(client, 'es')
    ok(client.post('/api/circuit/keep', json={
        'requestId': key(), 'contentId': source['contentId'], 'mode': 'practice'}))
    return source


def test_extension_research_requires_full_connection_binding_and_private_ownership(env):
    app, new, anonymous = env
    owner, other = new('research_ext_owner'), new('research_ext_other')
    source = imported(owner)
    token = issue(owner)
    assert anonymous.get('/api/extension/research/capabilities', headers={'Origin': ORIGIN}).status_code == 401
    with ext(app, token) as client:
        # A valid token does not substitute for the expected-account binding.
        assert client.get('/api/extension/research/capabilities').status_code == 409
        client.headers['X-Nabu-Account'] = owner.headers['X-Nabu-Account']
        assert ok(client.get('/api/extension/research/capabilities'))['jointPosterior'] is True
        assert client.get('/api/research/capabilities').status_code == 401
        body = extension_body(source)
        result = ok(client.post('/api/extension/research/sources/analyze', json=body))
        analysis = result['analysis']
        assert ok(owner.get('/api/research/analyses/' + analysis['id']))['analysis'] == analysis
        assert other.get('/api/research/analyses/' + analysis['id']).status_code == 404
        switched = {'X-Nabu-Account': other.headers['X-Nabu-Account']}
        assert client.get('/api/extension/research/analyses/' + analysis['id'], headers=switched).status_code == 409
        assert client.post('/api/extension/research/sources/analyze', json=body, headers=switched).status_code == 409
        assert client.get('/api/extension/research/capabilities', headers={'Origin': 'chrome-extension://' + 'b'*32}).status_code == 401
        assert client.get('/api/extension/research/capabilities', headers={'Origin': 'https://outside.invalid'}).status_code == 403
    with ext(app, issue(other)) as other_client:
        other_client.headers['X-Nabu-Account'] = other.headers['X-Nabu-Account']
        assert other_client.get('/api/extension/research/analyses/' + analysis['id']).status_code == 404
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_analyses').fetchone()[0] == 1


def test_revoked_extension_token_cannot_read_mutate_or_replay_cached_success(env):
    app, new, _ = env
    owner = new('research_ext_revoke')
    source, token = imported(owner), issue(owner)
    with ext(app, token) as client:
        client.headers['X-Nabu-Account'] = owner.headers['X-Nabu-Account']
        body = extension_body(source)
        analysis = ok(client.post('/api/extension/research/sources/analyze', json=body))['analysis']
        record = ok(client.post('/api/extension/research/posterior/snapshot', json={
            'requestId': key(), 'analysisId': analysis['id']}))['receipt']
        ok(owner.request('DELETE', '/api/extension-tokens/' + token['id'], json={}))
        for path in ('/capabilities', '/analyses/' + analysis['id'],
                     '/receipts/' + record['id'] + '/replay', '/export'):
            assert client.get('/api/extension/research' + path).status_code == 401
        assert client.post('/api/extension/research/sources/analyze', json=body).status_code == 401
        assert client.post('/api/extension/research/posterior/snapshot', json={
            'requestId': key(), 'analysisId': analysis['id']}).status_code == 401
    assert ok(owner.get('/api/research/analyses/' + analysis['id']))['analysis']['id'] == analysis['id']


def test_extension_revocation_after_auth_dependency_rolls_back_before_write(env, monkeypatch):
    import research_backend
    app, new, _ = env
    owner = new('research_ext_race')
    source, token = imported(owner), issue(owner)
    original_clock = research_backend.now_ms

    def revoke_after_dependency():
        with sqlite3.connect(app.state.db_path) as conn:
            conn.execute('DELETE FROM extension_tokens WHERE id=?', (token['id'],))
        return original_clock()

    with ext(app, token) as client:
        client.headers['X-Nabu-Account'] = owner.headers['X-Nabu-Account']
        monkeypatch.setattr(research_backend, 'now_ms', revoke_after_dependency)
        assert client.post('/api/extension/research/sources/analyze', json=extension_body(source)).status_code == 401
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_analyses').fetchone()[0] == 0
        assert conn.execute('SELECT COUNT(*) FROM research_commands').fetchone()[0] == 0


def test_team_membership_is_not_permission_to_read_another_learner_and_revocation_blocks_queued_work(env):
    app, new, _ = env
    owner, member, outsider = new('research_team_owner'), new('research_team_member'), new('research_team_outsider')
    tenant = 'research-authority-team'
    team(owner, tenant, member)
    personal_source = imported(member, 'ar')
    personal = analyze(member, personal_source)
    source = imported(member, 'fr', tenantId=tenant)
    analysis = analyze(member, source, tenantId=tenant)
    attempt = start(member, analysis)
    prepared, context = prepare(member, analysis, source)
    receipt = snap(member, analysis)
    assert owner.get('/api/research/analyses/' + analysis['id']).status_code == 404
    assert outsider.post('/api/research/sources/analyze', json={
        **extension_body(source), 'tenantId': tenant}).status_code == 403
    assert member.post('/api/research/sources/analyze', json=extension_body(source)).status_code == 404
    assert ok(member.get('/api/research/export', params={'tenantId': tenant}))['analyses'][0]['id'] == analysis['id']
    ok(owner.request('DELETE', '/api/workspaces/' + tenant + '/members/' + member.headers['X-Nabu-Account'], json={}))
    assert member.get('/api/research/analyses/' + analysis['id']).status_code == 403
    assert member.get('/api/research/receipts/' + receipt['id'] + '/replay').status_code == 403
    assert member.get('/api/research/export', params={'tenantId': tenant}).status_code == 403
    assert transition(member, prepared['plan'], context).status_code == 403
    assert member.post('/api/research/attempts/' + attempt['id'] + '/answer', json={
        'requestId': key(), 'expectedRevision': 1, 'response': 'a'}).status_code == 403
    assert ok(member.get('/api/research/analyses/' + personal['id']))['analysis']['id'] == personal['id']
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_observations WHERE analysis_id=?', (analysis['id'],)).fetchone()[0] == 0


def test_circuit_history_erasure_clears_only_selected_research_scope_and_keeps_original_evidence(env):
    app, new, _ = env
    owner, other = new('research_clear_owner'), new('research_clear_other')
    original_card = put(owner)
    assert send(owner, [event()]).status_code == 200
    original_events = ok(owner.get('/api/content-progress'))
    personal = analyze(owner, imported(owner))
    snap(owner, personal)
    attempt = start(owner, personal)
    ok(owner.post('/api/research/attempts/' + attempt['id'] + '/answer', json={
        'requestId': key(), 'expectedRevision': 1, 'response': 'a'}))
    team(owner, 'research-clear-team')
    scoped = analyze(owner, imported(owner, 'ar', tenantId='research-clear-team'), tenantId='research-clear-team')
    untouched = analyze(other, imported(other, 'de'))
    assert owner.request('DELETE', '/api/circuit/history', json={'confirm': 'wrong'}).status_code == 422
    assert owner.get('/api/research/analyses/' + personal['id']).status_code == 200
    cleared = ok(owner.request('DELETE', '/api/circuit/history', json={'confirm': 'delete-circuit-history'}))
    assert cleared['retainsEvidence'] is True
    assert owner.get('/api/research/analyses/' + personal['id']).status_code == 404
    assert owner.get('/api/research/attempts/' + attempt['id']).status_code == 404
    assert ok(owner.get('/api/research/analyses/' + scoped['id']))['analysis']['id'] == scoped['id']
    assert ok(other.get('/api/research/analyses/' + untouched['id']))['analysis']['id'] == untouched['id']
    assert ok(owner.get('/api/content-progress')) == original_events
    assert next(c for c in ok(owner.get('/api/library'))['cards'] if c['id'] == original_card['id']) == original_card
    with sqlite3.connect(app.state.db_path) as conn:
        for table in ('analyses', 'attempts', 'observations', 'receipts', 'plans', 'commands'):
            assert conn.execute('SELECT COUNT(*) FROM research_' + table + ' WHERE owner_user_id=? AND scope=?',
                                (owner.headers['X-Nabu-Account'], '')).fetchone()[0] == 0


def test_actual_registry_matches_api_and_exercises_all_languages_through_extension_transport(env):
    app, new, _ = env
    owner = new('research_registry')
    codes = registry_codes()
    assert len(codes) == len(set(codes))
    assert set(codes) == set(SAMPLES), 'New registry languages need source and research workflow coverage.'
    api_codes = [v['code'] for v in ok(owner.get('/api/circuit/catalogue'))['languages']]
    assert api_codes == codes
    with ext(app, issue(owner)) as client:
        client.headers['X-Nabu-Account'] = owner.headers['X-Nabu-Account']
        assert [v['code'] for v in ok(client.get('/api/extension/circuit/catalogue'))['languages']] == codes
        for language in codes:
            source = imported(owner, language)
            analysis = ok(client.post('/api/extension/research/sources/analyze', json=extension_body(source)))['analysis']
            proposal = ok(client.post('/api/extension/research/exercises/propose', json={
                'analysisId': analysis['id'], 'timeBudgetSeconds': 60}))['proposal']
            assert proposal['selected']
            assert all(c['item']['language'] == language and c['item']['sourceId'] == analysis['graph']['source']['id']
                       for c in proposal['selected'])
            assert all(c['scoreAllowed'] is False for c in proposal['selected'])
            candidate = next(c for c in proposal['candidates'] if c['item']['family'] == 'supported-interpretation')
            attempt = ok(client.post('/api/extension/research/attempts/start', json={
                'requestId': key(), 'analysisId': analysis['id'], 'itemId': candidate['id'],
                'sessionId': key(), 'timeBudgetSeconds': 60}))['attempt']
            scoring = candidate['item']['scoring']
            response = scoring['choices'][0]['id'] if scoring['method'] == 'choice' else 'Unscored source rehearsal.'
            answered = ok(client.post('/api/extension/research/attempts/' + attempt['id'] + '/answer', json={
                'requestId': key(), 'expectedRevision': 1, 'response': response}))
            assert answered['result']['scoring']['score'] is None
            assert answered['posteriorReceipt']['result']['trace']['admittedObservationIds'] == []
            ok(client.post('/api/extension/circuit/keep', json={
                'requestId': key(), 'contentId': source['contentId'], 'mode': 'reference'}))
            replay = ok(owner.get('/api/research/receipts/' + answered['posteriorReceipt']['id'] + '/replay'))
            assert replay['recomputedMatches'] is True
        saved = ok(owner.get('/api/circuit/saved'))['items']
        assert {s['language'] for s in saved} == set(codes)
        assert all(e['kind'] == 'moment' for e in ok(owner.get('/api/content-progress'))['events'])


def test_minimum_gap_cannot_be_reset_by_changing_session_ids(env, monkeypatch):
    import circuit_backend
    import research_backend
    _, new, _ = env
    owner = new('research_global_gap')
    source = imported(owner)
    analysis = analyze(owner, source)
    set_preferences(owner, unsolicitedEnabled=True, minGapMs=120000,
                    maxPerSession=100, maxSecondsPerSession=36000)
    clock = research_backend.now_ms()
    monkeypatch.setattr(research_backend, 'now_ms', lambda: clock)
    monkeypatch.setattr(circuit_backend, 'now_ms', lambda: clock)
    first, context = unsolicited_research(owner, analysis, source, key())
    delivered = ok(transition(owner, first['plan'], context))
    assert delivered['plan']['status'] == 'delivered'
    second, second_context = unsolicited_research(owner, analysis, source, key())
    assert 'minimum-gap' in second['receipt']['result']['constraints']['blockers']
    assert ok(transition(owner, second['plan'], second_context))['plan']['status'] == 'cancelled'
    clock += 120001
    third, third_context = unsolicited_research(owner, analysis, source, key())
    assert 'minimum-gap' not in third['receipt']['result']['constraints']['blockers']
    assert ok(transition(owner, third['plan'], third_context))['plan']['status'] == 'delivered'


@pytest.mark.parametrize('first_surface', ['research', 'circuit'])
def test_research_and_circuit_share_one_delivery_count_budget(env, first_surface):
    _, new, _ = env
    owner = new('shared_count_' + first_surface)
    source = imported(owner)
    analysis = analyze(owner, source)
    legacy = kept_circuit_scene(owner)
    set_preferences(owner, unsolicitedEnabled=True, goalMode='practice', minGapMs=0,
                    maxPerSession=1, maxSecondsPerSession=180)
    session_id = key()
    research, research_context = unsolicited_research(owner, analysis, source, session_id)
    circuit, circuit_context = circuit_practice(owner, legacy, session_id)
    assert research['receipt']['result']['selected']['action'] != 'no-intervention'
    assert circuit['decision']['result']['selected']['action'] != 'continue'
    if first_surface == 'research':
        first = ok(transition(owner, research['plan'], research_context))
        assert first['plan']['status'] == 'delivered'
        second = ok(circuit_command(owner, circuit, 'deliver', context=circuit_context))
        assert second['intervention']['status'] != 'delivered'
        assert 'interruption-count-limit' in second['decision']['result']['selected']['reasonCodes']
    else:
        first = ok(circuit_command(owner, circuit, 'deliver', context=circuit_context))
        assert first['intervention']['status'] == 'delivered'
        second = ok(transition(owner, research['plan'], research_context))
        assert second['plan']['status'] != 'delivered'
        assert 'session-count-ceiling' in second['receipt']['result']['constraints']['blockers']
    snapshot = circuit_snapshot(owner, language='es', contentId=legacy['contentId'], sessionId=session_id,
                                context=circuit_context)
    assert snapshot['burden']['deliveredCount'] == 1
    assert snapshot['burden']['estimatedSeconds'] > 0


@pytest.mark.parametrize('first_surface', ['research', 'circuit'])
def test_research_and_circuit_share_exact_time_charges_on_late_delivery(env, first_surface):
    _, new, _ = env
    owner = new('shared_time_' + first_surface)
    source = imported(owner)
    analysis = analyze(owner, source)
    legacy = kept_circuit_scene(owner)
    set_preferences(owner, unsolicitedEnabled=True, goalMode='practice', minGapMs=0,
                    maxPerSession=100, maxSecondsPerSession=60)
    session_id = key()
    research, research_context = unsolicited_research(owner, analysis, source, session_id)
    circuit, circuit_context = circuit_practice(owner, legacy, session_id)
    if first_surface == 'research':
        first = ok(transition(owner, research['plan'], research_context))
        assert first['plan']['status'] == 'delivered'
        second = ok(circuit_command(owner, circuit, 'deliver', context=circuit_context))
        spent = first['receipt']['result']['selected']['estimatedSeconds']
        if second['intervention']['status'] == 'delivered':
            spent += second['decision']['result']['selected']['estimatedSeconds']
    else:
        first = ok(circuit_command(owner, circuit, 'deliver', context=circuit_context))
        assert first['intervention']['status'] == 'delivered'
        second = ok(transition(owner, research['plan'], research_context))
        spent = first['decision']['result']['selected']['estimatedSeconds']
        if second['plan']['status'] == 'delivered':
            spent += second['receipt']['result']['selected']['estimatedSeconds']
    assert spent <= 60
    snapshot = circuit_snapshot(owner, language='es', contentId=legacy['contentId'], sessionId=session_id,
                                context=circuit_context)
    assert snapshot['burden']['estimatedSeconds'] == spent


@pytest.mark.parametrize('failure', ['worker-unavailable', 'missing-build-files'])
def test_cancelling_prepared_research_does_not_require_an_available_inference_runtime(env, monkeypatch, failure):
    import research_backend
    _, new, _ = env
    owner = new('research_stop_' + ('worker' if failure == 'worker-unavailable' else 'files'))
    source = imported(owner)
    analysis = analyze(owner, source)
    pending, context = prepare(owner, analysis, source)
    calls = []

    def unavailable_worker(_):
        calls.append('worker')
        raise HTTPException(503, 'Synthetic unavailable runtime')

    def missing_build():
        calls.append('implementation-hash')
        raise FileNotFoundError('Synthetic unavailable build inputs')

    if failure == 'worker-unavailable':
        monkeypatch.setattr(research_backend, 'run_worker', unavailable_worker)
    else:
        monkeypatch.setattr(research_backend, 'implementation_hash', missing_build)
    body = {'requestId': key(), 'expectedRevision': pending['plan']['revision'], 'context': context}
    path = '/api/research/interventions/' + pending['plan']['id'] + '/cancel'
    cancelled = ok(owner.post(path, json=body))
    assert cancelled['plan']['status'] == 'cancelled'
    assert cancelled['receipt']['result']['selected']['action'] == 'no-intervention'
    assert cancelled['receipt']['result']['selected']['estimatedSeconds'] == 0
    assert ok(owner.post(path, json=body)) == cancelled
    assert calls == []
