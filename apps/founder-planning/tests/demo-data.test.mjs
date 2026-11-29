import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {LANGUAGES as NABU_LANGUAGES} from '../source/nabu-core.js';
import {
  LANGUAGES, DEMO_MODEL, DEMO_CONCEPTS, DEMO_NODES, DEMO_PROFILES, DEMO_TOPICS,
  CATALOG_SOURCE, CATALOG_MANIFEST, loadDemoCatalog, profileEvents, profileSnapshot, exportDemoProfile,
} from '../public/demo-data.mjs';

const source = JSON.parse(await readFile(new URL('../data/wordgraph-source.json', import.meta.url), 'utf8'));
const legacy = JSON.parse(await readFile(new URL('../source/vocabulary_catalog_legacy.json', import.meta.url), 'utf8'));
const bytes = url => readFile(url);
const sha = value => createHash('sha256').update(value).digest('hex');
const codes = NABU_LANGUAGES.map(([code]) => code);
const cosine = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b));
await loadDemoCatalog({loadBytes: bytes});

test('15-fold catalog expansion is real vocabulary coverage, balanced across all source categories', () => {
  assert.deepEqual(LANGUAGES.map(language => language.code), codes);
  assert.equal(DEMO_CONCEPTS.length, 360);
  assert.equal(DEMO_NODES.length, 4320);
  assert.equal(DEMO_NODES.length / 288, 15);
  assert.equal(new Set(DEMO_NODES.map(node => node.id)).size, 4320);
  const normalized = new Set(DEMO_NODES.map(node => `${node.language}:${node.label.normalize('NFKC').toLowerCase().replaceAll('ß', 'ss').replaceAll('ς', 'σ').trim().replace(/\s+/gu, ' ')}`));
  assert.ok(normalized.size >= 3456, `Only ${normalized.size} distinct language/label pairs`);
  assert.equal(normalized.size, 4295);
  assert.equal(CATALOG_MANIFEST.distinctLanguageLabels, normalized.size);
  assert.equal(DEMO_TOPICS.length, Object.keys(source.categories).length);
  assert.equal(DEMO_TOPICS.length, 44);
  for (const topic of DEMO_TOPICS) {
    const count = DEMO_CONCEPTS.filter(concept => concept.topic === topic.id).length;
    assert.ok(count === 8 || count === 9);
    assert.equal(topic.conceptCount, count);
  }
  for (const original of legacy.concepts) assert.ok(DEMO_CONCEPTS.some(concept => concept.id === original.id));
});

test('every selected sense retains exact authored labels, sense and language identity from the source', () => {
  const originalById = new Map(source.concepts.map(concept => [concept.id, concept]));
  for (const concept of DEMO_CONCEPTS) {
    const original = originalById.get(concept.id);
    assert.equal(concept.sense, original.sense);
    assert.equal(concept.category, original.category);
    assert.equal(concept.note, original.note || '');
    const nodes = DEMO_NODES.filter(node => node.conceptId === concept.id);
    assert.deepEqual(nodes.map(node => node.language), codes);
    for (const node of nodes) {
      assert.equal(node.label, original.terms[node.language]);
      assert.equal(node.sense, original.sense);
      assert.equal(node.word, node.label);
      assert.equal(node.gloss, original.terms.en);
      assert.equal(node.linguisticReview, 'not-human-reviewed');
    }
  }
  assert.match(DEMO_NODES.find(node => node.id === 'ar:work.book').label, /\p{Script=Arabic}/u);
  assert.match(DEMO_NODES.find(node => node.id === 'ru:work.book').label, /\p{Script=Cyrillic}/u);
  assert.match(DEMO_NODES.find(node => node.id === 'ko:work.book').label, /\p{Script=Hangul}/u);
  assert.equal(CATALOG_SOURCE.provenance.humanReviewed, false);
  assert.deepEqual(CATALOG_SOURCE.provenance, source.provenance);
});

test('actual trained vectors use one pinned model and finite float32 unit directions', () => {
  assert.equal(DEMO_MODEL.dimensions, 384);
  assert.equal(DEMO_MODEL.dimension, 384);
  assert.equal(DEMO_MODEL.learned, true);
  assert.equal(DEMO_MODEL.vectors, 'trained-multilingual-encoder');
  assert.equal(DEMO_MODEL.humanReviewed, false);
  assert.equal(DEMO_MODEL.revision, '614241f622f53c4eeff9890bdc4f31cfecc418b3');
  assert.equal(DEMO_MODEL.manifest.preprocessing.input, 'canonical-label-only-v1');
  assert.equal(DEMO_MODEL.manifest.preprocessing.prefix, 'query: ');
  assert.match(DEMO_MODEL.manifest.preprocessing.batching, /one-label-per-inference/);
  const uniqueDirections = new Set();
  for (const node of DEMO_NODES) {
    assert.equal(node.modelId, DEMO_MODEL.id);
    assert.equal(node.embeddingKind, 'trained-multilingual-encoder');
    assert.equal(node.vector.length, 384);
    assert.ok(node.vector.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...node.vector) - 1) < 2e-6);
    uniqueDirections.add(node.vector.join(','));
  }
  assert.ok(uniqueDirections.size > 3000, 'Language/concept vectors must not be copies of a small illustrative feature set');
  const node = id => DEMO_NODES.find(value => value.id === id);
  assert.notDeepEqual(node('en:work.book').vector, node('es:work.book').vector);
  assert.ok(cosine(node('en:work.book').vector, node('es:work.book').vector) < .999999);
  // Exact same text has the exact same model input; sense/language IDs stay distinct.
  assert.equal(node('es:work.book').label, node('it:work.book').label);
  assert.deepEqual(node('es:work.book').vector, node('it:work.book').vector);
  assert.notEqual(node('es:work.book').id, node('it:work.book').id);
});

test('binary shape, source hashes and manifest integrity are independently verifiable', async () => {
  const root = new URL('../public/', import.meta.url);
  const binary = await readFile(new URL('catalog-vectors.f32.bin', root));
  const metadata = await readFile(new URL('catalog-metadata.json', root));
  assert.equal(binary.length, 4320 * 384 * 4);
  assert.equal(CATALOG_MANIFEST.assets['catalog-vectors.f32.bin'].sha256, sha(binary));
  assert.equal(CATALOG_MANIFEST.assets['catalog-metadata.json'].sha256, sha(metadata));
  assert.equal(CATALOG_SOURCE.sha256, sha(await readFile(new URL('../data/wordgraph-source.json', import.meta.url))));
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  for (const row of [0, 11, 12, 2177, 4319]) {
    for (let column = 0; column < 384; column++) {
      assert.equal(DEMO_NODES[row].vector[column], view.getFloat32((row * 384 + column) * 4, true));
    }
  }
});

test('each fictional profile grows monotonically, reaches3600 words, and retains720 candidates', () => {
  for (const profile of DEMO_PROFILES) {
    assert.equal(profile.isDemo, true);
    let previous = new Set();
    for (let day = 0; day <= 30; day++) {
      const snapshot = profileSnapshot(profile.id, day), ids = new Set(snapshot.encounteredNodeIds);
      assert.ok([...previous].every(id => ids.has(id)));
      assert.ok(snapshot.savedNodeIds.every(id => ids.has(id)));
      assert.equal(snapshot.candidateNodeIds.some(id => ids.has(id)), false);
      assert.equal(ids.size + snapshot.candidateNodeIds.length, 4320);
      assert.ok(snapshot.events.every(event => event.day <= day && event.profileId === profile.id));
      previous = ids;
    }
    assert.equal(profileSnapshot(profile.id, 0).nodes.length, 0);
    const final = profileSnapshot(profile.id, 30);
    assert.equal(final.nodes.length, 3600);
    assert.equal(final.candidateNodeIds.length, 720);
    assert.equal(final.totals.languages, 12);
    assert.equal(final.savedNodeIds.length, 1200);
    assert.equal(final.masteryUpdated, false);
    assert.equal(final.automaticEvidenceTransfer, false);
    const byId = new Map(final.nodes.map(node => [node.id, node]));
    for (const language of codes) {
      assert.equal(final.nodes.filter(node => node.language === language).length, 300);
      assert.ok(final.savedNodeIds.some(id => byId.get(id).language === language));
    }
  }
});

test('all original fictional events retain exact identities and content; expansion is separately namespaced', () => {
  const eventIds = new Set();
  for (const profile of DEMO_PROFILES) {
    const events = profileEvents(profile.id), byId = new Map(events.map(event => [event.id, event]));
    assert.equal(events.length, 5521);
    assert.deepEqual(events, profileEvents(profile.id));
    assert.deepEqual(profile, legacy.profiles.find(value => value.id === profile.id));
    const legacyIds = new Set(legacy.histories[profile.id].map(event => event.id));
    for (const event of legacy.histories[profile.id]) assert.deepEqual(byId.get(event.id), event);
    const encountered = new Set();
    for (const event of events) {
      assert.equal(eventIds.has(event.id), false); eventIds.add(event.id);
      assert.equal(event.profileId, profile.id);
      assert.equal(event.simulation, true);
      assert.equal(event.masteryUpdated, false);
      assert.equal(event.automaticEvidenceTransfer, false);
      assert.ok(Number.isInteger(event.day) && event.day >= 1 && event.day <= 30);
      if (!legacyIds.has(event.id)) assert.ok(event.id.startsWith(`${profile.id}:catalog-v2:`));
      if (event.type === 'encounter') encountered.add(event.nodeId);
      else { assert.equal(event.type, 'saved'); assert.ok(encountered.has(event.nodeId)); }
    }
    events[0].profileId = 'tampered';
    assert.equal(profileEvents(profile.id)[0].profileId, profile.id);
  }
  assert.notDeepEqual(profileSnapshot('sample-maya').encounteredNodeIds, profileSnapshot('sample-samir').encounteredNodeIds);
});

test('portable export distinguishes trained vectors from fictional history without changing ownership or mastery', () => {
  const result = exportDemoProfile('sample-maya', 15);
  assert.equal(result.scope.authenticated, false);
  assert.equal(result.provenance.realUserData, false);
  assert.equal(result.model.embeddingKind, 'trained-multilingual-encoder');
  assert.equal(result.embeddingModel.id, DEMO_MODEL.id);
  assert.deepEqual(result.metadata.embedding.manifest, DEMO_MODEL.manifest);
  assert.equal(result.metadata.fictionalHistory, true);
  assert.equal(result.masteryUpdated, false);
  assert.ok(result.events.every(event => event.day <= 15));
  const original = DEMO_NODES[0].vector[0];
  result.nodes[0].vector[0] = 999;
  assert.equal(DEMO_NODES[0].vector[0], original);
  assert.throws(() => profileEvents('another-user'), /Unknown/);
  for (const day of [-1, 31, 1.5, NaN, '10']) assert.throws(() => profileSnapshot('sample-maya', day));
});

let moduleSequence = 0;
async function fresh() {
  return import(`../public/demo-data.mjs?catalog-test=${++moduleSequence}`);
}

test('loading is explicit, asynchronous and shared by concurrent callers', async () => {
  const module = await fresh(), calls = [];
  assert.equal(module.DEMO_NODES.length, 0);
  assert.throws(() => module.profileEvents('sample-maya'), error => error.code === 'CATALOG_NOT_LOADED');
  const loader = async url => { calls.push(url.pathname.split('/').at(-1)); return readFile(url); };
  const first = module.loadDemoCatalog({loadBytes: loader}), second = module.loadDemoCatalog({loadBytes: loader});
  assert.equal(first, second);
  const loaded = await first;
  assert.equal(loaded.nodes, module.DEMO_NODES);
  assert.equal(module.DEMO_NODES.length, 4320);
  assert.equal((await module.loadDemoCatalog()).nodes, loaded.nodes);
  assert.deepEqual(calls.sort(), ['catalog-manifest.json', 'catalog-metadata.json', 'catalog-vectors.f32.bin']);
});

test('corrupt or truncated assets fail closed with no partial publication and allow a clean retry', async () => {
  const module = await fresh();
  const corrupt = async url => {
    const value = await readFile(url);
    if (url.pathname.endsWith('catalog-vectors.f32.bin')) value[17] ^= 1;
    return value;
  };
  await assert.rejects(module.loadDemoCatalog({loadBytes: corrupt}), error => error.code === 'CATALOG_INTEGRITY');
  assert.equal(module.DEMO_NODES.length, 0);
  await assert.rejects(module.loadDemoCatalog({loadBytes: async url => {
    const value = await readFile(url);
    return url.pathname.endsWith('catalog-vectors.f32.bin') ? value.subarray(0, value.length - 4) : value;
  }}), error => error.code === 'CATALOG_INTEGRITY');
  assert.equal(module.DEMO_NODES.length, 0);
  await module.loadDemoCatalog({loadBytes: bytes});
  assert.equal(module.DEMO_NODES.length, 4320);
});

test('default static fetches have a 30-second deadline and stream within the declared byte limits', async t => {
  const module = await fresh(), timeouts = [], signals = [];
  t.mock.method(AbortSignal, 'timeout', milliseconds => {
    timeouts.push(milliseconds);
    const signal = new AbortController().signal;
    signals.push(signal);
    return signal;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.ok(signals.includes(options.signal));
    const value = await readFile(url);
    return new Response(value, {headers: {'content-length': String(value.length)}});
  });
  await module.loadDemoCatalog();
  assert.deepEqual(timeouts, [30000, 30000, 30000]);
  assert.equal(module.DEMO_NODES.length, 4320);
});

test('an aborted default asset fetch rejects without publishing an empty or fabricated catalog', async t => {
  const module = await fresh();
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('Authored timeout fixture', 'TimeoutError')));
  t.mock.method(globalThis, 'fetch', async (_url, options) => { throw options.signal.reason; });
  await assert.rejects(module.loadDemoCatalog(), error => error.name === 'TimeoutError');
  assert.equal(module.DEMO_NODES.length, 0);
  assert.equal(module.DEMO_PROFILES.length, 0);
});

async function modifiedAssets(changeMetadata, changeBinary) {
  const root = new URL('../public/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('catalog-manifest.json', root), 'utf8'));
  const metadata = JSON.parse(await readFile(new URL('catalog-metadata.json', root), 'utf8'));
  const binary = await readFile(new URL('catalog-vectors.f32.bin', root));
  if (changeMetadata) changeMetadata(metadata);
  if (changeBinary) changeBinary(binary);
  const metadataBytes = Buffer.from(JSON.stringify(metadata));
  manifest.assets['catalog-metadata.json'] = {bytes: metadataBytes.length, sha256: sha(metadataBytes)};
  manifest.assets['catalog-vectors.f32.bin'] = {bytes: binary.length, sha256: sha(binary)};
  const files = new Map([['catalog-manifest.json', Buffer.from(JSON.stringify(manifest))], ['catalog-metadata.json', metadataBytes], ['catalog-vectors.f32.bin', binary]]);
  return url => files.get(url.pathname.split('/').at(-1));
}

test('valid checksums do not excuse wrong model, missing language or duplicate sense identities', async () => {
  for (const mutate of [
    metadata => { metadata.model.id = 'foreign-model'; },
    metadata => { metadata.concepts[0].terms.ko = ''; },
    metadata => { metadata.concepts[1].id = metadata.concepts[0].id; },
  ]) {
    const module = await fresh();
    await assert.rejects(module.loadDemoCatalog({loadBytes: await modifiedAssets(mutate)}), error => error.code === 'CATALOG_INVALID');
    assert.equal(module.DEMO_NODES.length, 0);
  }
});

test('finite nonzero unit vectors are enforced after binary decoding, even with matching checksums', async () => {
  for (const mutate of [
    value => value.writeFloatLE(NaN, 0),
    value => value.fill(0, 0, 384 * 4),
    value => value.writeFloatLE(2, 0),
  ]) {
    const module = await fresh();
    await assert.rejects(module.loadDemoCatalog({loadBytes: await modifiedAssets(null, mutate)}), error => error.code === 'CATALOG_INVALID');
    assert.equal(module.DEMO_NODES.length, 0);
  }
});
