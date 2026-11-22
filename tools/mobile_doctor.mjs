/** Diagnose the selected native target without treating another OS as required. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {validateAPIOrigin} from '../public/nabu-links.js';
import {verifyMobileAssets} from './mobile_assets.mjs';
import {verifyNativeBundle} from './mobile_bundle_manifest.mjs';

export function parseDoctorOptions(args) {
 const options={platform:'all',offline:false,json:false};
 for(let i=0;i<args.length;i++){
  if(args[i]==='--platform')options.platform=args[++i];
  else if(args[i]==='--offline')options.offline=true;
  else if(args[i]==='--json')options.json=true;
  else throw new Error('Use --platform android|ios|all, --offline and/or --json.');
 }
 if(!['android','ios','all'].includes(options.platform))throw new Error('Choose --platform android, ios or all.');
 return options;
}

export function inspectMobile({root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),
 platform='all',offline=false,env=process.env,host=process.platform,nodeVersion=process.versions.node,
 run=(command,args)=>spawnSync(command,args,{encoding:'utf8'}),resolve=name=>import.meta.resolve(name)}={}) {
 const checks=[];
 const check=(id,label,ok,detail='')=>checks.push({id,label,ok:!!ok,...(detail?{detail}:{})});
 const has=file=>fs.existsSync(path.join(root,file));
 check('node','Node >=22',Number(nodeVersion.split('.')[0])>=22);
 let cfg;try{cfg=JSON.parse(fs.readFileSync(path.join(root,'capacitor.config.json'),'utf8'));}catch{}
 check('bundled','Bundled webDir; no remote document navigation',cfg?.webDir==='mobile/www'&&!cfg?.server?.url&&!cfg?.server?.allowNavigation);
 const packages=['@capacitor/cli','@capacitor/core','@capacitor/app','@capacitor/share','@capacitor/filesystem','esbuild'];
 if(platform!=='ios')packages.push('@capacitor/android');
 if(platform!=='android')packages.push('@capacitor/ios');
 for(const name of packages){let present=false;try{resolve(name+'/package.json');present=true;}catch{}check('package:'+name,'Installed '+name,present);}
 let origin='',originOK=false;try{origin=validateAPIOrigin(env.NABU_API_ORIGIN||'',{allowEmpty:offline});originOK=true;}catch{}
 check('backend',offline?'Explicit offline build or configured HTTPS backend':'HTTPS account backend configured',originOK);
 check('web','Prepared bundled mobile entry',has('mobile/www/index.html'));
 let assets;try{assets=verifyMobileAssets(root);}catch(error){assets={ok:false,missing:[],changed:[],error:error.message};}
 check('assets','All public media bundled and current',assets.ok,assets.ok?'':JSON.stringify(assets));
 let info;try{info=JSON.parse(fs.readFileSync(path.join(root,'mobile/build-info.json'),'utf8'));}catch{}
 check('build-origin','Bundled backend matches requested configuration',!!info&&originOK&&info.apiOrigin===origin,
  'Run mobile:prepare again after changing NABU_API_ORIGIN.');
 const bundle=verifyNativeBundle(root,origin);
 check('bundle-fresh','Native document matches current source and build configuration',bundle.ok,bundle.reason);
 if(platform!=='ios'){
  const sdk=env.ANDROID_HOME||env.ANDROID_SDK_ROOT;
  check('android-sdk','Android SDK directory',!!sdk&&fs.existsSync(sdk));
  let compileSdk='36';try{compileSdk=fs.readFileSync(path.join(root,'android/variables.gradle'),'utf8').match(/compileSdkVersion\s*=\s*(\d+)/)?.[1]||compileSdk;}catch{}
  check('android-platform','Android compile SDK '+compileSdk,!!sdk&&fs.existsSync(path.join(sdk,'platforms','android-'+compileSdk,'android.jar')));
  check('android-build-tools','Android build tools',!!sdk&&fs.existsSync(path.join(sdk,'build-tools'))&&fs.readdirSync(path.join(sdk,'build-tools')).length>0);
  check('java','Java runtime',run('java',['-version']).status===0);
  const compiler=run('javac',['-version']);
  const javacVersion=String(compiler.stdout||compiler.stderr||'').match(/javac\s+(\d+)/);
  check('javac','Java compiler >=21 (a JRE alone cannot compile)',compiler.status===0&&!!javacVersion&&Number(javacVersion[1])>=21);
  check('android-project','Generated Android project',has('android/app/build.gradle')&&has('android/gradlew'));
 }
 if(platform!=='android'){
  check('macos','macOS host for local iOS build',host==='darwin');
  const xcode=host==='darwin'?run('xcodebuild',['-version']):{};
  const version=String(xcode.stdout||'').match(/Xcode\s+(\d+)(?:\.(\d+))?/);
  check('xcode','Xcode >=26.0 for Capacitor 8',xcode.status===0&&!!version&&Number(version[1])>=26);
  check('ios-project','Generated Xcode project',has('ios/App/App.xcodeproj/project.pbxproj'));
  const group=env.NABU_IOS_APP_GROUP||'';
  check('ios-app-group','Explicit provisioned iOS capture app-group identifier',/^group\.[A-Za-z0-9][A-Za-z0-9.-]{2,150}$/.test(group)&&!group.includes('..'),
   'Set NABU_IOS_APP_GROUP to the app group enabled for both signed targets.');
  let capture;try{capture=JSON.parse(fs.readFileSync(path.join(root,'ios/App/.nabu-capture-managed.json'),'utf8'));}catch{}
  const required=['App/NabuCaptureStore.swift','App/NabuCapturePlugin.swift','App/NabuBridgeViewController.swift','NabuShare/ShareViewController.swift','App/PrivacyInfo.xcprivacy'];
  const current=capture?.schemaVersion===1&&!!group&&capture.appGroup===group&&required.every(file=>{
   try{return createHash('sha256').update(fs.readFileSync(path.join(root,'ios/App',file))).digest('hex')===capture.files?.[file];}catch{return false;}
  });
  check('ios-capture','Configured, current iOS share target and local plugin',current,
   'Run configure_native.mjs ios after setting the app group; this check is not a Swift compile or device test.');
 }
 return {schemaVersion:1,platform,offlineOnly:!origin,ready:checks.every(item=>item.ok),checks,
  boundary:'Tooling and packaged-asset checks only. No compile, signing, account persistence, device or store acceptance is inferred.'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const options=parseDoctorOptions(process.argv.slice(2)),result=inspectMobile(options);
  if(options.json)console.log(JSON.stringify(result,null,2));
  else{for(const c of result.checks)console.log((c.ok?'PASS ':'NEEDS ')+c.label+(c.detail&&!c.ok?' — '+c.detail:''));console.log(result.boundary);}
  process.exitCode=result.ready?0:1;
 }catch(error){console.error(error.message);process.exitCode=1;}
}
