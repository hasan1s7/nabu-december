import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../public/nabu-core.js';
import {analyzeSource,researchExamples,inferenceProjection} from '../public/nabu-research-graph.js';
import {proposeExercises,ladderSnapshot,LADDER_PROPERTIES} from '../public/nabu-research-ladder.js';
import {posteriorSnapshot} from '../public/nabu-joint-model.js';

const graphFor=language=>analyzeSource({source:researchExamples().find(s=>s.language===language)});
const unaided={known:true,strength:0,providedNodeIds:[]};
const observation=(item,extra={})=>({id:'event-1',itemId:item.id,itemVersion:item.version,sourceId:item.sourceId,at:100,kind:'response',correct:1,assistance:unaided,...extra});

for(const [language]of LANGUAGES){
  test(`${language}: one common multi-node ladder respects exact budget and stays source-bound`,()=>{
    const graph=graphFor(language),input={graph,timeBudgetSeconds:70,policy:'v1'},plan=proposeExercises(input);
    assert.ok(plan.selected.length>=1);assert.ok(plan.selected.every(c=>c.item.language===language&&c.item.sourceId===graph.source.id));
    assert.ok(plan.selected.some(c=>c.item.loadings.length>1));assert.equal(plan.budget.estimatedSeconds,plan.selected.reduce((s,c)=>s+c.item.durationSeconds,0));
    assert.ok(plan.budget.estimatedSeconds<=70);assert.deepEqual(proposeExercises(input),plan);
    assert.ok(plan.selected.every(c=>c.scoreAllowed===false));assert.equal(plan.automaticEvidenceTransfer,false);assert.equal(plan.productMode,null);
    assert.equal(new Set(plan.selected.map(c=>c.item.dependenceGroup)).size,plan.selected.length);
  });
}

test('zero time yields no intervention; unknown time remains explicitly unknown',()=>{
  const graph=graphFor('fr'),zero=proposeExercises({graph,timeBudgetSeconds:0}),unknown=proposeExercises({graph,timeBudgetSeconds:null});
  assert.equal(zero.noIntervention,true);assert.equal(zero.budget.estimatedSeconds,0);assert.ok(zero.candidates.every(c=>c.reasons.some(r=>r.code==='zero-time-budget')));
  assert.equal(unknown.budget.known,false);assert.equal(unknown.budget.suppliedSeconds,null);assert.equal(unknown.budget.planningHorizonSeconds,60);
  assert.throws(()=>proposeExercises({graph,timeBudgetSeconds:-1}),/bound/);assert.throws(()=>proposeExercises({graph,timeBudgetSeconds:30.5}),/integer/);
});

test('V2 falls back deterministically with absent or invalid goal weights',()=>{
  const graph=graphFor('fr'),v1=proposeExercises({graph,timeBudgetSeconds:70,policy:'v1'}),v2=proposeExercises({graph,timeBudgetSeconds:70,policy:'v2'});
  assert.equal(v2.policyUsed,'v1');assert.equal(v2.fallbackReason,'goal-weights-unavailable');assert.deepEqual(v2.selectedItemIds,v1.selectedItemIds);
  const invalid=proposeExercises({graph,policy:'v2',timeBudgetSeconds:70,goal:{nodeWeights:{'absent-node':10}}});assert.equal(invalid.fallbackReason,'invalid-goal-weights');assert.deepEqual(invalid.selectedItemIds,v1.selectedItemIds);
});

test('V2 changes a matched-budget bundle when a particular node is relevant',()=>{
  const graph=graphFor('ar'),rootId='ar:root:k-t-b',patternId='ar:pattern:CaaCiC';
  const root=proposeExercises({graph,policy:'v2',timeBudgetSeconds:20,goal:{nodeWeights:{[rootId]:100,[patternId]:0,'ar:feature:singular-gender-marking':0,'ar:sense:writer-context':0}}});
  const pattern=proposeExercises({graph,policy:'v2',timeBudgetSeconds:20,goal:{nodeWeights:{[rootId]:0,[patternId]:100,'ar:feature:singular-gender-marking':0,'ar:sense:writer-context':0}}});
  assert.equal(root.policyUsed,'v2');assert.equal(pattern.policyUsed,'v2');assert.equal(root.budget.estimatedSeconds,20);assert.equal(pattern.budget.estimatedSeconds,20);
  assert.notDeepEqual(root.selectedItemIds,pattern.selectedItemIds);assert.equal(root.objective.causalLearningGainEstimated,false);assert.equal(root.objective.globallyOptimal,false);
});

test('component prerequisites require actual evidence rather than another selected exercise',()=>{
  const graph=structuredClone(graphFor('fr')),item=graph.exercises.find(e=>e.family==='contextual-retrieval'),id=item.loadings[0].nodeId;
  item.prerequisites=[{nodeId:id,modality:'recognition',minimumMean:.6,minimumEvidence:1}];
  const blocked=proposeExercises({graph,timeBudgetSeconds:100});assert.ok(blocked.candidates.find(c=>c.id===item.id).reasons.some(r=>r.code==='prerequisite-not-established'));
  const p={nodeStates:{[id]:{recognition:{mean:.9,variance:.09,evidence:{directUnaidedComponentResponses:1}}}}};
  const allowed=proposeExercises({graph,posterior:p,timeBudgetSeconds:100});assert.equal(allowed.candidates.find(c=>c.id===item.id).eligible,true);
});

test('absent modalities, near-duplicate dependencies and observed delay are real constraints',()=>{
  const graph=graphFor('fr'),plan=proposeExercises({graph,timeBudgetSeconds:300,maxItems:8,allowedModalities:['recognition'],now:1000});
  assert.ok(plan.selected.every(c=>c.item.loadings.every(l=>l.modality==='recognition')));assert.ok(plan.candidates.find(c=>c.item.family==='delayed-check').reasons.some(r=>r.code==='delay-not-observed'));
  const delayed=proposeExercises({graph,timeBudgetSeconds:300,maxItems:8,now:86_400_100,lastPracticeAt:100});assert.equal(delayed.candidates.find(c=>c.item.family==='delayed-check').eligible,true);
  const futureOnly=proposeExercises({graph,timeBudgetSeconds:300,now:100,observations:[observation(graph.exercises[0],{at:200})]});assert.ok(futureOnly.candidates.find(c=>c.item.family==='delayed-check').reasons.some(r=>r.code==='delay-not-observed'));
});

test('per-item retention anchors do not unlock an unrelated delayed item or use scalar fallback',()=>{
  const graph=structuredClone(graphFor('fr')),first=graph.exercises.find(e=>e.family==='delayed-check');
  const second={...structuredClone(first),id:first.id+'-unrelated',loadings:[{nodeId:'fr:sense:comprehension-and-affection',modality:'recall',weight:1}],dependenceGroup:'separate-delayed-concept'};
  graph.exercises.push(second);
  const plan=proposeExercises({graph,timeBudgetSeconds:300,now:86_400_100,lastPracticeAt:100,retentionAnchors:{[second.id]:100}});
  assert.equal(plan.candidates.find(c=>c.id===first.id).eligible,false);assert.equal(plan.candidates.find(c=>c.id===first.id).retentionAnchorAt,null);
  assert.ok(plan.candidates.find(c=>c.id===first.id).reasons.some(r=>r.code==='delay-not-observed'));
  assert.equal(plan.candidates.find(c=>c.id===second.id).eligible,true);assert.equal(plan.candidates.find(c=>c.id===second.id).retentionAnchorAt,100);
  const absent=proposeExercises({graph,timeBudgetSeconds:300,now:86_400_100,lastPracticeAt:100,observations:[observation(first,{at:100})],retentionAnchors:{}});
  assert.ok(absent.candidates.filter(c=>c.item.family==='delayed-check').every(c=>c.reasons.some(r=>r.code==='delay-not-observed')));
});

test('retention-anchor map keys and times are bound to the actual item set and current time',()=>{
  const graph=graphFor('fr'),item=graph.exercises.find(e=>e.family==='delayed-check');
  assert.throws(()=>proposeExercises({graph,now:100,retentionAnchors:{absent:0}}),/unknown item/);
  assert.throws(()=>proposeExercises({graph,now:100,retentionAnchors:{[item.id]:101}}),/bound/);
  assert.throws(()=>proposeExercises({graph,now:100,retentionAnchors:{[item.id]:'0'}}),/integer/);
  assert.throws(()=>proposeExercises({graph,now:100,retentionAnchors:null}),/map/);
  const plan=proposeExercises({graph,timeBudgetSeconds:300,now:86_400_000,retentionAnchors:{[item.id]:0}});
  assert.equal(plan.candidates.find(c=>c.id===item.id).eligible,true);assert.equal(plan.candidates.find(c=>c.id===item.id).retentionAnchorAt,0);
});

test('explicit research inspection permits draft scoring while generic rehearsal remains unscored',()=>{
  const rich=proposeExercises({graph:graphFor('fr'),timeBudgetSeconds:60,allowUnreviewed:true});assert.ok(rich.selected.some(c=>c.scoreAllowed));assert.ok(rich.selected.every(c=>c.reviewRequired));
  const generic=proposeExercises({graph:graphFor('de'),timeBudgetSeconds:70,allowUnreviewed:true});assert.ok(generic.selected.every(c=>!c.scoreAllowed&&c.executionMode==='unscored-rehearsal'));
});

test('fully assisted French success does not create unaided component or production evidence',()=>{
  const graph=graphFor('fr'),item=graph.exercises.find(e=>e.family==='supported-interpretation'),projection=inferenceProjection(graph);
  const assisted=observation(item,{assistance:{known:true,strength:1,providedNodeIds:item.loadings.map(l=>l.nodeId)}});
  const prior=posteriorSnapshot({...projection,observations:[],asOf:100}),after=posteriorSnapshot({...projection,observations:[assisted],asOf:100});
  for(const m of after.marginals){assert.equal(m.evidence.directUnaidedComponentResponses,0);assert.equal(m.evidence.unassistedResponses,0);assert.ok(Math.abs(m.mean-prior.nodeStates[m.nodeId][m.modality].mean)<1e-10);}
  const ladder=ladderSnapshot({graph,posterior:after,observations:[assisted],asOf:100});
  assert.equal(ladder.nodes.length,5);assert.ok(ladder.nodes.every(n=>n.properties.supportedRecognition.observations===1&&n.properties.production.observations===0&&n.globalMastery===null));
  assert.ok(ladder.nodes.every(n=>n.properties.supportedRecognition.directComponentChecks===0));
});

test('one unaided compound answer is participation evidence, never five isolated diagnostics',()=>{
  const graph=graphFor('fr'),item=graph.exercises.find(e=>e.family==='unassisted-recognition'),row=observation(item),projection=inferenceProjection(graph);
  const after=posteriorSnapshot({...projection,observations:[row],asOf:100}),ladder=ladderSnapshot({graph,posterior:after,observations:[row],asOf:100});
  assert.ok(ladder.nodes.every(n=>n.properties.unaidedRecognition.observations===1));assert.ok(ladder.nodes.every(n=>n.properties.unaidedRecognition.compoundParticipations===1));
  assert.ok(ladder.nodes.every(n=>n.properties.unaidedRecognition.directComponentChecks===0));assert.ok(ladder.nodes.every(n=>n.globalMastery===null));
});

test('lookup, silence, unknown assistance, wrong revision and unscored rehearsal cannot become independent evidence',()=>{
  const graph=graphFor('fr'),item=graph.exercises[0],rows=[
    observation(item,{id:'lookup',kind:'lookup',correct:null}),observation(item,{id:'skip',kind:'skip',correct:null}),
    observation(item,{id:'unknown',assistance:{known:false,strength:0,providedNodeIds:[]}}),observation(item,{id:'old',itemVersion:0}),
    observation(item,{id:'wrong-source',sourceId:'another-source'}),
  ];
  const snapshot=ladderSnapshot({graph,observations:rows,asOf:100});assert.ok(snapshot.nodes.every(n=>n.properties.unaidedRecognition.observations===0&&n.properties.production.observations===0));assert.equal(snapshot.exclusions.length,4);
  const generic=graphFor('en'),fake=observation(generic.exercises[0]);const unscored=ladderSnapshot({graph:generic,observations:[fake],asOf:100});assert.equal(unscored.exclusions[0].reason,'unscored-rehearsal');
});

test('idempotent histories retain one observation and conflicting retries fail',()=>{
  const graph=graphFor('ar'),item=graph.exercises.find(e=>e.id.endsWith(':root-probe')),row=observation(item);
  const snapshot=ladderSnapshot({graph,observations:[row,structuredClone(row)],asOf:100});assert.equal(snapshot.nodes.find(n=>n.nodeId==='ar:root:k-t-b').properties.unaidedRecognition.directComponentChecks,1);
  assert.throws(()=>ladderSnapshot({graph,observations:[row,{...row,correct:0}],asOf:100}),/Conflicting immutable/);
  const repeated=ladderSnapshot({graph,observations:[{...row,dependenceGroup:'shared-episode'},{...row,id:'second',dependenceGroup:'shared-episode'}],asOf:100});assert.equal(repeated.exclusions[0].reason,'dependent-repeat');assert.equal(repeated.nodes.find(n=>n.nodeId==='ar:root:k-t-b').properties.unaidedRecognition.directComponentChecks,1);
});

test('retention needs a stored elapsed anchor and cannot be inferred from the item label',()=>{
  const graph=graphFor('fr'),item=graph.exercises.find(e=>e.family==='delayed-check');
  const unlabeled=ladderSnapshot({graph,observations:[observation(item,{at:86_400_100})],asOf:86_400_100});assert.ok(unlabeled.nodes.every(n=>n.properties.retention.observations===0));
  const timed=ladderSnapshot({graph,observations:[observation(item,{at:86_400_100,retentionAnchorAt:100})],asOf:86_400_100});assert.equal(timed.nodes.filter(n=>n.properties.retention.observations===1).length,3);
  const measured=ladderSnapshot({graph,observations:[observation(item,{at:86_400_100,retentionDelayMs:86_400_000})],asOf:86_400_100});assert.deepEqual(measured.nodes.map(n=>n.properties.retention),timed.nodes.map(n=>n.properties.retention));
});

test('Arabic single-node probe has limited scope and changes only matching direct-evidence property',()=>{
  const graph=graphFor('ar'),item=graph.exercises.find(e=>e.id.endsWith(':pattern-probe')),snapshot=ladderSnapshot({graph,observations:[observation(item)],asOf:100});
  assert.equal(snapshot.nodes.find(n=>n.nodeId==='ar:pattern:CaaCiC').properties.unaidedRecognition.directComponentChecks,1);
  assert.ok(snapshot.nodes.filter(n=>n.nodeId!=='ar:pattern:CaaCiC').every(n=>n.properties.unaidedRecognition.observations===0));
});

test('posterior and policy inputs reject non-finite, malformed, unsafe and unknown claims',()=>{
  const graph=graphFor('fr'),id=graph.exercises[0].loadings[0].nodeId;
  assert.throws(()=>proposeExercises({graph,policy:'optimal'}),/Unknown/);
  assert.throws(()=>proposeExercises({graph,posterior:{nodeStates:{[id]:{recognition:{mean:NaN,variance:.2}}}}}),/finite/);
  assert.throws(()=>proposeExercises({graph,posterior:{nodeStates:{[id]:{recognition:{mean:1.2,variance:.2}}}}}),/bound/);
  assert.throws(()=>proposeExercises({graph,allowedModalities:['listening']}),/modality/);
  assert.throws(()=>proposeExercises({graph,maxItems:0}),/bound/);assert.throws(()=>proposeExercises({graph,goal:{magic:1}}),/unknown field/);
  assert.deepEqual(Object.keys(LADDER_PROPERTIES),['encountered','supportedRecognition','unaidedRecognition','contextualRecall','production','transfer','retention']);
});
