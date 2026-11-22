import test from 'node:test';
import assert from 'node:assert/strict';
import {exactExperiments,simulateCase,runEvaluation,keyedNoise,assimilateSimulatedObservation,SCENARIOS} from '../tools/evaluate_days23.mjs';
test('same-history enumeration agrees and factorization changes prediction without assuming decision improvement',()=>{
 const r=exactExperiments();assert.ok(r.fixedHistories.every(c=>c.maxNumericalError<1e-12));
 assert.ok(r.fixedHistories.some(c=>c.posteriorTotalVariation>.05));
 assert.equal(r.rootPattern.expensive.selected.kind,'terminal');assert.equal(r.rootPattern.noisy.selected.kind,'diagnostic');
});
test('the stopping toy reverses for late feedback and lower current cost with an explicit noisy signal',()=>{
 const s=exactExperiments().stopping;
 assert.ok(Math.abs(s.successWithoutSignal-.6)<1e-12);
 assert.ok(Math.abs(s.successWithSignal-.75)<1e-12);
 assert.ok(Math.abs(s.actNow-.09)<1e-12);
 assert.ok(Math.abs(s.waitWithUsefulSignalBeforeChoice-.114)<1e-12);
 assert.ok(Math.abs(s.waitWithoutSignalBeforeChoice-.0855)<1e-12);
 assert.ok(Math.abs(s.actNowLowCost-.115)<1e-12);
 assert.ok(s.waitWithUsefulSignalBeforeChoice>s.actNow);
 assert.ok(s.waitWithoutSignalBeforeChoice<s.actNow);
 assert.ok(s.actNowLowCost>s.waitWithUsefulSignalBeforeChoice);
 assert.equal(s.assumptions.currentCost,s.assumptions.lateCost);
 assert.ok(s.assumptions.lowCurrentCost>=0);
});
test('keyed noise and learner trajectories are unaffected by evaluation order',()=>{
 const options={seed:741,learner:2,policy:'stopping',scenario:{id:'reference'},budgetSeconds:120};
 const first=simulateCase(options);simulateCase({...options,policy:'fixed_rule'});
 assert.deepEqual(first,simulateCase(options));assert.equal(keyedNoise(741,'x',2),keyedNoise(741,'x',2));
});
test('equal available time includes every delivered action and all policies share cases',()=>{
 const r=runEvaluation({learners:4,budgetSeconds:120,scenarios:[{id:'reference'},{id:'ineffective_teaching',effectScale:0}]});
 assert.ok(Object.values(r.checks).every(Boolean));assert.equal(r.cases.length,40);
 assert.ok(r.cases.every(c=>c.elapsed<=120&&c.unspentSeconds>=0));
});
test('high modeled interruption cost suppresses the stopping policy',()=>{
 const normal=simulateCase({learner:3,policy:'stopping',scenario:{id:'normal'},budgetSeconds:300});
 const high=simulateCase({learner:3,policy:'stopping',scenario:{id:'high',costScale:100},budgetSeconds:300});
 assert.equal(high.interventions,0);assert.ok(normal.interventions>high.interventions);
});
test('failed providers charge delivered interaction time and still consume their transition time',()=>{
 const r=simulateCase({learner:3,policy:'fixed_rule',scenario:{id:'all-fail',providerFailure:1},budgetSeconds:600});
 assert.ok(r.interventions>0);
 assert.ok(r.logs.every(row=>row.action==='provider-failure'&&row.practiceSeconds===4&&row.transitionSeconds===2&&row.seconds===6));
 assert.ok(r.logs.every(row=>Math.abs(row.timeCost-4*.0008)<1e-12));
 assert.ok(Math.abs(r.interruptionCost-r.logs.reduce((n,row)=>n+4*.0008+row.annoyanceCost,0))<1e-12);
 assert.equal(r.practiceSeconds,4*r.interventions);
 assert.equal(r.transitionSeconds,2*(r.interventions+r.requests));
 assert.equal(r.posteriorUpdates,0);
});
test('goal loss, capability loss, and their staggered combination each exercise a real control gate',()=>{
 const simulate=id=>simulateCase({learner:3,policy:'uncertainty_aware',scenario:SCENARIOS.find(s=>s.id===id),budgetSeconds:600});
 const goal=simulate('goal_shift'),capability=simulate('capability_loss'),combined=simulate('goal_and_capability_shift');
 assert.ok(goal.goalLimitedOpportunities>0);
 assert.equal(goal.capabilityLimitedPracticeOpportunities,0);
 assert.ok(goal.logs.every(row=>row.at<=300));
 assert.ok(capability.capabilityLimitedPracticeOpportunities>0);
 assert.equal(capability.goalLimitedOpportunities,0);
 assert.ok(capability.logs.some(row=>row.at>300));
 assert.ok(capability.logs.filter(row=>row.at>300).every(row=>row.concept%2===0));
 assert.ok(combined.capabilityLimitedPracticeOpportunities>0);
 assert.ok(combined.goalLimitedOpportunities>0);
 assert.ok(combined.logs.some(row=>row.at>150&&row.at<=360));
 assert.ok(combined.logs.filter(row=>row.at>150).every(row=>row.concept%2===0));
 assert.ok(combined.logs.every(row=>row.at<=360));
});
test('irrelevant teaching improves only an outside-goal concept and is distinct from within-goal misdirection',()=>{
 const args={learner:3,policy:'fixed_rule',budgetSeconds:600};
 const correct=simulateCase({...args,scenario:{id:'reference'}});
 const misdirected=simulateCase({...args,scenario:SCENARIOS.find(s=>s.id==='within_goal_misdirection')});
 const irrelevant=simulateCase({...args,scenario:SCENARIOS.find(s=>s.id==='irrelevant_prerequisite')});
 assert.equal(correct.outsideGoalLearning,0);assert.equal(misdirected.outsideGoalLearning,0);
 assert.ok(irrelevant.outsideGoalLearning>0);
 assert.ok(irrelevant.logs.filter(row=>row.action==='practice').every(row=>row.simulatorTruth.teachingTarget==='outside-goal'));
 assert.ok(misdirected.logs.filter(row=>row.action==='practice').every(row=>row.simulatorTruth.teachingTarget===(row.concept+3)%6));
 assert.equal(irrelevant.before,correct.before);
 assert.ok(irrelevant.retention<correct.retention);
});
test('observable family metadata, not hidden correlation truth, controls likelihood admission',()=>{
 const weights=Array(31).fill(1/31),seen=new Set();
 const first=assimilateSimulatedObservation(weights,{outcome:1,knownAssistance:0,clusterId:'family-1'},seen);
 assert.equal(first.admitted,true);assert.notDeepEqual(first.weights,weights);
 const options={outcome:0,knownAssistance:0,clusterId:'family-1'};
 const independent=assimilateSimulatedObservation(first.weights,{...options,correlated:false},seen);
 const correlated=assimilateSimulatedObservation(first.weights,{...options,correlated:true},seen);
 assert.deepEqual(independent,correlated);
 assert.equal(independent.exclusionReason,'declared-cluster-repeat');
 assert.deepEqual(independent.weights,first.weights);
 const fresh=assimilateSimulatedObservation(first.weights,{...options,clusterId:'family-2',correlated:true},seen);
 assert.equal(fresh.admitted,true);
});
test('missing or unknown-help outcomes leave the full posterior and evidence slots unchanged',()=>{
 const weights=Array(31).fill(1/31),seen=new Set();
 const missing=assimilateSimulatedObservation(weights,{outcome:null,knownAssistance:0,clusterId:'family'},seen);
 assert.equal(missing.admitted,false);assert.equal(missing.exclusionReason,'missing-outcome');
 assert.deepEqual(missing.weights,weights);assert.equal(seen.size,0);
 const unknown=assimilateSimulatedObservation(weights,{outcome:1,knownAssistance:null,clusterId:'family'},seen);
 assert.equal(unknown.admitted,false);assert.equal(unknown.exclusionReason,'unknown-assistance');
 assert.deepEqual(unknown.weights,weights);assert.equal(seen.size,0);
 const observed=assimilateSimulatedObservation(weights,{outcome:1,knownAssistance:0,clusterId:'family'},seen);
 assert.equal(observed.admitted,true);assert.equal(seen.size,1);
 const run=simulateCase({learner:3,policy:'fixed_rule',scenario:{id:'all-missing',missing:1},budgetSeconds:600});
 assert.ok(run.missing>0);assert.equal(run.posteriorUpdates,0);
 assert.ok(run.logs.filter(row=>row.action==='practice').every(row=>row.observed===null&&row.inference.maxPosteriorChange===0&&!row.inference.admitted));
 assert.ok(run.learning>0,'An unobserved practice can still teach; the absence of evidence must not be treated as absence of a physical effect.');
});
