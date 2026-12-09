// Run with word-card/acceptance.py --aligned. Every visit uses a fresh loopback origin.
import {resolveLanguage} from '/word-card/alignment-packs/index.mjs';
import {makePin} from '/word-card/alignment.mjs';

const frame = document.querySelector('#app');
const report = {passed:false,roundTrips:[],bridge:[],desk:[]};
const delay = time => new Promise(done=>setTimeout(done,time));
function check(ok, message) {
  if (!ok) throw Error(message);
}
async function until(test) {
  for (let tries=0;tries<160;tries++) {
    if (test()) return;
    await delay(40);
  }
  throw Error('Timed out waiting for '+test);
}
async function visit(path) {
  const loaded = new Promise(done=>{ frame.onload=done; });
  frame.src=path;
  await loaded;
  return frame.contentDocument;
}
function choose(select,value) {
  check([...select.options].some(o=>o.value===value),'No choice '+value);
  select.value=value;
  select.dispatchEvent(new Event('change'));
}
const findButton = (host,title) => [...host.querySelectorAll('button')].find(b=>b.textContent===title);
function sourceJournal(w,id) {
  return Object.values(w.localStorage).map(row=>JSON.parse(row)).filter(e=>e.learnerId===id);
}

async function roundTrip(language,move,from,goal) {
  const learner='reader-fixture-'+language;
  const pack=resolveLanguage(language), passage=pack.documents[0], relation=passage.relations[0];
  const doc=await visit('/word-card/index.html?'+new URLSearchParams({aligned:language,goal,
    occurrence:passage.id,edition:passage.edition,learner}));
  const w=frame.contentWindow;
  await until(()=>doc.querySelector('#passage [data-start]'));
  const line=passage.lines.find(l=>l.kind===from);
  const piece=relation.pieces.find(p=>p.line===line.id && p.role==='meaning');
  const original=doc.querySelector('#passage [data-line-id="'+line.id+'"] [data-start="'+piece.start+'"]');
  const expected=makePin(passage,line.id,piece.start);
  check(original && expected,language+' lacks opening range');
  original.scrollIntoView({block:'center'});await delay(50);
  const y=w.scrollY;
  original.click();
  const card=doc.querySelector('#card'), practice=doc.querySelector('#practice');
  await until(()=>card.open);
  check(card.scrollWidth<=card.clientWidth+1 && doc.documentElement.scrollWidth<=w.innerWidth+1,'Card overflows narrow viewport in '+language);
  check(doc.querySelector('#meaning').textContent===relation.explanations.en,'Wrong grammar in '+language);
  const roles=['meaning','cue'];
  for (const role of roles) {
    const licensed=relation.pieces.filter(p=>p.role===role);
    const marked=[...card.querySelectorAll('.aligned-piece[data-role~="'+role+'"]')];
    for (const node of marked) {
      const lineId=node.closest('[data-line-id]').dataset.lineId;
      check(licensed.some(p=>p.line===lineId && p.start<=Number(node.dataset.start) && p.end>=Number(node.dataset.end)),
        'Unlicensed '+role+' range in '+language);
    }
    for (const piece of licensed.filter(p=>p.line===line.id || passage.lines.find(l=>l.id===p.line)?.kind==='source')) {
      check(marked.some(node=>node.closest('[data-line-id]').dataset.lineId===piece.line &&
        piece.start<=Number(node.dataset.start) && piece.end>=Number(node.dataset.end)),'Missing '+role+' in '+language);
    }
  }
  choose(card.querySelector('#aligned-card>label select'),'fr');
  check(doc.querySelector('#meaning').textContent===relation.explanations.fr,'Help language switch failed in '+language);
  const offer=[...card.querySelectorAll('[data-exercise]')].find(b=>pack.exercises.find(e=>e.id===b.dataset.exercise)?.move===move);
  check(offer && card.querySelector('.next-reason')?.textContent.includes('Why next?'),'Missing offer or explanation in '+language);
  const exercise=pack.exercises.find(e=>e.id===offer.dataset.exercise);
  offer.click();
  await until(()=>practice.open);
  const receipt=sourceJournal(w,learner).find(e=>e.kind==='show');
  check(receipt?.anchor.occurrenceId===expected.occurrenceId && receipt.anchor.edition===expected.edition,
    'Exercise lost the tapped source pin in '+language);
  choose(practice.querySelector('.practice-help select'),'en');
  check(practice.open && sourceJournal(w,learner).filter(e=>e.kind==='show').length===1,'Help reset the task in '+language);
  if (language==='fr') findButton(practice,'Show a hint').click();
  if (exercise.format==='choice') findButton(practice,exercise.answer.accepted[0]).click();
  else {
    const input=practice.querySelector('.answer-form input');
    check(input && exercise.format==='text','Expected text response in '+language);
    input.value=exercise.answer.accepted[0];
    practice.querySelector('.answer-form').requestSubmit();
  }
  check(practice.querySelector('.sim-feedback strong'),'No answer feedback in '+language);
  if (language==='fr') {
    findButton(practice,'Revise answer').click();
    practice.querySelector('.choice').click();
  }
  findButton(practice,'Keep reading').click();
  await delay(80);
  check(!practice.open && !card.open && doc.activeElement===original && w.scrollY===y,'Return lost exact source node, focus or scroll in '+language);
  const events=sourceJournal(w,learner), answer=events.find(e=>e.kind==='answer');
  check(answer?.anchor.occurrenceId===expected.occurrenceId && answer.response===exercise.answer.accepted[0],
    'First answer lost its pinned response in '+language);
  if (language==='fr') check(answer.assisted && !answer.independent &&
    events.find(e=>e.kind==='revision')?.firstAnswerId===answer.id,'French hint/revision changed independent evidence');
  if (language==='ru') check(answer.independent,'Fresh Russian reading claimed no independent evidence');
  check(doc.querySelector('#review-calendar').textContent.trim(),'Calendar missing in '+language);
  report.roundTrips.push({language,from,piece:piece.quote,exercise:exercise.id,edition:expected.edition,
    independent:answer.independent,returnScroll:y,viewport:w.innerWidth});
}

async function deskRoundTrip() {
  let doc=await visit('/word-card/index.html?occurrence=es-hold&revision=1');
  await until(()=>doc.getElementById('word-es-hold'));
  doc.getElementById('word-es-hold').click();
  await until(()=>doc.querySelector('#aligned-occurrence-link[href]:not([hidden])'));
  const exact=doc.querySelector('#aligned-occurrence-link');
  check(exact.href.includes('es-hold') && !exact.href.includes('v2'),'Spanish bridge changed edition');
  await new Promise(done=>{frame.onload=done;exact.click();});
  doc=frame.contentDocument;
  await until(()=>doc.querySelector('#card[open] #headword')?.textContent);
  check(doc.getElementById('headword').textContent.includes('aguantaremos') &&
    doc.querySelector('#card .line-text').textContent.includes('La puerta volvió a ceder.'),'Spanish edition changed');
  doc.getElementById('return-to-source').click();
  await until(()=>frame.contentDocument?.activeElement?.id==='word-es-hold');
  check(!frame.contentDocument.getElementById('card').open,'Spanish native card stayed open');
  report.bridge.push('es-hold revision 1 → aguantaremos → exact native door button');

  doc=await visit('/word-card/instructor.html?view=score');
  await until(()=>doc.querySelector('#aligned-simulator summary'));
  doc.querySelector('#aligned-simulator summary').click();
  const panel=doc.querySelector('#aligned-simulator');
  await until(()=>panel.querySelector('.landscape-moves button'));
  const [lang,,target,goal,skill,modality]=panel.querySelectorAll('select');
  choose(lang,'fr');choose(target,'fr/ne-pas/negation');
  const button=[...panel.querySelectorAll('.landscape-moves button')].find(b=>b.dataset.exercise?.startsWith('fr/') && b.textContent.includes('Fresh check'));
  check(button,'French graph has no reading check');
  button.click();
  await until(()=>doc.querySelector('.exercise-sheet[open] .choice'));
  const sheet=doc.querySelector('.exercise-sheet[open]');
  check(sheet.textContent.includes('Rule replay'),'Desk missing replay label');
  sheet.querySelector('.choice').click();
  check(sheet.querySelector('.sim-feedback strong'),'Desk replay did not grade the response');
  findButton(sheet,'Return to the map').click();
  check(!doc.querySelector('.exercise-sheet[open]'),'Desk return left exercise open');
  check(!Object.keys(frame.contentWindow.localStorage).some(k=>k.includes('founder-simulator')),'Desk wrote replay into learner storage');
  choose(goal,'listening');choose(modality,'listening');
  check(panel.querySelector('[data-exercise^="sound/fr/"]'),'Available French listening was not offered');
  choose(skill,'production');
  check(!panel.querySelector('.landscape-moves button') && panel.textContent.includes('Does not independently measure'),
    'Desk offered an unavailable production/listening demand');
  report.desk.push('French negation → Fresh check → answer → map; listening available; unsupported combination withheld');
}

try {
  frame.style.width='320px';
  frame.style.height='540px';
  for (const row of [
    ['fr','contrast','translation','reading'],
    ['zh','use','transliteration','writing'],
    ['ru','fresh','source','reading'],
    ['ar','fresh','translation','reading']
  ]) await roundTrip(...row);
  const stale=await visit('/word-card/index.html?aligned=fr&occurrence=fr%2Fnegation&edition=PREVIOUS');
  await until(()=>stale.querySelector('#load-status').textContent.includes('unavailable'));
  check(!stale.querySelector('.aligned-piece'),'Stale edition highlighted a different occurrence');
  await deskRoundTrip();
  report.passed=true;
} catch (error) {
  report.error=String(error);
  report.stack=error.stack;
  report.visible=frame.contentDocument.body.innerText.slice(0,2400);
}
document.querySelector('#report').textContent=JSON.stringify(report,null,2);
await fetch('/__result',{method:'POST',body:JSON.stringify(report)});
