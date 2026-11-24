"""Real HTTP/SQLite adversarial boundaries with an injected, offline-only provider."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
import json
import sqlite3
from threading import Event
import time
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

from test_social import env, PASSWORD
import lexa_backend
import lexa_provider
from contextual_evaluation import TABLES as EVALUATION_TABLES
import server


def key():
    return str(uuid.uuid4())


def ok(response):
    assert response.status_code in (200, 201), response.text
    return response.json()


class OfflineProvider:
    """Test-only adapter using the real validator and mocked HTTPS transport."""

    config = lexa_provider.ProviderConfig(provider='anthropic', api_key='offline-test-key',
        model='claude-authority-test', allowed_models=('claude-authority-test',))

    def __init__(self, callback=None):
        self.calls = 0
        self.callback = callback

    def provider_capabilities(self):
        return lexa_provider.provider_capabilities(self.config)

    def generate(self, **values):
        self.calls += 1
        if self.callback:
            self.callback()
        def handle(_):
            rows = [{'id': item['id'], 'translation': 'Offline fixture translation'}
                    for item in values['items']]
            return httpx.Response(200, json={'type': 'message', 'role': 'assistant',
                'model': 'claude-authority-test', 'stop_reason': 'end_turn',
                'content': [{'type': 'text', 'text': json.dumps({'items': rows})}]})
        return lexa_provider.generate(**values, config=self.config,
                                      transport=httpx.MockTransport(handle))


def snapshot(client_id='legacy-1', text='Bonjour le monde.'):
    return {'v': 3, 'sys': 'en', 'texts': [{'id': client_id, 'title': 'Private fixture',
              'text': text, 'language': 'French', 'lang': 'latin', 'status': {},
              'gloss': {}, 'lines': {}, 'notes': {}, 'lt': {}, 'qa': {}}]}


def saved(client, state=None):
    current = ok(client.get('/api/lexa/state'))
    return ok(client.post('/api/lexa/state', json={'requestId': key(),
        'expectedRevision': current['revision'], 'state': state or snapshot()}))


def job_body(state, **changes):
    doc = state['state']['texts'][0]
    body = {'requestId': key(), 'documentId': doc['_nabu']['documentId'],
            'expectedRevision': doc['_nabu']['revision'], 'task': 'line-translations',
            'outputLanguage': 'en', 'items': [{'id': 'selection', 'start': 0, 'end': 7}]}
    body.update(changes)
    return body


def created(client, state):
    return ok(client.post('/api/lexa/jobs', json=job_body(state)))['job']


def run(client, job, request_id=None):
    return client.post('/api/lexa/jobs/' + job['id'] + '/run',
        json={'requestId': request_id or key(), 'expectedRevision': job['revision']})


def count(app, table):
    with sqlite3.connect(app.state.db_path) as conn:
        return conn.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]


def test_owner_and_account_header_guard_every_lexa_surface(env):
    app, new, anonymous = env
    app.state.lexa_provider = OfflineProvider()
    alice, bob = new('lexa_boundary_alice'), new('lexa_boundary_bob')
    state = saved(alice)
    job = created(alice, state)
    doc = state['state']['texts'][0]['_nabu']['documentId']
    for path in ['/api/lexa/state', '/api/lexa/capabilities', '/api/lexa/export',
                 '/api/lexa/jobs/' + job['id'], '/api/lexa/documents/' + doc + '/history']:
        assert anonymous.get(path).status_code == 401
        assert alice.get(path, headers={'X-Nabu-Account': bob.headers['X-Nabu-Account']}).status_code == 409
    assert bob.get('/api/lexa/jobs/' + job['id']).status_code == 404
    assert bob.get('/api/lexa/documents/' + doc + '/history').status_code == 404
    assert run(bob, job).status_code == 404
    assert bob.post('/api/lexa/jobs', json=job_body(state)).status_code == 404
    assert ok(bob.get('/api/lexa/state'))['state']['texts'] == []
    assert app.state.lexa_provider.calls == 0


def test_mutations_enforce_existing_csrf_and_origin(env):
    _, new, _ = env
    alice = new('lexa_csrf')
    body = {'requestId': key(), 'expectedRevision': 0, 'state': snapshot()}
    assert alice.post('/api/lexa/state', json=body, headers={'X-CSRF-Token': 'wrong'}).status_code == 403
    assert alice.post('/api/lexa/state', json=body, headers={'Origin': 'https://attacker.example'}).status_code == 403
    assert ok(alice.get('/api/lexa/state'))['revision'] == 0


def test_revocation_between_dependency_and_transaction_rejects_job(env, monkeypatch):
    app, new, _ = env
    app.state.lexa_provider = OfflineProvider()
    owner = new('lexa_tx_revoke')
    state = saved(owner)
    original_clock = lexa_backend.now_ms
    revoked = False
    def revoke_once():
        nonlocal revoked
        if not revoked:
            revoked = True
            with sqlite3.connect(app.state.db_path) as conn:
                conn.execute('DELETE FROM sessions WHERE user_id=?', (owner.headers['X-Nabu-Account'],))
        return original_clock()
    monkeypatch.setattr(lexa_backend, 'now_ms', revoke_once)
    response = owner.post('/api/lexa/jobs', json=job_body(state))
    assert response.status_code == 401
    assert count(app, 'lexa_jobs') == 0 and app.state.lexa_provider.calls == 0


def test_revocation_during_provider_call_rejects_result_and_cached_retry(env):
    app, new, _ = env
    owner = new('lexa_final_revoke')
    state = saved(owner)
    def revoke():
        with sqlite3.connect(app.state.db_path) as conn:
            conn.execute('DELETE FROM sessions WHERE user_id=?', (owner.headers['X-Nabu-Account'],))
    fake = OfflineProvider(revoke)
    app.state.lexa_provider = fake
    job = created(owner, state)
    command = key()
    assert run(owner, job, command).status_code == 401
    assert run(owner, job, command).status_code == 401
    assert fake.calls == 1
    with sqlite3.connect(app.state.db_path) as conn:
        row = conn.execute('SELECT status,result FROM lexa_jobs WHERE id=?', (job['id'],)).fetchone()
    assert row[0] in ('running', 'uncertain') and row[1] is None


def test_extension_revocation_during_provider_call_blocks_result(env):
    app, new, _ = env
    owner = new('lexa_extension_revoke')
    state = saved(owner)
    issued = ok(owner.post('/api/extension-tokens', json={'extensionId': 'a' * 32, 'label': 'Offline fixture'}))
    def revoke():
        with sqlite3.connect(app.state.db_path) as conn:
            conn.execute('DELETE FROM extension_tokens WHERE digest=?',
                         (hashlib.sha256(issued['token'].encode()).hexdigest(),))
    fake = OfflineProvider(revoke)
    app.state.lexa_provider = fake
    headers = {'Origin': 'chrome-extension://' + 'a' * 32,
               'Authorization': 'Bearer ' + issued['token'],
               'X-Nabu-Account': owner.headers['X-Nabu-Account']}
    with TestClient(app, headers=headers) as extension:
        job = ok(extension.post('/api/extension/lexa/jobs', json=job_body(state)))['job']
        response = extension.post('/api/extension/lexa/jobs/' + job['id'] + '/run',
            json={'requestId': key(), 'expectedRevision': job['revision']})
        assert response.status_code == 401
    assert fake.calls == 1
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT result FROM lexa_jobs WHERE id=?', (job['id'],)).fetchone()[0] is None


def test_duplicate_create_and_concurrent_run_dispatch_once(env):
    app, new, _ = env
    owner = new('lexa_exact_once_local')
    state = saved(owner)
    entered, finish = Event(), Event()
    def block():
        entered.set()
        assert finish.wait(5), 'test did not release provider'
    fake = OfflineProvider(block)
    app.state.lexa_provider = fake
    body = job_body(state)
    first = ok(owner.post('/api/lexa/jobs', json=body))['job']
    assert ok(owner.post('/api/lexa/jobs', json=body))['job']['id'] == first['id']
    conflicting = {**body, 'outputLanguage': 'de'}
    assert owner.post('/api/lexa/jobs', json=conflicting).status_code == 409
    command = key()
    with ThreadPoolExecutor(max_workers=2) as executor:
        pending = executor.submit(run, owner, first, command)
        assert entered.wait(5)
        try:
            retry = ok(run(owner, first, command))['job']
            assert retry['id'] == first['id'] and retry['status'] == 'running'
        finally:
            finish.set()
        result = ok(pending.result(timeout=5))['job']
    assert result['status'] == 'completed' and fake.calls == 1
    assert ok(run(owner, first, command))['job']['resultHash'] == result['resultHash']
    assert fake.calls == 1


def test_cancel_wins_without_freeing_live_provider_concurrency(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_cancel_race')
    state = saved(owner)
    monkeypatch.setattr(lexa_backend, 'MAX_ACTIVE_ACCOUNT', 1)
    job = None
    admission_results = []
    def cancel_and_try_admission():
        running = ok(owner.get('/api/lexa/jobs/' + job['id']))['job']
        cancelled = ok(owner.post('/api/lexa/jobs/' + job['id'] + '/cancel',
            json={'requestId': key(), 'expectedRevision': running['revision']}))['job']
        assert cancelled['status'] == 'cancelled'
        admission_results.append(owner.post('/api/lexa/jobs', json=job_body(state)).status_code)
    fake = OfflineProvider(cancel_and_try_admission)
    app.state.lexa_provider = fake
    job = created(owner, state)
    result = ok(run(owner, job))['job']
    assert result['status'] == 'cancelled' and result['result'] is None
    assert fake.calls == 1 and admission_results == [429]


def test_queued_cancel_releases_admission_without_external_work(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_queued_cancel')
    state = saved(owner)
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    monkeypatch.setattr(lexa_backend, 'MAX_ACTIVE_ACCOUNT', 1)
    first = created(owner, state)
    ok(owner.post('/api/lexa/jobs/' + first['id'] + '/cancel',
        json={'requestId': key(), 'expectedRevision': first['revision']}))
    second = created(owner, state)
    assert second['id'] != first['id'] and fake.calls == 0


def test_terminal_cancel_cannot_grow_unbounded_commands(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_bounded_cancel')
    state = saved(owner)
    app.state.lexa_provider = OfflineProvider()
    job = created(owner, state)
    monkeypatch.setattr(lexa_backend, 'MAX_RECORDS', count(app, 'lexa_commands'))
    cancelled = ok(owner.post('/api/lexa/jobs/' + job['id'] + '/cancel',
        json={'requestId': key(), 'expectedRevision': job['revision']}))['job']
    after_cancel = count(app, 'lexa_commands')
    for _ in range(3):
        response = owner.post('/api/lexa/jobs/' + job['id'] + '/cancel',
            json={'requestId': key(), 'expectedRevision': cancelled['revision']})
        assert response.status_code in (200, 409)
    assert count(app, 'lexa_commands') == after_cancel


def test_history_clear_cannot_reset_dispatched_daily_allowance(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_clear_quota')
    state = saved(owner)
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    monkeypatch.setattr(lexa_backend, 'MAX_DAILY_ACCOUNT_JOBS', 1)
    first = created(owner, state)
    assert ok(run(owner, first))['job']['status'] == 'completed'
    ok(owner.request('DELETE', '/api/lexa/history', json={'requestId': key(),
        'expectedRevision': state['revision'], 'confirmation': 'DELETE_MY_LEXA_DATA'}))
    state = saved(owner, snapshot(client_id='explicit-new-copy'))
    assert owner.post('/api/lexa/jobs', json=job_body(state)).status_code == 429
    assert fake.calls == 1


def test_source_removed_during_generation_cannot_be_resurrected(env):
    app, new, _ = env
    owner = new('lexa_deleted_inflight')
    state = saved(owner)
    def remove():
        saved(owner, {'v': 3, 'sys': 'en', 'texts': []})
    fake = OfflineProvider(remove)
    app.state.lexa_provider = fake
    job = created(owner, state)
    result = ok(run(owner, job))['job']
    assert result['status'] == 'cancelled' and result['result'] is None
    assert ok(owner.get('/api/lexa/state'))['state']['texts'] == []
    latest = ok(owner.get('/api/lexa/state'))
    assert owner.post('/api/lexa/state', json={'requestId': key(),
        'expectedRevision': latest['revision'], 'state': state['state']}).status_code == 409


def test_source_corrected_during_generation_keeps_old_result_historical(env):
    app, new, _ = env
    owner = new('lexa_corrected_inflight')
    state = saved(owner)
    original = state['state']['texts'][0]['_nabu']['sourceRef']
    def correct():
        revised = deepcopy(state['state'])
        revised['texts'][0]['text'] += ' Une correction.'
        saved(owner, revised)
    fake = OfflineProvider(correct)
    app.state.lexa_provider = fake
    job = created(owner, state)
    result = ok(run(owner, job))['job']
    assert result['status'] == 'completed' and result['sourceRef'] == original
    assert result['applicableToCurrentSource'] is False
    current = ok(owner.get('/api/lexa/state'))
    assert current['state']['texts'][0]['_nabu']['sourceRef'] != original
    assert current['state']['texts'][0]['gloss'] == {}


@pytest.mark.parametrize('malformed', [False, True])
def test_corrupt_historical_output_is_withheld(env, malformed):
    app, new, _ = env
    owner = new('lexa_receipt_integrity')
    state = saved(owner)
    app.state.lexa_provider = OfflineProvider()
    job = created(owner, state)
    result = ok(run(owner, job))['job']
    assert result['historicalResultVerified'] is True
    with sqlite3.connect(app.state.db_path) as conn:
        payload = json.loads(conn.execute('SELECT result FROM lexa_jobs WHERE id=?', (job['id'],)).fetchone()[0])
        payload['items'][0]['translation'] = 'Tampered stored response'
        changed = '{invalid-json:Tampered stored response' if malformed else json.dumps(payload)
        conn.execute('UPDATE lexa_jobs SET result=? WHERE id=?', (changed, job['id']))
    response = owner.get('/api/lexa/jobs/' + job['id'])
    assert response.status_code in (200, 409)
    if response.status_code == 200:
        result = response.json()['job']
        assert result['historicalResultVerified'] is False and result['result'] is None
    assert 'Tampered stored response' not in response.text


def test_team_owner_cannot_read_member_records_and_revocation_blocks_completion(env):
    from test_intents import team
    app, new, _ = env
    owner, member = new('lexa_team_owner'), new('lexa_team_member')
    scope = 'lexa-team-scope'
    team(owner, scope, member)
    state = ok(member.post('/api/lexa/state', json={'requestId': key(),
        'tenantId': scope, 'expectedRevision': 0, 'state': snapshot()}))
    def remove_membership():
        with sqlite3.connect(app.state.db_path) as conn:
            conn.execute('DELETE FROM decision_memberships WHERE tenant_id=? AND user_id=?',
                         (scope, member.headers['X-Nabu-Account']))
    fake = OfflineProvider(remove_membership)
    app.state.lexa_provider = fake
    job = created(member, state)
    assert owner.get('/api/lexa/jobs/' + job['id']).status_code == 404
    assert ok(owner.get('/api/lexa/state', params={'tenantId': scope}))['state']['texts'] == []
    assert run(member, job).status_code == 403
    assert member.get('/api/lexa/state', params={'tenantId': scope}).status_code == 403
    assert member.get('/api/lexa/jobs/' + job['id']).status_code == 403
    assert fake.calls == 1
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT result FROM lexa_jobs WHERE id=?', (job['id'],)).fetchone()[0] is None


def test_expired_queued_work_releases_unspent_daily_allowance(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_queue_expiry')
    state = saved(owner)
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    monkeypatch.setattr(lexa_backend, 'MAX_DAILY_ACCOUNT_JOBS', 1)
    first = created(owner, state)
    future = lexa_backend.now_ms() + lexa_backend.QUEUE_LEASE_MS + 1
    monkeypatch.setattr(lexa_backend, 'now_ms', lambda: future)
    ok(owner.get('/api/lexa/capabilities'))  # Runs bounded service housekeeping.
    expired = ok(owner.get('/api/lexa/jobs/' + first['id']))['job']
    assert expired['status'] == 'cancelled' and expired['externalExecution'] == 'not-dispatched'
    second = created(owner, state)
    assert second['id'] != first['id'] and fake.calls == 0


def test_maintenance_cannot_race_a_separate_early_lease_release(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_lease_finalize')
    state = saved(owner)
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    job = created(owner, state)
    connect = sqlite3.connect
    interrupted = []

    class ObservedConnection(sqlite3.Connection):
        def execute(self, sql, parameters=(), /):
            result = super().execute(sql, parameters)
            # Reproduce the exact interleaving: service releases its lease in an
            # autocommit statement while the result is not yet finalized, then
            # a separate authenticated reader performs ordinary maintenance.
            if ('UPDATE lexa_admission SET lease_until=0' in sql and
                    not self.in_transaction and not interrupted):
                status = super().execute('SELECT status FROM lexa_jobs WHERE id=?', (job['id'],)).fetchone()
                if status and status[0] == 'running':
                    interrupted.append(True)
                    owner.get('/api/lexa/capabilities')
            return result

    def observed_connect(*values, **kwargs):
        kwargs['factory'] = ObservedConnection
        return connect(*values, **kwargs)

    monkeypatch.setattr(sqlite3, 'connect', observed_connect)
    result = ok(run(owner, job))['job']
    assert result['status'] == 'completed' and result['result'] is not None
    assert result['historicalResultVerified'] and fake.calls == 1


def test_capacity_reduction_during_call_commits_small_terminal_failure(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_storage_final')
    state = saved(owner)
    def lower_storage_bound():
        # Inject a policy-capacity conflict after dispatch, without making a
        # provider call or allocating tens of MiB in a reversible unit fixture.
        monkeypatch.setattr(lexa_backend, 'MAX_STORAGE_BYTES', 1)
    fake = OfflineProvider(lower_storage_bound)
    app.state.lexa_provider = fake
    job = created(owner, state)
    result = ok(run(owner, job))['job']
    assert result['status'] == 'failed' and result['result'] is None
    assert result['error']['code'] == 'result-storage-capacity' and fake.calls == 1


def _route_matrix(state, job):
    """The complete private surface, including contextual help and evaluation."""
    document = state['state']['texts'][0]['_nabu']['documentId']
    meta = state['state']['texts'][0]['_nabu']
    change = {'requestId': key(), 'expectedRevision': state['revision']}
    transition = {'requestId': key(), 'expectedRevision': job['revision']}
    contextual = '/contextual-grammar'
    session, episode, attempt, presentation = key(), key(), key(), key()
    bound = {'requestId': key(), 'documentId': document, 'expectedRevision': meta['revision'],
             'sourceHash': meta['sourceHash'], 'sourceRef': deepcopy(meta['sourceRef'])}
    selection = {**bound, 'spans': [{'start': 0, 'end': 1}], 'outputLanguage': 'en',
                 'modality': 'reading', 'variant': 'gloss-highlight-rule'}
    return [
        ('GET', '/capabilities', '/capabilities', None),
        ('POST', '/compose', '/compose', {'requestId': key(), 'puzzleId': 'en-pieces', 'pieceIds': [], 'catalogVersion': 'lexama-pieces/1'}),
        ('GET', '/state', '/state', None),
        ('POST', '/state', '/state', {**change, 'state': snapshot('anonymous-attempt')}),
        ('POST', '/import/preview', '/import/preview', {'snapshot': snapshot('anonymous-import')}),
        ('POST', '/import', '/import', {**change, 'snapshot': snapshot('anonymous-import'), 'confirmImport': True}),
        ('GET', '/documents/{document_id}/history', '/documents/' + document + '/history', None),
        ('GET', '/documents/{document_id}/structure', '/documents/' + document + '/structure?start=0&end=1&revision=' + str(meta['revision']) + '&sourceHash=' + meta['sourceHash'], None),
        ('GET', '/export', '/export', None),
        ('DELETE', '/history', '/history', {**change, 'confirmation': 'DELETE_MY_LEXA_DATA'}),
        ('POST', '/jobs', '/jobs', job_body(state)),
        ('GET', '/jobs/{job_id}', '/jobs/' + job['id'], None),
        ('POST', '/jobs/{job_id}/cancel', '/jobs/' + job['id'] + '/cancel', transition),
        ('POST', '/jobs/{job_id}/run', '/jobs/' + job['id'] + '/run', transition),
        ('POST', '/exposures', '/exposures', {'requestId': key(), 'documentId': document,
            'expectedRevision': 1, 'kind': 'support-viewed', 'start': 0, 'end': 7}),
        ('GET', contextual + '/capabilities', contextual + '/capabilities', None),
        ('GET', '/documents/{document_id}/contextual-grammar',
            '/documents/' + document + '/contextual-grammar?start=0&end=1&revision=' + str(meta['revision']) +
            '&sourceHash=' + meta['sourceHash'] + '&outputLanguage=en', None),
        ('POST', contextual + '/analyses', contextual + '/analyses', selection),
        ('POST', contextual + '/provider-analyses', contextual + '/provider-analyses',
            {**selection, 'providerJobId': job['id']}),
        ('POST', contextual + '/events', contextual + '/events', {**bound, 'kind': 'gloss',
            'start': 0, 'end': 1, 'modality': 'reading', 'variant': 'gloss-highlight-rule',
            'presentationId': presentation}),
        ('POST', contextual + '/listening', contextual + '/listening',
            {**selection, 'modality': 'listening'}),
        ('GET', contextual + '/listening/{session_id}', contextual + '/listening/' + session, None),
        ('POST', contextual + '/listening/{session_id}/actions', contextual + '/listening/' + session + '/actions',
            {**bound, 'expectedSessionRevision': 1, 'action': 'show-captions'}),
        ('POST', contextual + '/listening/{session_id}/help', contextual + '/listening/' + session + '/help',
            {**bound, 'expectedSessionRevision': 1, 'providerJobId': job['id']}),
        ('POST', contextual + '/episodes', contextual + '/episodes',
            {**selection, 'constructionId': 'fr-negation'}),
        ('POST', contextual + '/episodes/{episode_id}/help', contextual + '/episodes/' + episode + '/help',
            {**bound, 'providerJobId': job['id']}),
        ('POST', contextual + '/episodes/{episode_id}/complete', contextual + '/episodes/' + episode + '/complete', bound),
        ('POST', contextual + '/episodes/{episode_id}/assessments', contextual + '/episodes/' + episode + '/assessments',
            {**bound, 'phase': 'immediate'}),
        ('POST', contextual + '/assessments/{attempt_id}/listening', contextual + '/assessments/' + attempt + '/listening', bound),
        ('POST', contextual + '/episodes/{episode_id}/assistance', contextual + '/episodes/' + episode + '/assistance',
            {**bound, 'kind': 'hint', 'attemptId': attempt}),
        ('POST', contextual + '/assessments/{attempt_id}/responses', contextual + '/assessments/' + attempt + '/responses',
            {**bound, 'outcome': 'skip'}),
        ('GET', contextual + '/evaluation/due', contextual + '/evaluation/due', None),
        ('GET', contextual + '/evaluation/report', contextual + '/evaluation/report', None),
    ]


@pytest.mark.parametrize('extension', [False, True], ids=['web', 'extension'])
def test_complete_private_route_matrix_denies_anonymous_without_mutation_or_cache(env, extension):
    app, new, anonymous = env
    owner = new('lexa_anonymous_owner')
    marker = 'PRIVATE-LEXA-ANONYMOUS-CANARY-' + key()
    state = saved(owner, snapshot(text=marker))
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    job = created(owner, state)
    prefix = '/api/extension/lexa' if extension else '/api/lexa'
    matrix = _route_matrix(state, job)
    registered = {(method, route.path[len(prefix):]) for route in app.routes
                  if getattr(route, 'path', '').startswith(prefix + '/')
                  for method in getattr(route, 'methods', ())}
    assert registered == {(method, template) for method, template, _, _ in matrix}
    tables = (['lexa_' + name for name in lexa_backend.TABLES] +
              ['contextual_eval_' + name for name in EVALUATION_TABLES] +
              ['lexa_admission', 'circuit_inputs', 'research_observations', 'content_events'])
    before = {table: count(app, table) for table in tables}
    headers = {'Origin': 'chrome-extension://' + 'a' * 32 if extension else 'http://testserver',
               'X-Nabu-Account': owner.headers['X-Nabu-Account']}
    for method, _, route, body in matrix:
        response = anonymous.request(method, prefix + route, headers=headers,
                                     **({'json': body} if body is not None else {}))
        assert response.status_code == 401, (method, route, response.text)
        assert 'no-store' in response.headers.get('cache-control', '')
        assert marker not in response.text and fake.config.api_key not in response.text
    assert {table: count(app, table) for table in tables} == before
    assert fake.calls == 0


@pytest.mark.parametrize('extension', [False, True], ids=['web', 'extension'])
def test_hostile_origin_cannot_use_valid_lexa_credentials(env, extension):
    app, new, _ = env
    owner = new('lexa_origin_owner')
    state = saved(owner)
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    job = created(owner, state)
    if extension:
        issued = ok(owner.post('/api/extension-tokens', json={'extensionId': 'a' * 32,
                                                            'label': 'Origin fixture'}))
        client = TestClient(app, headers={'Authorization': 'Bearer ' + issued['token'],
            'X-Nabu-Account': owner.headers['X-Nabu-Account']})
        prefix = '/api/extension/lexa'
    else:
        client, prefix = owner, '/api/lexa'
    try:
        for method, _, route, body in _route_matrix(state, job):
            if method == 'GET' and not extension:
                # Browser read isolation additionally comes from same-origin/CORS;
                # mutation rejection is the cookie-bearing CSRF boundary here.
                continue
            response = client.request(method, prefix + route, headers={'Origin': 'https://attacker.invalid'},
                                      **({'json': body} if body is not None else {}))
            assert response.status_code == 403, (method, route, response.text)
            assert 'access-control-allow-origin' not in response.headers
            assert 'no-store' in response.headers.get('cache-control', '')
        assert ok(owner.get('/api/lexa/jobs/' + job['id']))['job']['status'] == 'queued'
        assert fake.calls == 0
    finally:
        if extension:
            client.close()


def _asgi_request(app, path, headers, receive, method='POST'):
    """Exercise middleware receive boundaries without TestClient pre-buffering."""
    messages = []
    scope = {'type': 'http', 'asgi': {'version': '3.0'}, 'http_version': '1.1',
             'scheme': 'http', 'method': method, 'path': path, 'raw_path': path.encode(),
             'query_string': b'', 'root_path': '', 'server': ('testserver', 80),
             'client': ('anonymous-fixture', 12345),
             'headers': [(name.lower().encode('ascii'), value.encode('ascii'))
                         for name, value in headers.items()]}

    async def send(message):
        messages.append(message)

    asyncio.run(app(scope, receive, send))
    start = next(message for message in messages if message['type'] == 'http.response.start')
    body = b''.join(message.get('body', b'') for message in messages if message['type'] == 'http.response.body')
    return start['status'], dict(start['headers']), body


@pytest.mark.parametrize('extension', [False, True], ids=['web', 'extension'])
@pytest.mark.parametrize('forged', [False, True], ids=['missing-credential', 'forged-credential'])
def test_anonymous_large_upload_is_rejected_before_consuming_body(env, extension, forged):
    app, _, _ = env
    prefix = '/api/extension/lexa' if extension else '/api/lexa'
    headers = {'Origin': 'chrome-extension://' + 'a' * 32 if extension else 'http://testserver',
               'Content-Type': 'application/json', 'X-Nabu-Account': key()}
    if forged:
        headers['Authorization' if extension else 'Cookie'] = (
            'Bearer nabu_ext_' + 'X' * 43 if extension else 'nabu_session=' + 'X' * 43)
    consumed = []

    async def receive():
        consumed.append(True)
        return {'type': 'http.request', 'body': b'{invalid-json}', 'more_body': False}

    status, response_headers, _ = _asgi_request(app, prefix + '/import/preview', headers, receive)
    assert status == 401 and consumed == []
    assert b'no-store' in response_headers[b'cache-control']


def _authorized_asgi_headers(owner, extension=False):
    headers = {'Origin': 'http://testserver', 'Content-Type': 'application/json',
               'X-Nabu-Account': owner.headers['X-Nabu-Account'],
               'X-CSRF-Token': owner.headers['X-CSRF-Token'],
               'Cookie': 'nabu_session=' + owner.cookies.get('nabu_session')}
    if extension:
        issued = ok(owner.post('/api/extension-tokens', json={'extensionId': 'a' * 32,
                                                            'label': 'Body fixture'}))
        headers = {'Origin': 'chrome-extension://' + 'a' * 32,
                   'Authorization': 'Bearer ' + issued['token'],
                   'X-Nabu-Account': owner.headers['X-Nabu-Account'],
                   'Content-Type': 'application/json'}
    return headers


@pytest.mark.parametrize('extension', [False, True], ids=['web', 'extension'])
@pytest.mark.parametrize('large', [False, True], ids=['job-body', 'state-body'])
def test_declared_and_streamed_body_limits_hold_for_authenticated_attackers(env, extension, large):
    app, new, _ = env
    owner = new('lexa_body_owner')
    headers = _authorized_asgi_headers(owner, extension)
    path = ('/api/extension/lexa' if extension else '/api/lexa') + ('/state' if large else '/jobs')
    limit = 6 * 1024 * 1024 if large else 65536 if extension else 16384
    consumed = []

    async def absent_body():
        consumed.append(True)
        return {'type': 'http.request', 'body': b'', 'more_body': False}

    status, response_headers, _ = _asgi_request(app, path, {**headers, 'Content-Length': str(limit + 1)}, absent_body)
    assert status == 413 and not consumed
    assert b'no-store' in response_headers[b'cache-control']
    chunk = b' ' * 16384
    received = 0

    async def streamed_body():
        nonlocal received
        received += len(chunk)
        return {'type': 'http.request', 'body': chunk, 'more_body': True}

    # An understated header must not defeat the independent byte counter.
    status, _, _ = _asgi_request(app, path, {**headers, 'Content-Length': '1'}, streamed_body)
    assert status == 413 and limit < received <= limit + len(chunk)
    assert count(app, 'lexa_states') == count(app, 'lexa_jobs') == 0


def test_large_upload_deadline_does_not_hold_an_authenticated_connection_forever(env, monkeypatch):
    app, new, _ = env
    owner = new('lexa_upload_deadline')
    monkeypatch.setattr(server, 'LEXA_UPLOAD_SECONDS', 0.01)
    reads = []

    async def stalled_upload():
        reads.append(True)
        await asyncio.sleep(1)
        return {'type': 'http.request', 'body': b' ', 'more_body': True}

    status, headers, _ = _asgi_request(app, '/api/lexa/import/preview',
                                     _authorized_asgi_headers(owner), stalled_upload)
    assert status == 408 and len(reads) == 1
    assert b'no-store' in headers[b'cache-control']
    assert count(app, 'lexa_imports') == 0


def test_public_shell_assets_and_private_paths_do_not_disclose_account_or_provider_data(env, monkeypatch):
    app, new, anonymous = env
    owner = new('lexa_static_privacy')
    private = 'PRIVATE-STATIC-CANARY-' + key()
    secret = 'SERVER-ONLY-CREDENTIAL-' + key()
    monkeypatch.setenv('NABU_LEXA_ANTHROPIC_API_KEY', secret)
    state = saved(owner, snapshot(text=private))
    assert private in owner.get('/api/lexa/export').text  # Real persisted canary.
    for path in ('/lexa', '/lexa.html', '/lexa.js', '/lexa-core.js', '/lexa-client.js', '/lexa.css'):
        response = anonymous.get(path)
        assert response.status_code == 200, path
        if path in ('/lexa', '/lexa.html', '/lexa.js', '/lexa.css'):
            assert 'no-cache' in {value.strip() for value in response.headers.get('cache-control', '').split(',')}
        assert private not in response.text and secret not in response.text
        assert state['state']['texts'][0]['_nabu']['documentId'] not in response.text
    for path in ('/server.py', '/lexa_backend.py', '/lexa_provider.py', '/.env',
                 '/.data/nabu.sqlite3', '/tests/test_lexa_authority.py',
                 '/%2e%2e/lexa_provider.py', '/%2e%2e%2flexa_provider.py'):
        response = anonymous.get(path)
        assert response.status_code == 404, (path, response.status_code)
        assert private not in response.text and secret not in response.text
    response = owner.get('/api/lexa/export')
    assert 'no-store' in response.headers['cache-control']
    assert response.headers['x-content-type-options'] == 'nosniff'
    assert response.headers['referrer-policy'] == 'no-referrer'


def test_new_job_rate_limit_preserves_exact_receipt_retry_and_cancellation(env):
    app, new, _ = env
    owner = new('lexa_rate_reconcile')
    state = saved(owner)
    fake = OfflineProvider()
    app.state.lexa_provider = fake
    command = job_body(state)
    original = ok(owner.post('/api/lexa/jobs', json=command))['job']
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('UPDATE rate_limits SET used=180,expires=? WHERE bucket=? AND subject=?',
            (int(time.time()) + 3600, 'lexa-job-admission', owner.headers['X-Nabu-Account']))
    denied = owner.post('/api/lexa/jobs', json=job_body(state))
    assert denied.status_code == 429 and 'retry-after' in denied.headers
    assert ok(owner.post('/api/lexa/jobs', json=command))['job']['id'] == original['id']
    inspected = owner.get('/api/lexa/jobs/' + original['id'])
    assert inspected.status_code == 200 and 'no-store' in inspected.headers['cache-control']
    cancelled = ok(owner.post('/api/lexa/jobs/' + original['id'] + '/cancel',
        json={'requestId': key(), 'expectedRevision': original['revision']}))['job']
    assert cancelled['status'] == 'cancelled' and fake.calls == 0
    assert count(app, 'lexa_jobs') == 1


def test_import_preview_rate_limit_is_bound_to_authenticated_work(env):
    app, new, anonymous = env
    owner = new('lexa_preview_limit')
    payload = {'snapshot': snapshot()}
    ok(owner.post('/api/lexa/import/preview', json=payload))
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('UPDATE rate_limits SET used=60,expires=? WHERE bucket=? AND subject=?',
            (int(time.time()) + 3600, 'lexa-import-preview', owner.headers['X-Nabu-Account']))
    response = owner.post('/api/lexa/import/preview', json=payload)
    assert response.status_code == 429 and 'retry-after' in response.headers
    assert anonymous.post('/api/lexa/import/preview', json=payload,
        headers={'X-Nabu-Account': owner.headers['X-Nabu-Account']}).status_code == 401
    assert ok(owner.get('/api/lexa/state'))['state']['texts'] == []
    assert count(app, 'lexa_imports') == 0
