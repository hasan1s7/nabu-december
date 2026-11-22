#!/usr/bin/env node
/** Reproducible synthetic comparison. No human data; no calibrated teaching law.
 * Every policy receives the same time budget, candidate content and keyed noise.
 */
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fitFiniteJoint,finiteDecision,jointProductComparison,DECISION_ANALYSIS_VERSION} from '../public/nabu-decision-analysis.js';
export const VERSION='days23-matched-time-v2';
export const SEED=20261120;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const sum=a=>a.reduce((x,y)=>x+y,0);
const norm=a=>{const s=sum(a);if(!Number.isFinite(s)||s<=0)throw Error('Zero reference mass.');return a.map(x=>x/s);};
export function keyedNoise(seed,...parts){let h=(seed>>>0)^2166136261;for(const c of parts.join('|')){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}h^=h>>>16;h=Math.imul(h,2246822507);h^=h>>>13;return ((h>>>0)+.5)/4294967296;}
const interval=values=>{const m=mean(values),s=values.length>1?Math.sqrt(sum(values.map(x=>(x-m)**2))/(values.length-1)):0;return {mean:m,standardError:s/Math.sqrt(values.length),lower:m-1.96*s/Math.sqrt(values.length),upper:m+1.96*s/Math.sqrt(values.length),n:values.length,method:'normal approximation across independent simulated learners'};};

export function exactExperiments(){
 const states=[{root:.4,pattern:.9},{root:.9,pattern:.4}];
 const actions=['root','pattern'].map(key=>({id:key,utilityByState:states.map(s=>.25*(1-s[key])*s[key==='root'?'pattern':'root']),cost:.005}));
 const diagnostic={id:'noisy-component-check',cost:.01,outcomes:[{id:'root',likelihoodByState:[.72,.18]},{id:'pattern',likelihoodByState:[.18,.72]},{id:'inconclusive',likelihoodByState:[.1,.1]}]};
 const merged=finiteDecision({weights:[.5,.5],actions});
 const informed=mean([0,1].map(i=>finiteDecision({weights:i?[0,1]:[1,0],actions}).terminal.value));
 const noisy=finiteDecision({weights:[.5,.5],actions,diagnostic});
 const expensive=finiteDecision({weights:[.5,.5],actions,diagnostic:{...diagnostic,cost:.04}});
 const noActionChange=finiteDecision({weights:[.5,.5],actions:[{id:'same-help',utilityByState:[.2,.2],cost:0}],diagnostic});
 const latent=Array.from({length:8},(_,i)=>({recognition:i&1?.85:.25,recall:i&2?.80:.20,production:i&4?.75:.15}));
 const prior=norm(latent.map((s,i)=>i===0||i===7?4:1));
 const success=(s,kind)=>kind==='joint'?s.recognition*s.recall*s.production:s[kind];
 const likelihoods=kind=>latent.map(s=>.05+.9*success(s,kind));
 const scenarios=[
  {id:'single-modality',rows:Array.from({length:8},(_,i)=>({kind:'recognition',outcome:i<6?1:0}))},
  {id:'mixed-modalities',rows:[...Array.from({length:6},(_,i)=>({kind:'recognition',outcome:i<5?1:0})),...Array.from({length:6},(_,i)=>({kind:'production',outcome:i<2?1:0}))]},
  {id:'compound-only-unidentifiable',rows:Array.from({length:10},(_,i)=>({kind:'joint',outcome:i<3?1:0}))},
  {id:'missing-and-unknown-assistance',rows:[{kind:'joint',outcome:1},{kind:'recall',outcome:null},{kind:'production',outcome:1,assistanceKnown:false},{kind:'recognition',outcome:0}]},
  {id:'correlated-repeat-excluded',rows:[{kind:'joint',outcome:0},{kind:'joint',outcome:0,independent:false},{kind:'joint',outcome:1,independent:false},{kind:'recall',outcome:1,reliability:.6}]},
 ];
 const fixedHistories=scenarios.map(scenario=>{
  const rows=scenario.rows.map((r,i)=>({eventId:scenario.id+':'+i,outcome:r.outcome,successByState:likelihoods(r.kind),assistanceKnown:r.assistanceKnown??true,independent:r.independent??true,reliability:r.reliability??1}));
  const fit=fitFiniteJoint({prior,observations:rows});
  const accepted=rows.filter(r=>r.outcome!==null&&r.assistanceKnown&&r.independent);
  // Independent, full-history enumeration; not a call back into the updater.
  const oracle=norm(prior.map((w,i)=>w*Math.exp(sum(accepted.map(r=>Math.log(r.reliability*(r.outcome?r.successByState[i]:1-r.successByState[i])+(1-r.reliability)*.5))))));
  let approximation=[...prior];
  for(const row of accepted){
   approximation=norm(approximation.map((w,i)=>w*(row.reliability*(row.outcome?row.successByState[i]:1-row.successByState[i])+(1-row.reliability)*.5)));
   const marginals=[0,1,2].map(bit=>sum(approximation.map((w,i)=>i&(1<<bit)?w:0)));
   approximation=norm(latent.map((_,i)=>marginals.reduce((p,m,bit)=>p*(i&(1<<bit)?m:1-m),1)));
  }
  const prediction=weights=>sum(weights.map((w,i)=>w*success(latent[i],'joint')));
  const terminal=['recognition','recall','production'].map(key=>({id:'support:'+key,cost:.02,utilityByState:latent.map(s=>Object.entries(s).filter(([k])=>k!==key).reduce((p,[,v])=>p*v,1)-success(s,'joint'))}));
  const exactAction=finiteDecision({weights:oracle,actions:terminal}).terminal;
  const approximateAction=finiteDecision({weights:approximation,actions:terminal}).terminal;
  const actualValue=id=>sum(oracle.map((w,i)=>w*terminal.find(a=>a.id===id).utilityByState[i]))-.02;
  return {id:scenario.id,history:rows,exactWeights:fit.weights,enumerationWeights:oracle,factorizedWeights:approximation,
   excluded:fit.excluded,maxNumericalError:Math.max(...fit.weights.map((w,i)=>Math.abs(w-oracle[i]))),
   posteriorTotalVariation:.5*sum(oracle.map((w,i)=>Math.abs(w-approximation[i]))),
   exactPrediction:prediction(oracle),factorizedPrediction:prediction(approximation),
   exactAction:exactAction.id,approximateAction:approximateAction.id,actionDisagreement:exactAction.id!==approximateAction.id,
   declaredDecisionRegret:exactAction.value-actualValue(approximateAction.id)};
 });
 // One-step stopping under invented common utility units. Feedback only has
 // value here if it arrives before the last editable choice, not after it.
 const stoppingAssumptions={prior:[.5,.5],successByActionAndType:[[.9,.3],[.3,.9]],
  signalAccuracy:.75,successBenefit:.2,currentCost:.03,lateCost:.03,discount:.95,lowCurrentCost:.005,
  signalEffect:'The signal reveals the type noisily, without teaching. Its acquisition is free in this toy; waiting is discounted.',
  choiceTiming:'The same two actions remain available. A signal received after the last editable choice cannot change that choice.'};
 const successWithoutSignal=.5*.9+.5*.3;
 const successWithSignal=stoppingAssumptions.signalAccuracy*.9+(1-stoppingAssumptions.signalAccuracy)*.3;
 const actNow=successWithoutSignal*.2-.03,waitBefore=.95*(successWithSignal*.2-.03),waitAfter=.95*(successWithoutSignal*.2-.03);
 return {assumptions:'Finite authored hypotheses and treatment effects; no real-language/human causal estimate.',
  rootPattern:{states,prior:[.5,.5],teachingRate:.25,actionCost:.005,prediction:jointProductComparison({weights:[.5,.5],states,dimensions:['root','pattern']}),mergedNet:merged.terminal.value,informedNet:informed,regret:informed-merged.terminal.value,noisy,expensive,noActionChange},
  fixedHistories,stopping:{units:'invented probability-gain utility',assumptions:stoppingAssumptions,successWithoutSignal,successWithSignal,
   actNow,waitWithUsefulSignalBeforeChoice:waitBefore,waitWithoutSignalBeforeChoice:waitAfter,
   actNowLowCost:successWithoutSignal*.2-.005,
   interpretation:'Useful pre-choice information makes waiting worthwhile. Feedback arriving after the choice reverses that decision; sufficiently low current cost also reverses it. Information changes action matching, not learning by itself.'}};
}

export const POLICIES=['requested_help_only','fixed_rule','uncertainty_aware','day_one_target','stopping'];
export const SCENARIOS=[
 {id:'reference'},
 {id:'high_interruption_cost',costScale:3},
 {id:'assistance_and_missingness',assistance:.45,missing:.25},
 {id:'correlated_scorer',correlation:.65,scorerFlip:.18,observedClusterSize:3,modeledReliability:.65},
 {id:'ineffective_teaching',effectScale:0},
 {id:'fast_forgetting',halfLifeScale:.25},
 {id:'cost_misspecified',actualCostScale:3,modeledCostScale:.3},
 {id:'goal_shift',goalShiftAtFraction:.5},
 {id:'capability_loss',audioLossAtFraction:.5},
 {id:'goal_and_capability_shift',audioLossAtFraction:.25,goalShiftAtFraction:.6},
 {id:'informative_dropout',dropout:true,missing:.2},
 {id:'within_goal_misdirection',teachingTargetMode:'other-goal'},
 {id:'irrelevant_prerequisite',teachingTargetMode:'outside-goal'},
 {id:'unreliable_provider',providerFailure:.3},
 {id:'weak_incidental_learning',incidentalScale:.2},
];
const qgrid=Array.from({length:31},(_,i)=>(i+.5)/31);
const startingWeights=norm(qgrid.map(q=>q*(1-q)));
const moments=w=>{const m=sum(w.map((x,i)=>x*qgrid[i]));return {mean:m,variance:sum(w.map((x,i)=>x*(qgrid[i]-m)**2))};};
function updateCell(weights,y,knownAssistance,reliability){
 if(y===null||knownAssistance===null)return weights;
 return norm(weights.map((w,i)=>{const q=.05+.9*(knownAssistance+(1-knownAssistance)*qgrid[i]);return w*(reliability*(y?q:1-q)+(1-reliability)*.5);}));
}
/** The estimator receives observable metadata only. In particular, it does not
 * receive the simulator's hidden per-response correlation draw or knowledge.
 * At most one valid outcome from a declared exercise family enters a likelihood.
 * Missingness/unknown support do not consume that family's evidence slot.
 */
export function assimilateSimulatedObservation(weights,{outcome,knownAssistance,reliability=1,clusterId},admittedClusters){
 if(!Array.isArray(weights)||weights.length!==qgrid.length||weights.some(w=>!Number.isFinite(w)||w<0))throw Error('Invalid posterior weights.');
 if(![null,0,1].includes(outcome)||knownAssistance!==null&&(!Number.isFinite(knownAssistance)||knownAssistance<0||knownAssistance>1))throw Error('Invalid observed response/support.');
 if(!Number.isFinite(reliability)||reliability<0||reliability>1||typeof clusterId!=='string'||!clusterId||!(admittedClusters instanceof Set))throw Error('Invalid observation design metadata.');
 const exclusionReason=outcome===null?'missing-outcome':knownAssistance===null?'unknown-assistance':admittedClusters.has(clusterId)?'declared-cluster-repeat':null;
 const posterior=exclusionReason?weights:updateCell(weights,outcome,knownAssistance,reliability);
 if(!exclusionReason)admittedClusters.add(clusterId);
 return {weights:posterior,admitted:!exclusionReason,exclusionReason,clusterId};
}
export function simulateCase({seed=SEED,learner=0,policy,scenario={},budgetSeconds=600,target=.65}){
 if(!POLICIES.includes(policy))throw Error('Unknown policy.');
 const random=(...parts)=>keyedNoise(seed,'learner',learner,...parts);
 const observationDesign={clusterSize:scenario.observedClusterSize??1,reliability:scenario.modeledReliability??1};
 if(!Number.isSafeInteger(observationDesign.clusterSize)||observationDesign.clusterSize<1||observationDesign.clusterSize>20)throw Error('Invalid declared observation cluster size.');
 const goalShiftAtFraction=scenario.goalShiftAtFraction??(scenario.goalShift ? .5 : null);
 const audioLossAtFraction=scenario.audioLossAtFraction??(scenario.audioLoss ? .5 : null);
 for(const fraction of [goalShiftAtFraction,audioLossAtFraction])if(fraction!==null&&(!Number.isFinite(fraction)||fraction<0||fraction>1))throw Error('Invalid observable context-change time.');
 const teachingTargetMode=scenario.teachingTargetMode??(scenario.wrongTarget?'other-goal':'intended');
 if(!['intended','other-goal','outside-goal'].includes(teachingTargetMode))throw Error('Invalid teaching target mode.');
 const traits={ability:random('ability'),speed:.8+.4*random('speed'),tolerance:.5+random('tolerance'),halfLife:(2+8*random('halfLife'))*(scenario.halfLifeScale??1)};
 let knowledge=Array.from({length:6},(_,i)=>clamp(.12+.55*traits.ability+.15*(random('concept',i)-.5),.05,.9));
 const original=[...knowledge],weights=Array.from({length:6},()=>[...startingWeights]);
 let outsideGoalKnowledge=clamp(.12+.55*traits.ability+.15*(random('outside-goal-concept')-.5),.05,.9);
 const originalOutsideGoal=outsideGoalKnowledge,admittedClusters=new Set();
 let elapsed=0,readingSeconds=0,helpSeconds=0,practiceSeconds=0,transitionSeconds=0,readingSegments=0,requests=0,interventions=0,observed=0,missing=0,assisted=0,dropout=false,interruptionCost=0;
 let candidateOpportunities=0,capabilityLimitedPracticeOpportunities=0,goalLimitedOpportunities=0,posteriorUpdates=0;
 const logs=[],counts=Array(6).fill(0),attemptCounts=Array(6).fill(0);
 const spend=(duration,kind)=>{const amount=Math.min(duration,budgetSeconds-elapsed);elapsed+=amount;if(kind==='read')readingSeconds+=amount;else if(kind==='help')helpSeconds+=amount;else if(kind==='practice')practiceSeconds+=amount;else transitionSeconds+=amount;return amount;};
 for(let segment=0;segment<60&&elapsed<budgetSeconds;segment++){
  const concept=(Math.floor(segment/3)*2+segment%2)%6;
  const readDuration=(12+8*random('duration',segment))*traits.speed;
  const fraction=spend(readDuration,'read')/readDuration;
  const before=knowledge[concept];
  knowledge[concept]+=.025*(scenario.incidentalScale??1)*fraction*(1-before)*(.3+.7*before);
  counts[concept]++;
  if(fraction<1)break;
  readingSegments++;
  const asked=random('request',segment)<.15*(1-knowledge[concept]);
  if(asked&&budgetSeconds-elapsed>=12){
   requests++;spend(10,'help');spend(2,'transition');
   knowledge[concept]+=.07*(scenario.effectScale??1)*(1-knowledge[concept]);
  }
  if(budgetSeconds-elapsed<15)continue;
  const audioAvailable=audioLossAtFraction===null||elapsed<=budgetSeconds*audioLossAtFraction;
  const window={at:elapsed,remaining:budgetSeconds-elapsed,boundary:segment%3===2,
   goal:goalShiftAtFraction!==null&&elapsed>budgetSeconds*goalShiftAtFraction?'understand':'practice',audioAvailable};
  const menu=[concept,(concept+1)%6],available=menu.filter(i=>audioAvailable||i%2===0);
  candidateOpportunities++;
  if(window.goal==='practice'&&available.length<menu.length)capabilityLimitedPracticeOpportunities++;
  if(window.goal!=='practice')goalLimitedOpportunities++;
  if(!available.length)continue;
  const forecast=available.map(i=>({i,...moments(weights[i])}));
  let action=null;
  if(policy==='fixed_rule'&&segment%4===3)action={concept,kind:'practice',seconds:18};
  if(policy==='uncertainty_aware'&&window.boundary){
   const best=[...forecast].sort((a,b)=>b.variance-a.variance||a.mean-b.mean)[0];
   if(best.variance>.025||best.mean<.45)action={concept:best.i,kind:'practice',seconds:18};
  }
  if(policy==='day_one_target'&&window.boundary){
   const best=[...forecast].sort((a,b)=>(a.variance+(a.mean-target)**2)-(b.variance+(b.mean-target)**2))[0];
   action={concept:best.i,kind:'practice',seconds:18};
  }
  if(policy==='stopping'){
   const modeledCost=(scenario.modeledCostScale??scenario.costScale??1)*.0008;
   const chosen=forecast.map(f=>{
    const immediateGain=.12*(1-f.mean)*(.35+.65*f.mean)*2**(-2/6);
    const immediateCost=18*modeledCost+(window.boundary?.002:.018)*(scenario.modeledCostScale??scenario.costScale??1);
    // Waiting may supply incidental comprehension and a cheaper boundary. It
    // does not reveal latent knowledge or a future realised reward to the policy.
    const afterReading=clamp(f.mean+.025*(1-f.mean),0,1);
    const chanceToReturn=window.remaining>45?.9:.15;
    const waitValue=chanceToReturn*Math.max(0,.12*(1-afterReading)*(.35+.65*afterReading)*2**(-2/6)-18*modeledCost-.002*(scenario.modeledCostScale??scenario.costScale??1));
    return {...f,actValue:immediateGain-immediateCost,waitValue};
   }).sort((a,b)=>b.actValue-a.actValue);
   const best=chosen[0];
   if(best.actValue>0&&(window.boundary||best.actValue>best.waitValue))action={concept:best.i,kind:'practice',seconds:18,actValue:best.actValue,waitValue:best.waitValue};
  }
  if(window.goal!=='practice'||policy==='requested_help_only')action=null;
  if(action&&!available.includes(action.concept))action=null;
  if(action&&window.remaining<action.seconds+2)action=null;
  if(!action)continue;
  const i=action.concept,attempt=attemptCounts[i]++,actualCostScale=scenario.actualCostScale??scenario.costScale??1;
  const failedProvider=random('provider',segment,i)<(scenario.providerFailure??0);
  const deliveredPracticeSeconds=spend(failedProvider?4:action.seconds,'practice');
  const deliveredTransitionSeconds=spend(2,'transition');interventions++;
  const annoyance=(window.boundary?.002:.018)*actualCostScale;
  const timeCost=deliveredPracticeSeconds*.0008*actualCostScale;
  interruptionCost+=timeCost+annoyance;
  const actionLog={segment,concept:i,at:window.at,goal:window.goal,audioAvailable:window.audioAvailable,boundary:window.boundary,
   seconds:deliveredPracticeSeconds+deliveredTransitionSeconds,practiceSeconds:deliveredPracticeSeconds,transitionSeconds:deliveredTransitionSeconds,
   timeCost,timeCostRate:.0008*actualCostScale,annoyanceCost:annoyance,interruptionCost:timeCost+annoyance,
   actValue:action.actValue??null,waitValue:action.waitValue??null};
  if(failedProvider){logs.push({...actionLog,action:'provider-failure',observed:null,inference:null});continue;}
  const support=random('assistance',i,attempt)<(scenario.assistance??.15)?.5:0;
  if(support)assisted++;
  const supported=knowledge[i]+support*(1-knowledge[i]);
  const successProbability=.05+.9*supported;
  // Correlation truth is a simulator-only draw. Declared families below are
  // authored before outcomes, independent of which draws truly share noise.
  const correlated=random('correlation-selector',i,attempt)<(scenario.correlation??0);
  let y=random(correlated?'response-cluster':'response-independent',i,correlated?Math.floor(attempt/3):attempt)<successProbability?1:0;
  if(random('scorer',i,attempt)<(scenario.scorerFlip??0))y=1-y;
  const lost=random('missing',i,attempt)<(scenario.missing??.05);
  const knownSupport=random('support-known',i,attempt)<.9?support:null;
  if(lost){missing++;y=null;}else observed++;
  const priorWeights=[...weights[i]];
  const update=assimilateSimulatedObservation(weights[i],{outcome:y,knownAssistance:knownSupport,reliability:observationDesign.reliability,
   clusterId:`concept:${i}:family:${Math.floor(attempt/observationDesign.clusterSize)}`},admittedClusters);
  weights[i]=update.weights;
  const maxPosteriorChange=Math.max(...weights[i].map((w,index)=>Math.abs(w-priorWeights[index])));
  if(update.admitted)posteriorUpdates++;
  const teachingTarget=teachingTargetMode==='outside-goal'?'outside-goal':teachingTargetMode==='other-goal'?(i+3)%6:i;
  const taughtKnowledge=teachingTarget==='outside-goal'?outsideGoalKnowledge:knowledge[teachingTarget];
  const effect=.12*(scenario.effectScale??1)*(1-taughtKnowledge)*(.35+.65*taughtKnowledge);
  if(teachingTarget==='outside-goal')outsideGoalKnowledge=clamp(outsideGoalKnowledge+effect,0,1);
  else knowledge[teachingTarget]=clamp(taughtKnowledge+effect,0,1);
  logs.push({...actionLog,action:'practice',observed:y,assistance:knownSupport,
   inference:{admitted:update.admitted,exclusionReason:update.exclusionReason,clusterId:update.clusterId,maxPosteriorChange,
    reliability:observationDesign.reliability},
   simulatorTruth:{correlated,teachingTarget}});
  if(scenario.dropout&&random('dropout',segment)<Math.max(0,.035*interventions/traits.tolerance)*(1-mean(knowledge))){dropout=true;break;}
 }
 const retained=knowledge.map(q=>.05+(q-.05)*2**(-2/traits.halfLife));
 const unaidedProbability=retained.map(q=>.05+.9*q);
 const heldout=unaidedProbability.map((q,i)=>random('heldout-48h',i)<q?1:0);
 const predictions=weights.map(w=>.05+.9*(.05+(moments(w).mean-.05)*2**(-2/6)));
 const missingOutcome=!!scenario.dropout&&random('delayed-followup')<(dropout?.65:.08)+.2*(1-mean(retained));
 const learning=mean(knowledge)-mean(original),retention=mean(retained);
 return {learner,policy,scenario:scenario.id??'reference',budgetSeconds,elapsed,readingSeconds,helpSeconds,practiceSeconds,transitionSeconds,
  unspentSeconds:budgetSeconds-elapsed,readingSegments,requests,interventions,observed,missing,assisted,dropout,missingOutcome,
  candidateOpportunities,capabilityLimitedPracticeOpportunities,goalLimitedOpportunities,posteriorUpdates,
  outsideGoalLearning:outsideGoalKnowledge-originalOutsideGoal,
  before:mean(original),after:mean(knowledge),learning,retention,unaided48h:mean(heldout),expectedUnaided48h:mean(unaidedProbability),
  brier:mean(heldout.map((y,i)=>(predictions[i]-y)**2)),logLoss:mean(heldout.map((y,i)=>-(y*Math.log(predictions[i])+(1-y)*Math.log1p(-predictions[i])))),
  interruptionCost,normalizedInterruptionCost:interruptionCost/knowledge.length,netUtility:retention-interruptionCost/knowledge.length,seenConcepts:counts.filter(x=>x>0).length,logs};
}

export function runEvaluation({seed=SEED,learners=192,budgetSeconds=600,scenarios=SCENARIOS,policies=POLICIES}={}){
 if(!Number.isSafeInteger(learners)||learners<4||learners>2000||!Number.isSafeInteger(budgetSeconds)||budgetSeconds<60||budgetSeconds>3600)throw Error('Invalid evaluation bounds.');
 const cases=[],summaries=[],metrics=['retention','learning','unaided48h','expectedUnaided48h','brier','logLoss','interventions','elapsed','readingSeconds','helpSeconds','practiceSeconds','transitionSeconds','readingSegments','interruptionCost','netUtility','outsideGoalLearning'];
 for(const scenario of scenarios){
  const perPolicy={};
  for(const policy of policies){
   const rows=Array.from({length:learners},(_,learner)=>simulateCase({seed,learner,policy,scenario,budgetSeconds}));perPolicy[policy]=rows;cases.push(...rows);
   summaries.push({scenario:scenario.id,policy,metrics:Object.fromEntries(metrics.map(key=>[key,interval(rows.map(r=>r[key]))])),dropoutCount:rows.filter(r=>r.dropout).length,
    missingOutcomes:rows.filter(r=>r.missingOutcome).length,observedFollowupMean:rows.some(r=>!r.missingOutcome)?mean(rows.filter(r=>!r.missingOutcome).map(r=>r.unaided48h)):null});
  }
  for(const summary of summaries.filter(s=>s.scenario===scenario.id))if(perPolicy.requested_help_only)
   summary.pairedVsRequestedHelp=Object.fromEntries(['retention','netUtility','interventions','readingSegments'].map(key=>[key,interval(perPolicy[summary.policy].map((r,i)=>r[key]-perPolicy.requested_help_only[i][key]))]));
 }
 const sensitivity=[];
 for(const target of [.5,.65,.8])for(const scale of [.25,1,3]){
  const rows=Array.from({length:learners},(_,learner)=>simulateCase({seed,learner,policy:'day_one_target',scenario:{id:'sensitivity',halfLifeScale:scale},budgetSeconds,target}));
  sensitivity.push({target,halfLifeScale:scale,retention:interval(rows.map(r=>r.retention)),brier:interval(rows.map(r=>r.brier)),interventions:interval(rows.map(r=>r.interventions))});
 }
 const exact=exactExperiments();
 const observationRows=cases.flatMap(c=>c.logs.filter(row=>row.inference));
 const missingRows=observationRows.filter(row=>row.observed===null);
 const unknownSupportRows=observationRows.filter(row=>row.assistance===null);
 const repeatRows=observationRows.filter(row=>row.inference.exclusionReason==='declared-cluster-repeat');
 const unchanged=row=>row.inference.admitted===false&&row.inference.maxPosteriorChange===0;
 const evidenceAudit={missingRows:missingRows.length,unknownSupportRows:unknownSupportRows.length,
  declaredRepeatRows:repeatRows.length,admittedRows:observationRows.filter(row=>row.inference.admitted).length,
  measurement:'Max absolute difference across the full 31-point posterior vector, captured before and after each actual observation-update call. This does not assert that memory was unchanged.',
  observationDesign:'Cluster IDs are assigned by concept and authored attempt family before any outcome. Only the first valid known-support outcome per family is admitted; hidden correlation draws never enter that gate.'};
 const checks={finiteOracle:exact.fixedHistories.every(x=>x.maxNumericalError<1e-12),
  originalToy:Math.abs(exact.rootPattern.regret-.0625)<1e-12,
  timeAccounting:cases.every(r=>Math.abs(r.elapsed-r.readingSeconds-r.helpSeconds-r.practiceSeconds-r.transitionSeconds)<1e-8&&r.elapsed<=budgetSeconds),
  allCasesPresent:cases.length===learners*scenarios.length*policies.length,
  deliveredActionAccounting:cases.every(r=>Math.abs(sum(r.logs.map(x=>x.practiceSeconds))-r.practiceSeconds)<1e-8&&
   Math.abs(sum(r.logs.map(x=>x.transitionSeconds))+2*r.requests-r.transitionSeconds)<1e-8&&
   Math.abs(sum(r.logs.map(x=>x.interruptionCost))-r.interruptionCost)<1e-8&&
   r.logs.every(x=>Math.abs(x.timeCost-x.practiceSeconds*x.timeCostRate)<1e-12)),
  missingPosteriorUnchanged:missingRows.every(unchanged),
  unknownSupportPosteriorUnchanged:unknownSupportRows.every(unchanged),
  dependentPosteriorUnchanged:repeatRows.every(unchanged),
  oneLikelihoodPerDeclaredCluster:cases.every(r=>{const ids=r.logs.filter(x=>x.inference?.admitted).map(x=>x.inference.clusterId);return ids.length===new Set(ids).size;}),
  goalAndCapabilityGates:cases.every(r=>r.logs.every(x=>x.goal==='practice'&&(x.audioAvailable||x.concept%2===0)))};
 return {schemaVersion:2,version:VERSION,decisionModule:DECISION_ANALYSIS_VERSION,seed,learners,budgetSeconds,scenarios,policies,exact,summaries,sensitivity,checks,evidenceAudit,cases,
  utilityUnits:{retention:'Mean latent unaided availability across six goal concepts. The outside-goal concept is excluded.',
   interruptionCost:'Sum of per-concept probability-equivalent interruption costs: delivered practice seconds times an authored rate, plus an authored boundary/non-boundary annoyance cost. Failed delivery uses its actual four practice seconds; the two transition seconds consume the training budget but have no extra effort penalty.',
   netUtility:'Mean retention minus interruptionCost / 6. Stopping values use the same per-concept gain/cost scale before normalization.',modeledRetentionHalfLifeDays:6},
  limitations:[
   'All learners, media opportunities, scores, durations, intervention effects, forgetting and costs are synthetic assumptions.',
   'The stopping comparator is an experimental one-step planning rule, not the production support router or a solved infinite-horizon policy.',
   'The Day One comparator applies its authored challenge-target criterion to the common simulated candidate menu; it is not a full application replay.',
   'Policies have the same available training time and candidate content. Interventions consume time that could have been reading; dropout leaves unused time explicitly.',
   'Final held-out measurement is common to policies and outside the training budget. Its 48-hour delay is simulated, not a human elapsed observation.',
   'Full-population latent retention is observable only to the evaluator. The observed follow-up subset can be biased by informative dropout.',
   'The response estimator does not receive latent knowledge, the teaching target, true correlation draws, actual treatment efficacy or true forgetting rate. It uses an authored prior and declared likelihood/reliability; it does not propagate a learning transition after teaching.',
   'The correlated-scorer case supplies predeclared possible-dependence family IDs. Admission conservatively keeps the first valid outcome per family even when later responses happen to use independent noise. The simulator never tells the admission gate which individual responses actually shared noise.',
   'Goal-only and capability-only changes are separate scenarios. In the combined scenario, audio is lost at one-quarter of the budget and the goal changes at three-fifths, leaving a practice window where capability constraints matter.',
   'The goal change is a hard autonomy constraint on further practice. The reported retention score still evaluates the original six concepts; it is not a measured utility for immediate comprehension or for an entirely new goal.',
   'Within-goal misdirection teaches another equally rewarded concept and cannot demonstrate robustness to a wrong prerequisite. The separate irrelevant-prerequisite case teaches an outside-goal concept with zero assumed transfer to the six goal concepts; its improvement is reported separately and receives no goal reward.',
   'Same-history finite enumeration checks correctness under supplied hypotheses, not empirical identifiability or universal validation of the hierarchical sampler.',
   'Normal paired intervals describe Monte Carlo variation across this simulated population, not uncertainty about the assumed scientific model.',
    'Prediction quality, information gain, retention, reading coverage and burden are separate outcomes; authored net utility depends on its conversion weights. Sum of per-concept costs is divided by six before subtracting from mean retention.',
  ]};
}
function render(report){
 const lines=['# Nabu: Days Two and Three reproducible evaluation','',`Version: ${report.version}. Seed: ${report.seed}. ${report.learners} synthetic learners per scenario, ${report.budgetSeconds} available training seconds per policy.`,'',
 '## Scope','',...report.limitations.map(x=>'- '+x),'','## Exact diagnostic and joint-state checks','',
 `The root/pattern toy reproduces compound accuracy ${report.exact.rootPattern.prediction.exact.toFixed(4)}, informed net ${report.exact.rootPattern.informedNet.toFixed(4)}, mixed-prior net ${report.exact.rootPattern.mergedNet.toFixed(4)}, and value of perfect type information ${report.exact.rootPattern.regret.toFixed(4)}. This is not observed regret from the factorized-posterior comparison below.`,
 'The noisy diagnostic has an explicit 10% inconclusive branch and 80% posterior type probability on its informative branches. Higher cost reverses whether it is selected. Information can increase even when no action changes.','',
 `In the separate stopping toy, acting now is worth ${report.exact.stopping.actNow.toFixed(4)}; waiting with an informative signal before the editable choice is worth ${report.exact.stopping.waitWithUsefulSignalBeforeChoice.toFixed(4)}. A signal arriving after that choice reduces waiting to ${report.exact.stopping.waitWithoutSignalBeforeChoice.toFixed(4)}. Lowering the current cost makes acting now worth ${report.exact.stopping.actNowLowCost.toFixed(4)}. Both changes reverse the decision under the declared, invented numbers. The signal has no teaching effect.`, '',
 '| Fixed history | Exact error | Factorized TV | Joint prediction error | Action differs | Decision regret |','|---|---:|---:|---:|---|---:|',
 ...report.exact.fixedHistories.map(x=>`| ${x.id} | ${x.maxNumericalError.toExponential(1)} | ${x.posteriorTotalVariation.toFixed(4)} | ${Math.abs(x.exactPrediction-x.factorizedPrediction).toFixed(4)} | ${x.actionDisagreement} | ${Math.max(0,x.declaredDecisionRegret).toFixed(4)} |`),'',
 `${report.exact.fixedHistories.filter(x=>x.actionDisagreement).length} of ${report.exact.fixedHistories.length} same-history cases change the selected action. Predictive differences alone do not establish a policy benefit.`, '',
 '## Matched-time policy results','', '| Scenario | Policy | 48h latent retention | Interventions | Reading seconds | Net utility |','|---|---|---:|---:|---:|---:|',
 ...report.summaries.map(s=>`| ${s.scenario} | ${s.policy} | ${s.metrics.retention.mean.toFixed(4)} | ${s.metrics.interventions.mean.toFixed(2)} | ${s.metrics.readingSeconds.mean.toFixed(1)} | ${s.metrics.netUtility.mean.toFixed(4)} |`),'',
 '## Observation and cost audit','',
 `${report.evidenceAudit.missingRows} missing outcomes, ${report.evidenceAudit.unknownSupportRows} outcomes with unknown assistance (possibly overlapping with missingness), and ${report.evidenceAudit.declaredRepeatRows} declared-family repeats were checked against their actual full posterior vectors. Missing and excluded rows leave the posterior unchanged; the simulated teaching effect can still change latent memory.`,
 report.evidenceAudit.observationDesign,'',
 'Each attempted delivery records actual practice/transition seconds, time-derived effort cost, annoyance cost, context, observable admission metadata and separately labeled simulator truth. Failed provider attempts consume four practice seconds plus two transition seconds; their effort charge uses four seconds. No cost coefficient is empirically calibrated.','',
 '## Reproduction','', '`node tools/evaluate_days23.mjs --output docs/days23-evaluation`','', '`python3 tools/plot_days23.py docs/days23-evaluation`','',
 `Checks: ${JSON.stringify(report.checks)}. results.json includes fixed histories, posterior values, explicit missingness summaries, paired intervals and parameter sensitivity. cases.jsonl.gz contains all learner-level rows and event logs; its SHA-256 is recorded in results.json.`,''];return lines.join('\n');
}
async function main(){const args=process.argv.slice(2);const get=(k,d)=>{const i=args.indexOf(k);return i<0?d:args[i+1];};
 const output=resolve(get('--output','docs/days23-evaluation'));const report=runEvaluation({seed:Number(get('--seed',SEED)),learners:Number(get('--learners',192)),budgetSeconds:Number(get('--budget',600))});
 await mkdir(output,{recursive:true});
 const casesBytes=gzipSync(report.cases.map(row=>JSON.stringify(row)).join('\n')+'\n');
 await writeFile(resolve(output,'cases.jsonl.gz'),casesBytes);
 const {cases,...summary}=report;
 summary.casesFile={path:'cases.jsonl.gz',rows:cases.length,sha256:createHash('sha256').update(casesBytes).digest('hex'),compression:'gzip',encoding:'UTF-8 JSON Lines'};
 await writeFile(resolve(output,'results.json'),JSON.stringify(summary,null,2)+'\n');
 await writeFile(resolve(output,'README.md'),render(report));
 const header=['scenario','policy','retention','interventions','readingSeconds','netUtility','brier'];
 const csv=[header.join(','),...report.summaries.map(s=>header.map(k=>s[k]??s.metrics[k].mean).join(','))].join('\n')+'\n';await writeFile(resolve(output,'summary.csv'),csv);
 console.log(JSON.stringify({output,seed:report.seed,learners:report.learners,scenarioCount:report.scenarios.length,cases:report.cases.length,checks:report.checks}));
 if(!Object.values(report.checks).every(Boolean))process.exitCode=1;}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
