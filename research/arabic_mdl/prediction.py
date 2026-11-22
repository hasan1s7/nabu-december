"""Equal-sized shallow predictors on an authored morphology transition task.

This is NOT a language-model benchmark. The target is the next artificial
pattern label. All architectures receive identical raw examples and target
labels, have the same parameter count, SGD schedule and dense arithmetic work.
The explicit model additionally uses the supplied charged grammar; its upstream
feature-extraction cost is reported separately, not disguised as matched compute.
"""
from __future__ import annotations
import hashlib
import math
import random
import time
import numpy as np

from .codec import analyses, bpe_segment


def bucket(value, size):
    return int.from_bytes(hashlib.sha256(value.encode()).digest()[:4], 'big') % size


def make_features(rows, grammar, rules, kind, dimensions=64, seed=1, shift=False):
    rng = random.Random(seed)
    x = np.zeros((len(rows), dimensions + 1))
    y = np.empty(len(rows), dtype=int)
    nclasses = len(grammar['patterns'])
    unresolved = 0
    start = time.perf_counter()
    for i, row in enumerate(rows):
        context = rng.randrange(3)
        pattern = row['pattern_index']
        target = (pattern + context + (2 if shift else 0)) % nclasses
        if rng.random() < .10:
            target = rng.randrange(nclasses)
        y[i] = target
        x[i, -1] = 1.0
        raw = row['surface'].encode('utf-8')
        factors = analyses(row['surface'], grammar)
        unresolved += not factors
        terms = []
        if kind in ('factor', 'hybrid'):
            if factors:
                # Uniform alternative analyses rather than a gold generator
                # label. Targets and hidden root/pattern indices are not inputs.
                for r, p, a, z in factors:
                    terms.append((f'p:{p}:ctx:{context}', 1 / len(factors)))
                    terms.append((f'r:{r}:ctx:{context}', .2 / len(factors)))
            else:
                terms.append((f'unresolved:ctx:{context}', 1.0))
        if kind in ('subword', 'hybrid'):
            pieces = bpe_segment(raw, rules)
            terms.extend((f'b:{token}:ctx:{context}', 1 / max(1, math.sqrt(len(pieces)))) for token in pieces)
        terms.append((f'context:{context}', .25))
        for term, weight in terms:
            if kind == 'hybrid':
                index = bucket(term, dimensions // 2) + (dimensions // 2 if term.startswith('b:') else 0)
            else:
                index = bucket(term, dimensions)
            x[i, index] += weight
    return x, y, {'feature_seconds': time.perf_counter() - start, 'unresolved': unresolved}


def probabilities(x, weights):
    logits = x @ weights
    logits -= logits.max(axis=1, keepdims=True)
    p = np.exp(logits)
    return p / p.sum(axis=1, keepdims=True)


def fit(x, y, nclasses, epochs=60):
    weights = np.zeros((x.shape[1], nclasses))
    targets = np.eye(nclasses)[y]
    start = time.perf_counter()
    for _ in range(epochs):
        p = probabilities(x, weights)
        weights -= .8 * (x.T @ (p - targets) / len(x) + .0001 * weights)
    return weights, {'training_seconds': time.perf_counter() - start, 'parameters': weights.size,
                     'model_bytes': weights.nbytes, 'dense_training_flops_estimate': epochs * (4 * len(x) * x.shape[1] * nclasses + 8 * len(x) * nclasses),
                     'flop_definition': 'multiply+add count estimate plus softmax scalar operations, excludes feature extraction and transcendental implementation details',
                     'epochs': epochs, 'train_rows': len(x)}


def metrics(x, y, weights):
    start = time.perf_counter()
    p = probabilities(x, weights)
    prediction = p.argmax(axis=1)
    confidence = p.max(axis=1)
    good = prediction == y
    ece = 0.0
    for b in range(10):
        mask = (confidence >= b / 10) & (confidence < (b + 1) / 10 if b < 9 else confidence <= 1)
        if mask.any():
            ece += float(mask.mean() * abs(good[mask].mean() - confidence[mask].mean()))
    return {'log_loss_bits': float(-np.log2(np.maximum(p[np.arange(len(y)), y], 1e-15)).mean()),
            'brier_multiclass': float(((p - np.eye(p.shape[1])[y]) ** 2).sum(axis=1).mean()),
            'accuracy': float(good.mean()), 'ece10': ece, 'inference_seconds': time.perf_counter() - start,
            'dense_inference_flops_estimate': 2 * len(x) * x.shape[1] * p.shape[1] + 8 * len(x) * p.shape[1]}


def experiment(data, grammar, bpe_rules, seed):
    out = []
    for n in [120, len(data['train'])]:
        for kind in ('factor', 'subword', 'hybrid'):
            x, y, feature = make_features(data['train'][:n], grammar, bpe_rules, kind, seed=seed + 300)
            weights, training = fit(x, y, len(grammar['patterns']))
            for split in ['test_seen', 'test_unseen', 'test_shift']:
                tx, ty, test_feature = make_features(data[split], grammar, bpe_rules, kind, seed=seed + 400, shift=split == 'test_shift')
                out.append({'seed': seed, 'architecture': kind, 'split': split, 'training': training,
                            'train_features': feature, 'test_features': test_feature, **metrics(tx, ty, weights)})
    return out
