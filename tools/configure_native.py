"""Apply idempotent app-link, icon and transport settings to cap-generated projects.
Does not create signing keys, upload apps, purchase anything or change databases.
"""
from pathlib import Path
import json
import os
import plistlib
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from urllib.parse import urlparse

ROOT=Path(__file__).resolve().parents[1]
A='{http://schemas.android.com/apk/res/android}'
ET.register_namespace('android',A[1:-1])


def release_version(root:Path):
    """Read the canonical app label; platform store build numbers stay separate."""
    source=root/'release.json';manifest=root/'BUILD_MANIFEST.json'
    if not source.is_file() or not manifest.is_file():
        raise ValueError('Generate the canonical release and build manifest before configuring native labels.')
    release=json.loads(source.read_text());build=json.loads(manifest.read_text())
    version=release.get('version')
    if not isinstance(version,str) or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',version):
        raise ValueError('The canonical release needs a numeric three-part native version label.')
    if build.get('applicationVersion')!=version:
        raise ValueError('Canonical release and build-manifest versions disagree; regenerate identity first.')
    return version


def ios_version_settings(text:str,version:str):
    if __package__:
        from .configure_ios_capture import Project
    else:
        from configure_ios_capture import Project
    project=Project(text)
    # Change only the containing application and our share target; numeric
    # CURRENT_PROJECT_VERSION and signing/team settings are not reassigned.
    for target in project.select('PBXNativeTarget'):
        product=project.value(target,'productType')
        if product!='com.apple.product-type.application' and project.value(target,'name')!='NabuShare':
            continue
        configurations=project.value(project.value(target,'buildConfigurationList'),'buildConfigurations')
        for oid in re.findall(r'\b[A-F0-9]{24}\b',configurations):
            body=project.body(oid)
            if re.search(r'\bMARKETING_VERSION\s*=',body):
                body=re.sub(r'(\bMARKETING_VERSION\s*=\s*)[^;]+;',lambda m:m[1]+version+';',body)
            else:
                body=re.sub(r'(\bbuildSettings\s*=\s*\{)',lambda m:m[1]+' MARKETING_VERSION = '+version+';',body,count=1)
            project.replace(oid,body)
    return project.text


def configure_android(root:Path,origin:str):
    version=release_version(root)
    gradle=root/'android/app/build.gradle'
    configuration=gradle.read_text()
    configuration,count=re.subn(r'(\bversionName\s+(?:=\s*)?)[\"\'][^\"\']*[\"\']',lambda m:m[1]+'\"'+version+'\"',configuration)
    if count!=1:raise ValueError('Expected one explicit Android versionName; reconcile the build configuration first.')
    manifest=root/'android/app/src/main/AndroidManifest.xml'
    tree=ET.parse(manifest);app=tree.getroot().find('application')
    if app is None:raise ValueError('Android application not found.')
    app.set(A+'allowBackup','false');app.set(A+'usesCleartextTraffic','false')
    app.set(A+'icon','@mipmap/ic_launcher');app.set(A+'roundIcon','@mipmap/ic_launcher_round')
    activity=next((n for n in app.findall('activity') if n.get(A+'name','').endswith('MainActivity')),None)
    if activity is None:raise ValueError('Android MainActivity not found.')
    for node in list(activity):
        if node.tag=='intent-filter' and node.get(A+'label')=='Nabu verified links':activity.remove(node)
    if origin:
        links=ET.SubElement(activity,'intent-filter',{A+'autoVerify':'true',A+'label':'Nabu verified links'})
        ET.SubElement(links,'action',{A+'name':'android.intent.action.VIEW'})
        for category in ('DEFAULT','BROWSABLE'):ET.SubElement(links,'category',{A+'name':'android.intent.category.'+category})
        for route in ('/w/','/review','/friends','/library','/read','/words'):
            ET.SubElement(links,'data',{A+'scheme':'https',A+'host':urlparse(origin).hostname,A+('pathPrefix' if route.endswith('/') else 'path'):route})
    ET.indent(tree);tree.write(manifest,encoding='utf-8',xml_declaration=True)
    gradle.write_text(configuration)
    resources=root/'android/app/src/main/res'
    shutil.copytree(root/'mobile/assets/android',resources,dirs_exist_ok=True)
    (resources/'drawable').mkdir(exist_ok=True)
    shutil.copyfile(root/'mobile/assets/splash.png',resources/'drawable/splash.png')


def configure_ios(root:Path,origin:str,capture_group:str|None=None):
    version=release_version(root)
    folder=root/'ios/App/App';info=folder/'Info.plist'
    data=plistlib.loads(info.read_bytes())
    data['CFBundleDisplayName']='Nabu'
    data['CFBundleShortVersionString']=version
    # No arbitrary loads or ATS exceptions. Backend requests must use HTTPS.
    if data.get('NSAppTransportSecurity',{}).get('NSAllowsArbitraryLoads'):
        raise ValueError('Remove NSAllowsArbitraryLoads before preparing a release.')
    if origin:data['WKAppBoundDomains']=['localhost',urlparse(origin).hostname]
    else:data.pop('WKAppBoundDomains',None)
    info.write_bytes(plistlib.dumps(data))
    entitlement=folder/'Nabu.entitlements'
    ent=plistlib.loads(entitlement.read_bytes()) if entitlement.exists() else {}
    if origin:ent['com.apple.developer.associated-domains']=['applinks:'+urlparse(origin).hostname]
    else:ent.pop('com.apple.developer.associated-domains',None)
    entitlement.write_bytes(plistlib.dumps(ent))
    project=root/'ios/App/App.xcodeproj/project.pbxproj'
    text=ios_version_settings(project.read_text(),version)
    if 'CODE_SIGN_ENTITLEMENTS = App/Nabu.entitlements;' not in text:
        text=re.sub(r'(\bPRODUCT_BUNDLE_IDENTIFIER = [^;]+;)',r'CODE_SIGN_ENTITLEMENTS = App/Nabu.entitlements;\n\t\t\t\t\1',text)
    project.write_text(text)
    shutil.copyfile(root/'mobile/PrivacyInfo.xcprivacy',root/'ios/App/PrivacyInfo.xcprivacy')
    if not capture_group:print('iOS: add PrivacyInfo.xcprivacy to the App target resources and audit final privacy disclosures before submission.')
    icons=folder/'Assets.xcassets/AppIcon.appiconset';icons.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(root/'mobile/assets/icon-1024.png',icons/'AppIcon-1024.png')
    (icons/'Contents.json').write_text(json.dumps({'images':[{'filename':'AppIcon-1024.png','idiom':'universal','platform':'ios','size':'1024x1024'}],'info':{'author':'xcode','version':1}},indent=2)+'\n')
    splash=folder/'Assets.xcassets/Splash.imageset';splash.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(root/'mobile/assets/splash.png',splash/'splash.png')
    (splash/'Contents.json').write_text(json.dumps({'images':[{'filename':'splash.png','idiom':'universal','scale':'1x'}],'info':{'author':'xcode','version':1}},indent=2)+'\n')
    if capture_group:
        if __package__:
            from .configure_ios_capture import configure_ios_capture
        else:
            from configure_ios_capture import configure_ios_capture
        result=configure_ios_capture(root,capture_group)
        print('iOS: configured '+result['target']+' with explicit app-group handoff. Xcode signing, compile and device acceptance remain required.')


def main():
    info=ROOT/'mobile/build-info.json'
    if not info.exists():raise ValueError('Run npm run mobile:prepare first.')
    origin=json.loads(info.read_text())['apiOrigin']
    if origin:
        u=urlparse(origin)
        if u.scheme!='https' or not u.hostname or u.path or u.query or u.fragment or u.username or u.password:raise ValueError('Invalid backend origin.')
    selected=sys.argv[1:] or ['android','ios'];found=False
    for platform in selected:
        if platform not in ('android','ios'):raise ValueError('Use android or ios.')
        if not (ROOT/platform).exists():continue
        if platform=='android':configure_android(ROOT,origin)
        else:configure_ios(ROOT,origin,os.environ.get('NABU_IOS_APP_GROUP'))
        print('Configured '+platform+' assets and verified-link declarations. Signing is still required.');found=True
    if not found:raise ValueError('No generated native project. Run npm run mobile:init -- android (or ios on macOS).')

if __name__=='__main__':
    try:main()
    except (ValueError,FileNotFoundError,KeyError) as error:
        print(str(error),file=sys.stderr);sys.exit(1)
