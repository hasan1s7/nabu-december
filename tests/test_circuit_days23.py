"""Actual authenticated API/SQLite checks of media, capability and revision contracts."""
import copy
import json
import sqlite3
import uuid

import pytest

from test_social import env
from test_circuit_backend import successful, catalogue, scene, intake, set_preferences
from test_circuit_frontend_api import start, action, event_rows
from test_circuit_day_one import goal_body, workspace


@pytest.fixture(autouse=True)
def immutable_release(monkeypatch):
    import circuit_backend
    monkeypatch.setattr(circuit_backend, 'implementation_hash', lambda: 'days23-test-release')


def reference(source):
    return {k: source[k] for k in ('contentId', 'version', 'language')}


def capabilities(source):
    playback = next(t['playback'] for t in source['reviewedTasks'] if t.get('playback'))
    return {'schemaVersion': 1, 'renderers': ['text', 'speech-synthesis'],
            'responseModes': ['choice', 'text'],
            'playableAssets': [{k: playback[k] for k in ('id', 'version', 'kind')}]}


def snapshot_request(source, **context):
    return {'contentId': source['contentId'], 'language': source['language'],
            'sessionId': str(uuid.uuid4()), 'context': {'requested': True, 'goalMode': 'practice', **context}}


def analysis(client, source):
    return successful(client.post('/api/circuit/sources/analysis', json=snapshot_request(source)))


def test_default_client_cannot_select_or_start_unplayable_audio_and_start_rechecks(env):
    _, new, _ = env
    owner = new('days23_audio'); source = scene(owner, 'fr')
    snap = successful(owner.post('/api/circuit/snapshot', json=snapshot_request(source)))
    listening = next(c for c in snap['candidates'] if c.get('direction') == 'listening')
    assert listening['eligible'] is False
    assert 'client-playback-unavailable' in listening['reasons']
    assert start(owner, source, taskRef=listening['taskRef']).status_code == 422
    caps = capabilities(source)
    snap = successful(owner.post('/api/circuit/snapshot', json=snapshot_request(source, clientCapabilities=caps)))
    assert next(c for c in snap['candidates'] if c['id'] == listening['id'])['eligible']
    # Removing capability between recommendation and start fails closed.
    assert start(owner, source, taskRef=listening['taskRef']).status_code == 422
    wrong = copy.deepcopy(caps); wrong['playableAssets'][0]['version'] += 1
    assert start(owner, source, taskRef=listening['taskRef'], context={'clientCapabilities': wrong}).status_code == 422


def test_playback_requires_actual_asset_start_and_completion_not_a_boolean_ack(env):
    _, new, _ = env
    owner = new('days23_playback'); source = scene(owner, 'fr')
    task = next(t for t in source['reviewedTasks'] if t.get('playback'))
    started = successful(start(owner, source, taskRef=task['taskRef'], context={'clientCapabilities': capabilities(source)}))
    item, descriptor = started['attempt'], started['attempt']['task']['playback']
    command = {'mediaRef': {k: descriptor[k] for k in ('id', 'version')}, 'kind': descriptor['kind'], 'positionMs': 1500}
    assert action(owner, item, 'playback').status_code == 422
    assert action(owner, item, 'playback', **command, event='completed').status_code == 422
    assert action(owner, item, 'answer', response={'choice': 1}).status_code == 422
    wrong = copy.deepcopy(command); wrong['mediaRef']['id'] = 'unrelated-recording'
    assert action(owner, item, 'playback', **wrong, event='started').status_code == 422
    item = successful(action(owner, item, 'playback', **{**command, 'positionMs': 0}, event='started'))['attempt']
    assert item['playbackRecorded'] is False
    item = successful(action(owner, item, 'playback', **command, event='completed'))['attempt']
    assert item['playbackRecorded'] is True
    assert item['playbackEvents'][-1]['attentionClaim'] is None
    response = successful(action(owner, item, 'answer', response={'choice': 1}))
    assert response['result']['scoring']['outcome'] == 'correct'
    assert response['result']['learningClaim'] is None
    replay = successful(owner.post('/api/circuit/decisions/' + started['decision']['id'] + '/replay', json={}))
    assert replay['matched'] is True


def test_audio_repair_opens_the_failed_tasks_real_extra_transcript_without_requiring_audio_playback(env):
    _, new, _ = env
    owner = new('days23_audio_repair'); source = scene(owner, 'fr')
    task = next(t for t in source['reviewedTasks'] if t.get('playback'))
    item = successful(start(owner, source, taskRef=task['taskRef'], context={'clientCapabilities': capabilities(source)}))['attempt']
    descriptor = item['task']['playback']
    command = {'mediaRef': {k: descriptor[k] for k in ('id', 'version')}, 'kind': descriptor['kind']}
    item = successful(action(owner, item, 'playback', **command, event='started', positionMs=0))['attempt']
    item = successful(action(owner, item, 'playback', **command, event='completed', positionMs=1500))['attempt']
    answered = successful(action(owner, item, 'answer', response={'choice': 0}))
    assert answered['result']['independent'] is True
    set_preferences(owner, directions=['listening'])
    snap = successful(owner.post('/api/circuit/snapshot', json=snapshot_request(source)))
    selected = snap['selected']
    assert selected['action'] == 'explain'
    assert selected['delivery']['taskRef'] == task['taskRef']
    assert selected['assistancePlan']['supportId'] == 'transcript'
    # Reading an explanation does not require claiming that audio was played.
    readonly = successful(start(owner, source, taskRef=selected['delivery']['taskRef'], readOnly=True))['attempt']
    opened = successful(action(owner, readonly, 'support', supportId=selected['assistancePlan']['supportId']))
    assert opened['support']['text'] == descriptor['text']
    assert opened['support']['role'] == 'extra'
    assert opened['attempt']['playbackRecorded'] is False
    assert action(owner, opened['attempt'], 'answer', response={'choice': 1}).status_code == 422


def test_media_analysis_and_bridge_work_for_the_whole_registry_without_creating_knowledge(env):
    _, new, _ = env
    owner = new('days23_registry')
    languages = catalogue(owner)['languages']
    for language in languages:
        original = scene(owner, language['code'])
        text = original['text'] + '\n' + original['text']
        source = intake(owner, language=language['code'], text=text, selectionStart=0,
                        selectionEnd=len(original['text'].encode('utf-16-le')) // 2)['source']
        result = analysis(owner, source)
        assert result['analysis']['counts']['segments'] >= 2
        assert result['analysis']['learningEvidenceCreated'] is False
        assert result['analysis']['sourceRef'] == reference(source)
        chosen = result['preparation']['bridges'][0]
        request = {'requestId': str(uuid.uuid4()), 'sourceRef': reference(source), 'segmentId': chosen['segmentId']}
        bridge = successful(owner.post('/api/circuit/sources/bridge', json=request))
        assert bridge['source']['language'] == language['code']
        assert bridge['source']['text'] == chosen['text']
        assert bridge['source']['bridge']['destinationRef'] == reference(source)
        assert bridge['snapshot']['card']['source']['bridge'] == bridge['bridge']
        assert bridge['snapshot']['card']['practice']['available'] is False
        assert successful(owner.post('/api/circuit/sources/bridge', json=request)) == bridge
    assert event_rows(owner) == []


def test_repeated_playback_is_assistance_and_never_a_second_independent_response(env):
    _, new, _ = env
    owner = new('days23_replay'); source = scene(owner, 'fr')
    task = next(t for t in source['reviewedTasks'] if t.get('playback'))
    item = successful(start(owner, source, taskRef=task['taskRef'], context={'clientCapabilities': capabilities(source)}))['attempt']
    descriptor = item['task']['playback']
    command = {'mediaRef': {k: descriptor[k] for k in ('id', 'version')}, 'kind': descriptor['kind']}
    for _ in range(2):
        item = successful(action(owner, item, 'playback', **command, event='started', positionMs=0))['attempt']
        item = successful(action(owner, item, 'playback', **command, event='completed', positionMs=1500))['attempt']
    response = successful(action(owner, item, 'answer', response={'choice': 1}))
    assert response['result']['scoring']['outcome'] == 'correct'
    assert response['result']['independent'] is False
    assert 'replay' in response['result']['assistance']['extra']
    assert len([e for e in event_rows(owner) if e.get('cycle', {}).get('observation') == 'response']) == 1


def test_source_correction_preserves_old_saved_evidence_and_rejects_concurrent_replacement(env):
    app, new, _ = env
    owner, other = new('days23_revision'), new('days23_other')
    source = intake(owner, language='es', text='Uno dos.\nUno tres.', selectionStart=4, selectionEnd=7)['source']
    successful(owner.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': source['contentId'], 'mode': 'practice'}))
    before = event_rows(owner)
    request = {'requestId': str(uuid.uuid4()), 'sourceRef': reference(source), 'text': 'Nuevo: Uno dos.\nUno tres.', 'reason': 'Corrected transcription'}
    assert other.post('/api/circuit/sources/revise', json=request).status_code == 404
    result = successful(owner.post('/api/circuit/sources/revise', json=request))
    assert result['contentId'] != source['contentId']
    assert result['source']['selectedText'] == 'dos'
    assert result['revision']['anchor']['selectionStart'] == 11
    assert result['source']['revisionOf'] == reference(source)
    assert result['source']['revisionNumber'] == 2
    assert successful(owner.post('/api/circuit/sources/revise', json=request)) == result
    assert owner.post('/api/circuit/sources/revise', json={**request, 'requestId': str(uuid.uuid4())}).status_code == 409
    assert event_rows(owner) == before
    old_analysis = analysis(owner, source)
    assert old_analysis['analysis']['sourceHash'] != analysis(owner, result['source'])['analysis']['sourceHash']
    assert old_analysis['revisionState']['successorRef']['contentId'] == result['contentId']
    assert old_analysis['revisionState']['isCurrent'] is False
    with sqlite3.connect(app.state.db_path) as conn:
        stored = json.loads(conn.execute('SELECT payload FROM circuit_inputs WHERE content_id=?', (source['contentId'],)).fetchone()[0])
    assert stored == source


def test_ambiguous_correction_keeps_original_anchor_and_requires_deliberate_new_selection(env):
    _, new, _ = env
    owner = new('days23_ambiguous')
    source = intake(owner, language='es', text='uno dos', selectionStart=4, selectionEnd=7)['source']
    request = {'requestId': str(uuid.uuid4()), 'sourceRef': reference(source), 'text': 'dos y dos', 'reason': 'Two possible occurrences'}
    revised = successful(owner.post('/api/circuit/sources/revise', json=request))
    assert revised['revision']['anchor']['status'] == 'needs-review'
    assert revised['source']['selectedText'] is None
    assert revised['source']['offset'] is None
    assert owner.post('/api/circuit/keep', json={'requestId': str(uuid.uuid4()), 'contentId': revised['contentId']}).status_code == 422
    assert analysis(owner, source)['sourceRef'] == reference(source)


def test_media_and_timing_are_explicit_validated_metadata_not_playback_or_learning(env):
    _, new, _ = env
    owner = new('days23_media')
    body = {'requestId': str(uuid.uuid4()), 'language': 'ar', 'text': 'مرحبا\nيا عالم', 'variety': 'learner-declared Lebanese',
            'media': {'kind': 'audio', 'url': 'https://example.org/recording.ogg', 'mimeType': 'audio/ogg'},
            'segments': [{'id': 'line-1', 'start': 0, 'end': 5, 'startSeconds': 1.5, 'endSeconds': 3.0, 'timingStatus': 'provided'},
                         {'id': 'line-2', 'start': 6, 'end': 13, 'startSeconds': 3.0, 'endSeconds': 5.0, 'timingStatus': 'estimated'}]}
    source = successful(owner.post('/api/circuit/intake', json=body))['source']
    assert source['media']['availability'] == 'client-must-load'
    assert source['media']['durationSeconds'] is None
    result = analysis(owner, source)
    assert result['analysis']['segments'][1]['timingStatus'] == 'estimated'
    assert event_rows(owner) == []
    for url in ('http://example.org/audio.mp3', 'javascript:alert(1)', 'https://user:secret@example.org/audio'):
        altered = {**body, 'requestId': str(uuid.uuid4()), 'media': {'kind': 'audio', 'url': url}}
        assert owner.post('/api/circuit/intake', json=altered).status_code == 422
    altered = copy.deepcopy(body); altered['requestId'] = str(uuid.uuid4()); altered['segments'][1]['start'] = 4
    assert owner.post('/api/circuit/intake', json=altered).status_code == 422


def test_deadline_and_multimodality_remain_explicit_stable_and_reversible(env):
    _, new, _ = env
    owner = new('days23_deadline')
    body = goal_body()
    body['goal'].update(deadlineAt=1800000000000, deadlineTimeZone='America/New_York', modalities=['reading', 'listening', 'speaking'])
    first = successful(owner.post('/api/circuit/goal', json=body))
    current = workspace(owner)['goal']
    assert current['deadlineAt'] == 1800000000000
    assert current['timeHorizon'] == 'In two days'
    assert current['modalities'] == ['reading', 'listening', 'speaking']
    for value in ('Not/A_Timezone', ''):
        changed = copy.deepcopy(body); changed['requestId'] = str(uuid.uuid4()); changed['expectedIntentRef'] = current['intentRef']; changed['goal']['deadlineTimeZone'] = value
        assert owner.post('/api/circuit/goal', json=changed).status_code == 422
    legacy = copy.deepcopy(body); legacy['requestId'] = str(uuid.uuid4()); legacy['expectedIntentRef'] = current['intentRef']
    legacy['goal'].pop('deadlineAt'); legacy['goal'].pop('deadlineTimeZone')
    preserved = successful(owner.post('/api/circuit/goal', json=legacy))
    assert preserved['goal']['deadlineAt'] == current['deadlineAt'], 'Older forms cannot silently clear a deadline they do not show.'
    current = preserved['goal']
    changed = copy.deepcopy(body); changed['requestId'] = str(uuid.uuid4()); changed['expectedIntentRef'] = current['intentRef']; changed['goal']['deadlineAt'] = None; changed['goal']['deadlineTimeZone'] = None
    second = successful(owner.post('/api/circuit/goal', json=changed))
    assert second['goal']['deadlineAt'] is None
    assert second['intent']['id'] == first['intent']['id']
    assert event_rows(owner) == []


def test_source_exposure_is_private_replayable_assistance_and_deletable_without_success_claim(env):
    app, new, _ = env
    owner, other = new('days23_exposure'), new('days23_exposure_other')
    source = scene(owner, 'fr')
    item = successful(start(owner, source))['attempt']
    body = {'requestId': str(uuid.uuid4()), 'sourceRef': reference(source), 'kind': 'lookup-opened'}
    exposure = successful(owner.post('/api/circuit/sources/exposure', json=body))
    assert exposure['learningEvidenceCreated'] is False and exposure['knowledgeClaim'] is None
    assert successful(owner.post('/api/circuit/sources/exposure', json=body)) == exposure
    assert successful(other.get('/api/circuit/export'))['exposures'] == []
    answered = successful(action(owner, item, 'answer', response={'choice': 2}))
    assert answered['result']['independent'] is False
    assert 'earlier-answer' in answered['result']['assistance']['extra']
    assert answered['snapshot']['sourceExposureSummary']['count'] == 1
    prepared = successful(owner.post('/api/circuit/prepare', json={**snapshot_request(source), 'requestId': str(uuid.uuid4())}))
    decision = prepared['decision']
    assert decision['exposureManifest'][0]['exposureId'] == exposure['exposureId']
    assert successful(owner.post('/api/circuit/decisions/' + decision['id'] + '/replay', json={}))['matched']
    with sqlite3.connect(app.state.db_path) as conn:
        conn.execute('DELETE FROM circuit_exposures WHERE id=?', (exposure['exposureId'],)); conn.commit()
    assert owner.post('/api/circuit/decisions/' + decision['id'] + '/replay', json={}).status_code == 410
    body['requestId'] = str(uuid.uuid4())
    successful(owner.post('/api/circuit/sources/exposure', json=body))
    successful(owner.request('DELETE', '/api/circuit/history', json={'confirm': 'delete-circuit-history'}))
    assert successful(owner.get('/api/circuit/export'))['exposures'] == []
    assert event_rows(owner), 'Deleting Circuit history preserves original learning observations in their existing store.'


def test_bridge_media_exposure_preserves_destination_and_requires_exact_asset(env):
    _, new, _ = env
    owner = new('days23_bridge_exposure')
    source = intake(owner, text='Uno.\nDos.', language='es', media={'kind': 'audio', 'url': 'https://example.org/original.ogg'})['source']
    suggested = analysis(owner, source)['preparation']['bridges'][0]
    return_position = {'selectionStart': 5, 'selectionEnd': 8, 'seconds': 42, 'scrollFraction': 0.75}
    bridge = successful(owner.post('/api/circuit/sources/bridge', json={'requestId': str(uuid.uuid4()), 'sourceRef': reference(source), 'segmentId': suggested['segmentId'], 'returnPosition': return_position}))['source']
    assert bridge['bridge']['position'] == return_position
    assert bridge['seconds'] is None, 'The destination return time is not the bridge segment’s playback start.'
    request = {'requestId': str(uuid.uuid4()), 'sourceRef': reference(bridge), 'kind': 'playback-started',
               'mediaRef': {k: bridge['media'][k] for k in ('id', 'version')}, 'positionSeconds': 0.0}
    wrong = copy.deepcopy(request); wrong['mediaRef']['version'] = 9
    assert owner.post('/api/circuit/sources/exposure', json=wrong).status_code == 422
    exposure = successful(owner.post('/api/circuit/sources/exposure', json=request))
    snapshot = successful(owner.post('/api/circuit/snapshot', json=snapshot_request(source)))
    assert snapshot['sourceExposureSummary']['eventIds'] == [exposure['exposureId']]
    assert snapshot['evidenceSummary']['responses'] == 0
