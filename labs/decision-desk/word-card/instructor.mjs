import { OCCURRENCES, GRAPH_ROUTES, resolveOccurrence } from './content.mjs';
import { encounter, inspect, recommend } from './engine.mjs';
import { profiles, historyFor } from './histories.mjs';
import { readJournal } from './journal.mjs';

const stageNames = ['Translation', 'Static exercise', 'Nabu evidence'];
const storeKey = 'nabu.instructor-rehearsal.v1';
const actions = {
  read: 'Give the meaning and return to the passage',
  retrieve: 'Offer a chance to retrieve the form',
  produce: 'Offer a chance to produce a new example',
  leave: 'Leave the reader alone',
};
const choices = {
  reteach: 'Reteach the word',
  rehearse: 'Rehearse the cue',
  move: 'Move on',
  insufficient: 'Not enough evidence',
};
const skills = {
  meaning: 'Meaning in context', who: 'Who', when: 'When', retrieve: 'Retrieve the form',
  produce: 'Produce a form', recipient: 'Identify the recipient',
};
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const evidencePage = params.get('view') === 'evidence';
const appendLive = params.get('journal') === '1' && !evidencePage;
const language = $('language'), learner = $('learner'), goal = $('goal'), panel = $('panel');
let rows = [];
let clock;
let caseData;
let sessionRecords = [];
let storedOK = true;

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, handler, cls) {
  const item = el('button', text, cls);
  item.type = 'button';
  item.addEventListener('click', handler);
  return item;
}
function link(text, href, cls) {
  const a = el('a', text, cls);
  a.href = href;
  return a;
}
function scope(id = learner.value) {
  const lang = language.value;
  const occurrenceId = lang === 'es' ? 'es-storm' : 'ar-loan';
  const events = historyFor(id, lang);
  const live = appendLive && id === params.get('learner') && lang === params.get('lang') ? readJournal(lang, id) : [];
  return { lang, id, goal: goal.value, occurrenceId, occurrence: OCCURRENCES[occurrenceId], events: [...events, ...live], liveCount: live.length };
}
function context(c) {
  return { events: c.events, learnerId: c.id, goal: c.goal, occurrenceId: c.occurrenceId };
}
function query(c, extra = {}) {
  return new URLSearchParams({ lang: c.lang, learner: c.id, goal: c.goal, ...extra });
}
function caseName(id) {
  return 'Reader ' + String.fromCharCode(65 + profiles.findIndex(p => p.id === id));
}
function actionName(key, lang) {
  if (key === 'rehearse') return lang === 'es' ? 'Rehearse who and when' : 'Rehearse who received the book';
  return choices[key];
}
function sourceBlock(anchor, occurrenceId) {
  const authored = OCCURRENCES[occurrenceId];
  const ref = anchor?.ref ?? (anchor?.contentId ? anchor : {
    contentId: anchor?.sourceId, version: anchor?.revision, annotationId: anchor?.spanId
  });
  const located = resolveOccurrence(ref);
  const source = el('div');
  const changed = located.status === 'located' && (
    (anchor.start != null && (anchor.start !== located.scalar[0] || anchor.end !== located.scalar[1])) ||
    (anchor.surface != null && anchor.surface !== located.quote) ||
    (anchor.segmentId != null && anchor.segmentId !== located.segmentId)
  );
  if (located.status !== 'located' || changed) {
    source.append(el('p', 'The original source or span is unavailable for this revision.', 'muted'),
      el('small', [ref.contentId, 'revision ' + ref.version, ref.annotationId].join(' · ')));
    return source;
  }
  const segment = located.source.segments.find(s => s.id === located.segmentId);
  const [start, end] = located.utf16;
  const quote = el('blockquote');
  quote.lang = anchor.lang ?? authored?.lang ?? 'und';
  quote.dir = 'auto';
  quote.append(segment.text.slice(0, start), el('mark', segment.text.slice(start, end)), segment.text.slice(end));
  source.append(quote, el('small', [ref.contentId, 'revision ' + ref.version, ref.annotationId, 'span [' + located.scalar.join(', ') + ') · Unicode code points'].join(' · ')));
  return source;
}
function exactSource(event) {
  const d = el('details', null, 'source-detail');
  d.append(el('summary', 'Inspect the original source and span'), sourceBlock(event.anchor, event.occurrenceId));
  return d;
}
function rawText(response) {
  if (response == null || response === '') return 'No response';
  return typeof response === 'string' ? response : JSON.stringify(response);
}
function helpText(event) {
  if (event.kind === 'skip') return 'Explicit skip';
  if (event.helpObserved === false) return 'Help timing unavailable';
  if (event.helpAt == null) return 'No in-check hint recorded';
  if (event.helpAt < event.shownAt) return 'Help preceded this check';
  const before = event.helpAt <= event.at;
  const seconds = Math.abs(event.at - event.helpAt) / 1000;
  return 'Hint ' + Number(seconds.toFixed(2)) + ' s ' + (before ? 'before' : 'after') + ' the response';
}
function sheetEvidence(c, events) {
  const group = el('div',null,'sheet-evidence');
  const sources = new Map();
  for (const e of events.filter(e => ['answer','skip'].includes(e.kind))) {
    const label = e.occurrenceId === c.occurrenceId ? 'Original passage'
      : '“' + e.prompt.stimulus + '”';
    const skill = skills[e.prompt.skill] ?? e.prompt.skill;
    const mark = e.kind === 'skip' ? 'skipped' : rawText(e.response);
    const key = e.kind === 'answer' && e.status !== 'match' ? ' (key: ' + e.prompt.key + ')' : '';
    const help = e.assisted ? ' · with hint' : '';
    const parts = sources.get(label) ?? [];
    parts.push(skill + ': ' + mark + key + help);
    sources.set(label,parts);
  }
  for (const [label,parts] of sources) {
    const line = el('p',null,'meta');
    line.append(el('strong',label + '  '),parts.join(' · '));
    group.append(line);
  }
  if (!sources.size) group.append(el('p','No qualifying independent answer for this decision.','meta'));
  return group;
}
function receiptLink(id) {
  const destination = 'receipt-' + id;
  const a = link(id,'#' + encodeURIComponent(destination));
  a.addEventListener('click', () => {
    const target = document.getElementById(destination);
    for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    target?.focus({preventScroll:true});
  });
  return a;
}
function offerReceipt(e) {
  const receipt = e.offer;
  const section = el('div',null,'recorded-offer');
  const view = {read:'Contextual meaning and return to reading',retrieve:'Optional button: “Try recalling the form”',produce:'Optional button: “Try using it in a new sentence”',leave:'Contextual meaning and return to reading, with no practice invitation'};
  section.append(el('h3','Recorded when this card opened'), el('p',view[receipt.action] ?? receipt.action));
  const goalText = receipt.goal === 'friday' ? 'Friday transfer' : 'Read for pleasure';
  section.append(el('small',goalText + ' · ' + receipt.policy + (receipt.promptId ? ' · ' + receipt.promptId : '')),el('p',receipt.reason));
  if (Number.isFinite(receipt.observedThrough)) section.append(el('small','Evidence available through ' + new Date(receipt.observedThrough).toISOString()));
  const used = el('p',null,'meta');
  if (receipt.evidenceIds.length) {
    used.append('Evidence used: ');
    receipt.evidenceIds.forEach((id, i) => { if (i) used.append(' · '); used.append(receiptLink(id)); });
  } else used.textContent = 'No prior scored response informed this offer.';
  section.append(used);
  return section;
}
function evidenceRow(e) {
  const row = el('div', null, 'response');
  row.id = 'receipt-' + e.id; row.tabIndex = -1;
  if (e.kind === 'answer' || e.kind === 'skip') {
    row.append(el('h3', e.prompt?.text ?? e.prompt?.question ?? e.promptId));
    if (e.prompt?.stimulus && typeof e.prompt.stimulus === 'string') {
      const stimulus = el('p', e.prompt.stimulus);
      stimulus.dir = 'auto';
      row.append(stimulus);
    }
    row.append(el('p', 'Observed: ' + rawText(e.response) + '  ·  Key: ' + rawText(e.prompt?.key)));
    const status = {match:'Matched',assisted_match:'Matched with help',mismatch:'Did not match',unassessed:'Unscored',needs_review:'Awaiting review'}[e.status] ?? e.status ?? 'Unscored';
    row.append(el('small', [skills[e.prompt?.skill] ?? e.prompt?.skill, status, helpText(e)].filter(Boolean).join(' · ')));
  } else {
    if (e.kind === 'open' && e.offer) row.append(offerReceipt(e));
    else if (e.kind === 'show') {
      const origin = { 'card-offer':'Learner accepted the optional card activity', 'manual-probe':'Explicit rehearsal probe' }[e.origin];
      row.append(el('h3',origin ?? 'Check displayed'),el('p',e.prompt?.text ?? e.promptId));
      if (e.offerReceiptId) {
        const ref = el('p',null,'meta');
        ref.append('Card opening: ',receiptLink(e.offerReceiptId));
        row.append(ref);
      }
    } else {
      const what = e.kind === 'translate' && e.translationLanguage ? 'Translation · ' + e.translationLanguage : e.kind;
      row.append(el('h3',what));
      if (e.kind === 'open') row.append(el('p','The recommendation at this opening was not recorded.','meta'));
    }
    row.append(el('small', 'Reader interaction. This adds no correctness evidence.'));
  }
  row.append(exactSource(e));
  return row;
}
function answers(c) {
  return c.events.filter(e => e.kind === 'answer' || e.kind === 'skip');
}
// The conventional worksheet keys one submitted answer while omitting help and history.
function staticItem(c) {
  return answers(c).find(e => e.kind === 'answer' && e.occurrenceId === c.occurrenceId && e.prompt?.skill === 'meaning')
    ?? answers(c).find(e => e.kind === 'answer' && e.occurrenceId === c.occurrenceId)
    ?? null;
}
function staticChoice(item) {
  if (!item) return 'insufficient';
  if (item.status === 'match' || item.status === 'assisted_match') return 'move';
  if (item.status === 'mismatch') return item.prompt.skill === 'meaning' ? 'reteach' : 'rehearse';
  return 'insufficient';
}

function plainEvidence(c) {
  const section = el('section');
  section.append(sourceBlock(c.occurrence, c.occurrenceId), el('h3', 'Meaning in this sentence'), el('p', c.occurrence.meaning));
  section.append(el('p', 'The bilingual card supplies the meaning. This view has no learner response.', 'meta'));
  return section;
}
function staticEvidence(c) {
  const section = el('section');
  const e = staticItem(c);
  if (!e) {
    section.append(el('p', 'There is no submitted response on the source worksheet for this reader.'));
    return section;
  }
  const ordinaryMark = ['match', 'assisted_match'].includes(e.status) ? 'Correct' : e.status === 'mismatch' ? 'Incorrect' : 'Unscored';
  section.append(sourceBlock(e.anchor, e.occurrenceId), el('h3', e.prompt.text ?? e.prompt.question), el('p', 'Answer: ' + rawText(e.response)),
    el('p', 'Worksheet mark: ' + ordinaryMark + ' · Key: ' + rawText(e.prompt.key), 'meta'));
  return section;
}
function addRoute(parent, route, title) {
  const details = el('details', null, 'route');
  details.append(el('summary', title));
  const ul = el('ul');
  for (const e of route) {
    const li = el('li');
    li.append(el('strong', e.from), el('span', e.relation + ' →', 'edge'), el('strong', e.to), el('small', e.purpose));
    ul.append(li);
  }
  details.append(ul);
  parent.append(details);
}
function fullEvidence(c) {
  const section = el('section', null, 'responses');
  section.append(el('h3', 'What this reader actually answered'));
  const relevant = answers(c);
  if (!relevant.length) section.append(el('p', 'No answered check or explicit skip in this replay.'));
  relevant.forEach(e => section.append(evidenceRow(e)));
  const other = c.events.filter(e => e.kind !== 'answer' && e.kind !== 'skip');
  if (other.length) {
    const d = el('details');
    d.append(el('summary', 'Reading activity (' + other.length + ')'));
    other.forEach(e => d.append(evidenceRow(e)));
    section.append(d);
  }
  addRoute(section, GRAPH_ROUTES[c.lang], 'Why this fresh example?');
  if (c.lang === 'es') addRoute(section, GRAPH_ROUTES.bridge, 'Corrí, correr and zapatos · a sentence bridge');
  return section;
}

function logChoice(stage, choice) {
  const elapsedMs = Math.max(0, Math.round(performance.now() - clock));
  const row = {stage:stageNames[stage], choice, elapsedMs};
  rows.push(row);
  const record = {caseId:caseData.id, language:caseData.lang, goal:caseData.goal, occurrenceId:caseData.occurrenceId,
    revision:caseData.occurrence.revision, recordedAt:new Date().toISOString(), liveCount:caseData.liveCount, runId:caseData.runId, synthetic:true, ...row};
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) ?? '[]');
    localStorage.setItem(storeKey, JSON.stringify([...saved, record]));
  } catch {
    storedOK = false;
    sessionRecords.push(record);
    $('notice').textContent = 'Browser storage is unavailable. This session still displays your choices.';
  }
  refreshLedger();
}
function decisionForm(c, stage) {
  const form = el('form'), fieldset = el('fieldset'), labels = el('div', null, 'choices');
  fieldset.append(el('legend', 'How would you spend tomorrow’s five minutes?'));
  for (const value of Object.keys(choices)) {
    const label = el('label'), radio = el('input');
    radio.type = 'radio'; radio.name = 'choice'; radio.value = value; radio.required = true;
    label.append(radio, actionName(value, c.lang));
    labels.append(label);
  }
  fieldset.append(labels);
  const footer = el('div', null, 'decision-foot');
  const submit = el('button', stage < 2 ? 'Record choice & continue' : 'Record choice & compare', 'primary');
  submit.type = 'submit';
  footer.append(submit, el('small', 'Time starts when each view opens.'));
  form.append(fieldset, footer);
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const choice = new FormData(form).get('choice');
    if (!Object.hasOwn(choices, choice)) return;
    logChoice(stage, choice);
    renderStage(true);
  });
  return form;
}
function stageBar(stage) {
  const nav = el('div', null, 'stage-nav');
  stageNames.forEach((name, i) => {
    const badge = el('span', (i + 1) + ' · ' + name);
    if (i === stage) badge.setAttribute('aria-current', 'step');
    nav.append(badge);
  });
  return nav;
}
function baselineReport(c, model) {
  const rules = [
    ['Translation', 'Without a student answer, defer the teaching decision.', 'insufficient'],
    ['Static exercise', 'Use the one worksheet mark. Move on after a match, rehearse the missed skill after a miss, or defer with no scored answer.', staticChoice(staticItem(c))],
    ['Nabu evidence', model.reason, model.decision],
  ];
  const table = el('table', null, 'compare'), tr = el('tr');
  ['Material', 'Rule', 'Decision'].forEach(name => tr.append(el('th', name)));
  table.append(tr);
  for (const [name,rule,value] of rules) {
    const r = el('tr');
    r.append(el('th', name), el('td', rule), el('td', actionName(value,c.lang)));
    table.append(r);
  }
  const section = el('section', null, 'divider');
  section.append(el('h3', 'What the three rules conclude'), table);
  for (const [name,,value] of rules.slice(0,2)) {
    section.append(el('p', (value === model.decision ? 'Tie with ' : 'Different choice from ') + name.toLowerCase() + ': ' + actionName(value,c.lang) + '.', 'meta'));
  }
  return section;
}
function assistanceContrast(c) {
  const d = el('details', null, 'route');
  d.append(el('summary', 'What if the same answer followed a hint?'));
  const derived = scope('production');
  derived.goal = 'friday';
  derived.events = historyFor('production', c.lang);
  const target = derived.events.find(e => e.prompt.skill === (c.lang === 'es' ? 'when' : 'recipient'));
  const altered = (kind, helpAt) => encounter({
    ...target, kind, helpAt, response:kind === 'skip' ? null : target.response
  });
  const variants = [
    ['Independent answer', target],
    ['Hint one second before answering', altered('answer',target.at - 1000)],
    ['Explicit skip', altered('skip',null)]
  ];
  d.append(el('p', 'Each synthetic replay has the same Friday goal, source and earlier evidence. Only the final interpretation changes.', 'muted'));
  for (const [label, variant] of variants) {
    const events = derived.events.map(e => e.id === target.id ? variant : e);
    const decision = inspect({...context(derived),events});
    const offer = recommend({...context(derived),events});
    d.append(el('h3',label), el('p', rawText(variant.response) + ' · ' + actions[offer.action] + '. Tomorrow: ' + actionName(decision.decision,c.lang) + '.'));
  }
  const saved = encounter({id:'contrast/save',kind:'save',learnerId:derived.id,occurrenceId:c.occurrenceId,at:target.at});
  const savedOnly = recommend({...context(derived),events:[saved]});
  d.append(el('h3','A save with no revisit'),el('p',savedOnly.reason),exactSource(target));
  return d;
}
function renderComparison(c) {
  const model = inspect(context(c)), recommendation = recommend(context(c));
  const section = el('section', null, 'result'), title = el('h2', 'Your teaching decision');
  title.tabIndex = -1;
  section.append(title);
  for (const row of rows) {
    section.append(el('p', row.stage + ' · ' + actionName(row.choice,c.lang) + ' · ' + (row.elapsedMs/1000).toFixed(1) + ' s'));
  }
  const change = rows[0].choice === rows[2].choice ? 'Your translation and evidence choices were the same.' : 'You changed your choice after seeing the evidence.';
  const staticChange = rows[1].choice === rows[2].choice ? 'Your static exercise and full-evidence choices were the same.' : 'Your full-evidence choice differed from your worksheet choice.';
  section.append(el('p', change + ' ' + staticChange), baselineReport(c,model));
  const next = el('section', null, 'divider');
  next.append(el('h3', 'Current recommendation for this goal'), el('p', actions[recommendation.action]), el('p', recommendation.reason, 'muted'));
  section.append(next, fullEvidence(c), assistanceContrast(c));
  const footer = el('div', null, 'decision-foot');
  footer.append(link('Open the four-reader evidence sheet', './instructor.html?' + query(c,{view:'evidence'})), button('Replay this case', () => resetCase(true)));
  section.append(footer);
  panel.replaceChildren(section);
  return title;
}
function renderStage(focus = false) {
  const c = caseData;
  const stage = rows.length;
  let title;
  if (stage === stageNames.length) {
    title = renderComparison(c);
  } else {
    const card = el('article', null, 'case');
    title = el('h2', ['A translated word', 'A marked worksheet', 'The source-linked answers'][stage]);
    title.tabIndex = -1;
    const head = el('div', null, 'case-head');
    head.append(title, el('span', caseName(c.id) + ' · Synthetic replay', 'case-id'));
    card.append(head, [plainEvidence, staticEvidence, fullEvidence][stage](c), decisionForm(c,stage));
    panel.replaceChildren(stageBar(stage), card);
  }
  if (focus) title.focus();
  clock = performance.now();
}
function refreshLedger() {
  let log = sessionRecords;
  try { log = [...JSON.parse(localStorage.getItem(storeKey) ?? '[]'), ...sessionRecords]; } catch { /* session-only rows remain visible */ }
  const records = $('records');
  records.replaceChildren();
  if (!log.length) { records.append(el('p', 'No choices recorded yet.', 'meta')); return; }
  const table = el('table',null,'ledger-table'), tr = el('tr');
  ['Reader', 'Material', 'Your choice', 'Time'].forEach(item => tr.append(el('th',item)));
  table.append(tr);
  for (const r of log.slice(-18).reverse()) {
    const row = el('tr');
    [caseName(r.caseId) + ' · ' + r.language.toUpperCase(), r.stage, actionName(r.choice,r.language), (r.elapsedMs/1000).toFixed(1) + ' s'].forEach(v => row.append(el('td',v)));
    table.append(row);
  }
  records.append(el('p', 'Your latest ' + Math.min(18, log.length) + ' choices. Decision times include time spent reading the respective screens.', 'meta'), table);
}
function renderSheet() {
  const c = scope(), container = el('section',null,'page-cases');
  $('title').textContent = 'Evidence behind the next action';
  $('intro').textContent = (c.lang === 'es' ? 'Spanish' : 'Arabic') + ' · Four synthetic readers meet the same occurrence. Each row names the evidence that changes the offer.';
  $('reader-filter').hidden = true; $('goal-filter').hidden = true; $('ledger').hidden = true;
  const source = sourceBlock(c.occurrence,c.occurrenceId);
  source.className = 'sheet-source';
  container.append(source, el('p','The authored evidence below lists first responses. All four histories here began without in-check hints. A Friday goal permits an offer only when the relevant evidence supports it.','meta'));
  for (const profile of profiles) {
    const record = scope(profile.id);
    record.goal = profile.goal;
    const next = recommend(context(record)), teach = inspect(context(record));
    const evidence = record.events.filter(e => next.evidenceIds.includes(e.id) || teach.evidenceIds.includes(e.id));
    const article = el('article',null,'page-case');
    const heading = el('div',null,'case-head');
    heading.append(el('h3', caseName(profile.id) + ' · ' + actions[next.action]),
      el('small', record.goal === 'friday' ? 'Goal · Friday transfer' : 'Goal · Read for pleasure'));
    article.append(heading, el('p', next.reason), sheetEvidence(record,evidence),
      el('p', 'Tomorrow: ' + actionName(teach.decision,record.lang) + '. ' + teach.reason));
    if (evidence.length) {
      const d = el('details');
      d.append(el('summary','Open the supporting responses'));
      evidence.forEach(e => d.append(evidenceRow(e)));
      article.append(d);
    }
    container.append(article);
  }
  const links = el('div',null,'decision-foot no-print');
  links.append(button('Print evidence sheet', () => window.print()),link('Run a blinded case', './instructor.html?' + query(c)));
  panel.replaceChildren(container,links);
  $('foot').textContent = 'Goals on the sheet follow the authored replay for each reader. An unseen answer is evidence for the skill it asks for.';
}
function resetCase(focus = false) {
  rows = [];
  caseData = scope();
  caseData.runId = globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random().toString(36).slice(2);
  $('reader-link').href = './index.html?' + query(caseData);
  if (evidencePage) { renderSheet(); return; }
  $('notice').textContent = caseData.liveCount ? 'Synthetic history plus ' + caseData.liveCount + ' hand-entered rehearsal events from this browser.' :
    storedOK ? '' : 'Browser storage is unavailable. This session still displays your choices.';
  $('foot').textContent = 'The cases and learner responses are synthetic. Decisions you submit are timed in this browser.';
  renderStage(focus);
}

for (const p of profiles) learner.add(new Option(caseName(p.id), p.id));
language.value = params.get('lang') === 'ar' ? 'ar' : 'es';
learner.value = profiles.some(p => p.id === params.get('learner')) ? params.get('learner') : profiles[1].id;
goal.value = ['reading','friday'].includes(params.get('goal')) ? params.get('goal') : profiles.find(p => p.id === learner.value).goal;
learner.addEventListener('change', () => { goal.value = profiles.find(p => p.id === learner.value).goal; resetCase(); });
goal.addEventListener('change', () => resetCase());
language.addEventListener('change', () => resetCase());
refreshLedger();
resetCase();
