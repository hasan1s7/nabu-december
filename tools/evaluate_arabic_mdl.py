#!/usr/bin/env python3
"""Run bounded Arabic-script MDL and equal-sized synthetic prediction studies.

python3 tools/evaluate_arabic_mdl.py --output docs/research-integration/arabic/current
Requires numpy/matplotlib only for the synthetic prediction/plot report. Codecs
and corpus generation use the standard library. No downloads or user data.
"""
from __future__ import annotations
import argparse
from collections import defaultdict
import csv
import hashlib
import json
import math
from pathlib import Path
import statistics
import sys
import time
import tracemalloc
import zlib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from research.arabic_mdl.codec import canonical, decode, encode, train_morph_model, train_token_model, source_bytes, analysis_distribution
from research.arabic_mdl.corpus import GRAMMAR, generate, destroy_structure, write_corpus
from research.arabic_mdl.prediction import experiment as prediction_experiment


def ci95(values):
    # Seeds, not individual token records, are the independent simulation units.
    n = len(values)
    mean = statistics.mean(values)
    multiplier = {2: 12.706, 3: 4.303, 4: 3.182, 5: 2.776, 6: 2.571, 7: 2.447, 8: 2.365, 9: 2.306, 10: 2.262}.get(n, 1.96)
    width = multiplier * statistics.stdev(values) / math.sqrt(n) if n > 1 else 0.0
    return {'mean': mean, 'low': mean - width, 'high': mean + width, 'n_seeds': n,
            'interval': 'two-sided Student-t interval across seeds; conditional on authored generator'}


def summarize(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[(row['condition'], row['method'], row['split'])].append(row)
    return [{'condition': key[0], 'method': key[1], 'split': key[2],
             'total_bits_per_byte': ci95([r['total_bits_per_byte'] for r in group]),
             'payload_bits_per_byte': ci95([r['payload_bits_per_byte'] for r in group]),
             'heldout_cross_entropy_bits_per_byte': ci95([r['heldout_cross_entropy_bits_per_byte'] for r in group]),
             'whole_frame_zlib_bits_per_byte': ci95([r['whole_frame_zlib_bits_per_byte'] for r in group]),
             'raw_zlib_bits_per_byte': ci95([r['raw_zlib_bits_per_byte'] for r in group]),
             'model_bytes_mean': statistics.mean(r['model_bytes'] for r in group),
             'exception_rate_mean': statistics.mean(r['exceptions'] / r['records'] for r in group),
             'exact_reconstruction': all(r['roundtrip'] for r in group)} for key, group in sorted(groups.items())]


def measured_train(records, method, grammar=GRAMMAR):
    start = time.perf_counter()
    tracemalloc.start()
    if method == 'morphology':
        model = train_morph_model(records, grammar)
    elif method == 'morphology_dictionary':
        model = train_morph_model(records, grammar, dictionary=True)
    else:
        model = train_token_model(records, method)
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return model, {'training_seconds': time.perf_counter() - start, 'training_peak_python_bytes': peak}


def coding_run(records, model, method, seed, split, condition, timing, directory, save_stream):
    start = time.perf_counter()
    blob, counts = encode(records, model)
    encoded_at = time.perf_counter()
    reconstructed = decode(blob)
    decoded_at = time.perf_counter()
    if reconstructed != records:
        raise AssertionError('lossless reconstruction failed')
    # Generic compression prevents repetitive model JSON from quietly deciding
    # the scientific comparison. This is a separate online-coding comparator.
    whole_frame_zlib = zlib.compress(blob, 9)
    raw_zlib = zlib.compress(source_bytes(records), 9)
    if decode(zlib.decompress(whole_frame_zlib)) != records or zlib.decompress(raw_zlib) != source_bytes(records):
        raise AssertionError('generic compression control did not reconstruct')
    if save_stream:
        (directory / f'{condition}-{method}-{split}.nmdl').write_bytes(blob)
    return {'seed': seed, 'condition': condition, 'method': method, 'split': split,
            'records': len(records), **counts, **timing, 'encoding_seconds': encoded_at - start,
            'decoding_seconds': decoded_at - encoded_at,
            'total_bits_per_byte': 8 * len(blob) / counts['raw_bytes'],
            'payload_bits_per_byte': 8 * counts['payload_bytes'] / counts['raw_bytes'],
            'heldout_cross_entropy_bits_per_byte': counts['ideal_payload_bits'] / counts['raw_bytes'],
            'whole_frame_zlib_bits_per_byte': 8 * len(whole_frame_zlib) / counts['raw_bytes'],
            'raw_zlib_bits_per_byte': 8 * len(raw_zlib) / counts['raw_bytes'],
            'sha256': hashlib.sha256(blob).hexdigest(), 'roundtrip': True}


def plot_report(summary, prediction, output):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 9, 'axes.spines.top': False, 'axes.spines.right': False})
    colors = {'utf8': '#777777', 'bytes': '#4874a5', 'characters': '#789fbb', 'byte_lm1': '#8c6bb1',
              'bpe': '#d98b37', 'unigram': '#c15c4e', 'morphology': '#248471', 'morphology_dictionary': '#77b58b'}
    fig, axes = plt.subplots(1, 3, figsize=(14, 5), layout='constrained')
    for ax, split, title in zip(axes, ['test_seen', 'test_unseen', 'test_shift'], ['Seen combinations', 'Unseen combinations', 'Artificial domain shift']):
        rows = [r for r in summary if r['condition'] == 'regular' and r['split'] == split]
        ax.barh([r['method'] for r in rows], [r['total_bits_per_byte']['mean'] for r in rows], color=[colors[r['method']] for r in rows])
        ax.errorbar([r['total_bits_per_byte']['mean'] for r in rows], range(len(rows)), xerr=[r['total_bits_per_byte']['high'] - r['total_bits_per_byte']['mean'] for r in rows], fmt='none', color='#1c2930', capsize=3)
        ax.axvline(8, ls=':', color='black', lw=1)
        raw_control = rows[0]['raw_zlib_bits_per_byte']['mean']
        ax.axvline(raw_control, ls='--', color='#ae3554', lw=1.2, label='Raw UTF-8 + zlib')
        ax.legend(loc='lower right', fontsize=7)
        ax.set(title=title, xlabel='Total bits / source UTF-8 byte (includes model)')
    fig.suptitle('Synthetic Arabic-script coding — all overhead charged; 95% seed intervals')
    fig.savefig(output / '01_total_description_length.png', dpi=160)
    fig.savefig(output / '01_total_description_length.pdf')
    plt.close(fig)
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.8), layout='constrained')
    rows = [r for r in summary if r['split'] == 'test_seen' and (r['condition'] == 'destroyed' or r['method'].startswith('morphology'))]
    labels = [r['condition'] + ' / ' + r['method'] for r in rows]
    axes[0].barh(labels, [r['total_bits_per_byte']['mean'] for r in rows], color='#598f86')
    axes[0].set(xlabel='Total bits / source byte', title='Destruction and grammar ablations')
    for kind, color in [('factor', '#248471'), ('subword', '#d98b37'), ('hybrid', '#4874a5')]:
        points = []
        for size in sorted({r['training']['train_rows'] for r in prediction}):
            vals = [r['accuracy'] for r in prediction if r['architecture'] == kind and r['training']['train_rows'] == size and r['split'] == 'test_unseen']
            points.append((size, ci95(vals)))
        axes[1].errorbar([x for x, _ in points], [c['mean'] for _, c in points], yerr=[c['high'] - c['mean'] for _, c in points], label=kind, color=color, marker='o', capsize=3)
    axes[1].set(xlabel='Training source records', ylabel='Next artificial pattern accuracy', ylim=(0, 1), title='Equal-sized synthetic classifiers; grammar prior differs')
    axes[1].legend()
    fig.savefig(output / '02_ablations_and_prediction.png', dpi=160)
    fig.savefig(output / '02_ablations_and_prediction.pdf')
    plt.close(fig)
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.8), layout='constrained')
    positions = list(range(3))
    splits = ['test_seen', 'test_unseen', 'test_shift']
    for method, label, color in [('morphology', 'Morphology + zlib(frame)', '#248471'), ('bpe', 'BPE + zlib(frame)', '#d98b37'), ('byte_lm1', 'Byte LM + zlib(frame)', '#8c6bb1')]:
        values = [next(r['whole_frame_zlib_bits_per_byte'] for r in summary if r['condition'] == 'regular' and r['method'] == method and r['split'] == s) for s in splits]
        axes[0].errorbar(positions, [v['mean'] for v in values], yerr=[v['high'] - v['mean'] for v in values], label=label, color=color, marker='o', capsize=3)
    values = [next(r['raw_zlib_bits_per_byte'] for r in summary if r['condition'] == 'regular' and r['method'] == 'utf8' and r['split'] == s) for s in splits]
    axes[0].errorbar(positions, [v['mean'] for v in values], yerr=[v['high'] - v['mean'] for v in values], label='Raw UTF-8 + zlib', color='#ae3554', marker='s', capsize=3)
    axes[0].set(xticks=positions, xticklabels=['Seen', 'Unseen pairs', 'Shift'], ylabel='Full lossless stream bits / source byte', title='A generic compressor wins this corpus')
    axes[0].legend(fontsize=8)
    maximum = max(r['training']['train_rows'] for r in prediction)
    for j, (kind, color) in enumerate([('factor', '#248471'), ('subword', '#d98b37'), ('hybrid', '#4874a5')]):
        values = [ci95([r['accuracy'] for r in prediction if r['architecture'] == kind and r['training']['train_rows'] == maximum and r['split'] == s]) for s in splits]
        axes[1].errorbar(positions, [v['mean'] for v in values], yerr=[v['high'] - v['mean'] for v in values], label=kind, color=color, marker='o', capsize=3)
    axes[1].set(xticks=positions, xticklabels=['Seen', 'Unseen pairs', 'Shift'], ylabel='Next-pattern accuracy', ylim=(0, 1), title='Authored transition shift breaks all predictors')
    axes[1].axhline(1 / 6, ls=':', color='black', lw=1)
    axes[1].legend(fontsize=8)
    fig.savefig(output / '03_negative_controls.png', dpi=160)
    fig.savefig(output / '03_negative_controls.pdf')
    plt.close(fig)


def run(output, seeds, train_n=1200, test_n=400):
    output = Path(output)
    if output.exists() and any(output.iterdir()):
        raise ValueError('Output must be new or empty; prior evidence is not overwritten')
    output.mkdir(parents=True, exist_ok=True)
    streams = output / 'streams'
    streams.mkdir()
    methods = ['utf8', 'bytes', 'characters', 'byte_lm1', 'bpe', 'unigram', 'morphology', 'morphology_dictionary']
    rows, prediction, manifests = [], [], []
    start = time.perf_counter()
    for seed_index, seed in enumerate(seeds):
        print(f'Arabic mechanism study seed {seed}', flush=True)
        data = generate(seed, train_n, max(100, test_n // 2), test_n)
        manifests.append(write_corpus(data, output / 'corpora' / str(seed), seed))
        records = {split: [r['surface'] for r in rr] for split, rr in data.items()}
        bpe_model = None
        for method in methods:
            model, timing = measured_train(records['train'], method)
            if method == 'bpe':
                bpe_model = model
            for split in ['test_seen', 'test_unseen', 'test_shift']:
                rows.append(coding_run(records[split], model, method, seed, split, 'regular', timing, streams, seed_index == 0))
        prediction.extend(prediction_experiment(data, GRAMMAR, bpe_model['merges'], seed))
        destroyed_train = destroy_structure(records['train'], seed + 10)
        destroyed_test = destroy_structure(records['test_seen'], seed + 11)
        for method in methods:
            model, timing = measured_train(destroyed_train, method)
            rows.append(coding_run(destroyed_test, model, method, seed, 'test_seen', 'destroyed', timing, streams, seed_index == 0))
        for condition in ['clitics_removed', 'shuffled_root_positions']:
            grammar = json.loads(json.dumps(GRAMMAR))
            if condition == 'clitics_removed':
                grammar['prefixes'], grammar['suffixes'] = [''], ['']
            else:
                # Frozen incorrect root-to-slot alignment. A globally renamed
                # root inventory would be an invariant relabeling, not a test.
                grammar['patterns'] = [p.translate(str.maketrans('012', '120')) if i % 2 else p.translate(str.maketrans('012', '201')) for i, p in enumerate(grammar['patterns'])]
            model, timing = measured_train(records['train'], 'morphology', grammar)
            for split in ['test_seen', 'test_unseen', 'test_shift']:
                rows.append(coding_run(records[split], model, 'morphology', seed, split, condition, timing, streams, seed_index == 0))
        # Analysis sidecar cost is reported separately: the coded target is
        # surface bytes. Labels are neither silently shared nor 'compressed'.
        annotation = canonical(data['test_unseen'])
        manifests[-1]['analysis_sidecar'] = {'raw_bytes': len(annotation), 'zlib9_bytes': len(zlib.compress(annotation, 9)),
                                            'scope': 'generator labels/provenance; separate target, not hidden decoder side information'}
    summary = summarize(rows)
    source_paths = [Path(__file__)] + sorted((ROOT / 'research' / 'arabic_mdl').glob('*.py'))
    report = {'schema': 1, 'version': 'arabic-mechanism-mdl-v1', 'scope': 'synthetic mechanism study, no human data',
              'seeds': seeds, 'corpus_manifests': manifests, 'coding_rows': rows, 'coding_summary': summary,
              'prediction_rows': prediction, 'source_hashes': {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in source_paths},
              'elapsed_seconds': time.perf_counter() - start,
              'limits': ['No external corpus, independent human review or reference analyzer run.',
                         'NMDL headers use explicit JSON for auditability, not an optimal universal model code. Generic zlib controls compress the complete frame and the raw target separately.',
                         'Supplied morphology grammar is charged but is a stronger structural prior than byte/subword baselines.',
                         'All codecs train on identical surface records; actual model sizes and training compute differ and are reported.',
                         'Total code lengths include transmitted model, grammar, exception inventory, record counts, integrity digest, arithmetic termination and byte padding.',
                         'Unseen-combination test has seen components; domain shift is artificial, not a dialect efficacy test.',
                         'Prediction is next artificial pattern classification, not full language modeling or LLM improvement.',
                         'Predictors share parameter count and dense SGD arithmetic; upstream representation training/feature work differs.',
                         'Seed confidence intervals quantify generator variation, not uncertainty about natural Arabic or learner effects.',
                         'Claim C (learner diagnosis/intervention benefit) is not established by coding or classification.']}
    (output / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    with (output / 'coding.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    plot_report(summary, prediction, output)
    lines = ['# Arabic-script mechanism study', '', 'All results are synthetic. No natural-language or human efficacy claim.', '',
             '| Method | Seen: total bits/byte | Unseen combinations | Artificial shift |', '|---|---:|---:|---:|']
    for method in methods:
        values = [next(r['total_bits_per_byte'] for r in summary if r['condition'] == 'regular' and r['method'] == method and r['split'] == split) for split in ['test_seen', 'test_unseen', 'test_shift']]
        lines.append('| ' + method + ' | ' + ' | '.join(f"{v['mean']:.3f} [{v['low']:.3f}, {v['high']:.3f}]" for v in values) + ' |')
    lines.extend(['', f'Exact reconstruction passed in all {len(rows)} coding runs. Intervals use independent seeds.', '',
                  '## Generic-compression control', '',
                  'These are independent full-stream zlib comparisons, including model serialization and headers. They do not use a supplied test model or claim held-out language-model likelihood.', '',
                  '| Method | Seen: zlib(full frame) bits/byte | Unseen combinations | Shift |', '|---|---:|---:|---:|'])
    for method in methods:
        values = [next(r['whole_frame_zlib_bits_per_byte']['mean'] for r in summary if r['condition'] == 'regular' and r['method'] == method and r['split'] == split) for split in ['test_seen', 'test_unseen', 'test_shift']]
        lines.append('| ' + method + ' | ' + ' | '.join(f'{v:.3f}' for v in values) + ' |')
    generic = [next(r['raw_zlib_bits_per_byte']['mean'] for r in summary if r['condition'] == 'regular' and r['method'] == 'utf8' and r['split'] == split) for split in ['test_seen', 'test_unseen', 'test_shift']]
    lines.append('| raw UTF-8 + zlib | ' + ' | '.join(f'{v:.3f}' for v in generic) + ' |')
    lines.extend(['', '## Prediction', '',
                  '| Architecture | Training rows | Unseen accuracy | Unseen log loss (bits) | Shift accuracy |', '|---|---:|---:|---:|---:|'])
    for size in [120, train_n]:
        for kind in ['factor', 'subword', 'hybrid']:
            selected = [r for r in prediction if r['training']['train_rows'] == size and r['architecture'] == kind]
            unseen = [r for r in selected if r['split'] == 'test_unseen']
            shift = [r for r in selected if r['split'] == 'test_shift']
            lines.append(f"| {kind} | {size} | {statistics.mean(r['accuracy'] for r in unseen):.3f} | {statistics.mean(r['log_loss_bits'] for r in unseen):.3f} | {statistics.mean(r['accuracy'] for r in shift):.3f} |")
    lines += ['', '## Interpretation and limits', ''] + ['- ' + x for x in report['limits']]
    (output / 'REPORT.md').write_text('\n'.join(lines) + '\n')
    print(json.dumps({'output': str(output), 'coding_runs': len(rows), 'prediction_runs': len(prediction), 'all_roundtrips': True, 'elapsed_seconds': report['elapsed_seconds']}), flush=True)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--seeds', default='20261120,20261121,20261122,20261123,20261124')
    parser.add_argument('--train-records', type=int, default=1200)
    parser.add_argument('--test-records', type=int, default=400)
    args = parser.parse_args()
    seeds = [int(x) for x in args.seeds.split(',')]
    if not 1 <= len(seeds) <= 20 or len(set(seeds)) != len(seeds):
        parser.error('one to twenty distinct seeds required')
    run(args.output, seeds, args.train_records, args.test_records)


if __name__ == '__main__':
    main()
