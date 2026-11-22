import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {backend,page,document,until} from './lexa-fixture.mjs';
import {checkStructure,structureMarkup} from '../public/lexa-structure-view.js';

function project(item,params){
 const result=spawnSync('python3',['-c',"import json,sys;from lexa_structure import project_structure;x=json.load(sys.stdin);print(json.dumps(project_structure(x['doc'],x['start'],x['end'],x['profile'],x['choice'])))"],{cwd:new URL('../',import.meta.url),input:JSON.stringify({doc:item,start:Number(params.get('start')),end:Number(params.get('end')),profile:params.get('profile'),choice:params.has('choice')?Number(params.get('choice')):null}),encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);return {...JSON.parse(result.stdout),binding:item._nabu};
}
test('real reader explores alternatives, shows provenance, and keeps the original selection',async()=>{
 const api=backend([document('ar',0,{text:'وبمدرستهم'})]);const original=api.fetch;
 api.fetch=async(path,opts)=>path.includes('/structure?')?{ok:true,status:200,json:async()=>project(api.state.texts[0],new URL(path,'http://nabu.test').searchParams)}:original(path,opts);
 const ui=await page(api);
 try{
  ui.click('#sheet .t');ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('.lexama-candidates'));
  assert.equal(ui.w.document.querySelectorAll('[data-nabu="lexama-choice"]').length,2);
  ui.click('[data-choice="1"]');await until(()=>ui.w.document.querySelector('.lexama-senses'));
  assert.match(ui.w.document.querySelector('.lexama-senses').textContent,/school/);
  assert.match(ui.w.document.querySelector('.lexama-senses').textContent,/Doha Dictionary is not connected/);
  assert.equal(ui.w.document.querySelectorAll('.lexama-root mark').length,3);
  assert.equal(ui.w.NabuLexa.source().text,'وبمدرستهم');assert.equal(api.jobs.size,0);
  assert.deepEqual(ui.errors,[]);
 }finally{ui.close();}
});
test('dictionary markup is escaped and corrupted root ranges are rejected',()=>{
 const item=document('ar',0,{text:'فسيكتبونها'});item._nabu={documentId:'a',revision:1,sourceHash:'b'};
 const value=project(item,new URLSearchParams({start:0,end:item.text.length}));checkStructure(value,item,{start:0,end:item.text.length});
 value.lexama.senses[0].definition='<img src=x onerror=alert(1)>';
 assert.doesNotMatch(structureMarkup(value),/<img/);
 value.rootAndPattern.radicalSpans[0].start=0;
 assert.throws(()=>checkStructure(value,item,{start:0,end:item.text.length}));
});
test('late alternative replies cannot replace the latest choice or reopen a closed panel',async()=>{
 const api=backend([document('ar',0,{text:'وبمدرستهم'})]),base=api.fetch;
 let release=null,delayed=false;
 api.fetch=async(path,opts)=>{
  if(!path.includes('/structure?'))return base(path,opts);
  const params=new URL(path,'http://nabu.test').searchParams;
  const value=project(api.state.texts[0],params);
  if(params.get('choice')==='0'){delayed=true;await new Promise(resolve=>release=resolve);}
  return {ok:true,status:200,json:async()=>value};
 };
 const ui=await page(api);
 try{
  ui.click('#sheet .t');ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('[data-choice="0"]'));
  ui.click('[data-choice="0"]');await until(()=>delayed);
  ui.click('[data-choice="1"]');await until(()=>ui.w.document.querySelector('.lexama-senses'));
  release();await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(ui.w.document.querySelector('[data-choice="1"]').getAttribute('aria-pressed'),'true');
  delayed=false;ui.click('[data-choice="0"]');await until(()=>delayed);
  ui.click('[data-nabu="close"]');release();await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,true);
 }finally{if(release)release();ui.close();}
});
