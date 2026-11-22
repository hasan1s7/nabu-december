"""Actual downloaded evidence, every registry language, through the owner-bound API."""
import json
from pathlib import Path
import sqlite3
import unicodedata
import pytest
from lexa_contracts import language_registry, utf16_length
from lexa_structure import project_structure
from lexama.lexicon import bundled
from lexama.open_dictionary import LANGUAGE_MAP, OpenDictionary, lookup_key, vowel_compatible, shard_number
from lexama.build_open_dictionary import convert
from test_lexa_backend import env, document, save, ok
from test_lexa_structure import query

WORDS = {'en': 'book', 'ar': 'كتاب', 'zh-CN': '学生', 'fr': 'livre', 'ru': 'книга',
         'es': 'libro', 'de': 'Buch', 'it': 'libro', 'ja': '猫', 'ko': '학교', 'pt': 'livro', 'tr': 'kitap'}


def test_every_registry_language_has_real_records_and_provenance():
    dictionary = bundled()
    assert set(WORDS) == set(LANGUAGE_MAP) == {l['code'] for l in language_registry()}
    for language, word in WORDS.items():
        results = dictionary.lookup_language(language, word)
        assert results, (language, word)
        assert dictionary.manifest['statistics'][LANGUAGE_MAP[language][0]]['senses'] > 0
        for sense in results:
            assert sense['source']['license'] == 'CC BY-SA 4.0'
            assert sense['sourceUrl'].startswith('https://en.wiktionary.org/wiki/')
            assert 'action=history' in sense['historyUrl']
            assert sense['examples'] == [] and sense['confidence'] is None
            assert sense['contextScore'] == 0


@pytest.mark.parametrize('language', WORDS)
def test_real_dictionary_is_available_in_owner_bound_reader_for_every_language(env, language):
    app, new, anonymous = env
    owner, other = new('dictionary_owner'), new('dictionary_other')
    word = WORDS[language]
    text = '🌿 ' + word
    item = save(owner, [document(language=language, text=text)])['state']['texts'][0]
    result = ok(query(owner, item, start=3))
    model = result['lexama']
    # Arabic can still require an explicit morphological choice.
    if model['choice'] is None and model['candidates']:
        choices = [ok(query(owner, item, start=3, choice=i)) for i in range(len(model['candidates']))]
        result = next(c for c in choices if c['lexama']['senses'])
    assert result['lexama']['senses']
    assert result['selection']['text'] == word
    assert result['selection']['start'] == 3 and result['selection']['end'] == utf16_length(text)
    assert not result['learningEvidenceCreated'] and result['providerCalls'] == 0
    assert query(other, item, start=3).status_code == 404
    assert query(anonymous, item, start=3).status_code == 401
    assert query(owner, item, start=3, revision=2).status_code == 409
    with sqlite3.connect(app.state.db_path) as conn:
        for table in ('research_observations', 'content_events', 'lexa_jobs'):
            assert conn.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0] == 0


def test_arabic_morphology_retrieves_real_senses_and_keeps_alternatives():
    text = 'فسيكتبونها'
    view = project_structure({'text': text, 'language': 'ar'}, 0, len(text))
    assert [u['text'] for u in view['units']] == ['ف', 'س', 'ي', 'كتب', 'ون', 'ها']
    assert any('write' in s['definition'] for s in view['lexama']['senses'])
    text = 'وبمدرستهم'
    view = project_structure({'text': text, 'language': 'ar'}, 0, len(text))
    assert view['lexama']['choice'] is None and len(view['lexama']['candidates']) == 2
    assert view['lexama']['senseSelection'] == 'unresolved'


def test_unicode_constraints_do_not_merge_languages_or_homographs():
    assert lookup_key('İ', 'tr') != lookup_key('I', 'tr') != lookup_key('ı', 'tr')
    assert lookup_key('sí', 'es') != lookup_key('si', 'es')
    assert lookup_key('學', 'zh') != lookup_key('学', 'zh')
    assert lookup_key(unicodedata.normalize('NFD', 'é'), 'fr') == 'é'
    assert vowel_compatible('كتب', 'كَتَبَ')
    assert not vowel_compatible('كُتُب', 'كَتَبَ')
    assert not vowel_compatible('كَتَبَ', 'كَتَّبَ')
    school = bundled().lookup('مَدْرَسَة', 'noun', 'msa', '')
    teacher = bundled().lookup('مُدَرِّسَة', 'noun', 'msa', '')
    assert school and teacher
    assert {s['id'] for s in school}.isdisjoint(s['id'] for s in teacher)
    assert all(s['language'] == 'ar' for s in school)
    assert all(s['language'] in ('apc', 'ajp') for s in bundled().lookup('كتب', 'verb', 'levantine', ''))


def test_missing_selection_is_explicit_and_inflection_links_are_preserved():
    result = project_structure({'text': 'zzqxyzzq', 'language': 'en'}, 0, 8)
    assert result['lexama']['senses'] == [] and result['rootAndPattern'] is None
    rows = bundled().lookup_language('es', 'libros')
    assert any(s.get('form_of') for s in rows)


def test_importer_retains_senses_forms_and_omits_third_party_examples():
    row = {'word': 'x', 'lang_code': 'en', 'lang': 'English', 'pos': 'noun',
           'forms': [{'form': 'xs', 'tags': ['plural']}],
           'senses': [{'glosses': ['one'], 'examples': [{'text': 'Do not distribute this'}]}, {'glosses': ['two']}]}
    entry, _, raw = convert(row)
    assert len(entry['senses']) == 2 and entry['forms'][0]['form'] == 'xs'
    assert b'Do not distribute' not in raw
    assert entry['senses'][0]['id'] != entry['senses'][1]['id']


def test_public_shard_integrity_and_parameterized_lookup():
    dictionary = bundled()
    for n in range(16):
        path = dictionary._path(n)
        with sqlite3.connect(path.as_uri()+'?mode=ro&immutable=1', uri=True) as conn:
            with pytest.raises(sqlite3.OperationalError):
                conn.execute('DELETE FROM entries')
    assert not dictionary.lookup_language('en', "'; DROP TABLE entries; --")
    assert dictionary.lookup_language('en', 'book')


def test_altered_dictionary_shard_is_rejected_before_query(tmp_path):
    manifest = json.loads(json.dumps(bundled().manifest))
    name = f"words-{shard_number('en', 'book'):02d}.lexdb"
    manifest['files'][name] = {'bytes': 1, 'sha256': '0'*64}
    (tmp_path/'manifest.json').write_text(json.dumps(manifest))
    (tmp_path/name).write_bytes(b'x')
    with pytest.raises(ValueError, match='hash differs'):
        OpenDictionary(tmp_path).lookup_language('en', 'book')


def test_source_declared_chinese_links_preserve_original_script_and_all_targets():
    dictionary = bundled()
    students = dictionary.lookup_language('zh-CN', '学生')
    assert students and all(s['lemma'] == '學生' for s in students)
    assert all(s['via'][0]['from'] == '学生' for s in students)
    assert dictionary.lookup_language('zh-CN', '书')
    learning = dictionary.lookup_language('zh-CN', '学')
    assert {'學', '孛'} <= {s['lemma'] for s in learning}
    assert all(s.get('via') for s in learning)
    assert len({s['id'] for s in learning}) == len(learning)
    assert lookup_key('学', 'zh') != lookup_key('學', 'zh')
