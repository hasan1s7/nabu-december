// Loaded by journal_browser.py on a temporary loopback origin with a real reader in the frame.
const frame = document.querySelector('iframe');
const page = () => frame.contentDocument;
const field = selector => page()?.querySelector(selector);
const status = () => field('[data-sync-status]')?.textContent ?? '';
const report = [];

async function until(description, predicate) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const result = predicate();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw Error('Timed out waiting for ' + description + ' (' + status() + ')');
}
function post(path, body) {
  return fetch(path, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
}
async function accountReady() {
  await until('linked reader', () => field('[data-account]')?.hidden === false && status().includes('synced'));
}
const pending = () => Object.keys(frame.contentWindow.localStorage).filter(k => k.startsWith('nabu.aligned.outbox.v1/'));
const calendar = () => field('#review-calendar')?.innerText ?? '';

async function firstDevice() {
  field('[data-create]').click();
  const key = await until('new device key', () => field('#history-sync output')?.textContent);
  const settings = field('#history-sync dialog');
  if (settings.scrollWidth > settings.clientWidth + 1) throw Error('The device key overflowed the narrow dialog');
  await post('fault', {key});
  field('[data-close]').click();
  await accountReady();
  report.push('created a paired account');
  await post('fault', {mode:'offline'});
  const pas = await until('French negative marker', () => [...page().querySelectorAll('#passage .aligned-piece')].find(e => e.textContent === 'pas'));
  pas.click();
  const fresh = await until('fresh exercise', () => [...page().querySelectorAll('[data-exercise]')].find(e => e.textContent.includes('Fresh check')));
  fresh.click();
  const answer = await until('French negation answer', () => [...page().querySelectorAll('#practice[open] .choice')].find(e => ['There is no departure tonight.','The door does not stay open.','She does not eat meat.'].includes(e.textContent)));
  answer.click();
  const back = await until('completed exercise', () => [...page().querySelectorAll('#practice button')].find(e => e.textContent === 'Keep reading'));
  back.click();
  await until('queued offline answer', () => pending().length && status().includes('interrupted'));
  report.push('fresh answer queued while writes were offline');

  const previousDocument = page();
  frame.contentWindow.location.reload();
  await until('new reader document', () => page() && page() !== previousDocument);
  await until('reloaded account with pending actions', () => field('#passage .aligned-piece') && field('[data-account]')?.hidden === false && status().includes('interrupted') && pending().length);
  field('[data-open]').click();
  await post('fault', {mode:'lose-ack'});
  field('[data-refresh]').click();
  // A server commit followed by a lost acknowledgement must be safe to send again.
  await until('failed acknowledgement', () => field('[data-refresh]').disabled === false && status().includes('interrupted'));
  if (!pending().length) throw Error('Lost acknowledgement discarded pending actions');
  field('[data-refresh]').click();
  await accountReady();
  if (pending().length || !calendar().includes('recognition')) throw Error('Retry did not restore the review calendar');
  report.push('reload and lost acknowledgement recovered');
  await post('calendar', {text:calendar()});
}
async function secondDevice() {
  const previous = await (await fetch('profile')).json();
  field('#history-sync input[type=password]').value = previous.key;
  field('#history-sync form').requestSubmit();
  await accountReady();
  await until('same review calendar on the second device', () => calendar() === previous.calendar);
  report.push('second browser profile hydrated the same review calendar');
  const {events} = await (await fetch('/api/aligned/events')).json();
  if (events.filter(e => e.kind === 'answer').length !== 1) throw Error('Expected exactly one persisted first answer');
  report.push('server stored one first answer after duplicate delivery');
  const pas = [...page().querySelectorAll('#passage .aligned-piece')].find(e => e.textContent === 'pas');
  pas.scrollIntoView({block:'center'});
  const scroll = frame.contentWindow.scrollY;
  const line = pas.closest('[data-line-id]').dataset.lineId;
  pas.click();
  function dimension(name) {
    return [...page().querySelectorAll('#aligned-card label')].find(l => l.firstChild.textContent === name).querySelector('select');
  }
  function choose(name,value) {
    const select = dimension(name);
    select.value = value;
    select.dispatchEvent(new frame.contentWindow.Event('change'));
  }
  choose('Goal','listening');
  if (dimension('Modality').value !== 'listening') throw Error('Listening did not select its modality');
  choose('Goal','transfer');
  if (dimension('Modality').value) throw Error('Transfer retained an automatic modality');
  choose('Modality','writing');
  choose('Goal','production');
  if (dimension('Modality').value !== 'writing' || dimension('Skill').value !== 'production') throw Error('Goal erased explicit modality');
  choose('Goal','reading');
  if (dimension('Skill').value || dimension('Modality').value !== 'reading') throw Error('Reading retained an automatic skill');
  report.push('automatic and manual filters followed the chosen goal');
  const move = [...page().querySelectorAll('[data-exercise]')].find(e => e.textContent.includes('Focused contrast'));
  if (!move) throw Error('Missing reading contrast');
  const exerciseId = move.dataset.exercise;
  move.click();
  const choice = await until('contrast choices', () => field('#practice[open] .choice'));
  choice.click();
  const review = await until('contextual review link', () => field('#practice .sim-feedback a[href*="review.html"]'));
  review.click();
  const back = await until('verified return link', () => field('#return-to-reader[href*="resume="]'));
  if (new URL(frame.contentWindow.location.href).searchParams.get('exercise') !== exerciseId) throw Error('Review lost exercise identity');
  back.click();
  await until('focus at the original occurrence', () => page().activeElement?.matches('#passage .aligned-piece') && page().activeElement.textContent === 'pas');
  const restored = page().activeElement;
  if (restored.dataset.start !== pas.dataset.start || restored.closest('[data-line-id]').dataset.lineId !== line || Math.abs(frame.contentWindow.scrollY - scroll) > 1) throw Error('Review return lost the original range or scroll position');
  report.push('Review returned to the exact range, focus and scroll in the original edition');
  const stale = new URL(frame.contentWindow.location.href);
  stale.searchParams.set('resume','missing-position');
  frame.src = stale;
  await until('explicit stale-position notice', () => field('#load-status')?.textContent.includes('could not be verified'));
  if (page().activeElement?.matches('#passage .aligned-piece')) throw Error('Stale return selected an unverified range');
  report.push('stale return kept reading available and left the position unresolved');
  field('[data-open]').click();
  field('[data-signout]').click();
  await until('signed-out reader', () => field('[data-guest]')?.hidden === false && status().includes('local history'));
  if (calendar().includes('recognition')) throw Error('Account calendar survived sign-out');
  report.push('sign-out returned this browser to guest history');
}
try {
  frame.src = '/word-card/index.html?aligned=fr';
  await until('French reader', () => field('#passage .aligned-piece') && !field('[data-create]').disabled);
  field('[data-open]').click();
  if (new URL(location).searchParams.get('device') === '1') await firstDevice();
  else await secondDevice();
  await post('done', {report});
} catch (error) {
  await post('done', {report,error:error.message});
}
