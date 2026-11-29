/** Presentation only. Evidence aggregation and time/binding checks live in learner-profile.mjs. */
export const PROFILE_MODALITIES = Object.freeze(['recognition', 'recall', 'production']);
const LABELS = {recognition: 'Recognition', recall: 'Recall', production: 'Production'};
const QUESTIONS = {
  recognition: 'Can I recognize the meaning?',
  recall: 'Can I retrieve it without seeing the answer?',
  production: 'Can I use it in an appropriate response?',
};
const STATES = {
  independent: {label: 'Unaided evidence', short: 'Unaided', description: 'At least one correct, isolated check without help. Read the conditions and later results below.'},
  assisted: {label: 'With help so far', short: 'With help', description: 'A correct isolated response used assistance. An unaided check would give different evidence.'},
  attempted: {label: 'Checked; keep exploring', short: 'Checked', description: 'There are scored isolated checks, but no correct unaided response in this record.'},
  unassessed: {label: 'Not yet assessed', short: 'Unassessed', description: 'No scored, isolated check is recorded for this skill. This does not mean the learner cannot do it.'},
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const date = at => Number.isFinite(at) && at >= 0 ? new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', year: 'numeric'}).format(new Date(at)) : 'Not recorded';
const when = (row, fictional) => fictional && Number.isInteger(row?.day ?? row?.lastDay) ? `Day ${row.day ?? row.lastDay}` : date(row?.at ?? row?.lastAt);
const state = mode => STATES[mode?.state] || STATES.unassessed;
const modes = profile => profile?.modalities || {};

export function learningBadge(profile) {
  return {
    recognition: modes(profile).recognition?.state || 'unassessed',
    recall: modes(profile).recall?.state || 'unassessed',
    production: modes(profile).production?.state || 'unassessed',
    due: profile?.schedule?.status === 'due',
    hasEvidence: PROFILE_MODALITIES.some(key => modes(profile)[key]?.state && modes(profile)[key].state !== 'unassessed'),
  };
}

/** Map filtering uses the same categorical projection that the inspector reads. */
export function matchesLearningFilter(profile, filter = 'all', lens = 'overview') {
  const keys = PROFILE_MODALITIES.includes(lens) ? [lens] : PROFILE_MODALITIES;
  const values = keys.map(key => modes(profile)[key]?.state || 'unassessed');
  if (filter === 'assessed') return values.some(value => value !== 'unassessed');
  if (filter === 'due') return profile?.schedule?.status === 'due';
  if (filter === 'independent') return values.includes('independent');
  if (filter === 'assisted') return values.includes('assisted') && !values.includes('independent');
  if (filter === 'attempted') return values.includes('attempted') && !values.includes('independent') && !values.includes('assisted');
  if (filter === 'unassessed') return values.every(value => value === 'unassessed');
  return true;
}

export function learnerSummaryText(profile, lens = 'overview') {
  if (lens === 'schedule') return scheduleLabel(profile?.schedule?.status);
  if (PROFILE_MODALITIES.includes(lens)) return `${LABELS[lens]}: ${state(modes(profile)[lens]).label.toLowerCase()}`;
  const items = PROFILE_MODALITIES.filter(key => modes(profile)[key]?.state === 'independent').map(key => LABELS[key].toLowerCase());
  if (items.length) return `Unaided: ${items.join(', ')}`;
  if (PROFILE_MODALITIES.some(key => modes(profile)[key]?.state === 'assisted')) return 'Correct with help; no unaided evidence';
  if (PROFILE_MODALITIES.some(key => modes(profile)[key]?.state === 'attempted')) return 'Isolated checks recorded';
  return 'No isolated assessment recorded';
}

function scheduleLabel(status) {
  return {due: 'Review due', scheduled: 'Review scheduled', new: 'New practice item', reference: 'Reference only', unavailable: 'No review schedule', 'historical-unavailable': 'Schedule unavailable at this date'}[status] || 'No review schedule';
}

function ring(profile, selected) {
  const paths = PROFILE_MODALITIES.map((key, i) => {
    const status = modes(profile)[key]?.state || 'unassessed';
    // Each equal segment represents one skill. Arc length never represents a score.
    return `<circle class="profile-ring-segment is-${esc(status)} ${selected === key ? 'is-active' : ''}" cx="56" cy="56" r="43" pathLength="300" stroke-dasharray="${status === 'assisted' ? '7 5 7 5 7 5 7 5 7 5 7 5 7 221' : '86 214'}" transform="rotate(${i * 120 - 84} 56 56)"/>`;
  }).join('');
  return `<svg class="profile-ring" viewBox="0 0 112 112" aria-hidden="true"><circle cx="56" cy="56" r="35" class="profile-ring-core"/>${paths}<text x="56" y="52" text-anchor="middle" class="profile-ring-number">3</text><text x="56" y="68" text-anchor="middle" class="profile-ring-word">skills</text></svg>`;
}

function evidencePanel(profile, modality, fictional) {
  const value = modes(profile)[modality] || {}, info = state(value);
  const isolated = count(value.unaidedTotal) + count(value.assistedTotal);
  const checks = [
    ['Without help', value.unaidedCorrect, value.unaidedTotal],
    ['With assistance', value.assistedCorrect, value.assistedTotal],
    ['Delayed checks', value.delayedCorrect, value.delayedTotal],
    ['New context', value.newContextCorrect, value.newContextTotal],
  ];
  return `<section class="skill-detail" aria-label="${LABELS[modality]} evidence">
    <div class="skill-question">${QUESTIONS[modality]}</div>
    <div class="evidence-hero">${ring(profile, modality)}<div><span class="evidence-state is-${esc(value.state || 'unassessed')}">${info.label}</span><p>${esc(info.description)}</p></div></div>
    <div class="evidence-counts">${checks.map(([label, correct, total]) => `<div><span>${label}</span><strong>${count(total) ? `${count(correct)} <small>of ${count(total)}</small>` : '<small>Not assessed</small>'}</strong><small>${count(total) ? 'correct responses' : 'No result to infer'}</small></div>`).join('')}</div>
    <p class="evidence-conditions">${isolated} isolated check${isolated === 1 ? '' : 's'}${count(value.compoundTotal) ? ` · ${count(value.compoundTotal)} joint-task participation${count(value.compoundTotal) === 1 ? '' : 's'} counted separately` : ''}${count(value.unscored) ? ` · ${count(value.unscored)} unscored response${count(value.unscored) === 1 ? '' : 's'}` : ''}. Delayed and new-context counts are subsets of unaided isolated checks.</p>
    ${value.lastAt != null || value.lastDay != null ? `<div class="last-check"><span>Latest recorded result</span><strong>${esc(resultLabel(value.lastResult))}</strong><small>${esc(when(value, fictional))}</small></div>` : ''}
  </section>`;
}

function resultLabel(result) {
  return {correct: 'Correct response', incorrect: 'Incorrect response', unscored: 'Not scored', skipped: 'Skipped'}[result] || 'Result unavailable';
}

function schedulePanel(schedule = {}, fictional) {
  const rows = Array.isArray(schedule.modeRows) ? schedule.modeRows : [];
  const available = ['due', 'scheduled', 'new'].includes(schedule.status);
  return `<section class="schedule-card"><div class="section-label"><span>Review timing</span><span class="schedule-state ${schedule.status === 'due' ? 'is-due' : ''}">${esc(scheduleLabel(schedule.status))}</span></div>
    <p>${schedule.status === 'historical-unavailable' ? 'This record contains the current schedule only. It cannot reconstruct an earlier review date.' : schedule.status === 'reference' ? 'Saved for reference. Saving a word does not start an assessment.' : available ? 'Timing comes from the saved practice schedule. A due date is a reminder, not a knowledge score.' : 'No usable practice schedule is connected for this word.'}</p>
    ${available ? `<dl class="schedule-facts"><div><dt>Next review</dt><dd>${schedule.dueDay != null && fictional ? `Day ${schedule.dueDay}` : date(schedule.dueAt)}</dd></div><div><dt>Last review</dt><dd>${schedule.lastReviewDay != null && fictional ? `Day ${schedule.lastReviewDay}` : date(schedule.lastReviewAt)}</dd></div><div><dt>Recorded reviews</dt><dd>${count(schedule.reviews)}</dd></div><div><dt>Recorded lapses</dt><dd>${count(schedule.lapses)}</dd></div></dl>` : ''}
    ${rows.length ? `<details class="profile-details"><summary>Review modes (${rows.length})</summary><ul>${rows.map(row => `<li><strong>${esc(row.label || row.mode || row.key)}</strong><span>${esc(row.state || row.status || 'Recorded schedule')}${row.dueAt != null ? ` · ${date(row.dueAt)}` : ''}</span></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

function historyPanel(profile, fictional, modality) {
  const all = Array.isArray(profile.history) ? profile.history : [];
  const rows = all.filter(row => row.modality === modality).slice(0, 30);
  return `<section class="history-panel"><div class="section-label"><span>${LABELS[modality]} history</span><span class="sub-label">${rows.length}${all.filter(row => row.modality === modality).length > 30 ? '+' : ''} record${rows.length === 1 ? '' : 's'}</span></div><p class="history-explainer">One result keeps its original assistance and task conditions. Joint tasks stay separate from isolated word checks.</p>
    ${rows.length ? `<ol class="evidence-history">${rows.map(row => `<li class="history-${esc(row.result || 'unscored')}"><div class="history-topline"><strong>${esc(resultLabel(row.result))}</strong><time>${esc(when(row, fictional))}</time></div><div class="history-tags"><span>${row.assistance === 'unaided' ? 'Without help' : 'With assistance'}</span><span>${row.scope === 'compound' ? 'Joint task' : 'Isolated check'}</span>${row.delayed ? '<span>Delayed check</span>' : ''}${row.newContext ? '<span>New context</span>' : ''}</div>${row.context ? `<p dir="auto">${esc(row.context)}</p>` : ''}${row.taskLabel ? `<small>${esc(row.taskLabel)}</small>` : ''}</li>`).join('')}</ol>` : '<div class="profile-empty"><strong>No checks recorded for this skill.</strong><p>Encountering or saving a word is useful activity, but it does not answer an assessment question.</p></div>'}
  </section>`;
}

export function renderLearnerPanel(profile, {tab = 'evidence', modality = 'recognition', learnerName = 'This learner'} = {}) {
  if (!profile) return '<section class="node-profile"><p class="profile-empty">No learner record is connected to this word.</p></section>';
  if (!PROFILE_MODALITIES.includes(modality)) modality = 'recognition';
  const fictional = profile.dataStatus === 'fictional';
  const status = {fictional: 'Fictional learner example', 'imported-unverified': 'Imported records · unverified', 'account-records': 'Account records', unconnected: 'Assessment not connected'}[profile.dataStatus] || 'Assessment not connected';
  const next = profile.nextAction || {title: 'Try an isolated check', reason: 'Start with a single word and record the help used.'};
  return `<section class="node-profile" aria-label="Per-word learner profile"><div class="node-profile-heading"><div><p class="eyebrow">THIS LEARNER · THIS WORD</p><h3>${esc(learnerName)}’s evidence</h3></div><span class="record-source ${fictional ? 'is-fictional' : ''}">${esc(status)}</span></div>
    <nav class="profile-tabs" aria-label="Selected word details"><button data-profile-tab="evidence" aria-pressed="${tab === 'evidence'}">Evidence</button><button data-profile-tab="history" aria-pressed="${tab === 'history'}">History</button><button data-profile-tab="connections" aria-pressed="${tab === 'connections'}">Connections</button></nav>
    ${tab !== 'connections' ? `<div class="skill-switcher" role="group" aria-label="Skill to inspect">${PROFILE_MODALITIES.map(key => `<button data-profile-modality="${key}" aria-pressed="${modality === key}"><span class="skill-state-mark is-${esc(modes(profile)[key]?.state || 'unassessed')}" aria-hidden="true"></span><strong>${LABELS[key]}</strong><small>${state(modes(profile)[key]).short}</small></button>`).join('')}</div>
    ${tab === 'history' ? historyPanel(profile, fictional, modality) : `${evidencePanel(profile, modality, fictional)}<section class="next-check"><span class="eyebrow">NEXT USEFUL CHECK</span><h4>${esc(next.title)}</h4><p>${esc(next.reason)}</p><button class="text-button" data-next-profile>Inspect another word</button></section>${schedulePanel(profile.schedule, fictional)}`}
    <details class="profile-details evidence-basis"><summary>What these signals mean</summary><p>Each ring segment represents one skill. It shows the kind of recorded evidence, not a percentage mastered. Position still describes semantic similarity; the center color still describes language.</p><p>Isolated checks, assistance, delayed checks, and new contexts are kept separate. A correct joint-task response does not establish independent knowledge of every word in the task.</p><p>${fictional ? 'These assessment examples are authored fiction for trying the interface. They are not measurements of an actual person.' : profile.dataStatus === 'imported-unverified' ? 'These are user-supplied records. Importing them does not verify the assessor, the conditions, or the target binding.' : 'Missing assessment records remain unknown. This view does not manufacture a model estimate from saved cards or review intervals.'}</p></details>` : ''}
  </section>`;
}
