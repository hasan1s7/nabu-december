import test from 'node:test';
import assert from 'node:assert/strict';
import {createCircuitClient} from '../public/nabu-circuit-client.js';

const owner={userId:'owner-a',tenantId:null};
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}

test('Circuit client scopes every command and creates no browser persistence',async()=>{
  const calls=[];const client=createCircuitClient({getActor:()=>owner,transport:async request=>{calls.push(request);return {ok:true};}});
  await client.snapshot({language:'ar',contentId:'moment:ar',context:{requested:true}});
  await client.keep({contentId:'moment:ar',mode:'reference'});
  assert.deepEqual(calls[0].actor,owner);assert.ok(calls[0].signal instanceof AbortSignal);
  assert.equal(calls[0].path,'/snapshot');assert.equal(calls[0].body.sessionId,client.state().sessionId);
  assert.equal(calls[1].body.contentId,'moment:ar');assert.match(calls[1].body.requestId,/^[a-f0-9-]{36}$/);
  assert.equal(client.state().pending,0);client.dispose();
});

test('lost acknowledgement preserves exact intake and one idempotency id',async()=>{
  const calls=[];let fail=true;
  const client=createCircuitClient({getActor:()=>owner,transport:async r=>{calls.push(structuredClone(r.body));if(fail){fail=false;throw Error('offline');}return {contentId:'saved'};}});
  const body={language:'es',text:'private passage',title:'Source'};
  await assert.rejects(client.intake(body),/offline/);
  assert.equal(client.state().pending,1);
  await client.intake({...body});
  assert.deepEqual(calls[0],calls[1]);assert.equal(client.state().pending,0);
});

test('an uncertain first answer is frozen even if the UI text changes on retry',async()=>{
  const calls=[];let fail=true;
  const client=createCircuitClient({getActor:()=>owner,transport:async r=>{calls.push(r.body);if(fail){fail=false;throw Error('lost response');}return {ok:true};}});
  const attempt={id:'attempt-a',revision:1};
  await assert.rejects(client.answer(attempt,{answer:'primero'}));
  await client.answer(attempt,{answer:'different later answer'});
  assert.deepEqual(calls[0],calls[1]);assert.equal(calls[1].response.answer,'primero');
});

test('a definitely rejected answer can be corrected without retaining its invalid body',async()=>{
  const calls=[];let fail=true;
  const client=createCircuitClient({getActor:()=>owner,transport:async r=>{calls.push(r.body);if(fail){fail=false;throw Object.assign(Error('invalid'),{status:422});}return{};}});
  const attempt={id:'attempt-a',revision:1};
  await assert.rejects(client.answer(attempt,{answer:''}));
  assert.equal(client.state().pending,0);
  await client.answer(attempt,{answer:'corrected'});
  assert.equal(calls[1].response.answer,'corrected');assert.notEqual(calls[0].requestId,calls[1].requestId);
});

test('concurrent duplicate commands share the actual network operation',async()=>{
  const work=deferred();let calls=0;
  const client=createCircuitClient({getActor:()=>owner,transport:async()=>{calls++;return work.promise;}});
  const a=client.keep({contentId:'moment:a',mode:'practice'}), b=client.keep({contentId:'moment:a',mode:'practice'});
  assert.equal(a,b);work.resolve({saved:true});assert.deepEqual(await a,{saved:true});assert.equal(calls,1);
});

test('changing accounts aborts requests, clears private retries and rejects late responses',async()=>{
  let actor=owner,signal,resets=0;const work=deferred();
  const client=createCircuitClient({getActor:()=>actor,transport:async r=>{signal=r.signal;return work.promise;}});
  client.subscribeReset(()=>resets++);
  const oldSession=client.state().sessionId;
  const pending=client.intake({language:'ar',text:'نص خاص',title:'Private'});
  actor={userId:'owner-b',tenantId:null};client.reset();
  assert.equal(signal.aborted,true);assert.equal(client.state().pending,0);
  assert.notEqual(client.state().sessionId,oldSession);assert.equal(resets,1);
  work.resolve({source:{text:'private account A text'}});
  await assert.rejects(pending,e=>e.code==='CIRCUIT_STALE');
  assert.deepEqual(client.state().actor,actor);
});

test('silent actor changes are detected even when the host forgot a reset event',async()=>{
  let actor=owner;const work=deferred();
  const client=createCircuitClient({getActor:()=>actor,transport:()=>work.promise});
  const pending=client.saved();actor=null;work.resolve({items:[{text:'private'}]});
  await assert.rejects(pending,e=>e.code==='CIRCUIT_STALE');
  await assert.rejects(client.catalogue(),e=>e.status===401);
});

test('tenant scope is explicit and practice commands use their stored owned identity',async()=>{
  const calls=[];
  const client=createCircuitClient({getActor:()=>({userId:'u',tenantId:'team-1'}),transport:async r=>{calls.push(r);return{};}});
  await client.saved({language:'ar',offset:100});
  await client.start({language:'ar',contentId:'moment:ar',taskRef:{id:'ar:first',version:1},readOnly:true});
  await client.cancelAttempt({id:'attempt:1',revision:2});
  assert.equal(calls[0].path,'/saved?language=ar&offset=100&tenantId=team-1');
  assert.equal(calls[1].body.tenantId,'team-1');assert.equal(calls[1].body.readOnly,true);
  assert.equal(calls[2].path,'/practice/attempt%3A1/cancel');
  assert.equal(calls[2].body.expectedRevision,2);assert.equal(calls[2].body.tenantId,undefined);
});

test('intervention methods preserve revisions and requested versus unsolicited identity',async()=>{
  const calls=[];const client=createCircuitClient({getActor:()=>owner,transport:async r=>{calls.push(r);return{};}});
  const item={id:'pending-a',revision:3,requested:false};
  await client.evaluate(item,{boundary:true,requested:false});
  await client.deliver(item,{boundary:false,requested:false});
  await client.cancel(item);
  assert.equal(calls[0].body.expectedRevision,3);assert.equal(calls[1].body.context.boundary,false);
  assert.equal(calls[2].body.context.requested,false);assert.equal(calls[2].body.reason,'learner-cancelled');
});

test('workspace writes use PUT with stable retry ids and scoped owner; goals keep their expected intent',async()=>{
  const calls=[];let fail=true;
  const client=createCircuitClient({getActor:()=>owner,transport:async r=>{calls.push(structuredClone({...r,signal:undefined}));if(r.path==='/workspace'&&r.method==='PUT'&&fail){fail=false;throw Error('lost acknowledgement');}return{};}});
  const body={expectedRevision:3,workspace:{space:'read',productMode:null,intentRef:{id:'intent-1',revision:2}}};
  await client.workspace();await assert.rejects(client.setWorkspace(body));await client.setWorkspace(body);
  assert.equal(calls[0].method,'GET');assert.equal(calls[1].method,'PUT');assert.deepEqual(calls[1].body,calls[2].body);
  await client.goal({expectedIntentRef:{id:'intent-1',revision:2},goal:null});
  assert.equal(calls[3].path,'/goal');assert.equal(calls[3].method,'POST');assert.deepEqual(calls[3].body.expectedIntentRef,{id:'intent-1',revision:2});assert.equal(calls[3].body.goal,null);
  client.dispose();
});

test('disposing the client closes it before reset listeners can start another request',async()=>{
  let calls=0,closed;
  const client=createCircuitClient({getActor:()=>owner,transport:async()=>{calls++;return{};}});
  client.subscribeReset(()=>{closed=client.catalogue().catch(error=>error);});
  client.dispose();const error=await closed;
  assert.equal(calls,0);assert.equal(error.code,'CIRCUIT_CLOSED');client.dispose();
});
