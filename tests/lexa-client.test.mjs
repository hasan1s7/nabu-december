import test from 'node:test';
import assert from 'node:assert/strict';
import {LexaClient} from '../public/lexa-client.js';
const copy=x=>structuredClone(x);
function storage(){const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),data};}
function setup(){
  const memory=storage(),session={user:{id:'alice',handle:'alice'},csrf:'secret'},requests=[],receipts=new Map();let revision=0,current={v:3,texts:[]},lost=false,conflict=false,gate=null;
  const ok=(x,status=200)=>({ok:status>=200&&status<300,status,json:async()=>copy(x)});
  const fetcher=async(path,opts={})=>{
    if(path==='/api/session')return ok(session);
    requests.push({path,...opts,body:opts.body&&JSON.parse(opts.body)});
    assert.equal(opts.headers['X-Nabu-Account'],session.user.id);
    if(opts.method==='POST')assert.equal(opts.headers['X-CSRF-Token'],session.csrf);
    if(path==='/api/lexa/state'&&opts.method==='POST'){
      const b=JSON.parse(opts.body);if(gate){const pending=gate;gate=null;await pending;}
      if(receipts.has(b.requestId))return ok(receipts.get(b.requestId));if(conflict)return ok({},409);
      assert.equal(b.expectedRevision,revision);current=copy(b.state);revision++;
      current.texts.forEach(t=>t._nabu={documentId:t.id,revision,sourceHash:'h'});
      const result={schemaVersion:1,revision,state:copy(current)};receipts.set(b.requestId,result);
      if(lost){lost=false;throw Error('lost response');}return ok(result);
    }
    if(path==='/api/lexa/state')return ok({schemaVersion:1,revision,state:current});return ok({receipt:true});
  };
  let sequence=0;const canonical=[],statuses=[],changes=[];
  const client=new LexaClient({fetcher,storage:memory,uuid:()=>`request-${++sequence}`,onCanonical:(r,s)=>canonical.push({r,s}),onStatus:s=>statuses.push(s),onAccountChanged:s=>changes.push(s.user?.id)});
  client.setSession(copy(session));
  return {client,memory,session,requests,receipts,canonical,statuses,changes,set lost(v){lost=v},set conflict(v){conflict=v},set gate(v){gate=v},get revision(){return revision}};
}
const state=(text='one')=>({v:3,texts:[{id:'text',text,status:{}}]});
test('default native fetch is invoked on the browser global rather than on LexaClient',async()=>{
 const prior=globalThis.fetch;let calls=0;
 globalThis.fetch=async function(){assert.equal(this,globalThis,'native browser fetch requires its global receiver');calls++;return {ok:true,status:200,json:async()=>({user:{id:'alice'},csrf:'secret'})};};
 try{const client=new LexaClient({storage:storage()});await client.refreshSession();await client.confirm(client.session,client.epoch);assert.equal(calls,2);assert.equal(client.session.user.id,'alice');}
 finally{globalThis.fetch=prior;}
});
test('a malformed successful session response cannot sign out an account or erase its pending draft',async()=>{
 const s=setup();s.lost=true;await assert.rejects(s.client.saveSnapshot(state('keep me')));
 const epoch=s.client.epoch,pending=s.memory.getItem(s.client.key('pending-state'));
 s.client.fetcher=async()=>({ok:true,status:200,json:async()=>({})});
 await assert.rejects(s.client.refreshSession(),e=>e.code==='NABU_INVALID_SESSION');
 assert.equal(s.client.session.user.id,'alice');assert.equal(s.client.epoch,epoch);
 assert.equal(s.memory.getItem(s.client.key('pending-state')),pending);
});
test('loading an account performs no automatic guest upload or writes',async()=>{
  const s=setup();s.memory.setItem('nabu-lexa:guest-v1',JSON.stringify(state('guest')));await s.client.load();assert.equal(s.requests.length,1);assert.equal(s.requests[0].method,'GET');assert.equal(s.revision,0);
});
test('a save accepted with lost acknowledgement retries exactly the same UUID and payload',async()=>{
  const s=setup();s.lost=true;await assert.rejects(s.client.saveSnapshot(state()));assert.equal(s.revision,1);assert.equal(s.client.paused,true);
  const first=s.requests.find(x=>x.method==='POST').body;await s.client.retry();const sent=s.requests.filter(x=>x.method==='POST').map(x=>x.body);
  assert.deepEqual(sent,[first,first]);assert.equal(s.revision,1);assert.equal(s.memory.getItem(s.client.key('pending-state')),null);
});
test('successive edits are serialized and merged with the authoritative document metadata',async()=>{
  const s=setup();let release;s.gate=new Promise(r=>release=r);const first=s.client.saveSnapshot(state('one'));await new Promise(r=>setImmediate(r));
  const next=state('two');next.texts[0].status.two=2;s.client.saveSnapshot(next);release();await first;
  const rows=s.requests.filter(x=>x.method==='POST');assert.equal(rows.length,2);assert.equal(rows[1].body.expectedRevision,1);assert.equal(rows[1].body.state.texts[0].text,'two');assert.equal(rows[1].body.state.texts[0]._nabu.documentId,'text');assert.equal(s.revision,2);
});
test('revision conflict pauses without overwriting remote state and retains a recoverable local draft',async()=>{
  const s=setup();s.conflict=true;await assert.rejects(s.client.saveSnapshot(state('local')),e=>e.status===409);assert.equal(s.revision,0);assert.ok(s.memory.getItem(s.client.key('pending-state')));assert.equal(JSON.parse(s.memory.getItem(s.client.key('draft'))).texts[0].text,'local');
  const before=s.requests.length;await assert.rejects(s.client.saveSnapshot(state('new local')));assert.equal(s.requests.length,before);
  await s.client.discardAndReload();assert.equal(JSON.parse(s.memory.getItem(s.client.key('recovery'))).draft.texts[0].text,'new local');
});
test('old account replies cannot mutate the newly selected account or its pending queue',async()=>{
  const s=setup();let release;s.gate=new Promise(r=>release=r);const pending=s.client.saveSnapshot(state('alice private'));await new Promise(r=>setImmediate(r));
  s.session.user={id:'bob',handle:'bob'};s.session.csrf='bob-csrf';await s.client.refreshSession();release();await assert.rejects(pending,e=>e.code==='LEXA_STALE');
  assert.equal(s.canonical.length,0);assert.equal(s.client.session.user.id,'bob');assert.ok(s.memory.getItem('nabu-lexa:account:alice:pending-state'));assert.equal(s.memory.getItem('nabu-lexa:account:bob:pending-state'),null);
});
test('same-account credential rotation invalidates an in-flight request',async()=>{
  const s=setup();let release;s.gate=new Promise(r=>release=r);const pending=s.client.saveSnapshot(state());await new Promise(r=>setImmediate(r));s.session.csrf='rotated';release();await assert.rejects(pending,e=>e.code==='LEXA_STALE');assert.equal(s.canonical.length,0);
});
test('storage failure prevents dispatch while keeping the in-memory edit available for export',async()=>{
  const s=setup();s.memory.setItem=()=>{throw Error('quota')};assert.throws(()=>s.client.saveSnapshot(state('recover me')),e=>e.code==='LEXA_STORAGE');assert.equal(s.requests.length,0);assert.equal(s.client.desired.texts[0].text,'recover me');
});
test('an invalid successful save receipt cannot discard pending work or claim Saved',async()=>{
  const s=setup(),base=s.client.fetcher;let corrupt=true;
  s.client.fetcher=async(path,opts)=>{const res=await base(path,opts);return path==='/api/lexa/state'&&opts?.method==='POST'&&corrupt?{ok:true,status:200,json:async()=>({ok:true})}:res;};
  await assert.rejects(s.client.saveSnapshot(state('preserve me')),e=>e.code==='LEXA_INVALID_RECEIPT');
  const original=s.memory.getItem(s.client.key('pending-state'));assert.ok(original);assert.equal(s.revision,1);assert.equal(s.client.revision,0);assert.equal(s.statuses.includes('saved'),false);
  corrupt=false;await s.client.retry();assert.equal(s.revision,1);assert.equal(s.client.revision,1);assert.equal(s.memory.getItem(s.client.key('pending-state')),null);
  assert.deepEqual(s.requests.filter(x=>x.method==='POST').map(x=>x.body),[JSON.parse(original),JSON.parse(original)]);
});
test('a valid-shaped response for a different source is not a save acknowledgement',async()=>{
  const s=setup(),base=s.client.fetcher;
  s.client.fetcher=async(path,opts)=>{const res=await base(path,opts);if(path==='/api/lexa/state'&&opts?.method==='POST'){const value=await res.json();value.state.texts[0].text='wrong source';return {ok:true,status:200,json:async()=>value};}return res;};
  await assert.rejects(s.client.saveSnapshot(state()),e=>e.code==='LEXA_INVALID_RECEIPT');assert.ok(s.memory.getItem(s.client.key('pending-state')));assert.equal(s.canonical.length,0);
});
test('a successful receipt cannot silently drop notes or browser positions',async()=>{
 const s=setup(),base=s.client.fetcher;
 s.client.fetcher=async(path,opts)=>{const res=await base(path,opts);if(path==='/api/lexa/state'&&opts?.method==='POST'){const value=await res.json();delete value.state.texts[0].notes;return {ok:true,status:200,json:async()=>value};}return res;};
 const draft=state();draft.texts[0].notes={one:'private note'};draft.positions={text:{start:0,end:1}};
 await assert.rejects(s.client.saveSnapshot(draft),e=>e.code==='LEXA_INVALID_RECEIPT');assert.ok(s.memory.getItem(s.client.key('pending-state')));assert.equal(s.statuses.includes('saved'),false);
});
test('pending newer edits keep status saving until the complete queue is acknowledged',async()=>{
  const s=setup();let release;s.gate=new Promise(resolve=>release=resolve);const first=s.client.saveSnapshot(state('first'));await new Promise(resolve=>setImmediate(resolve));s.client.saveSnapshot(state('newer'));release();await first;
  assert.deepEqual(s.statuses,['saving','saving','saved']);
});
test('an older command receipt cannot certify an account revision already known to be newer',async()=>{
 const s=setup();s.lost=true;await assert.rejects(s.client.saveSnapshot(state('local original')));
 const other=new LexaClient({fetcher:s.client.fetcher,storage:storage(),uuid:()=> 'other-request'});other.setSession(copy(s.session));await other.load();await other.saveSnapshot(state('newer remote'));
 await s.client.load();assert.equal(s.client.revision,2);
 await assert.rejects(s.client.retry(),e=>e.code==='LEXA_REVISION_ADVANCED');assert.equal(s.client.revision,2);assert.equal(s.statuses.includes('saved'),false);assert.ok(s.memory.getItem(s.client.key('pending-state')));assert.equal(s.revision,2);
});
test('failed durable queue replacement retains both the original command and the newer draft for restart',async()=>{
 const s=setup();let release;s.gate=new Promise(resolve=>release=resolve);const original=s.client.saveSnapshot(state('older'));
 await new Promise(resolve=>setImmediate(resolve));s.client.saveSnapshot(state('newer'));
 const originalSet=s.memory.setItem;let fail=true;
 s.memory.setItem=(key,value)=>{if(fail&&key.endsWith(':pending-state')&&JSON.parse(value).state.texts[0].text==='newer'){fail=false;throw Error('fixture quota during queue replacement');}originalSet(key,value);};
 release();await assert.rejects(original,e=>e.code==='LEXA_STORAGE');assert.equal(s.revision,1);
 assert.equal(JSON.parse(s.memory.getItem(s.client.key('pending-state'))).state.texts[0].text,'older');assert.equal(JSON.parse(s.memory.getItem(s.client.key('draft'))).texts[0].text,'newer');
 const restarted=new LexaClient({fetcher:s.client.fetcher,storage:s.memory,uuid:()=> 'after-restart'});restarted.setSession(copy(s.session));await restarted.load();await restarted.retry();
 assert.equal(s.revision,2);assert.equal((await restarted.load()).state.texts[0].text,'newer');assert.equal(restarted.hasPending(),false);
});
test('a malformed account load leaves the previously verified revision intact',async()=>{
  const s=setup(),base=s.client.fetcher;s.client.revision=7;
  s.client.fetcher=async(path,opts)=>path==='/api/lexa/state'?{ok:true,status:200,json:async()=>({schemaVersion:1,revision:99,state:{v:99,texts:[]}})}:base(path,opts);
  await assert.rejects(s.client.load(),e=>e.code==='LEXA_INVALID_RECEIPT');assert.equal(s.client.revision,7);
});
test('an interrupted account import preserves its exact command across restart and revision changes',async()=>{
  const s=setup(),base=s.client.fetcher,requests=[];let lost=true;
  s.client.fetcher=async(path,opts)=>{
    if(path!=='/api/lexa/import')return base(path,opts);const body=JSON.parse(opts.body);requests.push(body);
    if(lost){lost=false;throw Error('lost import acknowledgement');}
    return {ok:true,status:200,json:async()=>({schemaVersion:1,revision:5,state:state(),alreadyImported:true,importReceipt:{id:'receipt',mapping:[{index:0,legacyId:'text',clientId:'text'}]}})};
  };
  await assert.rejects(s.client.importSnapshot(state()),/lost import/);const saved=s.memory.getItem(s.client.key('pending-import'));assert.ok(saved);
  s.client.setSession({user:null,csrf:''});s.client.setSession(copy(s.session));s.client.revision=5;
  const result=await s.client.importSnapshot(state());assert.equal(result.alreadyImported,true);assert.deepEqual(requests[1],requests[0]);assert.equal(s.memory.getItem(s.client.key('pending-import')),null);
});
test('a definitively rejected import remains exportable while allowing explicit re-preview after reload',async()=>{
 const s=setup(),base=s.client.fetcher;s.client.fetcher=async(path,opts)=>path==='/api/lexa/import'?{ok:false,status:409,json:async()=>({detail:'changed'})}:base(path,opts);
 await assert.rejects(s.client.importSnapshot(state('keep original')),e=>e.status===409);assert.equal(s.memory.getItem(s.client.key('pending-import')),null);assert.equal(JSON.parse(s.memory.getItem(s.client.key('rejected-import'))).pending.snapshot.texts[0].text,'keep original');
});
test('command retries reuse identical opaque IDs and do not cross account namespaces',async()=>{
  const s=setup(),base=s.client.fetcher;let fail=true;s.client.fetcher=async(path,options)=>{if(path==='/api/lexa/jobs'&&fail){fail=false;throw Error('offline')}return base(path,options);};
  await assert.rejects(s.client.command('/api/lexa/jobs',{task:'term-cards'}));const record=JSON.parse(s.memory.getItem(s.client.key('commands')));const id=Object.values(record)[0].requestId;
  await s.client.command('/api/lexa/jobs',{task:'term-cards'});assert.equal(s.requests.at(-1).body.requestId,id);assert.deepEqual(JSON.parse(s.memory.getItem(s.client.key('commands'))),{});
});
test('out-of-order session checks cannot restore an older account',async()=>{
  const memory=storage(),waiters=[];const client=new LexaClient({storage:memory,fetcher:()=>new Promise(resolve=>waiters.push(resolve))});
  const first=client.refreshSession(),second=client.refreshSession();waiters[1]({ok:true,json:async()=>({user:{id:'bob'},csrf:'b'})});await second;waiters[0]({ok:true,json:async()=>({user:{id:'alice'},csrf:'a'})});await first;assert.equal(client.session.user.id,'bob');
});
test('a confirmation delayed during JSON parsing cannot roll back a newer session epoch',async()=>{
  const s=setup();let release,started;const reached=new Promise(r=>started=r),body=new Promise(r=>release=r);s.client.fetcher=async()=>({ok:true,json:()=>{started();return body;}});
  const check=s.client.confirm(copy(s.session),s.client.epoch);await reached;s.client.setSession({user:{id:'bob'},csrf:'b'});release({user:{id:'alice'},csrf:'secret'});await assert.rejects(check,e=>e.code==='LEXA_STALE');assert.equal(s.client.session.user.id,'bob');
});
test('a source guard is rechecked after account preflight before dispatching the next command',async()=>{
 const s=setup(),base=s.client.fetcher;let release,reached,current=true;
 const waiting=new Promise(resolve=>reached=resolve);s.client.fetcher=async(path,options)=>{if(path==='/api/session'&&!release){reached();await new Promise(resolve=>release=resolve);}return base(path,options);};
 const pending=s.client.command('/api/circuit/keep',{contentId:'original-source',mode:'reference'},'POST',null,()=>{if(!current)throw Error('source changed');});
 await waiting;current=false;release();await assert.rejects(pending,/source changed/);assert.equal(s.requests.length,0);
 const preserved=JSON.parse(s.memory.getItem(s.client.key('commands')));assert.equal(Object.keys(preserved).length,1);
 current=true;await s.client.command('/api/circuit/keep',{contentId:'original-source',mode:'reference'},'POST',null,()=>{if(!current)throw Error('source changed');});assert.equal(s.requests[0].body.requestId,Object.values(preserved)[0].requestId);
});
test('a denied localStorage getter does not prevent transport construction or readable recovery errors',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('SecurityError');}});
  try{const client=new LexaClient({fetcher:async()=>{throw Error('must not dispatch')}});client.setSession({user:{id:'a'},csrf:'c'});assert.throws(()=>client.saveSnapshot(state()),e=>e.code==='LEXA_STORAGE');assert.equal(client.desired.texts[0].text,'one');}
  finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;}
});
test('definitive command rejections do not exhaust the unresolved-command queue',async()=>{
  const s=setup(),base=s.client.fetcher;s.client.fetcher=async(path,opts)=>path==='/api/session'?base(path,opts):{ok:false,status:409,json:async()=>({})};
  for(let i=0;i<70;i++)await assert.rejects(s.client.command('/api/lexa/jobs',{item:i}),e=>e.status===409);assert.deepEqual(JSON.parse(s.memory.getItem(s.client.key('commands'))),{});
});
