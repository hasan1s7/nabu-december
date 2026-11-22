"""Seeded authored mechanism corpus; generated strings are not a lexicon.

Arabic-script root strings and template skeletons provide a controlled
root/pattern mechanism. Their Cartesian combinations, clitic combinations and
context transitions are artificial and have not been independently reviewed.
No third-party text, song, speaker recording or learner data is included.
"""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import random

from .codec import render, source_bytes

GRAMMAR = {
    'roots': ['كتب', 'درس', 'فتح', 'عمل', 'علم', 'سمع', 'لعب', 'طلب', 'شرب', 'خرج', 'دخل', 'سكن', 'حمل', 'حفظ', 'جلس', 'فهم'],
    'patterns': ['012', '0ا12', 'م01و2', 'م012', 'ت012', 'ا01ا2'],
    'prefixes': ['', 'و', 'ف', 'ب', 'ال', 'وال'],
    'suffixes': ['', 'ه', 'ها', 'هم'],
}
BOUNDED_EXAMPLES = [
    {'surface': 'مكتوب', 'candidate': {'root': 'كتب', 'pattern': 'م01و2'}, 'gloss': 'written'},
    {'surface': 'مفتوح', 'candidate': {'root': 'فتح', 'pattern': 'م01و2'}, 'gloss': 'open/opened'},
    {'surface': 'كتب', 'candidates': [{'root': 'كتب', 'reading': 'kataba', 'probability': None}, {'root': 'كتب', 'reading': 'kutub', 'probability': None}],
     'note': 'Undiacritized spelling alone does not distinguish the verb from the plural noun; probabilities are not calibrated.'},
]


def pair_partition(root, pattern):
    return 'unseen_combination' if (root + 2 * pattern) % 5 == 0 else 'seen_combination'


def generate(seed=20261120, train_n=1200, dev_n=200, test_n=400):
    if not 1 <= train_n <= 20000 or not 1 <= dev_n <= 10000 or not 1 <= test_n <= 10000:
        raise ValueError('corpus size bound exceeded')
    rng = random.Random(seed)
    grammar = json.loads(json.dumps(GRAMMAR, ensure_ascii=False))
    all_pairs = [(r, p) for r in range(len(grammar['roots'])) for p in range(len(grammar['patterns']))]
    partitions = {s: [v for v in all_pairs if pair_partition(*v) == s] for s in ('seen_combination', 'unseen_combination')}
    result = {}
    for split, size, subset in [('train', train_n, 'seen_combination'), ('dev', dev_n, 'seen_combination'), ('test_seen', test_n, 'seen_combination'), ('test_unseen', test_n, 'unseen_combination'), ('test_shift', test_n, 'unseen_combination')]:
        rows = []
        for i in range(size):
            ri, pi = rng.choice(partitions[subset])
            prefix = rng.choices(grammar['prefixes'], [55, 12, 5, 8, 15, 5])[0]
            suffix = rng.choices(grammar['suffixes'], [75, 12, 9, 4])[0]
            word = render(grammar['roots'][ri], grammar['patterns'][pi], prefix, suffix)
            exception = rng.random() < .05
            if exception:
                # Exact spelling remains raw, including combining marks and
                # out-of-inventory symbols; no normalization is performed.
                word = rng.choice(['مُدرِّس', 'إنترنت', 'قهوة', 'مسؤول', '🙂', 'كتابان'])
            if split == 'test_shift' and rng.random() < .7:
                word = rng.choice(['حَ', 'بـ', 'ما']) + word + rng.choice(['ش', 'ْ', ''])
                exception = True
            rows.append({'source_id': f'synthetic:{seed}:{split}:{i}', 'surface': word, 'root_index': ri,
                         'pattern_index': pi, 'prefix': prefix, 'suffix': suffix, 'exception': exception,
                         'partition': subset, 'independently_reviewed': False})
        result[split] = rows
    return result


def destroy_structure(records, seed):
    """Destroy within-word root/pattern order, retain each word's characters."""
    rng = random.Random(seed)
    out = []
    for word in records:
        chars = list(word)
        rng.shuffle(chars)
        out.append(''.join(chars))
    return out


def write_corpus(data, directory, seed):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    manifest = {'seed': seed, 'schema': 1, 'origin': 'new AI-assisted authored synthetic generator',
                'rights': 'No imported corpus; generated fixtures included for reproduction. Not a redistribution grant for any external corpus.',
                'language_scope': 'Arabic-script mechanism strings; not a natural Arabic corpus or validated dialect sample',
                'register': 'artificial', 'normalization': 'none; exact UTF-8 and combining marks retained',
                'split_unit': 'source record; seen/unseen root-pattern pairs fixed before generation',
                'external_reference_analyzer': 'not executed; CAMeL Tools documented as future independent comparator',
                'human_review': 'none', 'files': {}}
    for split, rows in data.items():
        text = source_bytes([r['surface'] for r in rows])
        (directory / f'{split}.txt').write_bytes(text)
        annotation = ''.join(json.dumps(r, ensure_ascii=False, sort_keys=True) + '\n' for r in rows).encode('utf-8')
        (directory / f'{split}.jsonl').write_bytes(annotation)
        manifest['files'][split] = {'records': len(rows), 'surface_bytes': len(text), 'sha256': hashlib.sha256(text).hexdigest(),
                                    'annotation_sha256': hashlib.sha256(annotation).hexdigest(), 'annotation_bytes': len(annotation)}
    (directory / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    (directory / 'bounded_examples.json').write_text(json.dumps({'review_status': 'AI-authored, not human-reviewed', 'examples': BOUNDED_EXAMPLES}, ensure_ascii=False, indent=2) + '\n')
    return manifest
