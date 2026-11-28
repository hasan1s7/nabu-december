/* Browser controller. Engine, Catalog and Session are enclosed by build.mjs. */
const { createState, applyEvent, deriveView, getNextPractice } = Engine;
const { CATALOG_VERSION, LANGUAGE_REGISTRY, CASES, assertCatalogCoverage } = Catalog;
const { createSessionEnvelope, restoreSessionEnvelope } = Session;
assertCatalogCoverage();
const $ = id => document.getElementById(id);
const storageKey = 'nabu.push-pull.local.v2';
const legacyKey = 'nabu.push-pull.local.v1';
const sessionCatalog = { version: CATALOG_VERSION,
  sources: CASES.map(c => ({ binding: c.source, text: c.passage.before + c.passage.target + c.passage.after })),
  items: CASES.map(c => c.item) };
const sourceIdOf = source => JSON.stringify([source.language, source.sourceId, source.revision, source.anchor]);
const itemIdOf = item => JSON.stringify([item.id, item.revision, item.modality, sourceIdOf(item.source)]);
const caseForSource = source => source && CASES.find(c => sourceIdOf(c.source) === sourceIdOf(source));
const caseForItem = item => item && CASES.find(c => itemIdOf(c.item) === itemIdOf(item));
const languageFor = id => LANGUAGE_REGISTRY.find(l => l.id === id);
const uniqueId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const tabId = uniqueId();
const firstCase = CASES.find(c => c.item.id === 'ru-knigi-context-1') || CASES[0];
let sessionId = uniqueId(), sessionStart = Date.now(), sequence = 0;
let state = createState({ now: sessionStart, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York' });
let selectedCase = firstCase, selectedView = 'read', selectedLanguage = firstCase.language;
let attemptId = null, attemptCase = null, submitted = false, helpVisible = false, generation = 0;
let returnScroll = 0, invitationVisible = false, pendingImport = null, lastSerialized = null;
let storageUnavailable = false, storageConflict = false, writing = false, restoredMessage = null;
let renderInProgress = false, noticeTimer = null;

function announce(text, error = false) {
  $('notice').textContent = text;
  $('notice').classList.toggle('error', error);
}
function announceAction(text) {
  const detail = storageUnavailable || storageConflict
    ? ' Changes are only in this tab. Export this session to keep them.' : '';
  announce(text + detail);
}
function showRecovery(title, detail) {
  $('recovery-title').textContent = title;
  $('recovery-detail').textContent = detail;
  $('recovery-banner').hidden = false;
}
function readStored() {
  try {
    const raw = localStorage.getItem(storageKey);
    storageUnavailable = false;
    return raw;
  }
  catch { storageUnavailable = true; return null; }
}
function checkOwnership() {
  // A failed write does not disable later ownership checks. Read again so a
  // competing tab's newer bytes are protected before its notification arrives.
  const current = readStored();
  if (storageUnavailable) return !storageConflict;
  if (current !== lastSerialized) {
    storageConflict = true;
    $('storage-conflict').hidden = false;
    announce('Another tab changed the saved session. Export this tab or load the saved session.', true);
    return false;
  }
  return !storageConflict;
}
function envelope() {
  return createSessionEnvelope({ events: state.eventLog, catalogVersion: CATALOG_VERSION,
    config: { ...state.config, now: sessionStart }, sessionId, exportedAt: Date.now() });
}
function persist() {
  if (writing || storageConflict) return false;
  if (!checkOwnership()) return false;
  if (storageUnavailable) {
    // The current tab may remain usable without storage access, but cannot
    // safely replace saved bytes whose ownership it could not check.
    $('persistence').textContent = 'Browser storage is unavailable. Changes are only in this tab. Export this session to keep them.';
    return false;
  }
  try {
    writing = true;
    const raw = JSON.stringify({ version: 2, envelope: envelope(), selectedCaseId: selectedCase.id,
      selectedView, selectedLanguage, writerId: tabId });
    localStorage.setItem(storageKey, raw);
    lastSerialized = raw;
    storageUnavailable = false;
    $('persistence').textContent = 'Session stored only in this browser. Export it to keep a portable copy.';
    return true;
  } catch {
    storageUnavailable = true;
    $('persistence').textContent = 'Browser storage is unavailable or full. Changes are only in this tab. Export this session to keep them.';
    return false;
  } finally { writing = false; }
}
function emit(type, payload = {}) {
  if (!checkOwnership()) return false;
  const event = { id: sessionId + ':' + tabId + ':' + (++sequence), type, at: Date.now(), ...payload };
  try {
    const next = applyEvent(state, event);
    // Do not let the live session grow beyond what can be exported and replayed.
    createSessionEnvelope({events:next.eventLog,catalogVersion:CATALOG_VERSION,
      config:{...next.config,now:sessionStart},sessionId,exportedAt:Date.now()});
    state = next;
    const persisted = persist();
    render();
    if (next.eventLog.at(-1)?.status === 'rejected') {
      announce('This action was not applied: ' + next.eventLog.at(-1).reason.replaceAll('_', ' ') + '.', true);
      return false;
    }
    if (!persisted) announceAction('Action recorded.');
    return true;
  } catch {
    announce('This action could not be recorded within the session limits. Export this session, then reset to continue.', true);
    return false;
  }
}
function replayStored(raw) {
  if (!raw) return null;
  try {
    if (new TextEncoder().encode(raw).length > 2_500_000) return { ok: false, error: 'Saved session is too large.' };
    const record = JSON.parse(raw);
    if (record?.version !== 2 || !record.envelope) return { ok: false, error: 'Unrecognized saved session.' };
    const result = restoreSessionEnvelope(record.envelope, { catalog: sessionCatalog, now: Date.now() });
    return { ...result, record };
  } catch { return { ok: false, error: 'Saved session could not be parsed.' }; }
}
function adoptRestored(result, { preserveSelection = false } = {}) {
  generation++;
  if ($('exercise-dialog').open) $('exercise-dialog').close();
  state = result.state;
  sessionStart = result.record?.envelope?.config?.now ?? result.envelope?.config?.now ?? 0;
  sessionId = result.record?.envelope?.sessionId || result.envelope?.sessionId || uniqueId();
  sequence = state.eventLog.length;
  attemptId = null; attemptCase = null; submitted = false; helpVisible = false; invitationVisible = false;
  const boundCase = caseForSource(state.currentSource);
  const recordedCase = CASES.find(c => c.id === result.record?.selectedCaseId);
  selectedCase = boundCase || recordedCase || (preserveSelection ? selectedCase : firstCase);
  selectedLanguage = languageFor(result.record?.selectedLanguage)?.id || selectedCase.language;
  selectedView = ['read','saved','practice','evidence'].includes(result.record?.selectedView) ? result.record.selectedView : 'read';
  if (!boundCase) {
    // Resolution uses an explicit recorded encounter, never substitutes a new revision.
    const returnCase = caseForSource(state.returnTarget);
    if (returnCase) selectedCase = returnCase;
  }
  $('language-select').value = selectedLanguage;
  $('case-search').value = '';
  refreshPassage();
  renderCaseList();
  setView(selectedView, false);
  render();
}
function restoreOnLoad() {
  lastSerialized = readStored();
  if (lastSerialized) {
    const result = replayStored(lastSerialized);
    if (result?.ok) {
      adoptRestored(result);
      const recovered = result.report?.recoveryEvents?.length || result.report?.recoveredActiveAttempt || result.report?.interruptedAttempt ||
        result.state.eventLog.length > result.record.envelope.events.length;
      restoredMessage = recovered ? 'An unfinished check was kept as an unanswered attempt. No response was invented.' : 'Your passages, queue and response conditions were restored from their event record.';
      persist();
      return true;
    }
    storageConflict = true;
    showRecovery('The saved record needs attention.', 'It could not be validated. It has been preserved. Export or reset deliberately to start a new record.');
    announce('Saved session was not loaded; its bytes have not been overwritten.', true);
    return false;
  }
  // Preserve the old key unchanged. Migration is accepted only through the same catalog validator.
  try {
    const oldRaw = localStorage.getItem(legacyKey);
    if (oldRaw && new TextEncoder().encode(oldRaw).length < 2_000_000) {
      const old = JSON.parse(oldRaw);
      if (old?.version === 1 && Array.isArray(old.events)) {
        const begin = old.events[0]?.at ?? Date.now();
        let oldState = createState({ now: begin, timeZone: 'America/New_York' });
        for (const event of old.events) oldState = applyEvent(oldState, event);
        const oldEnvelope = createSessionEnvelope({ events: oldState.eventLog, catalogVersion: CATALOG_VERSION,
          config: { ...oldState.config, now: begin }, sessionId: String(old.sessionId || uniqueId()), exportedAt: Date.now() });
        const result = restoreSessionEnvelope(oldEnvelope, { catalog: sessionCatalog, now: Date.now() });
        if (result.ok) {
          result.envelope = oldEnvelope;
          adoptRestored(result);
          restoredMessage = 'Your earlier local session was recovered. The original saved record remains untouched.';
          persist();
          return true;
        }
      }
    }
  } catch { /* A failed legacy migration leaves its original record untouched. */ }
  return false;
}
function setView(view, save = true) {
  const previousPanel = document.querySelector('[data-panel]:not([hidden])');
  const moveFocus = selectedView !== view && previousPanel?.contains(document.activeElement);
  selectedView = view;
  document.querySelectorAll('[data-panel]').forEach(node => { node.hidden = node.dataset.panel !== view; });
  document.querySelectorAll('[data-view]').forEach(node => {
    if (node.dataset.view === view) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  });
  if (save) persist();
  render();
  if (moveFocus) {
    const heading = $('view-' + view).querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus(); }
  }
}
function refreshPassage() {
  const c = selectedCase, language = languageFor(c.language);
  $('reading-language').textContent = language.name + ' · ' + language.nativeName;
  $('context-language').textContent = language.nativeName;
  $('reading-title').textContent = c.title;
  $('source-kind').textContent = c.sourceUrl ? 'Attributed excerpt' : 'Authored passage';
  $('passage').lang = c.language; $('passage').dir = language.dir || 'ltr';
  $('passage-before').textContent = c.passage.before;
  $('selected-word').textContent = c.passage.target;
  $('selected-word').setAttribute('aria-label', c.passage.target);
  $('selected-word').setAttribute('aria-expanded', String(helpVisible));
  $('passage-after').textContent = c.passage.after;
  $('gloss').textContent = c.gloss;
  $('cue').textContent = c.cue; $('cue').lang = c.language; $('cue').dir = language.dir || 'ltr';
  $('explanation').textContent = c.explanation;
  $('help-empty').hidden = helpVisible; $('help-content').hidden = !helpVisible;
  $('copy-fallback').hidden = true;
  const source = $('reading-source'); source.replaceChildren();
  if (c.sourceUrl) { const a = document.createElement('a'); a.href = c.sourceUrl; a.textContent = c.sourceLabel; a.target = '_blank'; a.rel = 'noopener noreferrer'; source.append(a); }
  else source.textContent = c.sourceLabel || 'Authored example for this local reading build.';
}
function chooseCase(c, { focus = false, preserveScroll = false } = {}) {
  if (!c || attemptId || !checkOwnership()) return false;
  if (!emit('source_opened', { source: c.source })) return false;
  selectedCase = c; selectedLanguage = c.language; helpVisible = false;
  $('language-select').value = selectedLanguage; $('case-search').value = '';
  refreshPassage(); renderCaseList(); setView('read');
  if (focus) requestAnimationFrame(() => {
    if (!preserveScroll) $('reading-title').scrollIntoView({ block: 'start', behavior: 'auto' });
    $('selected-word').focus({ preventScroll: true });
  });
  return true;
}
function renderCaseList() {
  const query = $('case-search').value.trim().toLocaleLowerCase();
  const matches = CASES.filter(c => c.language === selectedLanguage && (!query ||
    [c.title, c.passage.before, c.passage.target, c.passage.after, c.gloss, c.cue, c.explanation].join(' ').toLocaleLowerCase().includes(query)));
  $('case-list').replaceChildren(...matches.map(c => {
    const button = document.createElement('button'); button.className = 'case-card'; button.setAttribute('aria-pressed', String(c.id === selectedCase.id));
    button.dataset.caseId = c.id;
    const title = document.createElement('span'); title.className = 'case-title'; title.textContent = c.title;
    const excerpt = document.createElement('span'); excerpt.className = 'case-preview'; excerpt.lang = c.language; excerpt.dir = languageFor(c.language).dir || 'ltr';
    excerpt.textContent = c.passage.before + c.passage.target + c.passage.after;
    button.append(title, excerpt); button.addEventListener('click', () => chooseCase(c, { focus: true })); return button;
  }));
  $('case-count').textContent = matches.length ? matches.length + ' reading cases · Choose any order.' : 'No matching case in this language.';
}
function isSaved(c) { return Object.values(state.saves).some(s => s.saved && sourceIdOf(s.source) === sourceIdOf(c.source)); }
function isQueued(c) { return Object.values(state.practiceQueue).some(q => q.optedIn && itemIdOf(state.items[q.itemKey]) === itemIdOf(c.item)); }
function queueRows() {
  return Object.values(state.practiceQueue).filter(q => q.optedIn).map(q => ({ ...q, item: state.items[q.itemKey], c: caseForItem(state.items[q.itemKey]) }))
    .sort((a,b) => a.dueAt - b.dueAt || a.addedAt - b.addedAt || a.itemKey.localeCompare(b.itemKey));
}
function dueText(at) {
  const difference = at - Date.now();
  if (difference <= 0) return 'Due now';
  if (difference < 3600000) return 'Due in ' + Math.ceil(difference / 60000) + ' min';
  if (difference < 86400000) return 'Due in ' + Math.ceil(difference / 3600000) + ' hours';
  return 'Due ' + new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function addButton(label, action, style = 'small', actionKey = label) {
  const button = document.createElement('button'); button.textContent = label; button.className = style; button.dataset.action = actionKey; button.addEventListener('click', action); return button;
}
function makeRow(c) {
  const row = document.createElement('div'); row.className = 'item-row';
  row.dataset.caseId = c.id;
  const content = document.createElement('div'), title = document.createElement('h3'), subtitle = document.createElement('p'), excerpt = document.createElement('p');
  title.textContent = c.title; subtitle.textContent = languageFor(c.language).name; excerpt.className = 'item-excerpt'; excerpt.lang = c.language; excerpt.dir = languageFor(c.language).dir || 'ltr';
  excerpt.textContent = c.passage.before + c.passage.target + c.passage.after;
  content.append(title, subtitle, excerpt); const actions = document.createElement('div'); actions.className = 'row-actions'; row.append(content, actions);
  return { row, content, subtitle, actions };
}
function replaceRowsKeepingFocus(containerId, rows) {
  const container = $(containerId), active = document.activeElement;
  const oldRow = container.contains(active) ? active.closest('[data-case-id]') : null;
  const key = oldRow && active.dataset.action ? { caseId: oldRow.dataset.caseId, action: active.dataset.action } : null;
  container.replaceChildren(...rows);
  if (!key) return;
  const row = Array.from(container.children).find(node => node.dataset.caseId === key.caseId);
  const target = row && Array.from(row.querySelectorAll('button')).find(button => button.dataset.action === key.action);
  if (target) target.focus({ preventScroll: true });
  else {
    const heading = container.closest('section')?.querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }
}
function renderSaved() {
  const saved = CASES.filter(isSaved);
  if (!saved.length) { const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = 'Your shelf is empty. Save a passage when you want to return to it.'; replaceRowsKeepingFocus('saved-rows', [empty]); return; }
  replaceRowsKeepingFocus('saved-rows', saved.map(c => {
    const { row, actions } = makeRow(c);
    actions.append(addButton('Return to passage', () => chooseCase(c, { focus: true }), 'small primary', 'read'));
    actions.append(addButton('Remove save', () => {
      // A source-bound save is always recorded at its exact occurrence.
      if (chooseCase(c)) { emit('save', { source: c.source, saved: false }); setView('saved'); announceAction('Save removed. Practice stays unchanged.'); }
    }, 'quiet small', 'remove-save'));
    return row;
  }));
}
function renderQueue(view) {
  const rows = queueRows(), due = rows.filter(q => q.dueAt <= Date.now()).length;
  $('queue-summary').textContent = rows.length ? due + ' due now · ' + rows.length + ' queued. You can revisit any item whenever you choose.' : 'Nothing queued. Add a reading check when you want a later invitation.';
  $('queue-start-next').disabled = !view.nextPractice || storageConflict;
  $('start-next').disabled = !view.nextPractice || storageConflict;
  $('queue-preview-title').textContent = rows.length ? due + ' check' + (due === 1 ? '' : 's') + ' ready when you are.' : 'Practice stays optional.';
  $('queue-preview-description').textContent = rows.length ? 'Each check keeps its own source, response conditions and due time.' : 'Add a check when you want to come back to it.';
  if (!rows.length) { const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = 'Reading and saving work without adding anything here.'; replaceRowsKeepingFocus('queue-rows', [empty]); }
  else replaceRowsKeepingFocus('queue-rows', rows.map(q => {
    if (!q.c) { const invalid = document.createElement('p'); invalid.textContent = 'This queued source is unavailable in the current catalog.'; return invalid; }
    const { row, content, subtitle, actions } = makeRow(q.c);
    subtitle.textContent = languageFor(q.c.language).name + ' · ' + dueText(q.dueAt);
    const repeated = Object.values(state.attempts).some(a => a.itemKey === q.itemKey);
    if (repeated) { const note = document.createElement('p'); note.textContent = 'Previously opened item · future responses remain marked as repeated.'; content.append(note); }
    actions.append(addButton(q.dueAt <= Date.now() ? 'Try check' : 'Revisit now', () => beginCheck(q.c), 'small primary', 'check'));
    actions.append(addButton('Read passage', () => chooseCase(q.c, { focus: true }), 'small', 'read'));
    actions.append(addButton('Remove', () => { if (emit('practice_removed', { item: q.c.item })) announceAction('Removed from practice. Your save is unchanged.'); }, 'quiet small', 'remove-practice'));
    return row;
  }));
  $('reminders').checked = view.reminders.enabled;
  if (document.activeElement !== $('quiet-start')) $('quiet-start').value = minuteText(view.reminders.quietStartMinute);
  if (document.activeElement !== $('quiet-end')) $('quiet-end').value = minuteText(view.reminders.quietEndMinute);
  let status = 'Invitations are off. Checks are still available manually.';
  if (view.reminders.enabled) {
    const r = view.reminders.reasons;
    status = view.reminders.quiet ? 'Quiet hours are active.' : r.includes('snoozed') ? 'Invitations are snoozed.' : r.includes('dismissal_cooldown') ? 'Invitation dismissed for this cooldown.' : r.includes('presentation_cooldown') ? 'An invitation was already shown; another will wait.' : !view.nextPractice ? 'No queued check is due.' : 'Invitations are on while the page is open.';
    status += ' Times use ' + state.config.timeZone + '.';
  }
  $('reminder-status').textContent = status;
}
function minuteText(value) { return String(Math.floor(value / 60)).padStart(2,'0') + ':' + String(value % 60).padStart(2,'0'); }
function minuteValue(value) { const match = /^(\d{2}):(\d{2})$/.exec(value); return match ? Number(match[1]) * 60 + Number(match[2]) : NaN; }
function responseLabel(a) {
  if (a.status === 'open') return 'In progress';
  if (a.responseState === 'uncertain') return 'Not sure · unscored';
  if (a.responseState === 'missing') return a.status === 'skipped' ? 'Skipped · missing' : 'Unfinished · missing';
  if (!a.scored) return 'Unscored';
  return a.correct ? 'Correct' : 'Incorrect';
}
function priorHelpCount(a) { return Array.isArray(a.priorContextHelp) ? a.priorContextHelp.length : 0; }
function renderEvidence() {
  const attempts = Object.values(state.attempts).sort((a,b) => (b.closedAt || b.openedAt) - (a.closedAt || a.openedAt));
  $('fresh-correct').textContent = state.evidence.filter(e => e.result === 'correct').length;
  $('fresh-incorrect').textContent = state.evidence.filter(e => e.result === 'incorrect').length;
  $('help-responses').textContent = attempts.filter(a => a.status === 'completed' && a.assistance === 'assisted').length;
  $('uncertain-missing').textContent = attempts.filter(a => ['uncertain','missing'].includes(a.responseState)).length;
  $('evidence-empty').hidden = Boolean(attempts.length);
  $('evidence-rows').replaceChildren(...attempts.map(a => {
    const tr = document.createElement('tr'), c = caseForSource(a.source);
    const name = document.createElement('td'), title = document.createElement('strong'), subtitle = document.createElement('span');
    title.textContent = c?.title || a.itemId; subtitle.className = 'sub'; subtitle.textContent = (languageFor(a.source.language)?.name || a.source.language) + ' · ' + new Date(a.openedAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' }); name.append(title,subtitle);
    const response = document.createElement('td'); response.textContent = responseLabel(a); if (a.scored) response.className = a.correct ? 'response-correct' : 'response-incorrect';
    const assistance = document.createElement('td'); assistance.textContent = a.status === 'open' ? 'Pending' : a.helpBeforeResponse.length ? 'Used' : 'None recorded';
    const earlier = document.createElement('td'); earlier.textContent = a.repeated ? 'Repeated item' : 'First item opening';
    if (priorHelpCount(a)) { const prior = document.createElement('span'); prior.className = 'sub'; prior.textContent = 'Source clue seen before check'; earlier.append(prior); }
    tr.append(name,response,assistance,earlier); return tr;
  }));
  $('language-evidence').replaceChildren(...LANGUAGE_REGISTRY.map(l => {
    const tr = document.createElement('tr');
    const values = [l.name, state.evidence.filter(e => e.source.language === l.id).length,
      attempts.filter(a => a.source.language === l.id && a.status === 'completed' && a.assistance === 'assisted').length,
      attempts.filter(a => a.source.language === l.id && a.status === 'completed' && a.repeated).length];
    values.forEach(v => { const td = document.createElement('td'); td.textContent = String(v); tr.append(td); }); return tr;
  }));
  const labels = {source_opened:'Opened a passage',help_opened:'Opened a clue',save:'Changed a save',practice_added:'Added to practice',practice_removed:'Removed from practice',practice_offered:'Offered a reading check',practice_opened:'Opened a reading check',practice_answered:'Recorded a response',practice_skipped:'Skipped a check',practice_abandoned:'Kept an unfinished check',return_to_source:'Returned to the source',reminder_opt_in:'Changed invitations',reminder_snooze:'Snoozed invitations',reminder_dismiss:'Dismissed an invitation',reminder_presented:'Showed an in-tab invitation'};
  $('activity').replaceChildren(...state.eventLog.slice(-60).reverse().map(r => {
    const li = document.createElement('li'), at = document.createElement('time'), text = document.createElement('span');
    at.textContent = new Date(r.event.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    text.textContent = r.status === 'rejected' ? 'Rejected: ' + r.reason.replaceAll('_',' ') : labels[r.event.type] || r.event.type;
    if (r.status === 'rejected') text.className = 'rejected'; li.append(at,text); return li;
  }));
}
function render() {
  if (renderInProgress) return;
  renderInProgress = true;
  try {
    const view = deriveView(state, { now: Date.now() });
    $('saved-badge').textContent = view.counts.savedSources;
    $('queue-badge').textContent = view.counts.queuedItems;
    const saved = isSaved(selectedCase), queued = isQueued(selectedCase);
    $('save').textContent = saved ? 'Saved · remove' : 'Save passage'; $('save').setAttribute('aria-pressed', String(saved));
    $('add-practice').textContent = queued ? 'Queued · remove' : 'Add to practice'; $('add-practice').setAttribute('aria-pressed', String(queued));
    $('journey-level').textContent = view.journey.level;
    $('journey-fill').style.width = (view.journey.count / 4 * 100) + '%';
    $('journey-progress').setAttribute('aria-valuenow', String(view.journey.count));
    $('milestones').querySelectorAll('[data-step]').forEach(li => { const done = Boolean(view.journey.completed[li.dataset.step]); li.classList.toggle('complete',done); li.querySelector('.check').textContent = done ? '✓' : '○'; });
    const opened = new Set(state.encounters.map(e => sourceIdOf(e.source))).size;
    $('session-mini').textContent = opened + ' passage' + (opened === 1 ? '' : 's') + ' opened · ' + view.counts.completedAttempts + ' completed response' + (view.counts.completedAttempts === 1 ? '' : 's');
    renderSaved(); renderQueue(view); renderEvidence();
    if (!view.reminders.enabled || view.activeAttempt || !view.nextPractice || view.reminders.quiet || view.reminders.reasons.some(r => ['snoozed','dismissal_cooldown'].includes(r))) invitationVisible = false;
    if (view.reminders.eligible && !invitationVisible && !storageConflict) {
      invitationVisible = true;
      const currentGeneration = generation;
      queueMicrotask(() => { if (generation === currentGeneration && invitationVisible && !storageConflict) emit('reminder_presented', {}); });
    }
    $('practice-invitation').hidden = !invitationVisible;
    if (view.nextPractice) $('invitation-description').textContent = (caseForItem(view.nextPractice)?.title || 'A saved reading check') + ' · Return to its exact passage afterward.';
    $('storage-conflict').hidden = !storageConflict;
  } finally { renderInProgress = false; }
}
function showHelp() {
  if (!emit('help_opened', { source:selectedCase.source })) return;
  helpVisible = true; refreshPassage(); announceAction('The clue is here. Keep reading whenever you’re ready.');
  if (innerWidth <= 760) $('context-title').scrollIntoView({ block:'start', behavior:'auto' });
}
function pauseCheckForRecovery() {
  // Leaving a blocked modal is a UI action. Keep its exact event record and
  // active attempt untouched until the user exports, reloads or resets.
  if ($('exercise-dialog').open) $('exercise-dialog').close();
  const detail = storageConflict
    ? 'Another tab changed the saved session. Nothing else was recorded here. Export this tab before loading the saved session if you want to keep both versions.'
    : 'This action could not be recorded. Nothing else was added to the check. Export this session, then reset to continue.';
  showRecovery('Your check is paused.', detail);
  if (storageConflict) $('storage-conflict').hidden = false;
  announce(detail, true);
  (storageConflict ? $('conflict-export') : $('export-session')).focus();
}
function sourceReturn(message = 'Back at the same passage and selected word.') {
  const boundAttempt = attemptId, boundCase = attemptCase, currentGeneration = generation;
  if (!emit('return_to_source', { ...(boundAttempt ? {attemptId:boundAttempt} : {}) })) { pauseCheckForRecovery(); return false; }
  const target = state.returnTarget || boundCase?.source || selectedCase.source;
  const targetCase = caseForSource(target);
  if (!targetCase) { announce('The exact source revision is unavailable. The original binding has been retained.',true); return false; }
  if (deriveView(state).returnResolutionRequired && !emit('source_opened', {source:targetCase.source})) { pauseCheckForRecovery(); return false; }
  if ($('exercise-dialog').open) $('exercise-dialog').close();
  attemptId = null; attemptCase = null; submitted = false; selectedCase = targetCase; selectedLanguage = targetCase.language; helpVisible = false;
  $('language-select').value = selectedLanguage; $('case-search').value = '';
  refreshPassage(); renderCaseList(); setView('read');
  requestAnimationFrame(() => {
    if (generation !== currentGeneration || $('exercise-dialog').open) return;
    window.scrollTo({ top:returnScroll, behavior:'instant' });
    const rect = $('selected-word').getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > innerHeight) $('selected-word').scrollIntoView({ block:'center', inline:'nearest', behavior:'auto' });
    $('selected-word').focus({ preventScroll:true });
  });
  announceAction(message); return true;
}
function beginCheck(c = selectedCase) {
  if (attemptId || !c || !checkOwnership()) return;
  if (!state.currentSource || sourceIdOf(state.currentSource) !== sourceIdOf(c.source)) {
    if (!chooseCase(c)) return;
  } else if (selectedCase.id !== c.id) { selectedCase = c; refreshPassage(); }
  setView('read');
  returnScroll = window.scrollY;
  const id = sessionId + ':attempt:' + uniqueId();
  if (!emit('practice_offered', {item:c.item})) return;
  if (!emit('practice_opened', {item:c.item, attemptId:id})) return;
  attemptId = id; attemptCase = c; submitted = false; invitationVisible = false;
  const language = languageFor(c.language), attempt = state.attempts[id];
  $('exercise-language').textContent = language.name + ' · Reading check';
  $('exercise-source').textContent = 'From “' + c.title + '”. Your return place is kept.';
  $('question-sentence').textContent = c.exercise.sentence; $('question-sentence').lang = c.language; $('question-sentence').dir = language.dir || 'ltr';
  $('question-text').textContent = c.exercise.question;
  $('choices').replaceChildren(...c.item.choices.map(choice => {
    const label = document.createElement('label'); label.className = 'choice';
    const input = document.createElement('input'); input.type = 'radio'; input.name = 'meaning'; input.value = choice.id;
    const text = document.createElement('span'); text.textContent = choice.label; label.append(input,text); return label;
  }));
  $('answer-form').reset(); $('exercise-hint').textContent = c.exercise.hint; $('exercise-hint').hidden = true;
  $('answer-result').hidden = true; $('before-answer').hidden = false; $('after-answer').hidden = true; $('need-hint').disabled = false;
  $('need-hint').textContent = 'Show a clue'; $('need-hint').setAttribute('aria-expanded', 'false');
  $('attempt-condition').textContent = attempt.repeated ? 'Previously opened item. This response will stay marked as repeated.' :
    priorHelpCount(attempt) ? 'Source clue seen earlier. Help during this response is tracked separately.' : 'A new item. Help use, uncertainty and skips remain separate.';
  $('exercise-dialog').showModal(); render();
}
function beginNext() { const next = getNextPractice(state, {now:Date.now()}); if (next) beginCheck(caseForItem(next)); else announce('No queued check is due right now. You can revisit one manually.'); }
function finishAnswer(response, uncertain = false) {
  if (!attemptId || submitted || !attemptCase) return;
  const c = attemptCase;
  if (!emit('practice_answered', {item:c.item,attemptId,response,...(uncertain ? {responseState:'uncertain'} : {})})) return;
  submitted = true;
  const a = state.attempts[attemptId];
  $('answer-heading').textContent = uncertain ? 'Uncertainty recorded.' : a.repeated ? (a.correct ? 'Correct on a repeated item.' : 'Repeated item recorded.') :
    a.correct ? (a.assistance === 'assisted' ? 'Correct with a clue.' : 'Correct without a clue during the check.') : 'This interpretation does not fit this sentence.';
  const condition = uncertain ? 'No scored response was added. ' : a.repeated ? 'Earlier exposure stays attached to this attempt. ' : a.assistance === 'assisted' ? 'This response is kept with help recorded. ' : 'One exact reading response was recorded. ';
  $('answer-detail').textContent = condition + (uncertain ? 'You can keep reading or come back to the clue.' : c.exercise.explanation);
  $('answer-result').hidden = false; $('before-answer').hidden = true; $('after-answer').hidden = false;
  $('choices').querySelectorAll('input').forEach(input => { input.disabled = true; });
  $('finish-next').disabled = !getNextPractice(state,{now:Date.now()});
  $('back-source').focus(); render();
}
function leaveCheck(kind = 'practice_abandoned') {
  if (!attemptId) { $('exercise-dialog').close(); return; }
  if (!submitted && !emit(kind,{attemptId})) { pauseCheckForRecovery(); return; }
  sourceReturn(submitted ? 'Back at your place.' : kind === 'practice_skipped' ? 'Skipped. The missing response stays recorded.' : 'Unfinished check kept. Back at your place.');
}
function exportSession() {
  try {
    const data = envelope();
    // Download the same compact representation bounded by the session format.
    // Formatting or even a trailing newline can exceed the accepted byte cap.
    const file = new Blob([JSON.stringify(data)],{type:'application/json'});
    if (file.size > 1_000_000) { announce('This session exceeds the 1 MB export limit. Your current session is unchanged.',true); return; }
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'Nabu-Session-' + new Date().toISOString().slice(0,10) + '.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),1000); announce('Session export created. It preserves events and response conditions.');
  } catch { announce('This session could not be exported.',true); }
}
async function prepareImport(file) {
  if (!file) return;
  if (file.size > 1_000_000) { announce('Import refused: the file exceeds the 1 MB session limit. Your current session is unchanged.',true); return; }
  try {
    const text = await file.text();
    const result = restoreSessionEnvelope(text,{catalog:sessionCatalog,now:Date.now()});
    if (!result.ok) { announce('Import refused: ' + (typeof result.error === 'string' ? result.error : result.error?.message || 'the record did not validate') + '. Your current session is unchanged.',true); return; }
    const originalEnvelope = JSON.parse(text);
    result.envelope = originalEnvelope;
    pendingImport = result;
    const view = deriveView(result.state,{now:Date.now()});
    const dl = document.createElement('dl');
    [['Recorded actions',result.state.eventLog.length],['Saved passages',view.counts.savedSources],['Queued checks',view.counts.queuedItems],['Completed responses',view.counts.completedAttempts],['Fresh unaided responses',view.evidence.length]].forEach(([label,value]) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = label; dd.textContent = String(value); dl.append(dt,dd);
    });
    $('import-summary').replaceChildren(dl);
    $('import-recovery').textContent = result.state.eventLog.length > originalEnvelope.events.length ? 'An open check was recovered as unfinished. No answer was invented.' : 'All recorded outcomes were reproduced against this catalog. This validates record consistency, not whether a person actually performed the recorded actions.';
    $('import-dialog').showModal();
  } catch { announce('Import refused: the file is not a valid session record. Your current session is unchanged.',true); }
}
function confirmImport() {
  if (!pendingImport || !checkOwnership()) return;
  const result = pendingImport;
  adoptRestored(result);
  pendingImport = null; $('import-dialog').close();
  if (!state.currentSource) emit('source_opened',{source:selectedCase.source});
  persist(); render();
  showRecovery('Session restored.', 'Saved passages, the queue and exact response conditions were reconstructed. This is a local record, not independent proof of learner outcomes.');
  announceAction('Imported session restored.');
}
function resetSession() {
  // The user chooses Reset explicitly; keep the old v1 record unchanged.
  generation++; if ($('exercise-dialog').open) $('exercise-dialog').close();
  $('reset-dialog').close(); if ($('import-dialog').open) $('import-dialog').close();
  state = createState({now:Date.now(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'});
  sessionStart = state.clock; sessionId = uniqueId(); sequence = 0; attemptId = null; attemptCase = null; pendingImport = null;
  submitted = false; invitationVisible = false; helpVisible = false; storageConflict = false;
  lastSerialized = readStored(); $('recovery-banner').hidden = true;
  selectedCase = firstCase; selectedLanguage = firstCase.language; $('language-select').value = selectedLanguage; $('case-search').value = '';
  refreshPassage(); renderCaseList(); setView('read',false);
  emit('source_opened',{source:selectedCase.source}); announceAction('Fresh session started.');
}

LANGUAGE_REGISTRY.forEach(l => { const option = document.createElement('option'); option.value = l.id; option.textContent = l.name + ' · ' + l.nativeName; $('language-select').append(option); });
$('language-select').value = selectedLanguage;
$('catalog-total').textContent = CASES.length + ' reading cases'; $('language-total').textContent = 'Across ' + LANGUAGE_REGISTRY.length + ' languages';
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$('language-select').addEventListener('change', event => { selectedLanguage = event.currentTarget.value; $('case-search').value = ''; renderCaseList(); persist(); });
$('case-search').addEventListener('input',renderCaseList);
$('selected-word').addEventListener('click',showHelp);
$('close-help').addEventListener('click',() => { if (!emit('return_to_source',{source:selectedCase.source})) return; helpVisible = false; refreshPassage(); if (innerWidth <= 760) $('selected-word').scrollIntoView({block:'center',inline:'nearest',behavior:'auto'}); $('selected-word').focus({preventScroll:true}); announceAction('Back at the same occurrence.'); });
$('try-check').addEventListener('click',() => beginCheck());
$('start-next').addEventListener('click',beginNext); $('queue-start-next').addEventListener('click',beginNext); $('accept-invitation').addEventListener('click',beginNext);
$('save').addEventListener('click',() => { const saved = isSaved(selectedCase); if (emit('save',{source:selectedCase.source,saved:!saved})) announceAction(saved ? 'Save removed. Practice is unchanged.' : 'Passage saved. Practice is unchanged.'); });
$('add-practice').addEventListener('click',() => { const queued = isQueued(selectedCase); if (emit(queued?'practice_removed':'practice_added',{item:selectedCase.item})) announceAction(queued ? 'Removed from practice. Your save is unchanged.' : 'Added to practice. Your save is unchanged.'); });
$('answer-form').addEventListener('submit',event => { event.preventDefault(); const response = new FormData(event.currentTarget).get('meaning'); if (!response) { $('attempt-condition').textContent = 'Choose an interpretation, select Not sure, or skip.'; return; } finishAnswer(String(response)); });
$('need-hint').addEventListener('click',() => { if (!attemptId || submitted || !$('exercise-hint').hidden) return; if (emit('help_opened',{source:attemptCase.source,attemptId,kind:'item_clue'})) { $('exercise-hint').hidden=false; $('need-hint').textContent='Clue shown'; $('need-hint').setAttribute('aria-expanded','true'); $('attempt-condition').textContent='Help during this response is now recorded.'; } });
$('uncertain-answer').addEventListener('click',() => finishAnswer('unsure',true)); $('skip-check').addEventListener('click',() => leaveCheck('practice_skipped'));
$('close-exercise').addEventListener('click',() => leaveCheck()); $('back-source').addEventListener('click',() => sourceReturn());
$('finish-next').addEventListener('click',() => { if (sourceReturn()) beginNext(); });
$('exercise-dialog').addEventListener('cancel',event => { event.preventDefault(); leaveCheck(); });
$('reminders').addEventListener('change',event => emit('reminder_opt_in',{enabled:event.currentTarget.checked}));
$('save-quiet-hours').addEventListener('click',() => { const start=minuteValue($('quiet-start').value),end=minuteValue($('quiet-end').value); if (!Number.isInteger(start)||!Number.isInteger(end)) {announce('Choose both quiet-hour times.',true);return;} if(emit('reminder_opt_in',{enabled:state.reminders.enabled,quietStartMinute:start,quietEndMinute:end}))announceAction(start===end?'Quiet hours disabled; invitations keep their cooldown.':'Quiet hours saved.'); });
$('snooze-invitation').addEventListener('click',() => {invitationVisible=false;emit('reminder_snooze',{until:Date.now()+10*60000});});
$('dismiss-invitation').addEventListener('click',() => {invitationVisible=false;emit('reminder_dismiss',{});});
$('copy-cue').addEventListener('click',async() => {const text=selectedCase.passage.before+selectedCase.passage.target+selectedCase.passage.after+'\n'+selectedCase.gloss+'\n'+selectedCase.explanation;try{await navigator.clipboard.writeText(text);announce('Clue copied.');}catch{$('copy-fallback').hidden=false;$('copy-fallback').value=text;$('copy-fallback').focus();$('copy-fallback').select();announce('Select and copy the clue.');}});
$('open-evidence').addEventListener('click',()=>setView('evidence'));
['export-session','conflict-export','export-before-import','export-before-reset'].forEach(id=>$(id).addEventListener('click',exportSession));
$('import-session').addEventListener('click',()=>{$('session-file').value='';$('session-file').click();});
$('session-file').addEventListener('change',event=>prepareImport(event.currentTarget.files?.[0]));
$('confirm-import').addEventListener('click',confirmImport); $('cancel-import').addEventListener('click',()=>{pendingImport=null;$('import-dialog').close();});
$('import-dialog').addEventListener('cancel',()=>{pendingImport=null;});
$('reset').addEventListener('click',()=>$('reset-dialog').showModal()); $('confirm-reset').addEventListener('click',resetSession); $('cancel-reset').addEventListener('click',()=>$('reset-dialog').close());
$('conflict-reload').addEventListener('click',()=>{const raw=readStored(),result=replayStored(raw);if(!result?.ok){announce('The saved record could not be validated. It was not loaded or overwritten.',true);return;}lastSerialized=raw;storageConflict=false;adoptRestored(result);persist();showRecovery('Loaded the saved session.','This tab now follows the latest validated local record.');announceAction('Saved session loaded.');});
$('dismiss-recovery').addEventListener('click',()=>{$('recovery-banner').hidden=true;});
$('about').addEventListener('click',()=>$('about-dialog').showModal()); $('close-about').addEventListener('click',()=>$('about-dialog').close());
window.addEventListener('storage',event=>{if(event.key===storageKey&&event.newValue!==lastSerialized){storageConflict=true;render();announce('Another tab changed this session. Your work here is paused.',true);}});
const restored = restoreOnLoad();
refreshPassage(); renderCaseList(); setView(selectedView,false);
if (!restored && !storageConflict) emit('source_opened',{source:selectedCase.source});
if (restoredMessage) showRecovery('Welcome back.',restoredMessage);
render();
setInterval(()=>render(),15000);
globalThis.NabuLocal = Object.freeze({ build:$('build-id').dataset.buildId || 'unbuilt-source',catalogVersion:CATALOG_VERSION,
  getState:()=>structuredClone(state),getEvents:()=>structuredClone(state.eventLog),derive:()=>deriveView(state,{now:Date.now()}),
  getSelection:()=>({caseId:selectedCase.id,view:selectedView,language:selectedLanguage}),exportRecord:()=>structuredClone(envelope()) });
