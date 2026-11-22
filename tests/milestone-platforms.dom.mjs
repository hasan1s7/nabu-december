/** Actual extension handlers with explicit Chrome-API fixtures, not installation acceptance. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import * as X from '../chrome-extension/common.js';

const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const base={origin:'https://nabu.example',accountId:owner,handle:'alice',token:'nabu_ext_'+'a'.repeat(43)};
const rotated={...base,token:'nabu_ext_'+'b'.repeat(43)};
const next={...base,accountId:other,handle:'bob',token:'nabu_ext_'+'c'.repeat(43)};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function settings(t,{connection=base,result=next,request=null}={}){
 const html=(await fs.readFile(new URL('../chrome-extension/options.html',import.meta.url),'utf8')).replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
 const dom=new JSDOM(html,{url:'https://fixture.invalid/options'});t.after(()=>dom.window.close());
 const local={connection:structuredClone(connection)},session={...X.draftStorageValues({text:'cafe\u0301 كَلِمة 🚆',note:'keep original',pendingSave:{requestId:'original-command',payload:{text:'older uncertain save'}}},base),...X.draftStorageValues({text:'other account private draft'},next),draft:{text:'unbound legacy'},captureError:'old transient',circuitSelection:{accountId:owner,source:{text:'old transient'}}};
 const calls=[];let clearCalls=0;
 const chrome={runtime:{id:'a'.repeat(32)},storage:{local:{get:async()=>structuredClone(local),set:async value=>Object.assign(local,structuredClone(value)),remove:async key=>delete local[key]},session:{clear:async()=>{clearCalls++;for(const key of Object.keys(session))delete session[key];},remove:async keys=>{for(const key of Array.isArray(keys)?keys:[keys])delete session[key];}}},permissions:{contains:async()=>true,request:async()=>true}};
 const source=(await fs.readFile(new URL('../chrome-extension/options.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'');
 await vm.runInNewContext('(async()=>{'+source+'})()',{...X,document:dom.window.document,chrome,confirm:()=>true,console,requestServer:async(...args)=>{calls.push(args);return request?request(...args):structuredClone(result);}});
 const $=id=>dom.window.document.getElementById(id);
 return {local,session,calls,get clearCalls(){return clearCalls;},$,async connect(){ $('token').value=result.token;$('connection-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();},async settled(){for(let i=0;i<20&&$('connect').disabled;i++)await tick();assert.equal($('connect').disabled,false);}};
}

test('connecting another Chrome account preserves every scoped and unbound draft without importing them',async t=>{
 const f=await settings(t),before=structuredClone(f.session);await f.connect();await f.settled();
 assert.equal(f.local.connection.accountId,other);assert.equal(f.clearCalls,0);
 for(const key of [X.draftStorageKey(base),X.draftStorageKey(next),'draft'])assert.deepEqual(f.session[key],before[key],key);
 assert.equal(X.storedDraft(f.session,f.local.connection).text,'other account private draft');
 assert.equal(f.session.circuitSelection,undefined);assert.equal(f.session.captureError,undefined);
});

test('Chrome token rotation preserves an uncertain command UUID and exact payload',async t=>{
 const f=await settings(t,{result:rotated}),before=structuredClone(X.storedDraft(f.session,base));await f.connect();await f.settled();
 assert.equal(f.local.connection.token,rotated.token);assert.deepEqual(X.storedDraft(f.session,rotated),before);
});

test('a late Chrome connection check cannot replace a connection changed in another view',async t=>{
 let release;const f=await settings(t,{result:rotated,request:()=>new Promise(resolve=>release=resolve)});
 await f.connect();f.local.connection={...next};release({...rotated});await f.settled();
 assert.equal(f.local.connection.accountId,other);assert.match(f.$('status').textContent,/changed/i);assert.equal(f.clearCalls,0);
});

async function worker({local={connection:{...base}},session={}}={}){
 const events={},calls=[],removal=[];let permitted=true,response=async()=>({accountId:owner,handle:'alice'}),permissionReads=0;
 const chrome={runtime:{id:'a'.repeat(32),getURL:p=>'chrome-extension://'+'a'.repeat(32)+'/'+p,onInstalled:{addListener:f=>events.install=f},onMessage:{addListener:f=>events.message=f},sendMessage:async()=>{}},storage:{local:{setAccessLevel:async()=>{},get:async()=>structuredClone(local)},session:{setAccessLevel:async()=>{},get:async()=>structuredClone(session),set:async value=>Object.assign(session,structuredClone(value))}},permissions:{contains:async()=>{permissionReads++;return permitted;},onRemoved:{addListener:f=>removal.push(f)}},scripting:{executeScript:async()=>[{result:{text:'cafe\u0301',context:'cafe\u0301 first cafe\u0301',contextSelectionStart:12,contextSelectionEnd:17,sourceUrl:'https://fixture.invalid/permitted',pageLanguage:'fr'}}]},sidePanel:{open:async()=>{}},contextMenus:{onClicked:{addListener:f=>events.menu=f},removeAll:f=>f(),create:()=>{}},action:{onClicked:{addListener:f=>events.action=f}},tabs:{query:async()=>[{id:3}]}};
 const source=(await fs.readFile(new URL('../chrome-extension/background.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'');
 vm.runInNewContext(source,{...X,chrome,console,URL,crypto,AbortController,requestServer:async(...args)=>{calls.push(args);return response(...args);}});
 const sender={id:chrome.runtime.id,url:chrome.runtime.getURL('sidepanel.html')};
 return {local,session,calls,get permissionReads(){return permissionReads;},setPermission:value=>permitted=value,setResponse:value=>response=value,revoke(){permitted=false;for(const f of removal)f({origins:[base.origin+'/*']});},send:message=>new Promise(resolve=>{if(!events.message(message,sender,resolve))resolve(null);})};
}

const request={type:'server-request',path:'circuit/saved',method:'GET',expectedAccount:owner,expectedConnection:X.connectionIdentity(base)};
test('revoked Chrome server permission blocks dispatch and preserves the scoped capture',async()=>{
 const session=X.draftStorageValues({text:'private pending',pendingSave:{requestId:'same-id'}},base),before=structuredClone(session),f=await worker({session});f.setPermission(false);
 const result=await f.send(request);assert.equal(result.ok,false);assert.equal(result.status,403);assert.match(result.error,/permission/i);assert.equal(f.calls.length,0);assert.deepEqual(session,before);
});

test('permission revocation during a Chrome request discards its late result without erasing an uncertain command',async()=>{
 const session=X.draftStorageValues({text:'private pending',pendingSave:{requestId:'same-id'}},base),f=await worker({session});let finish;
 f.setResponse(()=>new Promise(resolve=>finish=resolve));const pending=f.send(request);await tick();f.revoke();finish({private:'old request result'});
 const result=await pending;assert.equal(result.ok,false);assert.equal(result.status,403);assert.equal('data' in result,false);assert.equal(X.storedDraft(session,base).pendingSave.requestId,'same-id');
});

test('a reconstructed Chrome worker resumes the same scoped draft and validates permission again',async()=>{
 const local={connection:{...base}},session=X.draftStorageValues({text:'كَلِمة cafe\u0301 🚆',pendingSave:{requestId:'original-id',payload:{occurrence:7}}},base);
 const first=await worker({local,session});assert.equal((await first.send(request)).ok,true);
 const restarted=await worker({local,session});assert.equal((await restarted.send(request)).ok,true);assert.ok(restarted.permissionReads>0);
 assert.equal(X.storedDraft(session,base).pendingSave.requestId,'original-id');assert.equal(X.storedDraft(session,base).pendingSave.payload.occurrence,7);
});
