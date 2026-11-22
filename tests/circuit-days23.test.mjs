import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY,LANGUAGES} from '../public/nabu-core.js';
import {circuitSnapshot,circuitCatalogue} from '../public/nabu-circuit-core.js';
import {createSupportFixture} from '../tools/support_cycle_fixtures.mjs';
import {supportTask} from '../public/nabu-support-tasks.js';

const actor={userId:'days23-synthetic-observer',tenantId:null},at=1800000000000;
const ref=s=>({contentId:s.contentId,version:s.version,language:s.language});
const base=(f,extra={})=>circuitSnapshot({actor,now:f?.now??at,events:f?.events||[],language:'fr',contentId:'moment:camille',
  context:{requested:true,goalMode:'practice',directions:['reading','listening','writing']},preferences:{allowAudio:true},...extra});

test('ordinary default clients keep executable choices in every registered language',()=>{
  const cat=circuitCatalogue();
  for(const [language] of LANGUAGES){
    const source=cat.scenes.find(s=>s.language===language),s=base(null,{language,contentId:source.contentId});
    assert.equal(s.card.practice.available,true);
    assert.ok(s.candidates.filter(c=>c.eligible&&c.taskRef).every(c=>c.requiredCapabilities.input==='written'));
    assert.ok(s.selected.action==='recognition'||s.selected.action==='recall');
  }
});

test('recent answer-revealing help prevents a clean day-later retention label',()=>{
  const f=createSupportFixture({actor,at}),task=supportTask('moment-task:camille:first');
  const first=f.begin(task.id);f.respond(first,{choice:task.correctChoice});
  const firstTime=f.now;
  f.now=firstTime+DAY-3600000;
  const helped=f.begin(task.id,{readOnly:true});f.open(helped,'translation');
  const helpTime=f.now;
  f.now=firstTime+DAY+1000;
  const later=f.begin(task.id);f.respond(later,{choice:task.correctChoice});
  const s=base(f);
  assert.equal(s.ladder.reading.retention.delayedIndependentCorrect,0);
  assert.equal(s.ladder.reading.retention.lastRelevantExposureAt,helpTime);
  assert.equal(s.ladder.reading.retention.outsidePractice,'unobserved');
  assert.ok(s.ladder.reading.retention.dueAt>=helpTime+DAY);
});

test('an assessment audio stimulus is not mistaken for prior answer-revealing study',()=>{
  const f=createSupportFixture({actor,at}),task=supportTask('moment-task:camille:listen');
  let attempt=f.begin(task.id);f.respond(attempt,{choice:task.correctChoice});
  f.now+=DAY+1000;attempt=f.begin(task.id);f.respond(attempt,{choice:task.correctChoice});
  const s=base(f);
  assert.equal(s.ladder.listening.retention.delayedIndependentCorrect,1);
});

test('support-dependent success produces a concrete repair while immediate goals preserve choice',()=>{
  const f=createSupportFixture({actor,at}),task=supportTask('moment-task:camille:first');
  let a=f.begin(task.id);f.open(a,'translation');f.respond(a,{choice:task.correctChoice});
  f.now+=DAY+1000;a=f.begin(task.id);f.respond(a,{choice:0});
  const repair=base(f);
  assert.equal(repair.selected.action,'explain');
  assert.equal(repair.selected.delivery.kind,'contextual-help');
  assert.equal(repair.selected.assistancePlan.supportId,'translation');
  assert.ok(repair.selected.reasonCodes.includes('support-dependent-success-repair'));
  assert.equal(repair.selected.assistancePlan.inferredCause,null);
  const understand=base(f,{context:{requested:true,goalMode:'understand',directions:['reading']}});
  assert.equal(understand.selected.action,'explain');
  assert.equal(understand.decisionPolicy.adaptation.reasonCodes[0],'immediate-understanding-goal-preserved');
  const explicit=base(f,{context:{requested:true,requestedAction:'recognition',goalMode:'practice',directions:['reading']}});
  assert.equal(explicit.selected.action,'recognition');
});

test('authored reading and listening tasks with different demands are not called matched written versions',()=>{
  const f=createSupportFixture({actor,at}),written=supportTask('moment-task:camille:first'),audio=supportTask('moment-task:camille:listen');
  let a=f.begin(written.id);f.respond(a,{choice:written.correctChoice});
  f.now+=DAY+1000;a=f.begin(audio.id);f.respond(a,{choice:0});
  const repair=base(f);
  assert.equal(repair.selected.action,'explain');
  assert.deepEqual(repair.selected.delivery.taskRef,{id:audio.id,version:audio.version});
  assert.equal(repair.selected.assistancePlan.supportId,'transcript');
  assert.equal(repair.selected.assistancePlan.observedContrast,'help-after-unaided-difficulty');
  assert.equal(repair.decisionPolicy.adaptation.evidenceEventIds.length,1);
  assert.doesNotMatch(repair.selected.assistancePlan.explanation,/matched written|written version/);
});

test('bounded repair chooses a real source bridge at a boundary and changes with available time',()=>{
  const f=createSupportFixture({actor,at});
  for(const id of ['moment-task:camille:first','moment-task:camille:next','moment-task:camille:first']){
    f.now+=DAY+1000;const a=f.begin(id);f.respond(a,{choice:0});
  }
  const source=circuitCatalogue().scenes.find(s=>s.language==='fr');
  const sourcePreparation={bridges:[{id:'bridge:segment-1',segmentId:'segment-1',estimatedSeconds:20,
    sourceRef:ref(source),position:{selectionStart:0,selectionEnd:10,seconds:null}}]};
  const full=base(f,{sourcePreparation,context:{requested:true,goalMode:'practice',boundary:true,directions:['reading'],helpSecondsRemaining:30}});
  assert.equal(full.selected.action,'bridge');
  assert.equal(full.selected.delivery.segmentId,'segment-1');
  const short=base(f,{sourcePreparation,context:{requested:true,goalMode:'practice',boundary:true,directions:['reading'],helpSecondsRemaining:15}});
  assert.equal(short.selected.action,'explain');
  assert.equal(full.decisionPolicy.learningGain,null);
});
