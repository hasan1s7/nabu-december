#!/usr/bin/env python3
"""Run Nabu's release gates and bind their evidence to the actual source bytes.

Disposable software fixtures only. No production, provider, browser-installation,
store, human-learning or elapsed-retention claim is made by a successful run.
Build generated assets before invoking this verifier; it does not repair inputs.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED = ('docs/', 'artifacts/', 'test-results/')


def source_manifest(root=ROOT):
    """Include new source files too; evidence files do not hash themselves."""
    names = subprocess.check_output(
        ['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=root
    ).decode().split('\0')
    result = {}
    for name in sorted(set(names)):
        p = root / name
        if not name or name.startswith(EXCLUDED) or not p.is_file():
            continue
        result[name] = hashlib.sha256(p.read_bytes()).hexdigest()
    encoded = json.dumps(result, sort_keys=True, separators=(',', ':')).encode()
    return {'sha256': hashlib.sha256(encoded).hexdigest(), 'files': result}


def parse_test_totals(kind, text):
    if kind in ('javascript', 'dom'):
        values = {}
        for key, pattern in [('passed', r'^(?:#|ℹ) pass (\d+)\s*$'),
                             ('failed', r'^(?:#|ℹ) fail (\d+)\s*$'),
                             ('skipped', r'^(?:#|ℹ) skipped (\d+)\s*$')]:
            matches = re.findall(pattern, text, re.M)
            if len(matches) != 1:
                return None
            values[key] = int(matches[0])
        for key in ('cancelled', 'todo'):
            matches = re.findall(r'^(?:#|ℹ) ' + key + r' (\d+)\s*$', text, re.M)
            if len(matches) > 1:
                return None
            values[key] = int(matches[0]) if matches else 0
        values['unverified'] = values['skipped'] + values['cancelled'] + values['todo']
        return values
    if kind == 'python':
        summaries = [line for line in text.splitlines()
                     if re.search(r'\d+ passed(?:,| in |\s*=)', line)]
        if len(summaries) != 1:
            return None
        line = summaries[0]
        def count(label):
            match = re.search(r'(\d+) ' + label + r'\b', line)
            return int(match[1]) if match else 0
        values = {key: count(key) for key in ('passed','failed','skipped','deselected','xfailed','xpassed')}
        values['unverified'] = sum(values[k] for k in ('skipped','deselected','xfailed','xpassed'))
        return values
    return None


def run_gate(name, command, directory, timeout, *, root=ROOT):
    log = directory / (name + '.log')
    began = time.monotonic()
    timed_out = False
    environment = os.environ.copy()
    # A caller's local filter must not silently narrow the required full suite.
    environment.pop('PYTEST_ADDOPTS', None)
    environment.update(NO_COLOR='1', FORCE_COLOR='0')
    with log.open('wb') as stream:
        process = subprocess.Popen(command, cwd=root, stdout=stream,
                                   stderr=subprocess.STDOUT, start_new_session=True, env=environment)
        try:
            code = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
            code = 124
    data = log.read_bytes()
    counts = parse_test_totals(name, data.decode('utf-8', errors='replace'))
    required_counts = name in ('javascript', 'dom', 'python')
    passed = code == 0 and not timed_out and (
        not required_counts or counts is not None and counts['passed'] > 0
        and counts['failed'] == 0 and counts['unverified'] == 0)
    return {'id': name, 'command': command, 'exitCode': code,
            'status': 'passed' if passed else 'failed', 'timedOut': timed_out,
            'elapsedSeconds': round(time.monotonic() - began, 3),
            'counts': counts, 'log': log.name,
            'logSha256': hashlib.sha256(data).hexdigest()}


def final_status(gates, before, after):
    return 'passed' if gates and before == after and all(g['status'] == 'passed' for g in gates) else 'failed'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--python', default=sys.executable)
    parser.add_argument('--timeout', type=int, default=1200,
                        help='Maximum seconds per gate, default 1200.')
    args = parser.parse_args()
    if args.timeout < 1 or args.timeout > 3600:
        parser.error('Timeout must be between 1 and 3600 seconds.')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if (output / 'results.json').exists():
        parser.error('Choose a new result directory; previous evidence is not overwritten.')
    before = source_manifest()
    commands = [
        ('javascript', ['npm', 'test']),
        ('dom', ['npm', 'run', 'test:dom']),
        ('python', [args.python, '-m', 'pytest', '-q']),
        ('extension_assets', [args.python, 'tools/build_circuit_extension.py', '--check']),
        ('packaged_runtime', [args.python, 'tools/check_packaged_runtime.py', '--output', str(output / 'packaged-runtime.json')]),
        ('baseline_http', [args.python, 'tools/day_one_acceptance.py', '--output', str(output / 'baseline.json')]),
        ('recovery', [args.python, 'tools/day_four_recovery.py', '--output', str(output / 'recovery.json')]),
        ('beta_matrix', ['node', 'tools/beta_stress.mjs', '--mode', 'full', '--output', str(output / 'beta')]),
    ]
    gates = []
    for name, command in commands:
        print('Running ' + name, flush=True)
        result = run_gate(name, command, output, args.timeout)
        gates.append(result)
        print(name + ': ' + result['status'], flush=True)
    after = source_manifest()
    report = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'sourceHeadAtRun': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
        'sourceManifest': before, 'sourceUnchangedDuringRun': before == after,
        'environment': {'python': platform.python_version(), 'platform': platform.platform(),
                        'node': subprocess.check_output(['node', '--version'], text=True).strip()},
        'gates': gates, 'softwareStatus': final_status(gates, before, after),
        'humanEvidence': False, 'installedClientEvidence': False,
        'externalReleaseGatesClosed': False,
        'boundary': 'Executed software checks on synthetic fixtures. Platform, mode, hosted configuration and human acceptance are separate gates.'
    }
    (output / 'results.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({'softwareStatus': report['softwareStatus'],
                      'output': str(output / 'results.json'),
                      'sourceUnchangedDuringRun': before == after}), flush=True)
    return 0 if report['softwareStatus'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
