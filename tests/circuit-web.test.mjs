import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebCircuitTransport} from '../public/nabu-circuit-web.js';

function setup() {
  let session={user:{id:'learner-a'},csrf:'token-a'}, changes=0;
  const calls=[];
  let onRequest=()=>({ok:true,status:200,json:async()=>({saved:true})});
  const transport=createWebCircuitTransport({baseURL:'https://nabu.example/read',getSession:()=>session,
    onSessionChanged:()=>changes++,fetcher:async(url,options)=>{
      calls.push({path:new URL(url).pathname,options});
      return new URL(url).pathname==='/api/session'?{ok:true,json:async()=>structuredClone(session)}:onRequest(url,options);
    }});
  return {transport,calls,setSession:s=>session=s,setRequest:fn=>onRequest=fn,changes:()=>changes};
}
const request={path:'/intake',method:'POST',actor:{userId:'learner-a',tenantId:null},body:{text:'private passage'}};
test('web requests pin exact owner and CSRF and confirm live session around the write',async()=>{
  const f=setup();assert.deepEqual(await f.transport(request),{saved:true});
  assert.deepEqual(f.calls.map(c=>c.path),['/api/session','/api/circuit/intake','/api/session']);
  assert.equal(f.calls[1].options.headers['X-Nabu-Account'],'learner-a');
  assert.equal(f.calls[1].options.headers['X-CSRF-Token'],'token-a');
  assert.equal(f.calls[1].options.cache,'no-store');
});
test('a changed account discards a private response',async()=>{
  const f=setup();f.setRequest(()=>{f.setSession({user:{id:'learner-b'},csrf:'token-b'});return {ok:true,status:200,json:async()=>({text:'private-a'})};});
  await assert.rejects(f.transport(request),e=>e.code==='CIRCUIT_STALE_ACCOUNT');assert.equal(f.changes(),0);
});
test('same owner with new session cannot receive an old private response',async()=>{
  const f=setup();f.setRequest(()=>{f.setSession({user:{id:'learner-a'},csrf:'new-session'});return {ok:true,status:200,json:async()=>({text:'private-a'})};});
  await assert.rejects(f.transport(request),e=>e.code==='CIRCUIT_STALE_ACCOUNT');
});
test('malformed session response preserves host account and blocks transmission of private text',async()=>{
 let changes=0,writes=0;
 const transport=createWebCircuitTransport({baseURL:'https://nabu.example/read',getSession:()=>({user:{id:'learner-a'},csrf:'token-a'}),onSessionChanged:()=>changes++,fetcher:async url=>{
  if(new URL(url).pathname!=='/api/session')writes++;
  return {ok:true,status:200,json:async()=>({})};
 }});
 await assert.rejects(transport(request),e=>e.code==='CIRCUIT_SESSION_UNAVAILABLE');
 assert.equal(changes,0);assert.equal(writes,0);
});
test('a verified remote account change still invalidates the unchanged local session',async()=>{
 let changes=0;
 const transport=createWebCircuitTransport({baseURL:'https://nabu.example/read',getSession:()=>({user:{id:'learner-a'},csrf:'token-a'}),onSessionChanged:()=>changes++,fetcher:async()=>({ok:true,status:200,json:async()=>({user:{id:'learner-b'},csrf:'token-b'})})});
 await assert.rejects(transport(request),e=>e.code==='CIRCUIT_STALE_ACCOUNT');assert.equal(changes,1);
});
test('authentication and path validation happen before transmitting source',async()=>{
  const f=setup();await assert.rejects(f.transport({...request,path:'//other.example/steal'}));
  f.setSession({user:null,csrf:''});await assert.rejects(f.transport(request),e=>e.status===401);
  assert.equal(f.calls.length,0);
});
test('errors do not echo server details containing private text',async()=>{
  const f=setup();f.setRequest(()=>({ok:false,status:422,json:async()=>({detail:'PRIVATE SOURCE'})}));
  await assert.rejects(f.transport(request),e=>e.status===422&&!e.message.includes('PRIVATE SOURCE'));
});
test('encoded versioned task references work while encoded traversal is rejected',async()=>{
  const f=setup();await f.transport({...request,path:'/tasks/moment-task%3Adream%3Afirst?version=1',method:'GET',body:undefined});
  assert.equal(f.calls[1].path,'/api/circuit/tasks/moment-task%3Adream%3Afirst');
  await assert.rejects(f.transport({...request,path:'/%2e%2e/feedback'}));
});
