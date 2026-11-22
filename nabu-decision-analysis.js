/** Bounded decision analysis for the Circuit.
 * Exact finite calculations are conditional on explicitly supplied hypotheses.
 * The live repair selector uses recorded conditions, not invented causal gains.
 */
export const DECISION_ANALYSIS_VERSION = 'bounded-support-decision-v3';
const copy = value => structuredClone(value);
const finite = (x, name) => {
  if (!Number.isFinite(x)) throw new TypeError(`${name} must be finite.`);
  return x;
};
function probabilities(values, name, count = null) {
  if (!Array.isArray(values) || !values.length || values.length > 256 ||
      count !== null && values.length !== count ||
      values.some(x => !Number.isFinite(x) || x < 0 || x > 1))
    throw new TypeError(`Invalid ${name}.`);
  return values;
}
function normalize(values) {
  const sum = values.reduce((a,b) => a+b,0);
  if (!Number.isFinite(sum) || sum <= 0) throw new RangeError('Observation has zero probability under every hypothesis.');
  return values.map(x => x/sum);
}
const average = (weights, values) => weights.reduce((sum,w,i) => sum+w*values[i],0);
const entropy = weights => -weights.reduce((sum,w) => sum+(w>0?w*Math.log2(w):0),0);

/** Each row supplies a likelihood once. Missing/unknown-support/dependent rows
 * remain in the audit but cannot silently become independent successes. */
export function fitFiniteJoint({prior,observations=[]}) {
  let weights = normalize(probabilities(prior,'prior'));
  if (!Array.isArray(observations) || observations.length > 8000) throw new RangeError('Observation bound exceeded.');
  const seen = new Map(), included = [], excluded = [];
  for (const row of observations) {
    if (!row || typeof row.eventId !== 'string' || !row.eventId) throw new TypeError('Event identity required.');
    const representation = JSON.stringify(row);
    if (seen.has(row.eventId)) {
      if (seen.get(row.eventId) !== representation) throw new Error('Conflicting event identity.');
      continue;
    }
    seen.set(row.eventId,representation);
    const reason = row.outcome === null || row.outcome === undefined ? 'missing-outcome'
      : row.assistanceKnown !== true ? 'assistance-unknown'
      : row.independent !== true ? 'dependent-response-without-joint-likelihood' : null;
    if (reason) { excluded.push({eventId:row.eventId,reason}); continue; }
    if (![0,1].includes(row.outcome)) throw new TypeError('Finite reference expects an explicitly binary outcome.');
    const likelihood = probabilities(row.successByState,'success likelihood',weights.length);
    const reliability = row.reliability ?? 1;
    if (!Number.isFinite(reliability) || reliability < 0 || reliability > 1) throw new TypeError('Invalid scoring reliability.');
    const before = weights;
    weights = normalize(before.map((w,i) => w*(reliability*(row.outcome ? likelihood[i] : 1-likelihood[i])+(1-reliability)*.5)));
    included.push(row.eventId);
  }
  return {version:DECISION_ANALYSIS_VERSION,method:'exact-finite-hypothesis-update',weights,
    includedEventIds:included,excluded,entropyBits:entropy(weights),causalLearningGain:null,
    assumptions:['Likelihoods and latent hypotheses are supplied, not identified by this routine.',
      'Included rows are conditionally independent given the supplied state.',
      'Scorer uncertainty mixes a binary likelihood with an uninformative outcome.']};
}

/** Optimal terminal choice and one diagnostic under a declared finite model.
 * Utility, action cost, and diagnostic cost must already have common units.
 * Information in bits is returned separately and never added to utility. */
export function finiteDecision({weights:raw,actions,diagnostic=null}) {
  const weights=normalize(probabilities(raw,'weights'));
  if (!Array.isArray(actions) || !actions.length || actions.length>64) throw new RangeError('One to 64 terminal actions required.');
  const ids=new Set();
  const prepared=actions.map(action => {
    if (!action || typeof action.id!=='string' || !action.id || ids.has(action.id)) throw new TypeError('Unique action IDs required.');
    ids.add(action.id);
    if (!Array.isArray(action.utilityByState) || action.utilityByState.length!==weights.length) throw new TypeError('Utility dimension mismatch.');
    action.utilityByState.forEach(x=>finite(x,'Utility'));
    const cost=finite(action.cost??0,'Cost');
    if(cost<0)throw new RangeError('Cost cannot be negative.');
    return {...action,cost};
  });
  const bestAt=posterior => prepared.map(a=>({id:a.id,value:average(posterior,a.utilityByState)-a.cost}))
    .sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id))[0];
  const terminal=bestAt(weights);
  if(!diagnostic)return {terminal,selected:{kind:'terminal',...terminal},diagnostic:null};
  const cost=finite(diagnostic.cost??0,'Diagnostic cost');
  if(cost<0)throw new RangeError('Diagnostic cost cannot be negative.');
  if(!Array.isArray(diagnostic.outcomes)||!diagnostic.outcomes.length||diagnostic.outcomes.length>16)throw new RangeError('Invalid diagnostic outcomes.');
  const outcomeIds=new Set();
  for(const outcome of diagnostic.outcomes){
    if(typeof outcome.id!=='string'||!outcome.id||outcomeIds.has(outcome.id))throw new TypeError('Unique outcome IDs required.');
    outcomeIds.add(outcome.id);probabilities(outcome.likelihoodByState,'Diagnostic likelihood',weights.length);
  }
  for(let i=0;i<weights.length;i++)if(Math.abs(diagnostic.outcomes.reduce((n,o)=>n+o.likelihoodByState[i],0)-1)>1e-10)
    throw new RangeError('Diagnostic outcome likelihoods must sum to one per hypothesis.');
  const branches=diagnostic.outcomes.map(outcome=>{
    const mass=average(weights,outcome.likelihoodByState);
    if(mass===0)return {id:outcome.id,probability:0,posterior:null,selected:null};
    const posterior=weights.map((w,i)=>w*outcome.likelihoodByState[i]/mass);
    return {id:outcome.id,probability:mass,posterior,selected:bestAt(posterior)};
  });
  const valueBeforeCost=branches.reduce((n,b)=>n+b.probability*(b.selected?.value??0),0);
  const informationGainBits=Math.max(0,entropy(weights)-branches.reduce((n,b)=>n+b.probability*(b.posterior?entropy(b.posterior):0),0));
  const netValue=valueBeforeCost-cost;
  return {terminal,selected:netValue>terminal.value+1e-12?{kind:'diagnostic',id:diagnostic.id,value:netValue}:{kind:'terminal',...terminal},
    diagnostic:{id:diagnostic.id,cost,branches,valueBeforeCost,expectedValueOfSampleInformation:valueBeforeCost-terminal.value,
      netImprovement:netValue-terminal.value,informationGainBits,learningGain:null}};
}

export function jointProductComparison({weights:raw,states,dimensions}) {
  const weights=normalize(probabilities(raw,'weights'));
  if(!Array.isArray(states)||states.length!==weights.length||!Array.isArray(dimensions)||!dimensions.length)throw new TypeError('State dimensions required.');
  for(const state of states)for(const key of dimensions)probabilities([state[key]],'State probability');
  const exact=average(weights,states.map(s=>dimensions.reduce((p,key)=>p*s[key],1)));
  const marginalMeans=Object.fromEntries(dimensions.map(key=>[key,average(weights,states.map(s=>s[key]))]));
  const factorized=dimensions.reduce((p,key)=>p*marginalMeans[key],1);
  return {exact,factorized,absoluteError:Math.abs(exact-factorized),marginalMeans,
    meaning:'Product response assumption is conditional on a state. Product of marginal means additionally discards posterior dependence.'};
}

function rowDirection(row) {
  const task=row.task||{};
  return task.responseModality==='speech'?'speaking'
    : ['form-recall','contextual-production'].includes(task.type)?'writing'
    : task.inputModality==='auditory'?'listening':'reading';
}
const knownEqual=(a,b)=>typeof a==='string'&&a.length>0&&a===b;
const sameRef=(a,b)=>knownEqual(a?.id,b?.id)&&Number.isSafeInteger(a?.version)&&a.version>0&&a.version===b?.version;
function sameTargets(a,b) {
  if(!Array.isArray(a)||!a.length||!Array.isArray(b)||!b.length||
    [...a,...b].some(x=>typeof x!=='string'||!x))return false;
  return JSON.stringify([...new Set(a)].sort())===JSON.stringify([...new Set(b)].sort());
}
function samePopulationAndTargets(a,b) {
  return sameTargets(a.targetIds,a.task?.targetIds)&&sameTargets(b.targetIds,b.task?.targetIds)&&
    sameTargets(a.targetIds,b.targetIds)&&knownEqual(a.task?.language,b.task?.language)&&
    knownEqual(a.task?.condition?.variety,b.task?.condition?.variety);
}
function taskCues(row,crossInput) {
  // A written stimulus is deliberately replaced by audio in a modality pair.
  // Other displayed task cues must match. Unknown support recording is not a match.
  if(!Array.isArray(row.task?.supports)||!Array.isArray(row.supportSnapshot))return null;
  const cues=row.task.supports.filter(s=>s.role==='task'&&!(crossInput&&s.type==='transcript'));
  const values=[];
  for(const cue of cues){
    const observed=row.supportSnapshot.find(s=>s.id===cue.id&&s.type===cue.type&&s.role==='task');
    if(!observed)return null;
    values.push([cue.id,cue.type,cue.visibility,cue.text??null,observed.visibility,
      Number.isFinite(observed.availableAt),Number.isFinite(observed.openedAt),Number.isFinite(observed.usedAt)]);
  }
  return JSON.stringify(values.sort((a,b)=>a[0].localeCompare(b[0])));
}
function matchedConditions(a,b,{crossInput=false}={}) {
  const left=a.task,right=b.task;
  if(!samePopulationAndTargets(a,b)||!sameRef(a.mediaRef,b.mediaRef)||
    !sameRef(left?.mediaRef,right?.mediaRef)||!sameRef(a.mediaRef,left?.mediaRef)||
    !knownEqual(left?.source,right?.source)||!knownEqual(left?.sourceContext,right?.sourceContext)||
    !knownEqual(left?.type,right?.type)||!knownEqual(left?.responseModality,right?.responseModality)||
    !knownEqual(left?.prompt,right?.prompt)||!knownEqual(left?.scoring,right?.scoring)||
    JSON.stringify(left.options??null)!==JSON.stringify(right.options??null)||left.correctChoice!==right.correctChoice||
    JSON.stringify(left.rubric??null)!==JSON.stringify(right.rubric??null))return false;
  for(const key of ['level','scopeId','itemId','contextId'])
    if(!knownEqual(left.condition?.[key],right.condition?.[key]))return false;
  if(crossInput){
    if(left.inputModality!=='written'||right.inputModality!=='auditory')return false;
  }else if(!sameRef(a.taskRef,b.taskRef)||!sameRef(a.appliedAnalysisRef,b.appliedAnalysisRef)||!knownEqual(left.inputModality,right.inputModality)||
    !knownEqual(left.condition?.speakerId,right.condition?.speakerId))return false;
  const leftCues=taskCues(a,crossInput),rightCues=taskCues(b,crossInput);
  return leftCues!==null&&leftCues===rightCues;
}
function helpMatches(candidate,row) {
  const scope=candidate.delivery?.evidenceContext;
  // A shared target alone is insufficient: the delivered support must belong
  // to the actual failed authored task/version and its source conditions.
  if(!scope||!sameRef(candidate.delivery?.taskRef,row.taskRef)||
    !sameTargets(scope.targetIds,row.targetIds)||!knownEqual(scope.language,row.task?.language)||
    !sameRef(scope.mediaRef,row.mediaRef))return false;
  return ['level','scopeId','itemId','contextId','variety'].every(key=>knownEqual(scope.condition?.[key],row.task?.condition?.[key]));
}
function extraSupports(candidate) {
  return (candidate.delivery?.supports||[]).filter(s=>s.role==='extra'&&typeof s.id==='string'&&typeof s.type==='string');
}
function supportFor(candidate,preferred,matching=null) {
  const supports=extraSupports(candidate).filter(s=>!matching||matching.some(m=>m.id===s.id&&m.type===s.type));
  const support=preferred.flatMap(type=>supports.filter(x=>x.type===type||x.id===type))[0]||supports[0];
  return support?{supportId:support.id,supportType:support.type}:null;
}
function recordedHelp(row) {
  if(!Array.isArray(row.condition?.extraSupports)||!Array.isArray(row.supportSnapshot))return [];
  return row.condition.extraSupports.filter(s=>row.task?.supports?.some(t=>t.id===s.id&&t.type===s.type&&t.role==='extra')&&
    row.supportSnapshot.some(t=>t.id===s.id&&t.type===s.type&&t.role==='extra'&&
      (t.visibility==='visible'||Number.isFinite(t.openedAt)||Number.isFinite(t.usedAt))));
}
function bridgeMatches(candidate,row) {
  const scope=candidate.delivery?.evidenceContext;
  return scope&&knownEqual(scope.language,row.task?.language)&&knownEqual(scope.variety,row.task?.condition?.variety)&&
    sameTargets(scope.targetIds,row.targetIds)&&scope.taskRefs?.some(ref=>sameRef(ref,row.taskRef));
}

/** Live, conservative one-step support routing. No invented teaching efficacy.
 * Returns only an already eligible, deliverable candidate; never changes data. */
export function chooseAdaptiveAction({candidates,rows=[],context={},now}) {
  if(!Array.isArray(candidates)||candidates.length>500||!Array.isArray(rows)||rows.length>8000)throw new RangeError('Decision work bound exceeded.');
  finite(now,'Decision time');
  const audit={version:DECISION_ANALYSIS_VERSION,kind:'bounded-observed-support-routing',horizon:'one-delivered-action',
    calibrated:false,learningGain:null,retentionGain:null,candidateId:null,selectedCandidateId:null,
    reasonCodes:[],evidenceEventIds:[],assistancePlan:null,
    objective:'Offer usable help after observed difficulty while respecting explicit goals, capabilities and time.',
    assumptions:['Repair/bridge thresholds and durations are authored rules, not measured treatment effects.',
      'Recorded support and modality conditions are preserved; they do not uniquely identify a psychological cause.',
      'A contrast requires matched targets, language/variety, versioned source, task demand and recorded task cues; missing metadata is not a match.']};
  const finish=(candidate,reason,evidence,plan=null)=>({...audit,candidateId:candidate?.id??null,selectedCandidateId:candidate?.id??null,
    reasonCodes:[reason],evidenceEventIds:[...new Set(evidence.map(r=>r.eventId).filter(Boolean))],assistancePlan:plan,
    estimatedSeconds:candidate?.estimatedSeconds??0,costUnits:'seconds',costStatus:'authored-duration-estimate'});
  if(context.requestedAction)return finish(null,'explicit-request-preserved',[]);
  if(!context.requested)return finish(null,'unsolicited-policy-preserved',[]);
  if(context.goalMode!=='practice')return finish(null,'immediate-understanding-goal-preserved',[]);
  const budgets=[context.helpSecondsRemaining,context.timeBudgetSeconds].filter(value=>value!=null);
  if(budgets.some(value=>!Number.isFinite(value)||value<0))throw new TypeError('Invalid remaining time budget.');
  const seconds=budgets.length?Math.min(...budgets):null;
  const eligible=candidates.filter(c=>c.eligible&&c.delivery!==false&&
    Number.isFinite(c.estimatedSeconds)&&c.estimatedSeconds>=0&&(seconds===null||c.estimatedSeconds<=seconds));
  const relevant=rows.filter(r=>r.task&&r.admitted&&Number.isFinite(r.at)&&r.at<=now&&
    Number.isFinite(r.scoring?.score)&&r.scoring.score>=0&&r.scoring.score<=1)
    .sort((a,b)=>a.at-b.at||String(a.eventId).localeCompare(String(b.eventId)));
  const independent=relevant.filter(r=>r.independent===true&&Array.isArray(r.condition?.extra)&&r.condition.extra.length===0);
  const recent=independent.slice(-6);
  const selectedDirections=Array.isArray(context.directions)?context.directions:null;
  const relevantRecent=recent.filter(r=>!selectedDirections||selectedDirections.includes(rowDirection(r)));
  const latest=relevantRecent.at(-1);
  if(!latest||latest.scoring.score===1)return finish(null,'no-current-unaided-repair-evidence',[]);
  if(now-latest.at>7*86400000)return finish(null,'old-difficulty-needs-fresh-evidence',[latest]);
  const direction=rowDirection(latest), failures=relevantRecent.filter(r=>r.scoring.score<1&&now-r.at<=7*86400000&&samePopulationAndTargets(r,latest));
  const bridge=eligible.find(c=>c.action==='bridge'&&c.delivery?.kind==='bridge'&&bridgeMatches(c,latest));
  const bridgeFailures=bridge?failures.filter(r=>bridgeMatches(bridge,r)):[];
  if(context.boundary&&bridge&&bridgeFailures.length>=3&&new Set(bridgeFailures.map(r=>r.task.condition?.contextId)).size>=2)
    return finish(bridge,'bridge-after-repeated-observed-difficulty',bridgeFailures,{kind:'bridge',causalGain:null});
  const executableHelp=c=>c.delivery?.kind==='contextual-help'&&helpMatches(c,latest)&&extraSupports(c).length>0;
  const help=eligible.find(c=>c.action==='explain'&&executableHelp(c))||eligible.find(c=>c.action==='hint'&&executableHelp(c));
  if(!help)return finish(null,seconds!==null?'no-executable-repair-within-time':'no-executable-repair',failures);
  const preferred=direction==='listening'?['transcript','replay','translation']:direction==='writing'?['hint','translation','example','earlier-answer']:['translation','paraphrase','hint','example'];
  const earlier=r=>r.at<latest.at&&now-r.at<=7*86400000;
  const independentReading=recent.filter(r=>earlier(r)&&rowDirection(r)==='reading'&&r.scoring.score===1&&matchedConditions(r,latest,{crossInput:true}));
  const successWithHelp=relevant.filter(r=>earlier(r)&&r.condition?.extra?.length>0&&r.scoring.score===1&&
    rowDirection(r)===direction&&matchedConditions(r,latest)&&supportFor(help,preferred,recordedHelp(r)));
  const reason=direction==='listening'&&independentReading.length?'audio-written-contrast-repair'
    :successWithHelp.length?'support-dependent-success-repair':'help-after-unaided-difficulty';
  const contrastRows=reason==='audio-written-contrast-repair'?independentReading.slice(-2):reason==='support-dependent-success-repair'?successWithHelp.slice(-2):[];
  const support=supportFor(help,preferred,reason==='support-dependent-success-repair'?recordedHelp(successWithHelp.at(-1)):null);
  return finish(help,reason,[latest,...contrastRows],
    {kind:'contextual-help',direction,...support,observedContrast:reason,
      explanation:reason==='audio-written-contrast-repair'?'An earlier matched written check was correct; the recent listening check was difficult. These observations do not establish why.'
        :reason==='support-dependent-success-repair'?'An earlier matched answer was correct with recorded help; the recent answer without recorded help was difficult. That does not establish what caused the difference.'
        :'Your recent check was difficult. This help is for that check; other answers may have different targets or conditions.',
      inferredCause:null,learningGain:null});
}
