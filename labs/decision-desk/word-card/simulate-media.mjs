// Run against the assembled bank. Decode each shipped audio asset to PCM with
// FFmpeg and replay deterministic learner actions in memory on a synthetic clock.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {documents,exercises,alignmentGraph} from './alignment-packs/index.mjs';
import {voiceAssets} from './alignment-packs/voice-assets.mjs';
import {makePin,restorePin} from './alignment.mjs';
import {createExerciseEvent,createReviewedRecordingEvent,dueQueue,selectExercises} from './aligned-exercises.mjs';

const startTime = Date.UTC(2026,11,9,10);
const day = 86400_000;
const clipData = new Map();
function decode(clip) {
  if (clipData.has(clip.id)) return clipData.get(clip.id);
  const file = fileURLToPath(new URL(clip.src,import.meta.url));
  const expected = voiceAssets[basename(file,'.mp3')];
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),expected?.sha256,
    'Encoded recording differs from the shipped manifest: '+file);
  const hz = 16000;
  const pcm = execFileSync('ffmpeg',['-nostdin','-v','error','-i',file,'-f','s16le','-ac','1','-ar',String(hz),'pipe:1'],
    {maxBuffer:16*1024*1024});
  let peak = 0;
  for (let i=0;i+1<pcm.length;i+=2) peak=Math.max(peak,Math.abs(pcm.readInt16LE(i)));
  assert.ok(peak > 200,'Empty or silent audio '+file);
  const durationMs = Math.round(pcm.length / 2 / hz * 1000);
  assert.ok(Math.abs(durationMs - clip.durationMs) <= Math.max(150,.05*clip.durationMs),'Wrong duration '+clip.id);
  const data = {durationMs,pcmSha256:createHash('sha256').update(pcm).digest('hex'),peak,bytes:pcm.length};
  clipData.set(clip.id,data);
  return data;
}

const groups = new Map();
for (const exercise of exercises.filter(ex=>ex.audio)) {
  decode(exercise.audio);
  for (const demand of exercise.supports.filter(d=>d.modality==='listening')) {
    const key = JSON.stringify([exercise.sourceLanguage,demand.targetId,demand.skill]);
    if (!groups.has(key)) groups.set(key,{lang:exercise.sourceLanguage,...demand});
  }
}
assert.ok(groups.size,'No listening exercises in this build.');
const totals = {decodedClips:clipData.size,groups:groups.size,trajectories:0,fullPlays:0,transcriptHints:0,
  replays:0,abandonedAfterStart:0,independentFirst:0,assistedFirst:0,earlyReviewBlocks:0,eligibleDueReviews:0,
  exhaustedDueReviews:0,laterFreshReviews:0,laterExhaustedReviews:0,unreviewedRecorded:0,personalJournalEntries:0};
const modes = ['unassisted-match','unassisted-miss','repeat-then-match','transcript-then-match',
  'skip-before-play','skip-after-start','skip-after-transcript'];
const results = [];
function pinFor(lang,target) {
  for (const ref of alignmentGraph.relationsFor(target)) {
    const doc = documents.find(d=>d.lang===lang && d.id===ref.docId && d.edition===ref.edition);
    const relation = doc?.relations.find(r=>r.id===ref.relationId);
    const piece = relation?.pieces.find(p=>p.role==='meaning' && doc.lines.some(l=>l.id===p.line && l.kind==='source'));
    if (piece) {
      const pin = makePin(doc,piece.line,piece.start);
      assert.equal(restorePin(doc,pin).status,'located');
      return {...pin,contextId:doc.id,relationId:relation.id};
    }
  }
  throw Error('No verified source for '+target);
}
for (const group of groups.values()) {
  const {lang,targetId,skill} = group;
  const anchor = pinFor(lang,targetId);
  const result = {language:lang,targetId,dueReviews:0,exhausted:0};
  for (const mode of modes) {
    const learnerId='sim/'+lang+'/'+targetId+'/'+mode, events=[];
    let clock=startTime;
    const stream='replay';
    const select = goal => selectExercises({exercises,stream,learnerId,sourceLanguage:lang,events,now:clock,
      goal,contextId:anchor.sourceId,edition:anchor.edition,targetIds:[targetId],skill,modality:'listening'}).next;
    const write = (kind,data) => {
      const e=createExerciseEvent({id:'synthetic-'+events.length,kind,learnerId,stream,anchor,at:clock++,...data},events);
      events.push(e); return e;
    };
    const play = (exercise,start) => {
      const {durationMs} = decode(exercise.audio);
      write('playback-start',{attemptId:start.id,shown:{assetId:exercise.audio.id}});
      clock += durationMs;
      totals.fullPlays++;
      write('playback',{attemptId:start.id,shown:{assetId:exercise.audio.id,durationMs,playedMs:durationMs,completed:true,playbackRate:1}});
    };
    const first = select('listening');
    assert.ok(first?.audio && first.format==='choice');
    const presented = write('show',{exercise:first,shown:{stimulus:null}});
    let dueAt=presented.at;
    if (mode.startsWith('skip-')) {
      if (mode === 'skip-after-start') {
        write('playback-start',{attemptId:presented.id,shown:{assetId:first.audio.id}});
        totals.abandonedAfterStart++;
      } else if (mode === 'skip-after-transcript') {
        write('hint',{attemptId:presented.id,shown:{kind:'transcript',text:first.audio.transcript}});
        totals.transcriptHints++;
      }
      write('skip',{attemptId:presented.id});
    } else {
      play(first,presented);
      if (mode==='repeat-then-match') {play(first,presented);totals.replays++;}
      if (mode==='transcript-then-match') {
        write('hint',{attemptId:presented.id,shown:{kind:'transcript',text:first.audio.transcript}});
        totals.transcriptHints++;
      }
      const correct = mode !== 'unassisted-miss';
      const response = correct ? first.answer.accepted[0] : first.options.find(s=>!first.answer.accepted.includes(s));
      const answer = write('answer',{attemptId:presented.id,response});
      assert.equal(answer.independent,mode.startsWith('unassisted'));
      if (answer.independent) {dueAt=answer.at+(correct?2:1)*day;totals.independentFirst++;}
      else totals.assistedFirst++;
    }
    const row = dueQueue(events,learnerId,clock,stream).find(d=>d.targetId===targetId && d.skill===skill && d.modality==='listening');
    assert.ok(row && row.dueAt===dueAt,lang+' wrong listening calendar');
    if (dueAt>clock) {
      clock=dueAt-1;assert.equal(select('review'),null);totals.earlyReviewBlocks++;
    }
    clock=Math.max(clock,dueAt);
    const review = select('review');
    if (review) {
      assert.equal(review.sourceLanguage,first.sourceLanguage);
      assert.equal(review.responseLanguage,first.responseLanguage);
      if (mode!=='skip-before-play') {
        assert.notEqual(review.audio.id,first.audio.id);
        assert.notEqual(review.contextId,first.contextId);
      }
      const next=write('show',{exercise:review,shown:{stimulus:null}});
      play(review,next);
      assert.equal(write('answer',{attemptId:next.id,response:review.answer.accepted[0]}).independent,true);
      result.dueReviews++;totals.eligibleDueReviews++;
      const laterDue=dueQueue(events,learnerId,clock,stream).find(d=>d.targetId===targetId && d.skill===skill && d.modality==='listening');
      assert.ok(laterDue.dueAt>clock);
      clock=laterDue.dueAt;
      const later=select('review');
      // All but one path have already consumed both of this ability’s published audio contexts.
      // If the bank grows, an eligible third scene must still carry the same measurement.
      if (later) {
        assert.notEqual(later.audio.id,review.audio.id);
        assert.equal(later.responseLanguage,first.responseLanguage);
        if (mode!=='skip-before-play') assert.notEqual(later.audio.id,first.audio.id);
        const laterShow=write('show',{exercise:later,shown:{stimulus:null}});
        play(later,laterShow);
        assert.equal(write('answer',{attemptId:laterShow.id,response:later.answer.accepted[0]}).independent,true);
        totals.laterFreshReviews++;
      } else {
        assert.equal(select('review'),null);
        totals.laterExhaustedReviews++;
      }
    } else { result.exhausted++;totals.exhaustedDueReviews++; }
    const real=dueQueue(events,learnerId,clock,'learner');
    assert.deepEqual(real,[]);totals.personalJournalEntries+=real.length;totals.trajectories++;
  }
  results.push(result);
}
// Exercise the speech submission path with synthetic recording metadata. A simulated
// recording can never become an authentic reviewer observation.
for (const exercise of exercises.filter(e=>e.format==='recording')) {
  const target = exercise.supports.find(d=>d.modality==='speaking')?.targetId ?? exercise.targetIds[0];
  const anchor=pinFor(exercise.sourceLanguage,target);
  const learnerId='sim/speaking/'+exercise.id, stream='replay';
  const first=createExerciseEvent({kind:'show',id:'sim-show',learnerId,stream,exercise,anchor,at:startTime},[]);
  const sample=clipData.values().next().value;
  const recording={sha256:sample.pcmSha256,mimeType:'audio/L16',bytes:sample.bytes,durationMs:sample.durationMs};
  const answer=createExerciseEvent({kind:'answer',id:'sim-answer',attemptId:first.id,learnerId,stream,anchor,
    at:startTime+recording.durationMs,response:'sha256:'+recording.sha256,shown:{recording}},[first]);
  assert.equal(answer.grade,'pending_review');
  assert.equal(answer.independent,false);
  assert.throws(()=>createReviewedRecordingEvent({learnerId,stream,reviewerId:'sim-reviewer'},[first,answer]));
  assert.deepEqual(dueQueue([first,answer],learnerId,startTime+day,'learner'),[]);
  totals.unreviewedRecorded++;
}
console.log(JSON.stringify({mode:'isolated synthetic event replay with FFmpeg decoding',totals,results},null,2));
