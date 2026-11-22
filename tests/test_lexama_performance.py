import pytest
"""Differential checks preserve the pre-optimization linguistic results."""
import hashlib
from pathlib import Path
import random
import unicodedata
from unittest.mock import patch

from labs.arabic_morphology import analyzer, lexa_adapter
from lexama import engine
from lexama.lexicon import bundled


def reference_occurrence(document, start, end, profile='msa'):
    """Frozen 0.1 token scan used as an independent selection-boundary oracle."""
    if document.get('language') not in ('ar', 'Arabic', 'العربية'):
        return None
    text = document['text']
    if type(start) is not int or type(end) is not int or start < 0 or start >= end:
        raise ValueError('Select a nonempty UTF-16 range')
    at, previous = 0, 0
    for a, b in analyzer.word_ranges(text):
        at += analyzer.utf16(text[previous:a])
        finish = at + analyzer.utf16(text[a:b])
        if at == start and finish == end:
            result = analyzer.analyze_word(text[a:b], profile, at)
            return {'engine': analyzer.VERSION, 'offsetUnit': 'utf16', 'reviewStatus': 'unreviewed',
                    'selection': result, 'providerCalls': 0, 'learningEvidenceCreated': False}
        if at >= end or finish > start:
            break
        previous, at = b, finish
    return None


def test_all_1510_pud_evaluation_occurrences_keep_identical_candidates_and_offsets():
    root = Path(__file__).resolve().parents[1]
    source = root/'research/milestones31_40/data/arabic-pud/ar_pud-ud-test.conllu'
    assert hashlib.sha256(source.read_bytes()).hexdigest() == 'befc6dd18b5b8803644ae8208e2e5f52c0957a36437627c05110914ec42281a3'
    count = 0
    document_id = None
    for line in source.read_text(encoding='utf8').splitlines():
        if line.startswith('# newdoc id = '):
            document_id = line.partition(' = ')[2]
        elif line and not line.startswith('#'):
            fields = line.split('\t')
            if not fields[0].isdigit() or fields[3] not in ('NOUN', 'ADJ', 'VERB'):
                continue
            if int.from_bytes(hashlib.sha256(document_id.encode()).digest()[:4], 'big') % 5:
                continue
            word = fields[1]
            if not all(unicodedata.category(c)[0] in 'LM' and 'ARABIC' in unicodedata.name(c, '') for c in word):
                continue
            prefix = '🌿 e\u0301 before\r\n'
            document = {'language': 'ar', 'text': prefix + word + ' after 😀'}
            start = analyzer.utf16(prefix)
            end = start + analyzer.utf16(word)
            assert analyzer.project_occurrence(document, start, end) == reference_occurrence(document, start, end)
            count += 1
    assert count == 1510


def test_unicode_boundary_equivalence_including_orphan_and_internal_joiners():
    randomizer = random.Random(9201)
    alphabet = 'كتبعلم !,\n\r\t😀🌿\u200c\u200dَٰـABC3'
    texts = ['\u200dكتب', ' \u200c\u200dكتب ', 'ك\u200dتب', 'ك\u200c\u200dتب',
             'كتب\u200d ', '😀كتب😀', 'كَتَبَ', 'ـكتب', 'كتب\ud800كتب']
    texts += [''.join(randomizer.choice(alphabet) for _ in range(randomizer.randrange(1, 35))) for _ in range(400)]
    for text in texts:
        document = {'text': text, 'language': 'ar'}
        length = analyzer.utf16(text)
        for _ in range(8):
            start = randomizer.randrange(length)
            end = randomizer.randrange(start + 1, length + 2)
            assert analyzer.project_occurrence(document, start, end) == reference_occurrence(document, start, end)
    for text in texts[:8]:
        length = analyzer.utf16(text)
        for start in range(length):
            for end in range(start + 1, length + 2):
                document = {'text': text, 'language': 'ar'}
                assert analyzer.project_occurrence(document, start, end) == reference_occurrence(document, start, end)


def test_engine_analyzes_once_and_reuses_lexical_reads_only_within_the_request():
    document = {'text': 'رفعت علم', 'language': 'ar'}
    lexicon = bundled()
    with patch.object(engine, 'project_occurrence', wraps=engine.project_occurrence) as analyze, \
         patch.object(lexa_adapter, 'project_occurrence', side_effect=AssertionError('duplicate analysis')), \
         patch.object(lexicon, 'lookup', wraps=lexicon.lookup) as lookup:
        first = engine.project(document, 5, 8)
        keys = {(c['lemma'], c['pos'], 'msa') for c in first['lexama']['candidates']}
        assert analyze.call_count == 1
        assert lookup.call_count == len(keys)
        second = engine.project({'text': 'دراسة علم', 'language': 'ar'}, 6, 9)
        assert analyze.call_count == 2
        assert lookup.call_count == 2 * len(keys)
        assert first['lexama']['candidates'][1]['contextScore'] == 1
        assert second['lexama']['candidates'][0]['contextScore'] == 1


def test_preindexed_lookup_preserves_vowels_order_provenance_and_context_matching():
    lexicon = bundled()
    for lemma, pos, profile, context in [('مَدْرَسَة', 'noun', 'msa', 'مبنى'),
                                         ('مُدَرِّسَة', 'noun', 'msa', 'شرحت'),
                                         ('مكتبة', 'noun', 'msa', 'اشتريت'),
                                         ('كَتَبَ', 'verb', 'msa', 'رسالة'),
                                         ('كَتَبَ', 'verb', 'levantine', 'رسالة')]:
        regular = lexicon.lookup(lemma, pos, profile, context)
        prepared = lexicon.lookup(lemma, pos, profile, context, prepared_words=lexicon.context_words(context))
        assert regular == prepared
        assert all(row['confidence'] is None and row['source'] == lexicon.source for row in regular)


@pytest.fixture(autouse=True)
def original_pilot_contract(monkeypatch):
    # Historical cue/ranking tests use their original fixture explicitly.
    # Production defaults and real-data integration are tested separately.
    monkeypatch.setenv('NABU_LEXAMA_DICTIONARY', str(Path(__file__).parents[1]/'lexama/pilot-lexicon.json'))
    bundled.cache_clear()
    yield
    bundled.cache_clear()
