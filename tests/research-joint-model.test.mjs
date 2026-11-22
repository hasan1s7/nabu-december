import test from 'node:test';
import assert from 'node:assert/strict';
import {posteriorSnapshot, normalizeJointInputs, rootPatternIdentifiability, JOINT_MODEL_VERSION} from '../public/nabu-joint-model.js';
import {LANGUAGES} from '../public/nabu-core.js';
import {researchExamples, analyzeSource, inferenceProjection} from '../public/nabu-research-graph.js';

const DAY=86400000;
const node=(id,language='fr')=>({id,language,prior:{recognition:.5,recall:.5,production:.5}});
const item=(id,ids=['root','pattern'],modality='recognition',extra={})=>({id,version:1,loadings:ids.map(nodeId=>({nodeId,modality,weight:1})),guess:0,lapse:0,sourceId:'source-1',familyId:id,...extra});
const observation=(id,itemId,correct,extra={})=>({id,itemId,itemVersion:1,kind:'response',at:1000,correct,assistance:{known:true,strength:0,providedNodeIds:[]},sourceId:'source-1',...extra});
const request=(extra={})=>({nodes:[node('root'),node('pattern')],items:[item('joint')],observations:[],asOf:1000,options:{hierarchyScale:0},...extra});
const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);

test('failed conjunction gives exact negative dependence, not independent fake credit',()=>{
 const p=posteriorSnapshot(request({observations:[observation('failure','joint',0)]}));
 near(p.nodeStates.root.recognition.mean,1/3);near(p.nodeStates.pattern.recognition.mean,1/3);
 near(p.predictions[0].unaidedSuccessProbability,0);near(p.predictions[0].factorizedConjunction,1/9);
 const cov=p.covariances.find(c=>c.left.nodeId==='pattern'&&c.right.nodeId==='root');near(cov.covariance,-1/9);
 assert.equal(p.nodeStates.root.production.evidence.unassistedResponses,0);
 assert.equal(p.independentCertification,false);assert.ok(p.nonIdentifiability.length);
});

test('partial assistance diagnoses only the still-required component under independent hyperprior',()=>{
 const p=posteriorSnapshot(request({observations:[observation('pass','joint',1,{assistance:{known:true,strength:0,providedNodeIds:['root']}})]}));
 near(p.nodeStates.root.recognition.mean,.5);near(p.nodeStates.pattern.recognition.mean,1);
 near(p.nodeStates.root.production.mean,.5);assert.equal(p.nodeStates.root.recognition.evidence.directUnaidedComponentResponses,0);
 assert.equal(p.nodeStates.pattern.recognition.evidence.directUnaidedComponentResponses,1);
 assert.equal(p.nodeStates.pattern.recognition.evidence.unassistedResponses,0);
});

test('fully supplied answer is uninformative for every unaided state',()=>{
 const base=request({options:{hierarchyScale:.8}}),prior=posteriorSnapshot(base);
 const after=posteriorSnapshot({...base,observations:[observation('a','joint',1,{assistance:{known:true,strength:1,providedNodeIds:[]}})]});
 after.marginals.forEach((m,i)=>near(m.mean,prior.marginals[i].mean));
 after.marginals.forEach(m=>assert.equal(m.evidence.unassistedResponses,0));
});

test('unknown assistance, exposure, silence and voluntary lookup do not become scored ability',()=>{
 const base=request(),prior=posteriorSnapshot(base),after=posteriorSnapshot({...base,observations:[
  observation('unknown','joint',1,{assistance:{known:false}}),observation('missing','joint',null),
  {id:'lookup',at:500,kind:'lookup',correct:null},{id:'exposure',at:800,kind:'exposure'},
  {id:'save',at:900,kind:'save'}]});
 assert.deepEqual(after.marginals.map(m=>m.mean),prior.marginals.map(m=>m.mean));
 assert.equal(after.trace.admittedObservationIds.length,0);
 assert.throws(()=>posteriorSnapshot({...base,observations:[{id:'fake',at:10,kind:'lookup',correct:1}]}),/cannot carry/);
});

test('a rater panel integrates one shared latent response, with disagreement preserved',()=>{
 const base=request({nodes:[node('root')],items:[item('single',['root'])]});
 const p=posteriorSnapshot({...base,observations:[observation('panel','single',null,{scorers:[{id:'a',score:1,sensitivity:.8,specificity:.8},{id:'b',score:0,sensitivity:.8,specificity:.8}]})]});
 near(p.nodeStates.root.recognition.mean,.5);assert.deepEqual(p.trace.scorerDisagreements,['panel']);
 const q=posteriorSnapshot({...base,observations:[observation('single','single',1,{scorer:{id:'r',sensitivity:.8,specificity:.9}})]});
 near(q.nodeStates.root.recognition.mean,8/9);
});

test('finite shared learner effect induces explicit, labeled partial pooling',()=>{
 const base=request({items:[item('root-probe',['root'])],options:{hierarchyScale:1}}),prior=posteriorSnapshot(base),p=posteriorSnapshot({...base,observations:[observation('pass','root-probe',1)]});
 assert.ok(p.nodeStates.pattern.production.mean>prior.nodeStates.pattern.production.mean);
 assert.equal(p.nodeStates.pattern.production.inferenceStatus,'shared-prior-inference-only');
 assert.equal(p.nodeStates.pattern.production.evidence.unassistedResponses,0);
 assert.equal(p.hierarchy.levels.length,5);
});

test('two-year return preserves evidence and broadens current uncertainty under declared decay',()=>{
 const base=request({nodes:[node('root')],items:[item('single',['root'])],observations:[observation('pass','single',1)]});
 const immediate=posteriorSnapshot(base),later=posteriorSnapshot({...base,asOf:1000+730*DAY});
 near(immediate.nodeStates.root.recognition.mean,1);
 assert.ok(later.nodeStates.root.recognition.mean<.54);assert.ok(later.nodeStates.root.recognition.variance>.24);
 assert.deepEqual(later.nodeStates.root.recognition.evidence,immediate.nodeStates.root.recognition.evidence);
 assert.equal(later.trace.dynamics.learningTransitionApplied,false);
});

test('duplicate identity is idempotent; conflicting retry refuses; dependent repeats are excluded',()=>{
 const row=observation('a','joint',0,{dependenceGroup:'same-response-source'}),p=posteriorSnapshot(request({observations:[row,{...row},{...row,id:'b',correct:1}]}));
 near(p.nodeStates.root.recognition.mean,1/3);assert.equal(p.trace.admittedObservationIds.length,1);
 assert.ok(p.trace.excluded.some(x=>x.reason==='duplicate-event'));assert.ok(p.trace.excluded.some(x=>x.reason==='dependent-repeat'));
 assert.throws(()=>posteriorSnapshot(request({observations:[row,{...row,correct:1}]})),/Conflicting/);
});

test('version mismatch cannot reinterpret historical response and source mismatch is rejected',()=>{
 const p=posteriorSnapshot(request({observations:[observation('old','joint',1,{itemVersion:2})]}));
 near(p.nodeStates.root.recognition.mean,.5);assert.ok(p.trace.excluded.some(x=>x.reason==='item-version-mismatch'));
 assert.throws(()=>posteriorSnapshot(request({observations:[observation('wrong','joint',1,{sourceId:'different'})]})),/source does not match/);
 assert.throws(()=>posteriorSnapshot({...request(),modelVersion:'unknown'}),/historical model version/);
});

test('MNAR sensitivity changes beliefs only when explicitly requested and gives no scored achievement',()=>{
 const obs=observation('silence','joint',null);
 const p=posteriorSnapshot(request({observations:[obs],options:{hierarchyScale:0,missingness:{mode:'mnar-sensitivity',intercept:0,abilitySlope:4}}}));
 assert.ok(p.nodeStates.root.recognition.mean<.5);assert.equal(p.nodeStates.root.recognition.evidence.unassistedResponses,0);
 assert.ok(p.warnings.some(x=>x.includes('stipulated')));
 assert.throws(()=>posteriorSnapshot(request({options:{missingness:{mode:'mar',abilitySlope:1}}})),/MNAR sensitivity/);
});

test('compensatory, conjunctive and structured items produce distinct posterior allocations',()=>{
 const fit=likelihood=>posteriorSnapshot(request({items:[item('joint',['root','pattern'],'recognition',{likelihood,structuredWeight:.5})],observations:[observation('pass','joint',1)]}));
 near(fit('conjunctive').nodeStates.root.recognition.mean,1);
 near(fit('compensatory').nodeStates.root.recognition.mean,.75);
 near(fit('structured').nodeStates.root.recognition.mean,5/6);
});

test('French five-node multi-modality scope factors exactly within the real worker bounds',()=>{
 const ids=['understand','like','subject-agreement','coordination','context-meaning'];
 const p=posteriorSnapshot({nodes:ids.map(id=>node(id)),items:['recognition','recall','production'].map(m=>item(m,ids,m)),observations:[observation('supported','recognition',1,{assistance:{known:true,strength:.5,providedNodeIds:[]}})],asOf:1000});
 assert.equal(p.marginals.length,15);assert.equal(p.trace.enumeratedStatesPerHierarchy,96);
 assert.ok(p.marginals.every(x=>Number.isFinite(x.mean)&&x.mean>=0&&x.mean<=1));
 assert.ok(p.marginals.filter(x=>x.modality==='production').every(x=>x.evidence.unassistedResponses===0));
});

test('current registry has the same complete inference contract for all its languages',()=>{
 for(const [language] of LANGUAGES){const p=posteriorSnapshot(request({nodes:[node('root',language),node('pattern',language)],observations:[observation('a','joint',0)]}));near(p.nodeStates.root.recognition.mean,1/3);assert.equal(p.modelVersion,JOINT_MODEL_VERSION);}
});

test('actual graph projections for every registered language enter the exact filter without shape adapters',()=>{
 const examples=researchExamples();assert.deepEqual(examples.map(s=>s.language),LANGUAGES.map(l=>l[0]));
 for(const source of examples){
  const graph=analyzeSource({source}),projection=inferenceProjection(graph),p=posteriorSnapshot({...projection,observations:[],asOf:1800000000000});
  assert.equal(p.marginals.length,projection.nodes.length*3);assert.equal(p.predictions.length,projection.items.length);
  assert.ok(p.marginals.every(m=>m.evidence.unassistedResponses===0&&m.evidence.independentCertification===false));
 }
});

test('strict numeric, identity, payload and connected-work bounds refuse unsupported requests',()=>{
 assert.throws(()=>posteriorSnapshot(request({asOf:NaN})),/asOf/);
 assert.throws(()=>posteriorSnapshot(request({nodes:[node('__proto__')]})),/safe bounded/);
 assert.throws(()=>posteriorSnapshot({...request(),secret:1}),/unsupported key/);
 assert.throws(()=>posteriorSnapshot(request({observations:[observation('a','joint',2)]})),/binary/);
 assert.throws(()=>posteriorSnapshot(request({items:[item('joint',['root','root'])]})),/distinct/);
 const ids=Array.from({length:6},(_,i)=>'n'+i),loads=ids.flatMap(nodeId=>['recognition','recall','production'].map(modality=>({nodeId,modality})));
 assert.throws(()=>posteriorSnapshot({nodes:ids.map(id=>node(id)),items:[{id:'large',version:1,loadings:loads}],observations:[],asOf:0}),/work bound/);
});

test('exact primary-paper counterexample reproduces .36 and diagnostic distinguishes latent causes',()=>{
 const prior=rootPatternIdentifiability(),root=rootPatternIdentifiability({rootCorrect:2,patternIncorrect:2}),pattern=rootPatternIdentifiability({rootIncorrect:2,patternCorrect:2});
 prior.ordinarySuccess.forEach(v=>near(v,.36));prior.actions.forEach(a=>near(a.expectedNet,.0675));
 assert.equal(root.selected,'pattern');assert.equal(pattern.selected,'root');assert.ok(root.posterior[1]>.9);
 near(prior.perfectTypeInformationValue-prior.mixedPriorValue,.0625);
});

test('input sorting is deterministic and source histories are never mutated',()=>{
 const req=request({items:[item('joint'),item('root',['root'])],observations:[observation('b','root',0),observation('a','joint',0)]}),before=structuredClone(req);
 const p=posteriorSnapshot(req),q=posteriorSnapshot({...req,observations:[...req.observations].reverse()});
 assert.deepEqual(req,before);assert.deepEqual(p.marginals,q.marginals);assert.deepEqual(p.trace,q.trace);
 const normalized=normalizeJointInputs(req);assert.equal(normalized.modelVersion,JOINT_MODEL_VERSION);
});
