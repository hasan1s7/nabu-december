/** Actual panel controller + shared client imports; no installed Chrome claim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {installCircuitPanel} from '../chrome-extension/circuit-panel.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const owner='11111111-1111-4111-8111-111111111111';

async function fixture(){
 const html=await fs.readFile(new URL('../chrome-extension/sidepanel.html',import.meta.url),'utf8');
 const dom=new JSDOM(html,{url:'https://extension-fixture.invalid/'}),session={},local={connection:{accountId:owner,origin:'http://127.0.0.1:8000'}},calls=[],storageListeners=new Set(),messages=new Set();
 const chrome={storage:{local:{get:async()=>local},session:{get:async()=>session,remove:async key=>delete session[key]},
  onChanged:{addListener:fn=>storageListeners.add(fn),removeListener:fn=>storageListeners.delete(fn)}},runtime:{onMessage:{addListener:fn=>messages.add(fn),removeListener:fn=>messages.delete(fn)},
   openOptionsPage:async()=>{},sendMessage:async message=>{calls.push(message);return {ok:false,error:'No connected test server',status:401};}}};
 return {dom,session,local,calls,storageListeners,messages,chrome};
}
test('unknown-language selection is held for a visible choice before any transmission',async()=>{
 const f=await fixture();
 f.session.circuitSelection={id:'intent-one',accountId:owner,origin:f.local.connection.origin,source:{text:'<private> unseen text',context:'Context',sourceUrl:'https://example.org/'}};
 const panel=await installCircuitPanel({chrome:f.chrome,document:f.dom.window.document,captureValues:()=>({sourceLang:'es'}),say:()=>{}});
 await tick();await tick();
 assert.equal(f.calls.length,0);assert.equal(f.session.circuitSelection,undefined);
 const choice=f.dom.window.document.querySelector('.circuit-language-choice');assert(choice);assert.equal(choice.querySelectorAll('option').length,12);
 assert(choice.textContent.includes('<private> unseen text'));assert.equal(choice.querySelector('private'),null);
 [...choice.querySelectorAll('button')].find(b=>b.textContent==='Cancel').click();await tick();assert.equal(f.calls.length,0);assert.equal(choice.isConnected,false);
 panel.dispose();f.dom.window.close();
});
test('account change removes a pending private selection and cancels its language prompt',async()=>{
 const f=await fixture();f.session.circuitSelection={id:'intent-two',accountId:owner,origin:f.local.connection.origin,source:{text:'PRIVATE OLD OWNER'}};
 const panel=await installCircuitPanel({chrome:f.chrome,document:f.dom.window.document,captureValues:()=>({sourceLang:'en'}),say:()=>{}});await tick();await tick();
 assert(f.dom.window.document.body.textContent.includes('PRIVATE OLD OWNER'));
 f.local.connection=null;for(const listener of f.storageListeners)listener({connection:{newValue:null}},'local');await tick();
 assert(!f.dom.window.document.body.textContent.includes('PRIVATE OLD OWNER'));assert.equal(f.calls.length,0);
 panel.dispose();f.dom.window.close();
});
test('two rapid entry gestures share one connected-view initialization',async()=>{
 const f=await fixture();const panel=await installCircuitPanel({chrome:f.chrome,document:f.dom.window.document,captureValues:()=>({sourceLang:'en'}),say:()=>{}});
 const [first,second]=await Promise.all([panel.learning(),panel.learning()]);
 assert.equal(first,second);assert.equal(f.calls.filter(call=>call.path==='status').length,1);
 assert.equal(f.dom.window.document.querySelectorAll('.circuit-experience').length,1);
 panel.dispose();f.dom.window.close();
});
