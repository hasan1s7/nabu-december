import test from 'node:test';
import assert from 'node:assert/strict';
import {scenes,languages,packs,meanings,span,cited} from './scenes.mjs';
import {lookup,retrieve,present,occurrencesForGloss} from './retrieve.mjs';
import {SUPPORT_LANGUAGES} from '../word-card/content.mjs';
test('all registered source and help languages work in both directions',()=>{
 assert.deepEqual(new Set(languages),new Set(SUPPORT_LANGUAGES.map(l=>l.id)));
 let pairs=0;
 for(const source of languages){
  const scene=scenes.find(s=>s.pack===source),result=lookup(scene);
  assert.ok(result.meaning);
  for(const help of languages){
   const ui=present(scene,result,{help});assert.equal(ui.clue,meanings[result.meaning][help]);
   assert.ok(occurrencesForGloss(ui.clue,help,scenes).some(pin=>pin.work===scene.id));
   assert.ok(cited(scene,ui.returnTo));pairs++;
  }
 }
 assert.equal(pairs,144);
});
test('both readings of each source-language rehearsal resolve from their own lines',()=>{
 for(const lang of languages){
  const sample=scenes.filter(s=>s.pack===lang).slice(0,2);
  assert.deepEqual(sample.map(s=>lookup(s).meaning),packs[lang].candidates);
 }
});
test('same form, same offsets, distinct occurrences and revisions have separate lookups',()=>{
 const [a,b]=scenes;
 assert.deepEqual([span(a,'tap','Estará').start,span(a,'tap','Estará').end],[0,6]);
 assert.equal(a.lines.at(-1).text,b.lines.at(-1).text);assert.notEqual(lookup(a).meaning,lookup(b).meaning);
 assert.equal(lookup(a).method,'direct-occurrence-cache');
 const updated={...a,revision:2,lines:b.lines};assert.equal(lookup(updated).meaning,'later');
 assert.equal(cited(updated,span(a,'tap','Estará')),false);
});
test('bounded walk rejects a plausible wrong entry and a stale revision',()=>{
 const s=scenes.find(v=>v.id==='el-indice'),r=retrieve(s);
 assert.equal(r.meaning,'later');assert.ok(r.edges.some(e=>e.reason==='other entry'));
 assert.equal(retrieve(s,'window').meaning,null);assert.equal(retrieve(s,'typed',{without:'entry'}).meaning,null);
 const stale=scenes.find(v=>v.id==='la-copia');assert.equal(retrieve(stale).meaning,null);
 assert.equal(retrieve(stale,'typed',{without:'binding'}).meaning,'later');
});
test('history, help language, note and goal change presentation only',()=>{
 for(const s of scenes){
  const r=retrieve(s),p=packs[s.pack];assert.ok(r.tokens<=36&&r.admitted.length<=2&&r.hops<=2);
  const read=present(s,r),practice=present(s,r,{help:'ar',goal:'practice',evidence:[{family:p.family,outcome:'independent-recognition'}]});
  assert.equal(read.options.length,0);assert.equal(practice.options.length,2);assert.equal(practice.explain,false);
  assert.deepEqual(read.evidenceWrites,practice.evidenceWrites);assert.equal(read.evidenceWrites.length,0);
  assert.ok(!r.citations.some(c=>c.credit));
 }
});
