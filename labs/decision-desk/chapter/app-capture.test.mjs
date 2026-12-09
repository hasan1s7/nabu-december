import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCapture,restoreCapture,captureSchema} from './app-capture.mjs';

const envelope=(fields)=>({schema:captureSchema,kind:'text',lang:'fr',text:'Le quai.',...fields});

test('normalizes raw browser UTF16 and producer scalar offsets on CRLF and mixed scripts',async()=>{
 const raw='🌙\r\nقال e\u0301 ثم e\u0301.',quote='e\u0301',a=raw.lastIndexOf(quote);
 const pos=Array.from(raw.slice(0,a)).length;
 for(const selection of [{unit:'scalar',start:pos,end:pos+2,quote},{unit:'utf16',start:a,end:a+2,quote}]){
  const c=await normalizeCapture(envelope({text:raw,selection}));
  assert.equal(c.selectionStatus,'pinned');assert.deepEqual(c.pin,{start:a-1,end:a+1,quote,unit:'utf16',rev:c.rev});
  assert.equal((await restoreCapture(c,{text:raw,lang:c.lang})).status,'located');
 }
});

test('quote-only duplicate, overlapping, stale, and partial explicit anchors remain unresolved',async()=>{
 for(const [selection,status] of [
  [{quote:'aa'},'ambiguous'],[{quote:'gone'},'not-found'],[{quote:'aa',start:0},'not-found'],
  [{quote:'aa',start:1,end:4,unit:'utf16'},'not-found'],[{quote:'aa',unit:'grapheme',start:0,end:2},'not-found'],
  [{quote:'aa',unit:'utf16',start:0,end:2},'pinned'],[undefined,'none']
 ]){
  const c=await normalizeCapture(envelope({text:'aaa',selection}));assert.equal(c.selectionStatus,status);
  assert.equal(Boolean(c.pin),status==='pinned');
 }
 const split=await normalizeCapture(envelope({text:'x\r\ny',selection:{quote:'x\r',unit:'utf16',start:0,end:2}}));
 assert.equal(split.selectionStatus,'not-found');
});

test('pins scope return to an exact copy and refuse changed edition at unchanged offsets',async()=>{
 const c=await normalizeCapture(envelope({selection:{quote:'quai'}}));
 assert.equal((await restoreCapture(c,{text:'Un quai.',lang:'fr'})).status,'unavailable');
 assert.equal((await restoreCapture(c,{text:'Le quai.',lang:'en'})).status,'unavailable');
 assert.equal((await restoreCapture({...c,pin:{...c.pin,quote:'autre'}},{text:c.text,lang:c.lang})).status,'unavailable');
 assert.equal((await restoreCapture(c,c)).scope,'captured-copy');
});

test('unsafe, private or ambiguous URLs are dropped without discarding passage text',async()=>{
 for(const url of ['file:///local','javascript:void(0)','https://me:p@example.test/a','https://example.test/a?secret=a','https://example.test/a#3','https://example.test/a\\b']){
  assert.equal((await normalizeCapture(envelope({kind:'web',url}))).origin.url,null);
 }
 assert.equal((await normalizeCapture(envelope({kind:'message',url:'https://app.test/thread'}))).origin.url,null);
 assert.equal((await normalizeCapture(envelope({kind:'web',url:'https://example.test/a'}))).origin.url,'https://example.test/a');
 assert.deepEqual((await normalizeCapture(envelope({kind:'caption',startMs:1200,endMs:5000}))).origin,
  {kind:'caption',url:null,page:null,startMs:1200,endMs:5000});
 await assert.rejects(normalizeCapture(envelope({kind:'document',page:0})));
 await assert.rejects(normalizeCapture(envelope({kind:'web',startMs:2000})));
 await assert.rejects(normalizeCapture(envelope({kind:'caption',startMs:10,endMs:10})));
});

test('rejects invalid, unsupported or link-only packets, retaining language independence',async()=>{
 for(const fields of [{schema:'future'},{kind:'browser2'},{text:'https://app.test/only-url'},{text:'\ud800 a'},
  {text:'a'.repeat(90001)},{title:'x'.repeat(181)},{lang:'nonsense'}, {lang:null}]){
  await assert.rejects(normalizeCapture(envelope(fields)));
 }
 const c=await normalizeCapture(envelope({lang:null,unrelated:'discard me',title:'   '}),'zh-CN');
 assert.equal(c.lang,'zh');assert.equal(c.title,'Text selection');assert.ok(!('unrelated' in c));
});

test('bare app locators are not treated as excerpts, while prose with punctuation or embedded links stays readable',async()=>{
 for(const text of ['content://downloads/document/17','file:///tmp/book.pdf','my-reader://books/7','mailto:friend@example.test','tel:+15550100']){
  await assert.rejects(normalizeCapture(envelope({text})),/link has no passage text/);
 }
 for(const text of ['تنبيه:غدًا','Note:bonjour','Voici le livre https://example.test/lire']){
  assert.equal((await normalizeCapture(envelope({text}))).text,text);
 }
});
