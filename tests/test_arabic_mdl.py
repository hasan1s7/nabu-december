"""Meaningful lossless/split/cost/ambiguity checks, no efficacy assertions."""
import copy
import importlib.util
import json
from pathlib import Path
import random
import struct

import pytest

from research.arabic_mdl.codec import (Distribution, Encoder, Decoder, analyses, analysis_distribution,
    decode, encode, frame, frequencies, render, source_bytes, train_morph_model, train_token_model, unframe)
from research.arabic_mdl.corpus import GRAMMAR, generate, pair_partition


@pytest.mark.parametrize('kind', ['utf8', 'bytes', 'characters', 'byte_lm1', 'bpe', 'unigram', 'morphology'])
def test_exact_reconstruction_with_out_of_inventory_combining_marks_and_empty_records(kind):
    train = ['مكتوب', 'كاتب', 'ودرسه', 'كتب', '🙂'] * 5
    target = ['مَكْتُوبٌ', '𐍈🙂', 'كتب', '', 'e\u0301', 'إِنَّ', 'Ω', 'غيرمعروف']
    model = train_morph_model(train, GRAMMAR) if kind == 'morphology' else train_token_model(train, kind)
    payload, sizes = encode(target, model)
    assert decode(payload) == target
    assert sizes['total_bytes'] == sizes['payload_bytes'] + sizes['model_bytes'] + sizes['headers_bytes']
    assert sizes['total_bytes'] == len(payload)
    assert sizes['raw_bytes'] == len(source_bytes(target))
    # A fresh decoder receives only the byte stream, no corpus or model object.
    del model
    assert decode(bytes(payload)) == target


def test_arithmetic_probability_code_lengths_and_random_roundtrip():
    rng = random.Random(101)
    for n in [1, 2, 100, 3000]:
        freq = frequencies([1, 8, 100, 0])
        d = Distribution(freq)
        values = rng.choices(range(4), weights=freq, k=n)
        encoder = Encoder()
        for value in values:
            encoder.put(value, d)
        payload = encoder.finish()
        decoder = Decoder(payload)
        assert [decoder.get(d) for _ in values] == values
        assert len(payload) * 8 >= encoder.ideal_bits - 2
        assert len(payload) * 8 <= encoder.ideal_bits + 10


def test_split_holds_out_combinations_not_roots_or_patterns():
    data = generate(22, 1200, 100, 400)
    train = {(r['root_index'], r['pattern_index']) for r in data['train']}
    test = {(r['root_index'], r['pattern_index']) for r in data['test_unseen']}
    assert train.isdisjoint(test)
    assert {r for r, _ in test} <= {r for r, _ in train}
    assert {p for _, p in test} <= {p for _, p in train}
    assert len({r['source_id'] for rows in data.values() for r in rows}) == sum(map(len, data.values()))
    assert all(pair_partition(*pair) == 'unseen_combination' for pair in test)


def test_multiple_analyses_are_a_distribution_and_are_charged_as_component_codes():
    grammar = copy.deepcopy(GRAMMAR)
    grammar['patterns'] = ['012', '012']
    model = train_morph_model(['كتب', 'درس'], grammar)
    alternatives = analysis_distribution('كتب', model)
    assert len(alternatives) == 2
    assert sum(a['probability'] for a in alternatives) == pytest.approx(1)
    blob, sizes = encode(['كتب'], model)
    assert sizes['ambiguous'] == 1
    assert sizes['coded_symbols'] == 5  # tag, root, pattern, prefix, suffix
    assert decode(blob) == ['كتب']


def test_exception_dictionary_and_literal_fallback_both_reconstruct():
    records = ['كتابان', 'قهوة', 'مكتوب'] * 50
    literal = train_morph_model(records, GRAMMAR)
    dictionary = train_morph_model(records, GRAMMAR, dictionary=True)
    for model in [literal, dictionary]:
        blob, sizes = encode(records + ['unseen🙂'], model)
        assert decode(blob) == records + ['unseen🙂']
        assert sizes['exceptions'] > 1
    assert dictionary['exceptions']
    # Exception strings cannot be free side information.
    assert b'\xd9\x82\xd9\x87\xd9\x88\xd8\xa9' in encode(records, dictionary)[0]


def test_corrupt_truncated_or_length_forged_stream_is_rejected():
    blob, _ = encode(['مكتوب'], train_morph_model(['مكتوب'], GRAMMAR))
    for corrupt in [blob[:-1], blob + b'x', b'bad', blob[:6] + struct.pack('>II', 2**31, 0) + blob[14:]]:
        with pytest.raises((ValueError, UnicodeDecodeError, json.JSONDecodeError)):
            decode(corrupt)
    header, payload = unframe(blob)
    header['sha256'] = '0' * 64
    with pytest.raises(ValueError, match='integrity'):
        decode(frame(header, payload))


def test_free_external_model_is_not_used_by_decoder():
    model = train_token_model(['مكتوب'] * 10, 'bpe')
    blob, _ = encode(['مكتوب', 'مفتوح'], model)
    model.clear()
    assert decode(blob) == ['مكتوب', 'مفتوح']


def test_test_corpus_never_updates_the_transmitted_training_model():
    model = train_token_model(['مكتوب', 'كاتب'] * 10, 'unigram')
    before = copy.deepcopy(model)
    a, _ = encode(['غيرمرئي'], model)
    b, _ = encode(['مكتوب'] * 10, model)
    assert model == before
    assert unframe(a)[0]['model'] == unframe(b)[0]['model'] == before


def test_prediction_features_do_not_read_hidden_generator_labels():
    import numpy as np
    from research.arabic_mdl.prediction import make_features, fit
    rows = generate(3, 150, 100, 100)['train'][:30]
    changed = copy.deepcopy(rows)
    for row in changed:
        row['root_index'] = (row['root_index'] + 5) % 16
        row['pattern_index'] = (row['pattern_index'] + 1) % 6
    model = train_token_model([r['surface'] for r in rows], 'bpe')
    sizes = set()
    for architecture in ['factor', 'subword', 'hybrid']:
        x, y, _ = make_features(rows, GRAMMAR, model['merges'], architecture, seed=11)
        altered_x, _, _ = make_features(changed, GRAMMAR, model['merges'], architecture, seed=11)
        assert np.array_equal(x, altered_x)
        _, info = fit(x, y, 6, epochs=2)
        sizes.add((info['parameters'], info['dense_training_flops_estimate']))
    assert len(sizes) == 1


@pytest.mark.parametrize('bad', [['line\nbreak'], ['line\rbreak'], 'not-list', [None]])
def test_invalid_record_contract_rejected(bad):
    with pytest.raises(ValueError):
        source_bytes(bad)


def test_original_exact_counterexample_and_codec_still_reproduce():
    path = Path(__file__).resolve().parents[1] / 'research/arabic_mdl/original/Nabu_Root_Decision_Experiments.py'
    spec = importlib.util.spec_from_file_location('nabu_original_root', path)
    original = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(original)
    result = original.diagnostics(2)
    assert result['net_value']['exact'] == '21573/200000'
    codec = original.codec_experiment()
    assert codec['rows'][0]['factored_padded_bytes'] == 102
    assert codec['rows'][0]['raw_padded_bytes'] == 676
    assert all(row['round_trip_passed'] for row in codec['rows'])
