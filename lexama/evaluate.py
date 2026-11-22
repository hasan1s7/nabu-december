"""Offline comparison harness. Input labels must be independently adjudicated."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import random


def read_rows(path):
    values = [json.loads(line) for line in Path(path).read_text(encoding='utf8').splitlines() if line.strip()]
    ids = [r['id'] for r in values]
    if not values or len(set(ids)) != len(ids):
        raise ValueError('Inputs must be nonempty with unique occurrence IDs')
    return values


def validate(gold, predictions):
    if {r['id'] for r in gold} != {r['id'] for r in predictions}:
        raise ValueError('Prediction IDs must exactly match gold; represent abstention as null')
    for row in gold:
        if row.get('task') not in ('morphology', 'sense') or not row.get('documentId') or not row.get('accepted'):
            raise ValueError('Gold requires task, documentId and a nonempty accepted-label set')
        if not isinstance(row['accepted'], list) or any(not isinstance(x, str) for x in row['accepted']):
            raise ValueError('Accepted labels must be strings')
    for row in predictions:
        if 'answer' not in row or row['answer'] is not None and not isinstance(row['answer'], str):
            raise ValueError('Answer must be a canonical label or null')


def summarize(gold, predictions):
    validate(gold, predictions)
    answers = {r['id']: r['answer'] for r in predictions}
    groups = defaultdict(list)
    for row in gold:
        for group in ['all', 'task:' + row['task'], *['slice:' + s for s in row.get('slices', [])]]:
            groups[group].append(row)
    result = {}
    for group, rows in groups.items():
        answered = sum(answers[r['id']] is not None for r in rows)
        correct = sum(answers[r['id']] in r['accepted'] for r in rows)
        result[group] = {'n': len(rows), 'answered': answered, 'correct': correct,
            'coverage': answered / len(rows), 'accuracyOnAnswered': correct / answered if answered else None,
            'accuracyAll': correct / len(rows), 'errorsIncludingAbstention': len(rows) - correct}
    return result


def compare(gold, system, baseline, draws=2000):
    a, b = summarize(gold, system), summarize(gold, baseline)
    sa, sb = {r['id']: r['answer'] for r in system}, {r['id']: r['answer'] for r in baseline}
    outcomes = {}
    for task in ('morphology', 'sense'):
        rows = [r for r in gold if r['task'] == task]
        if not rows:
            outcomes[task] = {'status': 'not-measured'}
            continue
        grouped = defaultdict(list)
        for r in rows:
            grouped[r['documentId']].append(int(sa[r['id']] in r['accepted']) - int(sb[r['id']] in r['accepted']))
        blocks = list(grouped.values())
        rng = random.Random(71021)
        samples = []
        if len(blocks) >= 2:
            for _ in range(draws):
                chosen = rng.choices(blocks, k=len(blocks))
                samples.append(sum(map(sum, chosen)) / sum(map(len, chosen)))
        samples.sort()
        ci = [samples[int(.025 * draws)], samples[min(draws-1, int(.975 * draws))]] if samples else None
        own = a['task:' + task]['errorsIncludingAbstention']
        other = b['task:' + task]['errorsIncludingAbstention']
        reduction = (other - own) / other if other else None
        outcomes[task] = {'documents': len(blocks), 'relativeErrorReduction': reduction,
            'pairedAccuracyGainCI95': ci, 'bootstrapUnit': 'document',
            'numericalTargetMet': bool(reduction is not None and reduction >= .2 and ci and ci[0] > 0)}
    return {'system': a, 'baseline': b, 'comparison': outcomes,
            'supremacyEstablished': False,
            'boundary': 'Numerical comparisons require independent review, frozen data, matched resources and replication.'}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('gold', type=Path)
    p.add_argument('system', type=Path)
    p.add_argument('baseline', type=Path)
    p.add_argument('--output', required=True, type=Path)
    args = p.parse_args()
    result = compare(read_rows(args.gold), read_rows(args.system), read_rows(args.baseline))
    result['inputs'] = {k: hashlib.sha256(getattr(args, k).read_bytes()).hexdigest() for k in ('gold', 'system', 'baseline')}
    args.output.write_text(json.dumps(result, indent=2) + '\n', encoding='utf8')

if __name__ == '__main__':
    main()
