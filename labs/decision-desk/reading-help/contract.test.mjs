import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createApp} from './server.mjs';
import {anchor,prior,resolve,passage} from './lookup.mjs';
import {chooseClue,chooseFlat,probes} from './graph-replay.mjs';
const ref=span=>({source:passage.id,revision:1,span});
test('two meanings of the same spelling stay bound to the exact occurrence',()=>{
  const first=resolve(ref('es-storm'),[]),second=resolve(ref('es-hold'),[]);
  assert.equal(first.anchor.quote,second.anchor.quote);assert.notEqual(first.gloss,second.gloss);assert.notEqual(first.anchor.segment,second.anchor.segment);
  assert.throws(()=>resolve({...ref('wind-eases'),revision:2},[]),/unavailable/i);
});
test('no-card coverage and learner state are orthogonal; only matched independent recognition changes the secondary line',()=>{
 const a=resolve(ref('wind-eases'),[]),b=resolve(ref('wind-eases'),[prior]);
 assert.equal(a.status,'source-note');assert.equal(b.gloss,a.gloss);assert.equal(a.expanded,true);assert.equal(b.expanded,false);
 assert.deepEqual(b.evidenceIds,[prior.id]);assert.deepEqual(a.evidenceIds,[]);assert.equal(b.practice,null);
 for(const delta of [{helpAt:'before'},{first:false},{skill:'production'},{response:'stronger'},{sense:'anger'}]){
  assert.equal(resolve(ref('wind-eases'),[{...prior,...delta}]).expanded,true);
 }
});
test('research bridge abstains for the wrong sense and for the wrong construction',()=>{
 assert.deepEqual(probes.map(p=>!!chooseClue(p,true).clue),[true,true,false,false]);
 assert.deepEqual(probes.map(p=>!!chooseClue(p).clue),[true,false,false,false]);
 for(const p of probes) assert.deepEqual(chooseFlat(p),chooseClue(p,true));
});
test('server-issued sessions, idempotent receipts, failed lookup retry, re-opened SQLite and two readers',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'nabu-help-'));const path=join(dir,'test.sqlite');let app,base;
 async function launch(){app=createApp(path);app.listen(0,'127.0.0.1');await once(app,'listening');base='http://127.0.0.1:'+app.address().port;}
 async function close(){const done=once(app,'close');app.close();app.closeAllConnections();await done;}
 async function req(route,cookie,body){return fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{cookie:cookie??'','content-type':'application/json'},body:body?JSON.stringify(body):undefined});}
 async function session(reader){const r=await req('session',null,{reader});return r.headers.get('set-cookie').split(';')[0];}
 try{
  await launch();const a=await session('new'), b=await session('returning');
  assert.equal((await req('state')).status,401);
  const lookup=(cookie,reader,id,span)=>req('lookup',cookie,{id,expectedReader:reader,ref:ref(span)});
  const first=await (await lookup(a,'new','x','gust')).json();assert.equal(first.result.status,'failed');
  const duplicate=await (await lookup(a,'new','x','gust')).json();assert.deepEqual(duplicate,first);
  assert.equal((await req('save',a,{expectedReader:'new',id:'x'})).status,409);
  assert.equal((await lookup(a,'new','x','wind-eases')).status,409);
  assert.equal((await (await lookup(a,'new','y','gust')).json()).result.status,'source-note');
  const s=await (await lookup(a,'new','z','wind-eases')).json();assert.equal(s.result.expanded,true);
  for(let i=0;i<2;i++)assert.equal((await req('save',a,{id:'z',expectedReader:'new'})).status,200);
  assert.equal((await req('save',b,{id:'z',expectedReader:'returning'})).status,404);
  assert.equal((await req('save',b,{id:'z',expectedReader:'new'})).status,409);
  assert.equal((await (await lookup(b,'returning','b','wind-eases')).json()).result.previous.id,prior.id);
  assert.equal((await (await req('state',b)).json()).saved.length,0);
  await close();await launch();const state=await (await req('state',a)).json();
  assert.equal(state.attempts.length,3);assert.deepEqual(state.saved,[anchor('wind-eases')]);
 }finally{await close();rmSync(dir,{recursive:true,force:true});}
});
