/** Local, dependency-free event replay. Imported derived state is never accepted. */
import {createState, applyEvent, deriveView} from './progression.mjs';

const FORMAT='nabu-local-session';
const VERSION=1;
const DEFAULT_MAX_BYTES=1_000_000;
const HARD_MAX_BYTES=4_000_000;
const MAX_EVENTS=1000;
const RECOVERY_BYTE_RESERVE=2048;
const MAX_SCHEDULE=366*86400000;
const FORBIDDEN=new Set(['__proto__','prototype','constructor']);
const BASE=['id','type','at'];
const FIELDS={
  source_opened:['source'], help_opened:['source','attemptId','kind'], save:['source','saved'],
  practice_added:['item','dueAt'], practice_removed:['item'], practice_offered:['item'],
  practice_opened:['item','attemptId'], practice_answered:['item','attemptId','response','responseState'],
  practice_skipped:['attemptId','item'], practice_abandoned:['attemptId','item'], return_to_source:['attemptId','source'],
  reminder_opt_in:['enabled','quietStartMinute','quietEndMinute'], reminder_snooze:['until'],
  reminder_dismiss:[], reminder_presented:['minuteOfDay']
};
const SOURCE_FIELDS=['language','sourceId','revision','anchor'];
const ITEM_FIELDS=['id','revision','source','modality','skill','prompt','choices','answerKey','authored','dataLabel'];
const CONFIG_FIELDS=['now','timeZone','practiceCooldownMs','skipCooldownMs','offerCooldownMs','reminderCooldownMs'];
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const clone=value=>JSON.parse(JSON.stringify(value));
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const integer=value=>Number.isSafeInteger(value) && value>=0;
const nonempty=(value,max=512)=>typeof value==='string' && value.trim().length>0 && value.length<=max;
const sid=s=>JSON.stringify(SOURCE_FIELDS.map(key=>s[key]));
const iid=i=>JSON.stringify([i.id,i.revision,i.modality,sid(i.source)]);
const recoveryRecord=entry=>entry?.status==='applied'&&entry.reason===null&&entry.event?.type==='practice_abandoned'&&typeof entry.event.id==='string'&&entry.event.id.startsWith('recovery-abandon-');
const withinEventLimit=events=>events.length<=MAX_EVENTS||(events.length===MAX_EVENTS+1&&recoveryRecord(events.at(-1)));
function hasInterruptedAttempt(records){
  let active=null;
  for(const entry of records){if(entry.status!=='applied')continue;const event=entry.event;
    if(event.type==='practice_opened')active=event.attemptId;
    else if(['practice_answered','practice_skipped','practice_abandoned'].includes(event.type)&&event.attemptId===active)active=null;
    else if(event.type==='return_to_source'&&active!==null)active=null;
  }
  return active!==null;
}
function fail(code,message,index) { const error=new Error(message);error.code=code;if(index!==undefined)error.eventIndex=index;throw error; }
function exactKeys(value,allowed,required=[],code='invalid_shape') {
  if(!record(value))fail(code,'A plain record is required.');
  for(const key of Object.keys(value))if(!allowed.includes(key))fail('unexpected_field',`Unexpected field: ${key}.`);
  for(const key of required)if(!own(value,key))fail(code,`Required field is missing: ${key}.`);
}
function safeTree(value) {
  const stack=[{value,depth:0}];let nodes=0;
  while(stack.length){
    const {value:v,depth}=stack.pop();if(++nodes>40000||depth>24)fail('structure_limit','Input structure exceeds the bounded replay format.');
    if(v===null||typeof v==='boolean')continue;
    if(typeof v==='string'){if(v.length>20000)fail('string_limit','An input string is too long.');continue;}
    if(typeof v==='number'){if(!Number.isFinite(v))fail('nonfinite_value','Nonfinite values are not accepted.');continue;}
    if(typeof v!=='object')fail('unsupported_value','Only JSON data is accepted.');
    const proto=Object.getPrototypeOf(v);
    if(Array.isArray(v)){if(proto!==Array.prototype)fail('unsafe_prototype','Custom array prototypes are not accepted.');if(v.length>5000)fail('structure_limit','An input array is too long.');}
    else if(proto!==Object.prototype&&proto!==null)fail('unsafe_prototype','Custom object prototypes are not accepted.');
    const descriptors=Object.getOwnPropertyDescriptors(v);
    for(const key of Reflect.ownKeys(descriptors)){
      if(typeof key!=='string')fail('unsafe_field','Symbol keys are not accepted.');
      if(FORBIDDEN.has(key))fail('unsafe_field','Prototype-related fields are not accepted.');
      const d=descriptors[key];if(!own(d,'value'))fail('unsafe_accessor','Accessor properties are not accepted.');
      if(Array.isArray(v)&&key==='length')continue;
      if(Array.isArray(v)&&!/^(0|[1-9][0-9]*)$/.test(key))fail('unexpected_field','Arrays may contain only indexed values.');
      stack.push({value:d.value,depth:depth+1});
    }
    if(Array.isArray(v)&&Object.keys(v).length!==v.length)fail('invalid_shape','Sparse arrays are not accepted.');
  }
}
function parseBounded(input,maxBytes){
  const limit=maxBytes===undefined?DEFAULT_MAX_BYTES:maxBytes;
  if(!Number.isSafeInteger(limit)||limit<1||limit>HARD_MAX_BYTES)fail('invalid_limit','maxBytes must be between 1 and 4,000,000.');
  let value=input;
  if(typeof input==='string'){
    if(input.length>limit||new TextEncoder().encode(input).length>limit)fail('input_too_large','The session exceeds the import byte limit.');
    try{value=JSON.parse(input);}catch{fail('invalid_json','The session is not valid JSON.');}
  }
  safeTree(value);
  const json=JSON.stringify(value);
  if(new TextEncoder().encode(json).length>limit)fail('input_too_large','The session exceeds the import byte limit.');
  return clone(value);
}
function validateSource(source,complete=true){
  exactKeys(source,SOURCE_FIELDS,complete?SOURCE_FIELDS:[],'invalid_source_shape');
  for(const key of Object.keys(source))if(typeof source[key]!=='string'||source[key].length>1024)fail('invalid_source_shape','Source binding fields must be bounded strings.');
  return SOURCE_FIELDS.every(key=>nonempty(source[key],1024));
}
function validateItemShape(item,complete=false){
  exactKeys(item,ITEM_FIELDS,complete?['id','revision','source','modality','skill','prompt','choices','answerKey','authored']:[],'invalid_item_shape');
  for(const key of ['id','revision','modality','skill','prompt','dataLabel'])if(own(item,key)&&(typeof item[key]!=='string'||item[key].length>(key==='prompt'?4000:1024)))fail('invalid_item_shape','Item text must be a bounded string.');
  if(own(item,'source'))validateSource(item.source,false);
  if(own(item,'authored')&&typeof item.authored!=='boolean')fail('invalid_item_shape','authored must be a boolean.');
  if(own(item,'answerKey')&&item.answerKey!==null&&typeof item.answerKey!=='string')fail('invalid_item_shape','answerKey must be a choice ID or null.');
  if(own(item,'choices')){
    if(!Array.isArray(item.choices)||item.choices.length>20)fail('invalid_item_shape','Choice count exceeds the limit.');
    for(const choice of item.choices){exactKeys(choice,['id','label'],['id','label'],'invalid_item_shape');if(typeof choice.id!=='string'||typeof choice.label!=='string'||choice.id.length>128||choice.label.length>1024)fail('invalid_item_shape','Choice fields must be bounded strings.');}
  }
}
function buildCatalog(catalog){
  safeTree(catalog);exactKeys(catalog,['version','sources','items'],['version','sources','items'],'invalid_catalog');
  if(!nonempty(catalog.version,128)||!Array.isArray(catalog.sources)||!Array.isArray(catalog.items)||catalog.sources.length>100||catalog.items.length>500)fail('invalid_catalog','The authored catalog is invalid or too large.');
  const sources=new Map(),items=new Map();
  for(const entry of catalog.sources){
    exactKeys(entry,['binding','text'],['binding','text'],'invalid_catalog');
    if(!validateSource(entry.binding)||!nonempty(entry.text,20000))fail('invalid_catalog','A catalog source needs an exact binding and text.');
    const key=sid(entry.binding);if(sources.has(key))fail('invalid_catalog','Duplicate source bindings are not accepted.');sources.set(key,clone(entry));
  }
  for(const original of catalog.items){
    validateItemShape(original,true);const item=clone(original);
    if(!nonempty(item.id,128)||!nonempty(item.revision,128)||!nonempty(item.modality,64)||!nonempty(item.skill,256)||!nonempty(item.prompt,4000)||item.authored!==true||!validateSource(item.source)||!sources.has(sid(item.source)))fail('invalid_catalog','Catalog items must be authored and bound to a catalog source.');
    if(item.choices.length<2||new Set(item.choices.map(x=>x.id)).size!==item.choices.length||item.choices.some(x=>!nonempty(x.id,128)||!nonempty(x.label,1024)||x.id==='unsure')||(item.answerKey!==null&&!item.choices.some(x=>x.id===item.answerKey)))fail('invalid_catalog','Catalog choices or answer key are invalid.');
    item.dataLabel=item.dataLabel??'Authored fixture; no human outcome';
    const key=iid(item);if(items.has(key))fail('invalid_catalog','Duplicate item bindings are not accepted.');items.set(key,item);
  }
  return {version:catalog.version,sources,items};
}
function validateConfig(config,now,exportedAt){
  exactKeys(config,CONFIG_FIELDS,[],'invalid_config');
  if(own(config,'now')&&(!integer(config.now)||config.now>now||config.now>exportedAt))fail('invalid_config','Session start time is invalid.');
  for(const key of CONFIG_FIELDS.filter(k=>k.endsWith('Ms')))if(own(config,key)&&(!integer(config[key])||config[key]>MAX_SCHEDULE))fail('invalid_config','A configured interval is invalid.');
  if(own(config,'timeZone')){
    if(!nonempty(config.timeZone,128))fail('invalid_config','The time zone is invalid.');
    try{new Intl.DateTimeFormat('en-US',{timeZone:config.timeZone}).format(0);}catch{fail('invalid_config','The time zone is unavailable.');}
  }
}
function eventCatalogViolations(event,catalog){
  const violations=[];
  if(own(event,'source')){
    if(!validateSource(event.source,false)||!catalog.sources.has(sid(event.source)))violations.push('catalog_source_mismatch');
  }
  if(own(event,'item')){
    const item=event.item;validateItemShape(item,false);
    const complete=nonempty(item.id,128)&&nonempty(item.revision,128)&&nonempty(item.modality,64)&&item.source&&validateSource(item.source,false);
    const known=complete?catalog.items.get(iid(item)):null;
    if(!known)violations.push('catalog_item_mismatch');
    else for(const key of Object.keys(item))if(JSON.stringify(canonical(item[key]))!==JSON.stringify(canonical(known[key]))){violations.push('catalog_item_content_mismatch');break;}
  }
  return violations;
}
function validateEventRecord(entry,index,catalog,now,exportedAt){
  exactKeys(entry,['event','status','reason'],['event','status','reason'],'invalid_event_record');
  if(!['applied','rejected'].includes(entry.status)||(entry.status==='applied'&&entry.reason!==null)||(entry.status==='rejected'&&!nonempty(entry.reason,128)))fail('invalid_event_record','Every record needs its original applied/rejected outcome.',index);
  const event=entry.event;
  if(!record(event)||!nonempty(event.type,64)||!own(FIELDS,event.type))fail('unsupported_event_type','This event type is not supported.',index);
  exactKeys(event,[...BASE,...FIELDS[event.type]],BASE,'invalid_event_shape');
  if(!nonempty(event.id,256)||FORBIDDEN.has(event.id))fail('invalid_event_id','Event IDs must be bounded nonempty strings.',index);
  if(!integer(event.at))fail('invalid_event_time','Event timestamps must be nonnegative safe integer milliseconds.',index);
  if(event.at>now||event.at>exportedAt)fail('future_event_time','A recorded event is in the future.',index);
  if(own(event,'attemptId')&&(!nonempty(event.attemptId,256)||FORBIDDEN.has(event.attemptId)))fail('invalid_attempt_id','Attempt IDs must be bounded strings.',index);
  if(own(event,'kind')&&!nonempty(event.kind,128))fail('invalid_event_shape','Help kind is invalid.',index);
  for(const key of ['saved','enabled'])if(own(event,key)&&typeof event[key]!=='boolean')fail('invalid_event_shape','Boolean event fields must be booleans.',index);
  for(const key of ['dueAt','until'])if(own(event,key)&&(!integer(event[key])||event[key]>now+MAX_SCHEDULE))fail('invalid_schedule_time','A scheduled time is invalid or exceeds one year.',index);
  for(const key of ['quietStartMinute','quietEndMinute','minuteOfDay'])if(own(event,key)&&(!Number.isInteger(event[key])||event[key]<0||event[key]>=1440))fail('invalid_event_shape','Local minutes must be from 0 through 1439.',index);
  if(own(event,'response')&&event.response!==null&&(typeof event.response!=='string'||event.response.length>1024))fail('invalid_event_shape','A response must be a bounded choice ID or null.',index);
  if(own(event,'responseState')&&!['uncertain','attempted','missing'].includes(event.responseState))fail('invalid_event_shape','Response status is not supported.',index);
  const violations=eventCatalogViolations(event,catalog);
  // Rejected mismatch records may survive only as rejected evidence of a failed action.
  // The subsequent replay must reproduce the exact rejection without mutating state.
  if(entry.status==='applied'&&violations.length)fail(violations[0],'An applied event does not match the authored catalog.',index);
  return violations;
}

/** Use state.eventLog. The exporter includes event outcomes, never derived state. */
export function createSessionEnvelope({events,catalogVersion,config={},sessionId='local-session',exportedAt=Date.now()}={}){
  if(!Array.isArray(events)||events.length>MAX_EVENTS+1)fail('event_count_limit','At most 1,000 events plus one recorded recovery may be exported.');
  if(!nonempty(catalogVersion,128)||!nonempty(sessionId,256)||!integer(exportedAt))fail('invalid_export_metadata','Export metadata is invalid.');
  safeTree(events);safeTree(config);
  if(!withinEventLimit(events))fail('event_count_limit','At most 1,000 events plus one recorded recovery may be exported.');
  const records=events.map((entry,index)=>{
    exactKeys(entry,['id','type','at','event','status','reason'],['event','status','reason'],'invalid_event_record');
    if(own(entry,'id')&&entry.id!==entry.event.id||own(entry,'type')&&entry.type!==entry.event.type||own(entry,'at')&&entry.at!==entry.event.at)fail('event_record_mismatch','Outer event metadata conflicts with its event.',index);
    return {event:clone(entry.event),status:entry.status,reason:entry.reason};
  });
  const envelope={format:FORMAT,version:VERSION,catalogVersion,sessionId,exportedAt,config:clone(config),events:records};
  // A current export must remain exportable after recording interruption recovery.
  return parseBounded(envelope,hasInterruptedAttempt(records)?DEFAULT_MAX_BYTES-RECOVERY_BYTE_RESERVE:DEFAULT_MAX_BYTES);
}

/** Transactional replay: failure never returns or adopts a partial state. */
export function restoreSessionEnvelope(input,{catalog,now,maxBytes}={}){
  const report={format:FORMAT,version:VERSION,derivedStateTrusted:false,authenticity:'not_verified',origin:'imported_local_event_log',
    importedEvents:0,replayedApplied:0,replayedRejected:0,retainedCatalogRejections:0,recoveryEvents:[],returnSourceResolvable:false};
  try{
    if(!integer(now))fail('restore_time_required','Supply the actual restore time as integer milliseconds.');
    const envelope=parseBounded(input,maxBytes);
    exactKeys(envelope,['format','version','catalogVersion','sessionId','exportedAt','config','events'],['format','version','catalogVersion','sessionId','exportedAt','config','events'],'invalid_envelope');
    if(envelope.format!==FORMAT)fail('unsupported_format','This is not a Nabu session envelope.');
    if(envelope.version!==VERSION)fail('unsupported_version','This session version is not supported.');
    if(!nonempty(envelope.catalogVersion,128)||!nonempty(envelope.sessionId,256))fail('invalid_envelope','Session metadata is invalid.');
    if(!integer(envelope.exportedAt)||envelope.exportedAt>now)fail('future_export_time','Export time is invalid or in the future.');
    const bound=buildCatalog(catalog);
    if(bound.version!==envelope.catalogVersion)fail('catalog_version_mismatch','The session belongs to a different authored catalog.');
    validateConfig(envelope.config,now,envelope.exportedAt);
    if(!Array.isArray(envelope.events)||!withinEventLimit(envelope.events))fail('event_count_limit','At most 1,000 events plus one recorded recovery may be imported.');
    const ids=new Set();
    const violations=envelope.events.map((entry,index)=>{
      const mismatch=validateEventRecord(entry,index,bound,now,envelope.exportedAt);
      if(ids.has(entry.event.id))fail('duplicate_event_id','Duplicate or conflicting event IDs are not accepted.',index);
      ids.add(entry.event.id);return mismatch;
    });
    let state=createState(envelope.config);
    for(const [index,entry] of envelope.events.entries()){
      const replayed=applyEvent(state,entry.event);const outcome=replayed.eventLog.at(-1);
      if(outcome.status!==entry.status||outcome.reason!==entry.reason)fail('replay_outcome_mismatch','A recorded event outcome did not reproduce.',index);
      if(violations[index].length&&outcome.status!=='rejected')fail('catalog_rejection_failed','A catalog mismatch was not rejected during replay.',index);
      state=replayed;report.importedEvents++;
      if(outcome.status==='applied')report.replayedApplied++;else report.replayedRejected++;
      if(violations[index].length)report.retainedCatalogRejections++;
    }
    if(state.activeAttemptId){
      let suffix=0;let id;
      do{id=`recovery-abandon-${now}-${suffix++}`;}while(ids.has(id));
      const event={id,type:'practice_abandoned',at:now,attemptId:state.activeAttemptId};
      const recovered=applyEvent(state,event);const outcome=recovered.eventLog.at(-1);
      if(outcome.status!=='applied')fail('recovery_failed','The interrupted attempt could not be recorded as abandoned.');
      state=recovered;report.recoveryEvents.push({eventId:id,type:event.type,attemptId:event.attemptId,at:now,reason:'interrupted_active_attempt'});
    }
    const view=deriveView(state,{now});
    for(const source of [state.currentSource,view.returnTarget].filter(Boolean))if(!bound.sources.has(sid(source)))fail('unresolvable_return_source','A restored source cannot be resolved in the authored catalog.');
    report.returnSourceResolvable=view.returnTarget===null||bound.sources.has(sid(view.returnTarget));
    report.returnResolutionRequired=view.returnResolutionRequired;
    report.catalogVersion=bound.version;report.sessionId=envelope.sessionId;report.exportedAt=envelope.exportedAt;
    report.originalConfig=clone(envelope.config);
    const exportCheck=createSessionEnvelope({events:state.eventLog,catalogVersion:bound.version,sessionId:envelope.sessionId,
      config:envelope.config,exportedAt:report.recoveryEvents.length?now:envelope.exportedAt});
    report.exportableBytes=new TextEncoder().encode(JSON.stringify(exportCheck)).length;
    return {ok:true,state,events:clone(state.eventLog),report};
  }catch(error){
    return {ok:false,state:null,events:[],report:{...report,transactionApplied:false},error:{code:error.code??'invalid_session',message:error.code?error.message:'The session could not be safely replayed.',...(error.eventIndex===undefined?{}:{eventIndex:error.eventIndex})}};
  }
}
