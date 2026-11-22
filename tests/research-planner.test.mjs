import test from 'node:test';
import assert from 'node:assert/strict';
import { planInterventions, finiteStoppingPolicy } from '../public/nabu-research-planner.js';
import { runResearchOperation, deriveRetentionAnchors } from '../public/nabu-research-core.js';
import { analyzeSource } from '../public/nabu-research-graph.js';

const candidate={id:'bundle',action:'exercise-bundle',itemIds:['one'],durationSeconds:30,bundlePriority:1,eligible:true};
const request={requested:true,requestedAction:'practice',timeBudgetSeconds:30};
const graph=()=>analyzeSource({source:{id:'fr-test',revision:'1',language:'fr',text:"Je comprends et j'aime"}});

test('explicit time ceilings and no-intervention remain binding for requested assistance',()=>{
  const help={...candidate,action:'requested-support'};
  const zero=planInterventions({candidates:[help],context:{requested:true,requestedAction:'support',timeBudgetSeconds:0}});
  assert.equal(zero.selected.action,'no-intervention');
  assert(zero.candidates[0].rejectedReasons.includes('time-ceiling'));
  const unknown=planInterventions({candidates:[help],context:{requested:true,requestedAction:'support'}});
  assert.equal(unknown.selected.action,'requested-support');
  assert.equal(unknown.constraints.effectiveSeconds,null);
});

test('current source, goal, expiry and natural boundary gate optional offers',()=>{
  const result=planInterventions({candidates:[candidate],context:{sourceCurrent:false,goalCurrent:false,expired:true},permissions:{unsolicitedEnabled:true}});
  assert.equal(result.selected.action,'no-intervention');
  for(const code of ['source-revised','goal-changed','preparation-expired','not-a-natural-boundary'])assert(result.constraints.blockers.includes(code));
});

test('priority reports its authored units and may choose no intervention at negative value',()=>{
  const result=planInterventions({candidates:[{...candidate,bundlePriority:.01}],context:{boundary:true,timeBudgetSeconds:30},permissions:{unsolicitedEnabled:true}});
  assert.equal(result.selected.action,'no-intervention');
  assert.equal(result.objective.causalValueIdentified,false);
  assert.equal(result.candidates[0].objectiveTerms.bundleRanking,.01);
});

test('worker support request cannot relabel retrieval as permitted help',()=>{
  const result=runResearchOperation({op:'research',operation:'plan',graph:graph(),records:[],asOf:100,
    context:{requested:true,requestedAction:'support',practiceAllowed:false,timeBudgetSeconds:90},permissions:{},burden:{},allowUnreviewed:true});
  assert.equal(result.valid,true);
  assert.equal(result.result.selected.action,'requested-support');
  assert.equal(result.result.proposal.selected.length,1);
  assert.equal(result.result.proposal.selected[0].item.family,'supported-interpretation');
});

test('the myopic comparator is one item; missing V2 goals use the actual V1 fallback',()=>{
  const input={op:'research',operation:'plan',graph:graph(),records:[],asOf:100,context:request,permissions:{},burden:{},allowUnreviewed:true};
  const myopic=runResearchOperation({...input,policy:'myopic',context:{...request,timeBudgetSeconds:90}}).result;
  assert.equal(myopic.proposal.selected.length,1);
  const fallback=runResearchOperation({...input,policy:'v2'}).result;
  assert.equal(fallback.policy,'v1');
  assert.equal(fallback.fallbackReason,'goal-weights-unavailable');
  assert.equal(fallback.candidates[0].objectiveTerms.goalRelevance,0);
  assert.equal(fallback.candidates[0].objectiveTerms.uncertainty,0);
});

test('finite three-step diagnostic reference learns information without claiming learning',()=>{
  const actions=[{id:'continue',utilityByState:[0,0]},{id:'root',utilityByState:[.13,.005]},{id:'pattern',utilityByState:[.005,.13]}];
  const probe={id:'root-probe',durationSeconds:1,cost:0,outcomes:[{id:'correct',likelihoodByState:[.4,.9]},{id:'wrong',likelihoodByState:[.6,.1]}]};
  const direct=finiteStoppingPolicy({weights:[.5,.5],actions,probes:[probe],horizon:0,timeBudgetSeconds:3});
  const informed=finiteStoppingPolicy({weights:[.5,.5],actions,probes:[probe],horizon:3,timeBudgetSeconds:3});
  assert.equal(direct.selected.value,.0675);
  assert(informed.selected.value>direct.selected.value);
  assert.equal(informed.selected.kind,'diagnostic');
  assert.equal(informed.learningTransition,'identity');
});

test('diagnostic reference pays terminal action duration as well as probe duration',()=>{
  const actions=[{id:'continue',utilityByState:[0,0],durationSeconds:0},{id:'teach',utilityByState:[1,1],durationSeconds:20}];
  const result=finiteStoppingPolicy({weights:[.5,.5],actions,timeBudgetSeconds:10});
  assert.equal(result.selected.id,'continue');
  assert.throws(()=>finiteStoppingPolicy({weights:[.5,.5],actions,probes:[{id:'x'},{id:'x'}]}),/Unique probe/);
});

test('retention anchors need the exact comparable successful unaided loading set',()=>{
  const g=graph(),recall=g.exercises.find(i=>i.family==='contextual-retrieval'),delay=g.exercises.find(i=>i.family==='delayed-check');
  const event={id:'old',itemId:recall.id,itemVersion:1,sourceId:g.source.id,kind:'response',correct:1,at:0,
    assistance:{known:true,strength:0,providedNodeIds:[]}};
  const anchor=deriveRetentionAnchors({graph:g,observations:[event],asOf:86400000});
  assert.equal(anchor.retentionAnchors[delay.id],0);
  assert.equal(anchor.anchorEvents[delay.id],'old');
  for(const changed of [{correct:null},{correct:0},{sourceId:'foreign'}, {assistance:{known:true,strength:1,providedNodeIds:[]}},
      {itemId:'unknown-aggregate'}, {itemId:g.exercises.find(i=>i.family==='unassisted-recognition').id}]){
    assert.deepEqual(deriveRetentionAnchors({graph:g,observations:[{...event,...changed}],asOf:86400000}).retentionAnchors,{});
  }
});

test('invalid caller payload never returns private text through a worker error',()=>{
  const result=runResearchOperation({op:'research',operation:'analyze',source:{id:'s',revision:'1',language:'unknown-private-label',text:'PRIVATE SOURCE'}});
  assert.equal(result.valid,false);
  assert(!JSON.stringify(result).includes('PRIVATE SOURCE'));
  assert(!JSON.stringify(result).includes('unknown-private-label'));
});
