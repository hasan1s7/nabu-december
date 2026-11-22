"""Rejected package bytes must leave a failed receipt before any app starts."""
import json
from pathlib import Path
import subprocess
import sys
import zipfile

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize('kind', ['malformed', 'unsafe-path', 'identity-mismatch'])
def test_rejected_delivery_retains_failure_receipt(tmp_path, kind):
    archive, bundle, output = tmp_path/'candidate.zip', tmp_path/'candidate.bundle', tmp_path/'results'
    bundle.write_bytes(b'never opened: artifact rejected before history reconstruction')
    if kind == 'malformed':
        archive.write_bytes(b'not a zip')
    else:
        with zipfile.ZipFile(archive, 'w') as package:
            if kind == 'unsafe-path':
                package.writestr('../unexpected.txt', 'must not be extracted')
            else:
                package.writestr('Nabu/BUILD_MANIFEST.json', json.dumps({'sourceCommit':'one'}))
                package.writestr('DELIVERY_CONTENTS.json', json.dumps({'sourceCommit':'different'}))
    process = subprocess.run([sys.executable, str(ROOT/'tools/verify_desktop_package.py'),
                              '--archive', str(archive), '--bundle', str(bundle),
                              '--output', str(output)], capture_output=True, text=True, timeout=20)
    assert process.returncode != 0
    receipt = json.loads((output/'results.json').read_text())
    assert receipt['status'] == 'failed'
    assert 'failure' in receipt
    assert not receipt.get('commands')
    assert receipt['desktopAlphaAccepted'] is False
    assert receipt['browserAcceptance'] is False
    assert receipt['nativeWindowsAcceptance'] is False
    assert receipt['disposableInstallationRemoved'] is True
    assert receipt['packageUnchangedDuringVerification'] is True
    assert receipt['standaloneBundleUnchangedDuringVerification'] is True
    assert not (tmp_path/'unexpected.txt').exists()
