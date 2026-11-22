#!/usr/bin/env node
/**
 * DOM-only acceptance of the shipped Lexa bundle against real loopback HTTP.
 *
 * JSDOM is not an installed browser: no visual/layout/mobile/CSP claim is made.
 * The actual FastAPI app, account cookies, origin/CSRF/account checks, database,
 * imports, jobs, source history and Circuit saves run without API mocks. Only
 * the external provider uses the explicitly synthetic HTTPX transport from the
 * existing disposable backend demo. No external provider calls are made.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:net';
import {mkdtemp, readFile, mkdir, open, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {JSDOM, VirtualConsole, CookieJar} from 'jsdom';
import {LANGUAGES} from '../public/nabu-core.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const execute = promisify(execFile);
const clone = value => JSON.parse(JSON.stringify(value));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const options = {python: process.env.NABU_PYTHON || 'python', output: null};
for (let i = 2; i < process.argv.length; i++) {
  const name = process.argv[i];
  if (!['--python', '--output'].includes(name) || !process.argv[i + 1]) {
    throw Error('Usage: node tools/lexa_http_dom_acceptance.mjs --output NEW.json [--python PYTHON]');
  }
  options[name.slice(2)] = process.argv[++i];
}
if (!options.output) throw Error('--output must identify a new receipt file.');
options.output = resolve(options.output);
try {
  await stat(options.output);
  throw Error('Choose a new receipt path; earlier evidence is never overwritten.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

async function captureSource() {
  const code = 'import json,subprocess; from tools.release_verify import source_manifest; from tools.demo_lexa_backend import SAMPLES; print(json.dumps({"manifest":source_manifest(),"head":subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),"samples":SAMPLES},ensure_ascii=False))';
  const {stdout} = await execute(options.python, ['-c', code], {cwd: ROOT, maxBuffer: 16 * 1024 * 1024});
  return JSON.parse(stdout);
}

async function freePort() {
  const reservation = createServer();
  await new Promise((accept, reject) => {
    reservation.once('error', reject);
    reservation.listen(0, '127.0.0.1', accept);
  });
  const port = reservation.address().port;
  await new Promise((accept, reject) => reservation.close(error => error ? reject(error) : accept()));
  return port;
}

async function until(predicate, label, milliseconds = 20000) {
  const deadline = Date.now() + milliseconds;
  while (!await predicate()) {
    if (Date.now() >= deadline) throw Error('Timed out: ' + label);
    await delay(15);
  }
}

const before = await captureSource();
const temporary = await mkdtemp(resolve(tmpdir(), 'nabu-lexa-dom-http-'));
const port = await freePort();
const origin = 'http://127.0.0.1:' + port;
const jar = new CookieJar();
const operations = [], events = [], assets = [], consoleErrors = [], navigationAttempts = [];
let activeRequests = 0, page = null, serverLog = '', phase = 'server-startup';
const receipt = {
  schemaVersion: 1, generatedAt: new Date().toISOString(), status: 'running',
  harness: 'JSDOM with actual served public/lexa.js', transport: 'real-loopback-HTTP',
  accountTransport: 'native fetch with an origin-bound CookieJar and browser Origin header',
  providerMode: 'httpx.MockTransport-fixture', providerNetworkCalls: 0,
  synthetic: true, humanParticipants: 0, humanLearningOutcome: null,
  liveProviderVerified: false, linguisticValidation: false,
  installedBrowserVerified: false, visualLayoutVerified: false, mobileDeviceVerified: false,
  cspEnforcementVerified: false, accessibilityAuditPerformed: false,
  browserEnvironmentShims: ['fetch/cookies/Origin', 'TextEncoder/TextDecoder', 'AbortController',
    'matchMedia', 'scrollIntoView', 'blob download URLs'],
  sourceHeadAtStart: before.head, sourceManifestSha256: before.manifest.sha256,
  languages: [], generation: [], checks: {}, operations, assets, consoleErrors, navigationAttempts,
};
const server = spawn(options.python,
  ['tools/demo_lexa_backend.py', '--serve-demo', '--fixture-provider', '--port', String(port)],
  {cwd: ROOT, env: {
    ...process.env, NABU_DB: resolve(temporary, 'synthetic.sqlite3'), NABU_ORIGIN: origin,
    NABU_HOST: '127.0.0.1', PORT: String(port), NABU_INVITE_CODE: '',
    NABU_BACKUP_ENABLED: 'false', NABU_LEXA_ENABLED: 'true',
    NABU_LEXA_PROVIDER: 'disabled', NABU_LEXA_DEMO_WORKER: '1',
  }, stdio: ['ignore', 'pipe', 'pipe']});
server.stdout.on('data', data => { serverLog = (serverLog + data).slice(-16000); });
server.stderr.on('data', data => { serverLog = (serverLog + data).slice(-16000); });
let startupError;
server.on('error', error => { startupError = error; });

async function browserFetch(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url, origin);
  if (url.origin !== origin) throw Error('The DOM harness forbids external network requests.');
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  const cookie = jar.getCookieStringSync(url.href);
  if (cookie) headers.set('Cookie', cookie);
  if (method !== 'GET' && method !== 'HEAD') headers.set('Origin', origin);
  const began = performance.now();
  let requestBody;
  if (typeof init.body === 'string' && !/^\/api\/(register|login|logout)$/.test(url.pathname)) {
    requestBody = JSON.parse(init.body);
  }
  activeRequests++;
  try {
    const response = await fetch(url, {...init, method, headers});
    for (const value of response.headers.getSetCookie()) jar.setCookieSync(value, url.href);
    const operation = {method, path: url.pathname + url.search, status: response.status,
      elapsedMs: Math.round(performance.now() - began)};
    operations.push(operation);
    let body;
    if (url.pathname.startsWith('/api/') && !/^\/api\/(register|login|session)$/.test(url.pathname)) {
      try { body = await response.clone().json(); } catch { /* The app will reject malformed JSON itself. */ }
    }
    events.push({...operation, requestBody, body});
    return response;
  } finally { activeRequests--; }
}

async function loadPage(local = {}) {
  const response = await browserFetch('/lexa');
  assert.equal(response.status, 200);
  const html = await response.text(), virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => {
    if (error.message.includes('navigation')) navigationAttempts.push({phase, implementation: 'JSDOM navigation not implemented'});
    else consoleErrors.push({phase, message: error.message});
  });
  const dom = new JSDOM(html, {url: origin + '/lexa', cookieJar: jar,
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole});
  const w = dom.window;
  w.fetch = browserFetch;
  w.TextEncoder = TextEncoder;
  w.TextDecoder = TextDecoder;
  w.AbortController = AbortController;
  w.matchMedia = () => ({matches: false, addEventListener() {}, removeEventListener() {}});
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.URL.createObjectURL = () => 'blob:dom-acceptance';
  w.URL.revokeObjectURL = () => {};
  for (const [key, value] of Object.entries(local)) w.localStorage.setItem(key, value);
  const script = w.document.querySelector('script[src]');
  assert.match(script?.getAttribute('src')||'', /^\/lexa\.js\?v=[a-f0-9]{12}$/);
  const scriptResponse = await browserFetch(script.getAttribute('src'));
  assert.equal(scriptResponse.status, 200);
  const bundle = await scriptResponse.text();
  assert.equal(sha256(bundle), sha256(await readFile(resolve(ROOT, 'public/lexa.js'))));
  const cssResponse = await browserFetch('/lexa.css');
  assert.equal(cssResponse.status, 200);
  const css = await cssResponse.text();
  assets.push({htmlSha256: sha256(html), javascriptSha256: sha256(bundle), cssSha256: sha256(css)});
  w.eval(bundle);
  assert.ok(w.NabuLexa, 'The served reader must initialize its maintained integration.');
  await w.NabuLexa.ready;
  return {dom, w,
    click(selector) {
      const element = w.document.querySelector(selector);
      assert.ok(element, 'UI selector exists: ' + selector);
      assert.equal(element.disabled, false, 'UI control is enabled: ' + selector);
      element.click();
      return element;
    },
    local() { return Object.fromEntries(Array.from({length: w.localStorage.length}, (_, i) => {
      const key = w.localStorage.key(i); return [key, w.localStorage.getItem(key)];
    })); },
    close() { w.close(); },
  };
}

async function settle() {
  await page.w.NabuLexa.flush();
  await until(() => activeRequests === 0 && !page.w.NabuLexa.client.running, 'reader synchronization');
}

async function authenticate(handle, register) {
  page.click('[data-nabu="account"]');
  const form = page.w.document.querySelector('#nabu-auth');
  assert.ok(form);
  form.elements.handle.value = handle;
  form.elements.password.value = 'Synthetic DOM acceptance account 81!';
  if (register) page.click('[data-nabu="register"]');
  else form.dispatchEvent(new page.w.Event('submit', {bubbles: true, cancelable: true}));
  await until(() => page.w.NabuLexa.client.session.user?.handle === handle &&
    page.w.document.querySelector('#nabu-bar').textContent.includes('Saved to this account'),
    'actual UI ' + (register ? 'registration' : 'login'));
  return clone(page.w.NabuLexa.client.session.user);
}

async function openText(id) {
  if (page.w.NabuLexa.source()) page.click('[data-act="library"]');
  page.click('[data-open="' + id + '"]');
  await until(() => page.w.NabuLexa.source()?.id === id &&
    page.w.document.querySelector('#sheet .t'), 'open imported source');
}

function selectTerm(text = null) {
  const terms = [...page.w.document.querySelectorAll('#sheet .t')];
  const selected = text === null ? terms[0] : terms.find(element => element.textContent === text);
  assert.ok(selected, 'The requested source term exists in the actual reader DOM.');
  const surface = selected.textContent;
  selected.click();
  const source = clone(page.w.NabuLexa.source());
  const position = clone(page.w.NabuLexa.snapshot().positions[source.id]);
  assert.equal(source.text.slice(position.anchorStart, position.anchorEnd), surface);
  return {surface, start: position.anchorStart, end: position.anchorEnd};
}

async function generateSelected(code, outputLanguage) {
  const source = clone(page.w.NabuLexa.source());
  const prior = events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs').length;
  page.click('[data-nabu="term"]');
  await until(() => {
    const admitted=events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs');
    if(admitted.length<=prior)return false;
    const id=admitted.at(-1).body?.job?.id;
    return id&&Object.values(page.w.NabuLexa.source()?.gloss || {}).some(card =>
      card._nabu?.jobId===id&&card._nabu?.outputLanguage===outputLanguage);
  }, code + ' generated help saved');
  await settle();
  const admission = events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs').at(-1);
  assert.equal(admission.status, 200);
  const job = (await page.w.NabuLexa.client.request('/api/lexa/jobs/' + admission.body.job.id)).job;
  assert.equal(job.status, 'completed');
  assert.equal(job.sourceRef.language, code);
  assert.equal(job.outputLanguage, outputLanguage);
  assert.equal(job.sourceHash, source._nabu.sourceHash);
  assert.equal(job.historicalResultVerified, true);
  assert.equal(job.applicableToCurrentSource, true);
  assert.equal(job.learningEvidenceCreated, false);
  assert.equal(job.provenance.synthetic, true);
  assert.equal(job.provenance.provider, 'synthetic-fixture-transport');
  assert.equal(job.provenance.liveProviderVerified, false);
  assert.deepEqual(job.result.items.map(item => item.id), admission.requestBody.items.map(item => item.id));
  assert.match(page.w.document.querySelector('#card').textContent, /Synthetic support fixture/);
  receipt.generation.push({language: code, outputLanguage, id: job.id, sourceRef: job.sourceRef,
    sourceHash: job.sourceHash, items: job.items, status: job.status,
    historicalResultVerified: true, reviewStatus: job.reviewStatus, provider: job.provenance.provider});
  return job;
}

try {
  await until(async () => {
    if (startupError || server.exitCode !== null) throw Error('Disposable server startup failed.');
    try { return (await fetch(origin + '/api/health')).status === 200; } catch { return false; }
  }, 'disposable FastAPI readiness');
  phase = 'ui-registration';
  page = await loadPage();
  assert.equal(page.w.NabuLexa.client.session.user, null);
  const alice = await authenticate('synthetic_dom_alice', true);
  const empty = await page.w.NabuLexa.client.request('/api/lexa/state');
  assert.deepEqual(empty.state.texts, [], 'Signing in must not upload the guest library.');
  receipt.checks.explicitAccountRegistrationWithoutGuestUpload = true;

  phase = 'explicit-import-preview';
  assert.deepEqual(Object.keys(before.samples).sort(), LANGUAGES.map(([code]) => code).sort());
  const longFrench = '😀 Je lis ce récit.\r\n' + 'Le récit conserve son contexte et ses accents.\r\n'.repeat(40) + 'Mon repèreunique finit ici.';
  assert.ok(longFrench.length > 600 && longFrench.length < 20000);
  const documents = LANGUAGES.map(([code, name]) => ({
    id: 'legacy-' + code, title: 'DOM fixture ' + name, language: name,
    lang: code === 'ar' ? 'ar' : code === 'zh-CN' ? 'zh' : 'latin',
    text: code === 'fr' ? longFrench : before.samples[code],
    gloss: {}, status: {}, lines: {}, notes: {}, tags: ['synthetic-dom-fixture'],
    audio: '', added: 0, opened: 0,
  }));
  const snapshot = {v: 3, texts: documents, view: 'library', sys: 'en',
    explanationLanguage: 'en', sourceFixture: 'disposable-HTTP-DOM-acceptance'};
  await page.w.NabuLexa.previewImport(JSON.stringify(snapshot));
  const preview = events.filter(event => event.path === '/api/lexa/import/preview').at(-1);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.counts.texts, LANGUAGES.length);
  assert.equal(preview.body.learningEvidenceCreated, false);
  assert.equal(page.w.NabuLexa.snapshot().texts.length, 0, 'Preview is not import.');
  page.click('#nabu-confirm-import');
  await until(() => page.w.NabuLexa.snapshot().texts.length === LANGUAGES.length &&
    page.w.document.querySelector('#nabu-dialog').hidden, 'confirmed UI import');
  await settle();
  const imported = await page.w.NabuLexa.client.request('/api/lexa/state');
  const importEvent = events.filter(event => event.path === '/api/lexa/import').at(-1);
  assert.equal(importEvent.status, 200);
  assert.equal(importEvent.body.importReceipt.digest, preview.body.digest);
  assert.equal(importEvent.body.importReceipt.assessmentEvidenceCreated, false);
  receipt.import = {digest: preview.body.digest, digestBasis: preview.body.digestBasis,
    mapping: importEvent.body.importReceipt.mapping, legacySnapshotPreserved: true};
  receipt.checks.explicitPreviewAndImport = true;

  phase = 'all-registry-reader-and-manual-marks';
  for (const [code, name] of LANGUAGES) {
    const stored = imported.state.texts.find(document => document.language === name);
    assert.ok(stored && stored._nabu.sourceRef.language === code);
    assert.equal(stored.text, documents.find(document => document.language === name).text);
    assert.equal(stored.added, 0);
    await openText(stored.id);
    const selection = selectTerm();
    page.click('[data-act="status"][data-v="2"]');
    await settle();
    const fresh = (await page.w.NabuLexa.client.request('/api/lexa/state')).state.texts.find(document => document.id === stored.id);
    assert.ok(Object.values(fresh.status).includes(2));
    assert.equal(fresh._nabu.manualMarksAreAssessment, false);
    assert.match(page.w.document.querySelector('#prog').textContent, /marked Known/);
    receipt.languages.push({language: code, documentId: fresh._nabu.documentId,
      clientId: fresh.id, sourceRef: fresh._nabu.sourceRef, sourceHash: fresh._nabu.sourceHash,
      exactSourcePreserved: true, selection, manualKnownPersisted: true});
  }
  assert.equal(events.filter(event => event.path === '/api/lexa/jobs').length, 0,
    'Opening sources and marking Known must not automatically generate help.');
  receipt.checks.allRegistryLanguagesAndExactSelections = true;
  receipt.checks.manualMarksPersistWithoutAutomaticGeneration = true;

  // The same user controls must survive help, note, reference save and a new
  // document instance in every registered language. These are DOM/HTTP checks,
  // never substitutes for native browser, linguistic or assessment acceptance.
  phase = 'all-registry-help-note-save-return';
  for (const row of receipt.languages) {
    await openText(row.clientId);
    const selected = selectTerm();
    await generateSelected(row.language, 'en');
    // In the two-panel reader contextual notes live in the full card.
    page.click('#sheet .t');
    const note = page.w.document.querySelector('#modal [data-act="note"]');
    assert.ok(note, 'The current reader exposes its existing manual note control.');
    const noteValue = 'Synthetic workflow note · ' + row.language;
    note.value = noteValue;
    note.dispatchEvent(new page.w.Event('change', {bubbles: true}));
    page.click('#modal [data-act="layout-close"]');
    await settle();
    const expectedPosition = clone(page.w.NabuLexa.selection());
    const keepCount = events.filter(event => event.path === '/api/circuit/keep' && event.status === 200).length;
    page.click('[data-nabu="keep"]');
    await until(() => events.filter(event => event.path === '/api/circuit/keep' && event.status === 200).length > keepCount,
      row.language + ' explicit reference saved');
    await settle();
    const kept = events.filter(event => event.path === '/api/circuit/keep').at(-1);
    const saved = (await page.w.NabuLexa.client.request('/api/circuit/saved')).items.find(item => item.contentId === kept.body.contentId);
    assert.ok(saved);
    assert.equal(saved.text, selected.surface);
    assert.equal(saved.source.offset, selected.start);
    assert.equal(saved.source.endOffset, selected.end);
    assert.equal(saved.practiceAvailable, false);
    const retained = page.local();
    const generationCount = events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs').length;
    page.close();page = await loadPage(retained);
    const returned = page.w.NabuLexa.source();
    assert.equal(returned.id, row.clientId);
    assert.deepEqual(clone(returned._nabu.sourceRef), row.sourceRef);
    assert.deepEqual(clone(page.w.NabuLexa.selection()), expectedPosition);
    assert.ok(Object.values(returned.notes).includes(noteValue));
    assert.ok(Object.values(returned.status).includes(2));
    assert.equal(events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs').length, generationCount);
    Object.assign(row, {fixtureHelpRequested: true, notePersisted: true,
      exactReferenceSaved: true, newDomReturnVerified: true,
      returnedPosition: expectedPosition, importedPracticeScored: false});
  }
  receipt.checks.allRegistryHelpNoteSaveAndReturn = true;

  const french = receipt.languages.find(row => row.language === 'fr');
  const arabic = receipt.languages.find(row => row.language === 'ar');
  phase = 'explicit-french-help-and-language-switch';
  await openText(french.clientId);
  selectTerm();
  await generateSelected('fr', 'en');
  const firstLanguageCache = clone(page.w.NabuLexa.source().gloss);
  const output = page.w.document.querySelector('#nabu-output');
  output.value = 'de';
  output.dispatchEvent(new page.w.Event('change', {bubbles: true}));
  await settle();
  assert.equal(page.w.NabuLexa.snapshot().explanationLanguage, 'de');
  assert.deepEqual(clone(page.w.NabuLexa.source().gloss), firstLanguageCache);
  assert.ok(page.w.document.querySelector('[data-nabu="term"]'));
  await generateSelected('fr', 'de');
  assert.deepEqual([...new Set(Object.values(page.w.NabuLexa.source().gloss).map(card => card._nabu.outputLanguage))].sort(), ['de', 'en']);
  receipt.checks.explanationLanguageHasSeparateBoundAnnotations = true;

  phase = 'explicit-arabic-help';
  await openText(arabic.clientId);
  selectTerm();
  const arabicOutput = page.w.document.querySelector('#nabu-output');
  arabicOutput.value = 'en';
  arabicOutput.dispatchEvent(new page.w.Event('change', {bubbles: true}));
  await settle();
  await generateSelected('ar', 'en');
  receipt.checks.frenchAndArabicHelpViaActualJobs = true;

  phase = 'long-french-exact-selected-save';
  await openText(french.clientId);
  const keepSelection = selectTerm('repèreunique');
  await settle();
  const previousKeeps = events.filter(event => event.path === '/api/circuit/keep').length;
  page.click('[data-nabu="keep"]');
  await until(() => events.filter(event => event.path === '/api/circuit/keep' && event.status === 200).length > previousKeeps,
    'actual selected-source keep');
  const intake = events.filter(event => event.path === '/api/circuit/intake').at(-1);
  const kept = events.filter(event => event.path === '/api/circuit/keep').at(-1);
  assert.equal(intake.status, 200);
  assert.equal(intake.requestBody.text, longFrench);
  assert.equal(intake.requestBody.selectionStart, keepSelection.start);
  assert.equal(intake.requestBody.selectionEnd, keepSelection.end);
  assert.equal(kept.body.knowledgeClaim, null);
  assert.equal(kept.requestBody.mode, 'reference');
  const saved = (await page.w.NabuLexa.client.request('/api/circuit/saved')).items.find(item => item.contentId === kept.body.contentId);
  assert.ok(saved);
  assert.equal(saved.text, keepSelection.surface);
  assert.equal(saved.source.offset, keepSelection.start);
  assert.equal(saved.source.endOffset, keepSelection.end);
  assert.equal(saved.practiceAvailable, false);
  receipt.savedSelection = {sourceUtf16Units: longFrench.length, ...keepSelection,
    contentId: saved.contentId, storedText: saved.text, offset: saved.source.offset,
    endOffset: saved.source.endOffset, mode: saved.mode, practiceAvailable: saved.practiceAvailable};
  receipt.checks.longSourceSavedExactTermAndPosition = true;

  phase = 'optional-practice-workspace';
  page.click('[data-nabu="practice"]');
  await until(() => events.some(event => event.method === 'PUT' && event.path === '/api/circuit/workspace' && event.status === 200),
    'actual optional-practice workspace write');
  const workspace = await page.w.NabuLexa.client.request('/api/circuit/workspace');
  assert.equal(workspace.workspace.space, 'practice');
  assert.equal(workspace.workspace.productMode, null);
  assert.deepEqual(workspace.workspace.sourceRef, clone(page.w.NabuLexa.source()._nabu.sourceRef));
  const learnShell = await browserFetch('/learn');
  assert.equal(learnShell.status, 200);
  receipt.practiceWorkspace = {sourceRef: workspace.workspace.sourceRef,
    position: workspace.workspace.position, productMode: null, navigationImplementedByJSDOM: false};
  receipt.checks.practiceWorkspaceAndExistingLearnRoute = true;

  phase = 'source-correction-and-history';
  const beforeCorrection = clone(page.w.NabuLexa.source());
  page.click('[data-act="edit-text"]');
  const correctedText = 'Je comprends le nouveau texte.\nLe contexte reste explicite.';
  page.w.document.querySelector('#edit-text').value = correctedText;
  page.click('[data-act="edit-save"]');
  await until(() => page.w.NabuLexa.source()?.text === correctedText &&
    page.w.NabuLexa.source()?._nabu.correction, 'source correction saved');
  await settle();
  const corrected = clone(page.w.NabuLexa.source());
  assert.notDeepEqual(corrected._nabu.sourceRef, beforeCorrection._nabu.sourceRef);
  assert.deepEqual(corrected.status, {});
  assert.deepEqual(corrected.gloss, {});
  page.click('[data-nabu="history"]');
  await until(() => page.w.document.querySelector('#nabu-dialog pre'), 'real source history dialog');
  const history = JSON.parse(page.w.document.querySelector('#nabu-dialog pre').textContent);
  const correction = history.history.find(row => row.reason === 'source-corrected');
  assert.ok(correction);
  const historical = JSON.parse(correction.payload).document;
  assert.equal(historical.text, longFrench);
  assert.ok(Object.values(historical.status).includes(2));
  assert.ok(Object.values(historical.gloss).some(card => card._nabu?.outputLanguage === 'en'));
  assert.ok(Object.values(historical.gloss).some(card => card._nabu?.outputLanguage === 'de'));
  assert.ok(page.w.localStorage.getItem('nabu-lexa:account:' + alice.id + ':source-recovery').includes('repèreunique'));
  page.click('[data-nabu="close"]');
  receipt.correction = {documentId: corrected._nabu.documentId,
    oldSourceRef: beforeCorrection._nabu.sourceRef, newSourceRef: corrected._nabu.sourceRef,
    oldRawSourcePreserved: true, oldMarksPreserved: true, oldLanguageCachesPreserved: true,
    activeSourceBoundDataReset: true};
  receipt.checks.sourceCorrectionAndHistoricalAnnotationsPreserved = true;

  phase = 'new-dom-reload';
  await settle();
  const savedLocal = page.local();
  const generatedCount = events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs').length;
  page.close();
  page = await loadPage(savedLocal);
  assert.equal(page.w.NabuLexa.client.session.user.id, alice.id);
  assert.equal(page.w.NabuLexa.snapshot().texts.length, LANGUAGES.length);
  assert.equal(page.w.NabuLexa.source().id, corrected.id);
  assert.equal(page.w.NabuLexa.source().text, correctedText);
  assert.deepEqual(clone(page.w.NabuLexa.source().gloss), {});
  assert.equal(events.filter(event => event.method === 'POST' && event.path === '/api/lexa/jobs').length, generatedCount,
    'Reload must inspect retained jobs, never start new generation.');
  const persisted = await page.w.NabuLexa.client.request('/api/lexa/state');
  for (const original of documents) {
    const record = persisted.state.texts.find(document => document.language === original.language);
    assert.equal(record.text, original.language === 'French' ? correctedText : original.text);
  }
  receipt.checks.reloadPreservesAccountStateWithoutRegeneration = true;

  phase = 'logout-and-second-account-isolation';
  page.click('[data-nabu="account"]');
  page.click('[data-nabu="logout"]');
  await until(() => page.w.NabuLexa.client.session.user === null, 'actual logout');
  assert.ok(!page.w.document.body.textContent.includes('repèreunique'));
  const bob = await authenticate('synthetic_dom_bob', true);
  assert.notEqual(bob.id, alice.id);
  assert.deepEqual((await page.w.NabuLexa.client.request('/api/lexa/state')).state.texts, []);
  await assert.rejects(() => page.w.NabuLexa.client.request('/api/lexa/documents/' + corrected._nabu.documentId + '/history'),
    error => error.status === 404);
  page.click('[data-nabu="account"]');
  page.click('[data-nabu="logout"]');
  await until(() => page.w.NabuLexa.client.session.user === null, 'second logout');
  await authenticate('synthetic_dom_alice', false);
  assert.equal(page.w.NabuLexa.snapshot().texts.length, LANGUAGES.length);
  assert.equal(page.w.NabuLexa.snapshot().texts.find(document => document.id === corrected.id).text, correctedText);
  receipt.checks.logoutAccountIsolationAndRelogin = true;

  phase = 'evidence-boundary';
  const exported = await page.w.NabuLexa.client.request('/api/circuit/export');
  assert.equal(exported.research.observations.length, 0);
  assert.equal(exported.research.attempts.length, 0);
  assert.ok(exported.exposures.length >= 3);
  assert.ok(exported.evidenceEvents.every(event => event.kind === 'moment' && event.moment.action === 'keep'));
  assert.equal(exported.lexa.imports.length, 1);
  const originalArchive = JSON.parse(exported.lexa.imports[0].payload).snapshot;
  assert.deepEqual(originalArchive, snapshot);
  receipt.evidence = {researchObservations: 0, researchAttempts: 0,
    conservativeExposureRecords: exported.exposures.length,
    referenceSaveEvents: exported.evidenceEvents.length, originalImportSnapshotPreserved: true};
  receipt.checks.noFabricatedAssessmentOrMastery = true;
  assert.deepEqual(consoleErrors, []);
  const unexpected = operations.filter(operation => operation.status >= 400 &&
    !(operation.status === 404 && operation.path === '/api/lexa/documents/' + corrected._nabu.documentId + '/history'));
  assert.deepEqual(unexpected, [], 'The UI journey must complete without unexplained HTTP errors.');
  receipt.checks.noUnexpectedHttpOrDomErrors = true;
  receipt.journeyStatus = 'passed';
} catch (error) {
  receipt.journeyStatus = 'failed';
  receipt.failure = {phase, message: String(error.message).slice(0, 3000)};
  process.exitCode = 1;
} finally {
  if (page) page.close();
  server.kill('SIGTERM');
  await Promise.race([new Promise(accept => server.once('exit', accept)), delay(5000)]);
  if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL');
  await rm(temporary, {recursive: true, force: true});
  const after = await captureSource();
  receipt.sourceHeadAtEnd = after.head;
  receipt.sourceManifestSha256After = after.manifest.sha256;
  receipt.sourceUnchangedDuringRun = before.manifest.sha256 === after.manifest.sha256;
  receipt.changedSourceFiles = [...new Set([...Object.keys(before.manifest.files), ...Object.keys(after.manifest.files)])]
    .filter(name => before.manifest.files[name] !== after.manifest.files[name]);
  receipt.status = receipt.journeyStatus === 'passed' && receipt.sourceUnchangedDuringRun ? 'passed' :
    receipt.journeyStatus === 'passed' ? 'unverified-source-change' : 'failed';
  if (receipt.status !== 'passed' && !process.exitCode) process.exitCode = 2;
  await mkdir(dirname(options.output), {recursive: true});
  const target = await open(options.output, 'wx');
  try { await target.writeFile(JSON.stringify(receipt, null, 2) + '\n'); } finally { await target.close(); }
  console.log(JSON.stringify({status: receipt.status, journeyStatus: receipt.journeyStatus,
    domOnly: true, operations: operations.length, languages: receipt.languages.length,
    generatedJobs: receipt.generation.length, checks: receipt.checks,
    sourceUnchangedDuringRun: receipt.sourceUnchangedDuringRun,
    failure: receipt.failure || null, output: options.output}));
}
