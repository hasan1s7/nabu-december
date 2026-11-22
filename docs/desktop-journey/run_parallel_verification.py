#!/usr/bin/env python3
"""Run the eight existing release gates concurrently, preserving their checks.

This evidence coordinator reuses tools.release_verify.run_gate, including its
timeouts and zero-skip test-total requirements. It does not weaken or replace a
gate. Evidence stays outside the executable inventory and is hashed separately.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import argparse
import hashlib
import json
from pathlib import Path
import platform
import subprocess
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--root', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--python', required=True)
parser.add_argument('--jobs', type=int, choices=range(1, 4), default=3)
args = parser.parse_args()
root, output = args.root.resolve(), args.output.resolve()
output.mkdir(parents=True, exist_ok=True)
if (output/'results.json').exists():
    parser.error('Use a new output directory; previous results are retained.')
sys.path.insert(0, str(root))
from tools.release_verify import source_manifest, run_gate, final_status
from build_identity import runtime_identity

runner_sha256 = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
before, identity = source_manifest(root), runtime_identity(root)
assert identity['integrityStatus'] == 'matched', 'Generate the matching source identity first.'
head = subprocess.check_output(['git','rev-parse','HEAD'], cwd=root, text=True).strip()
commands = [
    ('javascript', ['npm', 'test']),
    ('dom', ['npm', 'run', 'test:dom']),
    ('python', [args.python, '-m', 'pytest', '-q']),
    ('extension_assets', [args.python, 'tools/build_circuit_extension.py', '--check']),
    ('packaged_runtime', [args.python, 'tools/check_packaged_runtime.py', '--output', str(output/'packaged-runtime.json')]),
    ('baseline_http', [args.python, 'tools/day_one_acceptance.py', '--output', str(output/'baseline.json')]),
    ('recovery', [args.python, 'tools/day_four_recovery.py', '--output', str(output/'recovery.json')]),
    ('beta_matrix', ['node', 'tools/beta_stress.mjs', '--mode', 'full', '--output', str(output/'beta')]),
]
results = {}
with ThreadPoolExecutor(max_workers=args.jobs) as pool:
    futures = {pool.submit(run_gate, name, command, output, 1200, root=root):(name,command)
               for name,command in commands}
    for future in as_completed(futures):
        name, command = futures[future]
        try:
            results[name] = future.result()
        except Exception as error:
            results[name] = {'id':name, 'command':command, 'status':'failed', 'runnerError':str(error)}
        print(name+': '+results[name]['status'], flush=True)
after, observed = source_manifest(root), runtime_identity(root)
gates = [results[name] for name,_ in commands]
status = final_status(gates, before, after)
head_after = subprocess.check_output(['git','rev-parse','HEAD'], cwd=root, text=True).strip()
runner_after = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
if head_after != head or observed['integrityStatus'] != 'matched' or observed['sourceFingerprint'] != identity['sourceFingerprint'] or runner_after != runner_sha256:
    status = 'failed'
report = {
    'schemaVersion':1, 'generatedAt':datetime.now(timezone.utc).isoformat(),
    'sourceHeadAtRun':head, 'sourceHeadAfterRun':head_after, 'candidateIdentity':identity,
    'sourceManifest':before, 'sourceUnchangedDuringRun':before == after,
    'sourceIdentityAfterRun':observed,
    'environment':{'python':platform.python_version(), 'platform':platform.platform(),
                   'node':subprocess.check_output(['node','--version'], text=True).strip()},
    'runner':{'path':'docs/desktop-journey/run_parallel_verification.py',
              'sha256':runner_sha256, 'unchangedDuringRun':runner_after == runner_sha256,
              'maxConcurrentGates':args.jobs, 'gateImplementation':'tools/release_verify.py',
              'gateImplementationSha256':hashlib.sha256((root/'tools/release_verify.py').read_bytes()).hexdigest()},
    'gates':gates, 'softwareStatus':status, 'humanEvidence':False,
    'installedClientEvidence':False, 'externalReleaseGatesClosed':False,
    'boundary':'Same eight complete software gates on exact unchanged candidate bytes; synthetic fixtures. No browser, Windows, provider, human or release acceptance.',
}
(output/'results.json').write_text(json.dumps(report, indent=2)+'\n')
print(json.dumps({'softwareStatus':status,'sourceUnchangedDuringRun':before == after,
                  'output':str(output/'results.json')}), flush=True)
raise SystemExit(0 if status == 'passed' else 1)
