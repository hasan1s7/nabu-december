// The driver supplies a new localhost origin. All writes below come from the app's ordinary controls.
import {readJournal} from './journal.mjs';
import {historyFor} from './histories.mjs';

const frame = document.querySelector('#app');
const checks = [];
let originalOffer;
const app = () => frame.contentDocument;
const text = element => element?.textContent.trim() || '';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function verify(condition, message) {
  if (!condition) throw new Error(message);
  checks.push(message);
}

async function until(predicate, message) {
  const deadline = performance.now() + 5000;
  do {
    const value = predicate();
    if (value) return value;
    await delay(20);
  } while (performance.now() < deadline);
  throw new Error(message + ' | Screen: ' + app().body.innerText.slice(0, 900));
}

async function visit(path) {
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, {once:true}));
  frame.src = new URL(path, import.meta.url);
  await loaded;
}

function visible(element) {
  return element && element.getClientRects().length > 0;
}

function click(element, description) {
  if (!visible(element) || element.disabled) throw new Error('Unavailable control: ' + description);
  element.click();
}

function button(selector) {
  click(app().querySelector(selector), selector);
}

function optionButton(selector, label) {
  const target = Array.from(app().querySelectorAll(selector)).find(el => text(el) === label);
  click(target, label);
}

function journal(profile = 'retrieval', lang = 'es') {
  return readJournal(lang, profile);
}

const reader = 'index.html?lang=es&learner=retrieval&goal=friday&occurrence=es-storm&revision=1';

async function readerFlow() {
  await visit(reader);
  await until(() => app().querySelectorAll('.occurrence').length === 2, 'Waiting for both occurrences');
  const [storm, door] = app().querySelectorAll('.occurrence');
  verify(text(storm) === 'aguantaremos' && text(door) === 'aguantaremos', 'The same spelling occurs twice in the authored reader.');
  verify(!app().querySelector('dialog[open]'), 'Opening the passage leaves the reader uninterrupted.');
  const existing = new Set(journal().map(e => e.id));
  click(storm, 'first aguantaremos');
  originalOffer = journal().find(e => e.kind === 'open' && !existing.has(e.id));
  const recorded = originalOffer?.offer;
  const known = historyFor('retrieval', 'es');
  const cited = recorded?.evidenceIds.map(id => known.find(e => e.id === id));
  verify(recorded?.action === 'retrieve' && recorded.goal === 'friday' && recorded.promptId === 'es-recall' &&
    recorded.occurrenceId === 'es-storm' && recorded.learnerId === 'retrieval' &&
    recorded.observedThrough === originalOffer.at && text(app().querySelector('#try-action')) === 'Try recalling the form',
    'The open receipt freezes the displayed retrieval offer, goal, prompt, learner, occurrence and decision time.');
  verify(cited?.some(e => e?.prompt.skill === 'meaning' && e.status === 'match') &&
    cited.some(e => e?.prompt.skill === 'retrieve' && e.status === 'mismatch') && cited.every(e => e && e.at <= recorded.observedThrough),
    'The receipt cites the prior meaning match and form retrieval miss that supported the offer at tap time.');
  verify(/hold out here/i.test(text(app().querySelector('#meaning'))), 'The first card gives the storm meaning immediately.');
  verify(!app().querySelector('#built').open && !app().querySelector('#translations').open, 'Construction and translation start collapsed.');
  button('#built summary');
  verify(/aguantar\s*\+\s*-emos/i.test(text(app().querySelector('#build-text'))), 'One tap explains aguantar + -emos.');
  await until(() => journal().some(e => e.kind === 'build'), 'Construction receipt was not recorded');
  button('#translations summary');
  await until(() => visible(app().querySelector('#translation')), 'Default translation did not open');
  optionButton('#languages button', 'العربية');
  verify(text(app().querySelector('#translation')).includes('سنصمد'), 'The chosen Arabic gloss belongs to the storm sense.');
  button('#save');
  button('#return-to-source');
  await until(() => !app().querySelector('#card').open && app().activeElement === storm, 'Focus did not return to first occurrence');
  verify(!app().querySelector('#practice').open, 'Keep reading restores focus to the precise first occurrence with no quiz.');
  click(door, 'second aguantaremos');
  verify(/door in place/i.test(text(app().querySelector('#meaning'))) && !app().querySelector('#translations').open, 'The second occurrence opens its own sense with help collapsed.');
  button('#dismiss-card');
  await until(() => app().activeElement === door, 'Focus did not return to second occurrence');
  const records = journal();
  const saved = records.find(e => e.kind === 'save');
  verify(saved?.anchor.sourceId === 'es/refugio' && saved.anchor.revision === 1 && saved.anchor.spanId === 'es-storm' &&
    saved.anchor.segmentId === 'storm' && saved.anchor.surface === text(storm), 'The saved snapshot pins source, revision, segment, span and surface.');
  verify(records.filter(e => ['open','save','build','translate','close'].includes(e.kind)).every(e => e.status === 'unassessed') &&
    records.some(e => e.kind === 'build') && records.some(e => e.kind === 'translate') && !records.some(e => e.kind === 'answer'),
    'Looking, opening help, saving and closing record unassessed interactions.');
  await visit(reader);
  button('#open-replay');
  await until(() => visible(app().querySelector('#saved :is(a,button)')), 'Reload did not surface the saved occurrence');
  button('#saved :is(a,button)');
  await until(() => app().activeElement?.classList.contains('occurrence') || app().querySelector('#card').open, 'Saved occurrence did not reopen');
  if (app().querySelector('#card').open) button('#return-to-source');
  await until(() => app().activeElement === app().querySelector('.occurrence'), 'Saved occurrence did not return to source');
  verify(journal().some(e => e.id === saved.id), 'Reopening after reload preserves the receipt and returns to the original first occurrence.');
}

async function traceInstructor(expected, afterFresh) {
  button('#open-replay');
  const href = app().querySelector('#instructor').href;
  verify(new URL(href).searchParams.get('journal') === '1', 'Instructor handoff includes this reader’s live local journal.');
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, {once:true}));
  button('#instructor');
  await loaded;
  await until(() => text(app().querySelector('#panel h2')) === 'A translated word', 'Instructor did not open');
  for (const choice of ['insufficient','move']) {
    button('input[name="choice"][value="' + choice + '"]');
    button('#panel form button.primary');
  }
  verify(text(app().querySelector('#panel h2')) === 'The source-linked answers', 'Standalone translation and static exercise both require a choice before the evidence opens.');
  const responses = Array.from(app().querySelectorAll('.response'));
  const readEvent = responses.find(row => text(row.querySelector('h3')) === 'save');
  verify(readEvent?.textContent.includes('es-storm') && readEvent.textContent.includes('revision 1'), 'Instructor sees the previously saved reading receipt at its original revision.');
  if (afterFresh) {
    verify(journal().find(e => e.id === originalOffer.id)?.offer?.observedThrough === originalOffer.at &&
      JSON.stringify(journal().find(e => e.id === originalOffer.id)?.offer) === JSON.stringify(originalOffer.offer),
      'The paired check changes the instructor decision while preserving the original tap-time offer and its evidence.');
    const receipt = app().getElementById('receipt-' + originalOffer.id);
    const disclosure = receipt.closest('details');
    if (!disclosure.open) click(disclosure.querySelector('summary'), 'Reading activity');
    const offer = receipt.querySelector('.recorded-offer');
    verify(visible(offer) && text(offer).includes('Recorded when this card opened') &&
      text(offer).includes('Friday transfer') && text(offer).includes('Try recalling the form'),
      'Reading activity displays the decision the learner actually saw at tap time.');
    const citations = Array.from(offer.querySelectorAll('a'));
    verify(citations.map(text).join('|') === originalOffer.offer.evidenceIds.join('|'),
      'The instructor’s offer cites precisely the IDs stored at opening.');
    click(citations[0], 'supporting answer');
    const citedRow = app().getElementById('receipt-' + text(citations[0]));
    await until(() => app().activeElement === citedRow, 'Citation did not focus its response');
    verify(text(citedRow).includes('Observed:'), 'Following the stored evidence ID lands on the observed learner response.');
    const who = responses.find(row => /Who opens the door/.test(text(row.querySelector('h3'))));
    const when = responses.find(row => /When does the opening/.test(text(row.querySelector('h3'))));
    verify(who?.textContent.includes('Observed: we') && when?.textContent.includes('Observed: future'), 'Both independently entered fields reach the instructor with their actual responses.');
    click(who.querySelector('summary'), 'source receipt');
    verify(text(who.querySelector('mark')) === 'Abriremos' && who.textContent.includes('es-door'), 'The transfer response opens the exact supporting source span.');
  }
  button('input[name="choice"][value="' + expected + '"]');
  button('#panel form button.primary');
  await until(() => app().querySelector('.compare'), 'Comparison did not open');
  const decisions = Array.from(app().querySelectorAll('.compare tr')).slice(1).map(row => text(row.lastElementChild));
  verify(decisions[0] === 'Not enough evidence' && decisions[1] === 'Move on' &&
    decisions[2] === (expected === 'move' ? 'Move on' : 'Rehearse who and when'), 'Translation, static and Nabu rules show their actual decisions: ' + decisions.join(' / ') + '.');
  if (afterFresh) verify(text(app().querySelector('#panel')).includes('Tie with static exercise'), 'New unaided evidence makes Nabu and the static exercise tie.');
  const records = JSON.parse(frame.contentWindow.localStorage.getItem('nabu.instructor-rehearsal.v1'));
  verify(records.slice(-3).every(row => row.synthetic && row.caseId === 'retrieval' && Number.isFinite(row.elapsedMs)), 'Instructor choices and their elapsed times are recorded for this synthetic case.');
}

async function freshCheck() {
  await visit(reader);
  button('#open-replay');
  button('#fresh');
  await until(() => app().querySelector('#practice').open, 'Optional check did not open');
  const form = app().querySelector('#exercise form');
  verify(text(form.querySelector('.stimulus')) === 'Abriremos la puerta.' && !/hint/i.test(form.innerText), 'The fresh transfer check presents Abriremos la puerta without help.');
  const who = form.elements.namedItem('es-who'), when = form.elements.namedItem('es-when');
  verify(who.value === '' && when.value === '', 'Who and when are separate, initially unanswered fields.');
  who.value = 'we'; when.value = 'future';
  button('#exercise button.primary');
  await until(() => !app().querySelector('#exercise form'), 'The fresh responses were not accepted');
  button('#exercise button.primary');
  const answers = journal().filter(e => e.kind === 'answer' && e.anchor.spanId === 'es-door');
  verify(answers.length === 2 && answers.every(e => e.status === 'match' && e.helpObserved && e.helpAt === null &&
    e.priorExposures === 0 && e.shownAt <= e.at && e.anchor.revision === 1 && e.prompt.text), 'Both answers have exact prompt, source, revision, time and observed no-help provenance.');
  const shows = journal().filter(e => e.kind === 'show' && e.anchor.spanId === 'es-door');
  verify(shows.length === 2 && shows.every(e => e.origin === 'manual-probe' && !e.offerReceiptId),
    'An explicitly opened transfer probe stays distinct from accepting the card’s proposed exercise.');
  verify(answers.map(e => e.prompt.skill).sort().join(',') === 'when,who', 'Correctly identifying the actor and time adds no production credit.');
}

async function arabic() {
  await visit('index.html?lang=ar&learner=retrieval&goal=friday');
  await until(() => app().querySelector('#word-ar-loan'), 'Arabic source did not load');
  button('#word-ar-loan');
  verify(text(app().querySelector('#meaning')).includes('Maryam lent Salma the book.'), 'The Arabic card assigns the lender and recipient in the authored loan.');
  button('#return-to-source');
  verify(app().activeElement.id === 'word-ar-loan' && app().querySelector('#passage').dir === 'rtl', 'The Arabic reader restores the tapped span in an RTL passage.');
  button('#open-replay'); button('#fresh');
  const role = app().querySelector('#exercise [name="ar-recipient"]');
  verify(visible(role) && !app().querySelector('#exercise [name="es-when"]'), 'The fresh Arabic check asks who received the book after the roles reverse.');
  optionButton('#exercise button', 'Skip');
  const skip = journal('retrieval','ar').find(e => e.kind === 'skip');
  verify(skip?.prompt.skill === 'recipient' && skip.response === null && skip.status === 'unassessed', 'Skipping the Arabic role check records no response or mastery.');
}

async function fourOffers() {
  const cases = [
    ['meaning','reading',null],
    ['retrieval','friday','Try recalling the form'],
    ['production','friday','Try using it in a new sentence'],
    ['demonstrated','friday',null],
    ['meaning','friday',null],
    ['production','reading',null],
  ];
  for (const [profile,goal,offer] of cases) {
    await visit('index.html?lang=es&learner=' + profile + '&goal=' + goal);
    await until(() => app().querySelector('#word-es-storm'), 'Spanish reader did not load');
    button('#word-es-storm');
    const next = app().querySelector('#try-action');
    const actual = visible(next) ? text(next) : null;
    verify(actual === offer && !app().querySelector('#practice').open &&
      text(app().querySelector('#meaning')).includes('hold out here'),
      profile + ' / ' + goal + ' shows the storm gloss and ' + (offer || 'no unsolicited practice') + '.');
    verify(app().documentElement.scrollWidth <= frame.clientWidth &&
      app().querySelector('#card').scrollWidth <= app().querySelector('#card').clientWidth,
      profile + ' / ' + goal + ' fits the mobile reading width.');
    button('#return-to-source');
  }
}

async function goalAfterCheck() {
  await visit(reader);
  button('#open-replay');
  app().querySelector('#goal').value = 'reading';
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, {once:true}));
  button('#replay-form button[type="submit"]');
  await loaded;
  await until(() => app().querySelector('#word-es-storm'), 'The updated reading goal did not load');
  const existing = new Set(journal().map(e => e.id));
  button('#word-es-storm');
  const now = journal().find(e => e.kind === 'open' && !existing.has(e.id));
  verify(now?.offer.goal === 'reading' && now.offer.action === 'read' && !visible(app().querySelector('#try-action')),
    'Switching the same reader to pleasure reading generates a new matching receipt with no practice offer.');
  const original = journal().find(e => e.id === originalOffer.id);
  verify(JSON.stringify(original?.offer) === JSON.stringify(originalOffer.offer),
    'Changing the goal leaves the earlier Friday decision, reason and exact evidence IDs intact.');
}

async function acceptedExercise() {
  await visit(reader);
  for (const withHint of [true,false]) {
    const previous = new Set(journal().map(e => e.id));
    button('#word-es-storm');
    const opening = journal().find(e => e.kind === 'open' && !previous.has(e.id));
    button('#try-action');
    const show = journal().find(e => e.kind === 'show' && !previous.has(e.id));
    verify(show?.origin === 'card-offer' && show.offerReceiptId === opening.id, 'An accepted retrieval links to its own card opening.');
    if (withHint) optionButton('#exercise button', 'Show a hint');
    app().querySelector('#exercise [name="es-recall"]').value = 'aguantaremos';
    button('#exercise button.primary');
    await until(() => !app().querySelector('#exercise form'), 'The retrieval answer was not accepted');
    button('#exercise button.primary');
    const answer = journal().find(e => e.kind === 'answer' && !previous.has(e.id));
    verify(answer.response === 'aguantaremos' && (withHint ?
      answer.assisted && answer.helpAt >= answer.shownAt && answer.helpAt <= answer.at && answer.status === 'assisted_match' :
      !answer.assisted && answer.helpAt === null && answer.status === 'match' && answer.priorExposures > 0),
      withHint ? 'Hint-before-answer records assisted retrieval with the actual help time.' :
      'The same typed answer without help records unaided retrieval and its earlier exposure.');
  }
}

async function missingRevision() {
  await visit(reader.replace('revision=1','revision=2'));
  await until(() => /unavailable|couldn.t|cannot|could not/i.test(text(app().querySelector('#load-status'))), 'Explicit source failure was not shown');
  verify(!app().querySelector('.occurrence'), 'A stale span in an edited revision offers no jump to the identically spelled word elsewhere.');
}

async function run() {
  await fourOffers();
  await readerFlow();
  await traceInstructor('rehearse', false);
  await freshCheck();
  await traceInstructor('move', true);
  await goalAfterCheck();
  await acceptedExercise();
  await missingRevision();
  await arabic();
}

try {
  await run();
  const result = {passed:true, count:checks.length, browser:navigator.userAgent, checks};
  document.querySelector('#report').textContent = checks.join('\n');
  await fetch('/__result', {method:'POST', body:JSON.stringify(result)});
} catch (error) {
  const result = {passed:false, count:checks.length, browser:navigator.userAgent, checks, error:String(error)};
  document.querySelector('#report').textContent = JSON.stringify(result, null, 2);
  await fetch('/__result', {method:'POST', body:JSON.stringify(result)});
}
