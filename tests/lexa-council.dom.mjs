import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {LANGUAGES} from '../public/nabu-core.js';
import {examples,exampleCard,offlineStructure} from '../public/lexa-examples.js';
import {backend,page,document,until} from './lexa-fixture.mjs';

const banks='I waited on the river bank until the bank opened.';
const Arabic='فكلمتلكياهم';

test('authored examples cover the entire registry with identical server and offline projections',()=>{
  assert.deepEqual(new Set(examples.map(e=>e.language)),new Set(LANGUAGES.map(([code])=>code)));
  const rows=examples.flatMap(e=>e.focus.map(focus=>{
    const source={text:'🌿\r\n'+e.frame,language:e.language};
    const start=source.text.indexOf(focus);
    return {source,range:{start,end:start+focus.length}};
  }));
  const run=spawnSync('python3',['-c','import sys,json;from lexa_structure import project_structure;print(json.dumps([project_structure(r["source"],**r["range"]) for r in json.load(sys.stdin)]))'],{input:JSON.stringify(rows),encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);const online=JSON.parse(run.stdout);
  rows.forEach(({source,range},i)=>{
    const view=offlineStructure(source,range);assert.ok(view.artifactId);
    assert.deepEqual(view,online[i]);assert.equal(view.providerCalls,0);
    assert.equal(view.learningEvidenceCreated,false);
    assert.equal(source.text.slice(view.scope.start,view.scope.end),view.scope.text);
  });
});

for(const [code,name] of LANGUAGES)test('offline reader opens a usable authored example for '+name,async()=>{
  const api=backend([],{guest:true});const ui=await page(api,{beforeEval(w){w.document.documentElement.setAttribute('data-standalone','');}});
  try{
    ui.click('[data-nabu="examples"]');const entry=examples.find(x=>x.language===code);
    ui.click('[data-example="'+entry.id+'"]');
    assert.match(ui.w.document.querySelector('#card').textContent,/Authored reading/);
    ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('.nabu-structure'));
    assert.ok(ui.w.document.querySelector('.nabu-structure-pieces button'));assert.equal(api.requests.length,0);
    assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
});

test('both banks on one line retain their sense through full card, notes, Study and Undo',async()=>{
 const api=backend([document('en',0,{text:banks,gloss:{bank:{v:10,m:'legacy unbound sense'}}})]);
 const ui=await page(api);const w=ui.w,findBank=()=>[...w.document.querySelectorAll('#sheet .t')].filter(e=>e.textContent==='bank');
 try{
   findBank()[0].click();assert.match(w.document.querySelector('#card').textContent,/land beside the river/);
   findBank()[1].click();assert.match(w.document.querySelector('#card').textContent,/financial institution/);
   findBank()[1].click();assert.match(w.document.querySelector('#lineb').textContent,/financial institution/);
   const note=w.document.querySelector('#note-in');note.value='Opens at nine';note.dispatchEvent(new w.Event('change',{bubbles:true}));
   ui.click('#modal [data-act="layout-close"]');findBank()[0].click();findBank()[0].click();assert.equal(w.document.querySelector('#note-in').value,'');
   ui.click('#modal [data-act="layout-close"]');findBank()[1].click();
   ui.click('[data-act="status"][data-v="2"]');assert.equal(w.NabuLexa.source().status.bank,2);
   assert.match(w.document.querySelector('.nabu-count').textContent,/2 of 10/);
   ui.click('[data-nabu="undo-mark"]');assert.equal(w.NabuLexa.source().status.bank,undefined);
   ui.click('[data-act="status"][data-v="1"]');ui.click('[data-act="open-study"]');
   ui.click('[data-act="study-mode"][data-v="study"]');ui.click('[data-act="study-flip"]');
   assert.match(w.document.querySelector('.fback').textContent,/financial institution/);
   ui.click('[data-act="study-use"]');ui.click('[data-act="study-flip"]');
   assert.match(w.document.querySelector('.fback').textContent,/land beside the river/);
   await until(()=>api.requests.some(x=>x.body?.view==='study'));
   assert.equal(w.NabuLexa.source().gloss.bank.m,'legacy unbound sense');
   assert.equal(api.jobs.size,0);assert.deepEqual(ui.errors,[]);
 }finally{ui.close();}
});

test('discontinuous selection highlights its partner, then opens the full card on the second tap',async()=>{
 const api=backend([document('en',0,{text:'She looked the word up.'})]);const ui=await page(api);
 try{
   const {w}=ui,up=()=>[...w.document.querySelectorAll('#sheet .t')].find(e=>e.textContent==='up');
   up().click();assert.equal(w.document.querySelector('#sheet .nabu-partner').textContent,'looked');
   assert.equal(w.NabuLexa.source().text.slice(w.NabuLexa.selection().start,w.NabuLexa.selection().end),'up');
   up().click();assert.ok(w.document.querySelector('#lineb'));assert.equal(api.jobs.size,0);
   const selector=w.document.querySelector('#nabu-scribe-scope');selector.value='topic';selector.dispatchEvent(new w.Event('change',{bubbles:true}));
   const box=w.document.querySelector('#ask-in');box.value='How do particles work?';ui.click('[data-act="ask-send"]');
   await until(()=>api.requests.some(r=>r.path==='/api/lexa/jobs'));
   const request=api.requests.find(r=>r.path==='/api/lexa/jobs').body;assert.equal(request.contextScope,'topic');assert.equal(request.items[0].start,up().dataset.start*1);
 }finally{ui.close();}
});

test('Arabic visual exposes consequences, overlapping stem and linked help receipts',async()=>{
 const api=backend([document('ar',0,{text:Arabic})]),fetch=api.fetch;
 api.fetch=async(path,opts)=>{if(!path.includes('/structure?'))return fetch(path,opts);const t=api.state.texts[0],v=offlineStructure(t,{start:0,end:t.text.length});return {ok:true,status:200,json:async()=>({...v,binding:t._nabu})};};
 const ui=await page(api);try{
   ui.click('#sheet .t');assert.match(ui.w.document.querySelector('#card').textContent,/Who spoke/);
   ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('[data-unit="person"]'));
   ui.click('[data-unit="person"]');assert.match(ui.w.document.querySelector('.nabu-structure-detail').textContent,/You spoke/);
   ui.click('[data-unit="stem"]');assert.match(ui.w.document.querySelector('.nabu-structure-detail').textContent,/Memory aid/);assert.equal(ui.w.document.querySelectorAll('.nabu-alignment .active').length,2);
   await until(()=>api.requests.some(r=>r.body?.part==='stem'));
   const receipts=api.requests.filter(r=>r.path==='/api/lexa/exposures').map(r=>r.body);
   assert.equal(new Set(receipts.map(r=>r.artifactId)).size,1);assert.ok(receipts.every(r=>r.requestId));
   assert.deepEqual(new Set(receipts.map(r=>r.view)),new Set(['dictionary','structure']));
   assert.equal(api.jobs.size,0);
 }finally{ui.close();}
});

test('shared lexical facts never carry one occurrence meaning to another',()=>{
 const source={language:'en',text:banks};const cards=[banks.indexOf('bank'),banks.lastIndexOf('bank')].map(start=>exampleCard(source,{start,end:start+4},'en'));
 assert.equal(cards[0].lexicalId,cards[1].lexicalId);assert.deepEqual(cards[0].d,cards[1].d);assert.notEqual(cards[0].m,cards[1].m);
});
