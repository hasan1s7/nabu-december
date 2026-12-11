"""Reproduce OMNI cohort summaries. Run with Python 3 (no dependencies).

python replay_omni.py [path-to-original.csv] > omni_summary.json
Without a path, downloads the pinned public CSV and verifies its SHA-256.
"""
import collections
import csv
import hashlib
import io
import json
import random
import statistics
import sys
import urllib.request

SOURCE = 'https://raw.githubusercontent.com/NYUCCL/omni_releases/78d86bea97dac1feff7b66d86a0e1de4172bebca/data_release_1/omni_behav_data_release_April-2-2018.csv'
CHECKSUM = '51e1aa4c48b4a26f35642a0aebdc624ce1148ea2366df82878dae5a0ceca36b4'
GROUPS = {'A': 'Immediate', 'C': '24 hours', 'E': '48 hours (one participant)', 'F': '72 hours', 'PRISMAF': '72 hours (scanner study)', 'H': '7 days'}
SEED = 61402
BOOTSTRAPS = 10000


def bootstrap_interval(scores):
    """95% percentile interval for mean list score; resample participants, not trials."""
    if len(scores) < 2:
        return None
    rng = random.Random(SEED)
    means = sorted(sum(rng.choices(scores, k=len(scores))) / (45 * len(scores)) for _ in range(BOOTSTRAPS))
    return [round(means[index], 4) for index in (249, 9749)]


def summarize(data):
    digest = hashlib.sha256(data).hexdigest()
    if digest != CHECKSUM:
        raise ValueError('Data differ from the pinned public release')
    rows = list(csv.DictReader(io.StringIO(data.decode())))
    assert all(r['recall_accuracy'] in ('0', '1') for r in rows)
    people = collections.defaultdict(list)
    for r in rows:
        people[r['participant_id']].append(r)
    assert len(people) == 190 and len(rows) == 8550
    assert all(len(set(r['lith_word_studied'] for r in person)) == len(person) == 45 for person in people.values())
    assert all(len(set(r['delay_group'] for r in person)) == 1 for person in people.values())
    conditions = []
    for code, name in GROUPS.items():
        group = [p for p in people.values() if p[0]['delay_group'] == code]
        trials = [r for p in group for r in p]
        list_scores = [sum(int(r['recall_accuracy']) for r in p) for p in group]
        histogram = dict(sorted(collections.Counter(list_scores).items()))
        conditions.append({
            'code': code, 'label': name, 'participants': len(group), 'trials': len(trials),
            'correct': sum(list_scores), 'proportion_correct': round(sum(list_scores) / len(trials), 4),
            'cluster_bootstrap_95': bootstrap_interval(list_scores),
            'participant_score_histogram_out_of_45': histogram,
            'median_hours_from_fifth_study_to_test': round(statistics.median((int(r['recall_start']) - int(r['study5_start'])) / 3600 for r in trials), 2),
        })
    # Illustration only. Fixed participant and words highlight equal confidence, unequal results.
    selected = []
    for r in people['F3']:
        if r['lith_word_studied'] not in ('bugnas', 'kreida'):
            continue
        first = int(r['study1_start'])
        selected.append({
            'cue_as_stored': r['lith_word_studied'], 'expected': r['eng_word_studied'],
            'study_minutes_since_first_per_item': [round((int(r[f'study{i}_start']) - first) / 60, 2) for i in range(1, 6)],
            'confidence_minutes_since_first_per_item': round((int(r['jol_start']) - first) / 60, 2),
            'confidence_out_of_100': int(r['jol_value']),
            'test_hours_after_fifth_study': round((int(r['recall_start']) - int(r['study5_start'])) / 3600, 2),
            'test_hours_after_judgment_start': round((int(r['recall_start']) - int(r['jol_start'])) / 3600, 2),
            'typed_response': r['eng_word_response'], 'source_score': int(r['recall_accuracy']),
        })
    return {
        'source': SOURCE, 'sha256': digest,
        'protocol': 'OMNI 2018 public release. Five visual presentations per Lithuanian–English pair, judgment of learning, then one typed English response to a Lithuanian cue per person and word. The analysis preserves original scoring and ASCII source spellings.',
        'participants': len(people), 'pairs': 45, 'trials': len(rows), 'correct': sum(int(r['recall_accuracy']) for r in rows),
        'cohorts': conditions,
        'inference': 'Delay is between participants. Selecting scores from these histograms samples real observed list scores. Switching delay cohorts does not reconstruct any individual’s forgetting. Scanner condition kept separate, one-person cohort has no interval. Uncertainty intervals resample participants with the 45 words fixed; no inference to new words or languages.',
        'resampling': {'unit': 'participant', 'replicates': BOOTSTRAPS, 'seed': SEED, 'interval': '2.5th and 97.5th percentile order statistics (indices 249 and 9749)'},
        'illustration': {'cohort': 'F', 'list_score': sum(int(r['recall_accuracy']) for r in people['F3']), 'list_size':45, 'selection': 'Two deliberately selected items from one observed participant to illustrate the limits of equal confidence; not frequency estimates.', 'items': selected},
    }


if __name__ == '__main__':
    if len(sys.argv) == 2:
        with open(sys.argv[1], 'rb') as stream:
            data = stream.read()
    else:
        with urllib.request.urlopen(SOURCE, timeout=60) as stream:
            data = stream.read()
    print(json.dumps(summarize(data), indent=2, ensure_ascii=False))
