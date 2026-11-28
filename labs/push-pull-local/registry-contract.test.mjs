/**
 * Production-registry contract for the isolated push/pull component.
 * Deterministic software-clock checks; no installed-client or human outcomes.
 * The registry below is the actual production module, not a copied test list.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../../public/nabu-core.js';
import {LANGUAGE_REGISTRY, CASES, assertCatalogCoverage} from './engine/catalog.mjs';
import {createState, applyEvent, deriveView, getNextPractice} from './engine/progression.mjs';

// This reviewed identity bridge is intentionally explicit. No locale truncation,
// case folding, first-fixture fallback, or unrelated-language substitution.
const PRODUCTION_TO_CATALOG_ALIAS = Object.freeze({'zh-CN': 'zh'});
const SOFTWARE_CLOCK_START = Date.UTC(2026, 10, 28, 12, 0, 0);
const clone = value => structuredClone(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

function assertProductionContract(production = LANGUAGES, cases = CASES, catalogRegistry = LANGUAGE_REGISTRY) {
  assert.ok(Array.isArray(production) && production.length > 0, 'production registry must be nonempty');
  const catalogCoverage = assertCatalogCoverage(catalogRegistry, cases);
  const catalogIds = new Set(catalogRegistry.map(language => language.id));
  const productionIds = new Set();
  const mappedIds = new Set();
  const bindings = [];
  for (const row of production) {
    assert.ok(Array.isArray(row) && row.length === 3, 'production entry must be [code, name, short]');
    const [code, name, short] = row;
    assert.ok(nonempty(code) && /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(code), 'invalid production language code');
    assert.ok(nonempty(name) && nonempty(short), `missing production label for ${code}`);
    assert.ok(!productionIds.has(code), `duplicate production language ${code}`);
    productionIds.add(code);
    const catalogId = own(PRODUCTION_TO_CATALOG_ALIAS, code) ? PRODUCTION_TO_CATALOG_ALIAS[code] : code;
    assert.ok(catalogIds.has(catalogId), `no catalog mapping or fixtures for production language ${code}`);
    assert.ok(!mappedIds.has(catalogId), `multiple production codes map to catalog language ${catalogId}`);
    mappedIds.add(catalogId);
    const fixtures = cases.filter(entry => entry.language === catalogId);
    assert.ok(fixtures.length > 0, `missing fixtures for production language ${code}`);
    for (const entry of fixtures) {
      assert.equal(entry.source.language, catalogId, `wrong-language source for ${code}/${entry.id}`);
      assert.equal(entry.item.source.language, catalogId, `wrong-language item for ${code}/${entry.id}`);
    }
    bindings.push({productionCode: code, catalogId, fixtures});
  }
  const unboundCatalogIds = [...catalogIds].filter(id => !mappedIds.has(id));
  assert.deepEqual(unboundCatalogIds, [], 'standalone catalog languages must all bind to the production registry');
  return {bindings, languages: productionIds.size, cases: cases.length, catalogCoverage};
}

function fixturesForProductionCode(code, production = LANGUAGES, cases = CASES, registry = LANGUAGE_REGISTRY) {
  const coverage = assertProductionContract(production, cases, registry);
  const binding = coverage.bindings.find(entry => entry.productionCode === code);
  assert.ok(binding, `unsupported production language ${String(code)}`);
  return binding;
}

function scenario(label) {
  let state = createState({now: SOFTWARE_CLOCK_START});
  let sequence = 0;
  return {
    get state() { return state; },
    view() { return deriveView(state, {now: state.clock, minuteOfDay: 12 * 60}); },
    send(type, payload) {
      const event = {id: `${label}:${++sequence}`, type, at: SOFTWARE_CLOCK_START + sequence * 1000, ...payload};
      state = applyEvent(state, event);
      const record = state.eventLog.at(-1);
      assert.equal(record.status, 'applied', `${label}: ${type} rejected as ${record.reason}`);
      return record;
    }
  };
}

function assertNoMastery(view) {
  assert.equal(view.proficiency, 'unknown');
  assert.equal(view.retention, 'unknown');
  assert.equal(view.journey.accessRestricted, false);
  assert.match(view.journey.label, /not proficiency/);
  for (const modality of ['listening', 'speaking', 'writing']) assert.equal(view.modalityEvidence[modality], 'unknown');
}

test('actual production registry and standalone fixtures have a complete explicit identity binding', t => {
  const coverage = assertProductionContract();
  assert.equal(coverage.languages, LANGUAGES.length);
  assert.equal(coverage.cases, CASES.length);
  assert.equal(coverage.bindings.find(binding => binding.productionCode === 'zh-CN').catalogId, 'zh');
  t.diagnostic(JSON.stringify({scope: 'production-registry software contract', productionEntries: coverage.languages,
    authoredFixtures: coverage.cases, alias: PRODUCTION_TO_CATALOG_ALIAS,
    perLanguage: Object.fromEntries(coverage.bindings.map(binding => [binding.productionCode, binding.fixtures.length])),
    clock: 'deterministic software clock; no elapsed human retention'}));
});

test('only the explicit Chinese alias is accepted; unregistered locale variants never fall back', () => {
  assert.deepEqual(PRODUCTION_TO_CATALOG_ALIAS, {'zh-CN': 'zh'});
  assert.equal(fixturesForProductionCode('zh-CN').fixtures.every(entry => entry.language === 'zh'), true);
  for (const code of ['zh', 'zh-TW', 'zh-Hans', 'zh_CN', 'ZH-CN', 'en-US', 'EN', 'unknown', '', null]) {
    assert.throws(() => fixturesForProductionCode(code), /unsupported production language/);
  }
});

test('a newly registered production language without catalog fixtures fails the contract', () => {
  const production = [...clone(LANGUAGES), ['vi', 'Vietnamese', 'VI']];
  assert.throws(() => assertProductionContract(production), /no catalog mapping or fixtures.*vi/);
  assert.equal(LANGUAGES.some(([code]) => code === 'vi'), false, 'production source was not mutated');
});

test('removing fixtures for any production language exposes missing coverage', () => {
  for (const binding of assertProductionContract().bindings) {
    const remaining = CASES.filter(entry => entry.language !== binding.catalogId);
    assert.throws(() => assertProductionContract(LANGUAGES, remaining), /missing fixtures/);
  }
});

test('malformed production entries fail rather than obtaining an arbitrary fixture', () => {
  for (const row of [null, {}, ['en'], ['en', 'English', 'EN', 'extra'], ['', 'Unknown', 'X'], ['en', '', 'EN'], ['en', 'English', null], ['en_us', 'English', 'EN']]) {
    assert.throws(() => assertProductionContract([row, ...LANGUAGES.slice(1)]), /production entry|production language code|production label/);
  }
});

test('duplicate production codes and alias collisions fail explicitly', () => {
  assert.throws(() => assertProductionContract([...LANGUAGES, clone(LANGUAGES[0])]), /duplicate production language/);
  assert.throws(() => assertProductionContract([...LANGUAGES, ['zh', 'Duplicate Chinese mapping', 'ZH']]), /multiple production codes map/);
});

test('a standalone language cannot silently remain outside the production contract', () => {
  assert.throws(() => assertProductionContract(LANGUAGES.filter(([code]) => code !== 'fr')), /standalone catalog languages/);
});

test('wrong-language source bindings cannot masquerade as mapped fixture coverage', () => {
  const fixtures = clone(CASES);
  const chinese = fixtures.find(entry => entry.language === 'zh');
  chinese.source.language = 'ru';
  assert.throws(() => assertProductionContract(LANGUAGES, fixtures), /source language mismatch|item source binding mismatch/);
});

test('every production entry executes each authored help/save/queue/response/exact-return path on a software clock', async t => {
  for (const {productionCode, catalogId, fixtures} of assertProductionContract().bindings) {
    for (const entry of fixtures) await t.test(`${productionCode} → ${catalogId}: ${entry.id}`, () => {
      assert.match(entry.sourceLabel, /independent language review pending/i);
      assert.ok(nonempty(entry.gloss) && nonempty(entry.explanation) && nonempty(entry.exercise.hint));
      assert.equal(entry.item.modality, 'reading');
      const assisted = scenario(`${productionCode}/${entry.id}/assisted`);
      assisted.send('source_opened', {source: entry.source});
      assert.deepEqual(assisted.view().currentSource, entry.source);
      assert.equal(assisted.view().evidence.length, 0, 'encounter is not scored evidence');
      assisted.send('help_opened', {source: entry.source, kind: 'source_gloss'});
      assisted.send('save', {source: entry.source, saved: true});
      assert.equal(assisted.view().counts.savedSources, 1);
      assert.equal(assisted.view().counts.queuedItems, 0, 'saving is independent from practice opt-in');
      assert.equal(assisted.view().evidence.length, 0, 'help and saving cannot promote skill evidence');
      assertNoMastery(assisted.view());

      assisted.send('practice_added', {item: entry.item});
      const next = getNextPractice(assisted.state);
      assert.equal(next.id, entry.item.id);
      assert.equal(next.revision, entry.item.revision);
      assert.deepEqual(next.source, entry.source, 'queued practice retains the mapped language and exact occurrence');
      assisted.send('practice_offered', {item: entry.item});
      assert.equal(assisted.view().evidence.length, 0, 'an offer or absence of click is not a response');
      const attemptId = `${entry.id}:assisted`;
      assisted.send('practice_opened', {item: entry.item, attemptId});
      assert.equal(assisted.view().activeAttempt.priorContextHelp.length, 1);
      assisted.send('help_opened', {source: entry.source, attemptId, kind: 'practice_hint'});
      assisted.send('practice_answered', {item: entry.item, attemptId, response: entry.item.answerKey});
      assert.equal(assisted.view().lastAttempt.assistance, 'assisted');
      assert.equal(assisted.view().lastAttempt.correct, true);
      assert.equal(assisted.view().lastAttempt.evidenceEligible, false);
      assert.equal(assisted.view().evidence.length, 0);
      assisted.send('return_to_source', {attemptId});
      assert.deepEqual(assisted.view().returnTarget, entry.source);
      assert.equal(assisted.view().returnResolutionRequired, false);
      assertNoMastery(assisted.view());

      // A separate first unaided response verifies the actual per-fixture answer key
      // and version binding. It is one narrow authored-item observation, not proficiency.
      const unaided = scenario(`${productionCode}/${entry.id}/unaided`);
      unaided.send('source_opened', {source: entry.source});
      const cleanAttempt = `${entry.id}:unaided`;
      unaided.send('practice_opened', {item: entry.item, attemptId: cleanAttempt});
      unaided.send('practice_answered', {item: entry.item, attemptId: cleanAttempt, response: entry.item.answerKey});
      const evidence = clone(unaided.view().evidence);
      assert.equal(evidence.length, 1);
      assert.equal(evidence[0].result, 'correct');
      assert.equal(evidence[0].modality, 'reading');
      assert.equal(evidence[0].itemId, entry.item.id);
      assert.equal(evidence[0].itemRevision, entry.item.revision);
      assert.deepEqual(evidence[0].source, entry.source);
      assert.equal(evidence[0].scope, 'one_exact_authored_item');
      unaided.send('help_opened', {source: entry.source, attemptId: cleanAttempt});
      assert.deepEqual(unaided.view().evidence, evidence, 'late help does not rewrite the original response');
      assert.equal(unaided.view().lastAttempt.assistance, 'unaided');
      unaided.send('return_to_source', {attemptId: cleanAttempt});
      assert.deepEqual(unaided.view().returnTarget, entry.source);
      assert.equal(unaided.view().returnResolutionRequired, false);
      assertNoMastery(unaided.view());
    });
  }
});
