/** Platform source/transport fixtures; no installed browser or native device claim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {LANGUAGES} from '../public/nabu-core.js';
import * as X from '../chrome-extension/common.js';

const root=new URL('../',import.meta.url);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const samples={en:'word',ar:'كَلِمة','zh-CN':'词语',fr:'cafe\u0301',ru:'слово',es:'palabra',de:'Wort',it:'parola',ja:'言葉',ko:'단어',pt:'palavra',tr:'sözcük'};
const owner='11111111-1111-4111-8111-111111111111';
const connection={origin:'https://nabu.example',accountId:owner,token:'nabu_ext_'+'a'.repeat(43)};
function directives(value){return Object.fromEntries(value.split(';').map(x=>x.trim().split(/\s+/)).filter(x=>x[0]).map(([name,...values])=>[name,values]));}

test('shipping web and native policies permit explicit HTTPS media without remote scripts or unsafe evaluation',async()=>{
 for(const file of ['public/index.html','index.html','mobile/www/index.html']){
  const html=await fs.readFile(new URL(file,root),'utf8');
  const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const p=directives(csp);
  assert.ok(p['media-src'].includes('https:'),file+' must allow the secure media link admitted by the player');
  assert.ok(p['media-src'].includes('blob:'));
  for(const local of ['http://127.0.0.1:*','http://localhost:*'])assert.ok(p['media-src'].includes(local),file+' must permit the declared loopback development media port');
  assert.ok(!p['media-src'].includes('http:'));
  for(const disallowed of ['https:','*',"'unsafe-inline'","'unsafe-eval'"])assert.ok(!p['script-src'].includes(disallowed),file);
 }
});

async function worker(){
 const callbacks={},session={},local={connection:{...connection}},pending=[],requests=[];
 const chrome={runtime:{id:'a'.repeat(32),getURL:p=>'chrome-extension://'+'a'.repeat(32)+'/'+p,
  onInstalled:{addListener:f=>callbacks.install=f},onMessage:{addListener:f=>callbacks.message=f},sendMessage:async()=>{}},
  storage:{local:{setAccessLevel:async()=>{},get:async()=>structuredClone(local)},session:{setAccessLevel:async()=>{},get:async()=>structuredClone(session),set:async value=>Object.assign(session,structuredClone(value))}},
  permissions:{contains:async()=>true,onRemoved:{addListener:()=>{}}},scripting:{executeScript:()=>new Promise(resolve=>pending.push(resolve))},sidePanel:{open:async()=>{}},
  contextMenus:{onClicked:{addListener:f=>callbacks.menu=f},removeAll:f=>f(),create:()=>{}},
  action:{onClicked:{addListener:f=>callbacks.action=f}},tabs:{query:async()=>[{id:3}]}};
 const source=(await fs.readFile(new URL('chrome-extension/background.js',root),'utf8')).replace(/^import .*;\n/,'');
 vm.runInNewContext(source,{...X,chrome,console,URL,crypto,requestServer:async(...args)=>{requests.push(args);return {};}});
 const send=message=>new Promise(resolve=>{callbacks.message(message,{id:chrome.runtime.id,url:chrome.runtime.getURL('sidepanel.html')},resolve);});
 const finish=(index,text,language='en')=>pending[index]([{result:{text,context:text+' in context',sourceUrl:'https://example.org/read',pageLanguage:language}}]);
 return {session,local,pending,send,finish,requests};
}

test('pending capture cannot overwrite a subsequently edited draft in any registered language',async()=>{
 assert.deepEqual(new Set(Object.keys(samples)),new Set(LANGUAGES.map(x=>x[0])));
 for(const [language] of LANGUAGES){
  const w=await worker();Object.assign(w.session,X.draftStorageValues({text:'old',note:'before',acknowledged:true},w.local.connection));
  const pending=w.send({type:'capture-selection',replace:true});await tick();
  const changed={text:samples[language],note:'new private note',sourceLang:language,acknowledged:false};
  const changedValues=X.draftStorageValues(changed,w.local.connection);Object.assign(w.session,changedValues);
  w.finish(0,samples[language],language);
  const response=await pending;assert.equal(response.ok,false,language);
  assert.match(response.error,/draft.*changed|changed.*draft/i);assert.deepEqual(X.storedDraft(w.session,w.local.connection),X.storedDraft(changedValues,w.local.connection));
 }
});

test('a slow earlier capture cannot overwrite a later explicit capture',async()=>{
 const w=await worker();const first=w.send({type:'capture-selection',replace:true});await tick();
 const second=w.send({type:'capture-selection',replace:true});await tick();
 w.finish(1,'newer');assert.equal((await second).ok,true);
 w.finish(0,'older');assert.equal((await first).ok,false);
 assert.equal(X.storedDraft(w.session,w.local.connection).text,'newer');
});

test('token rotation during a capture discards its result before private draft storage',async()=>{
 const w=await worker();const pending=w.send({type:'capture-selection'});await tick();
 w.local.connection={...connection,token:'nabu_ext_'+'b'.repeat(43)};
 w.finish(0,'selected');const response=await pending;
 assert.equal(response.ok,false);assert.match(response.error,/connection changed/i);assert.equal(w.session.draft,undefined);
});

test('worker rejects a same-account request if its expected origin or token changed before dispatch',async()=>{
 for(const change of [{origin:'https://another.example'},{token:'nabu_ext_'+'b'.repeat(43)}]){
  const w=await worker();Object.assign(w.local.connection,change);
  const response=await w.send({type:'server-request',path:'translate',method:'POST',body:{text:'PRIVATE'},expectedAccount:owner,
   expectedConnection:JSON.stringify([connection.origin,connection.accountId,connection.token])});
  assert.equal(response.ok,false);assert.equal(w.requests.length,0);
 }
});
