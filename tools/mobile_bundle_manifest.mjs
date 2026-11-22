/** Verify that the native document was built from the current maintained inputs.
 * This is a reproducibility check, not a signature, compiler or device result.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const fixedInputs=['package.json','capacitor.config.json',
 'data/graph-integrity.json','tools/prepare_mobile.mjs','tools/mobile_assets.mjs',
 'tools/mobile_bundle_manifest.mjs','tools/build_standalone.py','tools/build_about.py',
 'tools/startup.js','tools/index.template.html','tools/repair.js'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const canonical=files=>JSON.stringify(Object.fromEntries(Object.keys(files).sort().map(name=>[name,files[name]])));

export function nativeBundleInputs(root) {
 const names=new Set(fixedInputs);
 for(const lock of ['package-lock.json','npm-shrinkwrap.json'])if(fs.existsSync(path.join(root,lock)))names.add(lock);
 function collect(folder,recursive,pattern) {
  for(const item of fs.readdirSync(path.join(root,folder),{withFileTypes:true})) {
   const name=folder+'/'+item.name;
   if(item.isSymbolicLink())throw new Error('Native build inputs must not be symbolic links: '+name);
   if(item.isDirectory()&&recursive)collect(name,true,pattern);
   else if(item.isFile()&&pattern.test(item.name))names.add(name);
  }
 }
 collect('public',true,/\.(?:html|css|js|mjs|json)$/);
 collect('mobile',false,/\.mjs$/);
 for(const name of ['public/index.html','mobile/entry.mjs','mobile/transport.mjs','mobile/inbound-capture.mjs','mobile/file-export.mjs'])names.add(name);
 const files={};
 for(const name of [...names].sort()) {
  const input=path.join(root,name),stat=fs.lstatSync(input);
  if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Native build input is not a regular file: '+name);
  files[name]=hash(fs.readFileSync(input));
 }
 return {schemaVersion:1,sha256:hash(canonical(files)),files};
}

export function recordNativeBundle(root,apiOrigin) {
 const bytes=fs.readFileSync(path.join(root,'mobile/www/index.html'));
 return {schemaVersion:1,apiOrigin,inputs:nativeBundleInputs(root),
  document:{path:'mobile/www/index.html',bytes:bytes.length,sha256:hash(bytes)}};
}

export function verifyNativeBundle(root,apiOrigin) {
 try {
  const info=JSON.parse(fs.readFileSync(path.join(root,'mobile/build-info.json'),'utf8'));
  const record=info.bundle;
  if(record?.schemaVersion!==1||record.inputs?.schemaVersion!==1||
     record.document?.path!=='mobile/www/index.html'||!record.inputs.files||
     record.inputs.sha256!==hash(canonical(record.inputs.files)))
   return {ok:false,reason:'Native bundle provenance is missing or invalid. Run mobile:prepare.'};
  if(info.apiOrigin!==apiOrigin||record.apiOrigin!==apiOrigin)
   return {ok:false,reason:'The recorded native backend differs from the requested configuration. Rebuild the native bundle.'};
  const current=nativeBundleInputs(root),changedInputs=[...new Set([...Object.keys(record.inputs.files),...Object.keys(current.files)])]
   .filter(name=>record.inputs.files[name]!==current.files[name]).sort();
  const document=fs.readFileSync(path.join(root,record.document.path));
  const documentMatches=document.length===record.document.bytes&&hash(document)===record.document.sha256;
  return {ok:changedInputs.length===0&&documentMatches,changedInputs,documentMatches,
   reason:changedInputs.length?'Native application inputs changed. Run mobile:prepare.':
    documentMatches?'':'The bundled native document changed after its build. Run mobile:prepare.'};
 }catch(error){return {ok:false,reason:'Native bundle verification failed: '+error.message};}
}
