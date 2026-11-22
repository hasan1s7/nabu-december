"""Actual account/SQLite/HTTP contracts; provider fixtures make no network calls."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import sqlite3
import uuid

import pytest
from fastapi.testclient import TestClient

from test_social import env, PASSWORD
from server import create_app
import lexa_backend
from lexa_provider import ProviderError
from lexa_contracts import language_registry, utf16_length
import lexa_contracts


def key():
    return str(uuid.uuid4())


def ok(response):
    assert response.status_code in (200, 201), response.text
    return response.json()


def document(**changes):
    value = {'id': key(), 'title': 'Synthetic source', 'language': 'French', 'lang': 'latin',
             'text': 'Je comprends.', 'sub': '', 'tags': [], 'audio': '', 'gloss': {},
             'status': {}, 'lines': {}, 'notes': {}, 'added': 1000, 'opened': 2000}
    value.update(changes)
    return value


def save(client, texts, revision=0, **settings):
    return ok(client.post('/api/lexa/state', json={'requestId': key(), 'expectedRevision': revision,
                 'state': {'v': 3, 'texts': texts, 'sys': 'en', **settings}}))


def job(client, doc, **changes):
    body = {'requestId': key(), 'documentId': doc['_nabu']['documentId'],
            'expectedRevision': doc['_nabu']['revision'], 'task': 'term-cards',
            'outputLanguage': 'en', 'items': [{'id': 'item-1', 'start': 0, 'end': 2}]}
    body.update(changes)
    return ok(client.post('/api/lexa/jobs', json=body))['job']


class FixtureProvider:
    """Only injected in-process by tests; there is no fake-provider HTTP mode."""
    calls = 0

    def provider_capabilities(self):
        return {'available': True, 'provider': 'deterministic-test-fixture',
                'configuredModel': 'fixture-v1', 'limits': {'timeoutSeconds': 1},
                'liveProviderVerified': False}

    def generate(self, **kwargs):
        self.calls += 1
        return {'items': [{'id': i['id'], 'card': {'v': 10, 'r': '', 'm': 'Fixture explanation',
                      'l': i['text'], 'pos': '', 'd': [], 'root': '', 'rm': '', 'f': '',
                      'c': '', 'n': '', 'h': '', 'p': []}} for i in kwargs['items']],
                'provenance': {'provider': 'deterministic-test-fixture', 'reviewStatus': 'unreviewed'},
                'context': {'selectionPreserved': True, 'truncated': False}}


def test_account_csrf_origin_and_private_state(env):
    _, new, anonymous = env
    assert anonymous.get('/api/lexa/state').status_code == 401
    a, b = new('lexa_a'), new('lexa_b')
    result = save(a, [document()])
    assert ok(b.get('/api/lexa/state'))['state']['texts'] == []
    identifier = result['state']['texts'][0]['_nabu']['documentId']
    assert b.get('/api/lexa/documents/' + identifier + '/history').status_code == 404
    account = a.headers.pop('X-Nabu-Account')
    assert a.get('/api/lexa/state').status_code == 409
    a.headers['X-Nabu-Account'] = account
    csrf = a.headers.pop('X-CSRF-Token')
    assert a.post('/api/lexa/state', json={}).status_code == 403
    a.headers['X-CSRF-Token'] = csrf
    assert a.post('/api/lexa/state', headers={'Origin': 'https://unrelated.invalid'}, json={}).status_code == 403


def test_raw_source_banks_and_manual_marks_round_trip_without_assessment(env):
    app, new, _ = env
    a = new('lexa_exact')
    raw = '  Je\r\ncomprends e\u0301 😀.  '
    doc = document(text=raw, gloss={'Je': {'v': 10, 'm': 'legacy'}},
                   status={'Je': 2}, gl={'de': {'orphan': {'m': 'retained'}}},
                   ll={'de': {'V|old': {'m': 'retained'}}}, tl={'de': {'old': 'retained'}},
                   qa={'S|old': [{'q': 'question', 'a': 'answer'}]}, unknownSafe={'retained': True})
    result = save(a, [doc])
    saved = result['state']['texts'][0]
    assert {k: v for k, v in saved.items() if k != '_nabu'} == doc
    assert saved['_nabu']['sourceHash'] == hashlib.sha256(raw.encode()).hexdigest()
    with sqlite3.connect(app.state.db_path) as c:
        original = json.loads(c.execute('SELECT payload FROM circuit_inputs').fetchone()[0])
        assert original['text'] == raw
        for table in ('research_observations', 'content_events'):
            assert c.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0] == 0


def test_retry_is_exact_and_changed_payload_conflicts(env):
    app, new, _ = env
    a = new('lexa_retry')
    body = {'requestId': key(), 'expectedRevision': 0, 'state': {'v': 3, 'texts': [document()]}}
    first = ok(a.post('/api/lexa/state', json=body))
    assert ok(a.post('/api/lexa/state', json=body)) == first
    changed = deepcopy(body)
    changed['state']['texts'][0]['title'] = 'Changed'
    assert a.post('/api/lexa/state', json=changed).status_code == 409
    with sqlite3.connect(app.state.db_path) as c:
        assert c.execute('SELECT COUNT(*) FROM lexa_documents').fetchone()[0] == 1
        assert c.execute('SELECT COUNT(*) FROM lexa_commands').fetchone()[0] == 1


@pytest.mark.parametrize('operation', ['state', 'import'])
def test_canonical_metadata_must_fit_snapshot_budget_without_partial_writes(env, monkeypatch, operation):
    app, new, _ = env
    a = new('lexa_canonical_' + operation)
    state = {'v': 3, 'sys': 'en', 'texts': [document()]}
    size = len(json.dumps(state, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode())
    # A small artificial bound makes the exact production boundary cheap to
    # reproduce: input fits; the server's mandatory source metadata does not.
    monkeypatch.setattr(lexa_contracts, 'MAX_STATE_BYTES', size + 50)
    lexa_contracts.validate_state(state)
    body = {'requestId': key(), 'expectedRevision': 0,
            **({'state': state} if operation == 'state' else {'snapshot': state, 'confirmImport': True})}
    response = a.post('/api/lexa/' + operation, json=body)
    assert response.status_code == 422
    assert response.json()['detail']['code'] == 'input-too-large'
    current = ok(a.get('/api/lexa/state'))
    assert current['revision'] == 0 and current['state']['texts'] == []
    with sqlite3.connect(app.state.db_path) as conn:
        for table in ('lexa_states', 'lexa_documents', 'lexa_document_history',
                      'lexa_commands', 'lexa_imports', 'circuit_inputs'):
            assert conn.execute('SELECT COUNT(*) FROM ' + table + ' WHERE owner_user_id=?',
                                (a.headers['X-Nabu-Account'],)).fetchone()[0] == 0


def test_conflicting_state_never_overwrites(env):
    _, new, _ = env
    a = new('lexa_conflict')
    first = save(a, [document()])
    second = save(a, first['state']['texts'], 1, view='scribe')
    response = a.post('/api/lexa/state', json={'requestId': key(), 'expectedRevision': 1, 'state': first['state']})
    assert response.status_code == 409
    assert ok(a.get('/api/lexa/state'))['state'] == second['state']


def test_source_correction_retains_old_history_and_resets_applicability(env):
    app, new, _ = env
    a = new('lexa_correction')
    first = save(a, [document(gloss={'Je': {'m': 'old'}}, status={'Je': 2}, notes={'Je': 'a note'}, gl={'de': {'Je': {'m': 'old bank'}}})])
    doc = deepcopy(first['state']['texts'][0])
    previous = doc['_nabu']['sourceRef']
    doc['text'] = 'Je ne comprends pas.'
    result = save(a, [doc], first['revision'])
    corrected = result['state']['texts'][0]
    assert corrected['_nabu']['documentId'] == doc['_nabu']['documentId']
    assert corrected['_nabu']['sourceRef'] != previous
    assert corrected['gloss'] == corrected['status'] == corrected['notes'] == corrected['gl'] == {}
    assert corrected['_nabu']['correction']['historicalDataPreserved'] is True
    history = ok(a.get('/api/lexa/documents/' + doc['_nabu']['documentId'] + '/history'))
    old = json.loads(history['history'][0]['payload'])
    assert old['document']['notes'] == {'Je': 'a note'}
    assert old['invalidatedIncomingSourceData']['gl'] == doc['gl']
    with sqlite3.connect(app.state.db_path) as c:
        sources = [json.loads(r[0]) for r in c.execute('SELECT payload FROM circuit_inputs')]
        assert len(sources) == 2
        assert next(s for s in sources if s.get('revisionOf'))['revisionOf'] == previous


def test_source_language_change_does_not_transfer_manual_marks(env):
    _, new, _ = env
    a = new('lexa_language')
    first = save(a, [document(status={'Je': 2})])
    doc = deepcopy(first['state']['texts'][0]); doc['language'] = 'German'
    second = save(a, [doc], 1)['state']['texts'][0]
    assert second['status'] == {}
    assert second['_nabu']['sourceRef']['language'] == 'de'


def test_declared_variety_and_source_link_bind_identity_and_generation(env):
    app, new, _ = env
    a = new('lexa_variety')
    provider = FixtureProvider()
    calls = []
    original = provider.generate
    provider.generate = lambda **args: (calls.append(args), original(**args))[1]
    app.state.lexa_provider = provider
    first = save(a, [document(variety='Learner-declared regional variety',
                             audio='https://example.org/permitted-original', status={'Je': 2})])
    doc = first['state']['texts'][0]
    before = deepcopy(doc['_nabu']['sourceRef'])
    pending = job(a, doc)
    done = ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run',
                    json={'requestId': key(), 'expectedRevision': pending['revision']}))['job']
    assert done['status'] == 'completed'
    assert calls[0]['source_variety'] == doc['variety']
    doc['variety'] = 'A different learner-declared variety'
    corrected = save(a, [doc], first['revision'])['state']['texts'][0]
    assert corrected['_nabu']['sourceRef'] != before
    assert corrected['status'] == {}
    assert ok(a.get('/api/lexa/jobs/' + pending['id']))['job']['applicableToCurrentSource'] is False
    with sqlite3.connect(app.state.db_path) as conn:
        sources = [json.loads(row[0]) for row in conn.execute('SELECT payload FROM circuit_inputs')]
    assert len(sources) == 2
    assert all(s['sourceUrl'] == doc['audio'] and 'media' not in s for s in sources)
    assert {s['variety'] for s in sources} == {'Learner-declared regional variety', doc['variety']}


def test_unknown_variety_and_unsafe_legacy_link_are_preserved_without_authority(env):
    app, new, _ = env
    a = new('lexa_context_unknown')
    legacy = document(variety={'unknownLegacyShape': True}, audio='javascript:alert(1)')
    result = save(a, [legacy, document(audio='https://name:secret@example.org/source')])
    first, second = result['state']['texts']
    assert first['variety'] == legacy['variety'] and first['audio'] == legacy['audio']
    assert first['_nabu']['sourceRef'] is None
    with sqlite3.connect(app.state.db_path) as conn:
        saved = json.loads(conn.execute('SELECT payload FROM circuit_inputs').fetchone()[0])
    assert saved['sourceUrl'] is None and 'media' not in saved
    assert second['audio'] == 'https://name:secret@example.org/source'


def test_unknown_and_blank_sources_remain_recoverable(env):
    _, new, _ = env
    a = new('lexa_unknown')
    result = save(a, [document(language='Other', text='unidentified script'), document(text='')])
    assert len(result['state']['texts']) == 2
    assert all(d['_nabu']['sourceRef'] is None for d in result['state']['texts'])


def test_removed_text_cannot_be_resurrected_by_old_snapshot(env):
    _, new, _ = env
    a = new('lexa_remove')
    first = save(a, [document()])
    save(a, [], 1)
    response = a.post('/api/lexa/state', json={'requestId': key(), 'expectedRevision': 2, 'state': first['state']})
    assert response.status_code == 409
    assert ok(a.get('/api/lexa/state'))['state']['texts'] == []


def test_duplicate_legacy_ids_import_once_with_archive(env):
    app, new, _ = env
    a = new('lexa_migration')
    legacy = {'v': 3, 'texts': [document(id='duplicate', text='un'), document(id='duplicate', text='deux')], 'sys': 'de'}
    preview = ok(a.post('/api/lexa/import/preview', json={'snapshot': legacy}))
    request = {'requestId': key(), 'expectedRevision': 0, 'snapshot': legacy, 'confirmImport': True}
    first = ok(a.post('/api/lexa/import', json=request))
    assert len({d['id'] for d in first['state']['texts']}) == 2
    assert first['importReceipt']['digest'] == preview['digest']
    assert ok(a.post('/api/lexa/import', json=request)) == first
    second = ok(a.post('/api/lexa/import', json={**request, 'requestId': key(), 'expectedRevision': 1}))
    assert second['alreadyImported'] is True
    with sqlite3.connect(app.state.db_path) as c:
        archive = json.loads(c.execute('SELECT payload FROM lexa_imports').fetchone()[0])
        assert archive['snapshot'] == legacy
        assert c.execute('SELECT COUNT(*) FROM lexa_documents').fetchone()[0] == 2


def test_malformed_import_leaves_state_unchanged(env):
    _, new, _ = env
    a = new('lexa_bad_import')
    for snapshot in ({'v': 99, 'texts': []}, {'v': 3, 'texts': [document(status={'word': True})]},
                     {'v': 3, 'texts': [], '__proto__': {'polluted': True}}):
        assert a.post('/api/lexa/import', json={'requestId': key(), 'expectedRevision': 0,
                      'snapshot': snapshot, 'confirmImport': True}).status_code == 422
    assert ok(a.get('/api/lexa/state'))['revision'] == 0


def test_reading_succeeds_without_provider_and_generation_is_truthful(env, monkeypatch):
    _, new, _ = env
    monkeypatch.setenv('NABU_LEXA_PROVIDER', 'disabled')
    a = new('lexa_no_provider')
    result = save(a, [document()])
    doc = result['state']['texts'][0]
    caps = ok(a.get('/api/lexa/capabilities'))
    assert caps['provider']['available'] is False
    assert caps['productMode'] is None
    response = a.post('/api/lexa/jobs', json={'requestId': key(), 'documentId': doc['_nabu']['documentId'],
          'expectedRevision': 1, 'task': 'term-cards', 'outputLanguage': 'en', 'items': [{'id': 'one', 'start': 0, 'end': 2}]})
    assert response.status_code == 503
    assert ok(a.get('/api/lexa/state'))['state']['texts'][0]['text'] == doc['text']


def test_generation_exact_retry_provenance_and_no_display_claim(env):
    app, new, _ = env
    provider = app.state.lexa_provider = FixtureProvider()
    a = new('lexa_generation')
    doc = save(a, [document()])['state']['texts'][0]
    pending = job(a, doc)
    assert provider.calls == 0
    body = {'requestId': key(), 'expectedRevision': pending['revision']}
    result = ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run', json=body))['job']
    assert result['status'] == 'completed'
    assert result['historicalResultVerified'] is True
    assert result['displayObserved'] is False
    assert result['reviewStatus'] == 'unreviewed'
    assert ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run', json=body))['job']['result'] == result['result']
    assert provider.calls == 1
    with sqlite3.connect(app.state.db_path) as c:
        assert c.execute('SELECT COUNT(*) FROM circuit_exposures').fetchone()[0] == 0
        assert c.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 0


def test_invalid_span_duplicate_id_and_stale_doc_rejected_before_provider(env):
    app, new, _ = env
    provider = app.state.lexa_provider = FixtureProvider()
    a = new('lexa_bad_selection')
    doc = save(a, [document(text='😀 Je')])['state']['texts'][0]
    base = {'requestId': key(), 'documentId': doc['_nabu']['documentId'], 'expectedRevision': 1,
            'task': 'term-cards', 'outputLanguage': 'en', 'items': [{'id': 'one', 'start': 0, 'end': 1}]}
    assert a.post('/api/lexa/jobs', json=base).status_code == 422
    assert a.post('/api/lexa/jobs', json={**base, 'items': [{'id': 'same', 'start': 0, 'end': 2}]*2}).status_code == 422
    assert a.post('/api/lexa/jobs', json={**base, 'expectedRevision': 2}).status_code == 409
    assert provider.calls == 0


def test_corrupt_stored_result_is_withheld(env):
    app, new, _ = env
    app.state.lexa_provider = FixtureProvider()
    a = new('lexa_integrity')
    doc = save(a, [document()])['state']['texts'][0]
    pending = job(a, doc)
    ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run', json={'requestId': key(), 'expectedRevision': 1}))
    with sqlite3.connect(app.state.db_path) as c:
        c.execute('UPDATE lexa_jobs SET result=? WHERE id=?', (json.dumps({'items': [{'id': 'tampered'}]}), pending['id']))
    result = ok(a.get('/api/lexa/jobs/' + pending['id']))['job']
    assert result['result'] is None
    assert result['historicalResultVerified'] is False
    assert result['applicableToCurrentSource'] is False


def test_uncertain_provider_is_not_redispatched(env):
    app, new, _ = env
    class Uncertain(FixtureProvider):
        def generate(self, **kwargs):
            self.calls += 1
            raise ProviderError('uncertain-completion', 'Response lost.', uncertain=True)
    provider = app.state.lexa_provider = Uncertain()
    a = new('lexa_uncertain')
    pending = job(a, save(a, [document()])['state']['texts'][0])
    body = {'requestId': key(), 'expectedRevision': 1}
    assert ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run', json=body))['job']['status'] == 'uncertain'
    assert ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run', json=body))['job']['status'] == 'uncertain'
    assert provider.calls == 1


def test_clear_content_preserves_accounting_and_tombstones(env):
    app, new, _ = env
    app.state.lexa_provider = FixtureProvider()
    a = new('lexa_clear')
    state = save(a, [document()])
    pending = job(a, state['state']['texts'][0])
    ok(a.post('/api/lexa/jobs/' + pending['id'] + '/run', json={'requestId': key(), 'expectedRevision': 1}))
    result = ok(a.request('DELETE', '/api/lexa/history', json={'requestId': key(), 'expectedRevision': 1, 'confirmation': 'DELETE_MY_LEXA_DATA'}))
    assert result['state']['texts'] == []
    with sqlite3.connect(app.state.db_path) as c:
        assert c.execute('SELECT COUNT(*) FROM lexa_jobs').fetchone()[0] == 0
        assert c.execute('SELECT SUM(reserved_units) FROM lexa_admission').fetchone()[0] > 0
        assert c.execute('SELECT COUNT(*) FROM circuit_inputs').fetchone()[0] == 1
    assert a.post('/api/lexa/state', json={'requestId': key(), 'expectedRevision': result['revision'], 'state': state['state']}).status_code == 409


def test_expired_queue_and_running_lease_recover_without_dispatch(env):
    app, new, _ = env
    provider = app.state.lexa_provider = FixtureProvider()
    a = new('lexa_lease')
    doc = save(a, [document()])['state']['texts'][0]
    for state, expected in [('queued', 'cancelled'), ('running', 'uncertain')]:
        pending = job(a, doc)
        with sqlite3.connect(app.state.db_path) as c:
            c.execute('UPDATE lexa_jobs SET status=? WHERE id=?', (state, pending['id']))
            c.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (pending['id'],))
        assert ok(a.get('/api/lexa/jobs/' + pending['id']))['job']['status'] == expected
    assert provider.calls == 0


def test_backup_restore_preserves_state_revokes_credentials_and_never_redispatches(env, tmp_path):
    from tools.backup_database import backup
    from backup_service import restore
    app, new, _ = env
    a = new('lexa_restore')
    saved = save(a, [document(status={'Je': 2})])
    snapshot, recovered = tmp_path/'lexa-backup.sqlite3', tmp_path/'lexa-restored.sqlite3'
    backup(app.state.db_path, snapshot)
    restore(snapshot, recovered)
    restored_app = create_app(recovered, 'http://testserver', invite='', translation_key='')
    with TestClient(restored_app, headers={'Origin': 'http://testserver'}) as c:
        c.cookies.update(a.cookies)
        c.headers['X-Nabu-Account'] = a.headers['X-Nabu-Account']
        assert c.get('/api/lexa/state').status_code == 401
        login = ok(c.post('/api/login', json={'handle': 'lexa_restore', 'password': PASSWORD}))
        c.headers['X-CSRF-Token'] = login['csrf']; c.headers['X-Nabu-Account'] = login['user']['id']
        assert ok(c.get('/api/lexa/state'))['state'] == saved['state']


def test_circuit_export_and_clear_include_lexa_without_resurrection(env):
    _, new, _ = env
    a = new('lexa_circuit_export')
    first = save(a, [document()])
    assert len(ok(a.get('/api/circuit/export'))['lexa']['documents']) == 1
    response = a.request('DELETE', '/api/circuit/history', json={'confirm': 'delete-circuit-history'})
    assert response.status_code == 200, response.text
    state = ok(a.get('/api/lexa/state'))
    assert state['state']['texts'] == [] and state['revision'] > first['revision']


def test_all_registry_languages_have_exact_sources(env):
    _, new, _ = env
    a = new('lexa_registry')
    texts = [document(language=entry['name'], text='A 😀 e\u0301\r\nب 漢字 가나다') for entry in language_registry()]
    saved = save(a, texts)
    assert {d['_nabu']['sourceRef']['language'] for d in saved['state']['texts']} == {r['code'] for r in language_registry()}
    assert all(d['text'] == texts[0]['text'] for d in saved['state']['texts'])
