"""Real HTTP authority and source offsets for the new visual projection."""
import sqlite3
import pytest
from test_lexa_backend import env, document, save, ok
from lexa_contracts import language_registry, utf16_length
from lexa_structure import EXAMPLE, project_structure


def query(client, item, **changes):
    meta = item['_nabu']
    args = {'start': 0, 'end': utf16_length(item['text']), 'revision': meta['revision'], 'sourceHash': meta['sourceHash'], **changes}
    return client.get('/api/lexa/documents/' + meta['documentId'] + '/structure', params=args)


def test_authored_diagram_keeps_ambiguity_root_pattern_and_exact_pieces(env):
    app, new, _ = env
    owner = new('morphology_owner')
    item = save(owner, [document(language='Arabic', text=EXAMPLE)])['state']['texts'][0]
    value = ok(query(owner, item))
    assert ''.join(u['text'] for u in value['units']) == EXAMPLE
    assert [u['text'] for u in value['units']] == ['ف', 'كلم', 'ت', 'لك', 'ياهم']
    assert value['rootAndPattern']['status'] == 'candidate'
    assert value['rootAndPattern']['spansOverlapStem']
    assert value['status'] == 'authored-hypothesis' and value['reviewStatus'] == 'unreviewed'
    assert value['learningEvidenceCreated'] is False and value['providerCalls'] == 0
    assert any(len(a['unitIds']) > 1 for a in value['alignment'])
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute('SELECT COUNT(*) FROM lexa_jobs').fetchone()[0] == 0


@pytest.mark.parametrize('language', [row['code'] for row in language_registry()])
def test_every_registry_language_has_exact_source_view_without_invented_segmentation(env, language):
    _, new, _ = env
    owner = new('structure_' + language.replace('-', '_'))
    raw = '😀 e\u0301\r\n原文 فكلمتلكياهم <b>exact</b>'
    item = save(owner, [document(language=language, text=raw, variety='learner supplied')])['state']['texts'][0]
    value = ok(query(owner, item, start=3))
    assert value['language'] == language
    assert value['selection']['text'] == raw.encode('utf-16-le')[6:].decode('utf-16-le')
    assert value['status'] == 'surface-only' and value['rootAndPattern'] is None
    assert value['variety'] == 'learner supplied'
    assert value['binding']['sourceHash'] == item['_nabu']['sourceHash']
    assert query(owner, item, start=1).status_code == 422


def test_projection_refuses_cross_account_stale_or_deleted_source(env):
    _, new, _ = env
    alice, bob = new('structure_alice'), new('structure_bob')
    item = save(alice, [document(language='Arabic', text=EXAMPLE)])['state']['texts'][0]
    assert query(bob, item).status_code == 404
    assert query(alice, item, revision=item['_nabu']['revision']+1).status_code == 409
    assert query(alice, item, sourceHash='0'*64).status_code == 409
    assert query(alice, item, end=20001).status_code == 422
    save(alice, [], revision=1)
    assert query(alice, item).status_code == 404
