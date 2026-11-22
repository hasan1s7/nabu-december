import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { LANGUAGES, DAY } from '../public/nabu-core.js';
import { circuitCatalogue, circuitSnapshot, circuitTask, circuitSupport, circuitScore, runCircuitOperation } from '../public/nabu-circuit-core.js';
import * as Tasks from '../public/nabu-support-tasks.js';
import * as Cycle from '../public/nabu-support-cycle.js';
import * as Model from '../public/nabu-support-model.js';
import { validateMomentEvent, projectMoments } from '../public/nabu-moments.js';
import { createSupportFixture } from '../tools/support_cycle_fixtures.mjs';

const actor = { userId:'circuit-test-user', tenantId:null };
const at=1800000000000;
const base = extra => ({actor,now:at+100000,language:'es',contentId:'moment:dream',events:[],
  context:{goalMode:'practice',directions:['reading'],boundary:true,requested:true},...extra});
const snapshot = extra => circuitSnapshot(base(extra));
function keep(contentId='moment:dream',mode='practice',time=at-1000,userId=actor.userId){
  return {id:'circuit-keep-00000000001',contentId,version:1,kind:'moment',at:time,
    moment:{schemaVersion:1,userId,action:'keep',mode,source:null}};
}
function answer(f, taskId, correct=true, aid=false, extra={}) {
  const c=f.begin(taskId,extra);
  if(aid) f.open(c,'translation');
  const task=Tasks.supportTask(taskId);
  f.respond(c,{choice:correct?task.correctChoice:(task.correctChoice+1)%task.options.length});
  return c;
}

test('catalogue covers every registered language with real source, help and reviewed tasks',()=>{
  const catalogue=circuitCatalogue();
  assert.deepEqual(catalogue.languages.map(x=>x.code),LANGUAGES.map(x=>x[0]));
  for(const [language] of LANGUAGES){
    const scene=catalogue.scenes.find(s=>s.language===language);
    assert.ok(scene?.text && scene.helpAvailable && scene.reviewedTasks.length>=2,language);
    const s=circuitSnapshot(base({language,contentId:scene.contentId}));
    assert.equal(s.card.source.language,language);
    assert.equal(s.card.help.translationShown,false);
    assert.equal(s.selected.action,'recognition');
    assert.equal(Tasks.supportTask(s.selected.taskRef).language,language);
    assert.equal(s.belief.estimates.length,0);
  }
});
test('all registered languages preserve Keep and practice return with no invented listening or speaking',()=>{
  for(const scene of circuitCatalogue().scenes){
    const first=scene.reviewedTasks.find(t=>t.taskRef.id.endsWith(':first'));
    const f=createSupportFixture({actor,at});answer(f,first.taskRef.id);
    const s=circuitSnapshot(base({language:scene.language,contentId:scene.contentId,
      now:f.now+DAY+1,events:[keep(scene.contentId),...f.events]}));
    assert.equal(s.card.kept,true);assert.equal(s.card.practiceEnrolled,true);
    assert.equal(s.ladder.reading.demonstratedContexts,1);
    assert.equal(s.ladder.reading.retention.status,'due');
    assert.equal(s.ladder.listening.demonstratedContexts,0);
    assert.equal(s.ladder.speaking.demonstratedContexts,0);
  }
});
test('moments worker uses the existing scoped projection and preserves due time on repeat Keep',()=>{
  const saved=keep(), again={...keep(),id:'circuit-repeat-keep-0001',at:at+1000};
  const foreign=keep('moment:camille','practice',at,'someone-else');
  foreign.id='circuit-foreign-keep-001';
  const events=[again,foreign,saved], now=at+2000;
  const actual=runCircuitOperation({op:'moments',actor,now,events});
  const expected=projectMoments([saved,again],actor.userId,now)[0];
  assert.deepEqual(actual.moments,[{id:expected.id,version:expected.version,mode:expected.mode,
    dueAt:expected.dueAt,practiceSince:expected.practiceSince}]);
  assert.equal(actual.moments[0].dueAt,saved.at+DAY);
  assert.deepEqual(runCircuitOperation({op:'moments',actor:{...actor,tenantId:'team-one'},now,events}).moments,[]);
  assert.deepEqual(runCircuitOperation({op:'moments',actor,now:saved.at-1,events}).moments,[]);
  assert.equal(JSON.stringify(actual).includes('someone-else'),false);
});
test('accepted legacy fractional progress timestamps stay compatible without creating knowledge',()=>{
  const legacy={id:'legacy-fraction-00000001',contentId:'a-little-later',version:1,kind:'opened',at:at+0.5};
  const s=snapshot({events:[legacy]});
  assert.equal(s.belief.directJointObservations,0);
  assert.equal(s.evidenceSummary.responses,0);
  assert.equal(s.ladder.reading.demonstratedContexts,0);
  assert.equal(legacy.at,at+0.5);
  assert.deepEqual(runCircuitOperation({op:'moments',actor,now:at+1000,events:[legacy]}).moments,[]);
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first');
  for(const strict of [{...keep(),at:at+0.5},{...f.events[0],at:at+0.5},
    {...legacy,kind:'evidence'},{...legacy,evidence:{actor}}])
    assert.throws(()=>snapshot({events:[strict]}),/Invalid event reference/);
  for(const invalidAt of [NaN,Infinity,-0.5,'1700000000000.5'])
    assert.throws(()=>snapshot({events:[{...legacy,at:invalidAt}]}),/Invalid event reference/);
});
test('default policy waits with unknown knowledge and no unsolicited consent',()=>{
  const s=snapshot({context:{goalMode:'practice',directions:['reading'],boundary:true}});
  assert.equal(s.selected.action,'continue');
  assert.ok(s.selected.reasonCodes.includes('unsolicited-disabled'));
  assert.equal(s.evidenceSummary.knowledgeFromNonClicks,false);
  assert.deepEqual(s.belief.unknownDirections,['reading','listening','writing','speaking']);
  assert.ok(s.candidates.every(c=>c.learningGain===null));
});
test('requested explanation bypasses unsolicited budget and busy gates',()=>{
  const s=snapshot({context:{goalMode:'understand',requested:true,busy:true,boundary:false},
    preferences:{unsolicitedEnabled:false,maxPerSession:0,maxSecondsPerSession:0},
    burden:{deliveredCount:100,estimatedSeconds:500,lastDeliveredAt:at+99999}});
  assert.equal(s.selected.action,'explain');
  assert.equal(s.belief.learningGain,null);
  assert.equal(s.evidenceSummary.responses,0);
  assert.equal(s.evidenceSummary.assistedResponses,0);
});
test('unsolicited practice respects enrollment, boundary, count, time and minimum gap',()=>{
  const common={events:[keep()],context:{goalMode:'practice',boundary:true},preferences:{unsolicitedEnabled:true}};
  assert.equal(snapshot(common).selected.action,'recognition');
  const cases=[
    {context:{goalMode:'practice',boundary:false},reason:'wait-for-boundary'},
    {context:{goalMode:'practice',boundary:true,busy:true},reason:'learner-busy'},
    {burden:{deliveredCount:3},reason:'interruption-count-limit'},
    {burden:{estimatedSeconds:120},reason:'interruption-time-limit'},
    {burden:{lastDeliveredAt:at+99999},reason:'minimum-gap'},
    {events:[keep('moment:dream','reference')],reason:'practice-not-enrolled'},
  ];
  for(const {reason,...change} of cases){
    const s=snapshot({...common,...change});assert.equal(s.selected.action,'continue');
    assert.ok(s.selected.reasonCodes.includes(reason),reason);
  }
});
test('immediate understand/browse goal suppresses statistically tempting practice',()=>{
  for(const goalMode of ['understand','browse']){
    const s=snapshot({events:[keep()],context:{goalMode,boundary:true},preferences:{unsolicitedEnabled:true}});
    assert.equal(s.selected.action,'continue');
    assert.ok(s.candidates.filter(c=>c.taskRef&&c.action!=='bridge').every(c=>!c.eligible));
  }
});
test('source scopes do not substitute exercises for arbitrary captured text in any language',()=>{
  for(const [language] of LANGUAGES){
    const contentId='moment:own:'+'a'.repeat(64);
    const s=snapshot({contentId,language,source:{contentId,language,title:'My source',text:'A private excerpt',origin:'learner'}});
    assert.equal(s.card.kept,false);assert.equal(s.card.source.text,'A private excerpt');
    assert.equal(s.card.practice.available,false);assert.equal(s.card.targetIds.length,0);
    assert.equal(s.selected.action,'continue');
    assert.equal(s.candidates.some(c=>c.taskRef),false);
  }
});
test('keeping an excerpt preserves the original intake passage, UTF16 selection and context',()=>{
  const contentId='moment:own:'+'b'.repeat(64), pieceId='c'.repeat(64);
  const text='\ud83d\udcd6 Anoche tuve un sueño. Volví a la casa junto al mar.';
  const selectedText='un sueño', offset=text.indexOf(selectedText), endOffset=offset+selectedText.length;
  const source={contentId,language:'es',title:'My passage',text,selectedText,origin:'learner',pieceId,offset,endOffset,seconds:null};
  const before=snapshot({contentId,source});
  const saved=keep(contentId);
  saved.moment.source={pieceId,origin:'learner',title:'My passage',text:selectedText,language:'es',offset,seconds:null};
  validateMomentEvent(saved);
  const after=snapshot({contentId,source,events:[saved]});
  assert.equal(after.card.kept,true);
  assert.deepEqual(after.card.source,before.card.source);
  assert.equal(after.card.source.text,text);
  assert.equal(after.card.source.phrase,selectedText);
  assert.equal(after.card.source.context,text);
  assert.equal(after.card.source.offset,offset);
  assert.equal(after.card.source.endOffset,endOffset);
  assert.equal(after.card.practice.available,false);
  assert.equal(after.candidates.some(c=>c.taskRef),false);
  assert.throws(()=>snapshot({contentId,source:{...source,offset:offset-1}}),/selection mismatch/);
});
test('explicit source and language mismatches are rejected',()=>{
  assert.throws(()=>snapshot({language:'fr'}),/language mismatch/);
  assert.throws(()=>snapshot({contentId:'unknown'}),/not available/);
  assert.throws(()=>snapshot({contentId:'own',source:{contentId:'other',language:'es',title:'Title',text:'Text'}}),/identity mismatch/);
});
test('support scopes filter foreign users and tenants, and moments never acquire implicit tenant attribution',()=>{
  const f=createSupportFixture({actor:{userId:'other',tenantId:null},at});answer(f,'moment-task:dream:first');
  const s=snapshot({events:[keep('moment:dream','practice',at,'other'),...f.events]});
  assert.equal(s.card.kept,false);assert.equal(s.belief.directJointObservations,0);
  const t=snapshot({actor:{...actor,tenantId:'team-one'},events:[keep()]});
  assert.equal(t.card.kept,false);
});
test('assisted correctness remains a separate condition and cannot promote the independent ladder',()=>{
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first',true,true);
  const s=snapshot({events:f.events,now:f.now});
  assert.equal(s.ladder.reading.demonstratedContexts,0);
  assert.equal(s.evidenceSummary.assistedResponses,1);
  assert.equal(s.belief.estimates.length,1);assert.equal(s.belief.estimates[0].independent,false);
  assert.equal(s.belief.calibrated,false);assert.equal(s.belief.inferenceRole,'comparator-and-uncertainty');
  const direct=Cycle.projectSupportEvidence(f.events,{actor,resolveTask:Tasks.supportTask,resolveAnalysis:Tasks.supportAnalysis,now:f.now});
  const model=Model.fitSupportModel(direct,{now:f.now});
  assert.deepEqual(s.belief.estimates[0].atObservation,model.estimates[0].atObservation);
});
test('fresh independent answer changes the next reviewed context without spreading to neighbors',()=>{
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first');
  const s=snapshot({events:f.events,now:f.now});
  assert.equal(s.selected.taskRef.id,'moment-task:dream:next');
  assert.equal(s.ladder.reading.demonstratedContexts,1);
  const french=circuitSnapshot(base({contentId:'moment:camille',language:'fr',events:f.events,now:f.now}));
  assert.equal(french.belief.directJointObservations,0);
  assert.equal(french.ladder.reading.demonstratedContexts,0);
});
test('failed answer can change a prepared recognition recommendation to targeted explanation',()=>{
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first',false);
  const s=snapshot({events:[keep(),...f.events],now:f.now,context:{goalMode:'practice',boundary:true},preferences:{unsolicitedEnabled:true}});
  assert.equal(s.selected.action,'explain');assert.ok(s.selected.reasonCodes.includes('repair-after-assessed-difficulty'));
  assert.equal(s.ladder.reading.demonstratedContexts,0);
});
test('same-day practice does not postpone the separate retention due time',()=>{
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first');
  const original=snapshot({events:f.events,now:f.now}).ladder.reading.retention.dueAt;
  f.now+=1000;answer(f,'moment-task:dream:next');
  const s=snapshot({events:f.events,now:f.now});
  assert.equal(s.ladder.reading.demonstratedContexts,2);
  assert.equal(s.ladder.reading.retention.dueAt,original);
  assert.equal(s.ladder.reading.retention.delayedIndependentCorrect,0);
  f.now+=DAY+1;answer(f,'moment-task:dream:first');
  const delayed=snapshot({events:f.events,now:f.now});
  assert.equal(delayed.ladder.reading.retention.delayedIndependentCorrect,1);
});
test('repeat inside the same episode is not another joint measurement',()=>{
  const f=createSupportFixture({actor,at}),c=answer(f,'moment-task:dream:first');
  answer(f,'moment-task:dream:next',true,false,{episodeId:c.episodeId,parent:c.parent});
  const s=snapshot({events:f.events,now:f.now});
  assert.equal(s.belief.directJointObservations,1);
  assert.ok(s.evidenceSummary.excluded.some(e=>e.reasons.includes('dependent-episode-repeat')));
  assert.equal(s.evidenceSummary.assistedResponses,0);
  assert.equal(s.evidenceSummary.nonIndependentResponses,1);
  assert.equal(s.ladder.reading.sameDay.assistedResponses,0);
});
test('duplicate and reordered input produces the same snapshot; future evidence is excluded',()=>{
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first');
  const a=snapshot({events:f.events,now:f.now});
  const b=snapshot({events:[...f.events,...f.events].reverse(),now:f.now});
  assert.deepEqual(a,b);
  assert.equal(snapshot({events:f.events,now:at-1}).belief.directJointObservations,0);
});
test('worker rescores bounded legacy assessment against the actual authored answer',()=>{
  const f=createSupportFixture({actor,at});answer(f,'moment-task:dream:first',false);
  const response=f.events.find(e=>e.cycle.observation==='response');
  response.cycle.scoring.outcome='correct';response.cycle.scoring.score=1;
  const s=snapshot({events:f.events,now:f.now});
  assert.equal(s.ladder.reading.latestOutcome,'incorrect');
  assert.equal(s.ladder.reading.demonstratedContexts,0);
});
test('frozen menu cannot introduce a new candidate at delivery; waiting remains available',()=>{
  const s=snapshot({allowedCandidateIds:['save']});assert.equal(s.selected.action,'continue');
  assert.ok(s.candidates.filter(c=>c.taskRef).every(c=>!c.eligible&&c.reasons.includes('outside-prepared-menu')));
  const requested=snapshot({allowedCandidateIds:['save'],context:{goalMode:'understand',requested:true,requestedAction:'explain'}});
  assert.equal(requested.selected.action,'continue');
});
test('audio restriction and direction choices remain active for explicit requests',()=>{
  const s=snapshot({contentId:'moment:camille',language:'fr',context:{goalMode:'practice',requested:true,directions:['listening']},preferences:{allowAudio:false}});
  assert.equal(s.selected.action,'continue');
  assert.ok(s.candidates.find(c=>c.taskRef?.id==='moment-task:camille:listen').reasons.includes('audio-unavailable-or-disabled'));
});
test('safe task display omits rubrics and hidden answer-revealing aids',()=>{
  const t=circuitTask({taskRef:{id:'moment-task:camille:write',version:1}});
  for(const key of ['correctChoice','rubric','accepted','explanation','meaning']) assert.equal(Object.hasOwn(t,key),false);
  assert.equal(t.source,null);assert.equal(t.sourceHidden,true);
  assert.equal(t.supports.find(s=>s.id==='example').text,undefined);
  const support=circuitSupport({taskRef:t.taskRef,supportId:'example'});
  assert.ok(support.support.text);
});
test('trusted scoring uses versioned rubric and returns abstention for unknown free-form answers',()=>{
  const taskRef={id:'moment-task:dream:first',version:1};
  assert.equal(circuitScore({taskRef,response:{choice:1}}).scoring.outcome,'correct');
  assert.throws(()=>circuitScore({taskRef,response:{choice:1,mastered:true}}));
  const write={id:'moment-task:camille:write',version:1};
  assert.equal(circuitScore({taskRef:write,response:{answer:'An unrecognized sentence'}}).scoring.outcome,'abstain');
});
test('invalid bounds fail closed and stdout worker returns one JSON object without shell evaluation',()=>{
  assert.throws(()=>snapshot({events:Array(8001).fill({})}),/bound/);
  assert.throws(()=>snapshot({preferences:{maxPerSession:-1}}));
  assert.throws(()=>runCircuitOperation({op:'exec',cmd:'ignored'}),/Unknown/);
  const r=spawnSync(process.execPath,['tools/circuit_worker.mjs'],{input:JSON.stringify({op:'catalogue'}),encoding:'utf8'});
  assert.equal(r.status,0);assert.equal(JSON.parse(r.stdout).languages.length,LANGUAGES.length);
  const oversized=spawnSync(process.execPath,['tools/circuit_worker.mjs'],{input:'x'.repeat(2*1024*1024+1),encoding:'utf8'});
  assert.equal(oversized.status,2);assert.match(JSON.parse(oversized.stdout).detail,/byte limit/);
  assert.equal(oversized.stderr,'');
});
