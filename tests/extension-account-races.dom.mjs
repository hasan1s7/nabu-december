/** Actual classic panel code with controlled Chrome replies; no installed browser claim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {LANGUAGES,capturePayload,saveFingerprint,draftStorageKey,storedDraft,draftStorageValues,connectionIdentity} from '../chrome-extension/common.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const samples={en:'private word',ar:'كَلِمة خاصة','zh-CN':'私密词语',fr:'cafe\u0301 privé',ru:'личное слово',es:'palabra privada',de:'privates Wort',it:'parola privata',ja:'秘密の言葉',ko:'비공개 단어',pt:'palavra privada',tr:'özel sözcük'};
const account='11111111-1111-4111-8111-111111111111';
const otherAccount='22222222-2222-4222-8222-222222222222';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

async function panel(t,{initialDraft={},holdInitial=false,unboundLegacy=false,transcriptionEnabled=false}={}){
 const html=await fs.readFile(new URL('../chrome-extension/sidepanel.html',import.meta.url),'utf8');
 const source=(await fs.readFile(new URL('../chrome-extension/sidepanel.js',import.meta.url),'utf8')).replace(/^import .*\n/gm,'');
 const dom=new JSDOM(html,{url:'https://extension-fixture.invalid/',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const storageListeners=new Set(),messageListeners=new Set();
 const local={connection:{origin:'https://nabu.example',accountId:account,token:'original-fixture-token'}};
 const session=unboundLegacy?{draft:structuredClone(initialDraft)}:draftStorageValues(initialDraft,local.connection);
 const captured=[],gets=[],sets=[],statuses=[],calls=[],encodings=[],connectionGets=[],accepted=[];
 let holdGet=holdInitial,holdSet=false,holdStatus=false,holdConnectionGet=false,recorderCallbacks;
 const chrome={storage:{local:{get:async()=>{const snapshot=structuredClone(local);if(!holdConnectionGet)return snapshot;holdConnectionGet=false;const gate=deferred();connectionGets.push(()=>gate.resolve(snapshot));return gate.promise;}},
  session:{get:async()=>{const snapshot=structuredClone(session);if(!holdGet)return snapshot;holdGet=false;const gate=deferred();gets.push(()=>gate.resolve(snapshot));return gate.promise;},
   set:async value=>{if(holdSet){holdSet=false;const gate=deferred();sets.push(()=>{Object.assign(session,structuredClone(value));gate.resolve();});return gate.promise;}Object.assign(session,structuredClone(value));}},
  onChanged:{addListener:fn=>storageListeners.add(fn)}},
  runtime:{onMessage:{addListener:fn=>messageListeners.add(fn)},openOptionsPage:async()=>{},
   sendMessage:async message=>{calls.push(structuredClone(message));
    if(message.type==='capture-selection'){const gate=deferred();captured.push(draft=>gate.resolve({ok:true,data:draft}));return gate.promise;}
    if(message.expectedConnection!==undefined&&message.expectedConnection!==JSON.stringify([local.connection.origin,local.connection.accountId,local.connection.token]))return {ok:false,error:'The account connection changed.'};
    accepted.push(structuredClone(message));
    if(message.path==='status'){const response={ok:true,data:{accountId:local.connection.accountId,handle:local.connection.accountId===account?'alice':'bob',transcriptionEnabled}};
     if(holdStatus){holdStatus=false;const gate=deferred();statuses.push(()=>gate.resolve(response));return gate.promise;}return response;}
    return {ok:true,data:{saved:true,cardId:'fixture'}};
   }},tabs:{create:async()=>{}}};
 Object.assign(dom.window,{chrome,LANGUAGES,capturePayload,saveFingerprint,draftStorageKey,storedDraft,draftStorageValues,connectionIdentity,
  M:{createDeviceSpeaker:()=>({stop(){},play(){}}),createRecorder:options=>{recorderCallbacks=options;return {discard(){},getState:()=> 'idle'};},audioBase64:()=>{const gate=deferred();encodings.push(()=>gate.resolve('PRIVATE_OLD_AUDIO_FIXTURE'));return gate.promise;}},
  installCircuitPanel:async()=>({dispose(){}}),confirm:()=>true});
 const ready=dom.window.eval('(async()=>{'+source+'\n})()');
 dom.window.URL.createObjectURL=()=> 'blob:controlled-audio-fixture';dom.window.URL.revokeObjectURL=()=>{};
 const changeAccount=()=>{
  local.connection={...local.connection,accountId:otherAccount,token:'new-fixture-token'};
  for(const key of Object.keys(session))delete session[key];
  for(const listener of storageListeners)listener({connection:{newValue:structuredClone(local.connection)}},'local');
 };
 const $=id=>dom.window.document.getElementById(id);
 return {dom,ready,$,session,local,captured,gets,sets,statuses,calls,changeAccount,encodings,connectionGets,accepted,
  holdNextGet:()=>{holdGet=true;},holdNextSet:()=>{holdSet=true;},holdNextStatus:()=>{holdStatus=true;},
  holdNextConnectionGet:()=>{holdConnectionGet=true;},audioReady:()=>recorderCallbacks.onReady({type:'audio/webm'}),
  notify:message=>{for(const listener of messageListeners)listener(message);}};
}

test('a late capture reply cannot refill private text after an extension account switch in any registry language',async t=>{
 assert.deepEqual(new Set(Object.keys(samples)),new Set(LANGUAGES.map(x=>x[0])));
 for(const [language] of LANGUAGES){
  const f=await panel(t);await f.ready;f.$('capture').click();await tick();assert.equal(f.captured.length,1);
  f.changeAccount();await tick();
  f.captured[0]({text:samples[language],context:'PRIVATE PREVIOUS ACCOUNT',sourceLang:language});await tick();
  assert.equal(f.$('selection').value,'',language);assert.equal(f.$('context').value,'',language);
 }
});

test('a late draft-updated storage snapshot cannot restore cleared private notes',async t=>{
 const f=await panel(t);await f.ready;
 Object.assign(f.session,draftStorageValues({text:'PRIVATE OLD TEXT',note:'PRIVATE OLD NOTE'},f.local.connection));f.holdNextGet();f.notify({type:'draft-updated'});
 await tick();assert.equal(f.gets.length,1);f.changeAccount();await tick();f.gets[0]();await tick();
 assert.equal(f.$('selection').value,'');assert.equal(f.$('note').value,'');
});

test('an initial storage snapshot is discarded if the connection changes before it arrives',async t=>{
 const f=await panel(t,{initialDraft:{text:'PRIVATE INITIAL SNAPSHOT'},holdInitial:true});
 await tick();
 assert.equal(f.gets.length,1);f.changeAccount();await tick();f.gets[0]();await f.ready;
 assert.equal(f.$('selection').value,'');assert.match(f.$('connection-status').textContent,/@bob/);
});

test('an older account status cannot replace the newly connected account',async t=>{
 const f=await panel(t,{holdInitial:true});await tick();f.holdNextStatus();f.gets[0]();await tick();assert.equal(f.statuses.length,1);
 f.changeAccount();await tick();f.statuses[0]();await f.ready;
 assert.match(f.$('connection-status').textContent,/@bob/);
});

test('a save paused in local persistence cannot send the previous account payload after a switch',async t=>{
 const f=await panel(t,{initialDraft:{text:'private',meaning:'privado',sourceLang:'en',targetLang:'es'}});await f.ready;
 f.holdNextSet();f.$('capture-form').dispatchEvent(new f.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(f.sets.length,1);f.changeAccount();await tick();f.sets[0]();await tick();
 assert.equal(f.calls.filter(call=>call.path==='capture').length,0);
 assert.equal(f.$('selection').value,'');
});

test('a late old-account storage write cannot erase or reveal the new account draft on reload',async t=>{
 const f=await panel(t,{initialDraft:{text:'private',meaning:'privado',sourceLang:'en',targetLang:'es'}});await f.ready;
 f.holdNextSet();f.$('capture-form').dispatchEvent(new f.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 f.changeAccount();await tick();
 const current={text:'NEW ACCOUNT TEXT',note:'NEW ACCOUNT NOTE',sourceLang:'en',targetLang:'es'};
 Object.assign(f.session,draftStorageValues(current,f.local.connection));
 f.sets[0]();await tick();f.notify({type:'draft-updated'});await tick();
 assert.equal(f.$('selection').value,current.text);assert.equal(f.$('note').value,current.note);
 assert.equal(f.calls.filter(call=>call.path==='capture').length,0);
});

test('recording encoding begun under the previous account is not sent after a switch and new recording',async t=>{
 const f=await panel(t,{transcriptionEnabled:true});await f.ready;f.audioReady();f.$('transcribe').click();await tick();
 assert.equal(f.encodings.length,1);f.changeAccount();await tick();f.audioReady();f.encodings[0]();await tick();
 assert.equal(f.calls.filter(call=>call.path==='transcribe').length,0);
});

test('classic requests bind the full connection while a delayed account read crosses origin or token changes',async t=>{
 for(const change of [{origin:'https://another.example'},{token:'rotated-fixture-token'}]){
  const f=await panel(t,{initialDraft:{text:'private',meaning:'privado',sourceLang:'en',targetLang:'es'}});await f.ready;
  const expected=JSON.stringify([f.local.connection.origin,f.local.connection.accountId,f.local.connection.token]);
  f.holdNextConnectionGet();f.$('translate').click();await tick();assert.equal(f.connectionGets.length,1);
  Object.assign(f.local.connection,change);f.connectionGets[0]();await tick();
  const request=f.calls.find(call=>call.path==='translate');assert.ok(request);
  assert.equal(request.expectedConnection,expected);assert.equal(f.accepted.filter(call=>call.path==='translate').length,0);
 }
});

test('a connected account cannot display or silently adopt an unbound legacy draft and new work preserves it',async t=>{
 const legacy={text:'UNKNOWN OLD OWNER',note:'RETAIN THIS LEGACY NOTE'};
 const f=await panel(t,{initialDraft:legacy,unboundLegacy:true});await f.ready;
 assert.equal(f.$('selection').value,'');assert.equal(f.$('note').value,'');assert.match(f.$('status').textContent,/older|legacy|unbound/i);
 f.notify({type:'draft-updated'});await tick();assert.match(f.$('status').textContent,/unbound/i);assert.equal(f.$('selection').value,'');
 f.$('selection').value='NEW OWN WORK';f.$('selection').dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));await tick();
 assert.deepEqual(f.session.draft,legacy);assert.equal(storedDraft(f.session,f.local.connection).text,'NEW OWN WORK');
});
