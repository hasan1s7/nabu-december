"""Configuration acceptance against the installed official Capacitor template.

These tests inspect the real Xcode target graph, not a Swift compile/device run.
"""
import hashlib
import json
import plistlib
from pathlib import Path, PurePosixPath
import re
import shutil
import tarfile

import pytest

from tools.configure_native import configure_ios
from tools.configure_ios_capture import Project, configure_ios_capture

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def ios(tmp_path):
    (tmp_path/'release.json').write_text(json.dumps({'version':'7.8.9'}))
    (tmp_path/'BUILD_MANIFEST.json').write_text(json.dumps({'applicationVersion':'7.8.9'}))
    source = ROOT / 'node_modules/@capacitor/cli/assets/ios-spm-template.tar.gz'
    with tarfile.open(source) as archive:
        for member in archive.getmembers():
            relative = PurePosixPath(member.name)
            assert not relative.is_absolute() and '..' not in relative.parts
            if not member.isfile(): continue
            target = tmp_path / 'ios' / member.name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.extractfile(member).read())
    shutil.copytree(ROOT / 'mobile/assets', tmp_path / 'mobile/assets')
    shutil.copytree(ROOT / 'mobile/ios-capture', tmp_path / 'mobile/ios-capture')
    shutil.copyfile(ROOT / 'mobile/PrivacyInfo.xcprivacy', tmp_path / 'mobile/PrivacyInfo.xcprivacy')
    project = tmp_path / 'ios/App/App.xcodeproj/project.pbxproj'
    project.write_text(project.read_text().replace('com.getcapacitor.App', 'app.nabu.learn'))
    return tmp_path


def files(root):
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in root.rglob('*') if p.is_file()}


def refs(value):
    return re.findall(r'\b[A-F0-9]{24}\b', value)


def test_real_template_gets_embedded_share_target_and_both_account_bound_plugins(ios):
    configure_ios(ios, 'https://nabu.example', 'group.app.nabu.fixture')
    path = ios / 'ios/App/App.xcodeproj/project.pbxproj'
    p = Project(path.read_text())
    targets = p.select('PBXNativeTarget')
    assert len(targets) == 2
    app = next(x for x in targets if p.value(x, 'productType') == 'com.apple.product-type.application')
    share = next(x for x in targets if p.value(x, 'productType') == 'com.apple.product-type.app-extension')
    assert p.value(share, 'name') == 'NabuShare'
    dependencies = refs(p.value(app, 'dependencies'))
    assert any(p.value(x, 'target') == share for x in dependencies)
    phases = refs(p.value(app, 'buildPhases'))
    embed = next(x for x in phases if p.value(x, 'isa') == 'PBXCopyFilesBuildPhase')
    assert p.value(embed, 'dstSubfolderSpec') == '13'
    embed_file = refs(p.value(embed, 'files'))[0]
    assert p.value(embed_file, 'fileRef') == p.value(share, 'productReference')
    app_group = plistlib.loads((ios / 'ios/App/App/Nabu.entitlements').read_bytes())
    share_group = plistlib.loads((ios / 'ios/App/NabuShare/NabuShare.entitlements').read_bytes())
    assert app_group['com.apple.security.application-groups'] == share_group['com.apple.security.application-groups'] == ['group.app.nabu.fixture']
    assert app_group['com.apple.developer.associated-domains'] == ['applinks:nabu.example']
    share_info = plistlib.loads((ios / 'ios/App/NabuShare/Info.plist').read_bytes())
    extension = share_info['NSExtension']
    assert extension['NSExtensionPrincipalClass'] == '$(PRODUCT_MODULE_NAME).ShareViewController'
    assert extension['NSExtensionPointIdentifier'] == 'com.apple.share-services'
    activation = extension['NSExtensionAttributes']['NSExtensionActivationRule']
    assert activation == {'NSExtensionActivationSupportsText': True, 'NSExtensionActivationSupportsWebURLWithMaxCount': 1}
    assert 'UIBackgroundModes' not in share_info
    for target in targets:
        target_configs=refs(p.value(p.value(target,'buildConfigurationList'),'buildConfigurations'))
        assert all(p.value(config,'MARKETING_VERSION')=='7.8.9' for config in target_configs)
        assert all(p.value(config,'CURRENT_PROJECT_VERSION')=='1' for config in target_configs)
        phases = refs(p.value(target, 'buildPhases'))
        source_phase = next(x for x in phases if p.value(x, 'isa') == 'PBXSourcesBuildPhase')
        source_files = [p.value(p.value(x, 'fileRef'), 'path') for x in refs(p.value(source_phase, 'files'))]
        assert 'App/NabuCaptureStore.swift' in source_files
        if target == app:
            assert {'App/NabuCapturePlugin.swift', 'App/NabuBridgeViewController.swift'} <= set(source_files)
        else: assert 'NabuShare/ShareViewController.swift' in source_files
        resource_phase = next(x for x in phases if p.value(x, 'isa') == 'PBXResourcesBuildPhase')
        resources = [p.value(p.value(x, 'fileRef'), 'path') for x in refs(p.value(resource_phase, 'files'))
                     if 'path =' in p.body(p.value(x, 'fileRef'))]
        assert 'App/PrivacyInfo.xcprivacy' in resources
    config_ids = refs(p.value(p.value(share, 'buildConfigurationList'), 'buildConfigurations'))
    for config in config_ids:
        assert p.value(config, 'APPLICATION_EXTENSION_API_ONLY') == 'YES'
        assert p.value(config, 'PRODUCT_BUNDLE_IDENTIFIER') == 'app.nabu.learn.share'
        assert p.value(config, 'CODE_SIGN_ENTITLEMENTS') == 'NabuShare/NabuShare.entitlements'
    storyboard = (ios / 'ios/App/App/Base.lproj/Main.storyboard').read_text()
    assert 'customClass="NabuBridgeViewController"' in storyboard


def test_share_configuration_is_byte_idempotent_and_preserves_other_target_membership(ios):
    configure_ios(ios, '', 'group.app.nabu.fixture')
    before = files(ios / 'ios')
    configure_ios(ios, '', 'group.app.nabu.fixture')
    assert files(ios / 'ios') == before
    p = Project((ios / 'ios/App/App.xcodeproj/project.pbxproj').read_text())
    assert len(p.select('PBXNativeTarget')) == 2
    assert 'AppDelegate.swift in Sources' in p.text
    assert 'CapApp-SPM in Frameworks' in p.text
    assert 'LaunchScreen.storyboard in Resources' in p.text


def test_invalid_group_or_unknown_custom_bridge_does_not_change_project(ios):
    before = files(ios / 'ios')
    for value in ['', 'group.$(SECRET)', 'not-a-group', 'group.a..b', 'group.a; injected = true;']:
        with pytest.raises(ValueError, match='provisioned group'):
            configure_ios_capture(ios, value)
        assert files(ios / 'ios') == before
    storyboard = ios / 'ios/App/App/Base.lproj/Main.storyboard'
    storyboard.write_text(storyboard.read_text().replace('CAPBridgeViewController', 'ExistingCustomController'))
    before = files(ios / 'ios')
    with pytest.raises(ValueError, match='existing custom bridge'):
        configure_ios_capture(ios, 'group.app.nabu.fixture')
    assert files(ios / 'ios') == before


def test_regeneration_refuses_to_overwrite_custom_native_capture_edits(ios):
    configure_ios(ios, '', 'group.app.nabu.fixture')
    plugin = ios / 'ios/App/App/NabuCapturePlugin.swift'
    plugin.write_text(plugin.read_text() + '\n// My custom change\n')
    before = files(ios / 'ios')
    with pytest.raises(ValueError, match='reconcile edited native capture source'):
        configure_ios_capture(ios, 'group.app.nabu.fixture')
    assert files(ios / 'ios') == before


def test_group_change_requires_a_handoff_migration_instead_of_orphaning_private_drafts(ios):
    configure_ios(ios, '', 'group.app.nabu.fixture')
    before = files(ios / 'ios')
    with pytest.raises(ValueError, match='old device handoffs'):
        configure_ios_capture(ios, 'group.app.nabu.new')
    assert files(ios / 'ios') == before


def test_changing_authored_template_updates_managed_source_without_replacing_foreign_data(ios):
    configure_ios(ios, '', 'group.app.nabu.fixture')
    template = ios / 'mobile/ios-capture/NabuCapturePlugin.swift'
    template.write_text(template.read_text() + '\n// Updated template version\n')
    configure_ios_capture(ios, 'group.app.nabu.fixture')
    assert (ios / 'ios/App/App/NabuCapturePlugin.swift').read_bytes() == template.read_bytes()
    manifest = json.loads((ios / 'ios/App/.nabu-capture-managed.json').read_text())
    assert manifest['files']['App/NabuCapturePlugin.swift'] == hashlib.sha256(template.read_bytes()).hexdigest()
