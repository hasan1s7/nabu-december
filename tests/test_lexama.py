"""Engineering acceptance, not independent linguistic or learning validation."""
from copy import deepcopy
import json
from pathlib import Path
import sqlite3
import pytest
from test_lexa_backend import env, document, save, ok
from test_lexa_structure import query
from lexa_structure import project_structure
from lexama.lexicon import Lexicon, bundled
from lexama.evaluate import compare, summarize


def test_productive_arabic_is_connected_to_real_owner_bound_reader(env):
    app, new, anonymous = env
    alice, bob = new('lexama_alice'), new('lexama_bob')
    item = save(alice, [document(language='ar', text='فسيكتبونها')])['state']['texts'][0]
    value = ok(query(alice, item))
    assert value['lexama']['engine'] == 'lexama/0.3.0'
    assert [u['text'] for u in value['units']] == ['ف', 'س', 'ي', 'كتب', 'ون', 'ها']
    assert value['lexama']['senses'][0]['id'] == 'ar.write.1'
    assert value['lexama']['confidence'] is None
    assert value['learningEvidenceCreated'] is False
    assert query(bob, item, choice=0).status_code == 404
    assert query(anonymous, item).status_code == 401
    assert query(alice, item, revision=2).status_code == 409
    assert query(alice, item, choice=31).status_code == 422
    assert query(alice, item, profile='invented').status_code == 422
    with sqlite3.connect(app.state.db_path) as conn:
        for table in ('research_observations', 'content_events', 'lexa_jobs'):
            assert conn.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0] == 0


def test_ambiguity_choice_is_source_bound_and_preserves_raw_diacritics(env):
    _, new, _ = env
    client = new('lexama_ambiguity')
    text = '🌿 شرحت وبمدرستهم'
    start = len('🌿 شرحت '.encode('utf-16-le')) // 2
    item = save(client, [document(language='Arabic', text=text)])['state']['texts'][0]
    initial = ok(query(client, item, start=start))
    assert initial['lexama']['choice'] is None
    assert len(initial['lexama']['candidates']) == 2
    assert not initial['lexama']['senses']
    assert initial['lexama']['candidates'][0]['contextScore'] == 1
    teacher = ok(query(client, item, start=start, choice=0))
    school = ok(query(client, item, start=start, choice=1))
    assert teacher['lexama']['senses'][0]['id'] == 'ar.teacher.1'
    assert school['lexama']['senses'][0]['id'] == 'ar.school.1'
    assert teacher['artifactId'] != school['artifactId']
    assert ''.join(u['text'] for u in teacher['units']) == 'وبمدرستهم'
    altered = deepcopy(item)
    altered['text'] = 'فسيستخدمونها'
    save(client, [altered], revision=1)
    assert query(client, item, start=start, choice=0).status_code == 409


def test_context_is_recomputed_and_same_root_is_not_a_sense_match():
    def view(text):
        return project_structure({'text': text, 'language': 'ar'}, len(text)-3, len(text))['lexama']
    a, b = view('رفعت علم'), view('دراسة علم')
    assert a['candidates'][1]['contextScore'] == 1
    assert b['candidates'][0]['contextScore'] == 1
    assert a['choice'] is None and b['choice'] is None
    assert not bundled().lookup('كَتَبَ', 'noun', 'msa', '')
    assert not bundled().lookup('كَتَبَ', 'verb', 'levantine', '')


def test_unsupported_remains_exact_and_corpus_without_gloss_is_not_fabricated():
    missing = project_structure({'text': 'زظزظز', 'language': 'ar'}, 0, 5)
    assert missing['status'] == 'surface-only'
    assert missing['lexama']['choice'] is None
    assert missing['lexama']['candidates'] == []
    form = 'فسيستخدمونها'
    view = project_structure({'text': form, 'language': 'ar'}, 0, len(form))
    assert view['lexama']['senses'] == []
    assert view['meaning'] is None


def test_variety_profile_and_original_authored_example_are_preserved():
    word = 'فرسمتلكياهن'
    value = project_structure({'text': word, 'language': 'ar', 'variety': 'Lebanese'}, 0, len(word))
    assert value['lexama']['profile'] == 'levantine'
    assert value['lexama']['choice'] is None
    original = 'فكلمتلكياهم'
    value = project_structure({'text': original, 'language': 'ar'}, 0, len(original))
    assert value['status'] == 'authored-hypothesis'


def test_root_highlights_use_original_utf16_with_repeated_radicals():
    text = '🌿 فاستسلمتُ'
    view = project_structure({'text': text, 'language': 'ar'}, 3, len(text.encode('utf-16-le'))//2, choice=0)
    spans = view['rootAndPattern']['radicalSpans']
    assert [s['letter'] for s in spans] == ['س', 'ل', 'م']
    assert spans[0]['start'] == 7  # second س, after ف + ا + س + ت
    raw = text.encode('utf-16-le')
    assert all(raw[s['start']*2:s['end']*2].decode('utf-16-le') == s['text'] for s in spans)


@pytest.mark.parametrize('mutation', ['license', 'duplicate', 'reference', 'source', 'entries'])
def test_dictionary_rejects_missing_provenance_and_duplicate_identity(mutation):
    payload = json.loads((Path(__file__).parents[1]/'lexama/pilot-lexicon.json').read_text())
    if mutation == 'license': del payload['source']['license']
    elif mutation == 'duplicate': payload['entries'].append(deepcopy(payload['entries'][0]))
    elif mutation == 'reference': del payload['entries'][0]['examples'][0]['reference']
    elif mutation == 'source': payload['source'] = []
    else: payload['entries'] = [False]
    with pytest.raises(ValueError): Lexicon(payload)


def test_evaluator_counts_abstention_as_error_and_requires_identical_ids():
    gold = [{'id': str(i), 'documentId': str(i//2), 'task': 'morphology', 'accepted': ['correct'], 'slices': ['msa']} for i in range(6)]
    system = [{'id': str(i), 'answer': 'correct' if i < 5 else None} for i in range(6)]
    baseline = [{'id': str(i), 'answer': 'wrong'} for i in range(6)]
    score = compare(gold, system, baseline, draws=100)
    assert score['system']['all']['errorsIncludingAbstention'] == 1
    assert score['system']['all']['accuracyOnAnswered'] == 1
    assert score['comparison']['sense']['status'] == 'not-measured'
    assert score['supremacyEstablished'] is False
    with pytest.raises(ValueError): summarize(gold, system[:-1])
    with pytest.raises(ValueError): summarize(gold, [{'id':str(i)} for i in range(6)])


@pytest.fixture(autouse=True)
def original_pilot_contract(monkeypatch):
    # Historical cue/ranking tests use their original fixture explicitly.
    # Production defaults and real-data integration are tested separately.
    monkeypatch.setenv('NABU_LEXAMA_DICTIONARY', str(Path(__file__).parents[1]/'lexama/pilot-lexicon.json'))
    bundled.cache_clear()
    yield
    bundled.cache_clear()
