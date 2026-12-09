// Only the authenticated sync server imports this module. Server time controls
// eligibility. Blind tasks omit learner identity and prior judgments.
import {randomUUID,createHash} from 'node:crypto';
import {documents,exercises,alignmentGraph} from './alignment-packs/index.mjs';
import * as policy from './aligned-exercises.mjs';
import {holdouts,studyVersion,delayMs} from '../../decision-desk-private/review-holdouts.mjs';

const seeded = new WeakSet();
class ReviewError extends Error { constructor(status,message){super(message);this.status=status;} }
function requireThat(condition,status,message) { if (!condition) throw new ReviewError(status,message); }
const digest = value=>createHash('sha256').update(value).digest('hex');
const revision = e=>digest(JSON.stringify(e));
const blurb = (value,limit=1500)=>typeof value==='string' && value.trim().length>0 && value.length<=limit;
// The queue exposes opaque item handles. Source IDs, target IDs and rubric keys
// can contain the expected answer and therefore stay out of the blind response.
const subjects=new Map(),exerciseRefs=new Map();
function subject(type,key,language,prompt,keyed) {
  const ref=digest(JSON.stringify([type,key]));
  const rev=digest(JSON.stringify([prompt,keyed]));
  subjects.set(ref,{ref,rev,type,language,prompt,keyed});
  return ref;
}
for(const e of exercises.filter(e=>e.format!=='reveal')){
  const ref=subject('Exercise',e.id,e.sourceLanguage,visibleItem(e),{
    accepted:e.answer.accepted,rubric:e.answer.rubric??null,ambiguity:e.ambiguity,version:revision(e)});
  exerciseRefs.set(e.id,ref);
}
for(const d of documents)for(const r of d.relations){
  const focus=r.pieces.filter(p=>d.lines.some(l=>l.id===p.line && l.kind==='source'));
  if(!focus.length)continue;
  const task={language:d.lang,stimulusLanguage:d.lang,stimulus:d.lines.filter(l=>l.kind==='source').map(l=>l.text).join(' '),
    prompt:'Give an independent reading for '+[...new Set(focus.map(f=>f.quote))].join(' / ')+'. Identify the ranges that carry it, the cue, and any unresolved alternatives.'};
  const keyed={explanation:r.explanations.en??Object.values(r.explanations)[0],pieces:r.pieces.map(p=>({quote:p.quote,line:p.line,start:p.start,end:p.end,role:p.role})),
    alternatives:r.alternatives??[],edition:d.edition};
  subject('Alignment',[d.id,d.edition,r.id],d.lang,task,keyed);
}
function migrate(db) {
  if (seeded.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS aligned_item_reviews (
      id TEXT PRIMARY KEY, exercise TEXT NOT NULL, revision TEXT NOT NULL, reviewer TEXT NOT NULL,
      opened INTEGER NOT NULL, submitted INTEGER, response TEXT, disposition TEXT, rationale TEXT,
      assessed INTEGER, verdict TEXT, comparison TEXT,
      UNIQUE(exercise,revision,reviewer));
    CREATE TABLE IF NOT EXISTS aligned_voice_reviews (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, attempt TEXT NOT NULL, answer TEXT NOT NULL,
      exercise TEXT NOT NULL, sha TEXT NOT NULL, mime TEXT NOT NULL, audio BLOB,
      consent INTEGER NOT NULL, reviewed INTEGER, reviewer TEXT, verdict TEXT, rationale TEXT,
      UNIQUE(owner,answer));
    CREATE TABLE IF NOT EXISTS aligned_voice_opens (
      id TEXT NOT NULL, reviewer TEXT NOT NULL, sha TEXT NOT NULL, opened INTEGER NOT NULL,
      PRIMARY KEY(id,reviewer));
    CREATE TABLE IF NOT EXISTS aligned_outcomes (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, language TEXT NOT NULL, version TEXT NOT NULL,
      consent INTEGER NOT NULL, due INTEGER NOT NULL, practice TEXT NOT NULL, opened INTEGER,
      submitted INTEGER, answer TEXT, assistance TEXT, response_status TEXT,
      UNIQUE(owner,language,version));
    CREATE TABLE IF NOT EXISTS aligned_study_exposures (exposure TEXT PRIMARY KEY);
  `);
  seeded.add(db);
}
function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
}
function reviewerEnabled(learnerId) {
  return (process.env.NABU_REVIEWERS||'').split(',').map(id=>id.trim()).includes(learnerId);
}
function role(ctx) {requireThat(reviewerEnabled(ctx.learnerId),403,'An operator-authorized reviewer account is required.');}
function visibleItem(e) {
  return {language:e.sourceLanguage,stimulus:e.audio?null:e.stimulus,
    audio:e.audio?{src:e.audio.src,language:e.audio.language}:null,prompt:e.prompt,options:e.options||[],
    stimulusLanguage:e.stimulusLanguage,responseLanguage:e.responseLanguage};
}
function itemReview(ctx,path) {
  role(ctx);
  const {db,learnerId,body:b,now}=ctx;
  if (path==='item/open') {
    const e=subjects.get(b.subject);
    requireThat(e,404,'Unknown review item.');const rev=e.rev;
    db.prepare('INSERT OR IGNORE INTO aligned_item_reviews(id,exercise,revision,reviewer,opened) VALUES(?,?,?,?,?)')
      .run(randomUUID(),e.ref,rev,learnerId,now);
    const row=db.prepare('SELECT * FROM aligned_item_reviews WHERE exercise=? AND revision=? AND reviewer=?').get(e.ref,rev,learnerId);
    return {id:row.id,item:e.prompt,revision:rev,submitted:row.submitted,assessed:row.assessed,...(row.submitted?{keyed:e.keyed}: {})};
  }
  const row=db.prepare('SELECT * FROM aligned_item_reviews WHERE id=? AND reviewer=?').get(b.id??'',learnerId);
  requireThat(row,404,'Review not found.');
  const subject=subjects.get(row.exercise);
  requireThat(subject?.rev===row.revision,409,'Item edition changed. Start a new review.');
  if(path==='item/compare'){
    requireThat(row.submitted!=null && row.assessed==null,409,'Commit a blind interpretation first. A completed review is immutable.');
    requireThat(['accept','revise','unresolved'].includes(b.verdict) && blurb(b.comparison),400,'Record the comparison and judgment.');
    db.prepare('UPDATE aligned_item_reviews SET assessed=?,verdict=?,comparison=? WHERE id=? AND assessed IS NULL').run(now,b.verdict,b.comparison.trim(),row.id);
    return {assessed:now,verdict:b.verdict};
  }
  requireThat(row.submitted==null,409,'The blind interpretation was already submitted.');
  requireThat(b.independent===true && blurb(b.response) && blurb(b.rationale) && ['accept','revise','unresolved'].includes(b.disposition),
    400,'Confirm independent review and provide an interpretation, judgment and reason.');
  db.prepare('UPDATE aligned_item_reviews SET submitted=?,response=?,disposition=?,rationale=? WHERE id=? AND submitted IS NULL')
    .run(now,b.response.trim(),b.disposition,b.rationale.trim(),row.id);
  return {submitted:now,revision:row.revision,keyed:subject.keyed,judgment:b.disposition};
}
function verifiedAudio(encoded, mime) {
  requireThat(typeof encoded==='string' && encoded.length<=2800000 && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded),400,'Unsupported recording payload.');
  const binary=Buffer.from(encoded,'base64');
  requireThat(binary.length>12 && binary.length<=2*1024*1024 && binary.toString('base64')===encoded,400,'Invalid or oversized recording.');
  const header=binary.subarray(0,12),type=String(mime).split(';')[0].trim().toLowerCase();
  const valid=type==='audio/webm' && header.readUInt32BE(0)===0x1a45dfa3 ||
    type==='audio/ogg' && header.toString('ascii',0,4)==='OggS' ||
    ['audio/mp4','audio/x-m4a'].includes(type) && header.toString('ascii',4,8)==='ftyp' ||
    ['audio/wav','audio/wave','audio/x-wav'].includes(type) && header.toString('ascii',0,4)==='RIFF' && header.toString('ascii',8,12)==='WAVE';
  requireThat(valid,400,'The recording format does not match its audio header.');return binary;
}
function uploadVoice(ctx) {
  const {db,learnerId,body:b,now}=ctx;
  requireThat(b.consent===true,400,'Permission to share this recording is required.');
  const events=ctx.events();
  const first=events.find(e=>e.id===b.answerId && e.kind==='answer' && e.stream==='learner' && !e.synthetic);
  const show=first && events.find(e=>e.kind==='show' && e.id===first.attemptId);
  requireThat(first && show && first.attemptId===b.attemptId && show.exercise.id===b.exerciseId && show.exercise.format==='recording',
    409,'Sync this account’s first speaking response before sharing its recording.');
  const recorded=first.shown?.recording;
  requireThat(recorded && recorded.mimeType===b.mime && Number.isFinite(recorded.durationMs) && recorded.durationMs>0,
    400,'Recording metadata disagrees with the first response.');
  const data=verifiedAudio(b.data,b.mime),hash=digest(data);
  requireThat(first.response==='sha256:'+hash && recorded.bytes===data.length,400,'The audio bytes differ from the recorded response.');
  const previous=db.prepare('SELECT id,audio IS NOT NULL AS retained FROM aligned_voice_reviews WHERE owner=? AND answer=?').get(learnerId,b.answerId);
  if(previous) {requireThat(previous.retained,409,'Consent was withdrawn for this response.');return {id:previous.id};}
  const id=randomUUID();
  db.prepare('INSERT INTO aligned_voice_reviews(id,owner,attempt,answer,exercise,sha,mime,audio,consent) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id,learnerId,first.attemptId,first.id,show.exercise.id,hash,b.mime,data,now);
  return {id};
}
function voiceReview(ctx,path) {
  const {db,learnerId,body:b,now}=ctx;
  if(path==='voice') return uploadVoice(ctx);
  if(path==='voice/withdraw'){
    const row=db.prepare('UPDATE aligned_voice_reviews SET audio=NULL WHERE id=? AND owner=?').run(b.id??'',learnerId);
    requireThat(row.changes,404,'Recording unavailable.');return {withdrawn:true};
  }
  role(ctx);
  const row=db.prepare('SELECT * FROM aligned_voice_reviews WHERE id=? AND owner!=? AND audio IS NOT NULL').get(b.id??'',learnerId);
  requireThat(row,404,'Reviewable recording unavailable.');requireThat(row.reviewed==null,409,'A reviewer already assessed this recording.');
  const events=ctx.eventsFor(row.owner),show=events.find(e=>e.kind==='show' && e.id===row.attempt);
  requireThat(show?.exercise?.answer?.rubric,409,'The original rubric is unavailable.');
  const rubric=show.exercise.answer.rubric;
  if(path==='voice/open') {
    db.prepare('INSERT OR IGNORE INTO aligned_voice_opens(id,reviewer,sha,opened) VALUES(?,?,?,?)').run(row.id,learnerId,row.sha,now);
    return {id:row.id,item:visibleItem(show.exercise),rubric,mime:row.mime,data:Buffer.from(row.audio).toString('base64')};
  }
  requireThat(db.prepare('SELECT 1 FROM aligned_voice_opens WHERE id=? AND reviewer=? AND sha=?').get(row.id,learnerId,row.sha),
    409,'Open this recording before submitting its independent review.');
  requireThat(b.independent===true && ['match','mismatch','unresolved'].includes(b.verdict) && blurb(b.rationale),
    400,'Confirm independent review and supply a judgment and reason.');
  return transaction(db,()=>{
    const receipt=policy.createReviewedRecordingEvent({learnerId:row.owner,attemptId:row.attempt,answerId:row.answer,
      sha256:row.sha,reviewerId:learnerId,rubricId:rubric.id,rubricVersion:rubric.version,verdict:b.verdict,at:now},events);
    ctx.appendReview(row.owner,receipt);
    db.prepare('UPDATE aligned_voice_reviews SET reviewer=?,reviewed=?,verdict=?,rationale=? WHERE id=?')
      .run(learnerId,now,b.verdict,b.rationale.trim(),row.id);
    return {submitted:now,verdict:b.verdict};
  });
}
function practiceSummary(events,target) {
  const presentations=events.filter(e=>e.kind==='show' && e.exercise?.targetIds?.includes(target));
  const finished=presentations.map(s=>[s,events.find(e=>e.kind==='answer' && e.attemptId===s.id)]).filter(([,a])=>a);
  return {presented:presentations.length,answers:finished.length,
    independent:finished.filter(([,a])=>a.independent).length,
    responseIntervalMs:finished.reduce((sum,[s,a])=>sum+Math.max(0,a.at-s.at),0),
    answerIds:finished.map(([,a])=>a.id)};
}
// First reports and server times are immutable. Attribution is a projection:
// an offline device can sync intervening practice or help after submission.
function outcomeAtSync(row,evidence,events) {
  const target=holdouts[row.language].target;
  const shows=new Map(events.filter(e=>e.kind==='show').map(e=>[e.id,e]));
  const knownAnswers=new Set(JSON.parse(row.practice).answerIds);
  const learningKinds=['help','hint','feedback','view','open','show','playback-start','playback','answer','revision'];
  const interval=events.filter(e=>e.at>=row.consent && e.at<=evidence.submitted && learningKinds.includes(e.kind));
  const targeted=interval.filter(event=>{
    const exercise=event.exercise??shows.get(event.attemptId)?.exercise, pin=event.anchor;
    return exercise?.targetIds?.includes(target) || event.shown?.targetIds?.includes(target) ||
      pin?.relationIds?.some(id=>alignmentGraph.targetsFor(pin.sourceId,id,pin.edition).some(t=>t.id===target));
  });
  const extra=targeted.filter(e=>e.kind==='answer' && !knownAnswers.has(e.id)).length;
  const used=interval.some(e=>e.at>=row.opened);
  const eligible=evidence.fresh && evidence.selfReportedAid==='none' && !used;
  const windowEnd=row.due+24*3600000;
  const inWindow=row.opened<=windowEnd && evidence.submitted<=windowEnd;
  return {...evidence,extraPracticeAnswers:extra,interveningTargetEvents:targeted.length,observedInAppActivity:used,
    countsAsUnaided:eligible,inside48to72HourWindow:inWindow,eligibleForRetentionComparison:eligible && inWindow && targeted.length===0};
}
function delayedTrial(ctx,path) {
  const {db,learnerId,body:b,now}=ctx;
  if(path==='trial/enroll') {
    const h=Object.hasOwn(holdouts,b.language)&&holdouts[b.language];
    requireThat(h && b.consent===true,400,'Choose a supported study and consent to saving your delayed check.');
    const exposure=digest(JSON.stringify([learnerId,b.language,studyVersion]));
    requireThat(!db.prepare('SELECT 1 FROM aligned_study_exposures WHERE exposure=?').get(exposure),409,'This study edition was already opened and withdrawn.');
    const practice=practiceSummary(ctx.events(),h.target);
    requireThat(practice.answers>0,409,'Complete and sync a practice answer for this target first.');
    db.prepare('INSERT OR IGNORE INTO aligned_outcomes(id,owner,language,version,consent,due,practice) VALUES(?,?,?,?,?,?,?)')
      .run(randomUUID(),learnerId,b.language,studyVersion,now,now+delayMs,JSON.stringify(practice));
    const row=db.prepare('SELECT id,due FROM aligned_outcomes WHERE owner=? AND language=? AND version=?').get(learnerId,b.language,studyVersion);return row;
  }
  const row=db.prepare('SELECT * FROM aligned_outcomes WHERE id=? AND owner=?').get(b.id??'',learnerId);
  requireThat(row,404,'Delayed check unavailable.');
  if(path==='trial/withdraw')return transaction(db,()=>{
    if(row.opened!=null)db.prepare('INSERT OR IGNORE INTO aligned_study_exposures VALUES(?)').run(digest(JSON.stringify([learnerId,row.language,row.version])));
    db.prepare('DELETE FROM aligned_outcomes WHERE id=?').run(row.id);return {withdrawn:true};
  });
  requireThat(row.version===studyVersion,409,'This protocol edition is unavailable.');
  requireThat(now>=row.due,409,'The 48-hour interval has not yet elapsed.');
  requireThat(row.submitted==null,409,'The first response has already been recorded.');
  const h=holdouts[row.language];
  if(path==='trial/open') {
    // A replay/reload is visible in the outcome record. Do not call a reopened
    // stimulus fresh. A crash can still be followed by a descriptive response.
    const first=row.opened==null;
    db.prepare('UPDATE aligned_outcomes SET opened=COALESCE(opened,?),response_status=? WHERE id=?').run(now,first?'first-presentation':'reopened',row.id);
    return {id:row.id,stimulus:h.stimulus,prompt:h.prompt,options:h.options,language:row.language,first};
  }
  requireThat(row.opened!=null && [...h.options,'I’m not sure'].includes(b.answer) && ['none','used','unsure'].includes(b.assistance) && ['unseen','seen','unsure'].includes(b.priorExposure),
    400,'Open the check and record the first response and any outside help.');
  const fresh=row.response_status==='first-presentation' && b.priorExposure==='unseen';
  const evidence={version:studyVersion,opened:row.opened,delayHours:(row.opened-row.consent)/3600000,
    correct:b.answer===h.options[h.answer],selfReportedAid:b.assistance,priorExposure:b.priorExposure,fresh,
    firstAnswer:b.answer,submitted:now};
  db.prepare('UPDATE aligned_outcomes SET submitted=?,answer=?,assistance=?,response_status=? WHERE id=? AND submitted IS NULL')
    .run(now,b.answer,b.assistance,JSON.stringify(evidence),row.id);
  return outcomeAtSync(row,evidence,ctx.events());
}
function summary(ctx) {
  const {db,learnerId}=ctx;
  const reviewer=reviewerEnabled(learnerId);
  const trials=db.prepare('SELECT id,language,version,consent,due,opened,submitted,practice,response_status FROM aligned_outcomes WHERE owner=? ORDER BY consent').all(learnerId).map(row=>{
    const {response_status,practice,...fields}=row;
    const {answerIds,...practiceSummary}=JSON.parse(practice);
    return {...fields,practice:practiceSummary,outcome:row.submitted==null?null:outcomeAtSync(row,JSON.parse(response_status),ctx.events())};
  });
  const clips=db.prepare('SELECT id,exercise,consent,reviewed,verdict,audio IS NOT NULL AS retained FROM aligned_voice_reviews WHERE owner=?').all(learnerId);
  const pending=reviewer?db.prepare('SELECT id,exercise FROM aligned_voice_reviews WHERE owner!=? AND reviewed IS NULL AND audio IS NOT NULL ORDER BY consent').all(learnerId):[];
  return {reviewer,learnerId,trials,clips,pending,studyLanguages:Object.keys(holdouts),
    requestedItem:reviewer?(exerciseRefs.get(ctx.url.searchParams.get('exercise'))??null):null,
    items:reviewer?[...subjects.values()].map((s,i)=>({id:s.ref,label:s.language+' · '+s.type+' '+(i+1)})):[],
    myAssessments:reviewer?db.prepare(`SELECT exercise AS subject, revision, opened, submitted,
      response AS independentResponse, disposition AS blindVerdict, rationale, assessed, verdict, comparison
      FROM aligned_item_reviews WHERE reviewer=? AND assessed IS NOT NULL ORDER BY assessed`).all(learnerId):[]};
}
export function reviewRequest(ctx) {
  const path=ctx.url.pathname.slice('/api/review/'.length);
  try {
    migrate(ctx.db);
    if(ctx.req.method==='GET' && path==='state') return ctx.send(200,summary(ctx));
    requireThat(ctx.req.method==='POST' && ctx.body && typeof ctx.body==='object',405,'Use the corresponding review action.');
    requireThat(ctx.body.expectedAccount===ctx.learnerId,409,'The active account changed. Refresh this review page.');
    let result;
    if(['item/open','item/submit','item/compare'].includes(path))result=itemReview(ctx,path);
    else if(['voice','voice/open','voice/submit','voice/withdraw'].includes(path))result=voiceReview(ctx,path);
    else if(['trial/enroll','trial/open','trial/submit','trial/withdraw'].includes(path))result=delayedTrial(ctx,path);
    else throw new ReviewError(404,'Unknown review action.');
    return ctx.send(200,result);
  }catch(e){if(e instanceof ReviewError)return ctx.send(e.status,{error:e.message});throw e;}
}
