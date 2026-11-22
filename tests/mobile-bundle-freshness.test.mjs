/** Source/build consistency fixtures, not native compilation or device evidence. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {nativeBundleInputs,recordNativeBundle,verifyNativeBundle} from '../tools/mobile_bundle_manifest.mjs';
import {copyMobileAssets} from '../tools/mobile_assets.mjs';
import {inspectMobile} from '../tools/mobile_doctor.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

function fixture(t,origin='') {
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'nabu-native-fresh-'));
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 fs.cpSync(path.join(root,'public'),path.join(temp,'public'),{recursive:true});
 for(const name of Object.keys(nativeBundleInputs(root).files))if(!name.startsWith('public/')){
  fs.mkdirSync(path.dirname(path.join(temp,name)),{recursive:true});fs.copyFileSync(path.join(root,name),path.join(temp,name));
 }
 const write=(name,data)=>{fs.mkdirSync(path.dirname(path.join(temp,name)),{recursive:true});fs.writeFileSync(path.join(temp,name),data);};
 write('mobile/www/index.html','<!doctype html><html><body>Native document fixture</body></html>');
 copyMobileAssets(temp);
 const info={version:'fixture',apiOrigin:origin,offlineOnly:!origin,bundled:true,bundle:recordNativeBundle(temp,origin)};
 const saveInfo=()=>write('mobile/build-info.json',JSON.stringify(info));saveInfo();
 write('android/app/build.gradle','fixture');write('android/gradlew','fixture');
 write('sdk/platforms/android-36/android.jar','fixture');write('sdk/build-tools/36.0.0/placeholder','fixture');
 const doctor=()=>inspectMobile({root:temp,platform:'android',offline:!origin,nodeVersion:'24.0.0',host:'linux',
  env:{ANDROID_HOME:path.join(temp,'sdk'),...(origin?{NABU_API_ORIGIN:origin}:{})},resolve:()=>true,
  run:name=>({status:0,stdout:name==='javac'?'javac 21.0.0':'openjdk version 21.0.0'})});
 return {temp,write,info,saveInfo,doctor};
}

test('native bundle records current public and bridge inputs and valid fixture passes the source gate',t=>{
 const f=fixture(t);assert.equal(verifyNativeBundle(f.temp,'').ok,true);
 for(const name of ['public/nabu-core.js','public/nabu-circuit-ui.js','public/index.html','mobile/transport.mjs','package.json','tools/build_standalone.py'])assert.ok(f.info.bundle.inputs.files[name],name);
 for(const lock of ['package-lock.json','npm-shrinkwrap.json'])if(fs.existsSync(path.join(root,lock)))assert.ok(f.info.bundle.inputs.files[lock],lock);
 assert.equal(f.doctor().checks.find(c=>c.id==='bundle-fresh').ok,true);
 assert.equal(f.doctor().ready,true,'Only this fixture has simulated complete tooling; no compiler was run.');
});

test('changing a generated native document fails readiness even when backend and media are unchanged',t=>{
 const f=fixture(t);f.write('mobile/www/index.html','A stale or altered document');
 const result=verifyNativeBundle(f.temp,'');assert.equal(result.ok,false);assert.equal(result.documentMatches,false);
 const doctor=f.doctor();assert.equal(doctor.checks.find(c=>c.id==='build-origin').ok,true);
 assert.equal(doctor.checks.find(c=>c.id==='assets').ok,true);assert.equal(doctor.ready,false);
});

test('changing native bridge or learner source after preparation requires a new bundle',t=>{
 const f=fixture(t);
 for(const name of ['mobile/transport.mjs','public/nabu-circuit-ui.js'])fs.appendFileSync(path.join(f.temp,name),'\n// changed after build\n');
 const result=verifyNativeBundle(f.temp,'');assert.equal(result.ok,false);
 assert.deepEqual(result.changedInputs,['mobile/transport.mjs','public/nabu-circuit-ui.js']);
 assert.equal(f.doctor().ready,false);
});

test('adding a new maintained source is also a stale native build',t=>{
 const f=fixture(t);f.write('public/new-language-support.js','export const language = "fixture";');
 const result=verifyNativeBundle(f.temp,'');assert.equal(result.ok,false);
 assert.ok(result.changedInputs.includes('public/new-language-support.js'));
});

test('editing only the advertised backend cannot relabel a bundle built for another server',t=>{
 const f=fixture(t,'https://nabu.example');f.info.apiOrigin='https://another.example';f.saveInfo();
 const result=verifyNativeBundle(f.temp,'https://another.example');assert.equal(result.ok,false);assert.match(result.reason,/backend differs/);
});

test('legacy origin-only metadata and inconsistent source fingerprints require a rebuild',t=>{
 const f=fixture(t);const bundle=f.info.bundle;delete f.info.bundle;f.saveInfo();
 assert.equal(verifyNativeBundle(f.temp,'').ok,false);
 f.info.bundle=bundle;f.info.bundle.inputs.files['mobile/transport.mjs']='0'.repeat(64);f.saveInfo();
 assert.equal(verifyNativeBundle(f.temp,'').ok,false);
});
