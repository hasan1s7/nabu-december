import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {backend,page,document,until} from './lexa-fixture.mjs';
import {puzzleCatalog,composePieces} from '../public/lexama-composition.js';
function composedBackend(code='ar',extra={}){
 const api=backend([document(code,0,extra)]),original=api.fetch;
 api.composeRequests=[];
 api.fetch=async(path,opts)=>{
  if(path==='/api/lexa/compose'){
   const body=JSON.parse(opts.body);api.composeRequests.push(body);
   if(api.delayCompose)await api.delayCompose;
   return {ok:true,status:200,json:async()=>composePieces(puzzleCatalog.packs.find(p=>p.id===body.puzzleId),body.pieceIds)};
  }
  if(path.includes('/structure?')){
   const params=new URL(path,'http://nabu.test').searchParams;
   const p=spawnSync('python3',['-c',"import json,sys;from lexa_structure import project_structure;x=json.load(sys.stdin);print(json.dumps(project_structure(x['doc'],x['start'],x['end'])))"],{cwd:new URL('../',import.meta.url),input:JSON.stringify({doc:api.state.texts[0],start:Number(params.get('start')),end:Number(params.get('end'))}),encoding:'utf8'});
   assert.equal(p.status,0,p.stderr);
   return {ok:true,status:200,json:async()=>({...JSON.parse(p.stdout),binding:api.state.texts[0]._nabu})};
  }
  return original(path,opts);
 };
 return api;
}
for(const pack of puzzleCatalog.packs)test(pack.language+' assembles, saves a new source, and preserves original + null mode',async()=>{
 const api=composedBackend(pack.language),original=api.state.texts[0],ui=await page(api);
 try{
  ui.click('[data-nabu="puzzle-open"]');
  assert.equal(ui.w.document.querySelector('[data-puzzle-language]').value,pack.language);
  const recipe=pack.recipes[0];
  for(const id of recipe.order)ui.click('[data-nabu="puzzle-add"][data-piece="'+id+'"]');
  assert.equal(ui.w.document.querySelector('.puzzle-output').textContent,recipe.output);
  ui.click('[data-nabu="puzzle-save"]');await until(()=>api.state.texts.length===2);
  const added=api.state.texts[1];assert.equal(added.text,recipe.output);
  assert.equal(api.state.texts[0].text,original.text);
  assert.equal(added.composition.assessmentEvidenceCreated,false);
  assert.equal(added.composition.assisted,true);assert.equal(api.jobs.size,0);
  assert.equal(api.workspace.workspace.productMode,null);assert.equal(api.composeRequests.length,1);
  ui.click('#sheet .t');ui.click('[data-nabu="term"]');await until(()=>api.jobs.size===1&&Object.values(ui.w.NabuLexa.source().gloss).some(x=>x._nabu));
  assert.equal([...api.jobs.values()][0].sourceRef.language,pack.language);
  ui.click('[data-nabu="keep"]');await until(()=>api.requests.some(x=>x.path==='/api/circuit/keep'));
  ui.click('[data-nabu="practice"]');await until(()=>api.workspace.workspace.space==='practice');
  assert.equal(api.workspace.workspace.sourceRef.language,pack.language);assert.equal(api.workspace.workspace.productMode,null);
  assert.deepEqual(ui.errors,[]);
 }finally{ui.close();}
});
test('language selection, alternate recipes, reorder buttons, and highlighting work',async()=>{
 const ui=await page(composedBackend('en'));
 try{
  ui.click('[data-nabu="puzzle-open"]');
  const select=ui.w.document.querySelector('[data-puzzle-language]');select.value='ar';select.dispatchEvent(new ui.w.Event('change',{bubbles:true}));
  ui.click('[data-nabu="puzzle-example"]');assert.equal(ui.w.document.querySelector('.puzzle-output').textContent,'كَتَبَ');
  assert.equal(ui.w.document.querySelectorAll('.puzzle-lit').length,3);
  ui.click('[data-nabu="puzzle-move"][data-index="0"][data-delta="1"]');
  assert.match(ui.w.document.querySelector('.puzzle-result').textContent,/different order/);
  assert.equal(ui.w.document.querySelector('[data-nabu="puzzle-save"]').disabled,true);
  ui.click('[data-nabu="puzzle-example"]');assert.equal(ui.w.document.querySelector('.puzzle-output').textContent,'دَرَسَ');
  ui.click('[data-nabu="puzzle-clear"]');assert.equal(ui.w.document.querySelectorAll('.puzzle-slot').length,0);
 }finally{ui.close();}
});
test('drag and drop can place and reorder, and rejects external identities',async()=>{
 const ui=await page(composedBackend('en'));
 try{
  ui.click('[data-nabu="puzzle-open"]');
  const recipe=puzzleCatalog.packs.find(p=>p.language==='en').recipes[0];
  const transfer={data:{},setData(k,v){this.data[k]=v},getData(k){return this.data[k]||''}};
  function drag(selector){const e=new ui.w.Event('dragstart',{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:transfer});ui.w.document.querySelector(selector).dispatchEvent(e);}
  function drop(selector){const e=new ui.w.Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:transfer});ui.w.document.querySelector(selector).dispatchEvent(e);}
  for(const id of recipe.order){drag('[data-puzzle-drag="'+id+'"]');drop('.puzzle-tray');}
  assert.equal(ui.w.document.querySelector('.puzzle-output').textContent,recipe.output);
  drag('[data-puzzle-position="0"]');drop('.puzzle-tray');
  assert.match(ui.w.document.querySelector('.puzzle-result').textContent,/different order/);
  transfer.setData('application/x-lexama-piece',JSON.stringify({piece:'foreign'}));drop('.puzzle-tray');
  assert.equal(ui.w.document.querySelectorAll('.puzzle-slot').length,recipe.order.length);
 }finally{ui.close();}
});
test('Arabic source diagram can reconstruct and save exact source separately',async()=>{
 const api=composedBackend('ar',{text:'فكلمتلكياهم'}),ui=await page(api);
 try{
  ui.click('#sheet .t');ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('[data-nabu="puzzle-source"]'));
  ui.click('[data-nabu="puzzle-source"]');ui.click('[data-nabu="puzzle-example"]');
  assert.equal(ui.w.document.querySelector('.puzzle-output').textContent,'فكلمتلكياهم');
  ui.click('[data-nabu="puzzle-save"]');await until(()=>api.state.texts.length===2);
  assert.equal(api.state.texts[0].text,api.state.texts[1].text);
  assert.notEqual(api.state.texts[0].id,api.state.texts[1].id);
  assert.equal(api.state.texts[1].composition.parent.clientId,api.state.texts[0].id);
  assert.equal(api.composeRequests.length,0);
 }finally{ui.close();}
});
test('closing the dialog during server validation prevents stale source creation',async()=>{
 const api=composedBackend('es');let release;api.delayCompose=new Promise(r=>release=r);const ui=await page(api);
 try{
  ui.click('[data-nabu="puzzle-open"]');ui.click('[data-nabu="puzzle-example"]');ui.click('[data-nabu="puzzle-save"]');
  await until(()=>api.composeRequests.length===1);ui.click('[data-nabu="close"]');release();
  await new Promise(r=>setTimeout(r,30));assert.equal(api.state.texts.length,1);assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,true);
 }finally{release();ui.close();}
});
