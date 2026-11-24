"""Real authenticated completed-job HTTP flow with a synthetic HTTP transport.

The production provider adapter, typed validation, operating policy, reservation
ledger, jobs and SQLite routes all run. No external provider request or human
learning/review claim is made by these tests.
"""
from copy import deepcopy
from collections import Counter
import hashlib
import json
import sqlite3
import time

import httpx
import pytest

import contextual_evaluation as evaluation
import lexa_provider as provider
import provider_policy
from lexa_contracts import parse_text_import
from test_lexa_backend import env, document, key, ok, save


ROOT = '/api/lexa/contextual-grammar'
TEXT = '😀 They turned the light off.'
SPANS = [{'start': 8, 'end': 14}, {'start': 25, 'end': 28}]
RUSSIAN = 'Нет книги.'
MODEL = 'claude-contextual-http-fixture'
RETURNED = 'claude-contextual-http-returned'
RULE = 'PRIVATE_MOCK_RULE_EXPLANATION'
REASON = 'PRIVATE_MOCK_CUE_REASON'
ALTERNATIVE = 'PRIVATE_MOCK_CANDIDATE_LABEL'


def bounded(item, **changes):
    meta = item['_nabu']
    return {'requestId': key(), 'documentId': meta['documentId'],
            'expectedRevision': meta['revision'], 'sourceHash': meta['sourceHash'],
            'sourceRef': deepcopy(meta['sourceRef']), **changes}


def analysis_body(item, identifier, spans=SPANS, **changes):
    return {**bounded(item), 'providerJobId': identifier, 'spans': deepcopy(spans),
            'outputLanguage': 'en', 'modality': 'reading', 'variant': 'gloss-highlight-rule', **changes}


def queue_body(item, spans=SPANS, *, task='contextual-grammar', output='en', **changes):
    selected = {'id': 'exact-occurrence', 'start': spans[0]['start'], 'end': spans[-1]['end']}
    if task == 'contextual-grammar' and len(spans) > 1:
        selected['targetSpans'] = deepcopy(spans)
    return {'requestId': key(), 'documentId': item['_nabu']['documentId'],
            'expectedRevision': item['_nabu']['revision'], 'task': task,
            'outputLanguage': output, 'items': [selected], **changes}


def rows(app, table):
    with sqlite3.connect(app.state.db_path) as conn:
        conn.row_factory = sqlite3.Row
        return [dict(row) for row in conn.execute('SELECT * FROM ' + table)]


def configure(monkeypatch, tmp_path, documents, *, tasks=None, max_requests=8):
    """Use the real configured provider; inject only httpx's transport seam."""
    sources = sorted({(item['_nabu']['sourceHash'], item['_nabu']['sourceRef']['language'])
                      for item in documents})
    policy = {'schemaVersion': 1, 'enabled': True, 'id': 'synthetic-contextual-http',
        'approvedBy': 'PRIVATE_HTTP_OPERATOR', 'approvalReference': 'PRIVATE_HTTP_APPROVAL',
        'expiresAt': int(time.time()) + 3600, 'provider': 'anthropic', 'model': MODEL,
        'returnedModels': [RETURNED],
        'sourceScope': [{'sha256': sha, 'language': language, 'rightsBasis': 'Authored synthetic text',
                         'approvalReference': 'PRIVATE_SOURCE_AUTHORIZATION'} for sha, language in sources],
        'tasks': tasks or ['contextual-grammar', 'question'], 'outputLanguages': ['en', 'de'],
        'maxRequests': max_requests, 'spendingLimitMicroUsd': max_requests * 100,
        'reservePerRequestMicroUsd': 100,
        'providerSpendLimitEvidence': 'PRIVATE_TEST_ONLY_LIMIT_ASSERTION'}
    path = tmp_path / 'contextual-http-policy.json'
    path.write_text(json.dumps(policy))
    ledger = tmp_path / 'contextual-http-ledger.sqlite3'
    for name, value in {
        'NABU_LEXA_PROVIDER': 'anthropic', 'NABU_LEXA_ANTHROPIC_API_KEY': 'synthetic-http-secret',
        'NABU_LEXA_MODEL': MODEL, 'NABU_LEXA_ALLOWED_MODELS': MODEL,
        'NABU_LEXA_OPERATING_POLICY': str(path), 'NABU_LEXA_OPERATING_LEDGER': str(ledger),
    }.items():
        monkeypatch.setenv(name, value)
    state = {'calls': [], 'mutate': None, 'policy': path, 'ledger': ledger}
    original_send = provider._send

    def respond(request):
        assert str(request.url) == provider.ENDPOINT and request.method == 'POST'
        sent = json.loads(request.content)
        data = json.loads(sent['messages'][0]['content'])
        state['calls'].append({'body': sent, 'data': data})
        item = data['items'][0]
        if data['task'] == 'question':
            output = {'items': [{'id': item['id'], 'answer': 'Existing question task still returns its result.'}]}
        else:
            quote = item.get('targetSpans', [item])[0]
            output = {'items': [{'id': item['id'], 'contextual': {
                'status': 'proposed', 'meaning': 'Synthetic contextual meaning.',
                'candidates': [{'id': 'private-rule-name', 'label': ALTERNATIVE,
                                'meaning': 'Private mock alternative meaning.'}],
                'cues': [{'id': 'private-cue-name', 'start': quote['start'], 'end': quote['end'],
                          'text': quote['text'], 'type': 'construction', 'force': 'supports',
                          'supports': REASON, 'candidateIds': ['private-rule-name']}],
                'explanation': RULE, 'uncertainty': ['PRIVATE_MOCK_UNCERTAINTY; linguistic quality is unverified.']}}]}
        if state['mutate']:
            state['mutate'](output, data)
        return httpx.Response(200, json={'type': 'message', 'role': 'assistant', 'model': RETURNED,
            'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': json.dumps(output)}],
            'usage': {'input_tokens': 1, 'output_tokens': 1}}, headers={'request-id': 'synthetic-http'})

    async def send(body, config, transport):
        assert transport is None  # No transport mode is accepted from public JSON.
        return await original_send(body, config, httpx.MockTransport(respond))

    monkeypatch.setattr(provider, '_send', send)
    return state


def complete(client, item, spans=SPANS, **changes):
    creation = queue_body(item, spans, **changes)
    queued = ok(client.post('/api/lexa/jobs', json=creation))['job']
    run = {'requestId': key(), 'expectedRevision': queued['revision']}
    result = ok(client.post('/api/lexa/jobs/' + queued['id'] + '/run', json=run))['job']
    return result, creation, run


def assert_rule_hidden(value):
    serialized = json.dumps(value)
    for text in (RULE, REASON, ALTERNATIVE, 'PRIVATE_MOCK_UNCERTAINTY',
                 'private-rule-name', 'private-cue-name'):
        assert text not in serialized


def test_save_queue_run_projection_preserves_discontinuous_source_and_all_retries(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_http_cycle')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    creation = queue_body(item)
    queued = ok(alice.post('/api/lexa/jobs', json=creation))['job']
    assert queued['status'] == 'queued' and queued['result'] is None
    assert not queued['contextualResultAvailable'] and runtime['calls'] == []
    assert ok(alice.post('/api/lexa/jobs', json=creation))['job'] == queued
    run = {'requestId': key(), 'expectedRevision': queued['revision']}
    path = '/api/lexa/jobs/' + queued['id']
    done = ok(alice.post(path + '/run', json=run))['job']
    assert done['status'] == 'completed' and done['historicalResultVerified']
    assert done['contextualResultAvailable'] and done['result'] is None
    assert_rule_hidden(done)
    assert ok(alice.post(path + '/run', json=run))['job'] == done
    assert ok(alice.get(path))['job'] == done
    sent = runtime['calls'][0]['data']['items'][0]
    assert sent['text'] == 'turned the light off'
    assert sent['targetSpans'] == [{'start': 8, 'end': 14, 'text': 'turned'},
                                   {'start': 25, 'end': 28, 'text': 'off'}]
    for variant in ('gloss-only', 'gloss-highlight', 'gloss-highlight-rule'):
        body = analysis_body(item, done['id'], variant=variant)
        first = ok(alice.post(ROOT + '/provider-analyses', json=body))
        assert ok(alice.post(ROOT + '/provider-analyses', json=body)) == first
        view = first['analysis']
        assert view['selection']['text'] == 'turned the light off' and view['selection']['discontinuous']
        assert [s['text'] for s in view['targetSpans']] == ['turned', 'off']
        assert view['binding'] == item['_nabu'] and view['provenance']['jobId'] == done['id']
        assert view['providerCalls'] == 0 and not view['learningEvidenceCreated'] and not view['masteryUpdated']
        if variant == 'gloss-highlight-rule':
            assert view['explanation'] == RULE and view['cues'][0]['supports'] == REASON
        else:
            assert_rule_hidden(first)
            assert not view['candidates'] and view['explanation'] is None
        assert bool(view['cues']) == (variant != 'gloss-only')
    assert len(runtime['calls']) == 1 and len(rows(app, 'lexa_jobs')) == 1
    assert len(rows(app, 'lexa_context_presentations')) == 3
    assert rows(app, 'research_observations') == []
    policy = provider_policy.load_policy(str(runtime['policy']), provider='anthropic', model=MODEL)
    assert provider_policy.ledger_summary(str(runtime['ledger']), policy)['requestsReserved'] == 1
    raw = json.dumps(runtime['calls'])
    for secret in ('PRIVATE_HTTP_OPERATOR', 'PRIVATE_HTTP_APPROVAL', 'PRIVATE_SOURCE_AUTHORIZATION',
                   'PRIVATE_TEST_ONLY_LIMIT_ASSERTION', item['_nabu']['sourceHash'],
                   item['_nabu']['sourceRef']['contentId'], 'synthetic-http-secret'):
        assert secret not in raw


def test_provider_projection_needs_authenticated_owner_and_current_account(env, tmp_path, monkeypatch):
    _, new, anonymous = env
    alice, bob = new('provider_owner'), new('provider_other')
    own = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    other = save(bob, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [own])
    done, _, _ = complete(alice, own)
    body = analysis_body(own, done['id'])
    assert anonymous.post(ROOT + '/provider-analyses', json=body).status_code == 401
    assert bob.post(ROOT + '/provider-analyses', json=body).status_code == 404
    assert bob.post(ROOT + '/provider-analyses', json=analysis_body(other, done['id'])).status_code == 404
    assert alice.post(ROOT + '/provider-analyses', headers={'Origin': 'https://foreign.invalid'}, json=body).status_code == 403
    csrf = alice.headers.pop('X-CSRF-Token')
    assert alice.post(ROOT + '/provider-analyses', json=body).status_code == 403
    alice.headers['X-CSRF-Token'] = csrf
    account = alice.headers['X-Nabu-Account']
    alice.headers['X-Nabu-Account'] = bob.headers['X-Nabu-Account']
    assert alice.post(ROOT + '/provider-analyses', json=body).status_code == 409
    alice.headers['X-Nabu-Account'] = account
    assert len(runtime['calls']) == 1


@pytest.mark.parametrize('change', ['text', 'language', 'media'])
def test_completed_provider_result_and_prior_retry_reject_source_revisions(env, tmp_path, monkeypatch, change):
    _, new, _ = env
    alice = new('provider_stale_' + change)
    state = save(alice, [document(language='en', text=TEXT)])
    item = state['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item)
    body = analysis_body(item, done['id'])
    ok(alice.post(ROOT + '/provider-analyses', json=body))
    changed = deepcopy(item)
    if change == 'text':
        changed['text'] += ' Then they left.'
    elif change == 'language':
        changed['language'] = 'de'
    else:
        changed['media'] = {'kind': 'audio', 'url': 'https://example.invalid/replacement.ogg'}
    current = save(alice, [changed], revision=state['revision'])['state']['texts'][0]
    assert alice.post(ROOT + '/provider-analyses', json=body).status_code == 409
    assert alice.post(ROOT + '/provider-analyses', json=analysis_body(current, done['id'])).status_code == 409
    historical = ok(alice.get('/api/lexa/jobs/' + done['id']))['job']
    assert not historical['applicableToCurrentSource'] and historical['result'] is None
    assert_rule_hidden(historical)
    assert len(runtime['calls']) == 1


def test_completed_job_requires_exact_selection_output_task_and_document(env, tmp_path, monkeypatch):
    _, new, _ = env
    alice = new('provider_exact_binding')
    state = save(alice, [document(language='en', text=TEXT), document(language='en', text=TEXT)])
    item, second = state['state']['texts']
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item)
    for body in (analysis_body(item, done['id'], outputLanguage='de'),
                 analysis_body(second, done['id']),
                 analysis_body(item, done['id'], spans=[{'start': 8, 'end': 28}]),
                 analysis_body(item, done['id'], spans=[{'start': 3, 'end': 7}])):
        assert alice.post(ROOT + '/provider-analyses', json=body).status_code == 409
    assert alice.post(ROOT + '/provider-analyses', json=analysis_body(item, done['id'], modality='listening')).status_code == 422
    old, _, _ = complete(alice, item, spans=[{'start': 8, 'end': 28}], task='question', question='Explain the source.')
    assert old['result']['items'][0]['answer'].startswith('Existing question task')
    assert 'contextualResultAvailable' not in old
    assert alice.post(ROOT + '/provider-analyses', json=analysis_body(item, old['id'])).status_code == 409
    assert len(runtime['calls']) == 2


def test_uncompleted_jobs_do_not_trigger_provider_from_projection_and_request_ids_cannot_be_reused(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_no_autorun')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    queued = ok(alice.post('/api/lexa/jobs', json=queue_body(item)))['job']
    body = analysis_body(item, queued['id'], variant='gloss-only')
    assert alice.post(ROOT + '/provider-analyses', json=body).status_code == 409
    assert runtime['calls'] == [] and not runtime['ledger'].exists()
    done = ok(alice.post('/api/lexa/jobs/' + queued['id'] + '/run',
                        json={'requestId': key(), 'expectedRevision': queued['revision']}))['job']
    first = ok(alice.post(ROOT + '/provider-analyses', json=body))
    assert ok(alice.post(ROOT + '/provider-analyses', json=body)) == first
    for changed in ({'variant': 'gloss-highlight-rule'}, {'providerJobId': key()}, {'outputLanguage': 'de'}):
        assert alice.post(ROOT + '/provider-analyses', json={**body, **changed}).status_code == 409
    assert done['status'] == 'completed' and len(runtime['calls']) == 1
    assert len(rows(app, 'lexa_context_presentations')) == 1


@pytest.mark.parametrize('task', ['term-cards', 'context-analysis', 'line-translations', 'question'])
def test_older_job_tasks_reject_discontinuous_field_before_admission_or_dispatch(env, tmp_path, monkeypatch, task):
    app, new, _ = env
    alice = new('provider_old_task')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    body = queue_body(item)
    body['task'] = task
    if task == 'question':
        body['question'] = 'Explain the source.'
    assert alice.post('/api/lexa/jobs', json=body).status_code == 422
    assert runtime['calls'] == [] and rows(app, 'lexa_jobs') == []


@pytest.mark.parametrize('mutation', [
    lambda value, _: value['items'][0]['contextual'].update(reviewStatus='approved'),
    lambda value, _: value['items'][0]['contextual']['cues'][0].update(text='fabricated source quote'),
    lambda value, _: value['items'][0].update(id='foreign-item'),
])
def test_malicious_provider_output_fails_job_and_cannot_be_projected(env, tmp_path, monkeypatch, mutation):
    app, new, _ = env
    alice = new('provider_invalid_output')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    runtime['mutate'] = mutation
    failed, _, _ = complete(alice, item)
    assert failed['status'] == 'failed' and failed['error']['code'] == 'invalid_output'
    assert failed['result'] is None and not failed['contextualResultAvailable']
    assert alice.post(ROOT + '/provider-analyses', json=analysis_body(item, failed['id'])).status_code == 409
    assert len(runtime['calls']) == 1 and rows(app, 'lexa_context_presentations') == []


def test_corrupted_completed_job_is_withheld_and_does_not_create_presentations(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_integrity')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item)
    with sqlite3.connect(app.state.db_path) as conn:
        stored = json.loads(conn.execute('SELECT result FROM lexa_jobs WHERE id=?', (done['id'],)).fetchone()[0])
        stored['items'][0]['contextual']['meaning'] = 'Tampered after the server stored the result hash.'
        conn.execute('UPDATE lexa_jobs SET result=? WHERE id=?', (json.dumps(stored), done['id']))
    public = ok(alice.get('/api/lexa/jobs/' + done['id']))['job']
    assert public['result'] is None and public['historicalResultVerified'] is False
    assert not public['contextualResultAvailable'] and public['error']['code'] == 'result-integrity'
    assert alice.post(ROOT + '/provider-analyses', json=analysis_body(item, done['id'])).status_code == 409
    assert rows(app, 'lexa_context_presentations') == [] and len(runtime['calls']) == 1


@pytest.mark.parametrize('variant', ['gloss-only', 'gloss-highlight', 'gloss-highlight-rule'])
def test_episode_provider_help_obeys_server_assignment_and_records_actual_delivery(env, tmp_path, monkeypatch, variant):
    app, new, _ = env
    alice = new('provider_assigned')
    item = save(alice, [document(language='ru', text=RUSSIAN)])['state']['texts'][0]
    spans = [{'start': 4, 'end': 9}]
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item, spans)
    monkeypatch.setattr(evaluation.secrets, 'choice', lambda choices: variant if choices == evaluation.VARIANTS else choices[0])
    episode = ok(alice.post(ROOT + '/episodes', json={**bounded(item), 'spans': spans,
        'outputLanguage': 'en', 'modality': 'reading', 'variant': 'gloss-highlight-rule',
        'constructionId': 'ru-existential-negative'}))['episode']
    assert episode['assignedVariant'] == variant
    body = bounded(item, providerJobId=done['id'])
    path = ROOT + '/episodes/' + episode['id'] + '/help'
    help_ = ok(alice.post(path, json=body))
    assert ok(alice.post(path, json=body)) == help_
    assert help_['analysis']['variant'] == variant
    assert help_['analysis']['meaningKind'] == 'provider-contextual'
    if variant != 'gloss-highlight-rule':
        assert_rule_hidden(help_)
    expected = {'gloss'} | ({'cue-highlight'} if variant != 'gloss-only' else set()) | (
        {'explanation'} if variant == 'gloss-highlight-rule' else set())
    receipts = [json.loads(row['payload']) for row in rows(app, 'contextual_eval_receipts')]
    assert {receipt['kind'] for receipt in receipts} == expected
    assert {receipt['id'] for receipt in receipts} == set(help_['receiptIds'])
    assert all(receipt['assignedVariant'] == variant and receipt['basis'] == 'server-delivered-support'
               and receipt['deliveryReference']['helpBasis'] == 'provider-contextual' for receipt in receipts)
    assert alice.post(path, json={**bounded(item), 'providerJobId': done['id'], 'variant': 'gloss-highlight-rule'}).status_code == 422
    assert rows(app, 'research_observations') == [] and len(runtime['calls']) == 1


def test_generic_provider_help_is_linked_to_active_attempt_without_client_episode_fields(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_active_help')
    item = save(alice, [document(language='ru', text=RUSSIAN)])['state']['texts'][0]
    spans = [{'start': 4, 'end': 9}]
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item, spans)
    monkeypatch.setattr(evaluation.secrets, 'choice', lambda choices: 'gloss-only' if choices == evaluation.VARIANTS else choices[0])
    episode = ok(alice.post(ROOT + '/episodes', json={**bounded(item), 'spans': spans,
        'outputLanguage': 'en', 'modality': 'reading', 'constructionId': 'ru-existential-negative'}))['episode']
    attempt = ok(alice.post(ROOT + '/episodes/' + episode['id'] + '/assessments',
                           json=bounded(item, phase='immediate')))['attempt']
    body = analysis_body(item, done['id'], spans, variant='gloss-highlight-rule')
    helped = ok(alice.post(ROOT + '/provider-analyses', json=body))
    assert ok(alice.post(ROOT + '/provider-analyses', json=body)) == helped
    receipts = [json.loads(row['payload']) for row in rows(app, 'contextual_eval_receipts')]
    assert {receipt['kind'] for receipt in receipts} == {'gloss', 'cue-highlight', 'explanation'}
    assert all(receipt['attemptId'] == attempt['id'] and receipt['relatedSource'] for receipt in receipts)
    assert any(receipt['protocolDeviation'] for receipt in receipts)
    answer = bounded(item, response=attempt['options'][0]['id'])
    result = ok(alice.post(ROOT + '/assessments/' + attempt['id'] + '/responses', json=answer))['result']
    assert result['assistance']['assistanceCondition'] == 'assisted'
    assert result['assistance']['relatedSourceHelp'] and result['assistance']['protocolDeviations']
    frozen = deepcopy(result)
    ok(alice.post(ROOT + '/provider-analyses', json={**body, 'requestId': key()}))
    assert ok(alice.post(ROOT + '/assessments/' + attempt['id'] + '/responses', json=answer))['result'] == frozen
    assert len(rows(app, 'contextual_eval_receipts')) == 3 and len(runtime['calls']) == 1


def test_listening_provider_help_reveals_captions_explicitly_and_retries_without_dispatch(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_listening_help')
    subtitle = parse_text_import('1\n00:00:01,000 --> 00:00:03,000\n' + TEXT + '\n', 'synthetic.srt')
    item = save(alice, [document(**subtitle, language='en',
        media={'kind': 'audio', 'url': 'https://example.invalid/synthetic.ogg'})])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item)
    start = {**bounded(item), 'spans': deepcopy(SPANS), 'outputLanguage': 'en',
             'modality': 'listening', 'variant': 'gloss-highlight'}
    view = ok(alice.post(ROOT + '/listening', json=start))
    assert view['captions'] is None and view['phase'] == 'audio-first'
    path = ROOT + '/listening/' + view['sessionId'] + '/help'
    invalid = bounded(item, expectedSessionRevision=view['revision'], providerJobId=key())
    assert alice.post(path, json=invalid).status_code == 404
    assert ok(alice.get(ROOT + '/listening/' + view['sessionId'])) == view
    assert rows(app, 'lexa_context_events') == []  # Failed help rolled caption state back too.
    body = bounded(item, expectedSessionRevision=view['revision'], providerJobId=done['id'])
    result = ok(alice.post(path, json=body))
    assert ok(alice.post(path, json=body)) == result
    assert result['analysis']['modality'] == 'listening' and result['analysis']['evidenceMode'] == 'transcript'
    assert result['analysis']['audio']['status'] == 'provided-cue'
    assert not result['analysis']['audio']['alignmentVerified']
    assert result['session']['captions'][0]['text'] == TEXT
    assert result['session']['assistance']['captionsUsed']
    assert_rule_hidden(result)
    assert [json.loads(row['payload'])['kind'] for row in rows(app, 'lexa_context_events')] == ['caption-opened']
    assert len(runtime['calls']) == 1 and rows(app, 'research_observations') == []


def test_explicit_policy_scope_rejection_fails_job_without_external_dispatch(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_http_policy')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item], tasks=['question'])
    done, _, _ = complete(alice, item)
    assert done['status'] == 'failed' and done['error']['code'] == 'source_scope_not_permitted'
    assert done['result'] is None and not done['contextualResultAvailable']
    assert not runtime['ledger'].exists() and runtime['calls'] == []
    assert alice.post(ROOT + '/provider-analyses', json=analysis_body(item, done['id'])).status_code == 409
    assert rows(app, 'lexa_context_presentations') == []


def test_export_withholds_raw_contextual_rules_preserves_metadata_and_does_not_rewrite_stored_results(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_export')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    contextual, _, _ = complete(alice, item)
    ordinary, _, _ = complete(alice, item, spans=[{'start': 8, 'end': 28}],
                              task='question', question='Synthetic ordinary question.')
    stored = {row['id']: row for row in rows(app, 'lexa_jobs')}
    assert RULE in stored[contextual['id']]['result']
    archive = ok(alice.get('/api/lexa/export'))['archive']
    exported = {row['id']: row for row in archive['jobs']}
    hidden = exported[contextual['id']]
    assert hidden['result'] is None and hidden['contextualResultWithheld'] is True
    assert hidden['resultAccess'] == 'source-bound contextual projection'
    for field in ('id', 'owner_user_id', 'scope', 'document_id', 'document_revision',
                  'source_ref', 'source_hash', 'status', 'revision', 'payload', 'result_hash'):
        assert hidden[field] == stored[contextual['id']][field]
    assert exported[ordinary['id']]['result'] == stored[ordinary['id']]['result']
    assert 'contextualResultWithheld' not in exported[ordinary['id']]
    assert json.loads(exported[ordinary['id']]['result'])['items'][0]['answer'].startswith('Existing question task')
    assert_rule_hidden(archive)
    assert {row['id']: row for row in rows(app, 'lexa_jobs')} == stored
    assert len(runtime['calls']) == 2


def test_precheck_cached_analysis_retry_records_help_once_for_each_active_attempt(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_cached_help')
    item = save(alice, [document(language='ru', text=RUSSIAN)])['state']['texts'][0]
    spans = [{'start': 4, 'end': 9}]
    runtime = configure(monkeypatch, tmp_path, [item])
    done, _, _ = complete(alice, item, spans)
    body = analysis_body(item, done['id'], spans)
    prior = ok(alice.post(ROOT + '/provider-analyses', json=body))
    assert rows(app, 'contextual_eval_receipts') == []
    monkeypatch.setattr(evaluation.secrets, 'choice', lambda choices: 'gloss-only' if choices == evaluation.VARIANTS else choices[0])

    def open_attempt():
        episode = ok(alice.post(ROOT + '/episodes', json={**bounded(item), 'spans': spans,
            'outputLanguage': 'en', 'modality': 'reading', 'constructionId': 'ru-existential-negative'}))['episode']
        return ok(alice.post(ROOT + '/episodes/' + episode['id'] + '/assessments',
                            json=bounded(item, phase='immediate')))['attempt']

    first = open_attempt()
    for _ in range(2):
        assert ok(alice.post(ROOT + '/provider-analyses', json=body)) == prior
    receipts = [json.loads(row['payload']) for row in rows(app, 'contextual_eval_receipts')]
    expected = Counter({(first['id'], kind): 1 for kind in ('gloss', 'cue-highlight', 'explanation')})
    assert Counter((row['attemptId'], row['kind']) for row in receipts) == expected
    second = open_attempt()  # The first check remains open when the active set changes.
    for _ in range(2):
        assert ok(alice.post(ROOT + '/provider-analyses', json=body)) == prior
    expected.update({(second['id'], kind): 1 for kind in ('gloss', 'cue-highlight', 'explanation')})
    receipts = [json.loads(row['payload']) for row in rows(app, 'contextual_eval_receipts')]
    assert Counter((row['attemptId'], row['kind']) for row in receipts) == expected
    assert all(row['relatedSource'] and row['deliveryReference']['receiptId'] == prior['presentationId'] for row in receipts)
    answer = bounded(item, response=first['options'][0]['id'])
    submitted = ok(alice.post(ROOT + '/assessments/' + first['id'] + '/responses', json=answer))
    assert submitted['result']['assistance']['assistanceCondition'] == 'assisted'
    assert ok(alice.post(ROOT + '/provider-analyses', json=body)) == prior
    assert ok(alice.post(ROOT + '/assessments/' + first['id'] + '/responses', json=answer)) == submitted
    assert len(rows(app, 'contextual_eval_receipts')) == 6
    assert len(rows(app, 'lexa_context_presentations')) == 1 and len(runtime['calls']) == 1


def test_original_generate_retry_fingerprint_accepts_preexisting_command_without_optional_targets(env, tmp_path, monkeypatch):
    app, new, _ = env
    alice = new('provider_old_fingerprint')
    item = save(alice, [document(language='en', text=TEXT)])['state']['texts'][0]
    runtime = configure(monkeypatch, tmp_path, [item])
    original = queue_body(item, spans=[{'start': 8, 'end': 28}], task='question',
                          question='Synthetic old question.')
    queued = ok(alice.post('/api/lexa/jobs', json=original))['job']
    legacy = {**original, 'requestId': key()}
    # This fixture computes the prior Generate JSON directly, independent of
    # today's Pydantic models. Optional targetSpans/contextScope did not exist.
    serialized = json.dumps({'operation': 'generation', 'body': legacy},
                            ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    legacy_hash = hashlib.sha256(serialized.encode()).hexdigest()
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('INSERT INTO lexa_commands VALUES(?,?,?,?,?,?)',
                     (alice.headers['X-Nabu-Account'], '', legacy['requestId'], legacy_hash,
                      int(time.time() * 1000), json.dumps({'jobId': queued['id']})))
    assert ok(alice.post('/api/lexa/jobs', json=legacy))['job'] == queued
    explicit_none = deepcopy(legacy)
    explicit_none['items'][0]['targetSpans'] = None
    assert ok(alice.post('/api/lexa/jobs', json=explicit_none))['job'] == queued
    modified = deepcopy(legacy)
    modified['items'][0]['end'] = 25
    assert alice.post('/api/lexa/jobs', json=modified).status_code == 409
    command = next(row for row in rows(app, 'lexa_commands') if row['request_id'] == legacy['requestId'])
    assert command['request_hash'] == legacy_hash and json.loads(command['result']) == {'jobId': queued['id']}
    assert len(rows(app, 'lexa_jobs')) == 1 and runtime['calls'] == [] and not runtime['ledger'].exists()
