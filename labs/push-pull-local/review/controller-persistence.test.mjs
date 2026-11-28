import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

// Copy this file into a component's review/ directory for normal relative use.
// The override supports independent review copies without editing source paths.
const component = process.env.NABU_COMPONENT_ROOT
  ? pathToFileURL(path.resolve(process.env.NABU_COMPONENT_ROOT) + path.sep)
  : new URL('../', import.meta.url);
const appUrl = new URL('app.mjs', component);
const [app, Engine, Session, Catalog] = await Promise.all([
  fs.readFile(appUrl, 'utf8'),
  import(new URL('engine/progression.mjs', component)),
  import(new URL('engine/session.mjs', component)),
  import(new URL('engine/catalog.mjs', component)),
]);
const startIndex = app.indexOf('function announce(');
const endIndex = app.indexOf('\nLANGUAGE_REGISTRY.forEach');
assert.ok(startIndex >= 0 && endIndex > startIndex, 'The actual controller function block must be found.');
const functions = app.slice(startIndex, endIndex);
const {CASES, CATALOG_VERSION} = Catalog;
const fixture = CASES[0];
const catalog = {
  version: CATALOG_VERSION,
  sources: CASES.map(c => ({binding: c.source, text: c.passage.before + c.passage.target + c.passage.after})),
  items: CASES.map(c => c.item),
};
const softwareStart = 1000;
const sessionId = '2fbb137a-796b-4d8e-8ce6-f050fc1b3ca6';
const tabId = '0ea62ea9-cff3-4e75-b94b-628f4e4b13d1';
const plain = value => JSON.parse(JSON.stringify(value));
function initialState() {
  return Engine.applyEvent(Engine.createState({now: softwareStart}), {
    id: 'original-open', type: 'source_opened', at: softwareStart + 1, source: fixture.source,
  });
}
function envelopeFor(state) {
  return Session.createSessionEnvelope({events: state.eventLog, catalogVersion: CATALOG_VERSION,
    config: {...state.config, now: softwareStart}, sessionId, exportedAt: 20000});
}
function recordFor(state, writerId) {
  return JSON.stringify({version: 2, envelope: envelopeFor(state), selectedCaseId: fixture.id,
    selectedView: 'read', selectedLanguage: fixture.language, writerId});
}
function controller(overrides = {}) {
  const nodes = new Map();
  let focused = null;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      id, hidden: true, open: false, textContent: '', value: '', children: [], listeners: {},
      classList: {toggle() {}, add() {}, remove() {}},
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      showModal() { this.open = true; }, close() { this.open = false; },
      focus() { focused = id; }, setAttribute() {}, removeAttribute() {},
      addEventListener(type, handler) { this.listeners[type] = handler; },
    });
    return nodes.get(id);
  };
  let elementIndex = 0;
  const sandbox = {
    ...Engine, ...Catalog, console, Date, TextEncoder, Blob,
    state: initialState(), selectedCase: fixture, selectedLanguage: fixture.language,
    selectedView: 'read', storageKey: 'nabu.push-pull.local.v2', tabId,
    sessionId, sessionStart: softwareStart, sequence: 1,
    lastSerialized: null, storageUnavailable: false, storageConflict: false, writing: false,
    pendingImport: null, $: node, setTimeout() {},
    sourceIdOf: source => JSON.stringify([source.language, source.sourceId, source.revision, source.anchor]),
    // VM controller objects are plain JSON, but have the VM's Object prototype.
    // Normalize that boundary only; the actual session implementation performs
    // every schema, size, catalog and replay check.
    createSessionEnvelope(input) { return Session.createSessionEnvelope(plain(input)); },
    restoreSessionEnvelope(input, options) {
      return Session.restoreSessionEnvelope(input, {catalog, now: options.now});
    },
    sessionCatalog: catalog,
    document: {createElement(tag) { return node(`created-${tag}-${++elementIndex}`); }},
    ...overrides,
  };
  vm.createContext(sandbox);
  vm.runInContext(functions + '\nrender = () => {};', sandbox, {filename: appUrl.pathname});
  return {sandbox, node, run: code => vm.runInContext(code, sandbox), getFocused: () => focused};
}

test('actual downloaded bytes of a large valid session remain within 1 MB and reach the restore preview', async () => {
  // Authored software-clock interactions, not observed human activity. The
  // record uses real queue actions, catalog bindings and production-style IDs.
  let state = Engine.createState({now: softwareStart});
  let sequence = 0;
  const apply = (type, payload) => {
    sequence++;
    state = Engine.applyEvent(state, {id: `${sessionId}:${tabId}:${sequence}`,
      type, at: softwareStart + sequence, ...payload});
    assert.equal(state.eventLog.at(-1).status, 'applied');
  };
  apply('source_opened', {source: fixture.source});
  for (let i = 0; i < 990; i++) apply(i % 2 === 0 ? 'practice_added' : 'practice_removed', {item: fixture.item});
  const validEnvelope = envelopeFor(state);
  const compactBytes = new TextEncoder().encode(JSON.stringify(validEnvelope)).length;
  assert.ok(compactBytes <= 1000000, 'The real session exporter accepts the source record.');
  let download = null;
  let clicked = false;
  const control = controller({
    state, __validEnvelope: validEnvelope,
    URL: {createObjectURL(blob) { download = blob; return 'blob:controller-test'; }, revokeObjectURL() {}},
  });
  const createElement = control.sandbox.document.createElement;
  control.sandbox.document.createElement = tag => tag === 'a'
    ? {click() { clicked = true; }} : createElement(tag);
  control.run('envelope = () => __validEnvelope; exportSession();');
  assert.ok(clicked && download, 'The actual controller must create a download.');
  await control.sandbox.prepareImport(download);
  assert.ok(download.size <= 1000000, `The actual download is ${download.size} bytes, exceeding the import limit.`);
  assert.equal(control.node('import-dialog').open, true, control.node('notice').textContent);
  assert.equal(control.sandbox.pendingImport?.ok, true, 'The real catalog validator and replay must accept the actual downloaded bytes.');
  assert.equal(control.sandbox.pendingImport.state.eventLog.length, 991);
  assert.equal(control.sandbox.pendingImport.state.evidence.length, 0, 'Queue operations do not become skill evidence.');
});

test('a failed write does not bypass ownership when another tab has saved a newer record', () => {
  const original = initialState();
  const local = Engine.applyEvent(original, {id: 'tab-a-help', type: 'help_opened', at: 1002, source: fixture.source});
  const newer = Engine.applyEvent(original, {id: 'tab-b-save', type: 'save', at: 1003, source: fixture.source, saved: true});
  const originalRaw = recordFor(original, 'tab-a');
  const newerRaw = recordFor(newer, 'tab-b');
  let stored = originalRaw;
  let reads = 0, writes = 0;
  let failNextWrite = true;
  const control = controller({state: local, lastSerialized: originalRaw, __validEnvelope: envelopeFor(local),
    localStorage: {
      getItem() { reads++; return stored; },
      setItem(key, raw) { writes++; if (failNextWrite) { failNextWrite = false; throw new Error('quota exceeded'); } stored = raw; },
    },
  });
  control.run('envelope = () => __validEnvelope;');
  assert.equal(control.run('persist()'), false);
  assert.equal(stored, originalRaw);
  const readsAfterFailure = reads;
  // Deterministic competing-tab schedule before its asynchronous notification.
  stored = newerRaw;
  const outcome = control.run('persist()');
  assert.equal(stored, newerRaw, 'The newer saved bytes must not be overwritten.');
  assert.equal(outcome, false);
  assert.ok(reads > readsAfterFailure, 'A previous write failure must not disable ownership reads.');
  assert.equal(writes, 1, 'Only the original failed write may have been attempted.');
  assert.equal(control.sandbox.storageConflict, true);
  assert.equal(control.sandbox.state.helpEvents.length, 1, 'This tab’s unsaved work remains available for export.');
});

test('a temporary write failure can recover when readable saved bytes are unchanged', () => {
  const original = initialState();
  const local = Engine.applyEvent(original, {id: 'tab-a-help', type: 'help_opened', at: 1002, source: fixture.source});
  const originalRaw = recordFor(original, 'tab-a');
  let stored = originalRaw, failNextWrite = true;
  const control = controller({state: local, lastSerialized: originalRaw, __validEnvelope: envelopeFor(local),
    localStorage: {
      getItem() { return stored; },
      setItem(key, raw) { if (failNextWrite) { failNextWrite = false; throw new Error('quota exceeded'); } stored = raw; },
    },
  });
  control.run('envelope = () => __validEnvelope;');
  assert.equal(control.run('persist()'), false);
  assert.equal(control.run('persist()'), true);
  assert.equal(control.sandbox.storageConflict, false);
  assert.equal(control.sandbox.storageUnavailable, false);
  assert.ok(JSON.parse(stored).envelope.events.some(entry => entry.event.id === 'tab-a-help'));
});

test('genuinely unreadable storage permits current-tab actions without inventing persistence or mastery', () => {
  const control = controller({
    __source: fixture.source,
    localStorage: {
      getItem() { throw new Error('storage access denied'); },
      setItem() { throw new Error('storage access denied'); },
    },
  });
  assert.equal(control.run("emit('help_opened', {source: __source})"), true);
  assert.equal(control.run("emit('save', {source: __source, saved: true})"), true);
  assert.equal(control.sandbox.state.eventLog.length, 3);
  assert.ok(control.sandbox.state.eventLog.every(record => record.status === 'applied'));
  assert.equal(control.sandbox.state.helpEvents.length, 1);
  assert.equal(Object.values(control.sandbox.state.saves).filter(save => save.saved).length, 1);
  assert.equal(control.sandbox.state.evidence.length, 0);
  assert.equal(control.sandbox.storageUnavailable, true);
  assert.equal(control.sandbox.storageConflict, false);
  assert.match(control.node('persistence').textContent, /unavailable|full/i);
  const portable = control.run('envelope()');
  assert.equal(Session.restoreSessionEnvelope(portable, {catalog, now: Date.now()}).ok, true,
    'Current-tab actions remain exportable even while browser storage is denied.');
});

test('the actual Save action explains memory-only success and clears that warning after a successful write', () => {
  let stored = recordFor(initialState(), 'tab-a');
  let allowWrites = false;
  const control = controller({lastSerialized: stored,
    localStorage: {
      getItem() { return stored; },
      setItem(key, raw) { if (!allowWrites) throw new Error('quota exceeded'); stored = raw; },
    },
  });
  const saveListener = app.split('\n').find(line => line.startsWith("$('save').addEventListener('click'"));
  assert.ok(saveListener, 'The actual Save action listener must be found.');
  control.run(saveListener);
  control.node('save').listeners.click();
  assert.equal(Object.values(control.sandbox.state.saves).filter(save => save.saved).length, 1);
  assert.match(control.node('notice').textContent, /only in this tab|this tab only/i,
    'The visible action feedback must distinguish in-memory saving from durable browser persistence.');
  assert.match(control.node('notice').textContent, /export/i);
  assert.equal(control.sandbox.state.evidence.length, 0);
  allowWrites = true;
  control.node('save').listeners.click();
  assert.equal(control.sandbox.storageUnavailable, false);
  assert.doesNotMatch(control.node('notice').textContent, /only in this tab|this tab only/i,
    'A successful subsequent write must clear the obsolete memory-only warning.');
  assert.equal(JSON.parse(stored).envelope.events.length, 3);
});
