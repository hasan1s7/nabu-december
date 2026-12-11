"""Reproduce the matched human learning progressions. Python 3, standard library.

python replay_zerr.py [path-to-Exp1_lithuanian_chinese_data.csv] > zerr_summary.json
"""
import csv
import hashlib
import io
import json
import random
import statistics
import sys
import urllib.request

SOURCE = 'https://osf.io/download/38u29/'
CHECKSUM = 'b7976ece42a09b05f09b74c821e758af84bbc0d52ce5383ae722040d3048fe93'
LANGS = {'Lithuanian–English': (14, 27, 28, 44), 'Chinese–English': (29, 42, 43, 57)}


def summarize(data):
    if hashlib.sha256(data).hexdigest() != CHECKSUM:
        raise ValueError('Data differ from the verified study release')
    band, names, *rows = csv.reader(io.StringIO(data.decode('utf-8-sig')))
    assert len(rows) == len(set(row[0] for row in rows)) == 119
    assert names[92] == 'Delay_Hours'
    people = []
    for row in rows:
        history = {'delay_hours': round(float(row[92]), 2), 'lists': {}}
        for language, (first, criterion, final, cumulative) in LANGS.items():
            assert band[first] == language.replace('–', '-')
            assert names[first] == 'test_1_correct' and 'final_test' in names[final]
            rounds = int(row[criterion]); score = int(row[final])
            line = [int(x) for x in row[cumulative:cumulative + rounds]]
            assert line == sorted(line) and len(line) == rounds and line[0] == int(row[first]) and line[-1] == 28
            assert 0 <= score <= 28
            history['lists'][language] = {'cumulative_items_recalled_at_least_once': line, 'delayed_correct_out_of_28': score}
        people.append(history)
    by_language = {}
    for language in LANGS:
        blocks = [p['lists'][language] for p in people]
        histories = [b['cumulative_items_recalled_at_least_once'] for b in blocks]
        by_language[language] = {'subjects':len(people), 'trials_per_full_list_test':28 * len(people),
            'initial_correct':sum(h[0] for h in histories), 'reached_all_28_by_criterion':len(people),
            'mean_blocks_to_criterion':round(statistics.mean(map(len, histories)), 2),
            'delayed_correct':sum(b['delayed_correct_out_of_28'] for b in blocks)}
    # Resample a whole participant to preserve within-person, across-language dependencies.
    # Only aggregate results leave the script, alongside the first three observed histories.
    rng = random.Random(4021)
    class_size = 24
    replicas = 10000
    stages = ['round_1_cumulative', 'round_2_cumulative', 'round_4_cumulative', 'round_6_cumulative', 'by_own_criterion_cumulative', 'delayed_test_correct']
    vectors = []
    for person in people:
        paths = [b['cumulative_items_recalled_at_least_once'] for b in person['lists'].values()]
        rounds = [sum(path[min(n, len(path)) - 1] for path in paths) for n in (1, 2, 4, 6)]
        final = sum(b['delayed_correct_out_of_28'] for b in person['lists'].values())
        vectors.append([*rounds, sum(path[-1] for path in paths), final])
    distributions = {stage: [] for stage in stages}
    for _ in range(replicas):
        draw = rng.choices(vectors, k=class_size)
        for stage, scores in zip(stages, zip(*draw)):
            distributions[stage].append(sum(scores) / (class_size * 56))
    summaries = {}
    for stage, values in distributions.items():
        values.sort()
        summaries[stage] = {'mean': round(statistics.mean(values), 4), 'middle_95_percent': [round(values[249], 4), round(values[9749], 4)]}
    delayed = summaries['delayed_test_correct']
    return {'study':'Zerr, Spaventa & McDermott (2021), Study 1', 'source':SOURCE, 'sha256':CHECKSUM,
            'participants':len(people), 'mean_delay_hours': round(statistics.mean(float(row[92]) for row in rows), 2),
            'delay_hours_range':[round(min(float(row[92]) for row in rows),2), round(max(float(row[92]) for row in rows),2)],
            'tasks':by_language, 'observed_first_three_file_order':people[:3],
            'simulation':{'question':'How much would the aggregate delayed score vary across classes of 24 if we sampled only from these 119 returning participants under the same protocol?',
                          'seed':4021,'classes':replicas,'participants_drawn_per_class':class_size,'sampling':'uniform with replacement, matched scores for both lists within each person',
                          'mean_delayed_accuracy': delayed['mean'], 'middle_95_percent_of_simulated_class_means': delayed['middle_95_percent'],
                          'summary_by_stage': summaries, 'stage_definition': 'Fraction of 56 distinct pairs, pooling the 28-item language blocks by matched within-block round number. Completed blocks carry forward the distinct-item count of 28; there was no further test for those items. The delayed stage measures current correct responses on a fresh attempt. Practice rounds are indexed by round number in each separate block, not real simultaneous time.'},
            'interpretation':'Practice totals are cumulative first successes across feedback cycles, not a 28/28 score on one test. A restudy followed criterion. Delayed scores are cued recall under the study rubric. The public table gives counts per round and person, not individual word identities or times of correct responses. The resampling describes this empirical cohort and protocol, not the performance of Nabu users.'}


if __name__ == '__main__':
    if len(sys.argv) == 2:
        with open(sys.argv[1], 'rb') as f:
            data = f.read()
    else:
        with urllib.request.urlopen(SOURCE, timeout=60) as f:
            data = f.read()
    print(json.dumps(summarize(data), indent=2, ensure_ascii=False))
