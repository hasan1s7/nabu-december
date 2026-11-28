import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,applyEvent,deriveView,getNextPractice} from './progression.mjs';
import {RUSSIAN_SOURCE as source,RUSSIAN_ITEM as item} from './fixtures.mjs';
import {adaptLensCapture} from './lens-adapter.mjs';
const BASE=Date.UTC(2026,10,27,17,0);
const DAY=86400000;
const HOUR=3600000;
const clone=value=>JSON.parse(JSON.stringify(value));
function setup(options={}) {
  let state=createState({now:BASE,...options});let sequence=0;
  const send=(type,data={})=>{sequence++;state=applyEvent(state,{id:`event-${sequence}`,type,at:BASE+sequence*1000,...data});return state;};
  send('source_opened',{source});
  return {send,get state(){return state;},view:(options={})=>deriveView(state,{minuteOfDay:720,...options})};
}
const open=rig=>rig.send('practice_opened',{item,attemptId:'attempt-a'});
const answer=(rig,response='genitive-singular',extra={})=>rig.send('practice_answered',{item,attemptId:'attempt-a',response,...extra});

test('event identity is idempotent, including rejected events; input state is immutable',()=>{
  const state=createState({now:BASE});const before=clone(state);
  const event={id:'one',type:'source_opened',at:BASE,source};const next=applyEvent(state,event);
  assert.deepEqual(state,before);assert.equal(next.encounters.length,1);assert.equal(applyEvent(next,event),next);
  const bad={id:'bad',type:'practice_answered',at:BASE+1,item,attemptId:'absent',response:'genitive-singular'};
  const rejected=applyEvent(next,bad);assert.equal(rejected.eventLog.at(-1).reason,'attempt_not_found');assert.equal(applyEvent(rejected,bad),rejected);
});

test('encounter, saved preference, offer, no click and notification do not create skill evidence',()=>{
  const r=setup();r.send('save',{source,saved:true});r.send('practice_offered',{item});r.send('no_click',{source});r.send('notification_seen',{});
  assert.equal(r.state.evidence.length,0);assert.equal(r.view().journey.count,1);assert.equal(r.view().proficiency,'unknown');
  assert.equal(r.view().counts.savedSources,1);assert.equal(r.view().counts.queuedItems,0);
});

test('Save and practice opt-in are independent; toggling Save never queues',()=>{
  const r=setup();r.send('save',{source,saved:true});assert.equal(getNextPractice(r.state),null);
  r.send('save',{source,saved:false});r.send('practice_added',{item});
  assert.equal(r.view().counts.savedSources,0);assert.equal(r.view().counts.queuedItems,1);assert.equal(getNextPractice(r.state).id,item.id);
});

test('direct practice works without Save or queue registration',()=>{
  const r=setup();open(r);answer(r);assert.equal(r.view().counts.savedSources,0);assert.equal(r.view().counts.queuedItems,0);
  assert.equal(r.state.evidence.length,1);assert.equal(r.state.evidence[0].scope,'one_exact_authored_item');
});

test('first exact scored unaided response records narrow correctness, not proficiency',()=>{
  const r=setup();open(r);answer(r);const evidence=r.state.evidence[0];
  assert.equal(evidence.result,'correct');assert.equal(evidence.retention,'unknown');assert.equal(evidence.proficiency,'unknown');
  assert.equal(evidence.modality,'reading');assert.deepEqual(evidence.source,source);assert.equal(evidence.itemRevision,item.revision);
  assert.equal(r.view().lastAttempt.evidenceEligible,true);assert.equal(r.view().modalityEvidence.listening,'unknown');
});

test('wrong response remains an attempted incorrect response and completes a journey action',()=>{
  const r=setup();open(r);answer(r,'plural-subject');
  assert.equal(r.state.evidence[0].result,'incorrect');assert.equal(r.view().lastAttempt.responseState,'attempted');
  assert.equal(r.view().journey.completed.try_practice,true);assert.equal(r.view().counts.missingResponses,0);
});

test('explicit uncertainty is neither wrong nor missing and does not add scored evidence',()=>{
  const r=setup();open(r);answer(r,'unsure');const attempt=r.view().lastAttempt;
  assert.equal(attempt.responseState,'uncertain');assert.equal(attempt.correct,null);assert.equal(attempt.scored,false);
  assert.equal(r.state.evidence.length,0);assert.equal(r.view().counts.uncertainResponses,1);assert.equal(r.view().counts.missingResponses,0);
  assert.equal(r.view().journey.completed.try_practice,true);
});

test('uncertain null-response shape has the same explicit status',()=>{
  const r=setup();open(r);answer(r,null,{responseState:'uncertain'});assert.equal(r.view().lastAttempt.responseState,'uncertain');assert.equal(r.state.evidence.length,0);
});

for(const [type,status] of [['practice_skipped','skipped'],['practice_abandoned','abandoned']]) test(`${type} preserves missingness and exact return anchor without awarding practice`,()=>{
  const r=setup();open(r);r.send(type,{attemptId:'attempt-a'});assert.equal(r.view().lastAttempt.status,status);
  assert.equal(r.view().lastAttempt.responseState,'missing');assert.equal(r.view().lastAttempt.correct,null);
  assert.equal(r.view().journey.completed.try_practice,false);assert.deepEqual(r.view().returnTarget,source);assert.equal(r.state.evidence.length,0);
  r.send('return_to_source',{attemptId:'attempt-a'});assert.equal(r.view().journey.completed.return,true);assert.equal(r.view().journey.completed.try_practice,false);
});

test('an empty submission is missing rather than incorrect or a completed practice milestone',()=>{
  const r=setup();open(r);answer(r,null);assert.equal(r.view().lastAttempt.status,'missing');assert.equal(r.view().lastAttempt.correct,null);
  assert.equal(r.view().journey.completed.try_practice,false);assert.equal(r.state.evidence.length,0);
});

test('assistance during the current attempt is retained and excluded from unaided evidence',()=>{
  const r=setup();open(r);r.send('help_opened',{source,attemptId:'attempt-a',kind:'gloss'});answer(r);
  const attempt=r.view().lastAttempt;assert.equal(attempt.assistance,'assisted');assert.equal(attempt.correct,true);
  assert.equal(attempt.helpBeforeResponse.length,1);assert.equal(attempt.evidenceEligible,false);assert.equal(r.state.evidence.length,0);
  assert.equal(r.view().journey.completed.try_practice,true);
});

test('help opened without an explicit attempt id still binds to an active same-source attempt',()=>{
  const r=setup();open(r);r.send('help_opened',{source});answer(r);assert.equal(r.view().lastAttempt.assistance,'assisted');assert.equal(r.state.evidence.length,0);
});

test('help after submission never rewrites the original unaided response',()=>{
  const r=setup();open(r);answer(r);const initial=clone(r.state.evidence);
  r.send('help_opened',{source,attemptId:'attempt-a'});assert.deepEqual(r.state.evidence,initial);
  assert.equal(r.view().lastAttempt.assistance,'unaided');assert.equal(r.view().lastAttempt.helpAfterResponse[0].phase,'after_response');
});

test('help outside an attempt is retained without a sticky assistance flag for every later item',()=>{
  const r=setup();r.send('help_opened',{source});open(r);answer(r);
  assert.equal(r.state.helpEvents[0].phase,'outside_attempt');assert.equal(r.view().lastAttempt.assistance,'unaided');assert.equal(r.state.evidence.length,1);
});

test('repeat exposure and feedback cannot farm fresh item evidence or journey chapters',()=>{
  const r=setup();open(r);answer(r);const count=r.view().journey.count;
  r.send('practice_opened',{item,attemptId:'attempt-b'});r.send('practice_answered',{item,attemptId:'attempt-b',response:'genitive-singular'});
  assert.equal(r.view().lastAttempt.repeated,true);assert.equal(r.view().lastAttempt.evidenceReason,'repeat_or_previously_exposed_item');
  assert.equal(r.state.evidence.length,1);assert.equal(r.view().journey.count,count);
});

test('a retry after skipped exposure is recorded as a repeat, not a fresh test',()=>{
  const r=setup();open(r);r.send('practice_skipped',{attemptId:'attempt-a'});
  r.send('practice_opened',{item,attemptId:'attempt-b'});r.send('practice_answered',{item,attemptId:'attempt-b',response:'genitive-singular'});
  assert.equal(r.view().lastAttempt.repeated,true);assert.equal(r.state.evidence.length,0);assert.equal(r.view().journey.completed.try_practice,true);
});

test('item version, source revision and anchor mismatches fail without an evidence update',()=>{
  for(const mutate of [i=>({...i,revision:'different'}),i=>({...i,source:{...source,revision:'different'}}),i=>({...i,source:{...source,anchor:'different'}})]) {
    const r=setup();open(r);answer(r,'genitive-singular',{item:mutate(clone(item))});assert.equal(r.state.evidence.length,0);assert.equal(r.view().activeAttempt.status,'open');
    assert.equal(r.view().lastEvent.reason,'answer_item_binding_mismatch');
  }
});

test('item content cannot change silently under the same revision',()=>{
  const r=setup();open(r);answer(r,'genitive-singular',{item:{...clone(item),prompt:'Different question'}});
  assert.equal(r.view().lastEvent.reason,'item_revision_conflict');assert.equal(r.state.evidence.length,0);
});

test('source revision change blocks scoring and returns the original version, never a newer anchor',()=>{
  const r=setup();open(r);const newer={...source,revision:'new-revision',anchor:'new-anchor'};r.send('source_opened',{source:newer});answer(r);
  assert.equal(r.view().lastEvent.reason,'source_revision_or_anchor_mismatch');assert.equal(r.state.evidence.length,0);
  r.send('return_to_source',{attemptId:'attempt-a'});assert.deepEqual(r.view().returnTarget,source);assert.deepEqual(r.view().currentSource,newer);
  assert.equal(r.view().returnResolutionRequired,true);assert.equal(r.view().journey.completed.return,false);
  r.send('source_opened',{source});assert.equal(r.view().returnResolutionRequired,false);assert.equal(r.view().journey.completed.return,true);
});

test('stale answer callback after reset cannot recreate an old attempt',()=>{
  let state=createState({now:BASE});state=applyEvent(state,{id:'stale-answer',type:'practice_answered',at:BASE+1000,item,attemptId:'old-attempt',response:'genitive-singular'});
  assert.equal(state.eventLog.at(-1).reason,'attempt_not_found');assert.equal(Object.keys(state.attempts).length,0);assert.equal(state.evidence.length,0);
});

test('attempt IDs cannot be reused and completed attempts cannot be answered twice',()=>{
  const r=setup();open(r);answer(r);answer(r);assert.equal(r.view().lastEvent.reason,'attempt_not_active');
  r.send('practice_opened',{item,attemptId:'attempt-a'});assert.equal(r.view().lastEvent.reason,'attempt_id_reused');assert.equal(r.state.evidence.length,1);
});

test('optional help is not required for later journey actions or access',()=>{
  const r=setup();open(r);answer(r);r.send('return_to_source',{attemptId:'attempt-a'});
  assert.deepEqual(r.view().journey.completed,{orient:true,use_help:false,try_practice:true,return:true});
  assert.equal(r.view().journey.level,3);assert.equal(r.view().journey.accessRestricted,false);
  r.send('help_opened',{source});assert.equal(r.view().journey.level,4);r.send('help_opened',{source});assert.equal(r.view().journey.level,4);
  assert.ok(r.view().availableActions.includes('practise_now'));
});

test('an unknown modality stays unscored and cannot populate other skill modalities',()=>{
  const r=setup();const other={...clone(item),id:'listening-item',modality:'listening'};
  r.send('practice_added',{item:other});assert.equal(getNextPractice(r.state),null);
  r.send('practice_opened',{item:other,attemptId:'audio'});r.send('practice_answered',{item:other,attemptId:'audio',response:'genitive-singular'});
  assert.equal(r.view().lastAttempt.scored,false);assert.equal(r.view().lastAttempt.correct,null);assert.equal(r.state.evidence.length,0);
  assert.equal(r.view().modalityEvidence.listening,'unknown');assert.equal(r.view().modalityEvidence.speaking,'unknown');
});

test('reminders require explicit opt-in and meaningful due practice',()=>{
  const r=setup();assert.equal(r.view().reminders.eligible,false);r.send('reminder_opt_in',{enabled:true});assert.equal(r.view().reminders.eligible,false);
  r.send('save',{source,saved:true});assert.equal(r.view().reminders.eligible,false);r.send('practice_added',{item});assert.equal(r.view().reminders.eligible,true);
  assert.equal(r.view().reminders.sendsNotification,false);r.send('reminder_opt_in',{enabled:false});assert.equal(r.view().reminders.eligible,false);
});

test('overnight quiet interval, invalid local clock, and exact boundaries are honored',()=>{
  const r=setup();r.send('practice_added',{item});r.send('reminder_opt_in',{enabled:true});
  assert.equal(r.view({minuteOfDay:22*60}).reminders.eligible,false);assert.equal(r.view({minuteOfDay:7*60+59}).reminders.eligible,false);
  assert.equal(r.view({minuteOfDay:8*60}).reminders.eligible,true);
  const invalid=createState({now:BASE,timeZone:'Bad/TimeZone'});assert.ok(deriveView(invalid).reminders.reasons.includes('local_time_unavailable'));
});

test('snooze and dismissal impose cooldowns without changing learning or journey',()=>{
  const r=setup();r.send('practice_added',{item});r.send('reminder_opt_in',{enabled:true});const count=r.view().journey.count;
  r.send('reminder_snooze',{until:BASE+HOUR});assert.equal(r.view().reminders.eligible,false);
  assert.equal(r.view({now:BASE+HOUR,minuteOfDay:720}).reminders.eligible,true);
  r.send('reminder_dismiss');assert.equal(r.view().reminders.eligible,false);
  const until=r.state.reminders.dismissedUntil;assert.equal(r.view({now:until,minuteOfDay:720}).reminders.eligible,true);
  assert.equal(r.view().journey.count,count);assert.equal(r.state.evidence.length,0);
});

test('reminder presentation is bounded, records no participation, and never sends',()=>{
  const r=setup();r.send('practice_added',{item});r.send('reminder_opt_in',{enabled:true});r.send('reminder_presented',{minuteOfDay:720});
  assert.equal(r.view().lastEvent.status,'applied');assert.ok(r.view().reminders.reasons.includes('presentation_cooldown'));
  r.send('reminder_presented',{minuteOfDay:720});assert.equal(r.view().lastEvent.reason,'reminder_not_eligible');
  assert.equal(r.state.evidence.length,0);assert.equal(r.view().counts.completedAttempts,0);
});

test('practice/offer/skip cooldowns suppress queue nudges but never block voluntary practice',()=>{
  const r=setup();r.send('practice_added',{item});r.send('practice_offered',{item});assert.equal(getNextPractice(r.state),null);
  open(r);r.send('practice_skipped',{attemptId:'attempt-a'});assert.equal(getNextPractice(r.state),null);
  const key=Object.keys(r.state.practiceQueue)[0];const due=r.state.practiceQueue[key].dueAt;
  assert.equal(getNextPractice(r.state,{now:due-1}),null);assert.equal(getNextPractice(r.state,{now:due}).id,item.id);
  r.send('practice_added',{item});assert.equal(r.state.practiceQueue[key].dueAt,due);
  r.send('practice_opened',{item,attemptId:'manual-before-due'});assert.equal(r.view().activeAttempt.id,'manual-before-due');
});

test('queue completion cooldown is independent of correctness',()=>{
  for(const response of ['genitive-singular','plural-subject']) {
    const r=setup();r.send('practice_added',{item});open(r);answer(r,response);
    const due=Object.values(r.state.practiceQueue)[0].dueAt;assert.equal(due-r.state.clock,DAY);assert.equal(getNextPractice(r.state),null);
  }
});

test('invalid events have no partial registration and malformed chronology is rejected',()=>{
  const r=setup();r.send('practice_added',{item,dueAt:BASE-1});assert.equal(Object.keys(r.state.items).length,0);assert.equal(Object.keys(r.state.practiceQueue).length,0);
  r.send('source_opened',{source,at:BASE-1});assert.equal(r.view().lastEvent.reason,'out_of_order_event');assert.equal(r.state.encounters.length,1);
});

test('Lens adapter retains raw values and unknowns without turning lookup flags into skill evidence',()=>{
  const raw={n:1,at:BASE,tool:'word',unit:'word',text:'книги',around:'ни одной книги',lang:'ru',base:'книга',form:'',full:false,heard:true,tr:false,answered:true};
  const adapted=adaptLensCapture(raw);assert.deepEqual(adapted.raw,raw);assert.equal(adapted.lookupAnswerReceived,true);assert.equal(adapted.audioRequested,true);
  assert.equal(adapted.audioPlayedSuccessfully,'unknown');assert.equal(adapted.translationWasVisible,'unknown');assert.equal(adapted.keyCardWasEnough,'unknown');
  assert.equal(adapted.source,null);assert.equal(adapted.assistance,'present');assert.deepEqual(adapted.executableSkillEvents,[]);assert.equal(adapted.modalityEvidence.speaking,'unknown');
  const empty=adaptLensCapture({answered:false,tr:false,heard:false,full:false});assert.equal(empty.assistance,'unknown');assert.equal(empty.language,'unknown');
});

test('an audio request alone does not establish that assistance or audio was delivered',()=>{
  const adapted=adaptLensCapture({answered:false,heard:true,tr:false,full:false});
  assert.equal(adapted.assistance,'unknown');assert.equal(adapted.assistanceRequested,true);assert.equal(adapted.audioPlayedSuccessfully,'unknown');
  assert.deepEqual(adapted.executableSkillEvents,[]);
});

test('a stale return from closed A cannot redirect active B to A source or close B',()=>{
  const r=setup();open(r);answer(r);
  const sourceB={...source,sourceId:'second-reading-source',revision:'r2',anchor:'second-occurrence'};
  const itemB={...clone(item),id:'second-reading-item',source:sourceB};
  r.send('source_opened',{source:sourceB});r.send('practice_opened',{item:itemB,attemptId:'attempt-b'});
  r.send('return_to_source',{attemptId:'attempt-a'});
  assert.equal(r.view().lastEvent.reason,'stale_attempt_callback');assert.equal(r.view().activeAttempt.id,'attempt-b');
  assert.equal(r.view().activeAttempt.status,'open');assert.deepEqual(r.view().returnTarget,sourceB);
  assert.equal(r.view().journey.completed.return,false);
  r.send('return_to_source',{attemptId:'attempt-b'});assert.deepEqual(r.view().returnTarget,sourceB);
  assert.equal(r.view().lastAttempt.status,'abandoned');assert.equal(r.view().journey.completed.return,true);
});

test('a stale help callback for closed A is rejected while B is active on the same source',()=>{
  const r=setup();open(r);answer(r);const priorEvidence=clone(r.state.evidence);
  const itemB={...clone(item),id:'fresh-item-b'};r.send('practice_opened',{item:itemB,attemptId:'attempt-b'});
  r.send('help_opened',{source,attemptId:'attempt-a'});
  assert.equal(r.view().lastEvent.reason,'stale_attempt_callback');assert.equal(r.state.attempts['attempt-a'].helpAfterResponse.length,0);
  assert.equal(r.view().activeAttempt.helpBeforeResponse.length,0);assert.deepEqual(r.state.evidence,priorEvidence);
  r.send('help_opened',{source,attemptId:'attempt-b'});
  r.send('practice_answered',{item:itemB,attemptId:'attempt-b',response:'genitive-singular'});
  assert.equal(r.view().lastAttempt.assistance,'assisted');assert.equal(r.view().lastAttempt.evidenceEligible,false);
  assert.deepEqual(r.state.evidence,priorEvidence);
  // Once B is closed, explicitly bound late help can safely append to A without rewriting it.
  r.send('help_opened',{source,attemptId:'attempt-a'});assert.equal(r.view().lastEvent.status,'applied');
  assert.equal(r.state.attempts['attempt-a'].helpAfterResponse.length,1);assert.equal(r.state.attempts['attempt-a'].assistance,'unaided');
  assert.deepEqual(r.state.evidence,priorEvidence);
});

test('generic return explicitly abandons an active attempt and retains its exact source',()=>{
  const r=setup();open(r);r.send('return_to_source');assert.equal(r.view().lastEvent.status,'applied');
  assert.equal(r.state.activeAttemptId,null);assert.equal(r.view().lastAttempt.status,'abandoned');
  assert.equal(r.view().lastAttempt.responseState,'missing');assert.deepEqual(r.view().returnTarget,source);
  assert.equal(r.view().journey.completed.try_practice,false);assert.equal(r.state.evidence.length,0);
  r.send('practice_opened',{item,attemptId:'after-return'});assert.equal(r.view().activeAttempt.id,'after-return');
});

test('normal navigation after a completed return refreshes the source target',()=>{
  const r=setup();open(r);answer(r);r.send('return_to_source',{attemptId:'attempt-a'});
  const next={...source,sourceId:'next-source',anchor:'next-anchor'};r.send('source_opened',{source:next});
  assert.deepEqual(r.view().returnTarget,next);assert.equal(r.view().returnResolutionRequired,false);
  r.send('return_to_source');assert.deepEqual(r.view().returnTarget,next);
});

test('prior source help is explicit metadata, separate from assistance during the response',()=>{
  const r=setup();r.send('help_opened',{source,kind:'gloss'});const help=r.state.helpEvents[0];open(r);answer(r);
  assert.equal(r.view().lastAttempt.assistance,'unaided');assert.equal(r.view().lastAttempt.helpBeforeResponse.length,0);
  assert.deepEqual(r.view().lastAttempt.priorContextHelp,[{eventId:help.eventId,at:help.at,kind:help.kind,phase:'outside_attempt',attemptId:null}]);
  assert.deepEqual(r.state.evidence[0].priorContextHelp,r.view().lastAttempt.priorContextHelp);
  r.send('help_opened',{source,attemptId:'attempt-a'});assert.equal(r.state.evidence[0].priorContextHelp.length,1);
});
