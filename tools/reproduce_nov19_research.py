#!/usr/bin/env python3
"""Re-run the exact recovered November 19 programs and compare archived JSON.

No definitions are changed. Runtime/environment metadata and rendered figure
bytes are not required to match; the three declared numerical objects are.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'research' / 'arabic_mdl' / 'original'
SCRIPTS = [
    ('Nabu_Root_Decision_Experiments.py', '78a6808b1a2d29fcbd18d16af21e2a1e9ecb10dc6b31098ac1bced18abfeecf8', '--output', 'root', 'new_root_codec_and_fair_delay', 'root_decision_results.json'),
    ('Nabu_Exact_Delayed_Choice.py', 'd5516a06aecf572e0aa00bc90cc4c5194ea77a698dc0774edc250de11e5adf1d', '--output-dir', 'exact', 'recovered_exact_information_example', 'results.json'),
    ('Nabu_Media_Timing_Simulation.py', '76e2c6f878ccc7e86a1df0a2dab8a30a4e64815e1e896c293231a68eb16a5993', '--output', 'timing', 'media_simulation_summary', 'summary.json'),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists() and any(output.iterdir()):
        parser.error('use a new or empty output directory; old evidence is not overwritten')
    output.mkdir(parents=True, exist_ok=True)
    archived = json.loads((SOURCE / 'Nabu_Research_Results.json').read_text())
    results = []
    for name, expected_hash, option, directory, key, result_file in SCRIPTS:
        path = SOURCE / name
        actual_hash = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual_hash != expected_hash:
            raise RuntimeError(f'Original script changed: {name}')
        command = [sys.executable, str(path), option, str(output / directory)]
        print(f'Reproducing {name}', flush=True)
        run = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=1800)
        (output / f'{directory}.log').write_text(run.stdout + run.stderr)
        if run.returncode:
            raise RuntimeError(f'{name} failed; inspect {directory}.log')
        observed = json.loads((output / directory / result_file).read_text())
        same = observed == archived[key]
        results.append({'script': name, 'sha256': actual_hash, 'command': command, 'exit_code': run.returncode,
                        'archived_key': key, 'equal_parsed_json': same})
        if not same:
            raise RuntimeError(f'Numerical reproduction mismatch: {name}')
    report = {'status': 'passed', 'comparisons': results, 'scope': 'Archived exact numerical objects; not human evidence or figure byte identity'}
    (output / 'REPRODUCTION.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
