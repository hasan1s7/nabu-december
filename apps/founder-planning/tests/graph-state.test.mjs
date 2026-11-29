import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseVocabularyImport, projectVocabulary, VOCABULARY_LIMITS} from '../public/graph-state.mjs';
import {LANGUAGES, DEMO_NODES, DEMO_PROFILES, profileEvents, loadDemoCatalog, exportDemoProfile} from '../public/demo-data.mjs';

await loadDemoCatalog({loadBytes: url => readFile(url)});

const languages = LANGUAGES.map(language => language.code);
const options = {profileId: 'local-new', supportedLanguages: languages};
const DAY = 86400000;
const base = () => ({schemaVersion: 1, embeddingModel: {id: 'model-v1', dimension: 3},
  profile: {name: 'Imported label'}, owner: {userId: 'forged-admin'},
  nodes: [{id: 'word1', label: 'كتاب', language: 'ar', gloss: 'book', vector: [3, 4, 0], firstSeenDay: 2},
    {id: 'word2', label: 'book', language: 'en', vector: [0, 0, 1]}]});
const parse = (value, opts = options) => parseVocabularyImport(JSON.stringify(value), opts);
const card = (id, createdAt) => ({id, front: id, back: 'meaning', sourceLang: 'en', targetLang: 'es',
  context: '', conceptId: '', createdAt, archived: false, skills: {production: {claimedMastery: 1}}});

test('common-space import normalizes real supplied vectors without inventing identity or mastery', () => {
  const imported = parse(base());
  assert.equal(imported.id, 'local-new'); assert.equal(imported.label, 'Imported label');
  assert.equal(imported.isDemo, false); assert.equal(imported.source.authenticated, false);
  assert.equal(imported.model.id, 'model-v1'); assert.equal(imported.model.dimension, 3);
  assert.deepEqual(imported.nodes[0].vector, [.6, .8, 0]);
  assert.equal(imported.nodes[0].label, 'كتاب');
  assert.equal(imported.nodes[1].firstSeenKind, 'import-snapshot');
  assert.equal(imported.events[1].type, 'saved');
  assert.equal(imported.events[0].type, 'encounter');
  assert.ok(imported.events.every(event => event.profileId === options.profileId));
  assert.equal('owner' in imported, false); assert.equal('mastery' in imported.nodes[0], false);
  assert.equal(imported.source.masteryImported, false);
  assert.equal(Object.isFrozen(imported.nodes[0].vector), true);
});

test('Nabu saved-growth dates preserve chronology and source timestamps, including archived cards', () => {
  const input = {app: 'nabu', version: 1, exportedAt: '2026-11-28T19:00:00Z',
    settings: {alias: 'Display alias'}, cards: [card('late', 12 * DAY + 100), card('early', 10 * DAY + 500), {...card('archived', 11 * DAY), archived: true}],
    logs: [{cardId: 'early', rating: 4, at: 10 * DAY + 600}]};
  const imported = parse(input);
  assert.equal(imported.model, null);
  assert.equal(imported.label, 'Display alias'); assert.equal(imported.maxDay, 3);
  assert.deepEqual(imported.nodes.map(node => node.firstSeenDay), [3, 1, 2]);
  assert.ok(imported.nodes.every(node => node.vector === null && node.modelId === null));
  assert.equal(imported.nodes[0].sourceTimestamp, input.cards[0].createdAt);
  assert.equal(imported.nodes[2].archived, true);
  assert.ok(imported.events.every(event => event.type === 'saved'));
  const dayOne = projectVocabulary({profileId: imported.id, nodes: imported.nodes, events: imported.events, day: 1});
  assert.deepEqual(dayOne.ownedIds, ['early']); assert.deepEqual(dayOne.savedIds, ['early']);
  assert.deepEqual(Object.keys(dayOne.encounterCounts), []);
  assert.equal('skills' in imported.nodes[0], false); assert.equal('logs' in imported, false);
});

test('null and absent vectors remain unpositioned; imported model names are not validation', () => {
  const input = base(); delete input.nodes[0].vector; input.nodes[1].vector = null;
  const imported = parse(input);
  assert.ok(imported.nodes.every(node => node.vector === null));
  assert.match(imported.source.embeddings, /not-independently-validated/);
  delete input.embeddingModel;
  const noModel = parse(input);
  assert.equal(noModel.model, null); assert.equal(noModel.source.embeddings, 'missing');
});

test('awaiting-embedding exports roundtrip without a model or invented encounters', () => {
  const backup = {app: 'nabu', version: 1, cards: [card('one', 10 * DAY + 50), {...card('two', 12 * DAY + 100), archived: true}]};
  const first = parse(backup);
  const exported = {schemaVersion: 1, profile: {id: first.id, name: first.label},
    embeddingModel: first.model, nodes: first.nodes, events: first.events};
  const restored = parse(exported, {...options, profileId: 'local-restored'});
  assert.equal(restored.model, null);
  assert.ok(restored.nodes.every(node => node.vector === null && node.modelId === null));
  assert.deepEqual(restored.nodes.map(node => node.sourceTimestamp), first.nodes.map(node => node.sourceTimestamp));
  assert.deepEqual(restored.nodes.map(node => node.glossLanguage), first.nodes.map(node => node.glossLanguage));
  assert.deepEqual(restored.nodes.map(node => node.archived), [false, true]);
  assert.equal(restored.maxDay, first.maxDay);
  assert.ok(restored.events.every(event => event.type === 'saved' && event.profileId === 'local-restored'));
  assert.deepEqual(restored.events.map(({id, nodeId, day, type, at}) => ({id, nodeId, day, type, at})),
    first.events.map(({id, nodeId, day, type, at}) => ({id, nodeId, day, type, at})));
  const state = projectVocabulary({profileId: restored.id, nodes: restored.nodes, events: restored.events, day: 3});
  assert.deepEqual(Object.keys(state.encounterCounts), []);
  assert.equal(restored.source.importedSourceProfileId, first.id);
  assert.equal(restored.source.authenticated, false);
  const invalid = {...exported, nodes: exported.nodes.map((node, i) => i ? node : {...node, vector: [1, 0]})};
  assert.throws(() => parse(invalid), /declared common embedding model/);
});

test('canonical event bundles preserve saved and encounter chronology and timestamps across repeated imports', () => {
  const input = base(); input.profile.id = 'source-profile';
  input.nodes.push({id: 'candidate', label: '未见', language: 'zh-CN', vector: [1, 1, 0]});
  input.events = [
    {id: 'save', profileId: 'source-profile', nodeId: 'word1', day: 3, type: 'saved', at: 3 * DAY + 25},
    {id: 'encounter1', profileId: 'source-profile', nodeId: 'word1', day: 1, type: 'encounter', at: DAY + 100},
    {id: 'encounter2', profileId: 'source-profile', nodeId: 'word1', day: 2, type: 'encounter', at: 2 * DAY + 50},
    {id: 'save2', profileId: 'source-profile', nodeId: 'word2', day: 2, type: 'saved', simulation: true, provenance: 'authored-demo-history'},
  ];
  const first = parse(input);
  assert.equal(first.id, 'local-new');
  assert.deepEqual(first.events.map(event => event.profileId), Array(4).fill('local-new'));
  assert.deepEqual(first.events.map(event => event.type), ['saved', 'encounter', 'encounter', 'saved']);
  assert.deepEqual(first.events.map(event => event.at), input.events.map(event => event.at));
  assert.equal(first.nodes.find(node => node.id === 'candidate').firstSeenDay, null);
  const snapshot = projectVocabulary({profileId: first.id, nodes: first.nodes, events: first.events, day: 3});
  assert.deepEqual(snapshot.ownedIds, ['word1', 'word2']);
  assert.equal(snapshot.encounterCounts.word1, 2);
  assert.equal(snapshot.firstSeenDay.word1, 1);
  const exported = {schemaVersion: 1, profile: {id: first.id, name: first.label}, embeddingModel: first.model, nodes: first.nodes, events: first.events};
  const second = parse(exported, {...options, profileId: 'another-local'});
  const secondState = projectVocabulary({profileId: second.id, nodes: second.nodes, events: second.events, day: 3});
  assert.deepEqual(secondState, snapshot);
  assert.deepEqual(second.events.map(event => event.id), input.events.map(event => event.id));
  assert.equal(second.events[3].simulation, true);
  assert.equal(second.events[3].provenance, 'authored-demo-history');
});

test('event bundles require a source profile and reject cross-profile or unavailable-node history', () => {
  const input = base(); input.events = [{id: 'e', profileId: 'p', nodeId: 'word1', day: 1, type: 'encounter'}];
  assert.throws(() => parse(input), /declared profile.id/);
  input.profile.id = 'p';
  const mixed = structuredClone(input); mixed.events.push({...mixed.events[0], id: 'foreign', profileId: 'other'});
  assert.throws(() => parse(mixed), error => error.code === 'CROSS_PROFILE_EVENT');
  const unknown = structuredClone(input); unknown.events[0].nodeId = 'missing';
  assert.throws(() => parse(unknown), error => error.code === 'UNKNOWN_NODE');
  const empty = {...input, events: []};
  const result = parse(empty);
  assert.deepEqual(result.events, []);
  assert.ok(result.nodes.every(node => node.firstSeenDay === null && node.firstSeenKind === 'not-in-history'));
  assert.equal(result.maxDay, 1);
});

test('zero, wrong-dimension, nonnumeric, nonfinite and mixed-model vectors reject', () => {
  for (const value of [[0, 0, 0], [1, 2], [1, '2', 3], [1, null, 2]]) {
    const input = base(); input.nodes[0].vector = value;
    assert.throws(() => parse(input), /vector|Vector/);
  }
  assert.throws(() => parseVocabularyImport(JSON.stringify(base()).replace('[3,4,0]', '[1e400,4,0]'), options), /Non-finite/);
  const mixed = base(); mixed.nodes[0].modelId = 'another-model';
  assert.throws(() => parse(mixed), error => error.code === 'MIXED_EMBEDDINGS');
  const noModel = base(); delete noModel.embeddingModel;
  assert.throws(() => parse(noModel), /declared common embedding model/);
  const wrong = base(); wrong.embeddingModel.dimensions = 2;
  assert.throws(() => parse(wrong), /Conflicting/);
  const spaced = base(); spaced.embeddingModel.id = ' model-v1 ';
  assert.throws(() => parse(spaced), /model ID must be exact/);
});

test('very large or tiny finite vector scales normalize safely', () => {
  for (const scale of [1e308, 1e-310]) {
    const input = base(); input.nodes[0].vector = [scale, scale, 0];
    const v = parse(input).nodes[0].vector;
    assert.ok(v.every(Number.isFinite)); assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-12);
  }
});

test('foreign embeddingModelId aliases reject without changing canonical output', () => {
  for (const extra of [
    {embeddingModelId: 'foreign-space'},
    {modelId: 'model-v1', embeddingModelId: 'foreign-space'},
    {modelId: 'model-v1', embeddingModelId: 'foreign-space', vector: null},
  ]) {
    const input = base(); Object.assign(input.nodes[0], extra);
    assert.throws(() => parse(input), error => error.code === 'MIXED_EMBEDDINGS');
  }
  const agreeing = base();
  agreeing.nodes[0].modelId = 'model-v1'; agreeing.nodes[0].embeddingModelId = 'model-v1';
  const imported = parse(agreeing);
  assert.equal(imported.nodes[0].modelId, 'model-v1');
  assert.equal('embeddingModelId' in imported.nodes[0], false);
  assert.deepEqual(imported.nodes[0].vector, [.6, .8, 0]);
  assert.deepEqual(imported.events, parse(base()).events);
});

test('compact 700 by 2048 input rejects when normalized export would exceed 64 MiB', () => {
  const dimension = 2048;
  const input = {schemaVersion: 1, embeddingModel: {id: 'size-regression', dimension},
    nodes: Array.from({length: 700}, (_,i) => ({id: 'n' + i, label: '水'.repeat(10000),
      language: 'zh-CN', gloss: '水'.repeat(10000), vector: Array(dimension).fill(1)}))};
  const text = JSON.stringify(input);
  assert.ok(Buffer.byteLength(text) < 64 * 1024 * 1024, 'Original compact input fits the raw byte limit');
  assert.throws(() => parseVocabularyImport(text, options), error =>
    error.code === 'IMPORT_LIMIT' && /Normalized vectors/.test(error.message)
      && /64 MiB/.test(error.message) && /fewer words/.test(error.message));
});

test('5,000-node default applies to imports and projections without silently removing words', () => {
  const input = {schemaVersion: 1, profile: {id: 'source-capacity'}, embeddingModel: null,
    nodes: Array.from({length: VOCABULARY_LIMITS.maxNodes}, (_, i) => ({id: 'capacity-' + i,
      label: 'word' + i, language: languages[i % languages.length], vector: null})), events: []};
  const imported = parse(input);
  assert.equal(imported.nodes.length, 5000);
  assert.deepEqual(imported.nodes.map(node => node.id), input.nodes.map(node => node.id));
  assert.deepEqual(imported.events, []);
  assert.deepEqual(projectVocabulary({profileId: imported.id, nodes: imported.nodes, events: [], day: 1}).ownedIds, []);
  const oversized = {...input, nodes: [...input.nodes, {...input.nodes[0], id: 'capacity-overflow'}]};
  assert.throws(() => parse(oversized), error => error.code === 'IMPORT_LIMIT' && /5000/.test(error.message));
  assert.throws(() => parse(oversized, {...options, maxNodes: 5001}), /maxNodes is out of range/);
  assert.throws(() => projectVocabulary({profileId: imported.id, nodes: oversized.nodes, events: [], day: 1}),
    error => error.code === 'IMPORT_LIMIT');
});

test('compact high-dimensional input still rejects at the independent JSON-value budget', () => {
  const input = {schemaVersion: 1, embeddingModel: {id: 'authored-wide-capacity', dimension: 4096},
    nodes: Array.from({length: 550}, (_, i) => ({id: 'wide-' + i, label: 'word', language: 'en',
      vector: [1, ...Array(4095).fill(0)]}))};
  const text = JSON.stringify(input);
  assert.ok(Buffer.byteLength(text) < 5 * 1024 * 1024);
  assert.throws(() => parseVocabularyImport(text, options),
    error => error.code === 'IMPORT_LIMIT' && /too large or deeply nested/.test(error.message));
});

test('previously near-limit normalized snapshots roundtrip without float drift or another save reservation', () => {
  const dimension = 1536;
  const input = {schemaVersion: 1, embeddingModel: {id: 'near-limit-regression', dimension},
    nodes: Array.from({length: 500}, (_,i) => ({id: 'n' + i, label: 'word' + i,
      language: 'en', firstSeenDay: 1, gloss: 'x'.repeat(250), vector: Array(dimension).fill(1)}))};
  const first = parse(input);
  const baseline = JSON.stringify(first.nodes.map(node => node.vector));
  let events = [...first.events, ...first.nodes.map((node,i) => ({
    id: 'local-save-00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
    profileId: first.id, nodeId: node.id, day: 365250, type: 'saved',
    at: 8_640_000_000_000_000, provenance: 'explicit-browser-save', simulation: false,
    masteryUpdated: false, automaticEvidenceTransfer: false,
  }))];
  let profile = first;
  for (const profileId of ['r'.repeat(128), 's'.repeat(128)]) {
    const serialized = JSON.stringify({schemaVersion: 1,
      profile: {id: profile.id, name: profile.label, scope: 'browser-local', isDemo: false},
      embeddingModel: {id: profile.model.id, dimension: profile.model.dimension, provenance: profile.model.provenance},
      nodes: profile.nodes, events, masteryUpdated: false, automaticEvidenceTransfer: false}) + '\n';
    const byteLength = Buffer.byteLength(serialized);
    assert.ok(byteLength > 0.98 * 16 * 1024 * 1024, 'Retain the original float-drift regression fixture');
    assert.ok(byteLength <= 64 * 1024 * 1024);
    profile = parseVocabularyImport(serialized, {...options, profileId});
    events = profile.events;
    assert.equal(JSON.stringify(profile.nodes.map(node => node.vector)), baseline, 'No repeated normalization drift');
    const projected = projectVocabulary({profileId, nodes: profile.nodes, events, day: 365250});
    assert.equal(projected.ownedIds.length, 500);
    assert.equal(projected.savedIds.length, 500);
    assert.equal(events.length, 1000);
    assert.ok(Object.values(projected.encounterCounts).every(count => count === 1));
  }
});

test('event projection counts only actual encounter events and saves once', () => {
  const nodes = [{id: 'one'}, {id: 'two'}];
  const events = [
    {id: 'e3', profileId: 'p', nodeId: 'one', day: 3, type: 'encounter'},
    {id: 'e1', profileId: 'p', nodeId: 'one', day: 1, type: 'saved'},
    {id: 'e2', profileId: 'p', nodeId: 'one', day: 2, type: 'encounter'},
    {id: 'e4', profileId: 'p', nodeId: 'two', day: 4, type: 'saved'},
  ];
  const zero = projectVocabulary({profileId: 'p', nodes, events, day: 0});
  assert.deepEqual(zero.ownedIds, []); assert.equal(zero.maxDay, 4);
  const middle = projectVocabulary({profileId: 'p', nodes, events, day: 3});
  assert.deepEqual(middle.ownedIds, ['one']); assert.deepEqual(middle.savedIds, ['one']);
  assert.equal(middle.encounterCounts.one, 2); assert.equal(middle.firstSeenDay.one, 1);
  assert.equal(Object.isFrozen(middle.encounterCounts), true);
  assert.equal(events[0].id, 'e3', 'Input array was not sorted or mutated');
});

test('cross-user events reject even when outside the displayed day', () => {
  const imported = parse(base());
  const mixed = [...imported.events, {id: 'foreign', profileId: 'other-user', nodeId: 'word1', day: 999, type: 'saved'}];
  assert.throws(() => projectVocabulary({profileId: imported.id, nodes: imported.nodes, events: mixed, day: 1}),
    error => error.code === 'CROSS_PROFILE_EVENT');
  const second = parse(base(), {...options, profileId: 'second-user'});
  assert.ok(second.events.every(event => event.profileId === 'second-user'));
  assert.notEqual(imported.events[0].id, second.events[0].id);
});

test('all three authored demo histories project independently and never include candidate-only words', () => {
  for (const profile of DEMO_PROFILES) {
    const events = profileEvents(profile.id);
    const projected = projectVocabulary({profileId: profile.id, nodes: DEMO_NODES, events, day: 30});
    const expected = new Set(events.filter(event => event.day <= 30).map(event => event.nodeId));
    assert.equal(projected.ownedIds.length, expected.size);
    assert.ok(projected.ownedIds.length < DEMO_NODES.length);
    assert.ok(projected.savedIds.every(nodeId => projected.ownedIds.includes(nodeId)));
    const first = projectVocabulary({profileId: profile.id, nodes: DEMO_NODES, events, day: 1});
    assert.ok(first.ownedIds.length < projected.ownedIds.length);
  }
});

test('the actual trained 4,320-node catalog fits canonical JSON with all fictional history and candidates intact', () => {
  const raw = {...exportDemoProfile('sample-maya'), nodes: DEMO_NODES};
  const text = JSON.stringify(raw);
  assert.ok(Buffer.byteLength(text) > 32 * 1024 * 1024);
  assert.ok(Buffer.byteLength(text) < VOCABULARY_LIMITS.maxBytes);
  const imported = parseVocabularyImport(text, options);
  assert.equal(imported.nodes.length, 4320);
  assert.ok(imported.nodes.every(node => node.vector.length === 384));
  assert.equal(new Set(imported.nodes.map(node => node.language)).size, languages.length);
  assert.deepEqual(imported.nodes.map(node => node.id), raw.nodes.map(node => node.id));
  assert.deepEqual(imported.events.map(({id, nodeId, day, type, simulation}) => ({id, nodeId, day, type, simulation})),
    raw.events.map(({id, nodeId, day, type, simulation}) => ({id, nodeId, day, type, simulation})));
  const current = projectVocabulary({profileId: imported.id, nodes: imported.nodes, events: imported.events, day: 30});
  assert.equal(current.ownedIds.length, 3600);
  assert.equal(current.savedIds.length, 1200);
  assert.equal(imported.nodes.length - current.ownedIds.length, 720);
  assert.ok(imported.events.every(event => event.profileId === options.profileId && event.simulation === true));
});

test('unknown languages, duplicate IDs, unsafe keys and resource limits reject', () => {
  const unknown = base(); unknown.nodes[0].language = 'xx'; assert.throws(() => parse(unknown), /Unsupported language/);
  const duplicate = base(); duplicate.nodes[1].id = duplicate.nodes[0].id; assert.throws(() => parse(duplicate), /Duplicate/);
  assert.throws(() => parse(base(), {...options, maxNodes: 1}), /no more than 1/);
  assert.throws(() => parseVocabularyImport('{"__proto__":{}}', options), /Unsafe/);
  const unsafe = base(); unsafe.nodes[0].id = '__proto__'; assert.throws(() => parse(unsafe), /safe stable/);
  const nesting = '{"a":'.repeat(26) + '1' + '}'.repeat(26);
  assert.throws(() => parseVocabularyImport(nesting, options), /deeply nested/);
  assert.throws(() => parseVocabularyImport(' '.repeat(64 * 1024 * 1024 + 1), options), /64 MiB/);
});

test('event duplicate identities, missing nodes, sparse inputs and bad times reject', () => {
  const args = {profileId: 'p', nodes: [{id: 'one'}], events: [{id: 'e', profileId: 'p', nodeId: 'one', type: 'saved', day: 1}], day: 1};
  assert.throws(() => projectVocabulary({...args, events: [...args.events, ...args.events]}), /Duplicate event/);
  assert.throws(() => projectVocabulary({...args, nodes: []}), /unavailable vocabulary/);
  assert.throws(() => projectVocabulary({...args, events: new Array(1)}), /Sparse/);
  assert.throws(() => projectVocabulary({...args, day: -1}), /out of range/);
  assert.throws(() => projectVocabulary({...args, events: [{...args.events[0], day: 1.5}]}), /out of range/);
  assert.throws(() => parse({app: 'nabu', version: 1, cards: [card('date-missing', undefined)]}), /createdAt/);
});
