// Deterministic replay of authored, synthetic evidence. No inference is made from reading telemetry.
import {assess, createLedger} from '../core.mjs';
import {OCCURRENCES, PROMPTS, resolveOccurrence} from './content.mjs';

const kinds = new Set(['view', 'open', 'build', 'translate', 'save', 'close', 'show', 'hint', 'answer', 'skip']);
const policy = 'word-card/v1';

function sourceSnapshot(id) {
  const o = OCCURRENCES[id];
  if (!o) throw Error('Unknown occurrence: ' + id);
  const located = resolveOccurrence(o.ref);
  if (located.status !== 'located') throw Error('Original occurrence unavailable: ' + located.status);
  return {
    sourceId:o.ref.contentId, revision:o.ref.version, spanId:o.ref.annotationId,
    segmentId:located.segmentId, start:located.scalar[0], end:located.scalar[1],
    units:'Unicode scalar; zero-based, end exclusive', surface:located.quote,
    ref:{...o.ref}, lang:o.lang, lemma:o.lemma, senseId:o.senseId, constructionId:o.constructionId
  };
}

function promptSnapshot(p) {
  return {id:p.id, text:p.text, skill:p.skill, key:p.key, stimulus:p.stimulus, mode:p.mode,
    options:[...(p.options ?? [])], accepted:[...p.accepted], wrong:[...(p.wrong ?? [])]};
}

function normalized(value, lang) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase(lang);
}

function score(e) {
  const {prompt:p, anchor:a} = e;
  const value = normalized(e.response, a.lang);
  const matches = [p.key, ...p.accepted].some(s => normalized(s, a.lang) === value);
  const knownWrong = [...p.options, ...p.wrong].some(s => normalized(s,a.lang) === value);
  if (!matches && !knownWrong) return 'needs_review';
  return assess({sourceId:a.sourceId, version:a.revision, expected:{[p.skill]:p.key}},
    {sourceId:a.sourceId, version:a.revision, kind:'answer', assisted:e.assisted,
      fields:{[p.skill]:matches ? p.key : e.response}}).status;
}

// at is response/interaction time, shownAt is presentation time, and helpAt is timestamped
// help for this check. Explicit null means the app observed no in-check help.
export function encounter({id, learnerId, kind, occurrenceId, at, promptId=null, response=null,
  shownAt=null, helpAt, priorExposures=null, translationLanguage=null, offer=null, origin=null, offerReceiptId=null}) {
  if (typeof id !== 'string' || !id || typeof learnerId !== 'string' || !learnerId ||
      !kinds.has(kind) || !Number.isFinite(at)) throw Error('Invalid encounter identity, type or time.');
  const anchor = sourceSnapshot(occurrenceId);
  const event = {schema:'nabu.word-card.encounter/1', synthetic:true, id,learnerId,kind,occurrenceId,anchor,at,
    promptId,prompt:null,response:null,shownAt,helpAt:helpAt ?? null,helpObserved:helpAt !== undefined,
    priorExposures,assisted:false,status:'unassessed'};
  if (offer !== null) {
    if (kind !== 'open' || offer.learnerId !== learnerId || offer.occurrenceId !== occurrenceId ||
        offer.observedThrough !== at || offer.policy !== policy) throw Error('Offer must match its opening encounter.');
    event.offer = freezeOffer(offer);
  }
  if (origin !== null || offerReceiptId !== null) {
    if (kind !== 'show' || !['card-offer','manual-probe'].includes(origin) ||
        (origin === 'card-offer' ? typeof offerReceiptId !== 'string' || !offerReceiptId : offerReceiptId !== null))
      throw Error('Practice origin must identify a valid presentation and opening receipt.');
    event.origin = origin;
    if (offerReceiptId !== null) event.offerReceiptId = offerReceiptId;
  }
  if (translationLanguage !== null) {
    if (kind !== 'translate' || !Object.hasOwn(OCCURRENCES[occurrenceId].translations,translationLanguage))
      throw Error('Unsupported translation for this occurrence.');
    event.translationLanguage = translationLanguage;
  }
  if (!['answer','skip','show','hint'].includes(kind)) {
    if (promptId !== null || response !== null) throw Error('Reading telemetry cannot carry an answer.');
    return event;
  }
  const p = PROMPTS[promptId];
  if (!p || p.occurrenceId !== occurrenceId || !Number.isFinite(shownAt) || shownAt > at ||
      !Number.isSafeInteger(priorExposures) || priorExposures < 0 ||
      (helpAt != null && !Number.isFinite(helpAt))) throw Error('Invalid prompt binding, timing or prior exposures.');
  event.prompt = promptSnapshot(p);
  event.assisted = helpAt != null && helpAt >= shownAt && helpAt <= at;
  if (['skip','show','hint'].includes(kind)) {
    if (kind === 'hint' && helpAt !== at) throw Error('Help time must match its encounter time.');
    if (kind === 'show' && shownAt !== at) throw Error('Presentation time must match its encounter time.');
    if (response !== null) throw Error('This event cannot contain an answer.');
    return event;
  }
  if (typeof response !== 'string' || !response.trim()) throw Error('An answer needs an observed response.');
  event.response = response;
  event.status = score(event);
  return event;
}

// Idempotent receipt IDs use the same collision semantics as the existing Decision Desk.
export function appendEncounter(events, event) {
  const prior = events.find(e => e.id === event.id);
  if (!prior) return [...events, event];
  const ledger = createLedger();
  ledger.commit(prior.id, prior);
  ledger.commit(event.id, event);
  return events;
}

function sameSource(a,b) {
  return a.sourceId === b.sourceId && a.revision === b.revision && a.segmentId === b.segmentId;
}

function isBound(e) {
  try {
    const current = sourceSnapshot(e.occurrenceId);
    const p = PROMPTS[e.promptId];
    if (!p || p.occurrenceId !== e.occurrenceId || !e.prompt || !e.anchor) return false;
    return sameSource(current,e.anchor) &&
      ['spanId','start','end','surface','lang','senseId','constructionId','lemma'].every(k => current[k] === e.anchor[k]) &&
      JSON.stringify(promptSnapshot(p)) === JSON.stringify(e.prompt) &&
      e.helpObserved && e.assisted === (e.helpAt !== null && e.helpAt >= e.shownAt && e.helpAt <= e.at) &&
      score(e) === e.status;
  } catch { return false; }
}

function evidence({events,learnerId,occurrenceId,asOf=Infinity}) {
  const target = sourceSnapshot(occurrenceId);
  const rows = events.filter(e => e.learnerId === learnerId && e.at <= asOf && e.anchor?.lang === target.lang)
    .sort((a,b) => a.at - b.at);
  const first = new Set();
  const scored = [];
  for (const e of rows) {
    if (e.kind !== 'answer' && e.kind !== 'skip') continue;
    const attempt = JSON.stringify([e.occurrenceId, e.promptId, e.shownAt]);
    if (first.has(attempt)) continue;
    first.add(attempt);
    if (e.kind === 'skip' || !isBound(e)) continue;
    const hint = rows.find(o => o.kind === 'hint' && o.occurrenceId === e.occurrenceId &&
      o.promptId === e.promptId && o.shownAt === e.shownAt && o.at <= e.at);
    const observed = hint && !e.assisted ? {...e, assisted:true, helpAt:hint.at} : e;
    const previouslySeen = rows.some(o => o.at < e.shownAt && sameSource(o.anchor,e.anchor));
    scored.push({...observed, status:score(observed), fresh:e.priorExposures === 0 && !previouslySeen &&
      !(e.helpAt !== null && e.helpAt < e.shownAt)});
  }
  const last = (skill,predicate) => scored.filter(e => e.prompt.skill === skill && predicate(e.anchor)).at(-1);
  const sense = a => a.senseId === target.senseId && a.lemma === target.lemma;
  const structure = a => !!target.constructionId && a.constructionId === target.constructionId;
  const interpretation = (target.lang === 'ar' ? ['recipient'] : ['who','when'])
    .map(s => last(s, a => structure(a) && !sameSource(a,target)));
  return {target, rows, meaning:last('meaning',sense), retrieval:last('retrieve',a => sense(a) && structure(a)),
    interpretation, production:last('produce',a => structure(a) && !sameSource(a,target))};
}

const independent = e => e?.status === 'match';
const freshMatch = e => !!e?.fresh && independent(e);
const independentMiss = e => e?.status === 'mismatch' && !e.assisted;
const ids = rows => rows.filter(Boolean).map(e => e.id);

export function recommend(query) {
  return choose(query,evidence(query));
}

function choose(query,state) {
  const {goal='reading'} = query;
  if (!['reading','friday'].includes(goal)) throw Error('Unknown learner goal.');
  const {target,rows,meaning,retrieval,interpretation,production} = state;
  const result = (action,reason,rows,promptId=null) =>
    ({policy,goal,action,reason,evidenceIds:ids(rows),promptId});
  if (independent(meaning) && interpretation.every(freshMatch) && freshMatch(production))
    return result('leave','The learner identified the cue in a fresh passage and independently supplied the form in a different situation. Keep reading.',[meaning,...interpretation,production]);
  if (!independent(meaning)) {
    if (independentMiss(meaning)) return result('read','The first unaided meaning answer missed this sense. Put its meaning in the sentence first.',[meaning]);
    if (meaning) return result('read','The recorded answer does not establish independent understanding of this sense. The contextual gloss is enough for now.',[meaning]);
    return result('read','A lookup or save cannot distinguish a meaning question from curiosity. Give the contextual gloss and resume reading.',[]);
  }
  if (goal === 'reading') return result('read','The learner came to read and has understood this sense independently. Resume the passage.',[meaning]);
  if (retrieval && ['assisted_match','mismatch'].includes(retrieval.status))
    return result('retrieve','The learner understood the sense but needed support or missed the form. Offer an optional retrieval revisit of the same item.',[meaning,retrieval],target.lang+'-recall');
  if (interpretation.every(freshMatch)) {
    const candidate = PROMPTS[target.lang+'-production'];
    const previous = rows.find(e => sameSource(e.anchor,candidate.anchor));
    if (previous)
      return result('read','The production item was already shown. Resume reading until a new production context is available.',[...interpretation,previous]);
    return result('produce','Independent interpretation of the cue in a fresh passage supports offering a new production attempt. Production remains unconfirmed.',[meaning,...interpretation],target.lang+'-production');
  }
  return result('read','The transfer goal is known. The record does not yet show independent interpretation of the cue in a fresh passage.',[meaning,...interpretation]);
}

function freezeOffer(offer) {
  return Object.freeze({...offer, evidenceIds:Object.freeze([...offer.evidenceIds]),
    criteria:Object.freeze({...offer.criteria})});
}

// Capture the policy's actual inputs and output BEFORE the open is appended. Only
// statuses enter criteria. Learner responses and answer keys remain in source receipts.
export function offerAt({events,learnerId,goal,occurrenceId,at}) {
  if (!Number.isFinite(at)) throw Error('A recorded offer requires an observation cutoff.');
  const query = {events,learnerId,goal,occurrenceId,asOf:at};
  const state = evidence(query);
  const describe = row => row ? (row.fresh ? 'fresh/' : 'previously-seen/') + row.status : 'unobserved';
  const criteria = {meaning:describe(state.meaning), retrieve:describe(state.retrieval), produce:describe(state.production)};
  const skills = state.target.lang === 'ar' ? ['recipient'] : ['who','when'];
  skills.forEach((skill,index) => {criteria[skill] = describe(state.interpretation[index]);});
  return freezeOffer({...choose(query,state),learnerId,occurrenceId,observedThrough:at,criteria});
}

export function inspect(query) {
  const {meaning,interpretation} = evidence(query);
  const result = (decision,reason,rows) => ({policy,decision,reason,evidenceIds:ids(rows)});
  if (independentMiss(meaning))
    return result('reteach','The unaided response missed what the word meant in this sentence. Revisit the contextual sense.',[meaning]);
  if (!independent(meaning))
    return result('insufficient','Independent comprehension of this meaning has yet to be observed.',[meaning]);
  if (interpretation.some(e => e?.fresh && independentMiss(e)))
    return result('rehearse','The learner understood the word but missed a cue on a fresh, unaided interpretation. Rehearse the field they missed.',[meaning,...interpretation]);
  if (interpretation.every(freshMatch))
    return result('move','The meaning and each tested cue were interpreted independently. Move on for this reading objective.',[meaning,...interpretation]);
  return result('insufficient','The word meaning was understood. The available checks do not resolve independent transfer of the cue.',[meaning,...interpretation]);
}
