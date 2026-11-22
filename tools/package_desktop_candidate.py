#!/usr/bin/env python3
"""Assemble one committed, unaccepted desktop candidate and its full history.

Artifact checks are recorded later against the actual bytes. Assembly does not
promote a candidate, infer platform acceptance, or contact a Git remote.
"""
from datetime import datetime, timezone
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_identity import runtime_identity


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    identity = runtime_identity(ROOT)
    if identity['integrityStatus'] != 'matched' or identity['releaseAccepted']:
        parser.error('This assembler requires a matching, explicitly unaccepted candidate identity.')
    if git('status', '--porcelain'):
        parser.error('Commit the complete delivery before packaging; no dirty archive is delivered.')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    prefix = 'Nabu-Desktop-Journey'
    suffix = identity['sourceCommit'][:12]
    archive = output / f'{prefix}-{suffix}.zip'
    bundle = output / f'{prefix}-{suffix}.bundle'
    record = output / f'{prefix}-Release-Record.md'
    receipt_path = output / f'{prefix}-DELIVERY.json'
    checksums = output / f'{prefix}-SHA256SUMS.txt'
    if any(p.exists() for p in (archive, bundle, record, receipt_path, checksums)):
        parser.error('Choose a fresh output folder; previous delivered artifacts are never replaced.')
    commit, branch = git('rev-parse', 'HEAD'), git('branch', '--show-current')
    subprocess.run(['git', 'bundle', 'create', str(bundle), '--all'], cwd=ROOT, check=True)
    verified = subprocess.run(['git', 'bundle', 'verify', str(bundle)], cwd=ROOT,
                              capture_output=True, text=True)
    if verified.returncode:
        raise RuntimeError('Full-history bundle verification failed: ' + verified.stderr)
    subprocess.run(['git', 'archive', '--format=zip', '--prefix=Nabu/',
                    '--output=' + str(archive), commit], cwd=ROOT, check=True)
    contents = {
        'schemaVersion': 1, 'createdAt': datetime.now(timezone.utc).isoformat(),
        'applicationDirectory': 'Nabu', 'recoveryBundle': 'Source-History.bundle',
        'standaloneRecoveryBundle': bundle.name,
        'sourceCommit': identity['sourceCommit'], 'deliveryCommit': commit, 'branch': branch,
        'buildId': identity['buildId'], 'sourceFingerprint': identity['sourceFingerprint'],
        'applicationVersion': identity['applicationVersion'], 'targetRelease': identity['targetRelease'],
        'bundleSha256': digest(bundle), 'bundleSizeBytes': bundle.stat().st_size,
        'historyCommitCount': int(git('rev-list', '--all', '--count')),
        'desktopAlphaAccepted': False, 'nativeWindowsAcceptance': False,
        'realBrowserAcceptance': False, 'releaseAcceptanceFreeze': False,
        'note': 'The adjacent delivery receipt records actual extraction and recovery checks. Assembly is not release acceptance.',
    }
    with zipfile.ZipFile(archive, 'a', compression=zipfile.ZIP_STORED) as package:
        package.write(bundle, 'Source-History.bundle')
        package.writestr('DELIVERY_CONTENTS.json', json.dumps(contents, indent=2) + '\n')
        package.writestr('START-HERE.txt',
            'NABU DESKTOP JOURNEY CANDIDATE — NOT ACCEPTED\n\n'
            'Open the Nabu folder and read CURRENT_RELEASE.md.\n'
            'Windows launcher: Nabu/Start-Nabu.cmd (Python 3.11+; initial setup needs internet).\n'
            'Keep the external DELIVERY.json and SHA256SUMS.txt beside this ZIP.\n'
            'Source-History.bundle is complete Git history; the separately supplied bundle is identical.\n'
            'Application label remains 1.18.0; target 1.18.1 Desktop Alpha is not accepted.\n')
    shutil.copy2(ROOT / 'CURRENT_RELEASE.md', record)
    receipt = {
        **contents, 'package': archive.name, 'packageSizeBytes': archive.stat().st_size,
        'packageSha256': digest(archive), 'releaseRecord': record.name,
        'releaseRecordSha256': digest(record), 'bundleVerifiedSelfContained': True,
        'artifactStatus': 'assembled-awaiting-delivered-byte-checks',
        'gitHubPushPerformed': False, 'deploymentPerformed': False,
    }
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
    checksums.write_text(''.join(digest(p) + '  ' + p.name + '\n'
                                for p in (archive, bundle, record, receipt_path)))
    print(json.dumps(receipt, indent=2))


if __name__ == '__main__':
    main()
