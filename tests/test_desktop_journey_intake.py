"""Exact file intake and immutable declared context. No live provider/review claims."""
from copy import deepcopy
import json
import sqlite3

import pytest

from circuit_media import build_private_source
from lexa_contracts import (ContractError, language_registry, parse_text_import,
                            utf16_length, utf16_slice, validate_source_import, validate_state)
from test_lexa_contracts import SAMPLES
from test_lexa_backend import document, save, key, ok
from test_social import env


@pytest.mark.parametrize("code", sorted(SAMPLES))
@pytest.mark.parametrize("kind", ["txt", "srt", "vtt"])
def test_every_registry_language_original_upload_and_exact_cue_map(code, kind):
    assert set(SAMPLES) == {row['code'] for row in language_registry()}
    payload = '  ' + SAMPLES[code] + ' 😀 e\u0301  '
    raw = '\ufeff' + payload + '\r\n' if kind == 'txt' else (
        ('\ufeffWEBVTT\r\n\r\n' if kind == 'vtt' else '\ufeff') +
        '1\r\n00:00:01.000 --> 00:00:02.500\r\n' + payload + '\r\n\r\n' +
        '2\r\n00:00:03.000 --> 00:00:04.000\r\n' + payload + '\r\n')
    result = parse_text_import(raw, 'private.' + kind)
    assert result['sourceImport']['rawText'] == raw
    assert validate_source_import(result['text'], result['sourceImport'], result['segments']) == result['sourceImport']
    for cue in result['sourceImport']['cues']:
        assert utf16_slice(raw, cue['sourceStart'], cue['sourceEnd']) == utf16_slice(result['text'], cue['start'], cue['end']) == payload
    if kind == 'txt':
        assert result['text'] == raw
    else:
        assert result['text'] == payload + '\n' + payload
        assert result['segments'][0]['startSeconds'] == 1
        assert result['segments'][0]['endSeconds'] == 2.5
    variety = 'Traditional script; learner declaration' if code == 'zh-CN' else 'Learner-described variety'
    doc = document(language=code, variety=variety, **result)
    state = {'v': 3, 'texts': [doc]}
    assert validate_state(state) == state


@pytest.mark.parametrize('raw,name', [
    ('WEBVTT\n00:00.000 --> 00:01.000\nFirst\n\n00:02.000 --> 00:03.000\nSecond', 'bad.vtt'),
    ('00:99:00,000 --> 01:40:00,000\nInvalid minutes', 'bad.srt'),
    ('00:00:60,000 --> 00:01:01,000\nInvalid seconds', 'bad.srt'),
    ('x' * 20001, 'large.txt'),
    ('WEBVTT ' + 'x' * 100000 + '\n\n00:00.000 --> 00:01.000\nWord', 'large.vtt'),
    ('valid words', 'unknown.json'),
    ('\ud800', 'invalid.txt'),
    ('\ufeff', 'empty-bom.txt'),
])
def test_invalid_intake_is_rejected_without_silent_truncation(raw, name):
    with pytest.raises(ContractError):
        parse_text_import(raw, name)


def test_bom_timing_without_id_and_long_retained_header_are_valid():
    assert parse_text_import('\ufeff00:00.000 --> 00:01.000\nOnly cue', 'one.srt')['text'] == 'Only cue'
    raw = '\ufeffWEBVTT ' + 'a' * 25000 + '\n\n00:00.000 --> 00:01.000\n😀 cue'
    parsed = parse_text_import(raw, 'long-header.vtt')
    value = {'v': 3, 'texts': [document(**parsed)]}
    assert validate_state(value) == value
    forged = deepcopy(parsed['sourceImport'])
    forged['cues'][0]['start'] = False
    with pytest.raises(ContractError):
        validate_source_import(parsed['text'], forged, parsed['segments'])


def test_edit_retains_original_but_cannot_inherit_subtitle_timings():
    parsed = parse_text_import('00:00.000 --> 00:01.000\nOld line', 'one.srt')
    changed = {**parsed['sourceImport'], 'textStatus': 'edited'}
    assert validate_source_import('New corrected line', changed, None) == changed
    with pytest.raises(ContractError):
        validate_source_import('New corrected line', changed, parsed['segments'])
    original = build_private_source(language='en', text=parsed['text'], title='One', start=0,
                                   end=utf16_length(parsed['text']), source_import=parsed['sourceImport'], segments=parsed['segments'])
    renamed = {**parsed['sourceImport'], 'fileName': 'renamed.srt'}
    other = build_private_source(language='en', text=parsed['text'], title='One', start=0,
                                end=utf16_length(parsed['text']), source_import=renamed, segments=parsed['segments'])
    assert original['contentId'] != other['contentId']


def test_explicit_timing_correction_preserves_original_and_exact_ranges(env):
    _, new, _ = env
    client = new('retiming_source')
    raw = '\ufeff1\r\n00:00:01,000 --> 00:00:02,000\r\nBonjour\r\nBonjour\r\n'
    parsed = parse_text_import(raw, 'original.srt')
    start = parsed['text'].rfind('Bonjour')
    original = ok(client.post('/api/circuit/intake', json={'requestId': key(), 'language': 'fr',
                  'title': 'Retiming fixture', **parsed, 'selectionStart': start, 'selectionEnd': start + 7}))['source']
    revised_segments = deepcopy(original['segments']);revised_segments[0].update(startSeconds=3, endSeconds=4)
    response = ok(client.post('/api/circuit/sources/revise', json={'requestId': key(),
                  'sourceRef': {k: original[k] for k in ('contentId', 'version', 'language')},
                  'text': original['text'], 'segments': revised_segments, 'reason': 'Corrected supplied timing'}))
    retimed = response['source']
    assert retimed['sourceImport']['rawText'] == raw
    assert retimed['sourceImport']['textStatus'] == 'original'
    assert retimed['sourceImport']['timingStatus'] == 'edited'
    assert retimed['segments'][0]['startSeconds'] == 3
    assert retimed['text'] == 'Bonjour\r\nBonjour'
    assert retimed['offset'] == start and retimed['endOffset'] == start + 7
    assert response['revision']['anchor']['status'] == 'mapped'
    assert validate_source_import(retimed['text'], retimed['sourceImport'], retimed['segments']) == retimed['sourceImport']
    forged = deepcopy(retimed['segments']);forged[0]['end'] -= 1
    with pytest.raises(ContractError):
        validate_source_import(retimed['text'], retimed['sourceImport'], forged)
    corrected = ok(client.post('/api/circuit/sources/revise', json={'requestId': key(),
                   'sourceRef': {k: retimed[k] for k in ('contentId', 'version', 'language')},
                   'text': retimed['text'] + ' corrected', 'segments': [], 'reason': 'Transcript corrected'}))['source']
    assert corrected['sourceImport']['rawText'] == raw
    assert corrected['sourceImport']['textStatus'] == 'edited'
    assert 'timingStatus' not in corrected['sourceImport']
    assert corrected['segments'] == []


def test_translation_provenance_wrapper_and_legacy_text_round_trip():
    wrapped = {'text': 'Generated explanation', '_nabu': {'jobId': 'job', 'reviewStatus': 'unreviewed', 'start': 0, 'end': 2}}
    value = {'v': 3, 'texts': [document(lt={'old': 'Legacy translation', 'new': wrapped}, tl={'de': {'new': wrapped}})]}
    assert validate_state(value) == value
    bad = deepcopy(value);bad['texts'][0]['lt']['new']['extra'] = 'unsupported'
    with pytest.raises(ContractError):
        validate_state(bad)


@pytest.mark.parametrize('media', [
    {'kind': 'video', 'url': 'javascript:alert(1)'},
    {'kind': 'audio', 'url': 'https://user:secret@example.invalid/file'},
    {'kind': 'audio', 'url': 'http://example.invalid/file'},
    {'kind': 'synthetic-ground-truth', 'url': 'https://example.invalid/file'},
])
def test_unsupported_media_declarations_are_rejected(media):
    with pytest.raises(ContractError):
        validate_state({'v': 3, 'texts': [document(media=media)]})


def test_all_registry_languages_persist_provenance_and_archive_corrections(env):
    app, new, _ = env
    client = new('intake_context')
    docs = []
    for code, sample in SAMPLES.items():
        parsed = parse_text_import('\ufeffWEBVTT\n\n00:00.000 --> 00:01.000\n  ' + sample + ' 😀  \n', code + '.vtt')
        docs.append(document(language=code, variety='Traditional script' if code == 'zh-CN' else 'Learner declaration', **parsed))
    first = save(client, docs)
    originals = first['state']['texts']
    assert all(doc['_nabu']['varietyStatus'] == 'learner-declared-unreviewed' for doc in originals)
    for doc in originals:
        assert doc['_nabu']['sourceRef']['language'] in SAMPLES
    with sqlite3.connect(app.state.db_path) as connection:
        stored = [json.loads(row[0]) for row in connection.execute('SELECT payload FROM circuit_inputs')]
        assert len(stored) == len(SAMPLES)
        for source in stored:
            original = next(doc for doc in originals if doc['_nabu']['sourceRef']['contentId'] == source['contentId'])
            assert source['sourceImport'] == original['sourceImport']
            assert source['segments'] == original['segments']
            assert source['variety'] == original['variety']
    changed = deepcopy(originals)
    for doc in changed:
        doc['text'] += ' correction'
        doc['sourceImport']['textStatus'] = 'edited'
        doc.pop('segments')
    positions = {doc['id']: {'start': 2, 'end': 4} for doc in changed}
    second = save(client, changed, first['revision'], positions=positions)
    assert second['state']['positions'] == {}
    for before, after in zip(originals, second['state']['texts']):
        assert after['_nabu']['sourceRef'] != before['_nabu']['sourceRef']
        assert after['_nabu']['correction']['activePositionReset'] is True
        assert after['sourceImport']['rawText'] == before['sourceImport']['rawText']
        assert after['variety'] == before['variety']
    with sqlite3.connect(app.state.db_path) as connection:
        assert connection.execute('SELECT COUNT(*) FROM circuit_inputs').fetchone()[0] == 2 * len(SAMPLES)
        assert connection.execute('SELECT COUNT(*) FROM research_observations').fetchone()[0] == 0
