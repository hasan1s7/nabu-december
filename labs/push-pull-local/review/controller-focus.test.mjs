import fs from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as Engine from '../engine/progression.mjs';
import * as Catalog from '../engine/catalog.mjs';

// Actual controller functions, explicit DOM stubs. These checks do not measure
// browser layout, tab order, scrolling, or assistive-technology announcements.
const appUrl = new URL('../app.mjs', import.meta.url);
const app = await fs.readFile(appUrl, 'utf8');
const appSha256 = createHash('sha256').update(app).digest('hex');
const start = app.indexOf('function announce(');
const end = app.indexOf('\nLANGUAGE_REGISTRY.forEach');
assert.ok(start >= 0 && end > start, 'Actual controller function block must exist.');
const functions = app.slice(start, end);
assert.ok(functions.includes('function replaceRowsKeepingFocus('), 'Actual row-focus helper must exist.');
const bindings = ['sourceIdOf', 'itemIdOf', 'caseForSource', 'caseForItem', 'languageFor'].map(name => {
  const line = app.split('\n').find(value => value.startsWith(`const ${name} = `));
  assert.ok(line, `Actual ${name} binding must exist.`);
  return line;
}).join('\n');

function dom() {
  const document = {};
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null;
      this.dataset = {}; this.attributes = new Map(); this.listeners = {};
      this.id = ''; this.hidden = false; this.disabled = false; this.value = '';
      this.style = {}; this.className = ''; this._text = ''; this.focusCalls = [];
      this.classList = {toggle() {}, add() {}, remove() {}};
    }
    set textContent(value) { this._text = String(value); this.replaceChildren(); }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set tabIndex(value) { this.attributes.set('tabindex', String(value)); }
    get tabIndex() { return Number(this.attributes.get('tabindex') ?? -1); }
    get isConnected() { return this === document.body || Boolean(this.parentElement?.isConnected); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
    contains(node) { return Boolean(node) && (node === this || this.children.some(child => child.contains(node))); }
    replaceChildren(...nodes) {
      if (this.children.some(child => child.contains(document.activeElement))) document.activeElement = document.body;
      for (const child of this.children) child.parentElement = null;
      this.children = []; this.append(...nodes);
    }
    matches(selector) {
      if (selector.includes(':not([hidden])')) return !this.hidden && this.matches(selector.replace(':not([hidden])', ''));
      if (selector === '[hidden]') return this.hidden;
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      const attr = /^\[data-([a-z-]+)(?:="([^"]*)")?\]$/.exec(selector);
      if (attr) {
        const key = attr[1].replace(/-([a-z])/g, (_, char) => char.toUpperCase());
        return Object.hasOwn(this.dataset, key) && (attr[2] === undefined || this.dataset[key] === attr[2]);
      }
      return this.tagName.toLowerCase() === selector.toLowerCase();
    }
    closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; }
    querySelectorAll(selector) {
      return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    focus(options) {
      if (!this.isConnected || this.closest('[hidden]') || this.disabled) return;
      if (!['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(this.tagName) && !this.attributes.has('tabindex')) return;
      document.activeElement = this; this.focusCalls.push(options || {});
    }
  }
  document.body = new Element('body'); document.activeElement = document.body;
  document.createElement = tag => new Element(tag);
  document.querySelectorAll = selector => document.body.querySelectorAll(selector);
  document.querySelector = selector => document.body.querySelector(selector);
  const nodes = new Map();
  const add = (id, tag = 'div', parent = document.body) => {
    const node = new Element(tag); node.id = id; nodes.set(id, node); parent.append(node); return node;
  };
  document.getElementById = id => nodes.get(id) || null;
  return {document, add, node: id => nodes.get(id) || add(id)};
}

const NOW = 100_000;
function rowState() {
  let state = Engine.createState({now: 1000}), sequence = 0;
  for (const entry of [Catalog.CASES[0], Catalog.CASES[2]]) {
    for (const [type, payload] of [
      ['source_opened', {source: entry.source}],
      ['save', {source: entry.source, saved: true}],
      ['practice_added', {item: entry.item}],
    ]) {
      state = Engine.applyEvent(state, {id: `focus-fixture-${++sequence}`, at: 1000 + sequence, type, ...payload});
      assert.equal(state.eventLog.at(-1).status, 'applied');
    }
  }
  return state;
}

function harness(view = 'saved') {
  const d = dom(), headings = {}, panels = {}, nav = {};
  for (const name of ['read', 'saved', 'practice', 'evidence']) {
    const button = d.add(`nav-${name}`, 'button'); button.dataset.view = name; nav[name] = button;
    const panel = d.add(`view-${name}`, 'section'); panel.dataset.panel = name; panel.hidden = name !== view; panels[name] = panel;
    headings[name] = d.add(`heading-${name}`, 'h2', panel);
  }
  d.add('saved-rows', 'div', panels.saved); d.add('queue-rows', 'div', panels.practice);
  d.add('open-evidence', 'button', panels.read);
  const external = d.add('external-control', 'button');
  const state = rowState(); let renderCalls = 0, persistCalls = 0;
  class SoftwareDate extends Date { static now() { return NOW; } }
  const sandbox = {
    ...Engine, ...Catalog, console, document: d.document, $: d.node,
    state, selectedView: view, storageConflict: false, Date: SoftwareDate,
    renderStub: () => { renderCalls++; }, persistStub: () => { persistCalls++; return true; },
  };
  vm.createContext(sandbox);
  vm.runInContext(bindings + '\n' + functions + '\nrender = renderStub; persist = persistStub;', sandbox, {filename: appUrl.pathname});
  return {...d, sandbox, headings, panels, nav, external,
    run: code => vm.runInContext(code, sandbox),
    calls: () => ({renderCalls, persistCalls})};
}

function authoredRow(h, caseId, actions = ['read', 'remove']) {
  const row = h.document.createElement('div'); row.dataset.caseId = caseId;
  for (const action of actions) {
    const button = h.document.createElement('button'); button.dataset.action = action; button.textContent = action; row.append(button);
  }
  return row;
}
const buttonFor = (container, caseId, action) => container.children.find(row => row.dataset.caseId === caseId)
  ?.querySelectorAll('button').find(button => button.dataset.action === action);
function replace(h, id, rows) { h.sandbox.replacementRows = rows; h.run(`replaceRowsKeepingFocus(${JSON.stringify(id)}, replacementRows)`); }

test('row replacement preserves the same case and action, not an identical action in another row', t => {
  t.diagnostic(`Actual controller SHA-256 ${appSha256}; explicit DOM stubs, not browser execution.`);
  const h = harness(), container = h.node('saved-rows');
  const old = [authoredRow(h, 'case-a'), authoredRow(h, 'case-b')]; container.append(...old);
  const before = buttonFor(container, 'case-b', 'remove'); before.focus();
  replace(h, 'saved-rows', [authoredRow(h, 'case-b'), authoredRow(h, 'case-a')]);
  const after = buttonFor(container, 'case-b', 'remove');
  assert.notEqual(after, before); assert.equal(before.isConnected, false);
  assert.equal(h.document.activeElement, after); assert.equal(after.isConnected, true);
  assert.equal(after.focusCalls.at(-1).preventScroll, true);
});

for (const disappearance of ['action', 'row', 'empty-list']) {
  test(`removing the focused ${disappearance} falls back to the visible section heading`, () => {
    const h = harness(), container = h.node('saved-rows');
    container.append(authoredRow(h, 'case-a')); buttonFor(container, 'case-a', 'remove').focus();
    const rows = disappearance === 'action' ? [authoredRow(h, 'case-a', ['read'])]
      : disappearance === 'row' ? [authoredRow(h, 'case-b')] : [h.document.createElement('p')];
    replace(h, 'saved-rows', rows);
    assert.equal(h.document.activeElement, h.headings.saved);
    assert.equal(h.headings.saved.tabIndex, -1);
    assert.equal(h.headings.saved.closest('[hidden]'), null);
  });
}

test('updating a collection leaves external keyboard focus untouched', () => {
  const h = harness(), container = h.node('saved-rows'); container.append(authoredRow(h, 'case-a'));
  h.external.focus(); replace(h, 'saved-rows', [authoredRow(h, 'case-a')]);
  assert.equal(h.document.activeElement, h.external);
  assert.equal(h.headings.saved.focusCalls.length, 0);
  assert.equal(buttonFor(container, 'case-a', 'read').focusCalls.length, 0);
});

test('a hidden collection with the same case/action cannot steal focus from another collection', () => {
  const h = harness('practice');
  h.node('queue-rows').append(authoredRow(h, 'case-a'));
  const focused = buttonFor(h.node('queue-rows'), 'case-a', 'remove'); focused.focus();
  h.node('saved-rows').append(authoredRow(h, 'case-a'));
  replace(h, 'saved-rows', [authoredRow(h, 'case-a')]);
  assert.equal(h.document.activeElement, focused);
});

test('actual saved renderer retains Remove save focus and does not change evidence on refresh', () => {
  const h = harness(), beforeState = JSON.stringify(h.sandbox.state);
  h.run('renderSaved()');
  const caseId = Catalog.CASES[2].id;
  buttonFor(h.node('saved-rows'), caseId, 'remove-save').focus();
  h.run('renderSaved()');
  assert.equal(h.document.activeElement, buttonFor(h.node('saved-rows'), caseId, 'remove-save'));
  assert.equal(JSON.stringify(h.sandbox.state), beforeState);
});

test('actual queue renderer retains Read passage focus and does not change evidence on refresh', () => {
  const h = harness('practice'), beforeState = JSON.stringify(h.sandbox.state);
  h.run('renderQueue(deriveView(state, {now: Date.now()}))');
  const caseId = Catalog.CASES[2].id;
  buttonFor(h.node('queue-rows'), caseId, 'read').focus();
  h.run('renderQueue(deriveView(state, {now: Date.now()}))');
  assert.equal(h.document.activeElement, buttonFor(h.node('queue-rows'), caseId, 'read'));
  assert.equal(JSON.stringify(h.sandbox.state), beforeState);
});

test('setView moves focus out of a panel that it hides', () => {
  const h = harness('read'); h.node('open-evidence').focus();
  const beforeState = JSON.stringify(h.sandbox.state);
  h.run("setView('evidence', false)");
  assert.equal(h.panels.read.hidden, true); assert.equal(h.panels.evidence.hidden, false);
  assert.equal(h.document.activeElement, h.headings.evidence);
  assert.equal(h.nav.evidence.getAttribute('aria-current'), 'page');
  assert.equal(h.calls().persistCalls, 0);
  assert.equal(JSON.stringify(h.sandbox.state), beforeState);
});

test('setView preserves focus on navigation outside the changing panels', () => {
  const h = harness('read'); h.nav.evidence.focus();
  h.run("setView('evidence')");
  assert.equal(h.document.activeElement, h.nav.evidence);
  assert.equal(h.headings.evidence.focusCalls.length, 0);
  assert.equal(h.calls().persistCalls, 1);
});

test('setView does not move focus when the current panel remains selected', () => {
  const h = harness('read'); h.node('open-evidence').focus();
  h.run("setView('read', false)");
  assert.equal(h.document.activeElement, h.node('open-evidence'));
  assert.equal(h.headings.read.focusCalls.length, 0);
});
