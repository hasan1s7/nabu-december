/** Trusted worker adapter; browser requests cannot select modules or supply
 * their own score. Original Circuit and research projections remain versioned. */
import { analyzeSource, resolveOccurrence, getRequiredNodes, inferenceProjection,
  validateResearchExercise } from './nabu-research-graph.js';
import { proposeExercises, ladderSnapshot } from './nabu-research-ladder.js';
import { posteriorSnapshot, JOINT_MODEL_VERSION } from './nabu-joint-model.js';
import { planInterventions, sessionTime } from './nabu-research-planner.js';

const copy = x=>structuredClone(x);
function publicProposal(value) {
  const result=copy(value);
  function redact(o){
    if(!o||typeof o!=='object')return;
    if(o.scoring&&typeof o.scoring==='object')delete o.scoring.expected;
    Object.values(o).forEach(redact);
  }
  redact(result);return result;
}

/** Bind a delayed check to a successful comparable unaided component set.
 * An unrelated response, aggregate bridge or unscored rehearsal is no anchor. */
export function deriveRetentionAnchors({graph,observations=[],asOf}) {
  const items=new Map(graph.exercises.map(i=>[i.id,i])),retentionAnchors={},anchorEvents={};
  const signature=item=>JSON.stringify(item.loadings.map(l=>[l.nodeId,l.modality,l.weight]).sort());
  for(const target of graph.exercises.filter(i=>i.delayMs>0)){
    const matching=observations.filter(o=>{
      const previous=items.get(o.itemId),aid=o.assistance;
      return previous&&o.itemVersion===previous.version&&o.sourceId===target.sourceId&&o.kind==='response'&&o.correct===1
        &&Number.isSafeInteger(o.at)&&o.at<=asOf&&aid?.known===true&&aid.strength===0&&Array.isArray(aid.providedNodeIds)&&aid.providedNodeIds.length===0
        &&signature(previous)===signature(target);
    }).sort((a,b)=>b.at-a.at||String(a.id).localeCompare(String(b.id)));
    if(matching.length){retentionAnchors[target.id]=matching[0].at;anchorEvents[target.id]=matching[0].id;}
  }
  return {retentionAnchors,anchorEvents};
}

function propose(data){
  const anchors=deriveRetentionAnchors({graph:data.graph,observations:data.observations??[],asOf:data.now});
  return {...proposeExercises({...data,requireIsolatedEvidence:true,retentionAnchors:anchors.retentionAnchors}),retentionAnchorEvents:anchors.anchorEvents};
}

function posterior({graph,records=[],asOf}) {
  const projection=copy(inferenceProjection(graph));
  const legacyProjection={nodes:[],items:[]},nodes=new Set(),items=new Map();
  if(!Array.isArray(records)||records.length>2048)throw Error('Research observation work bound exceeded.');
  const observations=[],legacyObservations=[];
  for(const record of records){
    if(record.extraNode){
      if(!nodes.has(record.extraNode.id)){legacyProjection.nodes.push(copy(record.extraNode));nodes.add(record.extraNode.id);}
      if(!record.extraItem)throw Error('Legacy aggregate evidence requires its exact item.');
    }
    if(record.extraItem){
      const previous=items.get(record.extraItem.id);
      if(previous&&JSON.stringify(previous)!==JSON.stringify(record.extraItem))throw Error('Conflicting immutable legacy item.');
      if(!previous){legacyProjection.items.push(copy(record.extraItem));items.set(record.extraItem.id,record.extraItem);}
      legacyObservations.push(copy(record.observation));
    }else{
      observations.push(copy(record.observation));
    }
  }
  const belief=posteriorSnapshot({...projection,observations,asOf,modelVersion:JOINT_MODEL_VERSION});
  const legacyAggregatePosterior=legacyProjection.nodes.length?posteriorSnapshot({...legacyProjection,observations:legacyObservations,asOf,modelVersion:JOINT_MODEL_VERSION}):null;
  return {...belief,ladder:ladderSnapshot({graph,posterior:belief,observations,asOf}),
    legacyAggregatePosterior,
    provenance:{graphVersion:graph.version,sourceId:graph.source.id,sourceRevision:graph.source.revision,
      importedCircuitEvidence:records.filter(r=>r.provenance?.kind==='circuit-attempt').length,
      syntheticEvidence:records.filter(r=>r.provenance?.synthetic===true).length,
      independentCertification:false,syntheticEvidenceNeverAppendedToCircuit:true,
      legacyTransferBoundary:'Original whole-task evidence has its own hierarchy. No constituent or shared-prior transfer without an explicit reviewed loading map.'}};
}

function score({graph,itemId,response,allowed=false}) {
  const item=graph.exercises.find(i=>i.id===itemId);
  if(!item)throw Error('Unknown graph exercise.');
  validateResearchExercise(item,graph);
  if(typeof response!=='string'||response.length>4000||!response.trim())throw Error('A nonempty bounded response is required.');
  if(item.scoring.method==='choice'&&!item.scoring.choices.some(c=>c.id===response))throw Error('Response must identify an offered choice.');
  if(!allowed||item.scoring.method==='none')return {score:null,status:'unscored',rubricVersion:item.scoring.rubricVersion,
    assessedProperty:item.scoring.assessedProperty,reason:'No independently reviewed rubric is approved for this source.',learningClaim:null};
  const normalize=text=>text.normalize('NFC').trim().replace(/\s+/gu,' ');
  const matches=normalize(response)===normalize(item.scoring.expected);
  return {score:matches?1:item.scoring.method==='choice'?0:null,status:!matches&&item.scoring.method==='exact'?'abstained-unrecognized-variant':'synthetic-fixture-score',
    rubricVersion:item.scoring.rubricVersion,method:item.scoring.method,
    assessedProperty:item.scoring.assessedProperty,
    limitation:item.scoring.method==='exact'?'A canonical match is a bounded positive; other variants abstain. No general semantic or production assessment.':'Authored fixed-choice rubric; no independent assessment validation.',
    learningClaim:null};
}

function plan(input) {
  const {graph,records,asOf,context,permissions,burden,policy='v2',goal=null,allowedModalities}=input;
  const belief=posterior({graph,records,asOf});
  const common={graph,posterior:belief,observations:records.map(r=>r.observation),
    timeBudgetSeconds:context.timeBudgetSeconds??null,policy:policy==='v1'||policy==='myopic'?'v1':'v2',maxItems:policy==='myopic'?1:3,now:asOf,
    allowUnreviewed:input.allowUnreviewed===true,requestedSupport:context.requestedAction==='support'};
  if (context.requested !== true) common.sessionRemainingSeconds = sessionTime(permissions, burden).remaining;
  if(goal)common.goal=goal;
  if(allowedModalities)common.allowedModalities=allowedModalities;
  let proposal=propose(common);
  let chosen=proposal.selected;
  if(context.requestedAction==='support'){
    chosen=proposal.candidates.filter(c=>c.eligible&&c.item.family==='supported-interpretation').slice(0,1);
    const seconds=chosen.reduce((s,c)=>s+c.item.durationSeconds,0);
    const chosenIds = new Set(chosen.map(c => c.id));
    const rejected = proposal.candidates.filter(c => !chosenIds.has(c.id)).map(c => ({
      itemId: c.id, reasons: c.reasons.length ? c.reasons : [{code: 'explicit-help-request'}]
    }));
    proposal={...proposal,rejected,selected:chosen,selectedItemIds:chosen.map(c=>c.id),
      budget:{...proposal.budget,estimatedSeconds:seconds,remainingPlanningSeconds:proposal.budget.planningHorizonSeconds-seconds},
      objective:{...proposal.objective,value:chosen.reduce((s,c)=>s+c.estimate.standaloneValue,0)},
      noIntervention:chosen.length===0};
  }
  const candidates=[];
  if(chosen.length){
    const nodes=[...new Set(chosen.flatMap(c=>c.item.loadings.map(l=>l.nodeId)))];
    const sourceSupport=context.requestedAction==='support';
    candidates.push({id:'bundle:'+chosen.map(c=>c.item.id).join('|').slice(0,185),
      action:sourceSupport?'requested-support':chosen.every(c=>!c.scoreAllowed)?'rehearsal':'exercise-bundle',
      itemIds:chosen.map(c=>c.item.id),requiredNodeIds:nodes,durationSeconds:proposal.budget.estimatedSeconds,
      bundlePriority:Math.max(0,proposal.objective.value),
      inheritedRankingTerms:proposal.policyUsed==='v2'?['need','tierFit','goalRelevance','frequency','utility','uncertainty']:['need','tierFit'],
      goalPriority:0,uncertaintyPriority:0,
      unsupportedRisk:chosen.some(c=>c.reviewRequired&&c.scoreAllowed)?1:0,
      eligible:true,scoreAllowed:chosen.every(c=>c.scoreAllowed),
      assessmentStatus:input.allowUnreviewed?'synthetic-fixture':'unscored-unless-reviewed',rejectedReasons:[]});
  }
  const usedPolicy=policy==='v2'&&proposal.policyUsed==='v1'?'v1':policy;
  const result=planInterventions({candidates,context,permissions,burden,policy:usedPolicy});
  return {...result,planningRevision:'nabu-research-plan-2',policyRequested:policy,fallbackReason:proposal.fallbackReason,
    comparatorScope:policy==='myopic'?'one-item V1 ranking; not a causal action-value comparator':null,
    graphVersion:graph.version,modelVersion:JOINT_MODEL_VERSION,
    sourceRef:{id:graph.source.id,revision:graph.source.revision},
    posterior:belief,proposal:publicProposal(proposal),
    evidenceIds:records.map(r=>r.observation.id),learningEvidenceCreated:false};
}

export function runResearchOperation(input) {
  try {
    const {op,operation,...data}=input;
    let result;
    switch(operation){
      case 'analyze': result=analyzeSource(data);break;
      case 'resolve': result=resolveOccurrence(data);break;
      case 'required': result=getRequiredNodes(data);break;
      case 'posterior': result=posterior(data);break;
      case 'propose': result=propose(data);break;
      case 'public-proposal': result=publicProposal(data.proposal);break;
      case 'score': result=score(data);break;
      case 'plan': result=plan(data);break;
      default: throw Error('Unknown research operation.');
    }
    return {valid:true,result};
  }catch(error){
    // Contract errors contain labels, never rejected text or stack traces.
    return {valid:false,detail:'The graph, exercise or inference request violates its versioned contract.',
      contractCode:'invalid-research-contract'};
  }
}
