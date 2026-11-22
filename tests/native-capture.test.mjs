import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {normalizeNativeCapture,createInboundCaptureBridge} from '../mobile/inbound-capture.mjs';
import {installNativeCaptureReview} from '../public/nabu-native-capture.js';

const now=1805600000000;
const id='b42d8be7-1272-4d46-ab70-1c8e78e6ac57';
const secondId='b42d8be7-1272-4d46-ab70-1c8e78e6ac58';
const capture=(changes={})=>({id,kind:'selection',text:'وصل القطار 🚆。我们明天再见。',title:'',createdAt:now,expiresAt:now+600000,...changes});
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(initial=capture()) {
 let value=initial,listener=null;
 const reads=[],clears=[];
 const plugin={addListener:async(name,fn)=>{assert.equal(name,'captureAvailable');listener=fn;return {remove:async()=>{listener=null;}};},
  getPending:async()=>{reads.push(true);return value?{capture:value}:{};},
  clearPending:async({id}={})=>{clears.push(id||null);if(!id||value?.id===id)value=null;}};
 return {plugin,reads,clears,get value(){return value;},arrive(next){value=next;listener?.();}};
}

test('Native capture preserves selected Unicode/context, never invents its language, and separates link-only input',()=>{
 const text=capture().text,value=normalizeNativeCapture(capture(),{now});
 assert.equal(value.text,text);assert.equal(value.language,null);assert.equal(value.sourceUrl,'');
 const linked=normalizeNativeCapture(capture({kind:'share',text:'https://example.org/watch?v=chorus#t=42'}),{now});
 assert.equal(linked.text,'');assert.equal(linked.sourceUrl,'https://example.org/watch?v=chorus#t=42');
 const markup=normalizeNativeCapture(capture({text:'<script>private text</script>'}),{now});
 assert.equal(markup.text,'<script>private text</script>');
});

test('Native input rejects overlong, stale, malformed Unicode/control data and credential URLs without silent truncation',()=>{
 for(const change of [{text:'x'.repeat(20001)},{text:'\ud800'},{text:'\udc00'},{text:'a\0b'},
  {text:'   '},{text:'https://user:password@example.org/path'},{title:'x'.repeat(101)},
  {id:'other'},{kind:'clipboard'},{expiresAt:now},{createdAt:now+60001,expiresAt:now+660001}]) {
  assert.throws(()=>normalizeNativeCapture(capture(change),{now}),error=>/^NATIVE_CAPTURE_/.test(error.code));
 }
 assert.equal(normalizeNativeCapture(capture({text:'x'.repeat(19998)+'🚆'}),{now}).text.length,20000);
});

test('Clearing a native account invalidates an in-flight read, while ID-specific acknowledgement preserves a newer share',async()=>{
 let resolve;const f=fixture();f.plugin.getPending=()=>new Promise(r=>{resolve=r;});
 const bridge=createInboundCaptureBridge({plugin:f.plugin,now:()=>now});
 const read=bridge.read();await bridge.clear();resolve({capture:capture()});assert.equal(await read,null);
 f.arrive(capture({id:secondId}));await bridge.clear(id);assert.equal(f.value.id,secondId);
 await bridge.dispose();
});

test('Invalid native payload is discarded by opaque ID and exposed only as a generic error',async()=>{
 const f=fixture(capture({text:'PRIVATE\0INPUT'})),bridge=createInboundCaptureBridge({plugin:f.plugin,now:()=>now});
 await assert.rejects(bridge.read(),error=>error.code==='NATIVE_CAPTURE_INVALID'&&!error.message.includes('PRIVATE'));
 assert.deepEqual(f.clears,[id]);assert.equal(f.value,null);await bridge.dispose();
});

function reviewFixture({staged=async()=>({staged:true}),initial=capture(),guest=false,bindAccount=null}={}) {
 const dom=new JSDOM('<body><main id="main">Existing passage</main></body>',{url:'https://localhost/#/reader'}),w=dom.window,f=fixture(initial);
 const bridge=createInboundCaptureBridge({plugin:f.plugin,now:()=>now,notify:()=>w.dispatchEvent(new w.Event('nabu-native-capture'))});
 let session=guest?null:{user:{id:'account-a'},csrf:'session-a'};const stages=[];
 const ui=installNativeCaptureReview({document:w.document,window:w,native:{pendingCapture:()=>bridge.read(),discardCapture:id=>bridge.clear(id),...(bindAccount?{bindCaptureAccount:bindAccount}:{})},
  getSession:()=>session,stageDraft:async value=>{stages.push(value);return staged(value);}});
 return {dom,w,f,bridge,ui,stages,button:label=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label),
  account(next){session=next;w.dispatchEvent(new w.Event('nabu-account-change'));},
  async close(){ui.destroy();await bridge.dispose();w.close();}};
}

test('A native availability signal shows no private text and makes no draft/upload until explicit Review',async()=>{
 const h=reviewFixture();try{
  await h.ui.start();assert.equal(h.stages.length,0);assert.ok(!h.w.document.body.textContent.includes('وصل'));
  assert.equal(h.w.document.querySelector('#main').textContent,'Existing passage');
  assert.equal(h.w.location.href,'https://localhost/#/reader');
  h.button('Review shared text').click();await tick();await tick();
  assert.equal(h.stages.length,1);assert.equal(h.stages[0].text,capture().text);assert.equal(h.stages[0].language,null);
  assert.equal(h.f.value,null);assert.equal(h.w.document.querySelector('.native-capture-notice'),null);
 }finally{await h.close();}
});

test('An existing intake draft or active practice blocks replacement and preserves the native pending share for retry',async()=>{
 for(const reason of ['draft-present','practice-active','busy']) {
  const h=reviewFixture({staged:async()=>({staged:false,reason})});try{
   await h.ui.start();h.button('Review shared text').click();await tick();await tick();
   assert.equal(h.f.value.id,id);assert.ok(h.button('Review shared text'));assert.equal(h.stages.length,1);
   assert.equal(h.w.document.querySelector('#main').textContent,'Existing passage');
  }finally{await h.close();}
 }
});

test('Account changes and sign-out clear pending capture and prevent a late native read from opening in the next account',async()=>{
 const h=reviewFixture();try{
  await h.ui.start();let resolve;h.f.plugin.getPending=()=>new Promise(r=>{resolve=r;});
  h.button('Review shared text').click();await tick();h.account({user:{id:'account-b'},csrf:'session-b'});
  resolve({capture:capture()});await tick();await tick();
  assert.equal(h.stages.length,0);assert.equal(h.f.value,null);assert.equal(h.w.document.querySelector('.native-capture-notice'),null);
 }finally{await h.close();}
});

test('A new account waits for pending native data to clear before it can inspect another share',async()=>{
 const h=reviewFixture();try{
  await h.ui.start();let release;const original=h.f.plugin.clearPending;
  h.f.plugin.clearPending=body=>new Promise(resolve=>{release=async()=>{await original(body);resolve();};});
  h.account({user:{id:'account-b'},csrf:'session-b'});await tick();
  const count=h.f.reads.length;h.w.dispatchEvent(new h.w.Event('nabu-native-capture'));await tick();
  assert.equal(h.f.reads.length,count,'No native read is admitted ahead of the account-clear barrier');
  assert.equal(h.stages.length,0);await release();await tick();await tick();
  assert.equal(h.f.value,null);assert.equal(h.button('Review shared text'),undefined);
 }finally{await h.close();}
});

test('A slow earlier native inspection cannot replace a newer available capture',async()=>{
 const h=reviewFixture();try{
  let firstResolve,call=0;h.f.plugin.getPending=()=>++call===1?new Promise(resolve=>{firstResolve=resolve;}):Promise.resolve({capture:h.f.value});
  const started=h.ui.start();await tick();h.f.arrive(capture({id:secondId,text:'newer private selection'}));await tick();
  firstResolve({capture:capture()});await started;await tick();
  h.button('Review shared text').click();await tick();await tick();
  assert.equal(h.stages.length,1);assert.equal(h.stages[0].text,'newer private selection');
 }finally{await h.close();}
});

test('Guest shares require sign-in and re-sharing, with no text shown or quietly attached to a future account',async()=>{
 const h=reviewFixture({guest:true});try{
  await h.ui.start();assert.equal(h.stages.length,0);assert.equal(h.f.value,null);
  assert.match(h.w.document.body.textContent,/Sign in to Nabu, then share the text again/);
  assert.ok(!h.w.document.body.textContent.includes('وصل'));assert.equal(h.button('Review shared text'),undefined);
 }finally{await h.close();}
});

test('A rejected replacement keeps the exact prior native draft reviewable without an automatic import',async()=>{
 const h=reviewFixture();try{
  h.f.plugin.getPending=async()=>({capture:h.f.value,replacementRejected:true});
  await h.ui.start();assert.equal(h.stages.length,0);assert.equal(h.f.value.id,id);
  assert.match(h.w.document.body.textContent,/previous shared draft is still available/);
  assert.ok(!h.w.document.body.textContent.includes(capture().text));
  h.button('Review shared text').click();await tick();await tick();
  assert.equal(h.stages.length,1);assert.equal(h.stages[0].text,capture().text);assert.equal(h.f.value,null);
 }finally{await h.close();}
});

test('A native sign-in-required rejection gives the guest a useful next action without staging material',async()=>{
 const h=reviewFixture({guest:true,initial:null});try{
  h.f.plugin.getPending=async()=>({error:'sign-in-required'});
  await h.ui.start();assert.equal(h.stages.length,0);assert.equal(h.button('Review shared text'),undefined);
  assert.match(h.w.document.body.textContent,/Sign in to Nabu, then share the text again/);
  assert.match(h.w.document.body.textContent,/not been sent or imported/);
 }finally{await h.close();}
});

test('A newer share arriving during Review is not removed by the old acknowledgement and remains reviewable',async()=>{
 let complete;const h=reviewFixture({staged:()=>new Promise(resolve=>{complete=resolve;})});try{
  await h.ui.start();let lateInspect;const original=h.f.plugin.getPending;let slow=true;
  h.f.plugin.getPending=()=>{if(slow){slow=false;return new Promise(resolve=>{lateInspect=resolve;});}return original();};
  h.w.dispatchEvent(new h.w.Event('nabu-native-capture'));await tick();
  h.button('Review shared text').click();await tick();
  h.f.arrive(capture({id:secondId,text:'第二段'}));lateInspect({capture:h.f.value});await tick();
  assert.match(h.w.document.querySelector('.native-capture-notice').textContent,/Opening the shared draft/);
  complete({staged:true});await tick();await tick();
  assert.equal(h.f.value.id,secondId);assert.ok(h.button('Review shared text'));
 }finally{await h.close();}
});

test('Android target restricts incoming intent MIME types and registers its local plugin before bridge startup',async()=>{
 const [manifest,activity]=await Promise.all(['../android/app/src/main/AndroidManifest.xml','../android/app/src/main/java/app/nabu/learn/MainActivity.java'].map(p=>readFile(new URL(p,import.meta.url),'utf8')));
 const dom=new JSDOM(manifest,{contentType:'text/xml'}),doc=dom.window.document;
 for(const action of ['SEND','PROCESS_TEXT']) {
  const filter=[...doc.querySelectorAll('intent-filter')].find(f=>f.querySelector('action')?.getAttribute('android:name')==='android.intent.action.'+action);
  assert.ok(filter,action);assert.equal(filter.querySelector('data').getAttribute('android:mimeType'),'text/plain');
 }
 assert.ok(!manifest.includes('SYSTEM_ALERT_WINDOW'));assert.ok(!manifest.includes('READ_MEDIA'));
 assert.ok(activity.indexOf('registerPlugin(NabuCapturePlugin.class)')<activity.indexOf('super.onCreate(savedInstanceState)'));
 dom.window.close();
});

test('iOS binding transmits only the account identifier and invalidates older pending reads',async()=>{
 let complete;const f=fixture(),bindings=[];
 f.plugin.getPending=()=>new Promise(resolve=>{complete=resolve;});
 f.plugin.bindAccount=async body=>{bindings.push(body);};
 const bridge=createInboundCaptureBridge({plugin:f.plugin,now:()=>now});
 const old=bridge.read();await bridge.bindAccount('account-a');complete({capture:capture()});
 assert.equal(await old,null);assert.deepEqual(bindings,[{accountId:'account-a'}]);
 await bridge.bindAccount(null);assert.deepEqual(bindings.at(-1),{accountId:null});
 for(const invalid of ['',42,undefined,'x'.repeat(257),'private\0token'])await assert.rejects(bridge.bindAccount(invalid),e=>e.code==='NATIVE_CAPTURE_INVALID');
 await bridge.dispose();
});

test('shared review waits for iOS account binding before reading and never passes the session secret',async()=>{
 const bindings=[];let finish;
 const h=reviewFixture({bindAccount:accountId=>{bindings.push(accountId);return new Promise(resolve=>{finish=resolve;});}});
 try {
  const start=h.ui.start();await tick();
  assert.deepEqual(bindings,['account-a']);assert.equal(h.f.reads.length,0);assert.equal(h.stages.length,0);
  finish();await start;assert.equal(h.f.reads.length,1);assert.ok(h.button('Review shared text'));
  assert.ok(!JSON.stringify(bindings).includes('session-a'));
 }finally{await h.close();}
});

test('rapid iOS account changes clear old captures before binding the final account',async()=>{
 const order=[];let unblock;
 const h=reviewFixture({bindAccount:async accountId=>{order.push('bind:'+accountId);if(accountId==='account-a')await new Promise(resolve=>{unblock=resolve;});}});
 try {
  const start=h.ui.start();await tick();
  const original=h.f.plugin.clearPending;h.f.plugin.clearPending=async body=>{order.push('clear');await original(body);};
  h.account({user:{id:'account-b'},csrf:'session-b'});
  h.account({user:{id:'account-c'},csrf:'session-c'});
  unblock();await start;await tick();await tick();
  assert.deepEqual(order,['bind:account-a','clear','clear','bind:account-c']);
  assert.equal(h.f.value,null);assert.equal(h.stages.length,0);assert.equal(h.button('Review shared text'),undefined);
 }finally{await h.close();}
});

test('a failed iOS account binding cannot expose an old handoff or stage an intake',async()=>{
 const h=reviewFixture({bindAccount:async()=>{throw Error('Group is unavailable');}});
 try{await h.ui.start();assert.equal(h.f.reads.length,0);assert.equal(h.stages.length,0);assert.equal(h.button('Review shared text'),undefined);}
 finally{await h.close();}
});
