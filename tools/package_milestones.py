#!/usr/bin/env python3
"""Package independently evidenced milestones without promoting Desktop Alpha."""
from datetime import datetime, timezone
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_identity import runtime_identity
from tools.package_desktop_candidate import digest, git
from tools.verify_milestones import verify_preserved_git, verify_record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    identity = runtime_identity(ROOT)
    if identity['integrityStatus'] != 'matched' or identity['releaseAccepted']:
        parser.error('This assembler requires the matched, explicitly unaccepted milestone candidate.')
    if git('status', '--porcelain'):
        parser.error('Commit all source and evidence before creating a delivery.')
    record_path = ROOT / 'docs/milestones-31-40/MILESTONES.json'
    milestones = json.loads(record_path.read_text())
    consistency = verify_record(milestones, ROOT, identity)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    prefix = 'Nabu-Milestones-31-40'
    suffix = identity['sourceCommit'][:12]
    archive = output / f'{prefix}-{suffix}.zip'
    bundle = output / f'{prefix}-{suffix}.bundle'
    release_record = output / f'{prefix}-Release-Record.md'
    receipt_path = output / f'{prefix}-DELIVERY.json'
    checksums = output / f'{prefix}-SHA256SUMS.txt'
    artifacts = (archive, bundle, release_record, receipt_path, checksums)
    if any(path.exists() for path in artifacts):
        parser.error('Use a fresh destination; existing desktop and milestone packages are preserved.')
    commit, branch = git('rev-parse', 'HEAD'), git('branch', '--show-current')
    baseline = milestones['preservedDesktop']
    subprocess.run(['git', 'merge-base', '--is-ancestor', baseline['deliveryCommit'], commit], cwd=ROOT, check=True)
    historical_comparison = verify_preserved_git(baseline, ROOT)
    subprocess.run(['git', 'bundle', 'create', str(bundle), '--all'], cwd=ROOT, check=True)
    verification = subprocess.run(['git', 'bundle', 'verify', str(bundle)], cwd=ROOT, capture_output=True, text=True)
    if verification.returncode:
        raise RuntimeError('Bundle verification failed: ' + verification.stderr)
    subprocess.run(['git', 'archive', '--format=zip', '--prefix=Nabu/', '--output=' + str(archive), commit], cwd=ROOT, check=True)
    contents = {
        'schemaVersion': 1, 'createdAt': datetime.now(timezone.utc).isoformat(),
        'applicationDirectory': 'Nabu', 'recoveryBundle': 'Source-History.bundle',
        'standaloneRecoveryBundle': bundle.name, 'sourceCommit': identity['sourceCommit'],
        'deliveryCommit': commit, 'branch': branch, 'buildId': identity['buildId'],
        'sourceFingerprint': identity['sourceFingerprint'], 'applicationVersion': identity['applicationVersion'],
        'targetRelease': identity['targetRelease'], 'bundleSha256': digest(bundle),
        'bundleSizeBytes': bundle.stat().st_size, 'historyCommitCount': int(git('rev-list', '--all', '--count')),
        'desktopAlphaAccepted': False, 'nativeWindowsAcceptance': False,
        'realBrowserAcceptance': False, 'releaseAcceptanceFreeze': False,
        'milestoneRecord': 'Nabu/docs/milestones-31-40/MILESTONES.json',
        'milestoneRecordSha256': digest(record_path), 'milestoneEvidenceConsistency': consistency,
        'preservedDesktop': baseline,
        'preservedDesktopGitComparison': historical_comparison,
        'note': 'Separate milestone implementation and evidence. Assembly does not establish live, hosted, offsite, installed-client, qualified-review or human-learning acceptance.',
    }
    with zipfile.ZipFile(archive, 'a', compression=zipfile.ZIP_STORED) as package:
        package.write(bundle, 'Source-History.bundle')
        package.writestr('DELIVERY_CONTENTS.json', json.dumps(contents, indent=2) + '\n')
        package.writestr('START-HERE.txt',
            'NABU MILESTONES 31–40 — SEPARATE ACCEPTANCE RECORDS\n\n'
            'Open Nabu/CURRENT_RELEASE.md and docs/milestones-31-40/MILESTONES.json.\n'
            'The preserved desktop journey candidate was not accepted as 1.18.1 Desktop Alpha.\n'
            'This new candidate does not promote that desktop boundary.\n'
            'Windows launcher: Nabu/Start-Nabu.cmd; native Windows acceptance remains pending.\n'
            'Keep the delivery receipt and SHA256SUMS beside this ZIP.\n'
            'The standalone history bundle is identical to Source-History.bundle inside this ZIP.\n')
    shutil.copy2(ROOT / 'CURRENT_RELEASE.md', release_record)
    receipt = {**contents, 'package': archive.name, 'packageSizeBytes': archive.stat().st_size,
               'packageSha256': digest(archive), 'releaseRecord': release_record.name,
               'releaseRecordSha256': digest(release_record), 'bundleVerifiedSelfContained': True,
               'artifactStatus': 'assembled-awaiting-delivered-byte-checks',
               'gitHubPushPerformed': False, 'deploymentPerformed': False}
    receipt_path.write_text(json.dumps(receipt, indent=2) + '\n')
    checksums.write_text(''.join(digest(path) + '  ' + path.name + '\n' for path in artifacts[:-1]))
    print(json.dumps(receipt, indent=2))


if __name__ == '__main__':
    main()
