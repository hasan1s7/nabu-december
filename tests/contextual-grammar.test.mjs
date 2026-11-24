import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../public/nabu-core.js';
import fixtures from '../public/contextual-grammar-fixtures.json' with {type:'json'};
import rules from '../public/contextual-constructions.json' with {type:'json'};
import {contextualProjection,checkContextual,contextualNormalization} from '../public/contextual-grammar.js';

const clone=x=>JSON.parse(JSON.stringify(x));
const select=(text,target)=>({start:text.indexOf(target),end:text.indexOf(target)+target.length});
const output={outputLanguage:'en'};
const novel=[
 ['en','Mara does not repair bicycles.','repair','en-do-negation'],
 ['ar','لم يكتب الطالب الدرس.','يكتب','ar-lam-jussive'],
 ['zh-CN','她正在修理自行车。','修理','zh-progressive-context'],
 ['fr','Elle ne photographie pas les oiseaux.','photographie','fr-paired-negation'],
 ['ru','У нас нет нового инструмента.','нового инструмента','ru-negative-existence-genitive'],
 ['es','No hay suficientes ventanas.','ventanas','es-negative-existence'],
 ['de','Er fährt mit dem gelben Fahrrad.','gelben Fahrrad','de-dative-government'],
 ['it','È una stanza senza finestre grandi.','finestre grandi','it-privative-phrase'],
 ['ja','彼は新聞を読みました。','新聞','ja-wo-argument'],
 ['ko','우리는 지도를 찾았어요.','지도를','ko-object-particle'],
 ['pt','Viajamos sem malas pesadas.','malas pesadas','pt-privative-phrase'],
 ['tr',"Bugün İzmir'de çalışıyor.","İzmir'de",'tr-proper-name-case']
];

test('registry governs rules, fixtures, output locales and actual novel probes',()=>{
 const expected=LANGUAGES.map(x=>x[0]).sort();
 for(const values of [novel.map(x=>x[0]),rules.rules.map(x=>x.language),fixtures.entries.map(x=>x.language),Object.keys(rules.locales)])assert.deepEqual([...new Set(values)].sort(),expected);
 assert.equal(rules.reviewStatus,'draft-unreviewed');
});
for(const entry of fixtures.entries)test('authored occurrence remains exact and unreviewed: '+entry.id,()=>{
 const source={language:entry.language,text:entry.frame},range=select(source.text,entry.target);
 const value=contextualProjection(source,range,'gloss-highlight-rule','reading',output);
 checkContextual(value,source,range,{...output,variant:'gloss-highlight-rule'});
 assert.equal(value.meaning,entry.meaning);assert.equal(value.status,'curated-only');
 assert.equal(value.provenance.reviewStatus,'draft-unreviewed');
 assert.equal(value.learningEvidenceCreated,false);
 for(const cue of value.cues)assert.equal(source.text.slice(cue.start,cue.end),cue.text);
 const gloss=contextualProjection(source,range,'gloss-only','reading',output);
 checkContextual(gloss,source,range,{...output,variant:'gloss-only'});
 assert.equal(gloss.meaning,entry.meaning);assert.deepEqual(gloss.cues,[]);assert.deepEqual(gloss.candidates,[]);assert.equal(gloss.explanation,null);
});
for(const [language,text,target,id] of novel)test('unseen construction: '+language,()=>{
 const source={language,text},range=select(text,target);
 const value=contextualProjection(source,range,'gloss-highlight-rule');
 checkContextual(value,source,range,{variant:'gloss-highlight-rule'});
 assert.equal(value.status,'supported-hypothesis');assert.ok(value.provenance.ruleIds.includes(id));
 assert.equal(value.outputLanguage,language);assert.equal(value.meaningKind,'construction');
 assert.equal(value.lexicalMeaningStatus,'unavailable');assert.deepEqual(value.translationAlignment,[]);
 assert.ok(value.hypotheses[0].constructionId);assert.ok(value.candidates.every(c=>c.conditional&&c.confidence===null));
 assert.ok(value.cues.every(c=>c.force==='supports'&&c.conditionalOn));
});
for(const [code] of LANGUAGES)test('explicit output language: '+code,()=>{
 const source={language:'en',text:'Asha did not polish the lamp.'},range=select(source.text,'polish');
 const value=contextualProjection(source,range,'gloss-highlight-rule','reading',{outputLanguage:code});
 checkContextual(value,source,range,{variant:'gloss-highlight-rule',outputLanguage:code});
 assert.equal(value.meaning,rules.locales[code].labels.negation);
 assert.equal(value.candidates[0].labelLanguage,code);
});

test('discontinuous expression preserves source gaps and exact cue spans',()=>{
 const source={language:'fr',text:"Elle n'a vraiment pas répondu."};
 const targets=[select(source.text,"n'"),select(source.text,'pas')],range={start:targets[0].start,end:targets[1].end};
 const value=contextualProjection(source,range,'gloss-highlight-rule','reading',{targetSpans:targets});
 checkContextual(value,source,range,{variant:'gloss-highlight-rule',targetSpans:targets});
 assert.equal(value.selection.text,"n'a vraiment pas");assert.equal(value.selection.discontinuous,true);
 assert.deepEqual(value.targetSpans.map(s=>s.text),["n'",'pas']);
 assert.throws(()=>contextualProjection(source,range,'gloss-highlight','reading',{targetSpans:targets.toReversed()}),/ordered|envelope/);
 assert.throws(()=>contextualProjection(source,range,'gloss-highlight','reading',{targetSpans:[targets[0],targets[0]]}),/ordered|envelope/);
});

test('NFC map preserves NFD, Hangul Jamo, RTL, astral prefixes and compatibility forms',()=>{
 for(const [language,text,target] of [['fr','😀 Elle ne re\u0301pare pas.','re\u0301pare'],['ko','사과를 먹어요.','사과를'],['ar','😀 لَمْ يكتب الطالب.','يكتب']]){
  const source={language,text},range=select(text,target),value=contextualProjection(source,range);
  checkContextual(value,source,range);assert.equal(value.status,'supported-hypothesis');
  const rebuilt=value.normalization.segments.map(s=>text.slice(s.sourceStart,s.sourceEnd)).join('');assert.equal(rebuilt,text);
 }
 assert.equal(contextualNormalization('ＡＢＣ').mapping.normalizedText,'ＡＢＣ');
 const source={language:'en',text:'😀 test'};assert.throws(()=>contextualProjection(source,{start:1,end:2}),/span/);
});

test('unknown contexts, false boundaries and mismatched allomorphs abstain',()=>{
 for(const [language,text,target] of [['en','Mara undoes not repair bicycles.','repair'],['fr','Elle ne dit que cela.','dit'],['ru','суперНет книги.','книги'],['es','No hay que salir.','salir'],['de','Mit dem Auto fährt er.','fährt'],['ko','먹을 것이다.','먹을'],['ko','사과을 먹어요.','사과을'],['tr',"İzmir'da kaldı.","İzmir'da"],['en','I do not repair but replace it.','repair but replace']]){
  const value=contextualProjection({language,text},select(text,target));assert.equal(value.status,'fallback',text);assert.equal(value.meaning,null);assert.deepEqual(value.cues,[]);
 }
});

test('quoted or nonce slots never become unconditional morphology facts',()=>{
 const source={language:'en',text:'She quoted “does not refrigerator”; now she smiles.'};
 const value=contextualProjection(source,select(source.text,'refrigerator'),'gloss-highlight-rule');
 assert.equal(value.hypotheses[0].scope.text,'does not refrigerator');
 assert.ok(value.cues.every(c=>c.force==='supports'));
 assert.ok(value.candidates.every(c=>c.verification==='surface-pattern-only'));
 assert.equal(contextualProjection(source,select(source.text,'smiles')).status,'fallback');
});

test('ambiguous particles retain alternatives and projection returns independent data',()=>{
 const source={language:'ja',text:'彼は公園を走った。'},range=select(source.text,'公園');
 const first=contextualProjection(source,range,'gloss-highlight-rule');assert.equal(first.candidates.length,2);assert.ok(first.candidates.every(c=>c.status==='unresolved'));
 first.candidates[0].features.Relation='changed';assert.equal(contextualProjection(source,range,'gloss-highlight-rule').candidates[0].features.Relation,'Object');
 const russian={language:'ru',text:'Нет книги.'},r=select(russian.text,'книги');
 const value=contextualProjection(russian,r,'gloss-highlight','reading',output);value.candidates[0].id='changed';
 assert.equal(contextualProjection(russian,r,'gloss-highlight','reading',output).candidates[0].id,'ru-gen-sg');
});

test('gloss variants prevent nested rule and cue-prose leaks',()=>{
 const source={language:'en',text:'She does not polish the lamp.'},range=select(source.text,'polish');
 const gloss=contextualProjection(source,range,'gloss-only');checkContextual(gloss,source,range,{variant:'gloss-only'});
 assert.deepEqual(gloss.candidates,[]);assert.deepEqual(gloss.morphology.candidates,[]);assert.deepEqual(gloss.lexical.entries,[]);
 assert.ok(gloss.hypotheses.every(h=>Object.keys(h).every(k=>['ruleId','constructionId','reviewStatus'].includes(k))));
 const highlight=contextualProjection(source,range);assert.ok(highlight.cues.every(c=>c.supports===null));
 const bad=clone(gloss);bad.hypotheses[0].explanation='leaked';assert.throws(()=>checkContextual(bad,source,range,{variant:'gloss-only'}),/assistance/);
});

function connected(){
 const source={language:'ru',text:'Нет нового инструмента.',_nabu:{documentId:'doc-1',revision:2,sourceHash:'a'.repeat(64),sourceRef:{contentId:'source-1',version:1,language:'ru'}}};
 const range=select(source.text,'инструмента'),value=contextualProjection(source,range);
 value.binding=clone(source._nabu);return {source,range,value};
}
test('connected responses require complete immutable source identity',()=>{
 const {source,range,value}=connected();checkContextual(value,source,range);
 for(const field of ['documentId','revision','sourceHash','sourceRef']){
  const bad=clone(value);delete bad.binding[field];assert.throws(()=>checkContextual(bad,source,range),/binding/);
 }
 const absent=clone(value);delete absent.binding;assert.throws(()=>checkContextual(absent,source,range),/binding/);
 for(const [field,replacement] of [['documentId','other'],['revision',3],['sourceHash','b'.repeat(64)],['sourceRef',{contentId:'source-2',version:1,language:'ru'}]]){
  const bad=clone(value);bad.binding[field]=replacement;assert.throws(()=>checkContextual(bad,source,range),/binding/);
 }
 const guest={language:source.language,text:source.text};assert.throws(()=>checkContextual(value,guest,range),/unbound/);
});

test('validator checks entire source, expected mode/output, nested evidence and normalization',()=>{
 const {source,range,value}=connected();
 for(const patch of [{language:'de'},{outputLanguage:'en'},{variant:'gloss-only'},{modality:'listening'},{learningEvidenceCreated:true}])assert.throws(()=>checkContextual({...value,...patch},source,range));
 const stale={...source,text:source.text+' New sentence.'};assert.throws(()=>checkContextual(value,stale,range),/different source/);
 const badCue=clone(value);badCue.cues[0].text='invented';assert.throws(()=>checkContextual(badCue,source,range),/span|cue/);
 const nested=clone(value);nested.candidates[0].sourceSpans[0].end++;assert.throws(()=>checkContextual(nested,source,range),/span|cue/);
 const normalization=clone(value);normalization.normalization.segments[0].sourceEnd--;assert.throws(()=>checkContextual(normalization,source,range),/source map/);
 const order=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(order):Object.fromEntries(Object.keys(x).sort().map(k=>[k,order(x[k])]))):x;
 checkContextual(order(value),source,range); // canonical DB serialization may reorder object keys.
});

test('listening help is explicitly transcript-derived and invalid modes fail',()=>{
 const source={language:'en',text:'I did not polish it.'},range=select(source.text,'polish');
 const value=contextualProjection(source,range,'gloss-highlight','listening');
 checkContextual(value,source,range,{modality:'listening'});assert.equal(value.evidenceMode,'transcript');assert.equal(value.audio.status,'unavailable');
 assert.throws(()=>contextualProjection(source,range,'unsupported'),/comparison/);
 assert.throws(()=>contextualProjection(source,range,'gloss-highlight','speaking'),/modality/);
 assert.throws(()=>contextualProjection(source,range,'gloss-highlight','reading',{outputLanguage:'xx'}),/output language/);
});
