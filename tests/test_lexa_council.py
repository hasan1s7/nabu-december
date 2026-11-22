"""Council regressions against the actual account and source contracts."""
import json
import sqlite3

import pytest

from lexa_provider import _build_context
from lexa_contracts import utf16_length
from test_lexa_backend import env, document, save, ok, key


@pytest.mark.parametrize('scope', ['selection', 'line', 'nearby', 'topic'])
def test_provider_window_keeps_late_occurrence_and_explicit_scope(scope):
    prefix = 'private earlier line\n' * 370 + '🌿\r\n'
    source = prefix + 'the bank opened\r\nprivate later line'
    i = source.index('bank')
    start = utf16_length(source[:i])
    boundaries = [0]
    for char in source:
        boundaries.append(boundaries[-1] + utf16_length(char))
    text, receipt = _build_context(source, [{'start': start, 'end': start+4}], boundaries, scope)
    assert start > 6000
    assert receipt['start'] <= start < receipt['end']
    assert receipt['requestedScope'] == scope
    assert receipt['includedUtf16'] <= 8000
    if scope in ('topic', 'selection'):
        assert text == 'bank'
    elif scope == 'line':
        assert text == 'the bank opened'
    assert (receipt['basis'] == 'general-discussion') == (scope == 'topic')


def test_keep_and_receipts_bind_the_second_occurrence_to_its_original_source(env):
    app, new, _ = env
    client = new('council_reader')
    raw = 'I waited on the river bank until the bank opened.'
    entry = save(client, [document(language='English',text=raw)])['state']['texts'][0]
    meta = entry['_nabu']
    ref = meta['sourceRef']
    first, last = raw.index('bank'), raw.rindex('bank')
    ids = []
    for offset, artifact in [(first,'shore'), (last,'finance')]:
        body = {'requestId':key(), 'documentId':meta['documentId'],'expectedRevision':meta['revision'],
                'kind':'support-viewed','start':offset,'end':offset+4,'view':'dictionary',
                'part':'key-card','artifactId':artifact,'sourceHash':meta['sourceHash'],
                'sourceContentId':ref['contentId'],'sourceVersion':ref['version']}
        reply = ok(client.post('/api/lexa/exposures',json=body))
        assert reply == ok(client.post('/api/lexa/exposures',json=body))
        assert reply['learningEvidenceCreated'] is False
        ids.append(reply['exposureId'])
    intake = {'requestId':key(),'language':'en','parentSourceRef':ref,'text':raw,'origin':'highlight',
              'selectionStart':last,'selectionEnd':last+4}
    result = ok(client.post('/api/circuit/intake',json=intake))
    assert result['source']['sourceAnchor'] == {'sourceRef':ref,'start':last,'end':last+4}
    ok(client.post('/api/circuit/keep',json={'requestId':key(),'mode':'reference','contentId':result['contentId']}))
    assert ids[1] in json.dumps(result['snapshot']) and ids[0] not in json.dumps(result['snapshot'])
    wrong = client.post('/api/circuit/intake',json={**intake,'requestId':key(),'text':raw+' changed'})
    assert wrong.status_code == 409
    with sqlite3.connect(app.state.db_path) as con:
        rows = con.execute('SELECT payload FROM circuit_exposures').fetchall()
        assert {json.loads(row[0])['artifactId'] for row in rows} == {'shore','finance'}
