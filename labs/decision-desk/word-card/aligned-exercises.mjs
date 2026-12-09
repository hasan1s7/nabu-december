// Authored content describes the measurement. Only the separate, local observation stream schedules it.
import {assess, createLedger} from '../core.mjs';

export const EXERCISE_SCHEMA = 'nabu.aligned-exercise/1';
export const EVENT_SCHEMA = 'nabu.aligned-exercise-event/1';
export const POLICY = 'nabu.aligned-offer/1';
const DAY = 86_400_000;
const RECENT_HELP = 15 * 60_000;
const SKILLS = ['recognition', 'recall', 'production'];
const MODALITIES = ['reading', 'listening', 'writing', 'speaking'];
const readingKinds = ['view', 'open', 'help', 'save', 'offer'];
const attemptKinds = ['show', 'playback-start', 'playback', 'hint', 'answer', 'revision', 'feedback', 'skip'];
const text = value => typeof value === 'string' && value.trim().length > 0;
const copy = value => JSON.parse(JSON.stringify(value));
const dimension = d => JSON.stringify([d.targetId, d.skill, d.modality]);
const scopedKey = (lang, d) => JSON.stringify([lang, d.targetId, d.skill, d.modality]);
function check(ok, message) { if (!ok) throw Error(message); }

export function validateExercise(exercise) {
  const e = exercise;
  check(e && (!e.schema || e.schema === EXERCISE_SCHEMA), 'Unknown aligned exercise version.');
  check(['id','sourceLanguage','promptLanguage','responseLanguage','contextId','stimulus','prompt','ambiguity']
    .every(k => text(e[k])), 'Exercise needs stable identity, languages, stimulus, prompt and evidence limits.');
  check(['reveal','contrast','fresh','use'].includes(e.move) && ['reveal','choice','text','recording'].includes(e.format),
    'Unknown exercise move or response format.');
  check(Array.isArray(e.targetIds) && e.targetIds.length && e.targetIds.every(text) &&
    new Set(e.targetIds).size === e.targetIds.length, 'Exercise needs distinct graph target IDs.');
  check(Array.isArray(e.demands) && e.demands.length && Array.isArray(e.supports), 'Declare demands and independent support.');
  const dimensions = new Set();
  for (const d of e.demands) {
    check(d && e.targetIds.includes(d.targetId) && SKILLS.includes(d.skill) && MODALITIES.includes(d.modality),
      'A demand needs a named target, skill and modality.');
    check(!dimensions.has(dimension(d)), 'Duplicate exercise demand.');
    dimensions.add(dimension(d));
  }
  check(e.supports.every(d => d && dimensions.has(dimension(d))) &&
    new Set(e.supports.map(dimension)).size === e.supports.length, 'Every supported dimension must be demanded.');
  check(['authored','draft'].includes(e.answer?.status) && Array.isArray(e.answer.accepted) &&
    e.answer.accepted.every(text) && (e.answer.wrong ?? []).every(text), 'Missing authored key or draft declaration.');
  check((e.move === 'reveal') === (e.format === 'reveal'), 'A reveal must use its explanatory format.');
  if (e.format === 'reveal') check(!e.supports.length, 'A reveal cannot independently assess a skill.');
  else if (e.format === 'recording') {
    const rubric = e.answer.rubric;
    check(e.answer.method === 'human-rubric' && !e.answer.accepted.length &&
      text(rubric?.id) && (text(rubric.version) || Number.isSafeInteger(rubric.version) && rubric.version > 0) &&
      Array.isArray(rubric.criteria) && rubric.criteria.length && rubric.criteria.every(c =>
        text(c) || c && text(c.id) && text(c.label)), 'A spoken task requires an identified, versioned human rubric.');
    check(e.demands.some(d => d.modality === 'speaking'), 'Spoken response needs a declared speaking demand.');
  }
  else if (e.answer.status === 'authored') check(e.answer.accepted.length, 'An authored response needs an explicit accepted answer.');
  check(e.answer.method !== 'human-rubric' || e.format === 'recording', 'The speech rubric requires a recorded response.');
  const listening = e.demands.some(d => d.modality === 'listening');
  if (listening || e.audio) {
    const a = e.audio;
    check(a && text(a.id) && text(a.src) && text(a.transcript) && text(a.voice) && text(a.language) &&
      Number.isFinite(a.durationMs) && a.durationMs > 0 && Intl.getCanonicalLocales(a.language).length === 1,
      'A listening item needs a pinned audio asset, transcript, voice, language and duration.');
  }
  check(!e.supports.some(d => d.modality === 'speaking') || e.format === 'recording',
    'Independent speaking evidence needs a recorded response and human adjudication.');
  if (e.format === 'choice') check(Array.isArray(e.options) && e.options.length >= 2 &&
    e.options.every(text) && new Set(e.options).size === e.options.length &&
    e.answer.accepted.every(a => e.options.includes(a)), 'Choice keys must identify displayed alternatives.');
  check(['exposureKeys','discloses'].every(k => e[k] == null || Array.isArray(e[k]) && e[k].every(text)),
    'Answer disclosure keys must identify specific authored equivalences.');
  check(e.answerSpaceId == null || text(e.answerSpaceId), 'An authored answer space requires a stable ID.');
  const stimulusLanguage = e.stimulusLanguage ?? e.sourceLanguage;
  check(text(stimulusLanguage), 'The stimulus requires a language.');
  for (const language of [e.sourceLanguage,stimulusLanguage,e.promptLanguage,e.responseLanguage])
    check(Intl.getCanonicalLocales(language).length === 1, 'Invalid exercise language tag.');
  const stimulusVersion = e.stimulusVersion ?? e.provenance?.revision ?? 1;
  check(text(stimulusVersion) || Number.isSafeInteger(stimulusVersion), 'Invalid exercise stimulus version.');
  return {...e, schema:EXERCISE_SCHEMA, stimulusLanguage, stimulusVersion};
}

export function validateExerciseBank(exercises, targetIds) {
  const ids = new Set();
  const known = targetIds && new Set(targetIds);
  return exercises.map(raw => {
    const e = validateExercise(raw);
    check(!ids.has(e.id), 'Duplicate exercise ID: ' + e.id);
    check(!known || e.targetIds.every(id => known.has(id)), 'Exercise references an absent graph target: ' + e.id);
    ids.add(e.id);
    return e;
  });
}

function timeline(events, learnerId, now, stream) {
  return events.filter(e => e.schema === EVENT_SCHEMA && e.learnerId === learnerId && e.stream === stream &&
    e.synthetic === (stream === 'replay') && e.at <= now)
    .sort((a,b) => a.at - b.at || a.sequence - b.sequence || a.id.localeCompare(b.id));
}

function normalize(value, language) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase(language);
}

function revealMatches(exercise, contextId, edition) {
  return exercise.contextId === contextId &&
    (edition == null || (exercise.provenance?.ref?.version ?? exercise.stimulusVersion) === edition);
}

function seenContext(rows, exercise) {
  const heardOrRead = new Set(rows.filter(e => ['playback-start','playback'].includes(e.kind) ||
    e.kind === 'hint' && e.shown.kind === 'transcript').map(e => e.attemptId));
  const stimulus = exercise.audio?.transcript ?? exercise.stimulus;
  return rows.filter(e => {
    if (e.anchor.sourceLanguage !== exercise.sourceLanguage) return false;
    if (e.kind === 'show') {
      const previous = e.exercise;
      if (previous.audio && !heardOrRead.has(e.id)) return false;
      return previous.contextId === exercise.contextId ||
        previous.audio && previous.audio.id === exercise.audio?.id ||
        (previous.audio?.transcript ?? previous.stimulus) === stimulus;
    }
    return ['view','open','help'].includes(e.kind) &&
      (e.anchor.contextId === exercise.contextId || e.shown?.stimulus === stimulus ||
        e.shown?.lines?.some(line => line.text === stimulus));
  });
}

function recentlyExposed(rows, exercise, at, answers = exercise.answer.accepted) {
  // A displayed gloss often ends in punctuation while a choice label omits it.
  // This comparison only withholds credit. The stricter authored answer contract still grades responses.
  const exposureText = x => normalize(x, exercise.responseLanguage).replace(/[\p{P}\s]+$/gu, '');
  const keys = new Set(answers.map(exposureText).filter(Boolean));
  const concepts = new Set(exercise.exposureKeys ?? []);
  const presentations = new Map(rows.filter(event => event.kind === 'show').map(event => [event.id,event.exercise]));
  return rows.filter(event => {
    if (event.at < at - RECENT_HELP || event.anchor.sourceLanguage !== exercise.sourceLanguage) return false;
    if (!['view','open','help','show','hint','feedback'].includes(event.kind)) return false;
    // Include only answers actually disclosed. Distractors and words in the question are not answer keys.
    if (event.shown?.exposureKeys?.some(key => concepts.has(key))) return true;
    const previous = presentations.get(event.attemptId);
    // An option label only identifies an answer within its own question. Authors can name an
    // answer space or disclosure equivalence when two particular questions really share one.
    if (previous && (previous.answerSpaceId ?? previous.id) !== (exercise.answerSpaceId ?? exercise.id)) return false;
    if (!previous && event.anchor.contextId !== exercise.contextId &&
      !event.shown?.targetIds?.some(id => exercise.targetIds.includes(id))) return false;
    return event.shown?.exposes?.some(s => typeof s === 'string' && keys.has(exposureText(s)));
  });
}

function grade(exercise, response, assisted) {
  if (exercise.answer.status === 'draft') return 'draft';
  if (exercise.format === 'recording') return 'pending_review';
  const folded = normalize(response, exercise.responseLanguage);
  const matches = list => list.some(item => normalize(item, exercise.responseLanguage) === folded);
  const accepted = matches(exercise.answer.accepted);
  if (!accepted && !matches([...(exercise.answer.wrong ?? []), ...(exercise.options ?? [])])) return 'needs_review';
  const source = {sourceId:exercise.id, version:exercise.schema, expected:{response:'accepted'}};
  return assess(source, {kind:'answer', sourceId:source.sourceId, version:source.version, assisted,
    fields:{response:accepted ? 'accepted' : 'rejected'}}).status;
}

function validateAnchor(anchor) {
  check(anchor && ['sourceId','occurrenceId','sourceLanguage'].every(k => text(anchor[k])) &&
    (text(anchor.edition) || Number.isFinite(anchor.edition)), 'A learner event requires a verified occurrence and edition.');
}

// Pure constructor for the actual UI and its isolated rehearsal. The show receipt freezes both display and grading contract.
export function createExerciseEvent(input, events = []) {
  const {learnerId, kind, anchor, response, attemptId, exercise, shown = {}, stream = 'learner',
    id = globalThis.crypto.randomUUID(), at = Date.now()} = input;
  check(text(learnerId) && text(id) && Number.isFinite(at) && ['learner','replay'].includes(stream),
    'Missing exercise event identity, stream or time.');
  check(input.synthetic !== true || stream === 'replay', 'Synthetic input requires an isolated replay stream.');
  check([...readingKinds,...attemptKinds].includes(kind), 'Unknown exercise event.');
  validateAnchor(anchor);
  check(shown && typeof shown === 'object' && !Array.isArray(shown) &&
    ['exposes','exposureKeys'].every(k => shown[k] == null || Array.isArray(shown[k]) && shown[k].every(text)),
    'Invalid display receipt.');
  const rows = timeline(events, learnerId, at, stream);
  const sequence = 1 + (rows.at(-1)?.at === at ? rows.at(-1).sequence : 0);
  const event = {schema:EVENT_SCHEMA, stream, synthetic:stream === 'replay', id, at, sequence, learnerId, kind,
    anchor:copy(anchor), shown:copy(shown), attemptId:null, status:'unassessed', independent:false,
    evidenceReason:'No independent response.'};
  if (readingKinds.includes(kind)) {
    check(!attemptId && !exercise && response == null, 'A reader action cannot contain a graded response.');
    return event;
  }
  if (kind === 'show') {
    const e = validateExercise(exercise);
    check(!attemptId && response == null && e.sourceLanguage === anchor.sourceLanguage, 'Prompt does not match the source language.');
    if (e.move === 'reveal') check(revealMatches(e,anchor.contextId ?? anchor.sourceId,anchor.edition),
      'This reveal belongs to a different source or edition.');
    const previous = seenContext(rows, e);
    event.exercise = copy(e);
    event.attemptId = event.id;
    event.priorExposures = previous.map(o => o.id);
    event.shown = copy({stimulus:e.stimulus, stimulusVersion:e.stimulusVersion, stimulusLanguage:e.stimulusLanguage,
      prompt:e.prompt, promptLanguage:e.promptLanguage, responseLanguage:e.responseLanguage, options:e.options ?? [],
      exposureKeys:e.discloses ?? [], ...shown});
    if (e.audio) {
      // The transcript belongs to the immutable asset contract. Learners see only a playback prompt.
      event.shown.mediaId = e.audio.id;
      if (e.stimulus === e.audio.transcript) event.shown.stimulus = null;
    }
    return event;
  }
  const start = rows.find(e => e.id === attemptId && e.kind === 'show');
  check(start, 'No matching exercise presentation at this occurrence and edition.');
  const exactAnchor = createLedger();
  exactAnchor.commit(start.id, start.anchor);
  try { exactAnchor.commit(start.id, anchor); }
  catch { throw Error('The occurrence, edition or exact source pin changed during the attempt.'); }
  check(!exercise || exercise.id === start.exercise.id, 'The exercise changed during the attempt.');
  event.anchor = copy(start.anchor);
  event.attemptId = start.id;
  event.shownAt = start.at;
  event.exerciseId = start.exercise.id;
  const attempt = rows.filter(e => e.attemptId === start.id);
  const first = attempt.find(e => e.kind === 'answer');
  const skipped = attempt.some(e => e.kind === 'skip');
  const hints = attempt.filter(e => e.kind === 'hint');
  event.hintTimes = hints.map(e => e.at);
  event.firstAnswerId = first?.id ?? null;
  if (kind === 'playback-start') {
    check(!response && !first && !skipped && start.exercise.audio && shown.assetId === start.exercise.audio.id,
      'Playback must begin on the pinned audio asset before the answer.');
    return event;
  }
  if (kind === 'playback') {
    const asset = start.exercise.audio;
    const last = attempt.filter(e => ['playback-start','playback'].includes(e.kind)).at(-1);
    const tolerance = asset && Math.max(150,asset.durationMs * .05);
    check(!response && !first && !skipped && asset && shown.assetId === asset.id && shown.completed === true &&
      shown.playbackRate === 1 && Number.isFinite(shown.durationMs) && Number.isFinite(shown.playedMs) &&
      Math.abs(shown.durationMs - asset.durationMs) <= tolerance &&
      shown.playedMs >= .95 * shown.durationMs && shown.playedMs <= shown.durationMs + tolerance &&
      at - (last?.at ?? start.at) >= .90 * asset.durationMs,
      'Listening needs completed playback of this asset at normal speed.');
    event.playNumber = 1 + attempt.filter(e => e.kind === 'playback').length;
    return event;
  }
  if (kind === 'hint' || kind === 'skip' || kind === 'feedback') {
    check(response == null && !skipped && (kind !== 'skip' || !first), 'This attempt is closed or has an unexpected response.');
    if (kind === 'hint') event.hintTimes.push(at);
    return event;
  }
  check(!skipped && text(response) && start.exercise.format !== 'reveal' && (kind === 'revision') === Boolean(first),
    'Record the first answer once, with revisions linked afterward.');
  const playbacks = attempt.filter(e => e.kind === 'playback');
  if (start.exercise.demands.some(d => d.modality === 'listening')) {
    check(playbacks.length > 0, 'Play the complete recording before answering this listening check.');
    event.playbackIds = playbacks.map(e => e.id);
  }
  if (start.exercise.format === 'recording') {
    const media = shown.recording;
    check(media && typeof media.sha256 === 'string' && /^[a-f0-9]{64}$/.test(media.sha256) &&
      response === 'sha256:' + media.sha256 && text(media.mimeType) && /^audio\/[a-zA-Z0-9.+-]+(?:;.*)?$/.test(media.mimeType) &&
      Number.isSafeInteger(media.bytes) && media.bytes > 0 && media.bytes <= 4 * 1024 * 1024 &&
      Number.isFinite(media.durationMs) && media.durationMs > 0 && media.durationMs <= 35_000,
      'A spoken submission requires the exact recording digest, media type, byte count and duration.');
  }
  event.response = response;
  event.firstAnswerId = first?.id ?? id;
  event.firstResponse = first?.response ?? response;
  const exposed = recentlyExposed(rows, start.exercise, at, [...start.exercise.answer.accepted,response]);
  const repeatedStarts = attempt.filter(e => e.kind === 'playback-start').slice(1);
  const assisted = playbacks.length > 1 || repeatedStarts.length > 0 || hints.length > 0 ||
    attempt.some(e => e.kind === 'feedback') || exposed.length > 0;
  event.helpReceiptIds = [...new Set([...playbacks.slice(1),...repeatedStarts,...hints,...exposed,
    ...attempt.filter(e => e.kind === 'feedback')].map(e => e.id))];
  event.assisted = assisted;
  event.grade = grade(start.exercise, response, assisted);
  event.status = first ? 'revised' : event.grade;
  // A card in a second tab can expose the same stimulus after this attempt has started.
  const otherExposures = seenContext(rows, start.exercise).filter(e => e.id !== start.id);
  event.fresh = otherExposures.length === 0;
  event.contextExposureIds = otherExposures.map(e => e.id);
  event.supports = copy(start.exercise.supports);
  event.independent = !first && !assisted && event.fresh && event.supports.length > 0 &&
    ['match','mismatch'].includes(event.grade);
  if (first) event.evidenceReason = 'Revision after the first answer.';
  else if (event.grade === 'draft') event.evidenceReason = 'Unreviewed draft; this response is unscored.';
  else if (assisted) event.evidenceReason = 'Help or a disclosed answer preceded this response.';
  else if (!event.fresh) event.evidenceReason = 'This stimulus was previously shown.';
  else if (event.grade === 'pending_review') event.evidenceReason = 'Recording captured. A separate human rubric review is required.';
  else if (event.grade === 'needs_review') event.evidenceReason = 'The response falls outside the authored answer contract.';
  else if (!event.supports.length) event.evidenceReason = 'This task has no independently attributable demand.';
  else event.evidenceReason = 'First unaided response to a fresh stimulus.';
  return event;
}

// Caller authenticates and authorizes the independent reviewer on the server. This
// receipt type has no learner-write path. Its recording digest refers to the exact
// first submission and its rubric version comes from the frozen presentation.
export function createReviewedRecordingEvent(input, events) {
  const {learnerId, reviewerId, attemptId, answerId, sha256, rubricId, rubricVersion, verdict,
    id = globalThis.crypto.randomUUID(), at = Date.now(), stream = 'learner'} = input;
  check(stream === 'learner' && text(id) && Number.isFinite(at) && text(reviewerId) && text(learnerId) &&
    text(attemptId) && text(answerId) && typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256) &&
    reviewerId !== learnerId && ['match','mismatch','unresolved'].includes(verdict),
    'An independent reviewer and an explicit human decision are required.');
  const rows = timeline(events,learnerId,at,stream);
  const start = rows.find(e => e.id === attemptId && e.kind === 'show');
  const first = rows.find(e => e.attemptId === attemptId && e.kind === 'answer');
  const rubric = start?.exercise.answer.rubric;
  check(start?.exercise.format === 'recording' && start.exercise.answer.status === 'authored' &&
    first?.id === answerId && first.response === 'sha256:' + sha256 && first.shown.recording?.sha256 === sha256 &&
    rubric?.id === rubricId && rubric.version === rubricVersion &&
    !rows.some(e => e.kind === 'review' && e.answerId === answerId), 'No eligible unreviewed original recording for this rubric.');
  return {schema:EVENT_SCHEMA, kind:'review', stream, synthetic:false, id, at, learnerId, reviewerId,
    sequence:1 + (rows.at(-1)?.at === at ? rows.at(-1).sequence : 0), source:'authenticated-human-rubric',
    attemptId, answerId, sha256, rubricId, rubricVersion, verdict,
    anchor:copy(start.anchor), exerciseId:start.exercise.id, independent:false,
    evidenceReason:'Human rubric decision linked to the original recording.'};
}

const LOCAL_PREFIX = 'nabu.aligned-exercise.learner.v1/';
const pending = new Map();
let storageNotice = '';
const prefixFor = id => LOCAL_PREFIX + encodeURIComponent(id) + '/';

export function exerciseJournalWarning() { return storageNotice; }

export function readExerciseEvents(learnerId) {
  const prefix = prefixFor(learnerId);
  const events = new Map();
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const event = JSON.parse(localStorage.getItem(key));
        // Independent reviews enter through the authenticated account journal.
        if (event && event.kind !== 'review' && event.learnerId === learnerId && key === prefix + encodeURIComponent(event.id)) events.set(event.id, event);
      } catch { storageNotice = 'A stored exercise observation could not be read.'; }
    }
  } catch { storageNotice = 'Exercise history is available in this tab only.'; }
  for (const [key, event] of pending) if (key.startsWith(prefix)) events.set(event.id, event);
  return timeline([...events.values()], learnerId, Infinity, 'learner');
}

export function recordExerciseEvent(input) {
  check((input.stream ?? 'learner') === 'learner' && !input.synthetic, 'Generated replay cannot update a learner record.');
  const events = readExerciseEvents(input.learnerId);
  const existing = input.id && events.find(e => e.id === input.id);
  if (existing) {
    // Compare the submitted action, never regrade it. A late receipt from another tab can change
    // the calendar projection but cannot change the meaning of retrying this exact write.
    const ledger = createLedger();
    const compare = (name, original, retry) => { ledger.commit(name,original); ledger.commit(name,retry); };
    compare('kind', existing.kind, input.kind);
    compare('time', existing.at, input.at ?? existing.at);
    compare('anchor', existing.anchor, input.anchor);
    compare('response', existing.response ?? null, input.response ?? null);
    compare('attempt', existing.kind === 'show' ? null : existing.attemptId, input.attemptId ?? null);
    if (existing.kind === 'show') {
      const retry = createExerciseEvent({...input, at:existing.at}, []);
      compare('exercise', existing.exercise, retry.exercise);
      compare('shown', existing.shown, retry.shown);
    } else {
      compare('shown', existing.shown, input.shown ?? {});
      if (input.exercise) compare('exercise', existing.exerciseId ?? null, input.exercise.id);
    }
    return existing;
  }
  const event = createExerciseEvent(input, events);
  const key = prefixFor(event.learnerId) + encodeURIComponent(event.id);
  try { localStorage.setItem(key, JSON.stringify(event)); }
  catch {
    pending.set(key, event);
    storageNotice = 'Exercise history is available in this tab only.';
  }
  return event;
}

// The calendar is a projection of receipts, never a property of a card or a mutable graph node.
export function dueQueue(events, learnerId, now = Date.now(), stream = 'learner') {
  const due = new Map(), attempts = new Map(), answered = new Set();
  const history = timeline(events, learnerId, now, stream);
  const reviews = new Map();
  for (const event of history) if (event.kind === 'review' && event.source === 'authenticated-human-rubric') {
    // Multiple adjudications of the same response must never supply more observations.
    reviews.set(event.answerId, reviews.has(event.answerId) ? null : event);
  }
  const before = [];
  for (const [index,event] of history.entries()) {
    if (index) before.push(history[index-1]);
    if (event.kind === 'show') {
      attempts.set(event.id, event);
      const e = event.exercise;
      if (e.answer.status === 'draft') continue;
      for (const d of e.supports.length ? e.supports : e.demands) {
        const key = scopedKey(e.sourceLanguage,d);
        if (!due.has(key)) due.set(key, {...d, sourceLanguage:e.sourceLanguage, dueAt:event.at, independentCount:0,
          streak:0, lastEventId:event.id, lastContextId:null, lastFormat:null, responseLanguage:null, stimulusLanguage:null,
          reason:'An independent check is due; no independent response recorded yet.'});
        const row = due.get(key);
        if (e.supports.length && row.responseLanguage === null) {
          row.responseLanguage = e.responseLanguage;
          row.stimulusLanguage = e.stimulusLanguage;
        }
      }
      continue;
    }
    if (event.kind !== 'answer' || answered.has(event.attemptId)) continue;
    answered.add(event.attemptId);
    const start = attempts.get(event.attemptId);
    if (!start || start.exercise.answer.status !== 'authored') continue;
    const review = reviews.get(event.id);
    if (!event.independent && !review) continue;
    // Distinct storage keys from another tab can arrive after submission. Project using the full
    // observed prefix; preserve the initially recorded answer and its original assistance fields.
    const simultaneous = [];
    for (let j=index+1; j<history.length && history[j].at === event.at && history[j].sequence === event.sequence; j++)
      simultaneous.push(history[j]);
    if (simultaneous.some(other => other.attemptId === event.attemptId &&
      ['answer','skip','hint','feedback','playback','playback-start'].includes(other.kind))) continue;
    let observed;
    try {
      observed = createExerciseEvent({kind:'answer', learnerId, stream, anchor:event.anchor, id:event.id,
        at:event.at, attemptId:event.attemptId, response:event.response,shown:event.shown}, [...before,...simultaneous]);
    } catch { continue; }
    if (observed.grade !== event.grade) continue;
    let verdict = observed.grade;
    if (start.exercise.format === 'recording') {
      if (!review || review.at < event.at || !observed.fresh || observed.assisted ||
        review.verdict === 'unresolved' || !observed.supports.length) continue;
      try { createReviewedRecordingEvent(review,[...before,event]); } catch { continue; }
      verdict = review.verdict;
    } else if (!observed.independent) continue;
    for (const d of start.exercise.supports) {
      const key = scopedKey(start.exercise.sourceLanguage,d);
      const row = due.get(key);
      if (!row) continue;
      const match = verdict === 'match';
      row.streak = match ? Math.min(5, row.streak + 1) : 0;
      const days = match ? 2 ** row.streak : 1;
      row.dueAt = event.at + days * DAY;
      row.reason = match ? 'Fresh unaided match. Review in ' + days + ' days.' : 'Fresh unaided miss. Revisit in one day.';
      row.independentCount++;
      row.lastEventId = review?.id ?? event.id;
      if (review) {
        row.reviewedAnswerId = event.id;
        row.reason = match ? 'Human-reviewed unaided recording. Review in ' + days + ' days.' :
          'Human-reviewed independent miss. Revisit in one day.';
      }
      row.lastContextId = start.exercise.contextId;
      row.lastFormat = start.exercise.format;
      row.responseLanguage = start.exercise.responseLanguage;
      row.stimulusLanguage = start.exercise.stimulusLanguage;
    }
  }
  return [...due.values()].sort((a,b) => a.dueAt - b.dueAt || dimension(a).localeCompare(dimension(b)));
}

function goalValue(goal, e) {
  if (SKILLS.includes(goal)) return e.demands.some(d => d.skill === goal) ? 4 : 0;
  if (MODALITIES.includes(goal)) return e.demands.some(d => d.modality === goal) ? 4 : 0;
  if (goal === 'transfer' || goal === 'friday') return ['fresh','use'].includes(e.move) ? 4 : 1;
  return 0;
}

export function selectExercises({exercises, targetIds, events = [], learnerId, now = Date.now(), goal = 'reading',
  skill, modality, responseLanguage, sourceLanguage, contextId, edition, dueOnly = false, stream = 'learner', mediaCapabilities = {}}) {
  const targets = new Set(targetIds.map(t => typeof t === 'string' ? t : t.id));
  const rows = timeline(events, learnerId, now, stream);
  const due = dueQueue(rows,learnerId,now,stream).filter(d => targets.has(d.targetId) &&
    (!sourceLanguage || d.sourceLanguage === sourceLanguage));
  const activeDue = new Map(due.filter(d => d.dueAt <= now).map(d => [scopedKey(d.sourceLanguage,d),d]));
  const last = rows.filter(e => e.kind === 'show' && (!sourceLanguage || e.exercise.sourceLanguage === sourceLanguage)).slice(-3);
  const eligible = [], rejected = [];
  for (const raw of exercises) {
    const e = validateExercise(raw);
    const dimensions = e.supports.filter(d => targets.has(d.targetId) && (!skill || d.skill === skill) && (!modality || d.modality === modality));
    const dueTargets = dimensions.map(d => activeDue.get(scopedKey(e.sourceLanguage,d))).filter(Boolean);
    const dueMatch = dueTargets.some(row => (!row.responseLanguage || row.responseLanguage === e.responseLanguage) &&
      (!row.stimulusLanguage || row.stimulusLanguage === e.stimulusLanguage));
    let reason;
    if (sourceLanguage && e.sourceLanguage !== sourceLanguage) reason = 'Different source language.';
    else if (!e.targetIds.some(t => targets.has(t))) reason = 'No authored graph link to this target.';
    else if (e.audio && mediaCapabilities.canPlay === false) reason = 'Audio playback is unavailable on this device.';
    else if (e.format === 'recording' && mediaCapabilities.canRecord === false) reason = 'Audio recording is unavailable on this device.';
    else if (e.move === 'reveal' && contextId && !revealMatches(e,contextId,edition))
      reason = 'This reveal explains a different source or edition.';
    else if (responseLanguage && responseLanguage !== e.responseLanguage) reason = 'Different response language.';
    else if ((skill || modality) && !dimensions.length) reason = 'Does not independently measure the requested skill and modality.';
    else if ((dueOnly || goal === 'review') && !dueMatch) reason = dueTargets.length ?
      'Changes the stimulus or response language of the due ability.' : 'Does not measure the ability currently due.';
    const reused = !reason && seenContext(rows,e).length > 0;
    const disclosed = !reason && recentlyExposed(rows,e,now).length > 0;
    if (!reason && (e.move === 'fresh' || dueOnly || goal === 'review') && (reused || disclosed)) {
      reason = reused ? 'This context has already been shown.' : 'An accepted answer was disclosed in the last 15 minutes.';
    }
    if (!reason && (dueOnly || goal === 'review') && e.answer.status === 'draft') reason = 'Draft cannot supply review evidence.';
    if (reason) { rejected.push({exercise:e,reason}); continue; }
    const fresh = !reused && !disclosed && e.answer.status === 'authored' && dimensions.length > 0;
    const observed = dimensions.some(d => due.some(row => row.sourceLanguage === e.sourceLanguage && dimension(row) === dimension(d) && row.independentCount));
    const parts = {
      goalRelevance:goalValue(goal,e),
      reviewUrgency:dueMatch && fresh ? 6 : 0,
      observationValue:fresh ? (observed ? 2 : 3) : 0,
      recentFormatRepetition:-last.filter(previous => previous.exercise.format === e.format).length,
      combination:e.combines === true && text(e.combinationReason) && new Set(e.demands.map(d => d.targetId)).size > 1 ? 1 : 0
    };
    const score = Object.values(parts).reduce((total,n) => total + n, 0);
    const why = [];
    if (parts.reviewUrgency) why.push('checks a due ability in a fresh context');
    if (parts.goalRelevance) why.push('fits the ' + goal + ' goal');
    if (parts.observationValue) why.push(observed ? 'adds an independent observation' : 'can provide a first independent observation');
    if (parts.observationValue && e.format === 'recording') why.push('requires independent human review of the recording');
    if (parts.combination) why.push(e.combinationReason);
    if (parts.recentFormatRepetition) why.push('recently used format (' + parts.recentFormatRepetition + ')');
    eligible.push({exercise:e, score, parts, reason:why.join(', ') || 'Authored practice for this target.'});
  }
  eligible.sort((a,b) => b.score - a.score || a.exercise.id.localeCompare(b.exercise.id));
  const best = eligible[0];
  const excluded = rejected.find(c => c.exercise.targetIds.some(id => targets.has(id)) &&
    (!sourceLanguage || c.exercise.sourceLanguage === sourceLanguage));
  const other = eligible[1];
  const alternative = excluded ? excluded.exercise.move + ' · ' + excluded.reason : other ?
    other.exercise.move + (other.score === best.score ? ' tied on score. Stable exercise ID broke the tie.' :
    ' ranked lower (' + other.score + ' vs ' + best.score + '): ' + other.reason + '.') :
    'No other eligible move for this target.';
  return {policy:POLICY,observedThrough:now,goal,next:best?.exercise ?? null,eligible,rejected,due,alternative,
    why:best ? best.reason : excluded?.reason ?? 'No authored exercise qualifies for this target. Continue reading.'};
}
