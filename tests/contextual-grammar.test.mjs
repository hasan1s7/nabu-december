import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../public/nabu-core.js';
import fixtures from '../public/contextual-grammar-fixtures.json' with {type:'json'};
import {contextualProjection, checkContextual, contextualMarkup} from '../public/contextual-grammar.js';

const codes=LANGUAGES.map(x=>x[0]);
test('all registry languages have at least one real, labeled draft fixture',()=>{
  assert.deepEqual([...new Set(fixtures.entries.map(x=>x.language))].sort(),codes.slice().sort());
  assert.ok(fixtures.entries.every(x=>x.cues.length&&x.meaning&&x.reviewStatus===undefined));
  assert.equal(fixtures.reviewStatus,'draft-unreviewed');
});
for(const e of fixtures.entries){
  test('occurrence cues and variants: '+e.id,()=>{
    const at=e.frame.indexOf(e.target),source={language:e.language,text:e.frame};
    assert.ok(at>=0);
    const range={start:at,end:at+e.target.length};
    const full=checkContextual(contextualProjection(source,range,'gloss-highlight-rule'),source,range);
    assert.equal(full.selection.text,e.target);
    assert.equal(full.meaning,e.meaning);
    assert.equal(full.status,'curated-only');
    assert.equal(full.provenance.reviewStatus,'draft-unreviewed');
    assert.equal(full.masteryUpdated,false);
    for(const cue of full.cues){
      assert.equal(source.text.slice(cue.start,cue.end),cue.text);
      assert.ok(['requires','supports'].includes(cue.force));
    }
    const gloss=contextualProjection(source,range,'gloss-only');
    assert.equal(gloss.meaning,full.meaning);
    assert.deepEqual(gloss.cues,[]);
    assert.equal(gloss.explanation,null);
    const highlight=contextualProjection(source,range,'gloss-highlight');
    assert.ok(highlight.cues.length>0);
    assert.equal(highlight.explanation,null);
    assert.match(contextualMarkup(full),/no mastery update/);
  });
}
test('repeated spellings are not assigned one global case',()=>{
  const source={language:'ru',text:'Нет книги. Книги лежат на столе.'};
  const first=contextualProjection(source,{start:4,end:9},'gloss-highlight-rule');
  const at=source.text.indexOf('Книги');
  const second=contextualProjection(source,{start:at,end:at+5},'gloss-highlight-rule');
  assert.equal(first.candidates[0].id,'ru-gen-sg');
  assert.equal(second.candidates[0].id,'ru-nom-pl');
  assert.equal(second.cues.some(c=>c.text==='на'),false);
});
test('fresh source with no reviewed occurrence abstains',()=>{
  const source={language:'fr',text:'Voici un livre.'};
  const projection=contextualProjection(source,{start:9,end:14});
  assert.equal(projection.status,'fallback');
  assert.equal(projection.meaning,null);
  assert.deepEqual(projection.cues,[]);
});
test('UTF-16 positions, RTL, combining marks, punctuation are preserved',()=>{
  const source={language:'ar',text:'😀 e\u0301، وسأكتبها غدًا.'};
  const at=source.text.indexOf('وسأكتبها');
  const projection=contextualProjection(source,{start:at,end:at+'وسأكتبها'.length});
  assert.equal(projection.selection.text,'وسأكتبها');
  for(const c of projection.cues)assert.equal(source.text.slice(c.start,c.end),c.text);
});
test('stale owner/revision and tampered cues are not rendered',()=>{
  const source={language:'ru',text:'Нет книги.',_nabu:{documentId:'doc',revision:2,sourceHash:'abc'}};
  const range={start:4,end:9};
  const value=contextualProjection(source,range);
  value.binding={documentId:'doc',revision:1,sourceHash:'abc'};
  assert.throws(()=>checkContextual(value,source,range),/revision/);
  value.binding.revision=2;
  value.cues[0].text='invented';
  assert.throws(()=>checkContextual(value,source,range),/cue/);
});
test('all styles escape HTML; no invented rule for unsupported combinations',()=>{
  const source={language:'en',text:'<script> book'};
  const result=contextualProjection(source,{start:0,end:8},'gloss-highlight-rule');
  assert.equal(result.status,'fallback');
  assert.ok(contextualMarkup(result).includes('&lt;script&gt;'));
  assert.throws(()=>contextualProjection(source,{start:0,end:8},'unsupported'),/Invalid comparison/);
});
