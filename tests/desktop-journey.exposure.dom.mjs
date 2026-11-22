import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import {parseTextImport} from '../public/nabu-source-intake.js';
import {backend,page,document,until} from './lexa-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const modules=['10-core.js','20-state-and-library.js','30-views.js','40-claude.js','50-tutorial.js','60-system-language.js','70-events.js','80-nabu.js'];
// Expose the existing production reconciliation function only in this in-memory
// test bundle. Shipping assets and the public reader API remain untouched.
const bundle=buildSync({stdin:{contents:readFileSync(new URL('../lexa/src/00-imports.js',import.meta.url),'utf8')+modules.map(name=>readFileSync(new URL('../lexa/src/'+name,import.meta.url),'utf8')).join('\n')+'\nwindow.__finishExposureTest = nabuFinishExposures;',resolveDir:root,sourcefile:'lexa-entry.js'},bundle:true,format:'iife',target:'es2022',write:false}).outputFiles[0].text;
const plain=value=>JSON.parse(JSON.stringify(value));

for(const field of ['variety','sourceImport','media'])test(`pending displayed help cannot move to a new ${field} source reference with identical text`,async()=>{
 const api=backend([document('en',0,{text:'read here',gloss:{read:{v:10,m:'Visible legacy help',d:[],p:[]}}})]),base=api.fetch;api.failExposure=true;
 let permitCurrentRevision=null;
 api.fetch=async(path,options)=>{const result=await base(path,options);if(path==='/api/lexa/exposures'&&permitCurrentRevision!==null&&JSON.parse(options.body).expectedRevision===permitCurrentRevision)return {ok:true,status:200,json:async()=>({receipt:true})};return result;};
 const ui=await page(api,{bundle});try{
  ui.click('#sheet .t');await until(()=>ui.w.document.querySelector('#nabu-source').textContent.includes('receipt unresolved'));if(ui.w.NabuLexa.client.running)await ui.w.NabuLexa.client.running;
  const sent=ui.w.NabuLexa.snapshot(),remote=plain(sent),text=remote.texts[0],oldRef=plain(text._nabu.sourceRef),oldHash=text._nabu.sourceHash;
  if(field==='variety')text.variety='A changed learner-declared context';
  else if(field==='media')text.media={kind:'audio',url:'https://example.invalid/changed.ogg'};
  else text.sourceImport=parseTextImport(text.text,'new-original.txt').sourceImport;
  text._nabu.sourceRef={...oldRef,contentId:oldRef.contentId+'-changed-'+field};text._nabu.revision++;
  text._nabu.correction={historicalDataPreserved:true,activeSourceBoundDataReset:true,activePositionReset:true};text.gloss={};text.lines={};text.notes={};text.status={};remote.positions={};
  // Simulate the actual canonical correction receipt already accepted by the
  // server. Text/hash stay identical; its immutable context reference changes.
  ui.w.NabuLexa.client.onCanonical({schemaVersion:1,revision:ui.w.NabuLexa.client.revision+1,state:remote},sent);
  assert.equal(ui.w.NabuLexa.source()._nabu.sourceHash,oldHash);assert.notEqual(ui.w.NabuLexa.source()._nabu.sourceRef.contentId,oldRef.contentId);
  permitCurrentRevision=text._nabu.revision;api.failExposure=false;
  const attempts=api.requests.filter(x=>x.path==='/api/lexa/exposures').length;
  await assert.rejects(ui.w.__finishExposureTest(),/original source|source.*changed|different source/i);
  assert.equal(api.requests.filter(x=>x.path==='/api/lexa/exposures').length,attempts,'No retry may attribute previously displayed help to the corrected reference.');
  const pending=JSON.parse(ui.w.localStorage.getItem('nabu-lexa:account:account-a:commands'));
  assert.ok(Object.values(pending).some(body=>body.documentId===text._nabu.documentId&&body.expectedRevision<permitCurrentRevision));
 }finally{ui.close();}
});

test('pending displayed help can retry while its exact source reference remains current',async()=>{
 const api=backend([document('en',0,{text:'read here',gloss:{read:{v:10,m:'Visible legacy help',d:[],p:[]}}})]);api.failExposure=true;
 const ui=await page(api,{bundle});try{
  ui.click('#sheet .t');await until(()=>ui.w.document.querySelector('#nabu-source').textContent.includes('receipt unresolved'));if(ui.w.NabuLexa.client.running)await ui.w.NabuLexa.client.running;
  const source=plain(ui.w.NabuLexa.source()._nabu),attempts=api.requests.filter(x=>x.path==='/api/lexa/exposures').length;api.failExposure=false;
  await ui.w.__finishExposureTest();
  const requests=api.requests.filter(x=>x.path==='/api/lexa/exposures');const original=requests[0].body;
  assert.deepEqual(requests[attempts].body,original,'An uncertain write replays the exact identity and payload first.');
  const revisionChanged=source.revision!==original.expectedRevision;
  assert.equal(requests.length,attempts+(revisionChanged?2:1));assert.equal(requests.at(-1).body.expectedRevision,source.revision);
  if(revisionChanged)assert.notEqual(requests.at(-1).body.requestId,original.requestId);assert.deepEqual(plain(ui.w.NabuLexa.source()._nabu.sourceRef),source.sourceRef);
 }finally{ui.close();}
});

test('exposure source binding is rechecked after asynchronous account preflight',async()=>{
 const api=backend([document('en',0,{text:'read here',gloss:{read:{v:10,m:'Visible legacy help',d:[],p:[]}}})]);api.failExposure=true;
 const ui=await page(api,{bundle});try{
  ui.click('#sheet .t');await until(()=>ui.w.document.querySelector('#nabu-source').textContent.includes('receipt unresolved'));if(ui.w.NabuLexa.client.running)await ui.w.NabuLexa.client.running;
  const client=ui.w.NabuLexa.client,confirm=client.confirm.bind(client),attempts=api.requests.filter(x=>x.path==='/api/lexa/exposures').length;let corrected=false;api.failExposure=false;
  client.confirm=async(...args)=>{
   await confirm(...args);if(corrected)return;corrected=true;
   const sent=ui.w.NabuLexa.snapshot(),remote=plain(sent),text=remote.texts[0];text.variety='Changed during account check';text._nabu.sourceRef={...text._nabu.sourceRef,contentId:'source-changed-during-account-check'};text._nabu.revision++;
   text._nabu.correction={historicalDataPreserved:true,activeSourceBoundDataReset:true,activePositionReset:true};text.gloss={};text.lines={};text.notes={};text.status={};remote.positions={};client.onCanonical({schemaVersion:1,revision:client.revision+1,state:remote},sent);
  };
  await assert.rejects(ui.w.__finishExposureTest(),/original source|source.*changed|different source/i);assert.equal(corrected,true);assert.equal(api.requests.filter(x=>x.path==='/api/lexa/exposures').length,attempts,'A revision change during session confirmation prevents the subsequent exposure write.');
 }finally{ui.close();}
});

test('reference saving remains available with an unresolved historical exposure while optional practice stays paused',async()=>{
 const api=backend([document('en',0,{text:'read here',gloss:{read:{v:10,m:'Visible legacy help',d:[],p:[]}}})]);api.failExposure=true;
 const ui=await page(api,{bundle});try{
  ui.click('#sheet .t');await until(()=>ui.w.document.querySelector('#nabu-source').textContent.includes('receipt unresolved'));if(ui.w.NabuLexa.client.running)await ui.w.NabuLexa.client.running;
  const original=plain(ui.w.NabuLexa.source()._nabu),originalCommand=Object.values(JSON.parse(ui.w.localStorage.getItem('nabu-lexa:account:account-a:commands'))).find(body=>body.documentId===original.documentId&&body.kind==='support-viewed');assert.ok(originalCommand);
  ui.click('[data-act="edit-text"]');ui.w.document.querySelector('#edit-text').value='read corrected';ui.click('[data-act="edit-save"]');await until(()=>ui.w.NabuLexa.source().text==='read corrected');await ui.w.NabuLexa.flush();
  const current=plain(ui.w.NabuLexa.source()._nabu);assert.notEqual(current.sourceRef.contentId,original.sourceRef.contentId);
  ui.click('[data-nabu="keep"]');await until(()=>/Saved in Nabu as a reference|original source changed/.test(ui.w.document.querySelector('#nabu-bar').textContent));
  const kept=api.requests.filter(x=>x.path==='/api/circuit/keep');assert.equal(kept.length,1,'A reference save must not wait for unresolved historical assistance receipts.');assert.equal(kept[0].body.contentId,current.sourceRef.contentId);assert.equal(kept[0].body.mode,'reference');assert.match(ui.w.document.querySelector('#nabu-bar').textContent,/Saved in Nabu as a reference/);
  ui.click('[data-nabu="practice"]');await until(()=>ui.w.document.querySelector('#nabu-bar').textContent.includes('Optional practice is paused'));
  assert.equal(api.requests.some(x=>x.path==='/api/circuit/workspace'&&x.method==='PUT'),false,'Unresolved original-source assistance still prevents the practice handoff.');assert.equal(ui.w.NabuLexa.source().text,'read corrected');
  const pending=JSON.parse(ui.w.localStorage.getItem('nabu-lexa:account:account-a:commands'));assert.ok(Object.values(pending).some(body=>JSON.stringify(body)===JSON.stringify(originalCommand)),'Reference saving must preserve the exact original unresolved command and UUID.');
 }finally{ui.close();}
});
