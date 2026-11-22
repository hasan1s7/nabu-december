import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createExtensionCircuitTransport} from '../chrome-extension/circuit-transport.js';
import {createCircuitClient} from '../public/nabu-circuit-client.js';
import * as X from '../chrome-extension/common.js';
import {LANGUAGES} from '../public/nabu-core.js';

const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const config={origin:'http://127.0.0.1:8000',token:'nabu_ext_'+'a'.repeat(43),accountId:owner};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('Circuit allowlist admits concrete API contracts and rejects generic proxy paths',()=>{
 for(const [path,method] of [['circuit/catalogue','GET'],['circuit/preferences','PUT'],['circuit/saved?offset=0&limit=24','GET'],
  ['circuit/tasks/moment-task%3Adream%3Afirst?version=1','GET'],['circuit/practice/start','POST'],
  ['circuit/practice/'+owner+'/answer','POST'],['circuit/practice/'+owner+'/playback','POST'],
  ['circuit/interventions/'+owner+'/cancel','POST'],['circuit/decisions/'+owner+'/replay','POST']])assert.equal(X.allowsCircuitRequest(path,method),true,path);
 for(const [path,method] of [['circuit/../library','GET'],['circuit/%2e%2e/library','GET'],['circuit/catalogue','DELETE'],
  ['circuit/catalogue?url=https://evil.example','GET'],['circuit/saved?limit=1000','GET'],['circuit/saved?limit=2&limit=3','GET'],
  ['circuit/tasks/a%2Fb','GET'],['circuit/practice/'+owner+'/answer','GET'],['https://evil.example/circuit/catalogue','GET']])assert.equal(X.allowsCircuitRequest(path,method),false,path);
});

test('Circuit HTTP transport pins account header without cookies or redirects',async t=>{
 const old=globalThis.fetch;t.after(()=>globalThis.fetch=old);
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,config.origin+'/api/extension/circuit/preferences');assert.equal(options.method,'PUT');
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.equal(options.headers['X-Nabu-Account'],owner);assert.equal(options.headers.Authorization,'Bearer '+config.token);
  return Response.json({revision:1});
 };
 assert.equal((await X.requestServer(config,'circuit/preferences',{method:'PUT',body:{preferences:{}}})).revision,1);
 await assert.rejects(X.requestServer({...config,accountId:''},'circuit/catalogue'),/confirm the account/);
});

test('all registered language hints preserve script choices and remain hints',()=>{
 assert.deepEqual(new Set(X.LANGUAGES.map(x=>x[0])),new Set(LANGUAGES.map(x=>x[0])));
 for(const [language] of LANGUAGES)assert.equal(X.pageLanguageHint(language),language);
 assert.equal(X.pageLanguageHint('ar-MA'),'ar');assert.equal(X.pageLanguageHint('pt-BR'),'pt');
 assert.equal(X.pageLanguageHint('es-MX'),'es');assert.equal(X.pageLanguageHint('zh-Hans'),'zh-CN');
 assert.equal(X.pageLanguageHint('zh-Hant'),null);assert.equal(X.pageLanguageHint('not a language'),null);
});

test('selected phrase maps to exact UTF16 context and strips notes, secrets and tracking',()=>{
 const draft={text:'مفتاح',context:'🔑 هذا مفتاح البيت.',sourceLang:'ar',sourceTitle:'a'.repeat(99)+'🔑 tail',
  sourceUrl:'https://example.org/read?token=private#fragment',offsetSeconds:'12.5',note:'PRIVATE NOTE',meaning:'private draft',token:'secret'};
 const source=X.capturedCircuitSource(draft);
 assert.equal(source.text.slice(source.selectionStart,source.selectionEnd),'مفتاح');assert.equal(source.selectionStart,7);
 assert.equal(source.title,'a'.repeat(99));assert.equal(source.sourceUrl,'https://example.org/read');assert.equal(source.seconds,13);
 for(const field of ['note','meaning','token'])assert.equal(field in source,false);
 const privateSource=X.capturedCircuitSource({...draft,includeSource:false});assert.equal('sourceUrl' in privateSource,false);assert.equal('seconds' in privateSource,false);
 for(const [language] of LANGUAGES)assert.equal(X.capturedCircuitSource({...draft,sourceLang:language}).language,language);
});

function bridgeFixture(handler){
 const local={connection:{...config}},listeners=new Set(),calls=[],resets=[];
 const chrome={storage:{local:{get:async()=>local},onChanged:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)}},
  runtime:{sendMessage:async message=>{calls.push(message);return message.path==='status'?{ok:true,data:{accountId:local.connection?.accountId,handle:'fixture',circuitDecisions:{available:true}}}:handler(message);}}};
 const bridge=createExtensionCircuitTransport({chrome,onReset:reason=>resets.push(reason)});
 return {bridge,local,listeners,calls,resets,chrome};
}
test('actual shared client uses the extension bridge with owner and no private persistent outbox',async()=>{
 const f=bridgeFixture(async m=>({ok:true,data:{seen:m.body}}));await f.bridge.refresh();
 const client=createCircuitClient({transport:f.bridge.transport,getActor:f.bridge.getActor});
 const result=await client.intake({text:'A passage',title:'Private',language:'en'});
 assert.equal(result.seen.text,'A passage');assert.equal(f.calls.at(-1).path,'circuit/intake');assert.equal(f.calls.at(-1).expectedAccount,owner);
 assert.equal(typeof result.seen.requestId,'string');assert.deepEqual(Object.keys(f.local),['connection']);client.dispose();f.bridge.dispose();
});
test('bridge discards late private responses when connection changes without a storage notification',async()=>{
 let finish;const f=bridgeFixture(()=>new Promise(resolve=>finish=resolve));await f.bridge.refresh();
 const pending=f.bridge.transport({path:'/saved',actor:f.bridge.getActor()});await tick();
 f.local.connection={...config,accountId:other};finish({ok:true,data:{private:'old owner'}});
 await assert.rejects(pending,/account changed/);f.bridge.dispose();
});
test('storage change immediately invalidates actor and resets shared client state',async()=>{
 const f=bridgeFixture(async()=>({ok:true,data:{}}));await f.bridge.refresh();
 f.local.connection=null;for(const listener of f.listeners)listener({connection:{oldValue:config,newValue:null}},'local');
 assert.equal(f.bridge.getActor(),null);assert(f.resets.includes('connection-changed'));await tick();f.bridge.dispose();assert.equal(f.listeners.size,0);
});
test('aborted extension response cannot populate a closed shared view',async()=>{
 let finish;const f=bridgeFixture(()=>new Promise(resolve=>finish=resolve));await f.bridge.refresh();
 const controller=new AbortController();const pending=f.bridge.transport({path:'/saved',actor:f.bridge.getActor(),signal:controller.signal});await tick();controller.abort();
 finish({ok:true,data:{private:'old response'}});await assert.rejects(pending,e=>e.name==='AbortError');f.bridge.dispose();
});
test('revoked extension authorization clears cached actor and notifies the shared view',async()=>{
 const f=bridgeFixture(async()=>({ok:false,error:'Connection revoked',status:401}));await f.bridge.refresh();
 await assert.rejects(f.bridge.transport({path:'/saved',actor:f.bridge.getActor()}),/revoked/);
 assert.equal(f.bridge.getActor(),null);assert(f.resets.includes('authorization-lost'));f.bridge.dispose();
});

async function workerFixture({pageLanguage='ar-MA'}={}){
 const events={},session={},local={connection:{...config}},calls=[],messages=[];
 let request=async()=>({items:[]});
 const chrome={runtime:{id:'a'.repeat(32),getURL:p=>'chrome-extension://'+'a'.repeat(32)+'/'+p,onInstalled:{addListener:f=>events.install=f},onMessage:{addListener:f=>events.message=f},sendMessage:async m=>messages.push(m)},
  storage:{local:{setAccessLevel:async()=>{},get:async()=>local},session:{setAccessLevel:async()=>{},get:async()=>session,set:async o=>Object.assign(session,o)}},
  permissions:{contains:async()=>true,onRemoved:{addListener:()=>{}}},scripting:{executeScript:async()=>[{result:{text:'مفتاح',context:'هذا مفتاح البيت.',sourceUrl:'https://example.org/read',pageLanguage}}]},
  sidePanel:{open:async()=>{}},contextMenus:{onClicked:{addListener:f=>events.menu=f},removeAll:f=>f(),create:()=>{}},action:{onClicked:{addListener:f=>events.action=f}},tabs:{query:async()=>[{id:3}]}};
 const source=(await fs.readFile(new URL('../chrome-extension/background.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'');
 vm.runInNewContext(source,{...X,chrome,console,URL,crypto,requestServer:async(c,p,o)=>{calls.push({c,p,o});return request(c,p,o);}});
 const sender={id:chrome.runtime.id,url:chrome.runtime.getURL('sidepanel.html')};
 return {events,session,local,calls,messages,setRequest:fn=>request=fn,
  send:m=>new Promise(resolve=>{if(!events.message(m,sender,resolve))resolve(null);})};
}
test('zero-screenshot Understand gesture preserves existing capture notes and binds one explicit intent',async()=>{
 const f=await workerFixture();f.session.draft={text:'old capture',note:'Keep this private note',sourceLang:'en'};
 f.events.menu({menuItemId:'nabu-understand'},{id:3});await tick();await tick();
 assert.equal(f.session.draft.note,'Keep this private note');assert.equal(f.session.draft.text,'old capture');
 assert.equal(f.session.circuitSelection.source.text,'مفتاح');assert.equal(f.session.circuitSelection.source.sourceLang,'ar');
 assert.equal(f.session.circuitSelection.accountId,owner);assert.equal('note' in f.session.circuitSelection.source,false);
 assert.equal(f.calls.length,0,'Service worker only hands the explicit intent to the panel; it sends no page body itself.');
 assert(f.messages.some(m=>m.type==='circuit-selection-ready'));
});
test('page language hint does not overwrite a learner-edited language',async()=>{
 const f=await workerFixture();Object.assign(f.session,X.draftStorageValues({sourceLang:'fr',sourceLanguageEdited:true},f.local.connection));
 const result=await f.send({type:'capture-selection'});assert.equal(result.ok,true);assert.equal(X.storedDraft(f.session,f.local.connection).sourceLang,'fr');
});
test('Understand requires a new language choice when the selected page has no supported declaration',async()=>{
 const f=await workerFixture({pageLanguage:''});f.session.draft={text:'old passage',sourceLang:'fr',sourceLanguageEdited:true,note:'old note'};
 f.events.menu({menuItemId:'nabu-understand'},{id:3});await tick();await tick();
 assert.equal(f.session.circuitSelection.source.sourceLang,null);
 assert.equal(f.session.draft.sourceLang,'fr');assert.equal(f.session.draft.note,'old note');assert.equal(f.calls.length,0);
});
test('runtime rejects mismatched account before request and drops a result after token rotation',async()=>{
 const f=await workerFixture();const rejected=await f.send({type:'server-request',path:'circuit/saved',expectedAccount:other});assert.equal(rejected.ok,false);assert.equal(f.calls.length,0);
 let finish;f.setRequest(()=>new Promise(resolve=>finish=resolve));
 const pending=f.send({type:'server-request',path:'circuit/saved',expectedAccount:owner});await tick();
 f.local.connection={...config,token:'nabu_ext_'+'b'.repeat(43)};finish({private:'old result'});
 const result=await pending;assert.equal(result.ok,false);assert.equal('data' in result,false);
});
test('shared Chrome module package is byte-identical and adds no passive capture permissions',async()=>{
 execFileSync('python3',['tools/build_circuit_extension.py','--check'],{cwd:new URL('../',import.meta.url)});
 const manifest=JSON.parse(await fs.readFile(new URL('../chrome-extension/manifest.json',import.meta.url),'utf8'));
 assert.deepEqual(manifest.permissions,['activeTab','scripting','storage','sidePanel','contextMenus']);assert(!manifest.content_scripts);assert(!manifest.externally_connectable);
 const html=await fs.readFile(new URL('../chrome-extension/sidepanel.html',import.meta.url),'utf8');
 assert(html.includes('id="capture-form"'));assert(html.includes('id="circuit-extension-root"'));assert(html.includes('No screenshot'));
});
