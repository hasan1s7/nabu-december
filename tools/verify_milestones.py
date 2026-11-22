#!/usr/bin/env python3
"""Check milestone evidence bindings without inferring external acceptance.

This validates the recorded identities, artifact bytes and evidence categories.
It cannot authenticate a reviewer, observe a person, or certify a remote host.
Those observations must be supplied and reviewed independently.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_identity import _private, canonical, runtime_identity, source_files

SUPPLEMENTAL_POLICY = 'nabu-milestone-source-v1'
SUPPLEMENTAL_DIRECTORIES = ('android', 'ios', 'mobile', 'research')
BUILD_DIRECTORIES = {'.gradle', 'build', 'DerivedData', 'Pods', '.swiftpm'}
UNSHIPPED_PATHS = {'android/local.properties', 'android/app/src/main/assets/public',
                  'android/app/src/main/assets/capacitor.config.json',
                  'android/app/src/main/assets/capacitor.plugins.json'}
HISTORICAL_FILES = {'CURRENT_RELEASE.md', 'README.md', 'START_HERE.md', 'START-HERE.txt',
                    'release.json', 'BUILD_MANIFEST.json', 'build-info.json'}
SHA256 = re.compile(r'^[0-9a-f]{64}$')

REQUIRED_EXTERNAL = {
    31: {'authorization'}, 32: {'live-provider'}, 33: {'installed-chrome'},
    34: {'hosted-origin'}, 35: {'independent-host-restore'},
    36: {'qualified-review'}, 37: {'installed-android'},
    38: {'installed-ios', 'installed-share-extension'},
    39: {'preregistration', 'human-follow-up'}, 40: {'research-results'},
}


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def evidence_path(root, name):
    if not isinstance(name, str) or '\\' in name:
        raise ValueError('Evidence requires a relative POSIX path.')
    relative = PurePosixPath(name)
    if relative.is_absolute() or '..' in relative.parts or str(relative) != name:
        raise ValueError('Evidence path escapes the delivery.')
    path = root.joinpath(*relative.parts)
    if any(parent.is_symlink() for parent in [path, *path.parents] if parent != root.parent):
        raise ValueError('Evidence paths cannot traverse symlinks.')
    if not path.is_file() or not path.resolve().is_relative_to(root.resolve()):
        raise ValueError('Evidence artifact is missing from the delivery.')
    return path


def supplemental_inventory(root):
    """Physical inputs, including the shipped native bundle; works without Git.

    The established desktop manifest policy stays unchanged. This extra map
    includes all maintained native/research files plus tracked mobile/www output.
    Private runtime data and locally copied Android/build caches are not shipped.
    """
    root = Path(root).resolve()
    files = source_files(root)

    def excluded(path):
        relative = PurePosixPath(path.relative_to(root).as_posix())
        return (_private(relative) or any(p in BUILD_DIRECTORIES for p in relative.parts)
                or any(str(relative) == name or str(relative).startswith(name + '/') for name in UNSHIPPED_PATHS))

    for directory in SUPPLEMENTAL_DIRECTORIES:
        parent = root / directory
        if parent.is_symlink():
            raise ValueError('Milestone source directories cannot be symlinks.')
        if not parent.is_dir():
            continue
        for base, dirs, names in os.walk(parent, followlinks=False):
            base = Path(base)
            dirs[:] = sorted(name for name in dirs if not excluded(base / name))
            if any((base / name).is_symlink() for name in dirs):
                raise ValueError('Milestone source directories cannot be symlinks.')
            for name in sorted(names):
                path = base / name
                if excluded(path):
                    continue
                relative = path.relative_to(root).as_posix()
                files[relative] = digest(evidence_path(root, relative))
    files = dict(sorted(files.items()))
    return {'policy': SUPPLEMENTAL_POLICY, 'fileCount': len(files),
            'sha256': hashlib.sha256(canonical({'policy': SUPPLEMENTAL_POLICY, 'files': files})).hexdigest(),
            'files': files}


def verify_source_maps(record, root):
    maps = record.get('verificationSourceMaps')
    if not isinstance(maps, list) or not maps:
        raise ValueError('Final verification requires explicit source maps.')
    results = []
    for descriptor in maps:
        path = evidence_path(root, descriptor.get('recordPath'))
        if digest(path) != descriptor.get('recordSha256'):
            raise ValueError('Verification source-map receipt changed.')
        value = json.loads(path.read_text())
        keys = descriptor.get('jsonPath')
        if not isinstance(keys, list) or not keys or any(not isinstance(key, str) for key in keys):
            raise ValueError('Verification source maps require an explicit JSON key path.')
        for key in keys:
            if not isinstance(value, dict) or key not in value:
                raise ValueError('Verification source-map key is missing.')
            value = value[key]
        if not isinstance(value, dict) or not value:
            raise ValueError('Verification source maps require file/digest entries.')
        for name, expected in value.items():
            if not isinstance(expected, str) or not SHA256.fullmatch(expected):
                raise ValueError('Verification source-map digest is invalid.')
            if digest(evidence_path(root, name)) != expected:
                raise ValueError('Verified source input changed: ' + name)
        results.append({'recordPath': descriptor['recordPath'], 'jsonPath': keys, 'filesMatched': len(value)})
    return results


def verify_preserved_git(baseline, root):
    """Compare archived history with the actual prior commit in the bundle."""
    root = Path(root).resolve()
    commit = baseline.get('deliveryCommit', '')
    if not re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', commit):
        raise ValueError('A full historical delivery commit is required.')
    folder = PurePosixPath(baseline['releaseRecordPath']).parent
    hashes = baseline.get('preservedFilesSha256', {})
    if set(hashes) != HISTORICAL_FILES:
        raise ValueError('All seven original desktop identity/instruction files must be preserved.')
    for name, expected in hashes.items():
        original = subprocess.check_output(['git', 'show', commit + ':' + name], cwd=root)
        if hashlib.sha256(original).hexdigest() != expected or evidence_path(root, str(folder / name)).read_bytes() != original:
            raise ValueError('Preserved desktop file differs from the original Git revision: ' + name)
    return {'status': 'passed', 'deliveryCommit': commit, 'filesCompared': len(hashes)}


def verify_record(record, root, identity):
    if record.get('schemaVersion') != 1:
        raise ValueError('Unsupported milestone-record schema.')
    if identity.get('integrityStatus') != 'matched':
        raise ValueError('The current executable inventory is not matched.')
    expected = record.get('candidateIdentity', {})
    for key in ('sourceCommit', 'buildId', 'sourceFingerprint', 'applicationVersion', 'releaseAccepted', 'productMode'):
        if key not in expected or expected[key] != identity.get(key):
            raise ValueError('Candidate identity mismatch: ' + key)
    if expected['productMode'] is not None:
        raise ValueError('Existing productMode:null must be preserved.')
    inventory = supplemental_inventory(root)
    if record.get('supplementalSourceInventory') != inventory:
        raise ValueError('Supplemental native/research source inventory changed.')
    source_maps = verify_source_maps(record, root)
    baseline = record.get('preservedDesktop', {})
    if type(baseline.get('accepted')) is not bool:
        raise ValueError('Preserved desktop acceptance must be explicit.')
    old_record = evidence_path(root, baseline.get('releaseRecordPath'))
    if digest(old_record) != baseline.get('releaseRecordSha256'):
        raise ValueError('The preserved desktop release record changed.')
    old_config = evidence_path(root, baseline.get('releaseConfigPath'))
    if digest(old_config) != baseline.get('releaseConfigSha256'):
        raise ValueError('The preserved desktop release configuration changed.')
    if json.loads(old_config.read_text()).get('accepted') is not baseline['accepted']:
        raise ValueError('Preserved desktop acceptance differs from its original configuration.')
    old_files = baseline.get('preservedFilesSha256', {})
    if set(old_files) != HISTORICAL_FILES:
        raise ValueError('All seven original desktop identity/instruction files must be preserved.')
    old_folder = PurePosixPath(baseline['releaseRecordPath']).parent
    for name, expected_digest in old_files.items():
        if digest(evidence_path(root, str(old_folder / name))) != expected_digest:
            raise ValueError('Preserved desktop file changed: ' + name)
    rows = record.get('milestones', [])
    if len(rows) != 10 or sorted(row.get('step', 0) for row in rows) != list(range(31, 41)):
        raise ValueError('Exactly one separate record for each step 31–40 is required.')
    summaries = []
    for row in rows:
        step = row['step']
        if type(row.get('accepted')) is not bool:
            raise ValueError(f'Step {step} acceptance must be explicit.')
        if row.get('sourceIdentity') != {key: expected[key] for key in ('sourceCommit', 'buildId', 'sourceFingerprint')}:
            raise ValueError(f'Step {step} does not identify this candidate.')
        for key in ('implementedChanges', 'verificationEnvironment', 'verificationCommands', 'observedResults', 'defectsAndLimitations', 'externalDependencies', 'remainingAcceptanceCriteria'):
            if key not in row or not isinstance(row[key], list):
                raise ValueError(f'Step {step} is missing its {key} list.')
        if not row['verificationEnvironment'] or not row['observedResults']:
            raise ValueError(f'Step {step} requires observed environment and result descriptions.')
        evidence = row.get('evidence', [])
        if not evidence:
            raise ValueError(f'Step {step} has no retained evidence.')
        observed_categories = set()
        for artifact in evidence:
            path = evidence_path(root, artifact.get('path'))
            if digest(path) != artifact.get('sha256'):
                raise ValueError(f'Step {step} artifact digest mismatch: {artifact.get("path")}')
            if type(artifact.get('observed')) is not bool or not isinstance(artifact.get('category'), str):
                raise ValueError(f'Step {step} evidence needs an explicit category and observed flag.')
            if artifact['observed']:
                observed_categories.add(artifact['category'])
        if row['accepted'] and not REQUIRED_EXTERNAL[step] <= observed_categories:
            raise ValueError(f'Step {step} lacks its separate acceptance evidence categories.')
        if row['accepted'] and row['remainingAcceptanceCriteria']:
            raise ValueError(f'Step {step} cannot be accepted with unresolved acceptance requirements.')
        summaries.append({'step': step, 'accepted': row['accepted'], 'evidenceFiles': len(evidence),
                          'observedCategories': sorted(observed_categories)})
    return {'recordConsistency': 'passed', 'milestones': summaries,
            'supplementalSourceFingerprint': inventory['sha256'],
            'supplementalSourceFileCount': inventory['fileCount'],
            'verificationSourceMaps': source_maps, 'preservedFilesMatched': len(old_files),
            'desktopAlphaAccepted': expected['releaseAccepted'],
            'preservedDesktopAccepted': baseline['accepted'],
            'externalAcceptanceInferred': False,
            'boundary': 'Identity and evidence-byte consistency only. External observations and human qualifications are not authenticated by this software.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--record', type=Path, default=Path('docs/milestones-31-40/MILESTONES.json'))
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    root = args.root.resolve()
    record_path = args.record if args.record.is_absolute() else root / args.record
    if args.output.exists():
        parser.error('Choose a new output path; prior verification is retained.')
    result = {'schemaVersion': 1, 'checkedAt': datetime.now(timezone.utc).isoformat()}
    try:
        record = json.loads(record_path.read_text())
        result.update(verify_record(record, root, runtime_identity(root)))
        result['recordSha256'] = digest(record_path)
    except (ValueError, OSError, KeyError, TypeError) as error:
        result.update(recordConsistency='failed', error=str(error), externalAcceptanceInferred=False)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, indent=2))
    return 0 if result['recordConsistency'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
