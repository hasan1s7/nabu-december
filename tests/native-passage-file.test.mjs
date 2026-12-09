import test from 'node:test';
import assert from 'node:assert/strict';
import {installNativeCaptureReview} from '../public/nabu-native-capture.js';
import {normalizeNativeCapture} from '../mobile/inbound-capture.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const now=1805600000000;
function incoming(payload={}){
 return normalizeNativeCapture({id:'43d2b5d9-b8f2-45fe-89be-30c231edb05d',kind:'selection',
  text:'وصل القطار 🚆。我们明天再见。',title:'Private conversation',createdAt:now,expiresAt:now+600000,...payload},{now});
}
// Exercise the native controller's normal buttons and lifecycle with an in-memory OS chooser.
class Node extends EventTarget{
 children=[];
 append(...items){this.children.push(...items);for(const item of items)item.parent=this;}
 setAttribute(){}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this);}
 named(label){
  if(this.textContent===label)return this;
  return this.children.map(child=>child.named(label)).find(Boolean);
 }
}
async function review(capture,save){
 const body=new Node(),window=new EventTarget(),files=[],clears=[],drafts=[];
 const state={capture,session:{user:{id:'A'},csrf:'local'}};
 const native={pendingCapture:async()=>state.capture,discardCapture:async id=>clears.push(id),
  exportFile:save??(async(name,content)=>files.push([name,JSON.parse(content)]))};
 const ui=installNativeCaptureReview({document:{body,createElement:()=>new Node()},window,before:null,native,
  getSession:()=>state.session,stageDraft:async draft=>{drafts.push(draft);return {staged:true};}});
 await ui.start();
 return {body,window,state,files,clears,drafts,ui,async click(label){
  const node=body.named(label);assert.ok(node,label);node.dispatchEvent(new Event('click'));await tick();
 }};
}
test('export is explicit, strips native metadata and retains the existing review flow',async()=>{
 const c=incoming();const ui=await review(c);
 assert.deepEqual(ui.files,[]);
 await ui.click('Export passage file');
 assert.deepEqual(ui.files,[['nabu-capture.json',{schema:'nabu.app-capture/1',kind:'text',text:c.text,selection:{quote:c.text}}]]);
 assert.deepEqual(ui.clears,[]);assert.deepEqual(ui.drafts,[]);
 await ui.click('Review shared text');assert.equal(ui.drafts[0].text,c.text);assert.deepEqual(ui.clears,[c.id]);
});
test('general text is not a selection, and link-only handoffs are not text files',async()=>{
 const c=incoming({kind:'share',text:'A line from the conversation.'}),ui=await review(c);
 await ui.click('Export passage file');assert.deepEqual(ui.files[0][1],{schema:'nabu.app-capture/1',kind:'text',text:c.text});
 const link=await review(incoming({text:'https://example.invalid/note'}));
 assert.equal(link.body.named('Export passage file'),undefined);
});
test('replacement, expiry or account change between notice and chooser cannot export the old capture',async()=>{
 for(const change of [s=>{s.capture=null;},s=>{s.capture={...s.capture,id:'other'};},s=>{s.session={user:{id:'B'},csrf:'local-b'};}]){
  const ui=await review(incoming());change(ui.state);await ui.click('Export passage file');assert.deepEqual(ui.files,[]);
 }
});
test('cancelled export leaves the original available for review',async()=>{
 const c=incoming(),ui=await review(c,async()=>{throw Error('Chooser cancelled');});
 await ui.click('Export passage file');assert.deepEqual(ui.clears,[]);await ui.click('Review shared text');assert.equal(ui.drafts[0].text,c.text);
});
test('Android-selected and shared text imports with the chosen language and an edition-bound local return',async()=>{
 const {normalizeCapture,restoreCapture}=await import('../labs/decision-desk/chapter/app-capture.mjs');
 const {LANGUAGES}=await import('../public/nabu-core.js');
 const c=incoming({text:'📚 水\r\nنبع'}),ui=await review(c);
 await ui.click('Export passage file');
 const packet=ui.files[0][1];
 for(const [code] of LANGUAGES){
  const imported=await normalizeCapture(packet,code);
  assert.equal(imported.selectionStatus,'pinned');
  assert.equal(imported.pin.quote,'📚 水\nنبع');assert.equal(imported.origin.url,null);
  assert.equal((await restoreCapture(imported,{text:c.text,lang:code})).scope,'captured-copy');
  assert.equal((await restoreCapture(imported,{text:c.text,lang:code})).status,'located');
  assert.equal((await restoreCapture(imported,{text:c.text+'!',lang:code})).status,'unavailable');
 }
 const share=await review(incoming({kind:'share'}));await share.click('Export passage file');
 assert.equal((await normalizeCapture(share.files[0][1],'ar')).selectionStatus,'none');
});
