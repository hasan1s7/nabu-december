/**
 * Nabu exploration / optional-practice engine. No dependencies, storage, network,
 * timers, Notification API, CEFR estimates, mastery scores or access gates.
 * Every scored record is tied to one exact authored reading item and source.
 */
const DAY = 86400000;
const HOUR = 3600000;
const copy = value => JSON.parse(JSON.stringify(value));
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const str = value => typeof value === 'string' && value.trim().length > 0;
const time = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const safeId = value => str(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
const sourceKey = source => JSON.stringify([source.language, source.sourceId, source.revision, source.anchor]);
const itemKey = item => JSON.stringify([item.id, item.revision, item.modality, sourceKey(item.source)]);
const sameSource = (a, b) => Boolean(a && b && sourceKey(a) === sourceKey(b));
const sameItem = (a, b) => Boolean(a && b && a.id === b.id && a.revision === b.revision && a.modality === b.modality && sameSource(a.source, b.source));
const validSource = source => Boolean(source && ['language', 'sourceId', 'revision', 'anchor'].every(key => str(source[key])));
const cleanSource = source => Object.fromEntries(['language', 'sourceId', 'revision', 'anchor'].map(key => [key, source[key]]));
const validMinute = value => Number.isInteger(value) && value >= 0 && value < 1440;
const duration = (value, fallback) => time(value) ? value : fallback;
const validChoices = choices => Array.isArray(choices) && choices.length >= 2 && choices.every(choice => choice && str(choice.id) && str(choice.label) && choice.id !== 'unsure') && new Set(choices.map(choice => choice.id)).size === choices.length;

export function createState(options = {}) {
  return {
    schemaVersion: 1,
    clock: time(options.now) ? options.now : 0,
    config: {
      practiceCooldownMs: duration(options.practiceCooldownMs, DAY),
      skipCooldownMs: duration(options.skipCooldownMs, HOUR),
      offerCooldownMs: duration(options.offerCooldownMs, 15 * 60000),
      reminderCooldownMs: duration(options.reminderCooldownMs, DAY),
      timeZone: str(options.timeZone) ? options.timeZone : 'America/New_York'
    },
    appliedEventIds: [], eventLog: [], encounters: [], helpEvents: [],
    sources: {}, currentSource: null, returnTarget: null, pendingReturn: false,
    departure: null, saves: {}, items: {}, practiceQueue: {}, offers: [],
    attempts: {}, activeAttemptId: null, lastAttemptId: null, evidence: [],
    journey: { orient: false, use_help: false, try_practice: false, return: false },
    reminders: { enabled: false, optedInAt: null, snoozedUntil: null, dismissedUntil: null,
      lastPresentedAt: null, lastDismissedAt: null, quietStartMinute: 22 * 60, quietEndMinute: 8 * 60 }
  };
}

function sourceError(state, source, requireCurrent = true) {
  if (!validSource(source)) return 'source_binding_required';
  if (!own(state.sources, sourceKey(source))) return 'source_not_opened';
  if (requireCurrent && !sameSource(state.currentSource, source)) return 'source_revision_or_anchor_mismatch';
  return null;
}

function registerItem(state, supplied) {
  if (!supplied || !safeId(supplied.id) || !str(supplied.revision) || !str(supplied.modality) || !validSource(supplied.source)) return { error: 'item_binding_required' };
  const error = sourceError(state, supplied.source);
  if (error) return { error };
  const key = itemKey(supplied);
  if (own(state.items, key)) {
    const existing = state.items[key];
    // A reference may omit content. Supplied content may not change under one revision.
    if (supplied.prompt !== undefined && (supplied.prompt !== existing.prompt || JSON.stringify(supplied.choices) !== JSON.stringify(existing.choices) || supplied.answerKey !== existing.answerKey || supplied.skill !== existing.skill || Boolean(supplied.authored) !== existing.authored)) return { error: 'item_revision_conflict' };
    return { key, item: existing };
  }
  if (!str(supplied.prompt) || !str(supplied.skill) || !validChoices(supplied.choices)) return { error: 'complete_item_definition_required' };
  if (supplied.answerKey !== undefined && supplied.answerKey !== null && !supplied.choices.some(choice => choice.id === supplied.answerKey)) return { error: 'invalid_answer_key' };
  const item = { id: supplied.id, revision: supplied.revision, source: cleanSource(supplied.source), modality: supplied.modality,
    skill: supplied.skill, prompt: supplied.prompt, choices: supplied.choices.map(({ id, label }) => ({ id, label })),
    answerKey: supplied.answerKey ?? null, authored: supplied.authored === true,
    dataLabel: str(supplied.dataLabel) ? supplied.dataLabel : 'Authored fixture; no human outcome' };
  state.items[key] = item;
  return { key, item };
}

function activeError(state, event) {
  if (!safeId(event.attemptId) || !own(state.attempts, event.attemptId)) return 'attempt_not_found';
  if (state.activeAttemptId !== event.attemptId || state.attempts[event.attemptId].status !== 'open') return 'attempt_not_active';
  return null;
}

function finishAttempt(state, attempt, event, status, responseState) {
  attempt.status = status;
  attempt.responseState = responseState;
  attempt.closedAt = event.at;
  attempt.closedByEventId = event.id;
  state.activeAttemptId = null;
  state.lastAttemptId = attempt.id;
  state.returnTarget = copy(attempt.source);
  const queued = state.practiceQueue[attempt.itemKey];
  if (queued) {
    queued.lastAttemptAt = event.at;
    queued.dueAt = event.at + (status === 'completed' ? state.config.practiceCooldownMs : state.config.skipCooldownMs);
  }
}

function processEvent(state, event) {
  switch (event.type) {
    case 'source_opened': {
      if (!validSource(event.source)) return 'source_binding_required';
      const source = cleanSource(event.source);
      state.sources[sourceKey(source)] = source;
      state.currentSource = source;
      state.encounters.push({ eventId: event.id, at: event.at, source: copy(source) });
      state.journey.orient = true;
      if (state.pendingReturn && sameSource(state.returnTarget, source)) {
        state.journey.return = Boolean(state.departure) || state.journey.return;
        state.pendingReturn = false; state.departure = null;
      }
      if (!state.departure && !state.pendingReturn && !state.activeAttemptId) state.returnTarget = copy(source);
      return null;
    }
    case 'help_opened': {
      const error = sourceError(state, event.source);
      if (error) return error;
      let attempt = null;
      if (event.attemptId !== undefined) {
        if (!safeId(event.attemptId) || !own(state.attempts, event.attemptId)) return 'attempt_not_found';
        // A closed-card callback must not hide help from a different active attempt.
        if (state.activeAttemptId && state.activeAttemptId !== event.attemptId) return 'stale_attempt_callback';
        attempt = state.attempts[event.attemptId];
        if (!sameSource(attempt.source, event.source)) return 'help_attempt_source_mismatch';
      } else if (state.activeAttemptId) {
        attempt = state.attempts[state.activeAttemptId];
        if (!sameSource(attempt.source, event.source)) return 'help_attempt_source_mismatch';
      }
      const record = { eventId: event.id, at: event.at, source: cleanSource(event.source), attemptId: attempt?.id ?? null,
        phase: attempt ? (attempt.status === 'open' ? 'before_response' : attempt.status === 'completed' ? 'after_response' : 'after_close') : 'outside_attempt', kind: str(event.kind) ? event.kind : 'explanation' };
      state.helpEvents.push(record);
      if (attempt) (attempt.status === 'open' ? attempt.helpBeforeResponse : attempt.helpAfterResponse).push(copy(record));
      state.journey.use_help = true;
      state.departure = { source: cleanSource(event.source), via: 'help', at: event.at };
      state.returnTarget = cleanSource(event.source);
      return null;
    }
    case 'save': {
      const error = sourceError(state, event.source);
      if (error) return error;
      if (typeof event.saved !== 'boolean') return 'save_boolean_required';
      state.saves[sourceKey(event.source)] = { source: cleanSource(event.source), saved: event.saved, changedAt: event.at };
      return null;
    }
    case 'practice_added': {
      const registered = registerItem(state, event.item);
      if (registered.error) return registered.error;
      if (event.dueAt !== undefined && (!time(event.dueAt) || event.dueAt < event.at)) return 'invalid_due_time';
      if (!own(state.practiceQueue, registered.key)) state.practiceQueue[registered.key] = { itemKey: registered.key,
        optedIn: true, addedAt: event.at, dueAt: event.dueAt ?? event.at, lastAttemptAt: null, lastOfferedAt: null };
      else state.practiceQueue[registered.key].optedIn = true; // Does not reset a cooldown.
      return null;
    }
    case 'practice_removed': {
      if (!event.item || !validSource(event.item.source)) return 'item_binding_required';
      const key = itemKey(event.item);
      if (!own(state.practiceQueue, key)) return 'queue_item_not_found';
      state.practiceQueue[key].optedIn = false;
      return null;
    }
    case 'practice_offered': {
      const registered = registerItem(state, event.item);
      if (registered.error) return registered.error;
      state.offers.push({ eventId: event.id, at: event.at, itemKey: registered.key });
      const queued = state.practiceQueue[registered.key];
      if (queued) { queued.lastOfferedAt = event.at; queued.dueAt = Math.max(queued.dueAt, event.at + state.config.offerCooldownMs); }
      return null;
    }
    case 'practice_opened': {
      if (!safeId(event.attemptId)) return 'attempt_id_required';
      if (own(state.attempts, event.attemptId)) return 'attempt_id_reused';
      if (state.activeAttemptId) return 'active_attempt_exists';
      const registered = registerItem(state, event.item);
      if (registered.error) return registered.error;
      const repeated = Object.values(state.attempts).some(attempt => attempt.itemKey === registered.key);
      const priorContextHelp = state.helpEvents.filter(help => sameSource(help.source, registered.item.source) && help.at <= event.at)
        .map(({ eventId, at, kind, phase, attemptId }) => ({ eventId, at, kind, phase, attemptId }));
      state.attempts[event.attemptId] = { id: event.attemptId, itemKey: registered.key, itemId: registered.item.id,
        itemRevision: registered.item.revision, source: copy(registered.item.source), modality: registered.item.modality,
        skill: registered.item.skill, openedAt: event.at, openedByEventId: event.id, status: 'open', responseState: 'pending',
        response: null, correct: null, scored: false, assistance: 'not_yet_classified', repeated, exposed: repeated,
        evidenceEligible: false, evidenceReason: 'not_answered', priorContextHelp, helpBeforeResponse: [], helpAfterResponse: [], closedAt: null };
      state.activeAttemptId = event.attemptId;
      state.lastAttemptId = event.attemptId;
      state.departure = { source: copy(registered.item.source), via: 'practice', at: event.at };
      state.returnTarget = copy(registered.item.source);
      return null;
    }
    case 'practice_answered': {
      const error = activeError(state, event);
      if (error) return error;
      const attempt = state.attempts[event.attemptId];
      const item = state.items[attempt.itemKey];
      if (!event.item || !validSource(event.item.source) || !sameItem(item, event.item)) return 'answer_item_binding_mismatch';
      const contentBinding = registerItem(state, event.item);
      if (contentBinding.error) return contentBinding.error;
      const bindingError = sourceError(state, attempt.source);
      if (bindingError) return bindingError;
      if (event.responseState === 'uncertain' || event.response === 'unsure') {
        attempt.response = null; attempt.correct = null; attempt.scored = false;
        attempt.assistance = attempt.helpBeforeResponse.length ? 'assisted' : 'unaided';
        attempt.evidenceReason = 'explicit_uncertainty';
        finishAttempt(state, attempt, event, 'completed', 'uncertain');
        state.journey.try_practice = true;
        return null;
      }
      if (event.response === null || event.response === undefined || event.response === '') {
        attempt.evidenceReason = 'missing_response';
        finishAttempt(state, attempt, event, 'missing', 'missing');
        return null;
      }
      if (!item.choices.some(choice => choice.id === event.response)) return 'response_not_a_valid_choice';
      attempt.response = event.response;
      attempt.assistance = attempt.helpBeforeResponse.length ? 'assisted' : 'unaided';
      attempt.scored = item.modality === 'reading' && item.authored && item.answerKey !== null;
      attempt.correct = attempt.scored ? event.response === item.answerKey : null;
      attempt.evidenceEligible = attempt.scored && attempt.assistance === 'unaided' && !attempt.repeated;
      attempt.evidenceReason = !attempt.scored ? (item.modality !== 'reading' ? 'unsupported_modality' : 'unscored_item') :
        attempt.repeated ? 'repeat_or_previously_exposed_item' : attempt.assistance === 'assisted' ? 'assisted_response' : 'first_unaided_exact_item_response';
      finishAttempt(state, attempt, event, 'completed', 'attempted');
      state.journey.try_practice = true;
      if (attempt.evidenceEligible) state.evidence.push({ eventId: event.id, attemptId: attempt.id, at: event.at,
        itemId: item.id, itemRevision: item.revision, source: copy(item.source), modality: item.modality, skill: item.skill,
        response: event.response, result: attempt.correct ? 'correct' : 'incorrect', scope: 'one_exact_authored_item',
        assistance: 'unaided', priorContextHelp: copy(attempt.priorContextHelp), firstItemResponse: true, proficiency: 'unknown', retention: 'unknown' });
      return null;
    }
    case 'practice_skipped':
    case 'practice_abandoned': {
      const error = activeError(state, event);
      if (error) return error;
      const attempt = state.attempts[event.attemptId];
      if (event.item && (!validSource(event.item.source) || !sameItem(state.items[attempt.itemKey], event.item))) return 'answer_item_binding_mismatch';
      attempt.evidenceReason = event.type === 'practice_skipped' ? 'skipped_missing_response' : 'abandoned_missing_response';
      finishAttempt(state, attempt, event, event.type === 'practice_skipped' ? 'skipped' : 'abandoned', 'missing');
      return null;
    }
    case 'return_to_source': {
      let target;
      const returnAttemptId = event.attemptId ?? state.activeAttemptId;
      if (returnAttemptId !== null && returnAttemptId !== undefined) {
        if (!safeId(returnAttemptId) || !own(state.attempts, returnAttemptId)) return 'attempt_not_found';
        // Preserve the active attempt's return binding against an old card callback.
        if (state.activeAttemptId && state.activeAttemptId !== returnAttemptId) return 'stale_attempt_callback';
        const attempt = state.attempts[returnAttemptId];
        if (attempt.status === 'open') {
          if (state.activeAttemptId !== attempt.id) return 'attempt_not_active';
          attempt.evidenceReason = 'returned_without_response';
          finishAttempt(state, attempt, event, 'abandoned', 'missing');
        }
        target = attempt.source;
      } else target = state.returnTarget ?? state.departure?.source ?? state.currentSource;
      if (!target) return 'no_source_to_return_to';
      if (event.source && (!validSource(event.source) || !sameSource(target, event.source))) return 'return_source_binding_mismatch';
      state.returnTarget = copy(target);
      // Never substitute a newer revision for the original source. The caller must resolve it.
      state.pendingReturn = !sameSource(state.currentSource, target);
      if (!state.pendingReturn && state.departure && sameSource(state.departure.source, target)) {
        state.journey.return = true; state.departure = null;
      }
      return null;
    }
    case 'reminder_opt_in': {
      if (typeof event.enabled !== 'boolean') return 'reminder_boolean_required';
      if (event.quietStartMinute !== undefined && !validMinute(event.quietStartMinute)) return 'invalid_quiet_interval';
      if (event.quietEndMinute !== undefined && !validMinute(event.quietEndMinute)) return 'invalid_quiet_interval';
      state.reminders.enabled = event.enabled;
      state.reminders.optedInAt = event.enabled ? event.at : null;
      if (event.quietStartMinute !== undefined) state.reminders.quietStartMinute = event.quietStartMinute;
      if (event.quietEndMinute !== undefined) state.reminders.quietEndMinute = event.quietEndMinute;
      return null;
    }
    case 'reminder_snooze': {
      if (!time(event.until) || event.until <= event.at) return 'invalid_snooze_time';
      state.reminders.snoozedUntil = event.until;
      return null;
    }
    case 'reminder_dismiss': {
      state.reminders.lastDismissedAt = event.at;
      state.reminders.dismissedUntil = event.at + state.config.reminderCooldownMs;
      return null;
    }
    case 'reminder_presented': {
      const view = deriveView(state, { now: event.at, minuteOfDay: event.minuteOfDay });
      if (!view.reminders.eligible) return 'reminder_not_eligible';
      state.reminders.lastPresentedAt = event.at;
      return null;
    }
    default: return 'unknown_event_type';
  }
}

/** Invalid unique events are retained as rejected records, without partial mutations. */
export function applyEvent(state, event) {
  if (!state || state.schemaVersion !== 1) throw new TypeError('Use a state returned by createState.');
  if (!event || !safeId(event.id)) throw new TypeError('Every event requires a unique nonempty id.');
  if (state.appliedEventIds.includes(event.id)) return state;
  const next = copy(state);
  let error = !str(event.type) ? 'event_type_required' : !time(event.at) ? 'event_time_required' : event.at < state.clock ? 'out_of_order_event' : null;
  const working = copy(state);
  if (!error) { working.clock = event.at; error = processEvent(working, event); }
  const result = error ? next : working;
  result.appliedEventIds.push(event.id);
  result.eventLog.push({ id: event.id, type: event.type ?? null, at: event.at ?? null,
    status: error ? 'rejected' : 'applied', reason: error, event: copy(event) });
  return result;
}

/** Queue eligibility is not an access gate: an explicit practice_opened may always bypass its due time. */
export function getNextPractice(state, options = {}) {
  const now = time(options.now) ? options.now : state.clock;
  if (state.activeAttemptId) return null;
  const eligible = Object.values(state.practiceQueue).filter(entry => {
    const item = state.items[entry.itemKey];
    return entry.optedIn && entry.dueAt <= now && item?.modality === 'reading' && item.authored && item.answerKey !== null && validChoices(item.choices);
  }).sort((a, b) => a.dueAt - b.dueAt || a.addedAt - b.addedAt || a.itemKey.localeCompare(b.itemKey));
  if (!eligible.length) return null;
  const queued = eligible[0]; const item = state.items[queued.itemKey];
  return { ...copy(item), key: queued.itemKey, dueAt: queued.dueAt, queued: true,
    repeated: Object.values(state.attempts).some(attempt => attempt.itemKey === queued.itemKey), returnTarget: copy(item.source) };
}

function localMinute(now, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(now));
    return (Number(parts.find(part => part.type === 'hour').value) % 24) * 60 + Number(parts.find(part => part.type === 'minute').value);
  } catch { return null; }
}

export function deriveView(state, options = {}) {
  const now = time(options.now) ? options.now : state.clock;
  const minute = validMinute(options.minuteOfDay) ? options.minuteOfDay : localMinute(now, state.config.timeZone);
  const next = getNextPractice(state, { now });
  const r = state.reminders;
  const quiet = minute === null ? null : r.quietStartMinute === r.quietEndMinute ? false :
    r.quietStartMinute < r.quietEndMinute ? minute >= r.quietStartMinute && minute < r.quietEndMinute : minute >= r.quietStartMinute || minute < r.quietEndMinute;
  const reasons = [];
  if (!r.enabled) reasons.push('not_opted_in');
  if (!next) reasons.push('no_due_eligible_practice');
  if (r.snoozedUntil !== null && now < r.snoozedUntil) reasons.push('snoozed');
  if (r.dismissedUntil !== null && now < r.dismissedUntil) reasons.push('dismissal_cooldown');
  if (r.lastPresentedAt !== null && now < r.lastPresentedAt + state.config.reminderCooldownMs) reasons.push('presentation_cooldown');
  if (quiet === null) reasons.push('local_time_unavailable'); else if (quiet) reasons.push('quiet_interval');
  const attempts = Object.values(state.attempts);
  const count = Object.values(state.journey).filter(Boolean).length;
  const active = state.activeAttemptId ? copy(state.attempts[state.activeAttemptId]) : null;
  const last = state.lastAttemptId ? copy(state.attempts[state.lastAttemptId]) : null;
  const target = state.returnTarget ?? state.currentSource;
  return {
    currentSource: copy(state.currentSource), returnTarget: copy(target), returnResolutionRequired: Boolean(target && !sameSource(target, state.currentSource)),
    journey: { completed: copy(state.journey), count, level: Math.min(4, count), max: 4,
      label: 'Journey progress — not proficiency', accessRestricted: false },
    activeAttempt: active, lastAttempt: last,
    evidence: copy(state.evidence), proficiency: 'unknown', retention: 'unknown',
    modalityEvidence: { reading: copy(state.evidence.filter(record => record.modality === 'reading')), listening: 'unknown', speaking: 'unknown', writing: 'unknown' },
    counts: { encounters: state.encounters.length, savedSources: Object.values(state.saves).filter(saved => saved.saved).length,
      queuedItems: Object.values(state.practiceQueue).filter(item => item.optedIn).length,
      completedAttempts: attempts.filter(attempt => attempt.status === 'completed').length,
      assistedAttempts: attempts.filter(attempt => attempt.status === 'completed' && attempt.assistance === 'assisted').length,
      uncertainResponses: attempts.filter(attempt => attempt.responseState === 'uncertain').length,
      missingResponses: attempts.filter(attempt => attempt.responseState === 'missing').length,
      freshUnaidedItemResponses: state.evidence.length },
    reminders: { ...copy(r), eligible: reasons.length === 0, reasons, quiet, minuteOfDay: minute,
      sendsNotification: false, candidate: next ? { itemId: next.id, itemRevision: next.revision, source: copy(next.source) } : null },
    nextPractice: next,
    nextAction: active ? 'respond_or_return' : state.pendingReturn ? 'resolve_exact_source' : state.departure ? 'return_to_source' : 'read_or_choose_practice',
    availableActions: ['read', 'help', 'save', 'add_to_practice', 'practise_now', 'skip', 'return_to_source', 'reminder_preferences'],
    lastEvent: state.eventLog.length ? copy(state.eventLog[state.eventLog.length - 1]) : null
  };
}
