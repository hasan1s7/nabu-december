"""Run the real contract, then change one expectation per guard in a disposable copy."""
from pathlib import Path
import re
import subprocess
import tempfile

source = Path(__file__).with_name('learner-contract.test.mjs')
baseline = source.read_text()
checks = [
    ('empty', 'empty.observations.length, 0', 'empty.observations.length, 1', 1),
    ('save/help', 'projected.observations.length, 0', 'projected.observations.length, 1', 1),
    ('assistance', 'helped.summary.unaided, 0', 'helped.summary.unaided, 1', 2),
    ('skill dimensions', 'projection.targets.length, 3', 'projection.targets.length, 1', 1),
    ('source version', 'progressFor(revised, [saved]).saved.length, 0', 'progressFor(revised, [saved]).saved.length, 1', 1)
]
passed = subprocess.run(['node', '--test', str(source)], check=False)
if passed.returncode:
    raise SystemExit(passed.returncode)
with tempfile.TemporaryDirectory() as temp:
    mutant = Path(temp, 'wrong-expectation.test.mjs')
    for name, search, replacement, expected_failures in checks:
        if baseline.count(search) != 1:
            raise SystemExit(f'{name}: substitution is ambiguous')
        mutant.write_text(baseline.replace(search, replacement))
        run = subprocess.run(['node', '--test', '--test-reporter=tap', str(mutant)], capture_output=True, text=True)
        if run.returncode != 1 or not re.search(rf'^# fail {expected_failures}$', run.stdout, re.M):
            raise SystemExit(f'{name}: unexpected exit code or failure count')
        if run.stdout.count("code: 'ERR_ASSERTION'") != expected_failures:
            raise SystemExit(f'{name}: failed for a different reason')
        print(f'{name}: exit 1, {expected_failures} intended assertion failure(s)')
