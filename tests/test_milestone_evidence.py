import copy
import hashlib
import json
import subprocess

import pytest

from tools.verify_milestones import HISTORICAL_FILES, supplemental_inventory, verify_preserved_git, verify_record


@pytest.fixture
def evidence(tmp_path):
    old_folder = tmp_path / 'history'
    old_folder.mkdir()
    for name in HISTORICAL_FILES:
        (old_folder / name).write_text('Preserved original: ' + name + '\n')
    original = old_folder / 'CURRENT_RELEASE.md'
    original.write_text('Preserved desktop candidate; accepted false.\n')
    config = old_folder / 'release.json'
    config.write_text('{"accepted": false}\n')
    log = tmp_path / 'software.log'
    log.write_text('Synthetic fixture checks only. No external acceptance.\n')
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    for name in ('research/experiment.py', 'mobile/Share.swift', 'mobile/www/index.html'):
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('Synthetic maintained source: ' + name + '\n')
    inputs = {name: sha(tmp_path / name) for name in ('research/experiment.py', 'mobile/Share.swift')}
    receipt = tmp_path / 'verified-inputs.json'
    receipt.write_text(json.dumps({'identity': {'files': inputs}}))
    identity = {'sourceCommit': 'a' * 40, 'buildId': 'fixture-candidate',
                'sourceFingerprint': 'b' * 64, 'applicationVersion': '1.18.0',
                'releaseAccepted': False, 'productMode': None, 'integrityStatus': 'matched'}
    binding = {key: identity[key] for key in ('sourceCommit', 'buildId', 'sourceFingerprint')}
    rows = []
    for step in range(31, 41):
        rows.append({'step': step, 'accepted': False, 'sourceIdentity': dict(binding),
                     'implementedChanges': ['Synthetic evidence-contract fixture'],
                     'verificationEnvironment': ['Disposable temporary directory'],
                     'verificationCommands': ['Disposable evidence-contract fixture'],
                     'observedResults': ['Evidence-consistency fixture only'],
                     'defectsAndLimitations': ['No external acceptance in this fixture'],
                     'externalDependencies': ['Separate real observation'],
                     'remainingAcceptanceCriteria': ['Perform the actual milestone'],
                     'evidence': [{'path': log.name, 'sha256': sha(log), 'category': 'software', 'observed': True}]})
    record = {'schemaVersion': 1, 'candidateIdentity': {k: v for k, v in identity.items() if k != 'integrityStatus'},
              'preservedDesktop': {'accepted': False, 'releaseRecordPath': 'history/' + original.name, 'releaseRecordSha256': sha(original),
                                   'releaseConfigPath': 'history/' + config.name, 'releaseConfigSha256': sha(config),
                                   'preservedFilesSha256': {name: sha(old_folder / name) for name in HISTORICAL_FILES}},
              'supplementalSourceInventory': supplemental_inventory(tmp_path),
              'verificationSourceMaps': [{'recordPath': receipt.name, 'recordSha256': sha(receipt), 'jsonPath': ['identity', 'files']}],
              'milestones': rows}
    return tmp_path, record, identity


def test_software_evidence_does_not_promote_desktop_or_external_milestones(evidence):
    root, record, identity = evidence
    result = verify_record(record, root, identity)
    assert result['recordConsistency'] == 'passed'
    assert result['desktopAlphaAccepted'] is False
    assert result['externalAcceptanceInferred'] is False
    assert not any(row['accepted'] for row in result['milestones'])
    record['preservedDesktop']['accepted'] = True
    with pytest.raises(ValueError, match='differs from its original configuration'):
        verify_record(record, root, identity)


def test_changed_evidence_bytes_cannot_reuse_an_earlier_pass(evidence):
    root, record, identity = evidence
    (root / 'software.log').write_text('Different source or observation.\n')
    with pytest.raises(ValueError, match='artifact digest mismatch'):
        verify_record(record, root, identity)


def test_live_help_cannot_be_accepted_from_software_fixtures(evidence):
    root, record, identity = evidence
    row = record['milestones'][1]
    row['accepted'] = True
    row['remainingAcceptanceCriteria'] = []
    with pytest.raises(ValueError, match='separate acceptance evidence'):
        verify_record(record, root, identity)


def test_old_build_evidence_cannot_certify_changed_source(evidence):
    root, record, identity = evidence
    changed = {**identity, 'sourceFingerprint': 'c' * 64}
    with pytest.raises(ValueError, match='Candidate identity mismatch'):
        verify_record(record, root, changed)
    record['milestones'][3]['sourceIdentity']['buildId'] = 'old-build'
    with pytest.raises(ValueError, match='does not identify this candidate'):
        verify_record(record, root, identity)


def test_preserved_desktop_record_is_checked_and_external_paths_are_rejected(evidence):
    root, record, identity = evidence
    escaped = copy.deepcopy(record)
    escaped['milestones'][0]['evidence'][0]['path'] = '../software.log'
    with pytest.raises(ValueError, match='escapes the delivery'):
        verify_record(escaped, root, identity)
    (root / 'history/CURRENT_RELEASE.md').write_text('Incorrectly promoted historical release.\n')
    with pytest.raises(ValueError, match='preserved desktop release record changed'):
        verify_record(record, root, identity)


@pytest.mark.parametrize('name', ['research/experiment.py', 'mobile/Share.swift', 'mobile/www/index.html'])
def test_native_research_and_shipped_bundle_changes_require_new_evidence(evidence, name):
    root, record, identity = evidence
    (root / name).write_text('Newer implementation outside the desktop identity.\n')
    with pytest.raises(ValueError, match='Supplemental native/research source inventory changed'):
        verify_record(record, root, identity)


def test_added_native_input_cannot_hide_outside_an_old_manifest(evidence):
    root, record, identity = evidence
    (root / 'mobile/NewIntake.swift').write_text('A newly added native source.\n')
    with pytest.raises(ValueError, match='Supplemental native/research source inventory changed'):
        verify_record(record, root, identity)


def test_regenerating_inventory_does_not_revalidate_older_tested_inputs(evidence):
    root, record, identity = evidence
    (root / 'research/experiment.py').write_text('Changed after the reported run.\n')
    record['supplementalSourceInventory'] = supplemental_inventory(root)
    with pytest.raises(ValueError, match='Verified source input changed: research/experiment.py'):
        verify_record(record, root, identity)


@pytest.mark.parametrize('name', ['START-HERE.txt', 'BUILD_MANIFEST.json', 'build-info.json', 'README.md', 'START_HERE.md'])
def test_every_preserved_desktop_instruction_and_identity_file_is_bound(evidence, name):
    root, record, identity = evidence
    (root / 'history' / name).write_text('Changed historical bytes.\n')
    with pytest.raises(ValueError, match='Preserved desktop file changed'):
        verify_record(record, root, identity)


def test_extracted_inventory_works_without_git_and_ignores_private_build_state(evidence):
    root, record, identity = evidence
    assert not (root / '.git').exists()
    for name in ('android/local.properties', 'android/app/build/cache', 'mobile/.env.local',
                 'research/__pycache__/temporary.pyc', 'android/app/src/main/assets/public/index.html'):
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('Private or reproducible local build state.\n')
    assert verify_record(record, root, identity)['recordConsistency'] == 'passed'


def test_updated_historical_digests_cannot_change_original_git_bytes(evidence):
    root, record, _ = evidence
    for name in HISTORICAL_FILES:
        (root / name).write_bytes((root / 'history' / name).read_bytes())
    subprocess.run(['git', 'init', '-q'], cwd=root, check=True)
    subprocess.run(['git', 'add', '.'], cwd=root, check=True)
    subprocess.run(['git', '-c', 'user.name=Disposable fixture', '-c', 'user.email=fixture@example.invalid',
                    'commit', '-qm', 'Synthetic historical source'], cwd=root, check=True)
    baseline = record['preservedDesktop']
    baseline['deliveryCommit'] = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    assert verify_preserved_git(baseline, root)['filesCompared'] == 7
    changed = root / 'history/BUILD_MANIFEST.json'
    changed.write_text('Rewritten history with a freshly regenerated digest.\n')
    baseline['preservedFilesSha256'][changed.name] = hashlib.sha256(changed.read_bytes()).hexdigest()
    with pytest.raises(ValueError, match='differs from the original Git revision'):
        verify_preserved_git(baseline, root)
