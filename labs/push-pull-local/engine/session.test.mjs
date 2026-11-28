import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,applyEvent,deriveView} from './progression.mjs';
import {createSessionEnvelope,restoreSessionEnvelope} from './session.mjs';
import {RUSSIAN_SOURCE as source,RUSSIAN_ITEM as item,RUSSIAN_TEXT as text} from './fixtures.mjs';
const BASE=Date.UTC(2026,10,27,17,0);const NOW=BASE+100000;
const clone=v=>JSON.parse(JSON.stringify(v));
const second={...clone(item),id:'authored-reading-second'};
const sourceB={...source,sourceId:'authored-second-source',anchor:'second-anchor'};
const itemB={...clone(item),id:'authored-source-b-item',source:sourceB};
const catalog={version:'authored-test-2026-11-27',sources:[{binding:source,text},{binding:sourceB,text:'Книги с шумом посыпались на пол.'}],items:[item,second,itemB]};
function rig(){
  let state=createState({now:BASE});let seq=0;
  return {get state(){return state;},send(type,extra={}){state=applyEvent(state,{id:`e-${++seq}`,type,at:BASE+seq*1000,...extra});return state.eventLog.at(-1);},
    envelope(){return createSessionEnvelope({events:state.eventLog,catalogVersion:catalog.version,config:{...state.config,now:BASE},sessionId:'test-session',exportedAt:NOW});}};
}
function finished(){const r=rig();r.send('source_opened',{source});r.send('practice_opened',{item,attemptId:'a'});r.send('practice_answered',{item,attemptId:'a',response:'genitive-singular'});r.send('return_to_source',{attemptId:'a'});return r;}
const restore=(envelope,options={})=>restoreSessionEnvelope(envelope,{catalog,now:NOW,...options});
function reject(envelope,code,options={}){const result=restore(envelope,options);assert.equal(result.ok,false,JSON.stringify(result));assert.equal(result.error.code,code);assert.equal(result.state,null);assert.deepEqual(result.events,[]);return result;}

test('completed state and all evidence/assistance fields round-trip by event replay',()=>{
  const r=rig();r.send('source_opened',{source});r.send('help_opened',{source,kind:'gloss'});
  r.send('practice_opened',{item,attemptId:'a'});r.send('help_opened',{source,attemptId:'a'});r.send('practice_answered',{item,attemptId:'a',response:'genitive-singular'});
  r.send('practice_opened',{item:second,attemptId:'b'});r.send('practice_answered',{item:second,attemptId:'b',response:'plural-subject'});
  r.send('help_opened',{source,attemptId:'b'});r.send('return_to_source',{attemptId:'b'});
  r.send('save',{source,saved:true});r.send('practice_added',{item:second});r.send('reminder_opt_in',{enabled:true});
  const before=clone(r.state),envelope=r.envelope();const result=restore(JSON.stringify(envelope));
  assert.equal(result.ok,true,JSON.stringify(result.error));assert.deepEqual(result.state,before);assert.deepEqual(result.events,before.eventLog);
  assert.equal(result.report.derivedStateTrusted,false);assert.equal(result.report.authenticity,'not_verified');assert.deepEqual(r.state,before);
  assert.equal(result.state.evidence[0].priorContextHelp.length,2);assert.equal(result.state.attempts.b.helpAfterResponse.length,1);
});

test('export contains no trusted evidence, journey, state or counts',()=>{
  const envelope=finished().envelope();assert.deepEqual(Object.keys(envelope).sort(),['format','version','catalogVersion','sessionId','exportedAt','config','events'].sort());
  assert.deepEqual(Object.keys(envelope.events[0]).sort(),['event','status','reason'].sort());assert.equal(own(envelope,'state'),false);
});
function own(o,k){return Object.prototype.hasOwnProperty.call(o,k);}

test('interrupted active attempt becomes a recorded abandonment with resolvable source',()=>{
  const r=rig();r.send('source_opened',{source});r.send('practice_opened',{item,attemptId:'interrupted'});
  const envelope=r.envelope();const before=clone(envelope);const result=restore(envelope);
  assert.equal(result.ok,true);assert.equal(result.state.activeAttemptId,null);assert.equal(result.state.attempts.interrupted.status,'abandoned');
  assert.equal(result.state.attempts.interrupted.responseState,'missing');assert.equal(result.state.evidence.length,0);
  assert.equal(result.events.length,envelope.events.length+1);assert.equal(result.events.at(-1).event.type,'practice_abandoned');
  assert.equal(result.report.recoveryEvents[0].reason,'interrupted_active_attempt');assert.deepEqual(deriveView(result.state).returnTarget,source);
  assert.equal(result.report.returnSourceResolvable,true);assert.deepEqual(envelope,before);
  const again=createSessionEnvelope({events:result.events,catalogVersion:catalog.version,config:{...result.state.config,now:BASE},exportedAt:NOW});
  const restoredAgain=restore(again);assert.equal(restoredAgain.ok,true);assert.deepEqual(restoredAgain.state,result.state);assert.equal(restoredAgain.report.recoveryEvents.length,0);
});

test('truthful rejected out-of-order events are retained and reproduce their status',()=>{
  const r=rig();r.send('source_opened',{source});r.send('help_opened',{source,at:BASE+500});
  assert.equal(r.state.eventLog.at(-1).reason,'out_of_order_event');const result=restore(r.envelope());
  assert.equal(result.ok,true);assert.deepEqual(result.state,r.state);assert.equal(result.report.replayedRejected,1);
});

test('a falsely applied out-of-order record fails without partial state',()=>{
  const r=finished();const envelope=r.envelope();envelope.events[2].event.at=BASE+500;
  reject(envelope,'replay_outcome_mismatch');
});

test('a forged rejected status cannot hide an applied action',()=>{
  const envelope=finished().envelope();envelope.events[0].status='rejected';envelope.events[0].reason='source_binding_required';reject(envelope,'replay_outcome_mismatch');
});

test('a forged successful outcome cannot hide a real rejected event',()=>{
  const r=finished();r.send('practice_answered',{item,attemptId:'absent',response:'genitive-singular'});const envelope=r.envelope();
  envelope.events.at(-1).status='applied';envelope.events.at(-1).reason=null;reject(envelope,'replay_outcome_mismatch');
});

test('catalog answer key, prompt, choices and modality are immutable for applied events',()=>{
  for(const mutate of [i=>{i.answerKey='plural-subject';},i=>{i.prompt='Injected question';},i=>{i.choices[0].label='Injected answer';},i=>{i.modality='speaking';}]){
    const envelope=finished().envelope();mutate(envelope.events[1].event.item);const result=restore(envelope);
    assert.equal(result.ok,false);assert.ok(['catalog_item_content_mismatch','catalog_item_mismatch'].includes(result.error.code));assert.equal(result.state,null);
  }
});

test('truthful rejected item redefinition remains a rejected historical record',()=>{
  const r=rig();r.send('source_opened',{source});r.send('practice_opened',{item,attemptId:'a'});
  r.send('practice_answered',{item:{...clone(item),answerKey:'plural-subject'},attemptId:'a',response:'plural-subject'});
  assert.equal(r.state.eventLog.at(-1).reason,'item_revision_conflict');r.send('practice_answered',{item,attemptId:'a',response:'plural-subject'});
  const result=restore(r.envelope());assert.equal(result.ok,true,JSON.stringify(result.error));assert.deepEqual(result.state,r.state);
  assert.equal(result.report.retainedCatalogRejections,1);assert.equal(result.state.evidence[0].result,'incorrect');
});

test('foreign source revision, anchor or missing source text cannot enter restored state',()=>{
  for(const field of ['revision','anchor','sourceId']){const envelope=finished().envelope();envelope.events[0].event.source[field]='foreign';reject(envelope,'catalog_source_mismatch');}
  const incomplete=clone(catalog);delete incomplete.sources[0].text;reject(finished().envelope(),'invalid_catalog',{catalog:incomplete});
});

test('truthful rejected bad item binding is preserved but never becomes evidence',()=>{
  const r=rig();r.send('source_opened',{source});r.send('practice_opened',{item,attemptId:'a'});
  r.send('practice_answered',{item:{...clone(item),revision:'foreign'},attemptId:'a',response:'genitive-singular'});
  r.send('practice_skipped',{attemptId:'a'});const result=restore(r.envelope());
  assert.equal(result.ok,true);assert.equal(result.report.retainedCatalogRejections,1);assert.equal(result.state.evidence.length,0);assert.deepEqual(result.state,r.state);
});

test('duplicate IDs and conflicting duplicate IDs are rejected before replay',()=>{
  const envelope=finished().envelope();envelope.events.push(clone(envelope.events[0]));reject(envelope,'duplicate_event_id');
  envelope.events.at(-1).event.at=NOW;reject(envelope,'duplicate_event_id');
});

test('unsupported event types and envelope versions fail explicitly',()=>{
  const envelope=finished().envelope();envelope.events[0].event.type='notification_sent';reject(envelope,'unsupported_event_type');
  const version=finished().envelope();version.version=99;reject(version,'unsupported_version');
  const format=finished().envelope();format.format='raw-state';reject(format,'unsupported_format');
});

test('derived state and score injection fields are rejected, not silently ignored',()=>{
  for(const key of ['state','evidence','journey','counts']){const envelope=finished().envelope();envelope[key]={correct:999};reject(envelope,'unexpected_field');}
  const event=finished().envelope();event.events[2].event.correct=true;reject(event,'unexpected_field');
  const sourceInjection=finished().envelope();sourceInjection.events[0].event.source.text='Different source text';reject(sourceInjection,'unexpected_field');
});

test('missing, fractional, negative, nonfinite and future event timestamps are rejected',()=>{
  for(const at of [undefined,-1,BASE+0.5,Infinity,NaN,NOW+1]){
    const envelope=finished().envelope();if(at===undefined)delete envelope.events[1].event.at;else envelope.events[1].event.at=at;
    const result=restore(envelope);assert.equal(result.ok,false);assert.equal(result.state,null);
  }
  const exported=finished().envelope();exported.exportedAt=NOW+1;reject(exported,'future_export_time');
  const beforeExport=finished().envelope();beforeExport.exportedAt=BASE+1000;reject(beforeExport,'future_event_time');
});

test('legitimate future due/snooze times are schedules, not future observations',()=>{
  const r=finished();r.send('practice_added',{item,dueAt:NOW+60000});r.send('reminder_opt_in',{enabled:true});r.send('reminder_snooze',{until:NOW+3600000});
  const result=restore(r.envelope());assert.equal(result.ok,true);assert.deepEqual(result.state,r.state);
});

test('unknown or excessively long config fields and unavailable time zones are rejected',()=>{
  const extra=finished().envelope();extra.config.evidence=[true];reject(extra,'unexpected_field');
  const duration=finished().envelope();duration.config.practiceCooldownMs=1e20;reject(duration,'invalid_config');
  const zone=finished().envelope();zone.config.timeZone='Bad/TimeZone';reject(zone,'invalid_config');
});

test('prototype pollution, custom prototypes and accessors are rejected without execution',()=>{
  const envelope=finished().envelope();const json=JSON.stringify(envelope).replace('"format":','"__proto__":{"polluted":true},"format":');
  reject(json,'unsafe_field');assert.equal({}.polluted,undefined);
  const custom=Object.create({polluted:true});Object.assign(custom,envelope);reject(custom,'unsafe_prototype');
  let reads=0;const accessor={...envelope};Object.defineProperty(accessor,'events',{enumerable:true,get(){reads++;return envelope.events;}});
  reject(accessor,'unsafe_accessor');assert.equal(reads,0);
});

test('malformed JSON, byte limit, event count and nested structure limit are enforced',()=>{
  reject('{bad json','invalid_json');reject(finished().envelope(),'input_too_large',{maxBytes:100});
  const count=finished().envelope();count.events=Array.from({length:1001},(_,i)=>({...clone(count.events[0]),event:{...clone(count.events[0].event),id:`many-${i}`}}));reject(count,'event_count_limit');
  const deep=finished().envelope();let cursor=deep;for(let i=0;i<30;i++){cursor.extra={};cursor=cursor.extra;}reject(deep,'structure_limit');
});

test('catalog changes and ambiguous duplicate source bindings are rejected',()=>{
  const version=clone(catalog);version.version='different';reject(finished().envelope(),'catalog_version_mismatch',{catalog:version});
  const duplicated=clone(catalog);duplicated.sources.push(clone(duplicated.sources[0]));reject(finished().envelope(),'invalid_catalog',{catalog:duplicated});
});

test('equivalent object key order does not change a source or item binding',()=>{
  const envelope=finished().envelope();const old=envelope.events[1].event.item;
  old.source=Object.fromEntries(Object.entries(old.source).reverse());old.choices=old.choices.map(c=>({label:c.label,id:c.id}));
  assert.equal(restore(envelope).ok,true);
});

test('a reset session cannot import a stale callback as a successful response',()=>{
  const r=rig();r.send('practice_answered',{item,attemptId:'pre-reset',response:'genitive-singular'});const good=restore(r.envelope());
  assert.equal(good.ok,true);assert.equal(good.report.replayedRejected,1);assert.equal(good.state.evidence.length,0);
  const forged=r.envelope();forged.events[0].status='applied';forged.events[0].reason=null;reject(forged,'replay_outcome_mismatch');
});

test('unknown outcome omission fails; exporter checks duplicated outer metadata',()=>{
  const envelope=finished().envelope();delete envelope.events[0].status;reject(envelope,'invalid_event_record');
  const events=clone(finished().state.eventLog);events[0].id='conflicting-outer-id';
  assert.throws(()=>createSessionEnvelope({events,catalogVersion:catalog.version,exportedAt:NOW}),/Outer event metadata/);
});

test('empty reset export restores no prior state, no evidence and no recovery action',()=>{
  const r=rig();const result=restore(r.envelope());assert.equal(result.ok,true);assert.deepEqual(result.state,r.state);
  assert.equal(result.state.evidence.length,0);assert.equal(result.state.currentSource,null);assert.equal(result.report.recoveryEvents.length,0);
});

test('a full 1000-event export with an interrupted attempt remains exportable after recovery',()=>{
  const r=rig();for(let i=0;i<999;i++)r.send('source_opened',{source});r.send('practice_opened',{item,attemptId:'capacity-interrupted'});
  const exportedAt=BASE+2_000_000;const envelope=createSessionEnvelope({events:r.state.eventLog,catalogVersion:catalog.version,config:{...r.state.config,now:BASE},exportedAt});
  const result=restore(envelope,{now:exportedAt});assert.equal(result.ok,true,JSON.stringify(result.error));assert.equal(result.events.length,1001);
  const recoveredExport=createSessionEnvelope({events:result.events,catalogVersion:catalog.version,config:{...result.state.config,now:BASE},exportedAt});
  const secondRestore=restore(recoveredExport,{now:exportedAt});assert.equal(secondRestore.ok,true,JSON.stringify(secondRestore.error));assert.deepEqual(secondRestore.state,result.state);
});
