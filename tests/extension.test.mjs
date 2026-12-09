/** Extension protocol tests: Chrome permissions APIs are tested separately with fixtures. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import * as X from '../chrome-extension/common.js';
const draft={text:'water',meaning:'agua',sourceLang:'en',targetLang:'es',context:'A glass of water.',note:'Private note',sourceUrl:'https://example.org/a?secret=x#private'};
const config={origin:'http://127.0.0.1:8000',token:'nabu_ext_'+'a'.repeat(43)};
function fakeFetch(t,fn){const old=globalThis.fetch;globalThis.fetch=fn;t.after(()=>globalThis.fetch=old);}
test('connection origin permits HTTPS or loopback but rejects insecure remote',()=>{assert.equal(X.serverOrigin(config.origin),config.origin);assert.equal(X.serverOrigin('https://example.org/'),'https://example.org');for(const u of ['http://remote.example','https://u:p@example.org','https://example.org/x','https://example.org?x=1'])assert.throws(()=>X.serverOrigin(u));});
test('capture includes editable context and note, not progress claims',()=>{const p=X.capturePayload(draft,'test');assert.equal(p.content.note,'Private note');assert.equal(p.content.learningMode,'reference');assert.equal(p.sourceUrl,'https://example.org/a');assert.equal(p.content.reviewStatus,'draft');assert(!('schedule' in p.content));});
test('source opt-out and media offset are respected',()=>{const p=X.capturePayload({...draft,includeSource:false,offsetSeconds:'12.5'},'id');assert.equal(p.sourceUrl,'');assert.equal(p.offsetSeconds,12.5);assert.throws(()=>X.capturePayload({...draft,offsetSeconds:'bad'},'id'));});
test('blank, oversized or same-language captures fail before network',()=>{for(const d of [{...draft,text:''},{...draft,meaning:''},{...draft,note:'x'.repeat(1001)},{...draft,text:'x'.repeat(2001)},{...draft,targetLang:'en'}])assert.throws(()=>X.capturePayload(d,'id'));});
test('idempotency fingerprint excludes save ID but includes context edits',()=>{const a=X.capturePayload(draft,'a'),b=X.capturePayload(draft,'b');assert.equal(X.saveFingerprint(a),X.saveFingerprint(b));b.content.note='new';assert.notEqual(X.saveFingerprint(a),X.saveFingerprint(b));});
test('backend calls are credentialless, no redirects, and bearer-only',async t=>{fakeFetch(t,async(url,o)=>{assert.equal(url,config.origin+'/api/extension/status');assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer '+config.token);return Response.json({handle:'alice'});});assert.equal((await X.requestServer(config,'status')).handle,'alice');});
test('extension cannot request arbitrary server routes or methods',async()=>{await assert.rejects(X.requestServer(config,'../library'),/Unsupported/);await assert.rejects(X.requestServer(config,'status',{method:'POST'}),/Unsupported/);await assert.rejects(X.requestServer({...config,token:'bad'},'status'),/Connect/);});
test('provider errors preserve actionable message',async t=>{fakeFetch(t,async()=>Response.json({detail:'Connection expired'},{status:401}));await assert.rejects(X.requestServer(config,'status'),/Connection expired/);});
test('non-JSON response is not accepted as a saved capture',async t=>{fakeFetch(t,async()=>new Response('<html>wrong server</html>'));await assert.rejects(X.requestServer(config,'capture',{method:'POST',body:{}}),/did not return a Nabu response/);});
test('extension manifest has no passive content scripts, history or external message access',async()=>{const m=JSON.parse(await fs.readFile(new URL('../chrome-extension/manifest.json',import.meta.url),'utf8'));assert.equal(m.manifest_version,3);assert(!m.content_scripts);assert(!m.externally_connectable);assert(!m.permissions.includes('history'));assert(!m.host_permissions.includes('<all_urls>'));assert(m.permissions.includes('activeTab'));});

import vm from 'node:vm';
async function workerFixture(t){
 const events={},session={},local={},calls=[];const source=(await fs.readFile(new URL('../chrome-extension/background.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'');
 const chrome={runtime:{id:'a'.repeat(32),getURL:path=>'chrome-extension://'+'a'.repeat(32)+'/'+path,onInstalled:{addListener:f=>events.install=f},onMessage:{addListener:f=>events.message=f},sendMessage:async()=>{}},storage:{local:{setAccessLevel:async()=>{},get:async()=>local},session:{setAccessLevel:async()=>{},get:async()=>session,set:async obj=>Object.assign(session,obj)}},permissions:{contains:async()=>true,onRemoved:{addListener:()=>{}}},scripting:{executeScript:async()=>[{result:{text:'water',context:'Please bring water',sourceUrl:'https://example.org/media'}}]},sidePanel:{open:async()=>{}},contextMenus:{onClicked:{addListener:f=>events.menu=f},removeAll:f=>f(),create:()=>{}},action:{onClicked:{addListener:f=>events.action=f}},tabs:{query:async()=>[{id:3}]}};
 const ctx=vm.createContext({...X,chrome,console,URL,requestServer:async(config,path,options)=>{calls.push({config,path,options});return {saved:true};}});vm.runInContext(source,ctx);
 const sender={id:chrome.runtime.id,url:chrome.runtime.getURL('sidepanel.html')};
 const send=(message,from=sender)=>new Promise(resolve=>{const accepted=events.message(message,from,resolve);if(!accepted)resolve(null);});
 return {events,session,local,calls,send,sender};
}
test('worker rejects messages from visited pages or different extensions',async t=>{const w=await workerFixture(t);assert.equal(await w.send({type:'server-request',path:'status'},{id:w.sender.id,url:'https://evil.example'}),null);assert.equal(await w.send({type:'server-request',path:'status'},{id:'b'.repeat(32),url:w.sender.url}),null);assert.equal(w.calls.length,0);});
test('worker capture is explicit and stores only selected excerpt fixture',async t=>{const w=await workerFixture(t);assert(!w.session.draft);const r=await w.send({type:'capture-selection'});assert.equal(r.ok,true);const kept=X.storedDraft(w.session,w.local.connection);assert.equal(kept.text,'water');assert.equal(kept.note,'');assert.equal(w.calls.length,0);});
test('worker never overwrites an unsaved capture unless deliberately replaced',async t=>{const w=await workerFixture(t);w.session.draft={text:'old',note:'keep',acknowledged:false};const r=await w.send({type:'capture-selection'});assert.equal(r.ok,false);assert.match(r.error,/unsaved capture/);assert.equal(w.session.draft.note,'keep');assert.equal((await w.send({type:'capture-selection',replace:true})).ok,true);});
test('worker sends configured credential only to controlled API helper',async t=>{const w=await workerFixture(t);w.local.connection=config;const r=await w.send({type:'server-request',path:'capture',method:'POST',body:{}});assert.equal(r.ok,true);assert.equal(w.calls[0].config,config);assert.equal(w.calls[0].path,'capture');});

test('YouTube source retains the video ID but drops tracking tokens',()=>{assert.equal(X.sourceURL('https://www.youtube.com/watch?v=abcdefghijk&token=secret#private'),'https://www.youtube.com/watch?v=abcdefghijk');});

test('reader file preserves the exact UTF-16 occurrence in its excerpt and includes only capture fields',()=>{
 const text='🌒 العين ثم العين',quote='العين',start=text.lastIndexOf(quote);
 const packet=X.readerSelectionPacket({text:quote,context:text,contextSelectionStart:start,contextSelectionEnd:start+quote.length,
  pageLanguage:'ar-LB',sourceUrl:'https://example.test/private/document',sourceTitle:'Private',offsetSeconds:42,
  note:'private note',transcript:'private transcript',meaning:'private gloss',_nabuDraftOwner:'private account'});
 assert.deepEqual(packet,{schema:'nabu.app-capture/1',kind:'web',text,lang:'ar',selection:{start,end:start+quote.length,unit:'utf16',quote}});
});

test('reader export keeps repeated unanchored quotes unresolved and refuses stale explicit offsets',()=>{
 const packet=X.readerSelectionPacket({text:'dos',context:'dos y dos',sourceLang:'en'});
 assert.deepEqual(packet.selection,{quote:'dos'});assert.equal(packet.text,'dos y dos');assert.equal(packet.lang,undefined);
 assert.throws(()=>X.readerSelectionPacket({text:'dos',context:'dos y dos',contextSelectionStart:1,contextSelectionEnd:4}),/matches/);
 assert.equal(X.readerSelectionPacket({text:'dos',context:'unrelated private line'}).text,'dos');
});

test('reader export accepts a declared language or current page hint, never a stale panel default',()=>{
 const manual={text:'门',pageLanguage:'en',sourceLang:'zh-CN',sourceLanguageEdited:true};
 assert.equal(X.readerSelectionPacket(manual).lang,'zh');
 assert.equal(X.readerSelectionPacket({text:'门',pageLanguage:'zh-Hans',sourceLang:'en'}).lang,'zh');
 assert.equal(X.readerSelectionPacket({text:'门',sourceLang:'es',sourceLanguageOrigin:'page-declared'}).lang,undefined);
 assert.throws(()=>X.readerSelectionPacket({text:'   '}));
});

test('Chrome export is read by the chapter adapter with repeat, revision and owner boundaries intact',async()=>{
 const {normalizeCapture,restoreCapture}=await import('../labs/decision-desk/chapter/app-capture.mjs');
 const context='📖\r\nLes yeux et les yeux.',quote='yeux',start=context.lastIndexOf(quote);
 const draft={text:quote,context,pageLanguage:'fr-CA',sourceUrl:'https://example.test/private',note:'not shared'};
 const packet=X.readerSelectionPacket({...draft,contextSelectionStart:start,contextSelectionEnd:start+quote.length});
 const imported=await normalizeCapture(JSON.parse(JSON.stringify(packet)),'es');
 assert.equal(imported.selectionStatus,'pinned');assert.equal(imported.lang,'fr');assert.equal(imported.origin.url,null);
 assert.equal(imported.pin.start,imported.text.lastIndexOf(quote));assert.equal(imported.pin.quote,quote);
 assert.equal((await restoreCapture(imported,{...imported,text:imported.text.replace('Les','Des')})).status,'unavailable');
 assert.equal((await normalizeCapture(X.readerSelectionPacket(draft),'fr')).selectionStatus,'ambiguous');
});
