import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../public/nabu-core.js';
import {createIncidenceIndex} from '../public/nabu-graph-kernel.js';
import {analyzeSource,resolveOccurrence,getRequiredNodes,researchExamples,inferenceProjection,validateGraph,validateResearchExercise,adaptLexaRows,RESEARCH_NODE_TYPES} from '../public/nabu-research-graph.js';

const example=language=>researchExamples().find(s=>s.language===language);
const analyzed=language=>analyzeSource({source:example(language)});
const p={source:'explicit-test-annotation',version:'1',method:'test-fixture',status:'authored-unreviewed'};

for(const [language] of LANGUAGES){
  test(`${language}: immutable source → occurrence → graph → same-language exercise contracts`,()=>{
    const source=example(language);assert.ok(source?.text,'Registry additions need an authored or explicitly unresolved fixture.');
    const original=structuredClone(source),graph=analyzeSource({source});assert.deepEqual(source,original);
    const resolved=resolveOccurrence({graph,span:{start:0,end:source.text.length}});
    assert.equal(resolved.occurrence.text,source.text);assert.equal(resolved.occurrence.sourceRevision,'1');
    assert.ok(graph.exercises.length>=2);assert.ok(graph.exercises.every(e=>e.language===language&&e.sourceId===source.id&&e.sourceRevision==='1'));
    assert.ok(graph.exercises.some(e=>new Set(e.loadings.map(l=>l.nodeId)).size>1));
    assert.equal(graph.automaticEvidenceTransfer,false);assert.equal(graph.productMode,null);assert.ok(Object.isFrozen(graph));
    assert.equal(validateGraph(JSON.parse(JSON.stringify(graph))),true);
    createIncidenceIndex(graph.kernel);
  });
}

test('French whole occurrence recruits five reusable nodes and a true requirement factor',()=>{
  const graph=analyzed('fr'),required=getRequiredNodes({graph,span:{start:0,end:graph.source.text.length}});
  assert.equal(required.requiredNodeIds.length,5);assert.equal(required.unconditionalAllOf.length,5);
  const factor=graph.factors.find(f=>f.inputs.length===5);assert.equal(factor.logic,'all');assert.equal(factor.outputs.length,1);
  assert.equal(graph.kernel.factors.find(f=>f.id===factor.id).members.length,6);
  assert.ok(required.nonIdentifiability);assert.equal(required.automaticEvidenceTransfer,false);
  const verb=getRequiredNodes({graph,span:{start:3,end:12}});assert.deepEqual(verb.requiredNodeIds,['fr:lemma:comprendre','fr:feature:subject-verb-agreement']);
});

test('Arabic keeps alternative explanations and no calibrated parser confidence',()=>{
  const graph=analyzed('ar'),required=getRequiredNodes({graph,span:{start:0,end:4}});
  assert.equal(required.alternativeAnalyses.length,2);assert.equal(required.alternativeAnalyses.reduce((s,a)=>s+a.probability,0),1);
  assert.equal(required.requiredNodeIds.length,5);assert.equal(required.unconditionalAllOf.length,2);
  assert.ok(required.alternativeAnalyses.every(a=>a.confidence===null&&a.provenance.status==='authored-unreviewed'));
  assert.ok(required.alternativeAnalyses[0].allOf.includes('ar:pattern:CaaCiC'));
  assert.ok(!required.alternativeAnalyses[1].allOf.includes('ar:pattern:CaaCiC'));
  const rootProbe=graph.exercises.find(e=>e.id.endsWith(':root-probe')),patternProbe=graph.exercises.find(e=>e.id.endsWith(':pattern-probe'));
  assert.deepEqual(rootProbe.loadings.map(l=>l.nodeId),['ar:root:k-t-b']);assert.deepEqual(patternProbe.loadings.map(l=>l.nodeId),['ar:pattern:CaaCiC']);
});

test('Chinese analysis uses word order and additive relation without Arabic morphology',()=>{
  const graph=analyzed('zh-CN'),required=getRequiredNodes({graph,span:{start:0,end:graph.source.text.length}});
  assert.equal(required.nodes.length,4);assert.ok(required.nodes.some(n=>n.type==='construction'));
  assert.ok(!required.nodes.some(n=>n.type==='root'||n.type==='pattern'));
  const otherVariety=analyzeSource({source:{...example('zh-CN'),variety:'Cantonese'}});assert.equal(otherVariety.analyses.length,0);assert.ok(otherVariety.exercises.every(e=>e.scoring.method==='none'));
});

test('Leading spaces and long unspaced media keep original offsets within the declared work bound',()=>{
  for(const text of ['  你好  ','x'.repeat(49_000)+' y','🙂'.repeat(100)+' word']){
    const graph=analyzeSource({source:{id:'long',revision:'1',language:'zh-CN',text}});assert.equal(graph.source.text,text);assert.ok(graph.nodes.filter(n=>n.type==='orthographic_form').length<=32);
    for(const o of graph.occurrences)assert.equal(o.text,text.slice(o.span.start,o.span.end));
  }
});

test('Arbitrary imported material remains unresolved and unscored with exact same-language return',()=>{
  for(const [language] of LANGUAGES){
    const source={id:'own-'+language,revision:'revision-a',language,text:'A🙂 e\u0301! '+language,kind:'song'},graph=analyzeSource({source});
    assert.equal(graph.source.text,source.text);assert.equal(graph.analyses.length,0);
    assert.ok(graph.exercises.every(e=>e.reviewStatus==='unscored'&&e.scoring.method==='none'&&!Object.hasOwn(e.scoring,'expected')));
    assert.equal(getRequiredNodes({graph,span:{start:1,end:3}}).status,'unresolved-analysis');
    assert.throws(()=>resolveOccurrence({graph,span:{start:1,end:2}}),/surrogate/);
    assert.throws(()=>resolveOccurrence({graph,span:{start:2,end:3}}),/surrogate/);
  }
});

test('UTF-16 and supplied segment timing stay attached to the original containing segment',()=>{
  const graph=analyzeSource({source:{id:'media',revision:2,language:'en',text:'A🙂 line',kind:'video',segments:[{id:'cue',start:1,end:8,startMs:1200,endMs:2400,timingStatus:'supplied'}]}});
  const occurrence=graph.occurrences.find(o=>o.span.start===0&&o.span.end===3);
  assert.equal(occurrence.text,'A🙂');assert.equal(occurrence.time,null);
  const matching=graph.occurrences.find(o=>o.text==='line');assert.deepEqual(matching.time,{startMs:1200,endMs:2400,timingStatus:'supplied',scope:'containing-segment'});
  assert.throws(()=>analyzeSource({source:{id:'x',revision:1,language:'en',text:'abc',segments:[{id:'s',start:0,end:3,startMs:0,endMs:10}]}}),/timingStatus/);
});

test('Source correction requires an explicit mapping and retains historical text',()=>{
  const old={sourceId:'source',revision:'1',start:0,end:4,text:'word'},current={sourceId:'source',revision:'2',start:4,end:8,text:'word'};
  const input={source:{id:'source',revision:'2',language:'en',text:'new word'},revisionMappings:[{from:old,to:current,status:'exact',provenance:p}]};
  const graph=analyzeSource(input),resolved=resolveOccurrence({graph,sourceRevision:'1',span:{start:0,end:4}});
  assert.equal(resolved.status,'mapped-exact');assert.deepEqual(resolved.original,old);assert.equal(resolved.current.occurrence.text,'word');assert.equal(resolved.automaticEvidenceTransfer,false);
  assert.equal(resolveOccurrence({graph,sourceRevision:'0',span:{start:0,end:4}}).status,'unresolved-revision');
  const changed=structuredClone(input);changed.revisionMappings[0].from.text='term';
  assert.throws(()=>analyzeSource(changed),/status contradicts/);changed.revisionMappings[0].status='changed';
  assert.equal(resolveOccurrence({graph:analyzeSource(changed),sourceRevision:'1',span:{start:0,end:4}}).status,'mapped-changed-requires-review');
  changed.revisionMappings[0].status='unresolved';changed.revisionMappings[0].to=null;
  assert.equal(resolveOccurrence({graph:analyzeSource(changed),sourceRevision:'1',span:{start:0,end:4}}).status,'unresolved-revision');
});

test('Explicit annotations support conjunction plus alternative multi-node branches',()=>{
  const source={id:'custom',revision:'1',language:'en',text:'a b c'},nodes=['a','b','c'].map(id=>({id,type:'construction',label:id,language:'en',version:1,provenance:p,confidence:null}));
  const graph=analyzeSource({source,annotations:{nodes,analyses:[{id:'analysis',version:1,span:{start:0,end:5},nodeIds:['a','b','c'],allOf:['a'],anyOf:[['b'],['c']],provenance:p}]}});
  const required=getRequiredNodes({graph,span:{start:0,end:5}});assert.deepEqual(required.alternativeAnalyses[0].anyOf,[['b'],['c']]);assert.equal(graph.factors[0].logic,'all-and-alternatives');
});

test('Typed vocabulary includes provenance, media, analyses and separate evidence entities',()=>{
  for(const type of ['source','source_revision','span','occurrence','tokenization_hypothesis','pronunciation','gloss','goal','learner_ability','observation','intervention'])assert.ok(RESEARCH_NODE_TYPES.includes(type));
  const source={id:'x',revision:1,language:'en',text:'x'},bad={id:'n',type:'observation',label:'evidence reference',language:'en',version:1,provenance:p,confidence:null,claimKind:'linguistic-annotation'};
  assert.throws(()=>analyzeSource({source,annotations:{nodes:[bad],analyses:[]}}),/remain distinct/);
});

test('Finite schema validation rejects hostile metadata, wrong languages, unknown keys and malformed offsets',()=>{
  const source=example('fr');
  assert.throws(()=>analyzeSource({source,magic:true}),/unknown field/);
  assert.throws(()=>analyzeSource({source:{...source,language:'xx'}}),/registry/);
  assert.throws(()=>analyzeSource({source:{...source,revision:{}}}),/revision/);
  assert.throws(()=>analyzeSource({source:{...source,text:'bad\ud800'}}),/surrogate/);
  const polluted=JSON.parse('{"source":{"id":"x","revision":1,"language":"en","text":"x","provenance":{"source":"x","version":"1","method":"x","status":"unknown","__proto__":{"polluted":true}}}}');
  assert.throws(()=>analyzeSource(polluted),/Unsafe/);assert.equal({}.polluted,undefined);
  const graph=analyzed('fr');assert.throws(()=>resolveOccurrence({graph,span:{start:0,end:999}}),/bound/);
  assert.throws(()=>resolveOccurrence({graph,span:{start:0,end:1},occurrenceId:'x'}),/exactly one/);
  assert.throws(()=>resolveOccurrence({graph,occurrenceId:'no-such-id'}),/Unknown occurrence/);
});

test('Tampered graph text, kernel projection and duplicate item identity cannot pass validation',()=>{
  const graph=analyzed('fr');let bad=structuredClone(graph);bad.occurrences[0].text='wrong';assert.throws(()=>validateGraph(bad),/immutable source/);
  bad=structuredClone(graph);bad.kernel.nodes[0].label='changed';assert.throws(()=>validateGraph(bad),/projection differs/);
  bad=structuredClone(graph);bad.exercises.push(bad.exercises[0]);assert.throws(()=>validateGraph(bad),/Duplicate exercise/);
  bad=structuredClone(graph);bad.nodes[0].type='unknown-kind';assert.throws(()=>validateGraph(bad),/Unknown typed/);
});

test('Response contracts reject impossible options, empty loadings and unscored answer keys',()=>{
  const graph=analyzed('fr');let bad=structuredClone(graph.exercises[0]);bad.scoring.expected='not-an-option';assert.throws(()=>validateResearchExercise(bad,graph),/choice rubric/);
  bad=structuredClone(graph.exercises[0]);bad.loadings=[];assert.throws(()=>validateResearchExercise(bad,graph),/Empty/);
  bad=structuredClone(graph.exercises[0]);bad.family='varied-production';assert.throws(()=>validateResearchExercise(bad,graph),/family\/modality/);
  bad=structuredClone(graph.exercises[0]);bad.scoring.method='none';bad.reviewStatus='unscored';assert.throws(()=>validateResearchExercise(bad,graph),/scoring key/);
  bad=structuredClone(graph.exercises[0]);bad.language='ar';assert.throws(()=>validateResearchExercise(bad,graph),/mismatch/);
});

test('Inference projection includes exact loading contracts and excludes annotations as pseudo-observations',()=>{
  const graph=analyzed('fr'),projection=inferenceProjection(graph);assert.equal(projection.nodes.length,5);
  assert.ok(projection.nodes.every(n=>Object.keys(n).sort().join(',')==='id,language'));
  assert.ok(projection.items.every(i=>i.loadings.length>0&&!Object.hasOwn(i,'scoring')&&!Object.hasOwn(i,'prompt')));
  assert.ok(!Object.hasOwn(projection,'observations'));assert.ok(Object.isFrozen(projection));
});

test('Lexa import needs explicit column mapping and cannot invent production scoring',()=>{
  const source=example('fr'),mapping={id:'key',prompt:'task',nodeIds:'required',modality:'mode',family:'family',durationSeconds:'seconds'};
  const row={key:'a',task:'Discuss the source sentence.',required:['fr:lemma:comprendre','fr:lemma:aimer'],mode:'recall',family:'contextual-retrieval',seconds:30};
  const out=adaptLexaRows({source,rows:[row],mapping,provenance:p});assert.equal(out.productionSchemaAvailable,false);assert.equal(out.items[0].scoring.method,'none');assert.equal(out.items[0].reviewStatus,'unscored');
  assert.throws(()=>adaptLexaRows({source,rows:[row],mapping:{id:'key'},provenance:p}),/Every provisional/);
  assert.throws(()=>adaptLexaRows({source,rows:[row,row],mapping,provenance:p}),/Duplicate/);
});
