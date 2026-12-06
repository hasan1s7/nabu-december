#!/usr/bin/env python3
"""Reproduce the release checks in a clean, local, detached checkout. Never deploys."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('sha', help='Full release SHA supplied by the release lead.')
parser.add_argument('--historical', action='store_true', help='Diagnostic historical replay; never issue a candidate hash.')
parser.add_argument('output', type=Path, help='New directory outside the checkout.')
args = parser.parse_args()
root = Path(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip()).resolve()
suite = Path(__file__).resolve().parent
out = args.output.resolve()
full_sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()

def stop_if(condition, message):
    if condition:
        raise SystemExit(message)

stop_if(Path.cwd() != root, 'Start in the root of the clean checkout.')
stop_if(full_sha != args.sha or not re.fullmatch(r'[0-9a-f]{40}', args.sha), 'HEAD must equal supplied full SHA.')
stop_if(subprocess.run(['git', 'symbolic-ref', '-q', 'HEAD'], stdout=subprocess.DEVNULL).returncode == 0,
        'Use a detached checkout.')
stop_if(subprocess.check_output(['git', 'status', '--porcelain']), 'Working tree includes changes.')
stop_if((root / 'node_modules').exists(), 'Start without node_modules.')
stop_if(out.is_relative_to(root) or out.exists(), 'Choose a new directory outside the checkout.')
out.mkdir(parents=True)
raw = out / 'local-output'
raw.mkdir(mode=0o700)
os.umask(0o077)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def version(command):
    return subprocess.check_output(command, text=True).strip()

env = dict(os.environ, PATH=str(Path(sys.executable).parent) + os.pathsep + os.environ['PATH'])
env.pop('NABU_API_ORIGIN', None)  # Rebuild mobile assets for the local offline configuration.
versions = {'node': version(['node', '-v']), 'npm': version(['npm', '-v']),
            'python': '.'.join(str(n) for n in sys.version_info[:3])}
pins = {'node': 'v24.22.3', 'npm': '11.19.1', 'python': '3.13.5'}
stop_if(versions != pins, f'Runtime mismatch: need {pins}, observed {versions}')
receipt = {
    'testedSHA': full_sha, 'tree': version(['git', 'rev-parse', 'HEAD^{tree}']), 'runtime': versions,
    'lockSHA256': {p: digest(Path(p)) for p in ('package-lock.json', 'requirements-lock.txt')},
    'scope': 'historical' if args.historical else 'candidate-local-software',
    'checks': [], 'snapshotSeeds': [], 'guardFailures': [], 'diagnosticArchiveSHA256': None,
    'localSoftwareQualifiedPackageSHA256': None,
    'excluded': ['CI, extension installation, staging and human outcomes require independent receipts.']
}

def checkpoint():
    (out / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')

def run(name, command):
    log = raw / (name + '.log')
    with log.open('w') as stream:
        result = subprocess.run(command, stdout=stream, stderr=subprocess.STDOUT, env=env)
    recorded_command = ['python' if item == sys.executable else
                        str(item).replace(str(out), '$OUT').replace(str(suite), '$SUITE')
                        for item in command]
    entry = {'name': name, 'argv': recorded_command, 'exitCode': result.returncode}
    if command[:2] == ['node', '--test']:
        log_text = log.read_text(errors='replace')
        for key in ('tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo'):
            match = re.search(r'^(?:#|ℹ) ' + key + r' (\d+)$', log_text, re.M)
            if match:
                entry[key] = int(match[1])
        if (entry.get('tests', 0) < 1 or entry.get('pass') != entry.get('tests')
                or any(entry.get(k) != 0 for k in ('fail', 'skipped', 'cancelled', 'todo'))):
            receipt['guardFailures'].append(name + ': incomplete executed-test accounting')
    receipt['checks'].append(entry)
    checkpoint()
    print(name, 'exit', result.returncode, flush=True)
    return result.returncode == 0

run('npm-ci', ['npm', 'ci', '--no-audit', '--no-fund'])
run('production-build', ['npm', 'run', 'build'])
run('pages-build-local-only', [sys.executable, 'tools/build_pages.py'])
run('mobile-prepare-local-only', ['npm', 'run', 'mobile:prepare'])
run('root-mirror', ['cmp', 'index.html', 'public/index.html'])
for seed in ['20261123', '20261204']:
    dest = raw / seed
    ok = run('snapshots-' + seed, ['node', 'tools/beta_stress.mjs', '--mode', 'full', '--seed', seed,
                                    '--output', str(dest)])
    results_path = dest / 'RESULTS.json'
    if results_path.is_file():
        results = json.loads(results_path.read_text())
        counts = {'matrix': 0, 'daily': 0, 'matrixSnapshots': 0, 'dailyContinuitySnapshots': 0}
        case_failures = 0
        with gzip.open(dest / 'cases.jsonl.gz', 'rt') as source:
            for line in source:
                case = json.loads(line)
                kind = case['kind']
                counts[kind] += 1
                if kind == 'matrix':
                    counts['matrixSnapshots'] += len(case['checkpoints'])
                elif kind == 'daily':
                    counts['dailyContinuitySnapshots'] += len(case['days'])
                case_failures += int(case.get('status') != 'pass')
        coverage = results['coverage']
        actual_sha = digest(dest / 'cases.jsonl.gz')
        case_rows = counts['matrix'] + counts['daily']
        if not (
                results.get('status') == 'pass' and coverage.get('allRegistryLanguages') is True
                and counts['matrix'] == coverage['matrixHistories'] and counts['daily'] == coverage['dailyContinuityHistories']
                and counts['matrixSnapshots'] == coverage['matrixSnapshots'] > 0
                and counts['dailyContinuitySnapshots'] == coverage['dailyContinuitySnapshots'] > 0
                and counts['matrixSnapshots'] + counts['dailyContinuitySnapshots'] == coverage['primarySnapshotCount']
                and case_rows == results['artifacts']['cases']['rows'] and not case_failures and results['results']['failedCases'] == 0
                and results['artifacts']['cases']['sha256'] == actual_sha):
            receipt['guardFailures'].append(seed + ': snapshot summary disagrees with cases or has failures')
        receipt['snapshotSeeds'].append({
            'seed': int(seed), 'exitZero': ok, 'coverage': results['coverage'],
            'failedCases': results['results']['failedCases'], 'resultsSHA256': digest(results_path),
            'casesSHA256': actual_sha, 'rows': case_rows, 'countsFromCases': counts
        })
        checkpoint()
run('focused-model', ['node', '--test', 'tests/beta-program.test.mjs', 'tests/progress-truth-gate.test.mjs',
                       'tests/learner-observations.test.mjs', 'tests/next-step-evidence.test.mjs'])
run('focused-platform', ['node', '--test', 'tests/mobile-bundle-freshness.test.mjs',
                          'tests/release-platform-closure.test.mjs', 'tests/links-mobile.test.mjs'])
run('native-jsdom', ['node', '--test', 'tests/native-capture.test.mjs'])
run('learner-contract', ['node', '--test', str(suite / 'learner-contract.test.mjs')])
run('mutation-controls', [sys.executable, str(suite / 'check-controls.py')])
built = run('extension-build', ['npm', 'run', 'build:extension'])
checked = run('extension-check', [sys.executable, 'tools/build_circuit_extension.py', '--check'])
if built and checked:
    archive = out / 'Nabu-Chrome.zip'
    if run('extension-container', [sys.executable, str(suite / 'package-extension.py'), str(archive)]):
        receipt['diagnosticArchiveSHA256'] = digest(archive)
if len(receipt['snapshotSeeds']) != 2:
    receipt['guardFailures'].append('Missing one or more seed results')
status = subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=all'], text=True)
receipt['workingTreeChangesAfterBuild'] = status.splitlines()
if status:
    receipt['guardFailures'].append('Generated changes or unexpected untracked files in product checkout')
ok = not (receipt['guardFailures'] or any(c['exitCode'] for c in receipt['checks']))
ok = ok and receipt['diagnosticArchiveSHA256'] is not None
if ok and not args.historical and full_sha != 'dca98f40766b02bb4693c819cdb9f9f54e214b53':
    receipt['localSoftwareQualifiedPackageSHA256'] = receipt['diagnosticArchiveSHA256']
receipt['localSoftwareStatus'] = 'PASS' if ok else 'FAIL'
checkpoint()
sys.exit(0 if ok else 1)
