#!/usr/bin/env python3
"""Recover the actual delivered archive and matching standalone history.

Fresh Linux normal setup, offline restart, populated prior-source upgrade and
backup/restoration use extracted application code. No browser or Windows claim.
"""
from datetime import datetime, timezone
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import signal
import socket
import subprocess
import sys
import tempfile
import time
import zipfile

import httpx

from compare_package_source import compare_package_source

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--archive', type=Path, required=True)
parser.add_argument('--bundle', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--prior-delivery', default='4336ebcb34cfbf503d726c31aee39ef782693ce7')
args = parser.parse_args()
archive, standalone_bundle, output = args.archive.resolve(), args.bundle.resolve(), args.output.resolve()
output.mkdir(parents=True, exist_ok=False)
def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()
receipt = {'schemaVersion': 1, 'status': 'failed', 'startedAt': datetime.now(timezone.utc).isoformat(),
           'package': archive.name, 'packageSha256': digest(archive), 'platform': platform.platform(),
           'standaloneBundle': standalone_bundle.name, 'standaloneBundleSha256': digest(standalone_bundle),
           'python': platform.python_version(), 'checks': {}, 'browserAcceptance': False,
           'nativeWindowsAcceptance': False, 'desktopAlphaAccepted': False,
           'scope': 'Actual delivered bytes: fresh extraction and normal Linux bootstrap, served assets/identity, prepared offline restart, independent full-history reconstruction, populated prior-source upgrade and backup/restoration through extracted code. Synthetic fixtures; no browser-profile, native Windows, live-provider or human acceptance.'}
checks = receipt['checks']
process = None
failure = None
directory = None
try:
    with tempfile.TemporaryDirectory(prefix='nabu delivered fresh α ') as name:
        directory = Path(name)
        root = directory/'Nabu'
        with zipfile.ZipFile(archive) as package:
            for item in package.infolist():
                path = Path(item.filename)
                assert not path.is_absolute() and '..' not in path.parts, 'Archive contains an unsafe extraction path.'
            package.extractall(directory)
        manifest = json.loads((root/'BUILD_MANIFEST.json').read_text())
        contents = json.loads((directory/'DELIVERY_CONTENTS.json').read_text())
        for key in ('sourceCommit', 'buildId', 'sourceFingerprint'):
            assert contents[key] == manifest[key], f'Delivery content identity mismatch: {key}'
        receipt['expectedDeliveryCommit'] = contents['deliveryCommit']
        checks['deliveryContentsMatchApplicationIdentity'] = True
        receipt['build'] = {key: manifest[key] for key in ('buildId','sourceCommit','sourceFingerprint','sourceFileCount','schemaVersions','applicationVersion','targetRelease','releaseAccepted')}
        receipt['extractedApplicationFolder'] = str(root)
        assert not (root/'.venv').exists() and not (root/'.env.local').exists() and not (root/'.data').exists()
        checks['freshWritableFolderWithoutPreparedEnvironmentOrUserData'] = True
        with socket.socket() as bound:
            bound.bind(('127.0.0.1', 0)); port = bound.getsockname()[1]
        origin = f'http://127.0.0.1:{port}'
        receipt['origin'] = origin
        environment = os.environ.copy()
        for key in list(environment):
            if key.startswith(('NABU_', 'DEEPL_', 'ELEVENLABS_', 'AWS_')):
                environment.pop(key)
        for key in ('PYTHONPATH', 'PYTHONHOME', 'VIRTUAL_ENV', 'PORT'):
            environment.pop(key, None)
        receipt['bootstrapEnvironment'] = {
            'applicationAndProviderOverridesRemoved': True,
            'inheritedPythonEnvironmentRemoved': True,
            'networkAndProxyConfigurationPreserved': True,
        }

        def stop():
            global process
            if process is not None:
                owned_group = process.pid
                try: os.killpg(owned_group, signal.SIGTERM)
                except ProcessLookupError: pass
                try: process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    try: os.killpg(owned_group, signal.SIGKILL)
                    except ProcessLookupError: pass
                    process.wait(timeout=5)
                # The bootstrap parent may exit before its server child. Wait for
                # that original group and listener before restarting or deleting data.
                until = time.monotonic() + 5
                while time.monotonic() < until:
                    try: os.killpg(owned_group, 0)
                    except ProcessLookupError: break
                    time.sleep(.1)
                else:
                    try: os.killpg(owned_group, signal.SIGKILL)
                    except ProcessLookupError: pass
                until = time.monotonic() + 5
                while time.monotonic() < until:
                    try:
                        with socket.create_connection(('127.0.0.1', port), timeout=.2):
                            pass
                    except OSError:
                        break
                    time.sleep(.1)
                else:
                    raise RuntimeError('Owned launcher shutdown did not close its listener.')
                receipt.setdefault('completedShutdowns', 0)
                receipt['completedShutdowns'] += 1
                process = None

        def start(log, *, offline=False):
            global process
            command = [sys.executable, str(root/'start_local.py'), '--no-browser', '--port', str(port)]
            if offline: command.append('--offline')
            receipt.setdefault('commands', []).append(command)
            process = subprocess.Popen(command, cwd=root, env=environment, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
            until = time.monotonic() + (60 if offline else 600)
            with httpx.Client(base_url=origin, trust_env=False, timeout=2) as client:
                while time.monotonic() < until:
                    if process.poll() is not None:
                        raise RuntimeError('Normal package launcher exited before readiness; inspect its setup log.')
                    try:
                        result = client.get('/api/health')
                        if result.status_code == 200:
                            health = result.json()
                            assert health['build']['integrityStatus'] == 'matched'
                            assert health['build']['provenance'] == 'manifest-declared-archive'
                            assert health['build']['buildId'] == manifest['buildId']
                            assert health['build']['sourceFingerprint'] == manifest['sourceFingerprint']
                            return health
                    except httpx.HTTPError: pass
                    time.sleep(.2)
            raise RuntimeError('Normal package setup did not become ready within its documented test bound.')

        try:
            with (output/'fresh-install.log').open('wb') as log:
                first = start(log)
                checks['documentedLauncherCreatesOwnEnvironmentAndStarts'] = True
                receipt['firstRuntime'] = first
                assert (root/'.venv/bin/python').is_file() and (root/'.venv/.nabu-requirements-sha256').is_file()
                assert (root/'.env.local').is_file()
                with httpx.Client(base_url=origin, trust_env=False, timeout=10) as client:
                    served = {'/explore': 'public/index.html', '/lexa': 'public/lexa.html',
                              '/lexa.js': 'public/lexa.js', '/capture-demo.html': 'public/capture-demo.html',
                              '/capture-demo.js': 'public/capture-demo.js', '/capture-demo.css': 'public/capture-demo.css',
                              '/nabu-source-intake.js': 'public/nabu-source-intake.js',
                              '/nabu-circuit-ui.js': 'public/nabu-circuit-ui.js',
                              '/nabu-diagnostics.html': 'public/nabu-diagnostics.html',
                              '/nabu-diagnostics.js': 'public/nabu-diagnostics.js', '/build-info.json': 'public/build-info.json'}
                    for url, local in served.items():
                        response = client.get(url)
                        expected = (root/local).read_bytes()
                        if url == '/explore':
                            # The clean route adds the documented base element; the
                            # underlying packaged shell bytes remain independently checked.
                            expected = expected.replace(b'<!--NABU_BASE-->', b'<base href="/">')
                        assert response.status_code == 200 and response.content == expected, url
                    raw_shell = client.get('/index.html')
                    assert raw_shell.status_code == 200 and raw_shell.content == (root/'public/index.html').read_bytes()
                    checks['servedAssetsMatchExtractedPackageBytes'] = True
                    diagnostics = client.get('/api/diagnostics').json()
                    assert diagnostics['build']['integrityStatus'] == 'matched'
                    assert diagnostics['installationId'] == first['installationId']
                    assert diagnostics['instanceId'] == first['instanceId']
                    assert diagnostics['productMode'] is None
                    assert diagnostics['desktopAlphaAccepted'] is False
                    assert all(p['liveVerified'] is False for p in diagnostics['providers'].values())
                    assert all(p['configured'] is False for p in diagnostics['providers'].values())
                    receipt['diagnostics'] = diagnostics
                    checks['sameInstanceDiagnosticsAndTruthfulUnconfiguredProviders'] = True
                stop()
            identity = subprocess.run([str(root/'.venv/bin/python'), 'tools/build_identity.py', '--check'], cwd=root, env=environment, capture_output=True, text=True)
            assert identity.returncode == 0, 'Extracted independent identity check failed.'
            (output/'extracted-identity.json').write_text(identity.stdout)
            checks['completeExtractedSourceInventoryVerified'] = True
            milestone_record = root/'docs/milestones-31-40/MILESTONES.json'
            if milestone_record.is_file():
                milestone_command = [str(root/'.venv/bin/python'), 'tools/verify_milestones.py',
                                     '--output', str(output/'extracted-milestone-evidence.json')]
                verified = subprocess.run(milestone_command, cwd=root, env=environment, capture_output=True, text=True)
                (output/'extracted-milestone-evidence.log').write_text(verified.stdout + verified.stderr)
                assert verified.returncode == 0, 'Extracted native/research and evidence bindings failed.'
                receipt['milestoneEvidence'] = json.loads((output/'extracted-milestone-evidence.json').read_text())
                checks['extractedMilestoneSourcesAndEvidenceMatch'] = True
            with (output/'prepared-offline-restart.log').open('wb') as log:
                second = start(log, offline=True)
                assert second['installationId'] == first['installationId'] and second['instanceId'] != first['instanceId']
                receipt['secondRuntime'] = second
                checks['preparedOfflineRestartUsesSameInstallationNewProcess'] = True
                stop()
            offline_log = (output/'prepared-offline-restart.log').read_text()
            assert 'Installing Nabu dependencies' not in offline_log and 'Creating the local Python environment' not in offline_log
            checks['offlineRestartDoesNotInstallDependencies'] = True
            bundle = directory/'Source-History.bundle'
            receipt['bundleSha256'] = digest(bundle)
            assert receipt['bundleSha256'] == contents['bundleSha256']
            checks['includedBundleMatchesDeliveryDigest'] = True
            assert receipt['bundleSha256'] == receipt['standaloneBundleSha256']
            checks['separatelyDeliveredBundleMatchesIncludedBundleBytes'] = True
            recovered = directory/'recovered-source'
            clone = subprocess.run(['git','clone',str(standalone_bundle),str(recovered)], capture_output=True, text=True)
            (output/'bundle-recovery.log').write_text(clone.stdout+clone.stderr)
            assert clone.returncode == 0
            receipt['recoveredDeliveryCommit'] = subprocess.check_output(['git','-C',str(recovered),'rev-parse','HEAD'],text=True).strip()
            assert receipt['recoveredDeliveryCommit'] == contents['deliveryCommit']
            receipt['fullApplicationTreeComparison'] = compare_package_source(archive, recovered)
            checks['allApplicationFilesMatchRecoveredGitTree'] = True
            if milestone_record.is_file():
                from verify_milestones import verify_preserved_git
                receipt['preservedDesktopGitComparison'] = verify_preserved_git(contents['preservedDesktop'], recovered)
                checks['preservedDesktopFilesMatchHistoricalGitBytes'] = True
            subprocess.run(['git','-C',str(recovered),'merge-base','--is-ancestor',manifest['sourceCommit'],'HEAD'],check=True)
            checks['recoveredDeliveryCommitAndSourceAncestryMatch'] = True
            subprocess.run(['git','-C',str(recovered),'cat-file','-e','be9cf2d7ebb38bb70c7b1f8bc476580cd74687d7^{commit}'],check=True)
            subprocess.run(['git','-C',str(recovered),'merge-base','--is-ancestor',args.prior_delivery,'HEAD'],check=True)
            check = subprocess.run([sys.executable,'tools/build_identity.py','--check'],cwd=recovered,capture_output=True,text=True)
            assert check.returncode == 0
            assert json.loads(check.stdout)['sourceFingerprint'] == manifest['sourceFingerprint']
            checks['selfContainedGitBundleRecoversSourceAndPriorBaseline'] = True
            receipt['recoveredHistoryCommitCount'] = int(subprocess.check_output(
                ['git','-C',str(recovered),'rev-list','--all','--count'], text=True).strip())
            assert receipt['recoveredHistoryCommitCount'] == contents['historyCommitCount']
            checks['allRecoveredHistoryCommitsMatchDeliveryInventory'] = True
            installed_python = str(root/'.venv/bin/python')
            upgrade_command = [installed_python, 'tools/verify_populated_account_upgrade.py',
                               '--baseline-ref', args.prior_delivery,
                               '--history-repository', str(recovered),
                               '--output', str(output/'populated-upgrade.json')]
            recovery_command = [installed_python, 'tools/day_four_recovery.py',
                                '--output', str(output/'populated-restoration.json')]
            for label, command in [('populated-upgrade', upgrade_command), ('populated-restoration', recovery_command)]:
                receipt.setdefault('commands', []).append(command)
                with (output/(label+'.log')).open('wb') as log:
                    result = subprocess.run(command, cwd=root, env=environment, stdout=log,
                                            stderr=subprocess.STDOUT, timeout=600)
                assert result.returncode == 0, label+' failed; retain its log.'
            upgrade = json.loads((output/'populated-upgrade.json').read_text())
            assert upgrade['upgrade']['verified'] is True
            assert upgrade['currentSourceLocation'] == 'extracted-application'
            assert upgrade['currentBuild']['integrityStatus'] == 'matched'
            assert upgrade['currentBuild']['sourceFingerprint'] == manifest['sourceFingerprint']
            receipt['populatedUpgrade'] = upgrade
            checks['populatedPriorInstallationUpgradedWithExtractedApplication'] = True
            recovery = json.loads((output/'populated-restoration.json').read_text())
            assert recovery['status'] == 'passed'
            receipt['populatedRestoration'] = recovery
            checks['populatedBackupAndRestorationUseExtractedApplication'] = True
            receipt['status'] = 'passed'
        except Exception as error:
            failure = error
            receipt['failure'] = str(error)
        finally:
            try:
                stop()
            except Exception as cleanup_error:
                receipt['cleanupFailure'] = str(cleanup_error)
                receipt['status'] = 'failed'
                failure = failure or cleanup_error
except Exception as error:
    failure = failure or error
    receipt.setdefault('failure', str(error))
    receipt['status'] = 'failed'
receipt['disposableInstallationRemoved'] = directory is None or not directory.exists()
receipt['packageUnchangedDuringVerification'] = receipt['packageSha256'] == digest(archive)
receipt['standaloneBundleUnchangedDuringVerification'] = receipt['standaloneBundleSha256'] == digest(standalone_bundle)
receipt['completedAt'] = datetime.now(timezone.utc).isoformat()
if not receipt['packageUnchangedDuringVerification'] or not receipt['standaloneBundleUnchangedDuringVerification']:
    receipt['status'] = 'failed'
(output/'results.json').write_text(json.dumps(receipt, indent=2)+'\n')
print(json.dumps({'status':receipt['status'],'checks':checks,'packageSha256':receipt['packageSha256']}),flush=True)
if failure: raise failure
raise SystemExit(0 if receipt['status']=='passed' else 1)
