import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../../../public/nabu-core.js';
import {exampleCapture} from './capture-examples.mjs';
import {normalizeCapture,restoreCapture} from './app-capture.mjs';
import {languages,verify} from './edition.mjs';
import {indexChapter,evidence} from './evidence.mjs';

test('every core language has a source example and a usable reader language',()=>{
 const codes=LANGUAGES.map(([tag])=>new Intl.Locale(tag).language);
 assert.deepEqual([...languages].sort(),codes.sort());
 for(const lang of codes){
  const web=exampleCapture('web',lang),msg=exampleCapture('message',lang);
  assert.ok(web.text.endsWith('\n'+msg.text));
  assert.equal(web.text.slice(web.selection.start,web.selection.end),web.selection.quote);
 }
});

for(const [tag] of LANGUAGES)test('cross-app handoff, lookup and exact return · '+tag,async()=>{
 const lang=new Intl.Locale(tag).language;
 const example=exampleCapture('web',lang),{text,selection}=example;
 for(const kind of ['web','message','document','caption','text']){
  const packet={schema:example.schema,title:example.title,lang:tag,kind,text,selection};
  if(kind==='caption')Object.assign(packet,{startMs:1000,endMs:1500});
  if(kind==='document')packet.page=2;
  const copy=await normalizeCapture(packet,lang);
  assert.equal(copy.lang,lang);assert.ok(verify(copy.text,copy.rev,copy.pin));
  const index=indexChapter(copy.text,copy.rev,copy.lang);
  assert.equal(evidence(index,copy.pin).trace.target.quote,selection.quote);
  const restored=await restoreCapture(copy,{text,lang});
  assert.equal(restored.status,'located');assert.deepEqual(restored.pin,copy.pin);
  assert.equal((await restoreCapture(copy,{text:text+' ',lang})).status,'unavailable');
 }
});
