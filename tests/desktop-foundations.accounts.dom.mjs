import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {buildSync} from 'esbuild';
import {LANGUAGES} from '../public/nabu-core.js';
import {backend,page,document,until} from './lexa-fixture.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const modules=['10-core.js','20-state-and-library.js','30-views.js','40-claude.js','50-tutorial.js','60-system-language.js','70-events.js','80-nabu.js'];
// Verify changed source without modifying the shared generated shipping assets.
const bundle=buildSync({stdin:{contents:readFileSync(new URL('../lexa/src/00-imports.js',import.meta.url),'utf8')+modules.map(name=>readFileSync(new URL('../lexa/src/'+name,import.meta.url),'utf8')).join('\n'),resolveDir:root,sourcefile:'lexa-entry.js'},bundle:true,format:'iife',target:'es2022',write:false}).outputFiles[0].text;
const guestKey='nabu-lexa:guest-v1';
const snapshot=docs=>({v:3,texts:docs,view:'library',sys:'en',positions:{}});
let baselineBundle=null;try{baselineBundle=execFileSync('git',['show','be9cf2d:public/lexa.js'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:16*1024*1024});}catch{/* A source ZIP without history cannot prove a prior-bundle upgrade. */}

test('populated prior-bundle browser state and an unacknowledged save survive the client upgrade',{skip:!baselineBundle},async()=>{
 const api=backend([document('fr',0,{notes:{Je:'old note'},status:{Je:2}})],{available:false}),base=api.fetch;let lost=true;
 api.fetch=async(path,opts)=>{const result=await base(path,opts);if(path==='/api/lexa/state'&&opts?.method==='POST'&&lost){lost=false;throw Error('accepted but acknowledgement lost');}return result;};
 const old=await page(api,{bundle:baselineBundle}),local={};let desired;
 try{
  desired=old.w.NabuLexa.snapshot();desired.texts[0].notes.pending='new note awaiting confirmation';desired.positions={'text-0':{start:0,end:2,kind:'term',anchorStart:0,anchorEnd:2}};desired.customSetting={retained:'legacy'};
  await assert.rejects(old.w.NabuLexa.client.saveSnapshot(desired),/acknowledgement lost/);
  for(let i=0;i<old.w.localStorage.length;i++){const key=old.w.localStorage.key(i);local[key]=old.w.localStorage.getItem(key);}
 }finally{old.close();}
 const upgraded=await page(api,{bundle,local});try{
  assert.equal(upgraded.w.NabuLexa.client.paused,true);assert.equal(upgraded.w.NabuLexa.snapshot().texts[0].notes.pending,'new note awaiting confirmation');assert.equal(upgraded.w.NabuLexa.snapshot().texts[0].status.Je,2);assert.equal(upgraded.w.NabuLexa.snapshot().customSetting.retained,'legacy');
  const before=api.revision;await upgraded.w.NabuLexa.client.retry();assert.equal(api.revision,before);const saves=api.requests.filter(x=>x.path==='/api/lexa/state'&&x.method==='POST');assert.equal(saves.length,2);assert.deepEqual(saves[1].body,saves[0].body);assert.equal(upgraded.w.localStorage.getItem(upgraded.w.NabuLexa.client.key('pending-state')),null);
  assert.deepEqual(JSON.parse(JSON.stringify(upgraded.w.NabuLexa.snapshot().positions)),JSON.parse(JSON.stringify(desired.positions)));assert.deepEqual(upgraded.errors,[]);
 }finally{upgraded.close();}
});

for(const [code] of LANGUAGES)test(`guest import ${code}: original, notes, manual marks and exact position survive; retry adds nothing`,async()=>{
 const original=snapshot([document('en',1)]),incoming=snapshot([document(code,0,{notes:{first:'private note'},status:{first:2}})]);incoming.positions['text-0']={start:0,end:2,kind:'term'};
 const ui=await page(backend([],{guest:true}),{bundle,local:{[guestKey]:original}});try{
  assert.equal(ui.w.NabuLexa.snapshot().texts.length,1);await ui.w.NabuLexa.previewImport(incoming);assert.equal(ui.w.NabuLexa.snapshot().texts.length,1);ui.click('#nabu-confirm-import');await until(()=>ui.w.NabuLexa.snapshot().texts.length===2);
  const current=ui.w.NabuLexa.snapshot(),added=current.texts[1];assert.equal(added.text,incoming.texts[0].text);assert.equal(added.notes.first,'private note');assert.equal(added.status.first,2);assert.deepEqual(JSON.parse(JSON.stringify(current.positions[added.id])),incoming.positions['text-0']);
  const archive=JSON.parse(ui.w.localStorage.getItem('nabu-lexa:guest-import-archives'));assert.deepEqual(archive[0].snapshot,incoming);
  await ui.w.NabuLexa.previewImport(incoming);ui.click('#nabu-confirm-import');await until(()=>ui.w.document.querySelector('#nabu-dialog').hidden);assert.equal(ui.w.NabuLexa.snapshot().texts.length,2);assert.equal(JSON.parse(ui.w.localStorage.getItem('nabu-lexa:guest-import-archives')).length,1);assert.deepEqual(ui.errors,[]);
 }finally{ui.close();}
});

test('guest import quota failure preserves both active and durable original without false success',async()=>{
 const original=snapshot([document('en',1)]),ui=await page(backend([],{guest:true}),{bundle,local:{[guestKey]:original}});try{
  const before=JSON.stringify(ui.w.NabuLexa.snapshot()),durable=ui.w.localStorage.getItem(guestKey),set=ui.w.Storage.prototype.setItem;
  ui.w.Storage.prototype.setItem=function(key,value){if(key===guestKey)throw Error('fixture quota');return set.call(this,key,value);};
  await ui.w.NabuLexa.previewImport(snapshot([document('ar')]));ui.click('#nabu-confirm-import');await until(()=>ui.w.document.querySelector('#nabu-dialog-message').textContent.includes('fixture quota'));
  assert.equal(JSON.stringify(ui.w.NabuLexa.snapshot()),before);assert.equal(ui.w.localStorage.getItem(guestKey),durable);assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,false);assert.equal(ui.w.document.querySelector('#nabu-confirm-import').disabled,false);
 }finally{ui.close();}
});

test('guest import beyond combined bounds leaves the current library and original archives unchanged',async()=>{
 const original=snapshot(Array.from({length:100},(_,i)=>document('en',i))),ui=await page(backend([],{guest:true}),{bundle,local:{[guestKey]:original}});try{
  const before=JSON.stringify(ui.w.NabuLexa.snapshot()),durable=ui.w.localStorage.getItem(guestKey);await ui.w.NabuLexa.previewImport(snapshot([document('fr',101)]));ui.click('#nabu-confirm-import');await until(()=>ui.w.document.querySelector('#nabu-dialog-message').textContent.includes('100 texts'));
  assert.equal(JSON.stringify(ui.w.NabuLexa.snapshot()),before);assert.equal(ui.w.localStorage.getItem(guestKey),durable);assert.equal(ui.w.localStorage.getItem('nabu-lexa:guest-import-archives'),null);
 }finally{ui.close();}
});

test('Lexa recovery matches the server contract and displays the replacement only in the verified guest session',async()=>{
 const api=backend([],{guest:true}),base=api.fetch,requests=[],recovery='fixture-recovery-code-that-is-long-enough';
 api.fetch=async(path,opts)=>{if(path!=='/api/recover')return base(path,opts);requests.push(JSON.parse(opts.body));return {ok:true,status:200,json:async()=>({ok:true,recoveryCode:recovery})};};
 const ui=await page(api,{bundle});try{
  ui.click('[data-nabu="account"]');ui.click('[data-nabu="recover-account"]');const form=ui.w.document.querySelector('#nabu-recover');form.elements.handle.value='alice';form.elements.code.value='old-code-that-is-long-enough';form.elements.password.value='new password 123';form.dispatchEvent(new ui.w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>ui.w.document.querySelector('#nabu-recovery-code'));assert.equal(requests.length,1);assert.equal(requests[0].handle,'alice');assert.equal(ui.w.NabuLexa.client.session.user,null);assert.equal(ui.w.document.querySelector('#nabu-recovery-code').textContent,recovery);assert.equal(JSON.stringify(ui.w.NabuLexa.snapshot()).includes(recovery),false);
  for(let i=0;i<ui.w.localStorage.length;i++)assert.equal(ui.w.localStorage.getItem(ui.w.localStorage.key(i)).includes(recovery),false);
 }finally{ui.close();}
});

test('Lexa replacement recovery requests bind to the account and discard a late code after switching',async()=>{
 const api=backend(),base=api.fetch;let finish,request;api.fetch=async(path,opts)=>{if(path!=='/api/account/recovery')return base(path,opts);request=opts;return {ok:true,status:200,json:()=>new Promise(resolve=>finish=resolve)};};
 const ui=await page(api,{bundle});try{
  ui.click('[data-nabu="account"]');ui.click('[data-nabu="rotate-recovery"]');const form=ui.w.document.querySelector('#nabu-rotate-recovery');form.elements.password.value='old password 123';form.dispatchEvent(new ui.w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>finish);
  assert.equal(request.headers['X-Nabu-Account'],'account-a');assert.equal(request.headers['X-CSRF-Token'],'csrf-a');api.session.user={id:'account-b',handle:'bob'};api.session.csrf='csrf-b';await ui.w.NabuLexa.client.refreshSession();finish({recoveryCode:'never-display-other-account-secret'});await new Promise(resolve=>setTimeout(resolve,10));assert.equal(ui.w.document.querySelector('#nabu-recovery-code'),null);assert.equal(ui.w.document.body.textContent.includes('never-display'),false);
 }finally{ui.close();}
});
