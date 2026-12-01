/** Versioned, bounded research planning. Priority is an authored scheduling
 * score; it is never reported as a measured learning effect. */
import { finiteDecision } from './nabu-decision-analysis.js';

export const RESEARCH_POLICY_VERSION = 'graph-belief-planner-v1';
const finite = (x, label, min=0, max=Infinity) => {
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max)
    throw new TypeError(`Invalid ${label}.`);
  return x;
};
const stable = (a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const copy = x => structuredClone(x);

export function sessionTime(permissions = {}, burden = {}) {
  const limit = finite(permissions.maxSecondsPerSession ?? 90, 'session budget', 0, 36000);
  const spent = finite(burden.estimatedSeconds ?? 0, 'spent time', 0, 1e9);
  return {spent, remaining: Math.max(0, limit - spent)};
}

/** Candidates are generated from the versioned graph/ladder, never free-form
 * client promises of teaching utility. The server supplies authority/currentness. */
export function planInterventions({candidates, context={}, permissions={}, burden={}, policy='v2'}) {
  if (!['v1','v2','myopic'].includes(policy)) throw new TypeError('Unknown research policy.');
  if (!Array.isArray(candidates) || candidates.length > 64) throw new RangeError('Candidate bound exceeded.');
  const remaining = context.timeBudgetSeconds ?? null;
  if (remaining !== null) finite(remaining,'time budget',0,14400);
  const session = sessionTime(permissions, burden);
  const maxCount = finite(permissions.maxPerSession ?? 3,'session count',0,100);
  const count = finite(burden.deliveredCount ?? 0,'delivered count',0,1e9);
  const requested = context.requested === true;
  const budget = requested ? remaining : Math.min(remaining ?? Infinity, session.remaining);
  const blockers = [];
  if (context.sourceCurrent === false) blockers.push('source-revised');
  if (context.positionCurrent === false) blockers.push('source-position-changed');
  if (context.goalCurrent === false) blockers.push('goal-changed');
  if (context.goalAllowsSource === false) blockers.push('goal-excludes-source-language');
  if (context.implementationCurrent === false) blockers.push('implementation-changed');
  if (context.authorityCurrent === false) blockers.push('authority-revoked');
  if (!requested && permissions.unsolicitedEnabled !== true) blockers.push('unsolicited-not-permitted');
  if (!requested && context.boundary !== true) blockers.push('not-a-natural-boundary');
  if (!requested && context.busy === true) blockers.push('learner-busy');
  if (!requested && count >= maxCount) blockers.push('session-count-ceiling');
  if (!requested && context.minimumGapSatisfied === false) blockers.push('minimum-gap');
  if (context.cancelled === true) blockers.push('learner-cancelled');
  if (context.expired === true) blockers.push('preparation-expired');
  if (context.ready === false) blockers.push('preparation-not-ready');
  const ids = new Set();
  const evaluated = candidates.map((raw,index) => {
    if (!raw || typeof raw.id !== 'string' || !raw.id || raw.id.length>200 || ids.has(raw.id))
      throw new TypeError('Unique candidate identities required.');
    ids.add(raw.id);
    if (!['exercise-bundle','requested-support','rehearsal'].includes(raw.action)) throw new TypeError('Invalid candidate action.');
    const duration = finite(raw.durationSeconds,'duration',0,14400);
    const bundle = finite(raw.bundlePriority ?? 0,'bundle priority',0,1e6);
    const goal = finite(raw.goalPriority ?? 0,'goal priority',0,1e6);
    const uncertainty = finite(raw.uncertaintyPriority ?? 0,'uncertainty priority',0,1e6);
    const risk = finite(raw.unsupportedRisk ?? 0,'unsupported risk',0,1);
    const reasons = [...blockers, ...(raw.rejectedReasons ?? [])];
    if (!Array.isArray(raw.rejectedReasons ?? []) || (raw.rejectedReasons ?? []).some(x=>typeof x!=='string'))
      throw new TypeError('Invalid rejection reasons.');
    if (raw.eligible === false) reasons.push('candidate-ineligible');
    if (budget !== null && duration > budget) reasons.push('time-ceiling');
    if (!requested && raw.action === 'requested-support') reasons.push('support-requires-request');
    if (context.requestedAction === 'support' && raw.action !== 'requested-support') reasons.push('explicit-help-request');
    if (context.requestedAction === 'practice' && raw.action === 'requested-support') reasons.push('explicit-practice-request');
    if (context.practiceAllowed === false && raw.action !== 'requested-support') reasons.push('goal-excludes-practice');
    const units = {
      bundleRanking: bundle,
      goalRelevance: policy === 'v2' ? goal : 0,
      uncertainty: policy === 'v2' ? uncertainty : 0,
      timeCost: duration * .005,
      interruptionCost: requested ? 0 : .10,
      unsupportedRiskCost: risk * 2,
    };
    const priority = units.bundleRanking+units.goalRelevance+units.uncertainty-units.timeCost-units.interruptionCost-units.unsupportedRiskCost;
    return {...copy(raw),ordinal:index,eligible:reasons.length===0,rejectedReasons:[...new Set(reasons)],
      durationSeconds:duration,priority,objectiveTerms:units};
  });
  const valid = evaluated.filter(c=>c.eligible);
  const ordered = valid.sort((a,b)=>policy==='v1' ? a.ordinal-b.ordinal : b.priority-a.priority||stable(a,b));
  const preferred = ordered[0];
  const selected = preferred && (requested || preferred.priority>0)
    ? {candidateId:preferred.id,action:preferred.action,itemIds:preferred.itemIds??[],estimatedSeconds:preferred.durationSeconds,
       reasonCodes:[requested?'learner-request':'positive-authored-priority']}
    : {candidateId:'continue',action:'no-intervention',itemIds:[],estimatedSeconds:0,
       reasonCodes:blockers.length?[...new Set(blockers)]:['no-eligible-positive-priority']};
  return {schemaVersion:1,policyVersion:RESEARCH_POLICY_VERSION,policy,selected,candidates:evaluated,
    noIntervention:{id:'continue',durationSeconds:0,priority:0,alwaysAvailable:true},
    constraints:{requested,timeBudgetSeconds:remaining,effectiveSeconds:Number.isFinite(budget)?budget:null,
      sessionSecondsSpent:session.spent,sessionCount:count,blockers},
    objective:{kind:'authored-priority-surrogate',units:'priority units',
      timeWeight:.005,interruptionWeight:.10,unsupportedRiskWeight:2,
      delayedUnaidedGain:null,transferGain:null,causalValueIdentified:false,
      note:'The bundle score already includes the ladder terms recorded on its candidate. Separate goal and uncertainty bonuses, when supplied, must not duplicate those terms. Priority is not an estimated learning effect.'}};
}

/** Exact finite diagnostic stopping, conditional on supplied utility/likelihoods.
 * Observation outcomes update information only; they do not silently teach.
 * A horizon of 3 means at most three further probes, with terminal choice after
 * any step. No-intervention must be an explicit terminal action. */
export function finiteStoppingPolicy({weights,actions,probes=[],horizon=3,timeBudgetSeconds=60,maxWork=10000}) {
  if (!Number.isSafeInteger(horizon)||horizon<0||horizon>3) throw new RangeError('Horizon must be zero to three.');
  if (!Number.isSafeInteger(maxWork)||maxWork<1||maxWork>100000) throw new RangeError('Invalid work bound.');
  finite(timeBudgetSeconds,'diagnostic budget',0,14400);
  if (!Array.isArray(probes)||probes.length>8) throw new RangeError('Probe bound exceeded.');
  if(new Set(probes.map(p=>p.id)).size!==probes.length)throw new TypeError('Unique probe IDs required.');
  if (!Array.isArray(actions)||!actions.some(a=>a.id==='continue')) throw new TypeError('An explicit continue action is required.');
  actions.forEach(a=>finite(a.durationSeconds??0,'terminal duration',0,14400));
  if(actions.find(a=>a.id==='continue').durationSeconds>0)throw new TypeError('Continue must take zero additional seconds.');
  let work=0;
  const recurse=(belief,depth,remaining,used)=>{
    if(++work>maxWork) throw new RangeError('Exact stopping work bound exceeded.');
    const feasible=actions.filter(a=>(a.durationSeconds??0)<=remaining);
    const base=finiteDecision({weights:belief,actions:feasible});
    let best={kind:'terminal',id:base.terminal.id,value:base.terminal.value};
    const choices=[];
    if(depth>0) for(const probe of probes){
      if(!probe||typeof probe.id!=='string') throw new TypeError('Probe identity required.');
      const seconds=finite(probe.durationSeconds,'probe seconds',0.001,14400);
      if(used.has(probe.id)||seconds>remaining) continue;
      const direct=finiteDecision({weights:belief,actions:feasible,diagnostic:probe});
      const cost=finite(probe.cost??0,'probe cost');
      const nextUsed=new Set([...used,probe.id]);
      const branches=direct.diagnostic.branches.map(branch=>{
        if(branch.probability===0) return {...branch,continuation:null};
        return {...branch,continuation:recurse(branch.posterior,depth-1,remaining-seconds,nextUsed).selected};
      });
      const value=branches.reduce((s,b)=>s+b.probability*(b.continuation?.value??0),0)-cost;
      choices.push({id:probe.id,value,durationSeconds:seconds,branches,
        informationGainBits:direct.diagnostic.informationGainBits});
      if(value>best.value+1e-12) best={kind:'diagnostic',id:probe.id,value};
    }
    return {selected:best,terminal:base.terminal,choices};
  };
  const result=recurse(weights,horizon,timeBudgetSeconds,new Set());
  return {...result,policyVersion:RESEARCH_POLICY_VERSION,method:'exact-finite-diagnostic-stopping',horizon,work,
    utilityUnits:'caller-supplied common utility',learningTransition:'identity',timeBudgetScope:'diagnostics-and-terminal-action',
    assumptions:['Utility and likelihood tables are supplied, not identified from interaction logs.',
      'Each diagnostic is used at most once; outcomes are conditionally independent given the supplied state.',
      'This finite reference is a diagnostic policy, not a proof of optimal teaching.']};
}
