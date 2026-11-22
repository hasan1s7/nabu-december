"""Requested-help language and source races against real SQLite/ASGI contracts.

Providers are injected deterministic fixtures; these are not live-model or
native-browser acceptance results.
"""
from copy import deepcopy
import json
import sqlite3

import pytest

from test_social import env
from test_lexa_backend import FixtureProvider, document, job, key, ok, save
from circuit_runtime import digest
from lexa_contracts import parse_text_import


def change_preferences(client, **changes):
    current = ok(client.get('/api/lexa/state'))
    state = deepcopy(current['state'])
    state.update(changes)
    return ok(client.post('/api/lexa/state', json={
        'requestId': key(), 'expectedRevision': current['revision'], 'state': state}))


def dispatch(client, pending):
    return client.post('/api/lexa/jobs/' + pending['id'] + '/run',
                       json={'requestId': key(), 'expectedRevision': pending['revision']})


class CallbackProvider(FixtureProvider):
    def __init__(self, callback):
        self.callback = callback
        self.calls = 0

    def generate(self, **kwargs):
        self.callback()
        return super().generate(**kwargs)


@pytest.mark.parametrize('when', ['queued', 'running'])
def test_interface_language_change_does_not_cancel_explicit_explanation_language(env, when):
    app, new, _ = env
    owner = new('help_interface_' + when)
    current = save(owner, [document()], explanationLanguage='en')
    provider = app.state.lexa_provider = CallbackProvider(
        lambda: change_preferences(owner, sys='de') if when == 'running' else None)
    pending = job(owner, current['state']['texts'][0], outputLanguage='en')
    if when == 'queued':
        change_preferences(owner, sys='de')
    result = ok(dispatch(owner, pending))['job']
    assert result['status'] == 'completed'
    assert result['outputLanguage'] == 'en'
    assert result['sourceRef']['language'] == 'fr'
    assert result['reviewStatus'] == 'unreviewed'
    assert provider.calls == 1
    final = ok(owner.get('/api/lexa/state'))['state']
    assert final['sys'] == 'de' and final['explanationLanguage'] == 'en'


@pytest.mark.parametrize('when', ['queued', 'running'])
def test_changed_explanation_language_never_applies_a_stale_request(env, when):
    app, new, _ = env
    owner = new('help_output_' + when)
    current = save(owner, [document()], explanationLanguage='en')
    provider = app.state.lexa_provider = CallbackProvider(
        lambda: change_preferences(owner, explanationLanguage='de') if when == 'running' else None)
    pending = job(owner, current['state']['texts'][0], outputLanguage='en')
    if when == 'queued':
        change_preferences(owner, explanationLanguage='de')
        response = dispatch(owner, pending)
        assert response.status_code == 409
        assert response.json()['detail']['code'] == 'preferences-changed'
        assert provider.calls == 0
    else:
        result = ok(dispatch(owner, pending))['job']
        assert result['status'] == 'cancelled' and result['result'] is None
        assert result['error']['code'] == 'preferences-changed'
        assert provider.calls == 1


def test_previously_queued_preference_hash_stays_reconcilable_without_redispatch(env):
    app, new, _ = env
    owner = new('journey_prior_queue')
    current = save(owner, [document()], explanationLanguage='en')
    provider = app.state.lexa_provider = FixtureProvider()
    pending = job(owner, current['state']['texts'][0])
    with sqlite3.connect(app.state.db_path) as conn:
        payload = json.loads(conn.execute('SELECT payload FROM lexa_jobs WHERE id=?', (pending['id'],)).fetchone()[0])
        payload.pop('preferencesVersion', None)
        payload['preferencesHash'] = digest({k: current['state'].get(k) for k in ('sys', 'engine', 'explanationLanguage')})
        conn.execute('UPDATE lexa_jobs SET payload=? WHERE id=?', (json.dumps(payload), pending['id']))
    command = {'requestId': key(), 'expectedRevision': pending['revision']}
    first = ok(owner.post('/api/lexa/jobs/' + pending['id'] + '/run', json=command))['job']
    repeated = ok(owner.post('/api/lexa/jobs/' + pending['id'] + '/run', json=command))['job']
    assert first['status'] == repeated['status'] == 'completed'
    assert first['resultHash'] == repeated['resultHash'] and provider.calls == 1


def test_correction_during_help_preserves_historical_result_and_manual_annotations(env):
    app, new, _ = env
    owner = new('help_source_correction')
    draft = document(notes={'Je': 'original note'}, status={'Je': 2})
    position = {'start': 0, 'end': 2, 'kind': 'term', 'anchorStart': 0, 'anchorEnd': 2}
    current = save(owner, [draft], explanationLanguage='en', positions={draft['id']: position})
    original = current['state']['texts'][0]
    def correct():
        latest = ok(owner.get('/api/lexa/state'))
        changed = deepcopy(latest['state'])
        changed['texts'][0]['text'] = 'Je lis autre chose.'
        ok(owner.post('/api/lexa/state', json={
            'requestId': key(), 'expectedRevision': latest['revision'], 'state': changed}))
    provider = app.state.lexa_provider = CallbackProvider(correct)
    pending = job(owner, original)
    result = ok(dispatch(owner, pending))['job']
    assert result['status'] == 'completed' and result['applicableToCurrentSource'] is False
    assert result['sourceRef'] == original['_nabu']['sourceRef']
    final_state = ok(owner.get('/api/lexa/state'))['state']
    final = final_state['texts'][0]
    assert final['text'] == 'Je lis autre chose.' and final['notes'] == {} and final['status'] == {}
    assert final['_nabu']['correction']['activePositionReset'] is True
    assert original['id'] not in final_state['positions']
    history = ok(owner.get('/api/lexa/documents/' + original['_nabu']['documentId'] + '/history'))
    assert 'original note' in json.dumps(history)
    assert any(json.loads(row['payload']).get('previousPosition') == position for row in history['history'])
    assert provider.calls == 1 and result['learningEvidenceCreated'] is False


def test_generated_translation_provenance_and_legacy_strings_round_trip(env):
    _, new, _ = env
    owner = new('help_translation_store')
    initial = save(owner, [document()])
    doc = deepcopy(initial['state']['texts'][0])
    doc['lt'] = {'legacy': 'Unverified imported translation', 'line:0:2:en': {
        'text': 'Unreviewed generated translation', '_nabu': {
            'jobId': key(), 'requestItemId': 'one', 'documentId': doc['_nabu']['documentId'],
            'sourceHash': doc['_nabu']['sourceHash'], 'sourceRef': doc['_nabu']['sourceRef'],
            'sourceRevision': doc['_nabu']['sourceRef']['version'],
            'start': 0, 'end': 2, 'outputLanguage': 'en', 'reviewStatus': 'unreviewed'}}}
    result = save(owner, [doc], initial['revision'])
    assert result['state']['texts'][0]['lt'] == doc['lt']
    assert result['learningEvidenceCreated'] is False


def test_subtitle_provenance_timing_and_media_create_immutable_help_source_versions(env):
    app, new, _ = env
    owner = new('help_subtitle_versions')
    first_import = parse_text_import('1\n00:00:01,000 --> 00:00:03,000\nJe comprends.\n', 'provided.srt')
    media = {'kind': 'video', 'url': 'https://example.invalid/provided.mp4', 'mimeType': 'video/mp4'}
    first = save(owner, [document(**first_import, media=media, variety='Learner description',
                                  notes={'Je': 'note bound to original timing'}, status={'Je': 2})])
    original = first['state']['texts'][0]
    assert original['_nabu']['varietyStatus'] == 'learner-declared-unreviewed'
    app.state.lexa_provider = FixtureProvider()
    pending = job(owner, original)
    with sqlite3.connect(app.state.db_path) as conn:
        source = json.loads(conn.execute('SELECT payload FROM circuit_inputs WHERE content_id=?',
                            (original['_nabu']['sourceRef']['contentId'],)).fetchone()[0])
    assert source['sourceImport'] == first_import['sourceImport']
    assert source['segments'] == first_import['segments']
    assert {k: source['media'][k] for k in media} == media
    changed = deepcopy(original)
    changed.update(parse_text_import('1\n00:00:02,000 --> 00:00:04,000\nJe comprends.\n', 'provided.srt'))
    second = save(owner, [changed], first['revision'])['state']['texts'][0]
    assert second['text'] == original['text'] and second['_nabu']['sourceHash'] == original['_nabu']['sourceHash']
    assert second['_nabu']['sourceRef'] != original['_nabu']['sourceRef']
    assert second['notes'] == {} and second['status'] == {}
    rejected = dispatch(owner, pending)
    assert rejected.status_code == 409 and rejected.json()['detail']['code'] == 'source-changed'
    history = ok(owner.get('/api/lexa/documents/' + original['_nabu']['documentId'] + '/history'))
    assert 'note bound to original timing' in json.dumps(history)
