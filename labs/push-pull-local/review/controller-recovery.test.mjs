import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as Engine from '../engine/progression.mjs';
import * as Catalog from '../engine/catalog.mjs';

// These are controller tests with explicit DOM/storage stubs, not browser or
// installed-client observations. The clock below is deterministic software time.
const appUrl = new URL('../app.mjs', import.meta.url);
const app = await fs.readFile(appUrl, 'utf8');
const start = app.indexOf('function announce(');
const end = app.indexOf('\nLANGUAGE_REGISTRY.forEach');
assert.ok(start >= 0 && end > start, 'The actual controller function block must be found.');
const functions = app.slice(start, end);
assert.ok(functions.includes('function leaveCheck(') && functions.includes('function sourceReturn('));
const cancelLine = app.split('\n').find(line => line.startsWith("$('exercise-dialog').addEventListener('cancel'"));
assert.ok(cancelLine, 'The actual dialog cancel listener must be found.');

for (const mode of ['unfinished-close', 'unfinished-skip', 'unfinished-escape', 'completed-return']) {
  test(`storage conflict allows ${mode} to exit without changing evidence or saved bytes`, () => {
    const fixture = Catalog.CASES[0];
    const { source, item } = fixture;
    let state = Engine.createState({ now: 1000 });
    for (const event of [
      { id: 'open', type: 'source_opened', at: 1001, source },
      { id: 'practice', type: 'practice_opened', at: 1002, item, attemptId: 'attempt-a' },
    ]) state = Engine.applyEvent(state, event);
    if (mode === 'completed-return') {
      state = Engine.applyEvent(state, {
        id: 'answer', type: 'practice_answered', at: 1003,
        item, attemptId: 'attempt-a', response: item.answerKey,
      });
    }
    const before = JSON.stringify(state);
    const activeAttemptBefore = state.activeAttemptId;
    let writes = 0;
    let focused = null;
    const nodes = new Map();
    const node = id => {
      if (!nodes.has(id)) nodes.set(id, {
        id, open: id === 'exercise-dialog', hidden: false,
        textContent: '', value: '', style: {}, dataset: {}, listeners: {},
        classList: { toggle() {}, add() {}, remove() {} },
        close() { this.open = false; },
        focus() { focused = this.id; },
        setAttribute() {}, removeAttribute() {}, replaceChildren() {},
        querySelectorAll() { return []; },
        addEventListener(type, handler) { this.listeners[type] = handler; },
      });
      return nodes.get(id);
    };
    const sandbox = {
      ...Engine, ...Catalog, console, state,
      attemptId: 'attempt-a', attemptCase: fixture, selectedCase: fixture,
      selectedLanguage: fixture.language, selectedView: 'read',
      submitted: mode === 'completed-return', generation: 0,
      storageConflict: true, storageUnavailable: false, writing: false,
      lastSerialized: 'saved-record-owned-by-another-tab', storageKey: 'test',
      sessionId: 'test', tabId: 'tab-a', sequence: 2, sessionStart: 1000,
      helpVisible: false, invitationVisible: false, returnScroll: 0,
      renderInProgress: false, $: node,
      document: { querySelectorAll() { return []; }, getElementById: node },
      localStorage: {
        getItem() { return 'saved-record-owned-by-another-tab'; },
        setItem() { writes += 1; },
      },
      requestAnimationFrame() {}, window: { scrollTo() {} },
      innerWidth: 1000, Date,
    };
    vm.createContext(sandbox);
    // Render is outside this controller test. All action/ownership/recovery
    // functions and the Escape listener are executed from the actual app file.
    vm.runInContext(functions + '\nrender = () => {};\n' + cancelLine, sandbox, { filename: appUrl.pathname });
    let escapePrevented = false;
    if (mode === 'unfinished-escape') {
      node('exercise-dialog').listeners.cancel({ preventDefault() { escapePrevented = true; } });
    } else if (mode === 'completed-return') {
      vm.runInContext('sourceReturn()', sandbox);
    } else {
      vm.runInContext(mode === 'unfinished-skip' ? "leaveCheck('practice_skipped')" : 'leaveCheck()', sandbox);
    }
    assert.equal(node('exercise-dialog').open, false, 'The blocking modal must close.');
    assert.equal(writes, 0, 'Recovery must not overwrite another tab’s saved record.');
    assert.equal(JSON.stringify(sandbox.state), before, 'A UI-only exit must not invent closure, return or response events.');
    assert.equal(sandbox.state.activeAttemptId, activeAttemptBefore, 'An unfinished attempt stays recoverable.');
    assert.equal(focused, 'conflict-export', 'The recovery action must receive keyboard focus.');
    assert.equal(node('storage-conflict').hidden, false);
    if (mode === 'unfinished-escape') assert.equal(escapePrevented, true);
  });
}
