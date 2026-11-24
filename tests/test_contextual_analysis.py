"""Novel contexts and adversarial source/evidence boundaries, not fixture snapshots."""
from copy import deepcopy
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from contextual_analysis import CATALOG, catalog_coverage, normalized_source
from contextual_grammar import project_occurrence, capability_matrix
from lexa_contracts import ContractError, language_registry, utf16_length, utf16_slice


# These examples are test inputs, never loaded by the production rule engine.
NOVEL = [
    ('en', 'Mara does not repair bicycles.', 'repair', 'en-do-negation', {'Polarity': 'Neg', 'Person': '3'}),
    ('ar', 'لم يكتب الطالب الدرس.', 'يكتب', 'ar-lam-jussive', {'Mood': 'Jus'}),
    ('zh-CN', '她正在修理自行车。', '修理', 'zh-progressive-context', {'Aspect': 'Prog'}),
    ('fr', 'Elle ne photographie pas les oiseaux.', 'photographie', 'fr-paired-negation', {'Polarity': 'Neg'}),
    ('ru', 'У нас нет нового инструмента.', 'нового инструмента', 'ru-negative-existence-genitive', {'Case': 'Gen'}),
    ('es', 'No hay suficientes ventanas.', 'ventanas', 'es-negative-existence', {'Construction': 'Existential'}),
    ('de', 'Er fährt mit dem gelben Fahrrad.', 'gelben Fahrrad', 'de-dative-government', {'Case': 'Dat'}),
    ('it', 'È una stanza senza finestre grandi.', 'finestre grandi', 'it-privative-phrase', {'SemanticRelation': 'Privative'}),
    ('ja', '彼は新聞を読みました。', '新聞', 'ja-wo-argument', {'Relation': 'Object'}),
    ('ko', '우리는 지도를 찾았어요.', '지도를', 'ko-object-particle', {'Case': 'Acc'}),
    ('pt', 'Viajamos sem malas pesadas.', 'malas pesadas', 'pt-privative-phrase', {'SemanticRelation': 'Privative'}),
    ('tr', "Bugün İzmir'de çalışıyor.", "İzmir'de", 'tr-proper-name-case', {'Case': 'Loc'}),
]


def locate(text, target, occurrence=0):
    at = -1
    for _ in range(occurrence + 1):
        at = text.index(target, at + 1)
    start = utf16_length(text[:at])
    return {'start': start, 'end': start + utf16_length(target)}


def project(language, text, target, **kwargs):
    where = locate(text, target)
    return project_occurrence({'text': text, 'language': language}, where['start'], where['end'], **kwargs)


@pytest.mark.parametrize('language,text,target,rule,features', NOVEL)
def test_unseen_construction_for_every_registered_language(language, text, target, rule, features):
    result = project(language, text, target, output_language='en', variant='gloss-highlight-rule')
    assert result['status'] == 'supported-hypothesis'
    assert result['provenance']['kind'] == 'local-construction-rules'
    assert result['provenance']['reviewStatus'] == 'draft-unreviewed'
    assert rule in result['provenance']['ruleIds']
    assert any(all(c['features'].get(k) == v for k, v in features.items()) for c in result['candidates'])
    assert result['meaningKind'] == 'construction'
    assert result['lexicalMeaningStatus'] == 'unavailable'
    assert result['translationAlignment'] == []  # A construction label is not a lexical translation.
    for cue in result['cues']:
        assert utf16_slice(text, cue['start'], cue['end']) == cue['text']
        assert cue['force'] in ('requires', 'supports')
    assert result['providerCalls'] == 0
    assert result['masteryUpdated'] is result['learningEvidenceCreated'] is False


def test_registry_covers_rules_and_all_output_languages():
    expected = {row['code'] for row in language_registry()}
    assert {row[0] for row in NOVEL} == expected == catalog_coverage()
    assert set(CATALOG['locales']) == expected
    for code, row in capability_matrix().items():
        assert row['reading']['grammar'] == 'local-rules'
        assert row['listening']['grammar'] == 'conditional-transcript-rules'
        assert set(row['outputLanguages']) == expected
        assert row['ruleIds']


@pytest.mark.parametrize('output', [row['code'] for row in language_registry()])
def test_explicit_output_language_has_localized_construction_help(output):
    result = project('en', 'Asha did not repair the radio.', 'repair', output_language=output,
                     variant='gloss-highlight-rule')
    assert result['outputLanguage'] == output
    assert result['outputStatus'] == 'draft-localized'
    assert result['meaning'] == CATALOG['locales'][output]['labels']['negation']
    assert result['candidates'][0]['labelLanguage'] == output
    assert all(c['supportsLanguage'] == output for c in result['cues'])
    assert result['explanation'].endswith(CATALOG['locales'][output]['uncertainty'])


def test_default_output_follows_declared_source_not_english_and_fixture_translation_is_honest():
    result = project('ru', 'Нет инструмента.', 'инструмента')
    assert result['outputLanguage'] == 'ru'
    assert result['meaningKind'] == 'construction'
    russian = project('ru', 'Нет книги.', 'книги', variant='gloss-highlight-rule')
    assert russian['outputStatus'] == 'partial-lexical-translation-unavailable'
    assert russian['translationAlignment'] == []
    english = project('ru', 'Нет книги.', 'книги', output_language='en')
    assert english['meaning'] == 'no book / there is no book'
    assert english['translationAlignment'][0]['outputLanguage'] == 'en'
    with pytest.raises(ContractError, match='registered'):
        project('en', 'Does not swim.', 'swim', output_language='xx')


def test_discontinuous_negation_keeps_original_gaps_and_binding():
    text = "Elle n'a vraiment pas répondu."
    spans = [locate(text, "n'"), locate(text, 'pas')]
    binding = {'documentId': 'document', 'revision': 7, 'sourceHash': 'a' * 64,
               'sourceRef': {'contentId': 'source', 'version': 1, 'language': 'fr'}}
    result = project_occurrence({'text': text, 'language': 'fr'}, spans[0]['start'], spans[-1]['end'],
                                target_spans=spans, output_language='fr', binding=binding,
                                variant='gloss-highlight-rule')
    assert result['selection']['text'] == "n'a vraiment pas"
    assert result['selection']['discontinuous'] is True
    assert [s['text'] for s in result['targetSpans']] == ["n'", 'pas']
    assert result['binding'] == binding
    assert result['hypotheses'][0]['constructionId'] == 'fr-paired-negation'
    assert [c['text'] for c in result['cues']] == ["n'", 'pas']
    assert result['sourceSpans'] == result['targetSpans']


def test_multiword_predicate_can_be_selected_without_crossing_clause():
    result = project('en', 'I did not repair the radio.', 'repair the radio', output_language='en', variant='gloss-highlight-rule')
    assert result['candidates'][0]['features']['Tense'] == 'Past'
    bad = project('en', 'I did not repair but replaced it.', 'repair but replaced', output_language='en')
    assert bad['status'] == 'fallback'


def test_nfc_map_roundtrips_combining_marks_hangul_and_astral_prefix():
    text = '😀 Elle ne re\u0301pare pas le vélo.'
    result = project('fr', text, 're\u0301pare', output_language='fr')
    assert result['status'] == 'supported-hypothesis'
    assert result['selection']['text'] == 're\u0301pare'
    assert result['normalization']['normalizedText'].startswith('😀 Elle ne répare')
    assert any(s['kind'] == 'canonical' for s in result['normalization']['segments'])
    original = '사과를 먹어요.'
    korean = project('ko', original, '사과를', output_language='ko')
    assert korean['status'] == 'supported-hypothesis'
    assert korean['normalization']['normalizedText'] == '사과를 먹어요.'
    for source in (text, original, 'ＡＢＣ e\u0301 é\u0323'):
        mapping, forward, backward = normalized_source(source)
        for a, b in forward.items():
            assert backward[b] == a
        rebuilt = ''.join(utf16_slice(source, s['sourceStart'], s['sourceEnd'])
                          for s in mapping['segments'])
        assert rebuilt == source
    assert normalized_source('ＡＢＣ')[0]['normalizedText'] == 'ＡＢＣ'  # no NFKC collapsing


@pytest.mark.parametrize('language,text,target', [
    ('en', 'Mara undoes not repair bicycles.', 'repair'),
    ('en', 'I do nothing today.', 'nothing'),
    ('fr', 'Elle ne dit que cela.', 'dit'),
    ('ru', 'суперНет книги.', 'книги'),
    ('ru', 'Нет, инструменты работают.', 'инструменты'),
    ('de', 'Mitten im Wald fährt er.', 'fährt'),
    ('de', 'Er fährt mit dem Auto schnell.', 'schnell'),
    ('es', 'No hay que esperar.', 'esperar'),
    ('it', 'Era senza pane ma Maria ride.', 'Maria'),
    ('pt', 'Sem livros mas ela canta.', 'canta'),
    ('ja', '彼は駅に着いた。', '駅'),
    ('ko', '먹을 것이다.', '먹을'),
    ('ko', '사과을 먹어요.', '사과을'),
    ('tr', "İzmir'da yaşıyor.", "İzmir'da"),
    ('tr', 'Odada kalıyor.', 'Odada'),
    ('zh-CN', '这是一个新词。', '新词'),
])
def test_unknown_and_adversarial_contexts_abstain(language, text, target):
    result = project(language, text, target, output_language='en')
    assert result['status'] == 'fallback'
    assert result['meaning'] is None
    assert result['cues'] == []


def test_target_spans_reject_surrogate_split_order_overlap_and_stale_text():
    text = '😀 Elle ne vient pas.'
    valid = [locate(text, 'ne'), locate(text, 'pas')]
    for spans in ([valid[1], valid[0]], [valid[0], valid[0]], [{**valid[0], 'text': 'invented'}]):
        with pytest.raises(ContractError):
            project_occurrence({'text': text, 'language': 'fr'}, valid[0]['start'], valid[-1]['end'], target_spans=spans)
    with pytest.raises(ContractError):
        project_occurrence({'text': text, 'language': 'fr'}, 1, 2)
    middle = project('en', 'I do not repair it.', 'epai')
    assert middle['status'] == 'fallback'


def test_ambiguity_survives_and_callers_cannot_mutate_shared_results():
    japanese = project('ja', '彼は公園を走った。', '公園', output_language='en', variant='gloss-highlight-rule')
    assert {c['features']['Relation'] for c in japanese['candidates']} >= {'Object', 'TraversedPath'}
    assert all(c['status'] == 'unresolved' for c in japanese['candidates'])
    chinese = project('zh-CN', '他没有开门。', '开门', output_language='en', variant='gloss-highlight-rule')
    assert len(chinese['candidates']) == 2
    assert all(c['status'] == 'unresolved' for c in chinese['candidates'])
    first = project('ru', 'Нет книги.', 'книги', output_language='en')
    first['candidates'][0]['id'] = 'changed'
    assert project('ru', 'Нет книги.', 'книги', output_language='en')['candidates'][0]['id'] == 'ru-gen-sg'


def test_arabic_uses_existing_lexama_and_preserves_all_homographic_readings():
    value = project('ar', 'كتبت الرسالة.', 'كتبت', output_language='ar', variant='gloss-highlight-rule')
    assert value['morphology']['provider'] == 'Lexama'
    assert len(value['morphology']['candidates']) > 1
    assert all(c['status'] == 'unresolved' and c['label'] is None for c in value['morphology']['candidates'])
    assert value['masteryUpdated'] is False
    affixed = project('ar', 'ثم وبالكتاب نفهم الدرس.', 'وبالكتاب', output_language='en', variant='gloss-highlight-rule')
    assert affixed['morphology']['candidates']
    assert all(c['sourceSpans'][0]['text'] == 'وبالكتاب' for c in affixed['morphology']['candidates'])


def test_listening_grammar_is_explicit_transcript_assistance_not_hearing_evidence():
    result = project('en', 'Asha does not juggle.', 'juggle', modality='listening', output_language='en')
    assert result['evidenceMode'] == 'transcript'
    assert result['audio']['status'] == 'unavailable'
    assert result['status'] == 'supported-hypothesis'
    assert result['learningEvidenceCreated'] is False
    with pytest.raises(ContractError):
        project('en', 'Asha does not juggle.', 'juggle', modality='speaking')


def test_python_and_javascript_rule_results_agree_on_original_offsets_and_semantics():
    if not shutil.which('node'):
        pytest.skip('Node is required for cross-runtime parity.')
    root = Path(__file__).resolve().parents[1]
    probes = [{'source': {'language': lang, 'text': text}, 'range': locate(text, target)}
              for lang, text, target, _, _ in NOVEL]
    script = """
import {contextualProjection} from './public/contextual-grammar.js';
let data='';for await(const c of process.stdin)data+=c;
console.log(JSON.stringify(JSON.parse(data).map(p=>contextualProjection(p.source,p.range,'gloss-highlight-rule','reading',{outputLanguage:'en'}))));
"""
    result = subprocess.run(['node', '--input-type=module', '-e', script], input=json.dumps(probes),
                            text=True, capture_output=True, cwd=root, timeout=30, check=True)
    node_values = json.loads(result.stdout)
    for probe, js in zip(probes, node_values):
        py = project_occurrence(probe['source'], **probe['range'], output_language='en', variant='gloss-highlight-rule')
        for field in ('selection', 'targetSpans', 'sourceSnapshotHash', 'normalization', 'hypotheses',
                      'meaning', 'meaningKind', 'cues', 'candidates', 'provenance', 'translationAlignment'):
            assert py[field] == js[field], (probe['source']['language'], field)


def test_nonce_or_absurd_slots_do_not_create_unconditional_grammar_requirements():
    # A surface sequence can be quoted, mistaken, or a nonce verbalization.
    # Its function word does not prove that the selected string is a real verb.
    result = project('en', 'She does not refrigerator.', 'refrigerator', output_language='en',
                     variant='gloss-highlight-rule')
    assert result['lexicalMeaningStatus'] == 'unavailable'
    assert all(c['force'] == 'supports' and c['conditionalOn'] for c in result['cues'])
    assert all(c['conditional'] and c['verification'] == 'surface-pattern-only' for c in result['candidates'])
    assert result['meaningKind'] == 'construction'
    text = 'She quoted “does not sleep”; meanwhile she sleeps soundly.'
    quoted = project('en', text, 'sleep', output_language='en', variant='gloss-highlight-rule')
    assert quoted['hypotheses'][0]['scope']['text'] == 'does not sleep'
    outside = project('en', text, 'sleeps', output_language='en')
    assert outside['status'] == 'fallback'
    report = project('fr', 'Elle dit « ne chante pas », puis chante.', 'chante', output_language='en',
                     variant='gloss-highlight-rule')
    assert report['hypotheses'][0]['scope']['text'] == 'ne chante pas'
    after = locate('Elle dit « ne chante pas », puis chante.', 'chante', 1)
    assert project_occurrence({'language':'fr','text':'Elle dit « ne chante pas », puis chante.'}, **after)['status'] == 'fallback'


def test_gloss_conditions_do_not_leak_rules_or_morphology_through_nested_fields():
    for source in [('en', 'She does not repair bicycles.', 'repair'), ('ar', 'كتبت الرسالة.', 'كتبت')]:
        value = project(*source, output_language='en', variant='gloss-only')
        assert value['candidates'] == value['cues'] == []
        assert value['explanation'] is None
        assert value['morphology']['candidates'] == []
        assert value['lexical']['entries'] == []
        assert all(set(h) == {'ruleId','constructionId','reviewStatus'} for h in value['hypotheses'])
    highlighted = project('en', 'She does not repair bicycles.', 'repair', output_language='en')
    assert all(c['supports'] is None for c in highlighted['cues'])
    assert highlighted['explanation'] is None


def annotated_document(language='fr', output='ja'):
    import hashlib
    text = 'Un terme inconnu.'
    target = locate(text, 'terme')
    binding = {'documentId':'document-1','revision':7,'sourceHash':hashlib.sha256(text.encode()).hexdigest(),
               'sourceRef':{'contentId':'source-1','version':2,'language':language}}
    meta = {'documentId':binding['documentId'],'sourceHash':binding['sourceHash'],
            'sourceRef':deepcopy(binding['sourceRef']),'sourceRevision':2,
            **target,'outputLanguage':output,'jobId':'job-1','requestItemId':'item-1',
            'context':{'selectionPreserved':True,'start':0,'end':utf16_length(text),'sourceUtf16':utf16_length(text)}}
    doc = {'text':text,'language':language,'gloss':{'occurrence':{'v':10,'m':'保存済みの意味','_nabu':meta}}}
    return doc, binding, target


@pytest.mark.parametrize('output', [row['code'] for row in language_registry()])
def test_bound_saved_occurrence_meaning_works_in_every_registered_output(output):
    doc, binding, target = annotated_document(output=output)
    # Text is a synthetic already-saved annotation, not a translation assertion.
    doc['gloss']['occurrence']['m'] = CATALOG['locales'][output]['unavailable']
    value = project_occurrence(doc, **target, binding=binding, output_language=output, variant='gloss-highlight-rule')
    assert value['meaning'] == doc['gloss']['occurrence']['m']
    assert value['meaningKind'] == 'saved-annotation'
    assert value['outputStatus'] == 'available-unreviewed'
    assert value['status'] == 'unreviewed-annotation'
    assert value['savedAnnotationStatus'] == 'matched'
    assert value['translationAlignment'][0]['outputLanguage'] == output
    assert value['savedAnnotations'][0]['providerAuthorshipVerified'] is False
    assert value['learningEvidenceCreated'] is False


@pytest.mark.parametrize('field,value', [
    ('documentId','other'),('sourceHash','b'*64),('sourceRevision',3),
    ('sourceRef',{'contentId':'other','version':2,'language':'fr'}),
    ('start',0),('end',1),('outputLanguage','de'),('contextScope','topic'),
    ('context',{'selectionPreserved':True,'start':0,'end':100,'sourceUtf16':100}),
    ('context',{'selectionPreserved':False,'start':0,'end':16,'sourceUtf16':16}),
])
def test_saved_annotation_rejects_wrong_identity_range_output_or_context(field,value):
    doc,binding,target=annotated_document()
    doc['gloss']['occurrence']['_nabu'][field]=value
    result=project_occurrence(doc,**target,binding=binding,output_language='ja')
    assert result['savedAnnotationStatus']=='unavailable'
    assert result['meaning'] is None


def test_saved_annotations_require_raw_hash_and_do_not_resolve_conflicts_by_order():
    doc,binding,target=annotated_document()
    doc['text'] += ' Autre contexte.'
    result=project_occurrence(doc,**target,binding=binding,output_language='ja')
    assert result['savedAnnotationStatus']=='unavailable'
    doc,binding,target=annotated_document()
    doc['lines']={'second':deepcopy(doc['gloss']['occurrence'])}
    doc['lines']['second']['m']='別の意味'
    result=project_occurrence(doc,**target,binding=binding,output_language='ja',variant='gloss-highlight-rule')
    assert result['savedAnnotationStatus']=='conflicting'
    assert result['meaning'] is None
    assert len(result['savedAnnotations'])==2
