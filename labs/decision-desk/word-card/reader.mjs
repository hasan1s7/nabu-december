import { OCCURRENCES, PROMPTS, SUPPORT_LANGUAGES, resolveOccurrence } from './content.mjs';
import { encounter, recommend, offerAt } from './engine.mjs';
import { historyFor, profiles } from './histories.mjs';
import { appendJournal, journalWarning, readJournal } from './journal.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(globalThis.nabuFounderFixture?.params ?? location.search);
const learner = profiles.find(p => p.id === params.get('learner')) ?? profiles[0];
const goal = ['reading','friday'].includes(params.get('goal')) ? params.get('goal') : learner.goal;
const lang = params.get('lang') === 'ar' ? 'ar' : 'es';
const languageName = lang === 'ar' ? 'العربية' : 'Español';
const primaryId = lang === 'ar' ? 'ar-loan' : 'es-storm';
const passageId = params.get('occurrence') ?? primaryId;
const target = Object.hasOwn(OCCURRENCES, passageId) ? OCCURRENCES[passageId] : null;
// The founder harness injects a tab-local journal into its same-origin, synthetic iframe.
const rehearsal = globalThis.nabuFounderFixture;
const seeded = rehearsal?.seed ?? historyFor(learner.id, lang);
const clock = () => rehearsal ? rehearsal.time() : Date.now();
const journal = () => rehearsal ? rehearsal.events : readJournal(lang, learner.id);
const occurrenceButtons = new Map();
const viewed = new Set();
let selected = null;
let position = null;
let exercise = null;
let lastLanguage = 'en';

function events() {
  return [...seeded, ...journal()];
}

function record(kind, occurrenceId, data = {}) {
  const event = encounter({
    id: rehearsal ? rehearsal.nextId() : Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8,'0')).join(''),
    learnerId: learner.id, kind, occurrenceId, at: clock(), ...data
  });
  if (rehearsal) rehearsal.events.push(event);
  else appendJournal(lang, learner.id, event);
  return event;
}

function decision(occurrenceId) {
  return recommend({events: events(), learnerId: learner.id, goal, occurrenceId});
}

function route(filename, id, version) {
  const url = new URL(filename, location.href);
  url.search = new URLSearchParams({lang, learner: learner.id, goal});
  if (id) url.searchParams.set('occurrence', id);
  if (version != null) url.searchParams.set('revision', version);
  return url;
}

function option(label, value) {
  const item = document.createElement('option');
  item.textContent = label;
  item.value = value;
  return item;
}

function button(text, onClick, className = '') {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = text;
  el.className = className;
  el.addEventListener('click', onClick);
  return el;
}

function announce(text) {
  $('announce').textContent = text;
}

function unavailable() {
  $('page-content').hidden = true;
  $('load-status').hidden = false;
  $('load-status').textContent = 'The original occurrence in this revision is unavailable.';
}

function renderPassage() {
  if (!target || target.lang !== lang ||
      (params.has('revision') && params.get('revision') !== String(target.ref.version))) {
    unavailable();
    return;
  }
  const result = resolveOccurrence(target.ref);
  if (result.status !== 'located') return unavailable();
  const source = result.source;
  document.title = source.title + ' · Nabu Reader';
  $('target').textContent = 'Learning · ' + languageName;
  $('title').textContent = source.title;
  for (const el of [$('title'), $('passage')]) {
    el.lang = lang;
    el.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
  for (const segment of source.segments) {
    const p = document.createElement('p');
    p.dataset.segment = segment.id;
    let offset = 0;
    const annotations = source.annotations.filter(a => a.segmentId === segment.id).sort((a,b) => a.start - b.start);
    for (const annotation of annotations) {
      const term = OCCURRENCES[annotation.id];
      if (!term) continue;
      const anchor = resolveOccurrence(term.ref);
      if (anchor.status !== 'located' || anchor.contentId !== source.id || anchor.version !== source.version) continue;
      const [start,end] = anchor.utf16;
      p.append(segment.text.slice(offset, start));
      const tap = button(anchor.quote, () => openCard(term), 'occurrence');
      tap.id = 'word-' + term.id;
      tap.dataset.occurrence = term.id;
      tap.setAttribute('aria-haspopup','dialog');
      p.append(tap);
      occurrenceButtons.set(term.id, tap);
      offset = end;

    }
    p.append(segment.text.slice(offset));
    $('passage').append(p);
  }
  $('page-content').hidden = false;
  $('load-status').hidden = true;
  // Visibility is an opportunity for exposure. It carries no score.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        recordView(entry.target.dataset.occurrence);
        observer.unobserve(entry.target);
      }
    }
  });
  if (rehearsal) recordView(target.id);
  else for (const word of occurrenceButtons.values()) observer.observe(word);
  if (params.has('occurrence')) {
    const word = occurrenceButtons.get(target.id);
    word?.focus({preventScroll:true});
    word?.scrollIntoView({block:'nearest'});
  }
}

function recordView(termId) {
  if (viewed.has(termId)) return;
  viewed.add(termId);
  record('view', termId);
}

function restoreReading() {
  if (!position) return;
  const {ref, button: original, left, top} = position;
  if (resolveOccurrence(ref).status !== 'located' || !original.isConnected) {
    unavailable();
    $('load-status').focus();
  } else {
    original.focus({preventScroll:true});
    window.scrollTo({left, top, behavior:'instant'});
  }
  position = null;
}

// Connect only an existing card whose edition, original segment and selected
// occurrence are verified in the alignment bank. Older rehearsals stay isolated.
async function linkAlignedCard(term) {
  let link = $('aligned-occurrence-link');
  if (!link) {
    link = document.createElement('a');
    link.id = 'aligned-occurrence-link';
    link.className = 'practice-link';
    $('suggestion').after(link);
  }
  link.hidden = true;
  if (rehearsal) return;
  try {
    const [{resolveLanguage}, {wordCardAlignmentLink}] = await Promise.all([
      import('./alignment-packs/index.mjs'), import('./alignment-packs/word-card.mjs')
    ]);
    const pinned = wordCardAlignmentLink(term.ref,resolveLanguage(term.lang)?.documents ?? []);
    if (!pinned || selected !== term || !$('card').open) return;
    link.href = './index.html?' + new URLSearchParams({...pinned,goal,help:lastLanguage});
    link.onclick = event => {
      if (event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const original = resolveOccurrence(term.ref);
      if (original.status !== 'located' || !position) { event.preventDefault(); return unavailable(); }
      const receipt = {token:crypto.randomUUID(), ref:term.ref, scalar:original.scalar, quote:original.quote,
        line:original.source.segments.find(s => s.id === original.segmentId).text,
        x:position.left, y:position.top, target:pinned, origin:location.href};
      try {
        sessionStorage.setItem('nabu.reader-return/1',JSON.stringify(receipt));
        history.replaceState({...history.state,nabuAlignedReturn:receipt},'');
        link.href = './index.html?' + new URLSearchParams({...pinned,goal,help:lastLanguage,back:receipt.token});
        closeCard();
      } catch { /* The aligned reader still has its own verified return pin. */ }
    };
    link.textContent = 'Explore the aligned expression';
    link.hidden = false;
  } catch {
    // A separately downloaded older reader can still display its original card.
  }
}

function openCard(term) {
  const anchor = occurrenceButtons.get(term.id);
  if (resolveOccurrence(term.ref).status !== 'located') return unavailable();
  position = {ref:term.ref, button:anchor, left:window.scrollX, top:window.scrollY};
  selected = term;
  recordView(term.id);
  const at = clock();
  const offer = offerAt({events:events(), learnerId:learner.id, goal, occurrenceId:term.id, at});
  const open = record('open', term.id, {at, offer});
  $('headword').textContent = term.surface;
  $('headword').lang = lang;
  $('headword').dir = 'auto';
  $('card-language').textContent = 'Word card · ' + languageName;
  $('meaning').textContent = term.meaning;
  $('built').open = false;
  $('built').hidden = !term.build;
  $('build-text').textContent = term.build;
  $('translations').open = false;
  const choices = SUPPORT_LANGUAGES.filter(l => term.translations[l.id]);
  $('translations').hidden = choices.length === 0;
  $('translation').hidden = true;
  $('translation').textContent = '';
  const chips = choices.map(l => {
    const chip = button(l.label, () => chooseTranslation(chip, term, l));
    chip.lang = l.id;
    chip.dataset.language = l.id;
    chip.dir = l.dir;
    chip.setAttribute('aria-pressed','false');
    return chip;
  });
  $('languages').replaceChildren(...chips);
  const result = open.offer;
  $('suggestion').hidden = !result.promptId;
  $('try-action').textContent = result.action === 'retrieve' ? 'Try recalling the form' : 'Try using it in a new sentence';
  $('try-action').onclick = result.promptId ? () => {
    closeCard(false);
    present([result.promptId], 'card-offer', open.id);
  } : null;
  const saved = journal().some(e => e.kind === 'save' && e.occurrenceId === term.id);
  $('save').textContent = saved ? 'Saved' : 'Save card';
  $('save').disabled = saved;
  $('card').showModal();
  void linkAlignedCard(term);
}

function chooseTranslation(chip, term, language) {
  const select = chip.getAttribute('aria-pressed') !== 'true';
  for (const item of $('languages').children) item.setAttribute('aria-pressed','false');
  chip.setAttribute('aria-pressed', String(select));
  $('translation').hidden = !select;
  $('translation').textContent = select ? term.translations[language.id] : '';
  $('translation').lang = language.id;
  $('translation').dir = language.dir;
  if (select) {
    lastLanguage = language.id;
    record('translate',term.id, {translationLanguage:language.id});
  }
}

function closeCard(restore = true) {
  if (!$('card').open) return;
  record('close', selected.id);
  $('card').close();
  if (restore) restoreReading();
}

$('translations').addEventListener('toggle', () => {
  if (!$('card').open || !$('translations').open || !$('translation').hidden) return;
  const chips = [...$('languages').children];
  const first = chips.find(c => c.dataset.language === lastLanguage) ?? chips[0];
  if (first) first.click();
});
$('built').addEventListener('toggle', () => {
  if ($('card').open && $('built').open) record('build', selected.id);
});
$('save').onclick = () => {
  record('save', selected.id);
  $('save').textContent = 'Saved';
  $('save').disabled = true;
  announce('Card saved at this occurrence.');
};
$('dismiss-card').onclick = $('return-to-source').onclick = () => closeCard();

function distinctEarlierPresentations(prompt, time) {
  const ref = prompt.anchor;
  const earlier = events().filter(e => e.at < time && e.anchor.sourceId === ref.sourceId &&
    e.anchor.revision === ref.revision && e.anchor.segmentId === ref.segmentId);
  // Interactions with the same passage before the check make it previously exposed.
  const presentations = new Set(earlier.filter(e => ['answer','skip','show','view'].includes(e.kind))
    .map(e => e.shownAt ?? e.at));
  return presentations.size;
}

function present(ids, origin, offerReceiptId = null) {
  const prompts = ids.map(id => PROMPTS[id]);
  const shownAt = clock();
  const prior = distinctEarlierPresentations(prompts[0], shownAt);
  exercise = {prompts, shownAt, prior, helpAt:null, finished:false};
  for (const p of prompts) record('show', p.occurrenceId, {
    promptId:p.id, at:shownAt, shownAt, priorExposures:prior, helpAt:null, origin, offerReceiptId
  });
  const paired = prompts.length > 1;
  const skill = prompts[0].skill;
  $('practice-heading').textContent = skill === 'retrieve' ? 'Recall the form' : skill === 'produce' ? 'Try a new sentence' : 'Unaided check';
  const form = document.createElement('form');
  const stimulus = document.createElement('p');
  stimulus.className = 'stimulus';
  stimulus.lang = lang;
  stimulus.dir = 'auto';
  stimulus.textContent = prompts[0].stimulus;
  form.append(stimulus);
  for (const p of prompts) {
    const label = document.createElement('label');
    label.className = 'answer-label';
    label.append(p.question);
    const input = document.createElement(p.options ? 'select' : 'input');
    input.name = p.id;
    input.required = true;
    if (p.options) {
      input.append(option('Choose an answer', ''), ...p.options.map(v => option(v, v)));
    } else {
      input.type = 'text';
      input.lang = lang;
      input.dir = 'auto';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.addEventListener('input', () => input.setCustomValidity(''));
    }
    label.append(input);
    form.append(label);
  }
  if (skill === 'retrieve') {
    const hint = document.createElement('p');
    hint.hidden = true;
    const help = button('Show a hint', () => {
      exercise.helpAt = clock();
      const p = prompts[0];
      record('hint', p.occurrenceId, {promptId:p.id, shownAt, priorExposures:prior, helpAt:exercise.helpAt, at:exercise.helpAt});
      hint.textContent = lang === 'es' ? 'Start with aguantar and add the future ending for “we.”' : 'The lending verb begins with أعا.';
      hint.hidden = false;
      help.disabled = true;
    }, 'text-button');
    form.append(help, hint);
  }
  const bar = document.createElement('div');
  bar.className = 'practice-actions';
  const submit = document.createElement('button');
  submit.className = 'primary';
  submit.textContent = paired ? 'Submit both answers' : 'Submit answer';
  bar.append(submit, button('Skip', () => finishPractice(null), 'text-button'));
  form.append(bar);
  form.addEventListener('submit', event => {
    event.preventDefault();
    for (const field of form.querySelectorAll('input[type=text]')) {
      if (!field.value.trim()) field.setCustomValidity('Enter a word or skip this check.');
    }
    if (form.reportValidity()) finishPractice(new FormData(form));
  });
  $('exercise').replaceChildren(form);
  $('practice').showModal();
}

function finishPractice(formData) {
  if (!exercise || exercise.finished) return;
  const {prompts, shownAt, helpAt, prior} = exercise;
  const at = clock();
  const responses = prompts.map(p => {
    const response = formData?.get(p.id) ?? null;
    return record(response === null ? 'skip' : 'answer', p.occurrenceId, {
      promptId:p.id, shownAt, at, priorExposures:prior, helpAt, response
    });
  });
  exercise.finished = true;
  if (!formData) {
    announce('Check skipped.');
    return closePractice();
  }
  const note = document.createElement('p');
  const matched = responses.every(r => ['match','assisted_match'].includes(r.status));
  const needsReview = responses.some(r => r.status === 'needs_review');
  note.textContent = needsReview ? 'Response saved for instructor review.' :
    matched ? (helpAt !== null ? 'That form fits the sentence. Your hint was recorded.' :
      prompts.length > 1 ? 'Both answers fit the sentence.' : 'Your answer fits the sentence.') :
      'Your response has been saved for review.';
  const back = button('Keep reading', closePractice, 'primary');
  $('exercise').replaceChildren(note, back);
  back.focus();
}

function closePractice() {
  if (exercise && !exercise.finished) return finishPractice(null);
  $('practice').close();
  exercise = null;
  if (position) restoreReading();
  else $('open-replay').focus({preventScroll:true});
}

$('dismiss-practice').onclick = closePractice;

function openReplay() {
  $('learner').replaceChildren(...profiles.map(p => option(p.label,p.id)));
  $('learner').value = learner.id;
  $('goal').value = goal;
  $('lang').value = lang;
  $('replay-current').hidden = false;
  const rec = decision(selected?.id ?? (target?.lang === lang ? target.id : primaryId));
  $('reason').textContent = rec.reason;
  const rows = journal();
  const link = route('instructor.html');
  if (rows.length) link.searchParams.set('journal','1');
  $('instructor').href = link;
  const saves = rows.filter(e => e.kind === 'save');
  const links = [...new Map(saves.map(e => [JSON.stringify(e.anchor.ref),e])).values()].map(e => {
    const a = document.createElement('a');
    a.href = route('index.html',e.occurrenceId,e.anchor.revision);
    a.textContent = e.anchor.surface + ' · ' + e.anchor.segmentId + ' · revision ' + e.anchor.revision;
    a.dir = 'auto';
    return a;
  });
  $('saved').replaceChildren(...links);
  $('saved-section').hidden = !links.length;
  $('storage-status').textContent = journalWarning();
  $('storage-status').hidden = !journalWarning();
  $('replay').showModal();
}

$('open-replay').onclick = openReplay;
$('dismiss-replay').onclick = () => $('replay').close();
$('learner').onchange = () => { $('goal').value = profiles.find(p => p.id === $('learner').value).goal; };
$('replay-form').onchange = () => {
  // Current-reader actions can only write to the profile whose passage is open.
  $('replay-current').hidden = $('learner').value !== learner.id || $('goal').value !== goal || $('lang').value !== lang;
};
$('replay-form').onsubmit = event => {
  event.preventDefault();
  const url = new URL('index.html',location.href);
  url.search = new URLSearchParams({learner:$('learner').value,goal:$('goal').value,lang:$('lang').value});
  location.assign(url);
};
$('fresh').onclick = () => {
  $('replay').close();
  present(lang === 'ar' ? ['ar-recipient'] : ['es-who','es-when'], 'manual-probe');
};
for (const [id, dismiss] of [['card',closeCard],['practice',closePractice]]) {
  $(id).addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
}
renderPassage();
function restoreNativeReturn() {
  const saved = history.state?.nabuAlignedReturn;
  if (!saved) return;
  const state = {...history.state};
  delete state.nabuAlignedReturn;
  history.replaceState(state,'');
  const hit = resolveOccurrence(saved.ref);
  const node = occurrenceButtons.get(saved.ref.annotationId);
  if (hit.status !== 'located' || !node || saved.origin !== location.href ||
    hit.source.segments.find(s => s.id === hit.segmentId)?.text !== saved.line ||
    hit.quote !== saved.quote || hit.scalar.some((v,i) => v !== saved.scalar[i])) return unavailable();
  node.focus({preventScroll:true});
  window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
}
window.addEventListener('pageshow',restoreNativeReturn);
restoreNativeReturn();
