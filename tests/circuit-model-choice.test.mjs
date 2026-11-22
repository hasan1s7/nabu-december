import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES,DAY} from '../public/nabu-core.js';
import {circuitCatalogue,circuitSnapshot} from '../public/nabu-circuit-core.js';
import {createSupportFixture} from '../tools/support_cycle_fixtures.mjs';
import * as Tasks from '../public/nabu-support-tasks.js';

const actor={userId:'day-one-policy-fixture',tenantId:null};
const at=1800000000000;
// Explicit synthetic device-voice capability for the authored device-voice task.
const playback=circuitCatalogue().scenes.find(s=>s.language==='fr').reviewedTasks.find(t=>t.playback).playback;
const clientCapabilities={schemaVersion:1,renderers:['text','speech-synthesis'],responseModes:['choice','text'],
  playableAssets:[{id:playback.id,version:playback.version,kind:playback.kind}]};
function history({count=1,correct=true,assisted=false}={}) {
  const f=createSupportFixture({actor,at});
  for(let i=0;i<count;i++) {
    f.now+=DAY+1;
    const task=Tasks.supportTask('moment-task:camille:first');
    const attempt=f.begin(task.id);
    if(assisted)f.open(attempt,'translation');
    f.respond(attempt,{choice:correct?task.correctChoice:0});
  }
  return f;
}
function snapshot(f,extra={}) {
  return circuitSnapshot({actor,now:f?.now??at,language:'fr',contentId:'moment:camille',
    events:f?.events??[],context:{requested:true,goalMode:'practice',directions:['reading','listening'],clientCapabilities},
    preferences:{allowAudio:true},...extra});
}

test('all registered languages have a scoped forecast path without fabricated independent evidence',()=>{
  const catalogue=circuitCatalogue();
  for(const [language] of LANGUAGES) {
    const scene=catalogue.scenes.find(s=>s.language===language);
    const s=snapshot(null,{language,contentId:scene.contentId});
    assert.equal(s.decisionPolicy.mode,'transparent-rule',language);
    assert.equal(s.decisionPolicy.fallbackReason,'no-direct-independent-evidence');
    assert.ok(s.decisionPolicy.forecasts.length>0,language);
    assert.ok(s.decisionPolicy.forecasts.every(f=>f.priorResponses===0&&f.eventIds.length===0));
    assert.ok(s.decisionPolicy.forecasts.every(f=>Tasks.supportTask(f.taskRef).language===language));
    assert.equal(s.decisionPolicy.learningGain,null);
    assert.equal(s.decisionPolicy.retentionGain,null);
    assert.equal(s.evidenceSummary.responses,0);
  }
});

test('requested choice uses conditional posterior while retaining a different simple comparator',()=>{
  const f=history(),s=snapshot(f);
  assert.equal(s.decisionPolicy.mode,'conditional-model');
  assert.equal(s.belief.inferenceRole,'requested-practice-routing');
  assert.equal(s.selected.taskRef.id,'moment-task:camille:listen');
  assert.equal(s.decisionPolicy.simpleComparator.candidateId,'task:moment-task:camille:next@1');
  assert.equal(s.decisionPolicy.changedFromComparator,true);
  assert.ok(s.selected.reasonCodes.includes('conditional-model-task-choice'));
  const selected=s.decisionPolicy.forecasts.find(x=>x.candidateId===s.selected.candidateId);
  const comparator=s.decisionPolicy.forecasts.find(x=>x.candidateId===s.decisionPolicy.simpleComparator.candidateId);
  assert.ok(selected.loss<comparator.loss);
  assert.equal(selected.priorResponses,0,'Reading evidence must not turn into listening observations.');
  assert.ok(comparator.eventIds.includes(f.events.find(e=>e.cycle.observation==='response').id));
});

test('different observed answers change posterior routing under the same declared objective',()=>{
  const successful=snapshot(history({count:8,correct:true}));
  const unsuccessful=snapshot(history({count:8,correct:false}));
  assert.equal(successful.decisionPolicy.mode,'conditional-model');
  assert.equal(unsuccessful.decisionPolicy.conditionalComparator.mode,'conditional-model');
  assert.equal(successful.selected.taskRef.id,'moment-task:camille:next');
  assert.equal(unsuccessful.decisionPolicy.conditionalComparator.candidateId,'task:moment-task:camille:listen@1');
  assert.equal(unsuccessful.selected.action,'explain','Recorded difficulty now selects executable repair before another check.');
  assert.equal(successful.decisionPolicy.targetFullCreditProbability,unsuccessful.decisionPolicy.targetFullCreditProbability);
  const read=s=>s.decisionPolicy.forecasts.find(x=>x.taskRef.id==='moment-task:camille:first');
  assert.equal(read(successful).priorResponses,8);
  assert.equal(read(unsuccessful).priorResponses,8);
  assert.ok(read(successful).predictedFullCredit.mean>read(unsuccessful).predictedFullCredit.mean);
});

test('help, non-clicks and foreign evidence cannot initialize independent model routing',()=>{
  const f=history({assisted:true}),s=snapshot(f);
  assert.equal(s.decisionPolicy.mode,'transparent-rule');
  assert.ok(s.decisionPolicy.forecasts.every(f=>f.priorResponses===0));
  const empty=snapshot(null,{events:[{id:'a-visible-encounter',at,kind:'opened',contentId:'moment:camille',version:1}]});
  assert.equal(empty.evidenceSummary.responses,0);
  assert.equal(empty.decisionPolicy.mode,'transparent-rule');
  const independent=history();
  const foreign=snapshot(independent,{actor:{userId:'different-owner',tenantId:null}});
  assert.equal(foreign.decisionPolicy.mode,'transparent-rule');
  assert.ok(foreign.decisionPolicy.forecasts.every(f=>f.eventIds.length===0));
});

test('model routing cannot override request, audio permission, frozen menu or unsolicited gates',()=>{
  const f=history();
  const restricted=snapshot(f,{preferences:{allowAudio:false}});
  assert.notEqual(restricted.selected.taskRef?.id,'moment-task:camille:listen');
  const reading=snapshot(f,{context:{requested:true,goalMode:'practice',directions:['reading']}});
  assert.equal(reading.decisionPolicy.mode,'transparent-rule');
  const explain=snapshot(f,{context:{requested:true,requestedAction:'explain',goalMode:'practice',directions:['reading','listening']}});
  assert.equal(explain.selected.action,'explain');
  const frozen=snapshot(f,{allowedCandidateIds:['task:moment-task:camille:next@1']});
  assert.equal(frozen.selected.taskRef.id,'moment-task:camille:next');
  const noConsent=snapshot(f,{context:{goalMode:'practice',boundary:true,directions:['reading','listening']}});
  assert.equal(noConsent.selected.action,'continue');
  assert.equal(noConsent.decisionPolicy.mode,'transparent-rule');
});

test('model choice replays deterministically and never substitutes tasks for private media',()=>{
  const f=history(),before=structuredClone(f.events),a=snapshot(f);
  const b=snapshot(f,{events:[...f.events,...f.events].reverse()});
  assert.deepEqual(a,b);assert.deepEqual(f.events,before);
  const contentId='moment:own:'+'e'.repeat(64);
  const privateSource=snapshot(f,{contentId,language:'zh-CN',source:{contentId,language:'zh-CN',title:'Original rehearsal fixture',text:'今天我想慢慢唱。',origin:'learner'}});
  assert.equal(privateSource.card.practice.available,false);
  assert.equal(privateSource.selected.action,'continue');
  assert.deepEqual(privateSource.decisionPolicy.forecasts,[]);
});
