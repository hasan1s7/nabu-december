/**
 * Bounded multi-node session planning over explicit item loadings. This module
 * consumes a posterior; it never invents evidence or updates constituent skill.
 */
import {validateGraph, inferenceProjection} from './nabu-research-graph.js';

export const RESEARCH_LADDER_VERSION='research-multi-node-ladder-v1';
export const LADDER_PROPERTIES=Object.freeze({
  encountered:'A recorded encounter with this source; no success score.',
  supportedRecognition:'A response with recorded help in a recognition task; not an independent capability certificate.',
  unaidedRecognition:'An explicitly unaided recognition response on an identified item.',
  contextualRecall:'An explicitly unaided recall response in its recorded context.',
  production:'An explicitly unaided production response under the recorded rubric.',
  transfer:'A check in an explicitly different authored context; transfer beyond that task remains unestablished.',
  retention:'A check after actual recorded elapsed time; exposure and simulated future time are not delayed outcomes.',
});
const MODALITIES=['recognition','recall','production'];
const FAMILIES=['supported-interpretation','unassisted-recognition','contextual-retrieval','varied-production','construction-substitution','cross-context-transfer','delayed-check'];
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const plain=o=>!!o&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
function fields(o,keys,label){if(!plain(o)||Object.keys(o).some(k=>['__proto__','constructor','prototype'].includes(k)||!keys.includes(k)))throw Error(label+': unknown field or non-plain object.');}
function integer(v,label,lo,hi){if(!Number.isSafeInteger(v)||v<lo||v>hi)throw Error(label+': outside integer bound.');return v;}
function numeric(v,label,lo,hi){if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw Error(label+': outside numeric bound.');return v;}
function clone(o){return structuredClone(o);}
function canonical(o){if(Array.isArray(o))return '['+o.map(canonical).join(',')+']';if(plain(o))return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';return JSON.stringify(o);}
function freeze(o){if(o&&typeof o==='object'){Object.freeze(o);Object.values(o).forEach(freeze);}return o;}
function safeJson(o,depth=0,seen=new Set()){
  if(depth>16)throw Error('Posterior nesting exceeds its bound.');
  if(o===null||typeof o==='string'||typeof o==='boolean')return;
  if(typeof o==='number'&&Number.isFinite(o))return;
  if((!Array.isArray(o)&&!plain(o))||seen.has(o))throw Error('Only acyclic finite JSON is supported.');
  if(Object.keys(o).some(k=>['__proto__','prototype','constructor'].includes(k)))throw Error('Unsafe posterior key.');
  seen.add(o);Object.values(o).forEach(v=>safeJson(v,depth+1,seen));seen.delete(o);
}
function meanState(posterior,nodeId,modality){
  const found=posterior?.nodeStates?.[nodeId]?.[modality]??posterior?.marginals?.find?.(m=>m.nodeId===nodeId&&m.modality===modality);
  if(!found)return {mean:.5,variance:.25,evidence:{},known:false};
  const mean=numeric(found.mean,'Posterior mean',0,1),variance=numeric(found.variance,'Posterior variance',0,.25+1e-10);
  if(found.evidence!==undefined&&!plain(found.evidence))throw Error('Posterior evidence must be an object.');
  return {mean,variance,evidence:found.evidence??{},known:true};
}
function evidenceCount(e,isolated){
  if(isolated)return integer(e.isolatedUnaidedResponses??0,'Isolated unaided responses',0,1_000_000);
  const v=e.directUnaidedComponentResponses??e.unassistedResponses??e.unaidedResponses??0;
  return integer(v,'Posterior evidence count',0,1_000_000);
}
function posteriorFor(p){if(p==null)return null;safeJson(p);if(!plain(p))throw Error('Posterior must be a JSON object.');if(JSON.stringify(p).length>2_000_000)throw Error('Posterior exceeds the work bound.');return p;}
function tierNeed(posterior,nodeId,isolated){
  const recognition=meanState(posterior,nodeId,'recognition'),recall=meanState(posterior,nodeId,'recall');
  if(recognition.mean<.65||evidenceCount(recognition.evidence,isolated)<1)return 'recognition';
  if(recall.mean<.65||evidenceCount(recall.evidence,isolated)<1)return 'recall';
  return 'production';
}
function goalFor(raw,ids){
  if(raw==null)return {valid:false,reason:'goal-weights-unavailable',weights:null};
  fields(raw,['nodeWeights','frequencyWeights','utilityWeights'],'Goal weights');
  const result={nodeWeights:{},frequencyWeights:{},utilityWeights:{}};
  for(const key of Object.keys(result)){
    const map=raw[key]??{};
    if(!plain(map))return {valid:false,reason:'invalid-goal-weights',weights:null};
    for(const [id,value]of Object.entries(map)){
      if(['__proto__','prototype','constructor'].includes(id))throw Error('Unsafe goal node key.');
      if(!ids.has(id)||typeof value!=='number'||!Number.isFinite(value)||value<0||value>100)return {valid:false,reason:'invalid-goal-weights',weights:null};
      result[key][id]=value;
    }
  }
  if(!Object.keys(result.nodeWeights).length)return {valid:false,reason:'goal-weights-unavailable',weights:null};
  return {valid:true,weights:result,reason:null};
}
function itemValue(item,posterior,policy,goal,isolated){
  const contributions=item.loadings.map(l=>{
    const state=meanState(posterior,l.nodeId,l.modality),need=1-state.mean,uncertainty=Math.min(1,2*Math.sqrt(state.variance));
    const preferred=tierNeed(posterior,l.nodeId,isolated),gap=Math.abs(MODALITIES.indexOf(l.modality)-MODALITIES.indexOf(preferred));
    const tierFit=[1,.55,.25][gap],relevance=goal?.nodeWeights[l.nodeId]??1,frequency=goal?.frequencyWeights[l.nodeId]??1,utility=goal?.utilityWeights[l.nodeId]??1;
    // Frequency is saturated so a large raw count cannot dominate all other
    // nodes. These are explicit ranking units, not estimated learning gains.
    const frequencyFactor=Math.log2(2+frequency),goalFactor=Math.sqrt(relevance*utility);
    const value=policy==='v2'?(0.45*need+0.35*uncertainty+0.20*tierFit)*frequencyFactor*goalFactor:(.2+.8*need)*tierFit;
    return {nodeId:l.nodeId,modality:l.modality,weight:l.weight,need,uncertainty,tierFit,relevance,frequency,utility,value:value*l.weight,knownPosterior:state.known};
  });
  return {contributions,standaloneValue:contributions.reduce((a,c)=>a+c.value,0),units:'declared-ranking-utility',causalLearningGainEstimated:false};
}
function prerequisiteFailures(item,posterior,isolated){
  return item.prerequisites.filter(r=>{const s=meanState(posterior,r.nodeId,r.modality);return !s.known||s.mean<r.minimumMean||evidenceCount(s.evidence,isolated)<(r.minimumEvidence??1);}).map(r=>({code:'prerequisite-not-established',nodeId:r.nodeId,modality:r.modality}));
}
function stateUtility(items,candidates,requestedSupport){
  const seen=new Map();let score=0;
  for(const index of items){
    const c=candidates[index];
    for(const x of c.estimate.contributions){
      const key=x.nodeId+':'+x.modality,count=seen.get(key)??0;
      score+=x.value*Math.pow(.35,count);seen.set(key,count+1);
    }
    if(requestedSupport&&c.item.family==='supported-interpretation')score+=.25;
  }
  return score;
}
function beamPlan(candidates,{budget,maxItems,requestedSupport}){
  const rank = (a,b) => b.score-a.score || a.seconds-b.seconds || a.key.localeCompare(b.key);
  let states=[{indices:[],key:'',seconds:0,groups:[],score:0}];
  for(let index=0;index<candidates.length;index++){
    const c=candidates[index];if(!c.eligible)continue;
    const expanded=[...states];
    for(const s of states){
      if(s.indices.length>=maxItems||s.seconds+c.item.durationSeconds>budget||s.groups.includes(c.item.dependenceGroup))continue;
      const indices=[...s.indices,index];expanded.push({indices,key:s.key ? s.key+','+index : String(index),seconds:s.seconds+c.item.durationSeconds,groups:[...s.groups,c.item.dependenceGroup],score:stateUtility(indices,candidates,requestedSupport)});
    }
    // Explicit bounded beam, no claim of globally optimal coverage. Preserve
    // the empty state and low-cost representatives to avoid greedy dead ends.
    // Existing subsets omit index; every newly extended subset includes it.
    // They are disjoint, so ranking needs no deduplication pass.
    const ordered = expanded.slice().sort(rank);
    states = ordered.slice(0,48);
    if (expanded.length > 48) {
      const retained = new Set(states);
      const cheapest = expanded.sort((a,b)=>a.seconds-b.seconds||b.score-a.score).slice(0,8);
      for (const state of cheapest) if (!retained.has(state)) states.push(state);
    }
  }
  states.sort(rank);
  return states[0];
}

/**
 * A deterministic holistic bundle. Null budget uses an explicit 60-second
 * planning horizon; it never claims the learner supplied that time budget.
 */
export function proposeExercises(input){
  fields(input,['graph','posterior','observations','timeBudgetSeconds','policy','goal','maxItems','allowedModalities','now','allowUnreviewed','requestedSupport','lastPracticeAt','retentionAnchors','requireIsolatedEvidence','sessionRemainingSeconds'],'Ladder request');
  validateGraph(input.graph);const graph=input.graph,posterior=posteriorFor(input.posterior),now=integer(input.now??0,'Planning time',0,9_000_000_000_000_000);
  const budgetKnown = input.timeBudgetSeconds != null;
  const declared = budgetKnown ? integer(input.timeBudgetSeconds,'Time budget',0,7200) : 60;
  const session = input.sessionRemainingSeconds;
  const budget = session === undefined ? declared : Math.min(declared,numeric(session,'Session allowance',0,36000));
  const maxItems = integer(input.maxItems??3,'Session item cap',1,8);
  const policy=input.policy??'v1';if(!['v1','v2'].includes(policy))throw Error('Unknown ladder policy.');
  const modalities=input.allowedModalities??MODALITIES;
  if(!Array.isArray(modalities)||modalities.length>3||new Set(modalities).size!==modalities.length||modalities.some(m=>!MODALITIES.includes(m)))throw Error('Invalid modality availability.');
  for(const k of ['allowUnreviewed','requestedSupport','requireIsolatedEvidence'])if(own(input,k)&&typeof input[k]!=='boolean')throw Error(k+' must be boolean.');
  const observations=input.observations??[];
  if(!Array.isArray(observations)||observations.length>2048)throw Error('Observation history exceeds the work bound.');safeJson(observations);
  const knownItems=new Map(graph.exercises.map(e=>[e.id,e]));
  const perItemAnchors=own(input,'retentionAnchors'),retentionAnchors=input.retentionAnchors;
  if(perItemAnchors){
    if(!plain(retentionAnchors)||Object.keys(retentionAnchors).length>64)throw Error('Retention anchors require a bounded item-to-time map.');
    for(const [id,at]of Object.entries(retentionAnchors)){
      if(['__proto__','constructor','prototype'].includes(id)||!knownItems.has(id))throw Error('Retention anchor references an unknown item.');
      integer(at,'Retention anchor time',0,now);
    }
  }
  const recordedPractice=observations.filter(o=>o.kind==='response'&&Number.isSafeInteger(o.at)&&o.at>=0&&o.at<=now&&knownItems.get(o.itemId)?.version===o.itemVersion);
  const derivedAnchor=recordedPractice.length?Math.max(...recordedPractice.map(o=>o.at)):null;
  const lastPracticeAt=input.lastPracticeAt==null?derivedAnchor:integer(input.lastPracticeAt,'Last practice time',0,now);
  const ids=new Set(graph.nodes.map(n=>n.id)),goal=goalFor(input.goal,ids),usedPolicy=policy==='v2'&&goal.valid?'v2':'v1',fallback=policy==='v2'&&!goal.valid?goal.reason:null;
  const candidates=graph.exercises.map(item=>{
    const reasons=prerequisiteFailures(item,posterior,input.requireIsolatedEvidence);
    if(item.durationSeconds>budget)reasons.push({code:budget===0?'zero-time-budget':'exceeds-time-budget'});
    if(item.loadings.some(l=>!modalities.includes(l.modality)))reasons.push({code:'modality-unavailable'});
    // An explicitly supplied map is authoritative, including missing entries.
    // No unrelated response or scalar compatibility anchor may fill its gaps.
    const retentionAnchorAt=perItemAnchors?(own(retentionAnchors,item.id)?retentionAnchors[item.id]:null):lastPracticeAt;
    if(item.delayMs>0&&(retentionAnchorAt===null||now-retentionAnchorAt<item.delayMs))reasons.push({code:'delay-not-observed'});
    const scoreAllowed=item.reviewStatus==='reviewed'||item.reviewStatus==='authored-unreviewed'&&input.allowUnreviewed===true;
    const proof=input.requireIsolatedEvidence ? {prerequisiteEvidence:item.prerequisites.map(r=>{
      const state=meanState(posterior,r.nodeId,r.modality);
      return {nodeId:r.nodeId,modality:r.modality,basis:'isolated-unaided-response',observed:evidenceCount(state.evidence,true),
        required:r.minimumEvidence??1,posteriorMean:state.known?state.mean:null,minimumMean:r.minimumMean};
    })} : {};
    return {id:item.id,item:clone(item),eligible:reasons.length===0,reasons,...proof,scoreAllowed,executionMode:scoreAllowed?'scored-research-response':'unscored-rehearsal',reviewRequired:item.reviewStatus==='authored-unreviewed',retentionAnchorAt:item.delayMs>0?retentionAnchorAt:null,estimate:itemValue(item,posterior,usedPolicy,goal.valid?goal.weights:null,input.requireIsolatedEvidence)};
  }).sort((a,b)=>a.id.localeCompare(b.id));
  const best=beamPlan(candidates,{budget,maxItems,requestedSupport:input.requestedSupport===true}),selected=best.indices.map(i=>candidates[i]);
  // Presentation order is evidence-stage order only, never evidence of an
  // actual developmental sequence. No prerequisite is satisfied by selection.
  selected.sort((a,b)=>FAMILIES.indexOf(a.item.family)-FAMILIES.indexOf(b.item.family)||a.id.localeCompare(b.id));
  const selectedIds=new Set(selected.map(s=>s.id));
  const rejections=candidates.filter(c=>!selectedIds.has(c.id)).map(c=>({itemId:c.id,reasons:c.reasons.length?c.reasons:[{code:selected.some(s=>s.item.dependenceGroup===c.item.dependenceGroup)?'dependent-item-already-selected':'bounded-coverage-choice'}]}));
  return freeze({schemaVersion:1,version:RESEARCH_LADDER_VERSION,graphId:graph.id,sourceId:graph.source.id,sourceRevision:graph.source.revision,policyRequested:policy,policyUsed:usedPolicy,fallbackReason:fallback,budget:{known:budgetKnown,suppliedSeconds:budgetKnown?declared:null,...(session===undefined?{}:{sessionRemainingSeconds:session}),planningHorizonSeconds:budget,estimatedSeconds:best.seconds,remainingPlanningSeconds:budget-best.seconds},selectedItemIds:selected.map(c=>c.id),selected:clone(selected),candidates:clone(candidates),rejected:rejections,objective:{value:best.score,units:'declared-ranking-utility',algorithm:'deterministic-bounded-beam-48-plus-8-low-cost-states',globallyOptimal:false,causalLearningGainEstimated:false},constraints:{maximumItems:maxItems,dependentGroupReuse:false,prerequisitesRequireActualEvidence:true,availableModalities:clone(modalities)},noIntervention:selected.length===0,automaticEvidenceTransfer:false,productMode:null,posteriorSnapshotIncluded:posterior!==null});
}

/** Operational evidence properties; compound participation is not per-node proof. */
export function ladderSnapshot(input){
  fields(input,['graph','posterior','observations','asOf'],'Ladder snapshot request');validateGraph(input.graph);
  const graph=input.graph,posterior=posteriorFor(input.posterior),asOf=integer(input.asOf??0,'Snapshot time',0,9_000_000_000_000_000),rows=input.observations??[];
  if(!Array.isArray(rows)||rows.length>2048)throw Error('Observation summary exceeds its work bound.');safeJson(rows);
  const projection=inferenceProjection(graph),items=new Map(graph.exercises.map(e=>[e.id,e])),seen=new Map(),dependenceGroups=new Set(),exclusions=[];
  const nodes=projection.nodes.map(n=>({nodeId:n.id,language:n.language,properties:Object.fromEntries(Object.keys(LADDER_PROPERTIES).map(k=>[k,{observations:0,successfulParticipations:0,compoundParticipations:0,directComponentChecks:0}])),modalities:Object.fromEntries(MODALITIES.map(m=>[m,clone(meanState(posterior,n.id,m))])),globalMastery:null}));
  const map=new Map(nodes.map(n=>[n.nodeId,n]));
  for(const row of rows){
    if(typeof row.id!=='string'||!row.id||!Number.isSafeInteger(row.at)||row.at<0)throw Error('Observation summary requires an ID and timestamp.');
    if(seen.has(row.id)){if(seen.get(row.id)!==canonical(row))throw Error('Conflicting immutable observation identity.');exclusions.push({id:row.id,reason:'duplicate-event'});continue;}seen.set(row.id,canonical(row));
    if(row.at>asOf){exclusions.push({id:row.id,reason:'future-observation'});continue;}
    const item=items.get(row.itemId);
    if(!item||row.itemVersion!==item.version){exclusions.push({id:row.id,reason:'unknown-item-or-version'});continue;}
    if(row.sourceId!==undefined&&row.sourceId!==item.sourceId){exclusions.push({id:row.id,reason:'source-mismatch'});continue;}
    const loaded=[...new Set(item.loadings.map(l=>l.nodeId))];
    if(row.kind==='exposure'||row.kind==='lookup'){loaded.forEach(id=>map.get(id).properties.encountered.observations++);continue;}
    if(row.kind!=='response'||![0,1,false,true].includes(row.correct)){exclusions.push({id:row.id,reason:'not-scored-response'});continue;}
    if(item.scoring.method==='none'){exclusions.push({id:row.id,reason:'unscored-rehearsal'});continue;}
    if(row.assistance?.known!==true||typeof row.assistance.strength!=='number'||!Number.isFinite(row.assistance.strength)||row.assistance.strength<0||row.assistance.strength>1){exclusions.push({id:row.id,reason:'assistance-unknown'});continue;}
    const provided=row.assistance.providedNodeIds??[];
    if(!Array.isArray(provided)||provided.some(id=>!loaded.includes(id))){exclusions.push({id:row.id,reason:'invalid-assistance'});continue;}
    const dependence=row.dependenceGroup??(row.episodeId?canonical([row.sourceId??item.sourceId,item.familyId??item.id,row.episodeId]):null);
    if(dependence!==null){if(typeof dependence!=='string')throw Error('Dependence group must be text.');if(dependenceGroups.has(dependence)){exclusions.push({id:row.id,reason:'dependent-repeat'});continue;}dependenceGroups.add(dependence);}
    const assisted=row.assistance.strength>0||provided.length>0,modality=item.loadings[0].modality;
    let property=assisted&&modality==='recognition'?'supportedRecognition':assisted?null:modality==='recognition'?'unaidedRecognition':modality==='recall'?'contextualRecall':'production';
    if(!property){exclusions.push({id:row.id,reason:'supported-recall-or-production-remains-conditional'});continue;}
    for(const id of loaded){
      const prop=map.get(id).properties[property];prop.observations++;prop.successfulParticipations+=Number(row.correct);prop.compoundParticipations+=loaded.length>1?1:0;prop.directComponentChecks+=loaded.length===1&&!assisted?1:0;
      if(!assisted&&item.family==='cross-context-transfer'&&item.contextKey!=='original'){const p=map.get(id).properties.transfer;p.observations++;p.successfulParticipations+=Number(row.correct);p.compoundParticipations+=loaded.length>1?1:0;p.directComponentChecks+=loaded.length===1?1:0;}
      // A delayed item label alone is insufficient: the stored observation
      // must carry the actual prior anchor or server-measured elapsed time.
      const anchored=Number.isSafeInteger(row.retentionAnchorAt)&&row.retentionAnchorAt>=0&&row.retentionAnchorAt<=row.at-item.delayMs;
      const measured=Number.isSafeInteger(row.retentionDelayMs)&&row.retentionDelayMs>=item.delayMs&&row.retentionDelayMs<=row.at;
      if(!assisted&&item.family==='delayed-check'&&(anchored||measured)){const p=map.get(id).properties.retention;p.observations++;p.successfulParticipations+=Number(row.correct);p.compoundParticipations+=loaded.length>1?1:0;p.directComponentChecks+=loaded.length===1?1:0;}
    }
  }
  return freeze({schemaVersion:1,version:RESEARCH_LADDER_VERSION,asOf,nodes,definitions:LADDER_PROPERTIES,exclusions,claim:'Properties describe item participation and posterior uncertainty. A correct compound answer does not certify all loaded nodes.',automaticEvidenceTransfer:false,globalMastery:null});
}
