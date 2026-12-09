import test from 'node:test';
import assert from 'node:assert/strict';
import {createExerciseEvent,createReviewedRecordingEvent,dueQueue,selectExercises} from './aligned-exercises.mjs';

const targetId = 'fr/negation';
const learnerId = 'reader-1';
const anchor = {sourceId:'fr/source',edition:1,sourceLanguage:'fr',occurrenceId:'ne-pas',contextId:'fr/source'};
const now = 1_000_000;
const day = 86_400_000;
const base = {
  sourceLanguage:'fr',stimulusLanguage:'fr',responseLanguage:'en',promptLanguage:'en',stimulus:'Listen to the sentence.',
  move:'fresh',prompt:'What did the speaker say?',targetIds:[targetId],ambiguity:'One meaning at one occurrence.',
};
function listening(id) {
  const observed = {targetId,skill:'recognition',modality:'listening'};
  return {...base,id,contextId:id,format:'choice',options:['Open','Closed'],answer:{status:'authored',accepted:['Closed']},
    audio:{id,src:'./audio/'+id+'.mp3',transcript:'La porte '+id,voice:'synthetic French',language:'fr',durationMs:2000},
    demands:[observed],supports:[observed]};
}
function speaking(id) {
  const observed = {targetId,skill:'production',modality:'speaking'};
  return {...base,id,contextId:id,stimulus:'Say the phrase in '+id,responseLanguage:'fr',format:'recording',move:'use',
    answer:{method:'human-rubric',status:'authored',accepted:[],rubric:{id:'fr/negation',version:1,criteria:['Produces the negation.']}},
    demands:[observed],supports:[observed]};
}
function journal(exercise) {
  const rows=[];
  function write(kind,offset,details={}) {
    const event=createExerciseEvent({learnerId,kind,at:now+offset,id:'event-'+rows.length,
      anchor,...(kind==='show'?{exercise}:{attemptId:rows[0].id}),...details},rows);
    rows.push(event);
    return event;
  }
  write('show',0);
  return {rows,write};
}
const hash='f'.repeat(64);
const recorded={sha256:hash,mimeType:'audio/webm;codecs=opus',bytes:5024,durationMs:1550};
const playback={assetId:'first',durationMs:2000,playedMs:2000,completed:true,playbackRate:1};
const spokenResponse={response:'sha256:'+hash,shown:{recording:recorded}};

test('listening evidence requires normal full playback of the pinned recording before the first answer',() => {
  const exercise=listening('first'), other=listening('second');
  const {write,rows}=journal(exercise);
  assert.equal(rows[0].shown.mediaId,'first');
  assert.notEqual(rows[0].shown.stimulus,exercise.audio.transcript);
  assert.throws(()=>write('answer',30,{response:'Closed'}),/complete recording/);
  assert.throws(()=>write('playback',500,{shown:playback}),/completed playback/);
  for (const change of [{assetId:'second'},{durationMs:1000},{playedMs:1200},{completed:false},{playbackRate:3}])
    assert.throws(()=>write('playback',2100,{shown:{...playback,...change}}),/completed playback/);
  write('playback',2200,{shown:playback});
  const first=write('answer',2400,{response:'Closed'});
  assert.equal(first.independent,true);
  assert.deepEqual(first.playbackIds,['event-1']);
  let due=dueQueue(rows,learnerId)[0];
  assert.equal(due.dueAt,now+2400+2*day);
  const filter={learnerId,now:due.dueAt,targetIds:[targetId],goal:'review',events:rows,exercises:[exercise,other,speaking('talk')]};
  assert.equal(selectExercises(filter).next.id,other.id);
  assert.equal(selectExercises({...filter,mediaCapabilities:{canPlay:false}}).next,null);
});

test('replaying a listening stimulus or opening a transcript supplies assisted exposure',() => {
  for (const repeated of [true,false]) {
    const {write,rows}=journal(listening('first'));
    write('playback',2000,{shown:playback});
    if (repeated) write('playback',4000,{shown:playback});
    else write('hint',3900,{shown:{text:'La porte first'}});
    const first=write('answer',4100,{response:'Closed'});
    assert.equal(first.independent,false);
    assert.equal(dueQueue(rows,learnerId)[0].independentCount,0);
  }
});

test('abandoned playback and a transcript opened before playback each consume the fresh context',() => {
  for (const kind of ['hint','playback-start']) {
    const first=listening('first'), other=listening('second');
    const {write,rows}=journal(first);
    write(kind,500,{shown:kind==='hint' ? {kind:'transcript',text:first.audio.transcript} : {assetId:first.audio.id}});
    write('skip',1000);
    const filter={learnerId,now:now+1001,targetIds:[targetId],goal:'review',events:rows,exercises:[first,other]};
    assert.equal(selectExercises(filter).next.id,other.id);
    assert.equal(selectExercises({...filter,exercises:[{...other,responseLanguage:'fr'}]}).next,null);
  }
  const {write}=journal(listening('first'));
  write('playback-start',100,{shown:{assetId:'first'}});
  write('playback-start',600,{shown:{assetId:'first'}});
  write('playback',2600,{shown:playback});
  assert.equal(write('answer',2700,{response:'Closed'}).independent,false);
});

test('spoken submission is unscored until the independently reviewed first audio matches its frozen rubric',() => {
  const ex=speaking('speak');
  const {write,rows}=journal(ex);
  assert.throws(()=>write('answer',1000,{response:'Recognized transcript'}),/recording digest/);
  const first=write('answer',2000,spokenResponse);
  assert.equal(first.grade,'pending_review');
  assert.equal(first.independent,false);
  assert.equal(dueQueue(rows,learnerId)[0].independentCount,0);
  const review={learnerId,id:'review',reviewerId:'reviewer-9',at:now+3*day,attemptId:rows[0].id,
    answerId:first.id,sha256:hash,verdict:'match',rubricId:'fr/negation',rubricVersion:1};
  assert.throws(()=>write('review',3000,{...review}),/Unknown exercise event/);
  for (const change of [{reviewerId:learnerId},{rubricVersion:2},{sha256:'0'.repeat(64)},{stream:'replay'},{answerId:'different'}])
    assert.throws(()=>createReviewedRecordingEvent({...review,...change},rows));
  const approved=createReviewedRecordingEvent(review,rows);
  rows.push(approved);
  assert.throws(()=>createReviewedRecordingEvent(review,rows));
  const before=dueQueue(rows,learnerId,review.at-1)[0],after=dueQueue(rows,learnerId,review.at)[0];
  assert.equal(before.independentCount,0);
  assert.equal(after.independentCount,1);
  assert.equal(after.modality,'speaking');
  assert.equal(after.dueAt,first.at+2*day);
  assert.equal(after.lastEventId,approved.id);
  assert.equal(selectExercises({learnerId,events:rows,exercises:[speaking('new-task')],targetIds:[targetId],
    mediaCapabilities:{canRecord:false}}).next,null);
});

test('a human score on an assisted spoken response never creates an independent observation',() => {
  const {write,rows}=journal(speaking('speak'));
  write('hint',100,{shown:{text:'ne ... pas'}});
  const first=write('answer',2000,spokenResponse);
  const review=createReviewedRecordingEvent({learnerId,id:'review',reviewerId:'reviewer-9',at:now+2100,
    attemptId:rows[0].id,answerId:first.id,sha256:hash,verdict:'match',rubricId:'fr/negation',rubricVersion:1},rows);
  assert.equal(dueQueue([...rows,review],learnerId)[0].independentCount,0);
});
