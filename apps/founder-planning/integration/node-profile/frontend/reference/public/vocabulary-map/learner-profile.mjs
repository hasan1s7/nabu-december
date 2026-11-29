/** Evidence-first display projection. This module never estimates mastery.
 * projectLearnerProfiles(profile,{day,currentDay,now}) returns {byNode:Map,
 * summary,asOf,dataStatus}; each node contains modalities, schedule, nextAction,
 * history, activity, attention and summaryLabel. Counts concern explicitly bound
 * observations. Saves, exposure, vector similarity and SRS repetitions never
 * manufacture observations. Imported results remain unverified reports.
 */
export const LEARNER_MODALITIES = Object.freeze(['recognition', 'recall', 'production']);
export const LEARNER_EVIDENCE_LIMIT = 50000;
const DAY = 86400000, MAX_TIME = 8_640_000_000_000_000;
const MODALITY_LABELS = {recognition:'Recognition', recall:'Recall', production:'Production'};
const SKILL_LABELS = {recognition:'Recognize meaning', production:'Recall a form', listening:'Listening', cloze:'Complete a context'};
const BAD_KEYS = new Set(['__proto__','constructor','prototype']);
const object = value => !!value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype,null].includes(Object.getPrototypeOf(value));
const time = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_TIME;
const int = (value,max=10_000_000) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const stableId = value => typeof value === 'string' && value.length <= 600
  && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value) && !BAD_KEYS.has(value);
const text = (value,max=1000) => typeof value === 'string' && value.length <= max
  && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
const fail = message => { throw Object.assign(new Error(message),{code:'INVALID_LEARNER_PROFILE'}); };
function frozen(value){
  if(value && typeof value==='object' && !Object.isFrozen(value)){
    for(const child of Object.values(value))frozen(child);Object.freeze(value);
  }return value;
}

/** Deliberately no Schedule defaults: a missing review record is unavailable. */
export function normalizeSchedule(raw,{asOf=null}={}) {
  if(!object(raw) || raw.algorithm!=='nabu-srs-v1'
    || !['new','learning','review','relearning'].includes(raw.state)
    || !int(raw.step,10) || !time(raw.due)
    || typeof raw.interval!=='number' || !Number.isFinite(raw.interval) || raw.interval<0 || raw.interval>36500
    || typeof raw.ease!=='number' || !Number.isFinite(raw.ease) || raw.ease<1.3 || raw.ease>3.5
    || !int(raw.reps) || !int(raw.lapses)
    || !(raw.lastReview===null || time(raw.lastReview))
    || (time(asOf) && raw.lastReview!==null && raw.lastReview>asOf))return null;
  return frozen({algorithm:raw.algorithm,state:raw.state,step:raw.step,due:raw.due,
    interval:raw.interval,ease:raw.ease,reps:raw.reps,lapses:raw.lapses,lastReview:raw.lastReview});
}

export function normalizeLearnerSchedule(raw,{asOf=null,provenance='imported-scheduling'}={}) {
  if(!object(raw))return null;
  const timestamp=time(asOf)?asOf:null;
  const learningMode=['learning','reference'].includes(raw.learningMode)?raw.learningMode:null;
  const schedule=normalizeSchedule(raw.schedule,{asOf:timestamp}), skills=Object.create(null);
  if(object(raw.skills))for(const mode of Object.keys(SKILL_LABELS)){
    const value=normalizeSchedule(raw.skills[mode],{asOf:timestamp});if(value)skills[mode]=value;
  }
  if(!learningMode && !schedule && !Object.keys(skills).length)return null;
  return frozen({schemaVersion:1,learningMode,schedule,skills,asOf:timestamp,provenance,snapshotOnly:true});
}

function bindingMatches(binding,node,profileId) {
  return object(binding) && binding.profileId===profileId && binding.nodeId===node.id
    && binding.language===node.language && (binding.glossLanguage??null)===(node.glossLanguage??null)
    && (binding.conceptId??null)===(node.conceptId??null)
    && binding.context===(node.context||'');
}

/** Optional account extension: the existing owner/session bridge remains the
 * authority. This validates a snapshot; it does not accept an identity claim. */
export function parseAccountLearnerMetadata(raw,{profileId,nodes}={}) {
  if(raw==null)return new Map();
  if(!object(raw) || raw.schemaVersion!==1 || raw.profileId!==profileId || !time(raw.asOf)
    || raw.source!=='canonical-card-scheduling' || raw.assessmentEvidence!==false
    || raw.snapshotOnly!==true || !object(raw.nodes) || Object.keys(raw.nodes).length!==nodes.length)
    fail('The account scheduling snapshot could not be checked.');
  const result=new Map();
  for(const node of nodes){
    if(!Object.hasOwn(raw.nodes,node.id))fail('A scheduling record is missing its exact card binding.');
    const record=raw.nodes[node.id];
    if(!object(record) || !bindingMatches(record.binding,node,profileId)
      || record.archived!==!!node.archived || record.snapshotOnly!==true
      || !['available','partial','unavailable'].includes(record.scheduleStatus)
      || ![null,'learning','reference'].includes(record.learningMode)
      || !object(record.skills) || Object.keys(record.skills).some(key=>!Object.hasOwn(SKILL_LABELS,key))
      || (record.schedule!==null && !normalizeSchedule(record.schedule,{asOf:raw.asOf}))
      || Object.values(record.skills).some(value=>!normalizeSchedule(value,{asOf:raw.asOf})))
      fail('A scheduling record does not match this account, word or language direction.');
    const hasSchedule=!!record.schedule || Object.keys(record.skills).length>0;
    if((record.scheduleStatus==='unavailable')===hasSchedule)
      fail('A scheduling status conflicts with its records.');
    result.set(node.id,normalizeLearnerSchedule(record,{asOf:raw.asOf,provenance:raw.source}));
  }
  return result;
}

/** Version 1 evidence is event based, bounded, and exactly scoped. The importer
 * alone rebinds source profile IDs to a new browser-local profile. No authority,
 * proficiency, posterior, or unverified source URL is imported as fact. */
export function normalizeLearnerEvidence(raw,{nodes,sourceProfileId,profileId,provenance='imported-unverified'}={}) {
  if(raw==null)return null;
  if(!object(raw) || raw.schemaVersion!==1 || raw.profileId!==sourceProfileId
    || !stableId(profileId) || !time(raw.timeOrigin) || raw.timeOrigin%DAY!==0
    || !Array.isArray(raw.records) || raw.records.length>LEARNER_EVIDENCE_LIMIT)
    fail('Learner evidence needs a bounded versioned event bundle and an exact source profile.');
  const byNode=new Map(nodes.map(node=>[node.id,node])), ids=new Map(), records=[];
  for(const event of raw.records){
    if(!object(event) || !stableId(event.id) || ids.has(event.id)
      || (event.profileId!=null && event.profileId!==sourceProfileId)
      || (event.nodeId!=null && event.nodeId!==event.binding?.nodeId)
      || !bindingMatches(event.binding,byNode.get(event.binding?.nodeId)||{},sourceProfileId)
      || !byNode.has(event.binding?.nodeId) || !LEARNER_MODALITIES.includes(event.modality)
      || !Number.isSafeInteger(event.day) || event.day<1 || event.day>365250
      || !time(event.at) || event.day!==Math.floor((event.at-raw.timeOrigin)/DAY)+1
      || !['correct','incorrect','unscored'].includes(event.result)
      || !['unaided','assisted'].includes(event.assistance)
      || !['isolated','compound'].includes(event.scope)
      || typeof event.newContext!=='boolean'
      || !(event.retainedFromEventId==null || stableId(event.retainedFromEventId))
      || (event.taskLabel!=null && !text(event.taskLabel,300))
      || (event.taskId!=null && !stableId(event.taskId)))
      fail('A learner observation has an invalid identity, target binding, time or result.');
    const node=byNode.get(event.binding.nodeId);
    const value={id:event.id,nodeId:node.id,profileId,modality:event.modality,day:event.day,at:event.at,
      binding:{profileId,nodeId:node.id,language:node.language,glossLanguage:node.glossLanguage??null,
        conceptId:node.conceptId??null,context:node.context||''},
      result:event.result,assistance:event.assistance,scope:event.scope,newContext:event.newContext,
      retainedFromEventId:event.retainedFromEventId??null,taskLabel:event.taskLabel||'',taskId:event.taskId||null,
      source:provenance};
    records.push(value);ids.set(value.id,value);
  }
  for(const event of records){
    if(!event.retainedFromEventId)continue;
    const anchor=ids.get(event.retainedFromEventId);
    if(!anchor || anchor.nodeId!==event.nodeId || anchor.modality!==event.modality
      || anchor.scope!=='isolated' || anchor.assistance!=='unaided' || anchor.result!=='correct'
      || event.scope!=='isolated' || event.assistance!=='unaided'
      || event.at-anchor.at<DAY)
      fail('A delayed check needs an earlier independent success on this exact target at least one day earlier.');
  }
  records.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id,'en'));
  return frozen({schemaVersion:1,profileId,timeOrigin:raw.timeOrigin,records,provenance,
    verifiedAssessment:false,masteryUpdated:false,automaticEvidenceTransfer:false});
}

function emptyModality(modality){return {modality,label:MODALITY_LABELS[modality],state:'unassessed',
  unaidedCorrect:0,unaidedTotal:0,assistedCorrect:0,assistedTotal:0,compoundCorrect:0,compoundTotal:0,
  unscored:0,delayedCorrect:0,delayedTotal:0,newContextCorrect:0,newContextTotal:0,
  lastAt:null,lastDay:null,lastResult:null,historyCount:0};}
function summarizeModality(value,events){
  for(const event of events){
    value.historyCount++;
    value.lastAt=event.at;value.lastDay=event.day;value.lastResult=event.result;
    if(event.result==='unscored'){value.unscored++;continue;}
    if(event.scope==='compound'){
      value.compoundTotal++;if(event.result==='correct')value.compoundCorrect++;continue;
    }
    const kind=event.assistance==='unaided'?'unaided':'assisted';
    value[kind+'Total']++;if(event.result==='correct')value[kind+'Correct']++;
    if(kind==='unaided' && event.retainedFromEventId){value.delayedTotal++;if(event.result==='correct')value.delayedCorrect++;}
    if(kind==='unaided' && event.newContext){value.newContextTotal++;if(event.result==='correct')value.newContextCorrect++;}
  }
  value.state=value.unaidedCorrect?'independent':value.assistedCorrect?'assisted'
    :value.unaidedTotal||value.assistedTotal?'attempted':'unassessed';
  return value;
}
function scheduleView(node,{historical,at,now}) {
  const raw=node.learnerSchedule;
  const base={status:'unavailable',dueAt:null,lastReviewAt:null,reviews:null,lapses:null,modeRows:[],
    asOf:raw?.asOf??null,learningMode:raw?.learningMode??null,provenance:raw?.provenance??null};
  if(!raw)return base;
  if(historical || time(raw.asOf) && raw.asOf>at)return {...base,status:'historical-unavailable',learningMode:null};
  const current=time(at)?at:now;
  for(const [mode,label] of Object.entries(SKILL_LABELS)){
    const record=mode==='recognition'?(raw.schedule||raw.skills?.recognition):raw.skills?.[mode];
    if(!record)continue;
    base.modeRows.push({mode,label,state:record.state,dueAt:record.due,lastReviewAt:record.lastReview,
      reviews:record.reps,lapses:record.lapses,intervalDays:record.interval,
      due:record.reps>0 && record.due<=current});
  }
  if(raw.learningMode==='reference')return {...base,status:'reference'};
  // A legacy schedule does not establish whether this card is in the active
  // review queue when its learning/reference choice was not recorded.
  if(raw.learningMode!=='learning')return base;
  if(!base.modeRows.length)return base;
  const reviewed=base.modeRows.filter(row=>row.reviews>0);
  const next=[...reviewed].sort((a,b)=>a.dueAt-b.dueAt)[0]||base.modeRows[0];
  base.dueAt=next.dueAt;
  base.lastReviewAt=reviewed.length?Math.max(...reviewed.map(row=>row.lastReviewAt||0))||null:null;
  // Do not sum recognition twice: the canonical schedule aliases that skill.
  base.reviews=base.modeRows.reduce((sum,row)=>sum+row.reviews,0);
  base.lapses=base.modeRows.reduce((sum,row)=>sum+row.lapses,0);
  base.status=!reviewed.length?'new':reviewed.some(row=>row.due)?'due':'scheduled';
  return base;
}
function recommend(modalities,schedule,events){
  if(schedule.status==='reference')return {kind:'reference',title:'Keep this word for reference',reason:'This card is outside the review queue. You can return to its source context.',modality:null};
  if(schedule.status==='due'){
    const row=schedule.modeRows.find(value=>value.due);
    return {kind:'review',title:`Review: ${row?.label||'this word'}`,reason:'The recorded review schedule is due. Due means it is time to check, not that the word was forgotten.',modality:row?.mode==='production'?'recall':row?.mode||null};
  }
  for(const modality of LEARNER_MODALITIES){
    const value=modalities[modality];
    if(!value.unaidedTotal || value.state==='assisted')return {kind:'check',title:`Try an unaided ${modality} check`,reason:value.assistedCorrect?'A correct response with help is recorded. An isolated check without help would add different evidence.':'No isolated response without help is recorded for this skill.',modality};
    const last=[...events].reverse().find(event=>event.modality===modality && event.scope==='isolated' && event.assistance==='unaided' && event.result!=='unscored');
    if(last?.result==='incorrect')return {kind:'revisit',title:`Revisit ${modality} in context`,reason:'The latest isolated response without help was incorrect. Review the context, then try another supported task.',modality};
  }
  const missing=LEARNER_MODALITIES.find(modality=>!modalities[modality].delayedTotal);
  return missing?{kind:'delayed',title:`Check ${missing} again after a delay`,reason:'An independent success is recorded, but no valid delayed check is recorded for this skill.',modality:missing}
    :{kind:'context',title:'Try this word in another context',reason:'These observations belong to their specific tasks and contexts. A new task can add evidence without implying general mastery.',modality:'production'};
}

export function learnerBadge(profile){
  return {recognition:profile.modalities.recognition.state,recall:profile.modalities.recall.state,
    production:profile.modalities.production.state,due:profile.schedule.status==='due',
    hasEvidence:LEARNER_MODALITIES.some(key=>profile.modalities[key].unaidedTotal+profile.modalities[key].assistedTotal>0)};
}

export function projectLearnerProfiles(profile,{day,currentDay=profile.maxDay,now=Date.now()}={}) {
  if(!profile || !stableId(profile.id) || !Array.isArray(profile.nodes)
    || profile.nodes.length>5000 || !int(day,365250) || !int(currentDay,365250) || day>currentDay || !time(now))
    fail('A learner projection needs a bounded profile and an explicit time.');
  const evidence=profile.learnerEvidence;
  if(evidence && evidence.profileId!==profile.id)fail('Learner observations belong to another profile.');
  const historical=day<currentDay;
  const origin=evidence?.timeOrigin??profile.source?.timeOrigin??profile.accountMetadata?.timeOrigin??null;
  const at=profile.isDemo && time(origin)?Math.min(MAX_TIME,origin+day*DAY-1)
    :historical && time(origin)?Math.max(0,Math.min(MAX_TIME,origin+day*DAY-1)):historical?null:now;
  const dataStatus=profile.isDemo && evidence?.provenance==='fictional'?'fictional'
    :evidence?'imported-unverified':profile.account?'account-records':'unconnected';
  const asOf={day,at,historical,label:historical?`Through day ${day}`:profile.isDemo?`Fictional day ${day}`:'Current snapshot'};
  const grouped=new Map(),activity=new Map();
  for(const event of evidence?.records||[]){
    if(event.profileId!==profile.id)fail('Learner observations belong to another profile.');
    if(event.day>day || time(at) && event.at>at)continue;
    if(!grouped.has(event.nodeId))grouped.set(event.nodeId,[]);grouped.get(event.nodeId).push(event);
  }
  for(const event of profile.events||[]){
    if(event.profileId!==profile.id)fail('Vocabulary activity belongs to another profile.');
    // The map's vocabulary timeline uses declared growth days. A real browser
    // save may coexist with an authored relative-day demonstration timeline.
    if(event.day>day)continue;
    const value=activity.get(event.nodeId)||{savedAt:null,savedDay:null,encounters:0};
    if(event.type==='encounter')value.encounters++;
    if(event.type==='saved' && (value.savedDay===null || event.day<value.savedDay)){
      value.savedDay=event.day;value.savedAt=time(event.at)?event.at:null;
    }activity.set(event.nodeId,value);
  }
  const byNode=new Map(),summary={totalNodes:profile.nodes.length,assessedNodes:0,independentNodes:0,assistedOnlyNodes:0,unassessedNodes:0,dueNodes:0};
  for(const node of profile.nodes){
    const events=grouped.get(node.id)||[];
    const modalities=Object.fromEntries(LEARNER_MODALITIES.map(modality=>[modality,summarizeModality(emptyModality(modality),events.filter(event=>event.modality===modality))]));
    const schedule=scheduleView(node,{historical,at,now});
    schedule.dueDay=time(schedule.dueAt)&&time(origin)?Math.floor((schedule.dueAt-origin)/DAY)+1:null;
    schedule.lastReviewDay=time(schedule.lastReviewAt)&&time(origin)?Math.floor((schedule.lastReviewAt-origin)/DAY)+1:null;
    const nextAction=recommend(modalities,schedule,events);
    const assessed=Object.values(modalities).some(value=>value.unaidedTotal+value.assistedTotal>0);
    const independent=Object.values(modalities).some(value=>value.unaidedCorrect>0);
    const assisted=Object.values(modalities).some(value=>value.assistedCorrect>0);
    if(assessed)summary.assessedNodes++;else summary.unassessedNodes++;
    if(independent)summary.independentNodes++;if(assisted&&!independent)summary.assistedOnlyNodes++;
    if(schedule.status==='due')summary.dueNodes++;
    const history=events.slice(-80).reverse().map(event=>({id:event.id,nodeId:event.nodeId,modality:event.modality,at:event.at,day:event.day,
      result:event.result,assistance:event.assistance,scope:event.scope,delayed:!!event.retainedFromEventId,
      newContext:event.newContext,source:event.source,taskLabel:event.taskLabel}));
    const value={nodeId:node.id,dataStatus,modalities,schedule,nextAction,history,historyTotal:events.length,
      activity:activity.get(node.id)||{savedAt:null,savedDay:null,encounters:0},
      attention:schedule.status==='due'||nextAction.kind==='revisit',
      summaryLabel:independent?'Independent evidence':assisted?'Evidence with help':assessed?'Checks recorded':'Not assessed',
      modelInference:{status:'not-connected',estimate:null},asOf};
    value.badge=learnerBadge(value);byNode.set(node.id,frozen(value));
  }
  return {byNode,summary:frozen(summary),asOf:frozen(asOf),dataStatus};
}
