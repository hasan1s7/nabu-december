"""Wire Nabu's explicit text Share Extension into an official Capacitor target.

No SDK emulation, signing changes, network calls or generated binary claims.
The input Xcode project must already exist. Managed files are fingerprinted so
rerunning cannot silently overwrite edits made in Xcode.
"""
from pathlib import Path
import hashlib
import json
import plistlib
import re
import shutil


def _id(name):
    return hashlib.sha256(('nabu-ios-capture-v1:' + name).encode()).hexdigest()[:24].upper()


class Project:
    def __init__(self, text):
        self.text = text

    def objects(self):
        found = {}
        for match in re.finditer(r'(?m)^\t\t([A-F0-9]{24})(?: /\*[^\n]*?\*/)? = \{', self.text):
            start = self.text.index('{', match.start())
            depth, quote, escaped, comment, index = 0, False, False, False, start
            while index < len(self.text):
                c = self.text[index]
                if comment:
                    if self.text[index:index + 2] == '*/':
                        comment = False
                        index += 2
                        continue
                elif quote:
                    if escaped: escaped = False
                    elif c == '\\': escaped = True
                    elif c == '"': quote = False
                elif self.text[index:index + 2] == '/*':
                    comment = True
                    index += 2
                    continue
                elif c == '"': quote = True
                elif c == '{': depth += 1
                elif c == '}':
                    depth -= 1
                    if depth == 0:
                        if self.text[index:index + 2] != '};':
                            raise ValueError('Unsupported Xcode object boundary.')
                        found[match[1]] = (match.start(), index + 2, self.text[match.start():index + 2])
                        break
                index += 1
            else: raise ValueError('Unclosed Xcode object.')
        return found

    def body(self, oid):
        try: return self.objects()[oid][2]
        except KeyError: raise ValueError('Missing Xcode object ' + oid) from None

    def select(self, kind):
        return [oid for oid, (_, _, text) in self.objects().items()
                if re.search(r'\bisa\s*=\s*' + re.escape(kind) + r'\s*;', text)]

    def value(self, oid, key):
        match = re.search(r'\b' + re.escape(key) + r'\s*=\s*([^;]+);', self.body(oid))
        if not match: raise ValueError('Missing ' + key + ' on Xcode object ' + oid)
        return re.sub(r'/\*.*?\*/', '', match[1]).strip().strip('"')

    def replace(self, oid, text):
        start, end, _ = self.objects()[oid]
        self.text = self.text[:start] + text + self.text[end:]

    def append(self, oid, key, entries):
        body = self.body(oid)
        pattern = r'(\b' + re.escape(key) + r'\s*=\s*\()(.*?)(\);)'
        match = re.search(pattern, body, re.S)
        if not match: raise ValueError('Missing Xcode list ' + key)
        items = match[2]
        for item_id, label in entries:
            if not re.search(r'\b' + item_id + r'\b', items):
                items += '\n\t\t\t\t' + item_id + ' /* ' + label + ' */,'
        updated = body[:match.start(2)] + items + '\n\t\t\t' + body[match.end(2):]
        # Preserve byte-for-byte idempotence when entries already exist.
        if items == match[2]: return
        self.replace(oid, updated)

    def put(self, kind, name, properties):
        oid = _id(name)
        entry = '\t\t' + oid + ' /* Nabu: ' + name + ' */ = {isa = ' + kind + '; ' + properties + ' };'
        existing = self.objects().get(oid)
        if existing:
            if '/* Nabu: ' + name + ' */' not in existing[2]:
                raise ValueError('Xcode object ID collision: ' + name)
            self.replace(oid, entry)
            return oid
        marker = '/* End ' + kind + ' section */'
        if marker not in self.text:
            at = self.text.rfind('\n\t};\n\trootObject')
            if at < 0: raise ValueError('Unsupported Xcode project root.')
            self.text = self.text[:at] + '\n/* Begin ' + kind + ' section */\n' + entry + '\n' + marker + '\n' + self.text[at:]
        else: self.text = self.text.replace(marker, entry + '\n' + marker, 1)
        return oid


def configure_ios_capture(root: Path, group: str):
    if not re.fullmatch(r'group\.[A-Za-z0-9][A-Za-z0-9.-]{2,150}', group) or '..' in group:
        raise ValueError('Set NABU_IOS_APP_GROUP to the provisioned group identifier for this app.')
    base = root / 'ios/App'
    path = base / 'App.xcodeproj/project.pbxproj'
    project = Project(path.read_text())
    apps = [oid for oid in project.select('PBXNativeTarget')
            if project.value(oid, 'productType') == 'com.apple.product-type.application']
    if len(apps) != 1: raise ValueError('Expected one Capacitor application target.')
    app = apps[0]
    project_ids = project.select('PBXProject')
    if len(project_ids) != 1: raise ValueError('Expected one Xcode project object.')
    project_id = project_ids[0]
    config_list = project.value(app, 'buildConfigurationList')
    config_ids = re.findall(r'\b[A-F0-9]{24}\b', project.value(config_list, 'buildConfigurations'))
    if not config_ids: raise ValueError('Application configurations are missing.')
    bundle_ids = {project.value(oid, 'PRODUCT_BUNDLE_IDENTIFIER') for oid in config_ids}
    if len(bundle_ids) != 1: raise ValueError('Reconcile application bundle identifiers before configuring sharing.')
    bundle_id = bundle_ids.pop()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.-]+', bundle_id):
        raise ValueError('Use an explicit application bundle identifier before configuring sharing.')
    deployment = project.value(config_ids[0], 'IPHONEOS_DEPLOYMENT_TARGET')
    phases = re.findall(r'\b[A-F0-9]{24}\b', project.value(app, 'buildPhases'))
    source_phase = next((x for x in phases if project.value(x, 'isa') == 'PBXSourcesBuildPhase'), None)
    resource_phase = next((x for x in phases if project.value(x, 'isa') == 'PBXResourcesBuildPhase'), None)
    if not source_phase or not resource_phase: raise ValueError('Application source/resource phases are missing.')

    templates = root / 'mobile/ios-capture'
    manifest = base / '.nabu-capture-managed.json'
    previous_manifest = json.loads(manifest.read_text()) if manifest.exists() else {}
    if previous_manifest.get('appGroup') not in (None, group):
        raise ValueError('Migrate or explicitly remove old device handoffs before changing the configured app group.')
    previous = previous_manifest.get('files', {})
    managed = {f'App/{name}': (templates / name).read_bytes()
               for name in ['NabuCaptureStore.swift', 'NabuCapturePlugin.swift', 'NabuBridgeViewController.swift']}
    managed['NabuShare/ShareViewController.swift'] = (templates / 'ShareViewController.swift').read_bytes()
    managed['App/PrivacyInfo.xcprivacy'] = (root / 'mobile/PrivacyInfo.xcprivacy').read_bytes()
    for name, data in managed.items():
        current = base / name
        if current.exists() and current.read_bytes() != data:
            if hashlib.sha256(current.read_bytes()).hexdigest() != previous.get(name):
                raise ValueError('Preserve/reconcile edited native capture source before regeneration: ' + name)
    storyboard_path = base / 'App/Base.lproj/Main.storyboard'
    storyboard = storyboard_path.read_text()
    if 'customClass="CAPBridgeViewController" customModule="Capacitor"' in storyboard:
        storyboard = storyboard.replace('customClass="CAPBridgeViewController" customModule="Capacitor"',
                                        'customClass="NabuBridgeViewController" customModule="App" customModuleProvider="target"', 1)
    elif 'customClass="NabuBridgeViewController"' not in storyboard:
        raise ValueError('Register NabuCapturePlugin in the existing custom bridge before changing the storyboard.')

    app_files = []
    app_sources = []
    shared_ref = None
    privacy_ref = None
    for name in ['NabuCaptureStore.swift', 'NabuCapturePlugin.swift', 'NabuBridgeViewController.swift', 'PrivacyInfo.xcprivacy']:
        ref = project.put('PBXFileReference', name, 'lastKnownFileType = ' + ('text.xml' if name.endswith('xcprivacy') else 'sourcecode.swift') + '; path = App/' + name + '; sourceTree = SOURCE_ROOT;')
        app_files.append((ref, name))
        if name.endswith('.swift'):
            build = project.put('PBXBuildFile', 'app-' + name, 'fileRef = ' + ref + ';')
            app_sources.append((build, name + ' in Sources'))
        if name == 'NabuCaptureStore.swift': shared_ref = ref
        if name == 'PrivacyInfo.xcprivacy': privacy_ref = ref
    app_group = project.put('PBXGroup', 'Capture Sources', 'children = (' + ', '.join(x[0] for x in app_files) + ',); name = "Nabu Capture"; sourceTree = "<group>";')
    project.append(source_phase, 'files', app_sources)
    app_privacy = project.put('PBXBuildFile', 'app-privacy', 'fileRef = ' + privacy_ref + ';')
    project.append(resource_phase, 'files', [(app_privacy, 'PrivacyInfo.xcprivacy in Resources')])
    share_ref = project.put('PBXFileReference', 'ShareViewController.swift', 'lastKnownFileType = sourcecode.swift; path = NabuShare/ShareViewController.swift; sourceTree = SOURCE_ROOT;')
    share_info = project.put('PBXFileReference', 'Share Info.plist', 'lastKnownFileType = text.plist.xml; path = NabuShare/Info.plist; sourceTree = SOURCE_ROOT;')
    share_ent = project.put('PBXFileReference', 'Share entitlements', 'lastKnownFileType = text.plist.entitlements; path = NabuShare/NabuShare.entitlements; sourceTree = SOURCE_ROOT;')
    share_group = project.put('PBXGroup', 'Share Sources', 'children = (' + ', '.join([share_ref, share_info, share_ent]) + ',); name = "Nabu Share"; sourceTree = "<group>";')
    project.append(project.value(project_id, 'mainGroup'), 'children', [(app_group, 'Nabu Capture'), (share_group, 'Nabu Share')])
    share_build = project.put('PBXBuildFile', 'share-controller', 'fileRef = ' + share_ref + ';')
    shared_build = project.put('PBXBuildFile', 'share-store', 'fileRef = ' + shared_ref + ';')
    privacy_build = project.put('PBXBuildFile', 'share-privacy', 'fileRef = ' + privacy_ref + ';')
    sources = project.put('PBXSourcesBuildPhase', 'share-sources', 'buildActionMask = 2147483647; files = (' + share_build + ', ' + shared_build + ',); runOnlyForDeploymentPostprocessing = 0;')
    resources = project.put('PBXResourcesBuildPhase', 'share-resources', 'buildActionMask = 2147483647; files = (' + privacy_build + ',); runOnlyForDeploymentPostprocessing = 0;')
    frameworks = project.put('PBXFrameworksBuildPhase', 'share-frameworks', 'buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
    product = project.put('PBXFileReference', 'NabuShare.appex', 'explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = NabuShare.appex; sourceTree = BUILT_PRODUCTS_DIR;')
    project.append(project.value(project_id, 'productRefGroup'), 'children', [(product, 'NabuShare.appex')])
    configurations = []
    for oid in config_ids:
        name = project.value(oid, 'name')
        settings = ('APPLICATION_EXTENSION_API_ONLY = YES; CLANG_ENABLE_MODULES = YES; CODE_SIGN_STYLE = Automatic; '
                    'CODE_SIGN_ENTITLEMENTS = NabuShare/NabuShare.entitlements; INFOPLIST_FILE = NabuShare/Info.plist; '
                    'IPHONEOS_DEPLOYMENT_TARGET = ' + deployment + '; PRODUCT_BUNDLE_IDENTIFIER = ' + bundle_id + '.share; '
                    'PRODUCT_NAME = "$(TARGET_NAME)"; SKIP_INSTALL = YES; SWIFT_VERSION = 5.0; TARGETED_DEVICE_FAMILY = "1,2"; '
                    'LD_RUNPATH_SEARCH_PATHS = ("$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks",); ')
        for key in ['CURRENT_PROJECT_VERSION', 'MARKETING_VERSION', 'DEVELOPMENT_TEAM']:
            try: value = project.value(oid, key)
            except ValueError: continue
            if '"' in value or '\n' in value: raise ValueError('Unsupported build setting: ' + key)
            settings += key + ' = "' + value + '"; '
        configurations.append(project.put('XCBuildConfiguration', 'share-' + name, 'buildSettings = {' + settings + '}; name = ' + name + ';'))
    configuration_list = project.put('XCConfigurationList', 'share-configurations', 'buildConfigurations = (' + ', '.join(configurations) + ',); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
    target = project.put('PBXNativeTarget', 'NabuShare', 'buildConfigurationList = ' + configuration_list + '; buildPhases = (' + sources + ', ' + frameworks + ', ' + resources + ',); buildRules = (); dependencies = (); name = NabuShare; productName = NabuShare; productReference = ' + product + '; productType = "com.apple.product-type.app-extension";')
    project.append(project_id, 'targets', [(target, 'NabuShare')])
    proxy = project.put('PBXContainerItemProxy', 'share-proxy', 'containerPortal = ' + project_id + '; proxyType = 1; remoteGlobalIDString = ' + target + '; remoteInfo = NabuShare;')
    dependency = project.put('PBXTargetDependency', 'share-dependency', 'target = ' + target + '; targetProxy = ' + proxy + ';')
    project.append(app, 'dependencies', [(dependency, 'NabuShare')])
    embed = project.put('PBXBuildFile', 'embed-share', 'fileRef = ' + product + '; settings = {ATTRIBUTES = (RemoveHeadersOnCopy,);};')
    copy_phase = project.put('PBXCopyFilesBuildPhase', 'embed-share-phase', 'buildActionMask = 2147483647; dstPath = ""; dstSubfolderSpec = 13; files = (' + embed + ',); name = "Embed Nabu Share"; runOnlyForDeploymentPostprocessing = 0;')
    project.append(app, 'buildPhases', [(copy_phase, 'Embed Nabu Share')])

    for name, content in managed.items():
        dest = base / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(content)
    app_info_path = base / 'App/Info.plist'
    app_info = plistlib.loads(app_info_path.read_bytes())
    app_info['NabuCaptureAppGroup'] = group
    app_info_path.write_bytes(plistlib.dumps(app_info))
    app_ent_path = base / 'App/Nabu.entitlements'
    app_ent = plistlib.loads(app_ent_path.read_bytes()) if app_ent_path.exists() else {}
    groups = app_ent.get('com.apple.security.application-groups', [])
    if not isinstance(groups, list): raise ValueError('Invalid app-group entitlement list.')
    if group not in groups: groups.append(group)
    app_ent['com.apple.security.application-groups'] = groups
    app_ent_path.write_bytes(plistlib.dumps(app_ent))
    (base / 'NabuShare/NabuShare.entitlements').write_bytes(plistlib.dumps({'com.apple.security.application-groups': [group]}))
    (base / 'NabuShare/Info.plist').write_bytes(plistlib.dumps({
        'CFBundleDisplayName': 'Nabu', 'CFBundleExecutable': '$(EXECUTABLE_NAME)',
        'CFBundleIdentifier': '$(PRODUCT_BUNDLE_IDENTIFIER)', 'CFBundleInfoDictionaryVersion': '6.0',
        'CFBundleName': '$(PRODUCT_NAME)', 'CFBundlePackageType': 'XPC!',
        'CFBundleShortVersionString': '$(MARKETING_VERSION)', 'CFBundleVersion': '$(CURRENT_PROJECT_VERSION)',
        'NabuCaptureAppGroup': group, 'NSExtension': {
            'NSExtensionPointIdentifier': 'com.apple.share-services',
            'NSExtensionPrincipalClass': '$(PRODUCT_MODULE_NAME).ShareViewController',
            'NSExtensionAttributes': {'NSExtensionActivationRule': {
                'NSExtensionActivationSupportsText': True,
                'NSExtensionActivationSupportsWebURLWithMaxCount': 1}}}}))
    storyboard_path.write_text(storyboard)
    path.write_text(project.text)
    manifest.write_text(json.dumps({'schemaVersion': 1, 'appGroup': group,
        'files': {name: hashlib.sha256(data).hexdigest() for name, data in managed.items()}}, indent=2) + '\n')
    return {'target': 'NabuShare', 'bundleId': bundle_id + '.share', 'appGroup': group,
            'compiled': False, 'installed': False, 'files': list(managed)}
