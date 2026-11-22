import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {LANGUAGES} from '../public/nabu-core.js';
import {checkStructure,structureMarkup} from '../public/lexa-structure-view.js';
import {backend,page,document,until} from './lexa-fixture.mjs';

function projection(item,start=0,end=item.text.length){
 const p=spawnSync('python3',['-c',"import json,sys;from lexa_structure import project_structure;x=json.load(sys.stdin);print(json.dumps(project_structure(x['document'],x['start'],x['end'])))"],{cwd:new URL('../',import.meta.url),input:JSON.stringify({document:item,start,end}),encoding:'utf8'});
 assert.equal(p.status,0,p.stderr);return {...JSON.parse(p.stdout),binding:item._nabu};
}
for(const [code] of LANGUAGES)test(`visual selection ${code}: exact source, unknown analysis, no automatic provider use`,async()=>{
 const api=backend([document(code,0,{...(code==='ar'?{text:'فكلمتلكياهم'}:{})})]);
 const base=api.fetch;
 api.fetch=async(path,opts)=>{
  if(path.includes('/structure?')){const url=new URL(path,'http://nabu.test'),item=api.state.texts[0];return {ok:true,status:200,json:async()=>projection(item,Number(url.searchParams.get('start')),Number(url.searchParams.get('end')))};}
  return base(path,opts);
 };
 const ui=await page(api);try{
  const selected=ui.click('#sheet .t').textContent;
  ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('.nabu-structure'));
  assert.equal(ui.w.document.querySelector('.nabu-structure-source').textContent,selected);
  assert.equal(api.jobs.size,0);
  if(code==='ar'){
   assert.equal(ui.w.document.querySelectorAll('.nabu-piece').length,5);
   ui.click('[data-unit="stem"]');assert.match(ui.w.document.querySelector('.nabu-structure-detail').textContent,/root and pattern work together/i);
   assert.equal(ui.w.document.activeElement.dataset.unit,'stem');
   assert.equal(ui.w.document.querySelectorAll('.nabu-alignment .active').length,2);
  }else assert.match(ui.w.document.querySelector('.nabu-structure-detail').textContent,/No morphological segmentation has been verified/);
  ui.click('[data-nabu="close"]');ui.click('[data-nabu="keep"]');await until(()=>api.requests.some(r=>r.path==='/api/circuit/keep'));
  assert.equal(ui.w.NabuLexa.source().text,api.state.texts[0].text);
  assert.deepEqual(ui.errors,[]);
 }finally{ui.close();}
});
test('mismatched offsets and source identities are withheld, and literal markup remains text',()=>{
 const item=document('en',0,{text:'<img src=x onerror=alert(1)>'});item._nabu={documentId:'doc',revision:1,sourceHash:'hash'};
 const value=projection(item);checkStructure(value,item,{start:0,end:item.text.length});
 assert.doesNotMatch(structureMarkup(value),/<img/);assert.match(structureMarkup(value),/&lt;img/);
 const wrong=structuredClone(value);wrong.units[0].start=1;assert.throws(()=>checkStructure(wrong,item,{start:0,end:item.text.length}),/does not match/);
 wrong.units[0].start=0;wrong.binding.sourceHash='different';assert.throws(()=>checkStructure(wrong,item,{start:0,end:item.text.length}));
});
