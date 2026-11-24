"""Contextual December regression and evidence boundaries. No learner outcome claim."""
import sqlite3
import uuid
import pytest
from contextual_grammar import capability_matrix, project_occurrence, audio_alignment, _FIXTURES
from lexa_contracts import language_registry, utf16_length, ContractError
from test_lexa_backend import env, document, save, ok


def offset(raw, selected):
    at = raw.index(selected)
    return utf16_length(raw[:at]), utf16_length(raw[:at + len(selected)])


def test_registry_has_real_curated_occurrences_and_honest_capabilities():
    registered = {row['code'] for row in language_registry()}
    assert {e['language'] for e in _FIXTURES['entries']} == registered
    assert set(capability_matrix()) == registered
    for language in registered:
        matrix = capability_matrix()[language]
        assert matrix['reading']['grammar'] == 'local-rules'
        assert matrix['listening']['grammar'] == 'conditional-transcript-rules'


@pytest.mark.parametrize('entry', _FIXTURES['entries'], ids=lambda e: e['id'])
def test_every_fixture_is_source_exact_and_unreviewed(entry):
    raw = entry['frame']
    start, end = offset(raw, entry['target'])
    view = project_occurrence({'text': raw, 'language': entry['language']}, start, end,
                              variant='gloss-highlight-rule', output_language='en')
    assert view['meaning'] == entry['meaning']
    assert view['status'] == 'curated-only'
    assert view['provenance']['reviewStatus'] == 'draft-unreviewed'
    assert view['learningEvidenceCreated'] is False
    assert view['masteryUpdated'] is False
    for cue in view['cues']:
        assert raw.encode('utf-16-le')[cue['start']*2:cue['end']*2].decode('utf-16-le') == cue['text']
        assert cue['force'] in ('requires', 'supports')
    assert project_occurrence({'text': raw, 'language': entry['language']}, start, end,
                              variant='gloss-only')['cues'] == []


def test_russian_occurrence_not_global_alias_and_agreement_not_passive():
    entries = [e for e in _FIXTURES['entries'] if e['language'] == 'ru']
    assert len(entries) >= 3
    analyses = []
    for entry in entries:
        start, end = offset(entry['frame'], entry['target'])
        analyses.append(project_occurrence({'text': entry['frame'], 'language': 'ru'}, start, end,
                                           variant='gloss-highlight-rule', output_language='en'))
    assert analyses[0]['candidates'][0]['id'] == 'ru-gen-sg'
    assert analyses[1]['candidates'][0]['id'] == 'ru-nom-pl'
    assert analyses[2]['candidates'][0]['id'] == 'ru-acc-pl'
    assert any(c['text'] == 'читает' for c in analyses[2]['cues'])
    assert not any(c['text'] == 'на' for c in analyses[1]['cues'])


def test_repeat_ambiguous_and_missing_context_abstains():
    raw = 'Книги лежат на столе. Нет книги.'
    for target in ('Книги', 'книги'):
        start, end = offset(raw, target)
        view = project_occurrence({'text': raw, 'language': 'ru'}, start, end)
        assert view['selection']['text'] == target
    assert project_occurrence({'text': 'Нет книги', 'language': 'ru'}, 4, 9)['status'] == 'supported-hypothesis'
    assert project_occurrence({'text': 'Здесь книги', 'language': 'ru'}, 6, 11)['status'] == 'fallback'
    sample = '😀 e\u0301 كتب'
    start, end = offset(sample, 'كتب')
    assert project_occurrence({'text': sample, 'language': 'ar'}, start, end)['selection']['start'] == start
    with pytest.raises(ContractError):
        project_occurrence({'text': sample, 'language': 'ar'}, 1, 3)


def test_audio_alignment_requires_original_provided_cue():
    doc = {'text': 'Book here', 'language': 'en', 'media': {'kind': 'audio', 'url': 'https://example.org/audio.ogg'}}
    assert audio_alignment(doc, 0, 4)['status'] == 'unavailable'
    doc['segments'] = [{'id': 'cue-1', 'start': 0, 'end': 9, 'startSeconds': 2.0,
                        'endSeconds': 4.0, 'timingStatus': 'estimated'}]
    assert audio_alignment(doc, 0, 4)['status'] == 'unavailable'
    doc['segments'][0]['timingStatus'] = 'provided'
    result = audio_alignment(doc, 0, 4)
    assert result['status'] == 'provided-cue'
    assert result['alignmentVerified'] is False
    assert result['granularity'] == 'subtitle-cue'
    assert audio_alignment(doc, 0, 10)['status'] == 'unavailable'


def test_authenticated_revision_bound_route_and_no_learning_ledger(env):
    app, new, _ = env
    alice, bob = new('ctx_alice'), new('ctx_bob')
    raw = 'Нет книги.'
    item = save(alice, [document(language='ru', text=raw)])['state']['texts'][0]
    meta = item['_nabu']
    start, end = offset(raw, 'книги')
    url = '/api/lexa/documents/' + meta['documentId'] + '/contextual-grammar'
    params = {'start': start, 'end': end, 'revision': meta['revision'], 'sourceHash': meta['sourceHash'],
              'variant': 'gloss-highlight-rule', 'outputLanguage': 'en'}
    view = ok(alice.get(url, params=params))
    assert view['meaning'] == 'no book / there is no book'
    assert view['binding']['sourceHash'] == meta['sourceHash']
    assert bob.get(url, params=params).status_code == 404
    assert alice.get(url, params={**params, 'revision': meta['revision']+1}).status_code == 409
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 0


def test_interactions_are_idempotent_and_unaided_rejects_assistance(env):
    app, new, _ = env
    alice = new('ctx_event')
    item = save(alice, [document(language='ru', text='Нет книги.')])['state']['texts'][0]
    meta = item['_nabu']
    presentation = ok(alice.post('/api/lexa/contextual-grammar/analyses', json={
        'requestId': str(uuid.uuid4()), 'documentId': meta['documentId'],
        'expectedRevision': meta['revision'], 'sourceHash': meta['sourceHash'],
        'sourceRef': meta['sourceRef'], 'spans': [{'start': 4, 'end': 9}],
        'outputLanguage': 'en', 'modality': 'reading', 'variant': 'gloss-highlight'}))
    body = {'requestId': str(uuid.uuid4()), 'documentId': meta['documentId'],
            'expectedRevision': meta['revision'], 'sourceHash': meta['sourceHash'],
            'start': 4, 'end': 9, 'kind': 'cue-highlight', 'modality': 'reading',
            'variant': 'gloss-highlight', 'assistanceUsed': True,
            'presentationId': presentation['presentationId']}
    url = '/api/lexa/contextual-grammar/events'
    assert ok(alice.post(url, json=body))['masteryUpdated'] is False
    assert ok(alice.post(url, json=body))['learningEvidenceCreated'] is False
    assert alice.post(url, json={**body, 'kind': 'gloss'}).status_code == 409
    assisted = {**body, 'requestId': str(uuid.uuid4()), 'kind': 'unaided-response',
                'isFreshItem': True, 'itemId': 'fresh-1', 'responseCorrect': True}
    assert alice.post(url, json=assisted).status_code == 422
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM lexa_context_events').fetchone()[0] == 1
        assert conn.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 0
