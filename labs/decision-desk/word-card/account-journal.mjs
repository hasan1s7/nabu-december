// One authenticated account owns an append-only stream. Client actions carry
// observations; the service resolves the edition, exercise and grade itself.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {documents,exercises,alignmentGraph} from './alignment-packs/index.mjs';
import {restorePin} from './alignment.mjs';
import * as evidence from './aligned-exercises.mjs';

export class JournalError extends Error {
  constructor(status,message) { super(message); this.status = status; }
}
function requireValue(condition,status,message) {
  if (!condition) throw new JournalError(status,message);
}
const hash = s => createHash('sha256').update(s).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const byExercise = new Map(exercises.map(e => [e.id,e]));
const byEdition = new Map(documents.map(d => [JSON.stringify([d.id,d.edition]),d]));
const object = v => typeof v === 'object' && v !== null && !Array.isArray(v);
function keysOnly(v,keys) { return object(v) && Object.keys(v).every(key => keys.includes(key)); }
// The review service retains the authenticated identity in its private audit row.
// The learner needs a distinct reviewer for this decision only. Apply the same
// projection when reading older journals that still contain the account ID.
function learnerReceipt(event) {
  return event.kind==='review' ? {...event,reviewerId:'reviewer-for:'+event.id} : event;
}
const parseReceipt=value=>learnerReceipt(JSON.parse(value));
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key,stable(value[key])]));
  return value;
}
function checkDisplay(value,depth=0) {
  requireValue(depth<=12,422,'Display nesting is too deep.');
  if (typeof value==='string') {
    requireValue(value.length<=24_000 && !/^data:(?:audio|video)\//i.test(value),422,'Unsupported media or long display field.');
  } else if (Array.isArray(value)) {
    requireValue(value.length<=512,422,'Display has too many entries.');
    value.forEach(v=>checkDisplay(v,depth+1));
  } else if (object(value)) {
    requireValue(!Object.keys(value).some(k=>['__proto__','prototype','constructor','blob','base64','audioBytes','audioData','rawAudio'].includes(k)),
      422,'Unknown media or display field.');
    Object.values(value).forEach(v=>checkDisplay(v,depth+1));
  }
}
function verifiedAction(input,learnerId,events,now) {
  requireValue(keysOnly(input,['id','at','kind','anchor','shown','attemptId','response','exerciseId','stimulusVersion']),422,'Supply a learner action, without grades or replay state.');
  requireValue(typeof input.id==='string' && /^[a-zA-Z0-9][\w-]{0,127}$/.test(input.id) &&
    Number.isSafeInteger(input.at) && input.at>0 && input.at<=now+300_000,422,'Invalid event ID or device timestamp.');
  requireValue(!['review','adjudication'].includes(input.kind),403,'Use the independently authenticated review service.');
  requireValue(input.shown==null || object(input.shown),422,'Invalid display receipt.');
  checkDisplay(input.shown);
  requireValue(input.response==null || typeof input.response==='string' && input.response.length<=12_000,422,'Invalid response.');
  const a=input.anchor;
  requireValue(object(a),422,'Missing source occurrence.');
  const start=input.attemptId ? events.find(row=>row.id===input.attemptId && row.kind==='show') : null;
  if (input.attemptId) requireValue(start,409,'The original presentation must sync first.');
  let exercise;
  if (start) {
    requireValue(isDeepStrictEqual(a,start.anchor),422,'The source pin changed since presentation.');
    exercise=start.exercise;
    requireValue(!input.exerciseId || input.exerciseId===exercise.id,422,'Exercise changed after presentation.');
    if (input.kind==='answer') requireValue(!events.some(e=>e.kind==='answer' && e.attemptId===start.id),409,'The first response was already recorded.');
    if (input.kind!=='show') requireValue(!events.some(e=>e.kind==='skip' && e.attemptId===start.id),409,'This attempt is closed.');
  } else {
    const doc=byEdition.get(JSON.stringify([a.sourceId,a.edition]));
    requireValue(doc && a.contextId===doc.id && restorePin(doc,a).status==='located',422,'The original source edition or verified range is unavailable.');
    if (input.kind==='show') {
      exercise=byExercise.get(input.exerciseId);
      requireValue(exercise && input.stimulusVersion===exercise.stimulusVersion,422,'Unknown exercise or stimulus version.');
      const targets=new Set(a.relationIds.flatMap(id=>alignmentGraph.targetsFor(doc.id,id,doc.edition).map(t=>t.id)));
      requireValue(exercise.sourceLanguage===doc.lang && exercise.targetIds.some(t=>targets.has(t)),422,'No exercise link at this source occurrence.');
      for (const k of ['prompt','options','stimulusLanguage','promptLanguage','responseLanguage','stimulusVersion','demands','exposureKeys']) {
        const authoritative = k==='exposureKeys'?exercise.discloses??[]: k==='options'?exercise.options??[]: exercise[k];
        requireValue(!Object.hasOwn(input.shown??{},k) || isDeepStrictEqual(input.shown[k],authoritative),422,'Displayed exercise differs from its authored contract.');
      }
      // Listening tasks can explicitly conceal their transcript.
      for (const key of ['audioAssetId','mediaId']) {
        requireValue(input.shown?.[key]==null || input.shown[key]===exercise.audio?.id,422,'Unexpected audio asset.');
      }
      if (input.shown?.stimulus!==undefined && input.shown.stimulus!==exercise.stimulus)
        requireValue(!!exercise.audio && (input.shown.stimulus===null || input.shown.stimulus===''),422,'Unexpected stimulus text.');
    } else requireValue(!input.exerciseId,422,'Reader action references an exercise without a presentation.');
  }
  requireValue(!exercise || input.stimulusVersion==null || input.stimulusVersion===exercise.stimulusVersion,422,'Stimulus version changed.');
  const raw={id:input.id,at:input.at,kind:input.kind,anchor:a,shown:input.shown??{},learnerId,
    attemptId:input.attemptId,exercise,response:input.response};
  try { return evidence.createExerciseEvent(raw,events); }
  catch (error) { throw new JournalError(422,error.message); }
}

export function openJournal(file) {
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS aligned_accounts (id TEXT PRIMARY KEY, pairing_hash TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS aligned_sessions (digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES aligned_accounts(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS aligned_events (cursor INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL REFERENCES aligned_accounts(id),
      id TEXT NOT NULL, action_hash TEXT NOT NULL, event TEXT NOT NULL, UNIQUE(owner,id));
    CREATE INDEX IF NOT EXISTS aligned_stream ON aligned_events(owner,cursor);`);
  const eventsFor=id=>db.prepare('SELECT event FROM aligned_events WHERE owner=? ORDER BY cursor').all(id).map(r=>parseReceipt(r.event));
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result=fn(); db.exec('COMMIT'); return result; }
    catch(e) { db.exec('ROLLBACK'); throw e; }
  }
  function createSession(learnerId,now) {
    const token=secret();
    db.prepare('DELETE FROM aligned_sessions WHERE expires<=?').run(now);
    db.prepare('INSERT INTO aligned_sessions VALUES(?,?,?)').run(hash(token),learnerId,now+30*86400_000);
    return {learnerId,token};
  }
  function create(now) {
    return transaction(()=>{
      const learnerId='account:'+randomUUID(),pairingKey=secret();
      db.prepare('INSERT INTO aligned_accounts VALUES(?,?)').run(learnerId,hash(pairingKey));
      return {...createSession(learnerId,now),pairingKey};
    });
  }
  function login(key,now) {
    requireValue(typeof key==='string' && /^[\w-]{43}$/.test(key),401,'Pairing key was not recognized.');
    const owner=db.prepare('SELECT id FROM aligned_accounts WHERE pairing_hash=?').get(hash(key));
    requireValue(owner,401,'Pairing key was not recognized.');
    return createSession(owner.id,now);
  }
  function session(token,now) {
    return token && db.prepare('SELECT owner FROM aligned_sessions WHERE digest=? AND expires>?').get(hash(token),now)?.owner || null;
  }
  function logout(token) { if(token) db.prepare('DELETE FROM aligned_sessions WHERE digest=?').run(hash(token)); }
  function write(owner,actions,now) {
    requireValue(Array.isArray(actions) && actions.length>0 && actions.length<=50,422,'Send between one and fifty actions per batch.');
    return transaction(()=>{
      const history=eventsFor(owner), receipts=[];
      let cursor=0;
      for (const a of actions) {
        requireValue(object(a) && typeof a.id==='string',422,'Missing event identity.');
        const digest=hash(JSON.stringify(stable(a)));
        const previous=db.prepare('SELECT action_hash,event,cursor FROM aligned_events WHERE owner=? AND id=?').get(owner,a.id);
        if (previous) {
          requireValue(previous.action_hash===digest,409,'Event ID already belongs to a different observation.');
          receipts.push(parseReceipt(previous.event));cursor=Math.max(cursor,previous.cursor);continue;
        }
        const event=verifiedAction(a,owner,history,now);
        const r=db.prepare('INSERT INTO aligned_events(owner,id,action_hash,event) VALUES(?,?,?,?)').run(owner,a.id,digest,JSON.stringify(event));
        history.push(event);receipts.push(event);cursor=Number(r.lastInsertRowid);
      }
      return {learnerId:owner,events:receipts,cursor};
    });
  }
  function read(owner,after) {
    requireValue(Number.isSafeInteger(after) && after>=0,400,'Invalid cursor.');
    const results=db.prepare('SELECT cursor,event FROM aligned_events WHERE owner=? AND cursor>? ORDER BY cursor LIMIT 101').all(owner,after);
    const page=results.slice(0,100);
    return {learnerId:owner,events:page.map(r=>parseReceipt(r.event)),cursor:page.at(-1)?.cursor??after,more:results.length>100};
  }
  function appendReview(accountId,event) {
    requireValue(event?.kind==='review' && event.learnerId===accountId && event.schema===evidence.EVENT_SCHEMA &&
      event.stream==='learner' && event.synthetic===false && typeof event.id==='string',422,'Invalid independent review receipt.');
    const digest=hash(JSON.stringify(stable(event)));
    const existing=db.prepare('SELECT action_hash FROM aligned_events WHERE owner=? AND id=?').get(accountId,event.id);
    if (existing) { requireValue(existing.action_hash===digest,409,'Review identity conflict.'); return; }
    let verified;
    try { verified=evidence.createReviewedRecordingEvent(event,eventsFor(accountId)); }
    catch { throw new JournalError(422,'The reviewed recording or rubric could not be verified.'); }
    requireValue(isDeepStrictEqual(event,verified),422,'The review receipt differs from the original recording contract.');
    db.prepare('INSERT INTO aligned_events(owner,id,action_hash,event) VALUES(?,?,?,?)')
      .run(accountId,event.id,digest,JSON.stringify(learnerReceipt(verified)));
  }
  return {db,eventsFor,appendReview,create,login,logout,session,write,read,close:()=>db.close()};
}
