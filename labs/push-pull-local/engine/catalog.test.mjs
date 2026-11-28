import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  CATALOG_VERSION, LANGUAGE_REGISTRY, CASES, assertCatalogCoverage
} from './catalog.mjs';

const clone = value => structuredClone(value);
const rejected = (change, pattern) => {
  const registry = clone(LANGUAGE_REGISTRY);
  const cases = clone(CASES);
  change(cases, registry);
  assert.throws(() => assertCatalogCoverage(registry, cases), pattern);
};

test('explicit catalog covers exactly two reading cases in each of twelve languages', () => {
  assert.deepEqual(LANGUAGE_REGISTRY.map(entry => entry.id), ['en', 'ar', 'zh', 'fr', 'ru', 'es', 'tr', 'de', 'ko', 'ja', 'it', 'pt']);
  const coverage = assertCatalogCoverage();
  assert.equal(coverage.version, CATALOG_VERSION);
  assert.equal(coverage.scope, 'standalone-explicit-language-registry');
  assert.equal(coverage.languages, 12);
  assert.equal(coverage.cases, 24);
  assert.deepEqual(Object.values(coverage.perLanguage), Array(12).fill(2));
  assert.equal(LANGUAGE_REGISTRY.find(entry => entry.id === 'ar').dir, 'rtl');
  assert.ok(LANGUAGE_REGISTRY.filter(entry => entry.id !== 'ar').every(entry => entry.dir === 'ltr'));
});

test('the delivered legacy UI source and complete scoring item are preserved exactly', () => {
  const ui = readFileSync(new URL('../ui-template-v1.html', import.meta.url), 'utf8');
  const sourceDeclaration = ui.split('\n').find(line => line.startsWith('const SOURCE = Object.freeze('));
  const itemDeclaration = ui.split('\n').find(line => line.startsWith('const ITEM = Object.freeze('));
  assert.ok(sourceDeclaration, 'legacy SOURCE declaration exists');
  assert.ok(itemDeclaration, 'legacy ITEM declaration exists');
  // Evaluate only the two known constant declarations, not the application script.
  const legacy = JSON.parse(vm.runInNewContext(`${sourceDeclaration}\n${itemDeclaration}\nJSON.stringify({SOURCE, ITEM})`));
  const current = CASES.find(entry => entry.id === 'ru-poor-folk-books');
  assert.deepEqual(current.source, legacy.SOURCE);
  assert.deepEqual(current.item, legacy.ITEM);
  assert.equal(current.passage.before + current.passage.target + current.passage.after, '…ничего не читала, ни одной книги…');
  assert.equal(current.sourceUrl, 'https://rvb.ru/dostoevski/01text/vol1/01.htm');
  assert.equal(Object.hasOwn(current.item, 'dataLabel'), false, 'no same-revision scoring content added');
});

test('source spans, novel question sentences and returned source bindings agree for every case', async t => {
  for (const entry of CASES) {
    await t.test(entry.id, () => {
      const text = entry.passage.before + entry.passage.target + entry.passage.after;
      const start = entry.passage.before.length;
      assert.equal(text.slice(start, start + entry.passage.target.length), entry.passage.target);
      assert.equal(text.indexOf(entry.passage.target), start);
      assert.equal(text.lastIndexOf(entry.passage.target), start);
      assert.notEqual(entry.exercise.sentence, text);
      assert.equal(entry.exercise.sentence.split(entry.exercise.target).length, 2);
      assert.deepEqual(entry.item.source, entry.source);
      assert.ok(entry.item.prompt.includes(entry.exercise.sentence));
      assert.ok(entry.item.prompt.includes(entry.exercise.question));
      assert.equal(entry.item.choices.filter(choice => choice.id === entry.item.answerKey).length, 1);
    });
  }
});

test('authorship and review limitations remain explicit and modality-specific', () => {
  for (const entry of CASES) {
    assert.equal(entry.item.authored, true);
    assert.equal(entry.item.modality, 'reading');
    assert.match(entry.sourceLabel, /independent language review pending/i);
    if (entry.id !== 'ru-poor-folk-books') {
      assert.match(entry.sourceLabel, /^Authored example\./);
      assert.equal(entry.sourceUrl, undefined);
      assert.doesNotMatch(entry.sourceLabel, /authentic|native.reviewed/i);
    } else {
      assert.match(entry.sourceLabel, /^Authentic excerpt from Poor Folk\./);
      assert.match(entry.sourceLabel, /Authored reading check and explanations/);
    }
  }
  assert.equal(CASES.filter(entry => entry.sourceUrl).length, 1);
  assert.ok(CASES.some(entry => entry.item.answerKey === entry.item.choices[0].id));
  assert.ok(CASES.some(entry => entry.item.answerKey === entry.item.choices[1].id));
});

test('published catalog data cannot be silently mutated under unchanged revisions', () => {
  assert.ok(Object.isFrozen(CASES));
  assert.ok(Object.isFrozen(LANGUAGE_REGISTRY));
  assert.throws(() => { CASES[0].item.answerKey = 'another-key'; }, TypeError);
  assert.throws(() => { CASES[0].passage.target = 'another-word'; }, TypeError);
  assert.throws(() => { LANGUAGE_REGISTRY[0].dir = 'rtl'; }, TypeError);
});

test('a new registry entry without fixtures fails coverage', () => {
  rejected((cases, registry) => registry.push({ id: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', dir: 'ltr' }), /missing fixtures.*vi/);
});

test('removing all fixtures for a registered language fails coverage', () => {
  rejected(cases => cases.splice(2, 2), /missing fixtures.*ar/);
});

test('unknown and duplicate registry languages fail', () => {
  rejected(cases => { cases[0].language = 'vi'; }, /unregistered language/);
  rejected((cases, registry) => registry.push(clone(registry[0])), /duplicate registry language/);
});

test('duplicate case, source and item identities fail independently', () => {
  rejected(cases => { cases[1].id = cases[0].id; }, /duplicate case identity/);
  rejected(cases => { cases[1].source = clone(cases[0].source); }, /duplicate source identity/);
  rejected(cases => {
    cases[1].item.id = cases[0].item.id;
    cases[1].item.revision = cases[0].item.revision;
  }, /duplicate item identity/);
});

test('empty, unsafe and language-mismatched occurrence bindings fail', () => {
  rejected(cases => { cases[0].source.anchor = ''; }, /invalid source binding or anchor/);
  rejected(cases => { cases[0].source.anchor = 'ambiguous anchor'; }, /invalid source binding or anchor/);
  rejected(cases => { cases[0].source.anchor = '__proto__'; }, /invalid source binding or anchor/);
  rejected(cases => { cases[0].source.language = 'ru'; }, /source language mismatch/);
  rejected(cases => { cases[0].item.source = { ...cases[0].source, anchor: 'wrong-occurrence' }; }, /item source binding mismatch/);
});

test('missing and repeated visible source targets fail', () => {
  rejected(cases => { cases[0].passage.target = ''; }, /invalid passage span/);
  rejected(cases => { cases[0].passage.after += ' bank'; }, /ambiguous passage target/);
});

test('missing, ambiguous and reused question targets or sentences fail', () => {
  rejected(cases => { cases[0].exercise.target = 'not-present'; }, /missing or ambiguous exercise target/);
  rejected(cases => { cases[0].exercise.sentence += ' bank'; }, /missing or ambiguous exercise target/);
  rejected(cases => {
    const entry = cases[0];
    entry.exercise.sentence = entry.passage.before + entry.passage.target + entry.passage.after;
  }, /exercise must use a different sentence/);
});

test('the scoring item must bind the exact displayed question and sentence', () => {
  rejected(cases => { cases[0].exercise.sentence = 'The bank is next to the river.'; }, /item prompt must bind/);
  rejected(cases => { cases[0].exercise.question = 'A new question changed without a revision?'; }, /item prompt must bind/);
});

test('invalid answer keys, repeated choices and unsupported choice counts fail', () => {
  rejected(cases => { cases[0].item.answerKey = 'not-a-choice'; }, /answer key does not identify/);
  rejected(cases => { cases[0].item.choices[1].id = cases[0].item.choices[0].id; }, /duplicate choice key/);
  rejected(cases => { cases[0].item.choices[1].label = cases[0].item.choices[0].label; }, /duplicate choice label/);
  rejected(cases => { cases[0].item.choices.pop(); }, /two or three choices/);
  rejected(cases => { cases[0].item.choices.push({ id: 'c', label: 'C' }, { id: 'd', label: 'D' }); }, /two or three choices/);
});

test('non-reading, non-authored and incomplete cases fail before scoring', () => {
  rejected(cases => { cases[0].item.modality = 'listening'; }, /authored reading check/);
  rejected(cases => { cases[0].item.authored = false; }, /authored reading check/);
  rejected(cases => { cases[0].exercise.hint = ''; }, /invalid exercise content/);
  rejected(cases => { cases[0].sourceLabel = ''; }, /missing sourceLabel/);
  rejected(cases => { cases[0].sourceUrl = 'javascript:alert(1)'; }, /invalid source URL protocol/);
});
