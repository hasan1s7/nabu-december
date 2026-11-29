import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../source/nabu-core.js';
import {cosineSimilarity, cosineToChord} from '../public/graph-engine.mjs';
import {createGeometry3D, createGeometrySession, exactNeighbors, GEOMETRY_3D_LIMITS}
  from '../public/graph-engine-3d.mjs';

const modelId = 'authored-3d-geometry-test-space-v1';
const node = (id, vector, language = 'en') => ({id, label: id, language, vector, modelId});
const code = value => error => error.code === value;
const almost = (a, b, tolerance = 1e-10) => assert.ok(Math.abs(a - b) <= tolerance, `${a} versus ${b}`);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function finiteGeometry(geometry) {
  assert.equal(geometry.dimensions, 3);
  assert.equal(Object.keys(geometry.positions).length, geometry.mappedIds.length);
  for (const p of Object.values(geometry.positions)) {
    assert.deepEqual(Object.keys(p), ['x', 'y', 'z']);
    assert.ok([p.x, p.y, p.z].every(Number.isFinite));
    assert.ok(Math.hypot(p.x, p.y, p.z) <= 1 + 1e-10);
  }
}
function fixture(count, dimension = 24) {
  let seed = 47027;
  const random = () => {seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296;};
  return Array.from({length: count}, (_, i) => {
    const vector = Float32Array.from({length: dimension}, () => (random() - 0.5) * 0.09);
    vector[i % Math.min(18, dimension)] += 1;
    return node(`word-${String(i).padStart(4, '0')}`, vector, LANGUAGES[i % LANGUAGES.length][0]);
  });
}
function volume(a, b, c, d) {
  const x = [b.x - a.x, b.y - a.y, b.z - a.z], y = [c.x - a.x, c.y - a.y, c.z - a.z], z = [d.x - a.x, d.y - a.y, d.z - a.z];
  return Math.abs(x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]));
}

test('genuine three-dimensional vectors produce a noncoplanar volume and recover chord geometry', () => {
  const input = [[1,1,1], [1,-1,-1], [-1,1,-1], [-1,-1,1]].map((v, i) => node(`tetra-${i}`, v));
  const geometry = createGeometry3D(input, {duplicateRadius: 0}); finiteGeometry(geometry);
  const points = input.map(item => geometry.positions[item.id]);
  assert.ok(volume(...points) > 1);
  for (let i = 0; i < input.length; i++) for (let j = i + 1; j < input.length; j++)
    almost(distance(points[i], points[j]) / geometry.stats.worldScale, cosineToChord(cosineSimilarity(input[i].vector, input[j].vector)));
  assert.ok(geometry.quality.weightedNormalizedStress < 1e-10);
  almost(geometry.quality.pcaExplainedVarianceRatio, 1);
  assert.equal(geometry.quality.sampled, false); assert.equal(geometry.quality.pairCount, 6);
});

test('a varied 3D unit sphere preserves exact chord distances without a flat-map overlay', () => {
  const input = Array.from({length: 50}, (_, i) => {
    const z = 1 - 2 * (i + 0.5) / 50, radius = Math.sqrt(1 - z * z), angle = i * Math.PI * (3 - Math.sqrt(5));
    return node(`sphere-${i}`, [radius * Math.cos(angle), radius * Math.sin(angle), z]);
  });
  const geometry = createGeometry3D(input, {duplicateRadius: 0}); finiteGeometry(geometry);
  assert.ok(geometry.quality.chordDistanceCorrelation > 0.99999999);
  assert.ok(geometry.quality.weightedNormalizedStress < 1e-8);
  assert.ok(Object.values(geometry.positions).some(point => Math.abs(point.z) > 0.5));
});

test('intrinsically planar data stays planar; geometry does not add arbitrary depth', () => {
  const input = Array.from({length: 40}, (_, i) => node(`ring-${i}`, [Math.cos(i), Math.sin(i)]));
  const geometry = createGeometry3D(input, {duplicateRadius: 0});
  for (const point of Object.values(geometry.positions)) almost(point.z, 0);
  assert.ok(geometry.quality.weightedNormalizedStress < 1e-8);
});

test('layout is deterministic under input order, displayed threshold and neighbor-count changes', () => {
  const input = fixture(180);
  const a = createGeometry3D(input, {minSimilarity: 0.95, maxNeighbors: 0});
  const b = createGeometry3D([...input].reverse(), {minSimilarity: -1, maxNeighbors: 16});
  assert.deepEqual(a.positions, b.positions); assert.deepEqual(a.quality, b.quality);
  assert.ok(Object.values(a.neighbors).every(list => list.length === 0));
  assert.ok(Object.values(b.neighbors).every(list => list.length === 16));
  assert.ok(a.edges.length <= b.edges.length);
  assert.equal(a.stats.edgeThresholdChangesGeometry, false);
});

test('all twelve registry languages share geometry; selection scopes never recompute positions', () => {
  const input = LANGUAGES.flatMap(([language], i) => [node(`water-${language}`, [1, 0, 0.01 * i], language),
    node(`book-${language}`, [0, 1, 0.01 * i], language)]);
  const session = createGeometrySession(input), before = structuredClone(session.geometry.positions);
  assert.deepEqual(new Set(input.map(item => item.language)), new Set(LANGUAGES.map(([code]) => code)));
  for (const [language] of LANGUAGES) {
    const eligibleIds = input.filter(item => item.language === language).map(item => item.id);
    const related = session.exactNeighbors('water-en', {limit: 4999, eligibleIds});
    assert.ok(related.every(item => eligibleIds.includes(item.id)));
    if (language !== 'en') assert.equal(related[0].id, `water-${language}`);
  }
  assert.deepEqual(structuredClone(session.geometry.positions), before);
});

test('each stored edge and neighbor score is an exact cosine even though candidate retrieval is approximate', () => {
  const input = fixture(110, 16), byId = new Map(input.map(item => [item.id, item]));
  const geometry = createGeometry3D(input, {minSimilarity: -1});
  for (const [id, list] of Object.entries(geometry.neighbors)) {
    assert.ok(list.length <= 16);
    for (let i = 0; i < list.length; i++) {
      const entry = list[i], expected = cosineSimilarity(byId.get(id).vector, byId.get(entry.id).vector);
      almost(entry.similarity, expected); almost(entry.chordDistance, cosineToChord(expected));
      if (i) assert.ok(list[i - 1].similarity >= entry.similarity);
    }
  }
  assert.ok(geometry.edges.length <= input.length * 6);
  for (const edge of geometry.edges) almost(edge.similarity, cosineSimilarity(byId.get(edge.source).vector, byId.get(edge.target).vector));
  assert.match(geometry.stats.neighborRanking, /candidates/);
  assert.match(geometry.quality.interpretation, /approximate/);
});

test('selected neighbors exhaustively rank every available vector and preserve deterministic ties', () => {
  const input = [node('selected', [1, 0]), node('z-tie', [2, 0]), node('a-tie', [3, 0]),
    node('__proto__', [0, 1]), node('opposite', [-1, 0]), node('pending', null)];
  const session = createGeometrySession(input);
  assert.deepEqual(session.exactNeighbors('selected', {limit: 4999}).map(item => item.id), ['a-tie', 'z-tie', '__proto__', 'opposite']);
  assert.deepEqual(session.exactNeighbors('pending', {limit: 4999}), []);
  assert.deepEqual(session.exactNeighbors('selected', {limit: 0}), []);
  assert.deepEqual(exactNeighbors(input, 'selected', {limit: 2}).map(item => item.id), ['a-tie', 'z-tie']);
  assert.throws(() => session.exactNeighbors('unknown'), code('UNKNOWN_NODE'));
  assert.throws(() => session.exactNeighbors('selected', {limit: 5000}), code('INVALID_NEIGHBOR_COUNT'));
  assert.throws(() => session.exactNeighbors('selected', {eligibleIds: 'private-context'}), code('INVALID_NEIGHBOR_SCOPE'));
});

test('empty, singleton and missing-vector snapshots have bounded explicit behavior', () => {
  const empty = createGeometry3D([], {modelId}); finiteGeometry(empty);
  assert.deepEqual(empty.mappedIds, []); assert.equal(empty.quality.pairCount, 0);
  const singleton = createGeometry3D([node('one', [1, 0, 0]), node('pending', null)]); finiteGeometry(singleton);
  assert.deepEqual(singleton.positions.one, {x: 0, y: 0, z: 0});
  assert.deepEqual(singleton.unmappedIds, ['pending']); assert.equal(Object.hasOwn(singleton.positions, 'pending'), false);
  const unmapped = createGeometry3D([node('pending', null)]); assert.deepEqual(unmapped.mappedIds, []);
});

test('identical embeddings stay colocated semantically, with only a bounded optional display offset', () => {
  const input = [node('arabic', [1, 0, 0], 'ar'), node('english', [5, 0, 0]), node('other', [0, 1, 0])];
  const exact = createGeometry3D(input, {duplicateRadius: 0}), spread = createGeometry3D(input);
  assert.deepEqual(exact.positions.arabic, exact.positions.english);
  for (const id of ['arabic', 'english']) assert.ok(distance(exact.positions[id], spread.positions[id]) <= 0.006 + 1e-10);
  assert.ok(distance(spread.positions.arabic, spread.positions.english) > 0);
  assert.deepEqual(exact.neighbors, spread.neighbors); assert.deepEqual(exact.quality, spread.quality);
  assert.equal(spread.stats.qualityBeforeDuplicateOffsets, true);
  const same = createGeometry3D(Array.from({length: 80}, (_, i) => node(`duplicate-${i}`, [1, 0, 0])));
  for (const point of Object.values(same.positions)) assert.ok(Math.hypot(point.x, point.y, point.z) <= 0.006 + 1e-10);
  assert.equal(same.quality.pcaExplainedVarianceRatio, null); assert.equal(same.stats.constraintCount, 0);
});

test('sparse optimization reduces its actual chord objective and reports remaining distortion', () => {
  const geometry = createGeometry3D(fixture(240, 32)); finiteGeometry(geometry);
  assert.ok(geometry.stats.initialSparseStress > 0);
  assert.ok(geometry.stats.finalSparseStress <= geometry.stats.initialSparseStress + 1e-9);
  assert.ok(geometry.stats.regularizedCandidateObjective <= geometry.stats.initialSparseStress + 1e-9);
  assert.ok(geometry.quality.chordDistanceCorrelation >= geometry.quality.initialPcaChordDistanceCorrelation - 0.03 - 1e-10);
  assert.ok(geometry.quality.approximateTop6ToSampledPairDistanceRatio <= geometry.quality.initialPcaApproximateTop6ToSampledPairDistanceRatio * 1.05 + 1e-10);
  assert.ok(geometry.quality.weightedNormalizedStress > 0);
  assert.ok(geometry.quality.pcaExplainedVarianceRatio > 0 && geometry.quality.pcaExplainedVarianceRatio < 1);
  assert.equal(geometry.quality.sampled, true); assert.equal(geometry.quality.pairCount, 8192);
});

test('common-space model aliases cannot hide a foreign declaration, including on missing vectors', () => {
  for (const vector of [[1, 0], null]) {
    const input = [{...node('mixed', vector), embeddingModelId: modelId, modelId: 'foreign-model'}];
    assert.throws(() => createGeometry3D(input, {modelId}), code('MODEL_MISMATCH'));
    assert.throws(() => exactNeighbors(input, 'mixed', {modelId}), code('MODEL_MISMATCH'));
  }
  assert.throws(() => createGeometry3D([{id: 'missing-model', vector: [1, 0]}]), code('MISSING_MODEL_ID'));
  assert.throws(() => createGeometry3D([node('a', [1]), node('b', [1, 0])]), code('DIMENSION_MISMATCH'));
  const good = createGeometry3D([{...node('same', [1, 0]), embeddingModelId: modelId}]);
  assert.equal(good.stats.modelId, modelId);
});

test('invalid vectors, sparse nodes, duplicate identities and invalid controls reject explicitly', () => {
  for (const vector of [[], [NaN], [Infinity], ['1'], new Array(2), new DataView(new ArrayBuffer(16))])
    assert.throws(() => createGeometry3D([node('bad', vector)]), code('INVALID_VECTOR'));
  assert.throws(() => createGeometry3D([node('zero', [0, 0])]), code('ZERO_VECTOR'));
  assert.throws(() => createGeometry3D(new Array(2)), code('INVALID_NODE'));
  assert.throws(() => createGeometry3D([node('same', [1]), node('same', [1])]), code('DUPLICATE_NODE_ID'));
  for (const options of [{iterations: -1}, {iterations: 101}, {duplicateRadius: NaN}, {duplicateRadius: 0.1}])
    assert.throws(() => createGeometry3D([], options), code('INVALID_LAYOUT'));
  assert.throws(() => createGeometry3D([], {maxNeighbors: 17}), code('INVALID_NEIGHBOR_COUNT'));
  assert.throws(() => createGeometry3D([], {minSimilarity: 2}), code('INVALID_THRESHOLD'));
});

test('extreme finite magnitudes normalize safely and the retained session owns a stable vector copy', () => {
  const input = [node('a', [1e300, 1e300]), node('b', [1e-300, 1e-300]), node('c', [-1, 0])];
  const session = createGeometrySession(input), before = session.exactNeighbors('a', {limit: 4999});
  almost(before[0].similarity, 1);
  input[1].vector[0] = -1; input[1].vector[1] = 0; input[1].modelId = 'changed-after-snapshot';
  assert.deepEqual(session.exactNeighbors('a', {limit: 4999}), before);
  finiteGeometry(session.geometry);
});

test('read-only layout does not alter original arrays, node metadata, or supplied vectors', () => {
  const input = Array.from({length: 10}, (_, i) => Object.freeze(node(`immutable-${i}`, Object.freeze([Math.cos(i), Math.sin(i), 0.2]))));
  Object.freeze(input);
  const before = JSON.stringify(input); createGeometry3D(input); assert.equal(JSON.stringify(input), before);
});

test('node and vector-component budgets reject explicitly without silent truncation', () => {
  assert.equal(GEOMETRY_3D_LIMITS.maxNodes, 5000);
  assert.throws(() => createGeometry3D(Array.from({length: 5001}, (_, i) => node(`n-${i}`, null))), code('INVALID_NODES'));
  const wide = Array(4096).fill(0); wide[0] = 1;
  assert.throws(() => createGeometry3D(Array.from({length: 550}, (_, i) => node(`wide-${i}`, wide))), code('VECTOR_BUDGET'));
});

test('5,000 by 384 vectors use bounded storage/work and support all 4,999 exact selected neighbors', t => {
  const input = fixture(5000, 384), start = performance.now(), session = createGeometrySession(input), geometry = session.geometry;
  const elapsedMs = performance.now() - start; finiteGeometry(geometry);
  assert.equal(geometry.mappedIds.length, 5000); assert.equal(geometry.unmappedIds.length, 0);
  assert.equal(geometry.stats.fullPairwiseMatrix, false);
  assert.equal(geometry.stats.workingMatrixBytes, 5000 * 384 * 8);
  assert.equal(Object.values(geometry.neighbors).reduce((sum, values) => sum + values.length, 0), 5000 * 16);
  assert.ok(geometry.edges.length <= 5000 * 6); assert.ok(geometry.stats.constraintCount <= 5000 * 22);
  assert.ok(geometry.stats.dotProducts <= 5000 * 1600 + 16384);
  assert.ok(geometry.stats.forestSplitProducts <= 5000 * 16 * 8);
  assert.equal(geometry.quality.pairCount, 8192); assert.equal(geometry.quality.totalPossiblePairCount, 5000 * 4999 / 2);
  const selectionStart = performance.now(), selected = session.exactNeighbors(input[0].id, {limit: 4999});
  const selectionMs = performance.now() - selectionStart;
  assert.equal(selected.length, 4999); assert.equal(new Set(selected.map(item => item.id)).size, 4999);
  assert.ok(selected.every(item => item.id !== input[0].id));
  for (let i = 1; i < selected.length; i++) assert.ok(selected[i - 1].similarity >= selected[i].similarity);
  const lookup = new Map(input.map(item => [item.id, item]));
  for (const index of [0, 1, 15, 127, 888, 2500, 4998])
    almost(selected[index].similarity, cosineSimilarity(input[0].vector, lookup.get(selected[index].id).vector));
  t.diagnostic(JSON.stringify({fixture: 'authored, not pretrained vectors', elapsedMs, selectionMs,
    dotProducts: geometry.stats.dotProducts, neighborEntries: geometry.stats.neighborEntries,
    constraints: geometry.stats.constraintCount, workingMatrixBytes: geometry.stats.workingMatrixBytes,
    pcaMs: geometry.stats.pcaMs, graphMs: geometry.stats.graphMs, relaxationMs: geometry.stats.relaxationMs,
    quality: geometry.quality}));
});

test('worker preserves layout/query identities, serves exact selection, and drops prior state after replacement failure', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'self'), messages = [];
  Object.defineProperty(globalThis, 'self', {configurable: true, value: {postMessage: message => messages.push(structuredClone(message))}});
  try {
    await import('../public/layout-worker.mjs?geometry-unit-test');
    const send = data => {globalThis.self.onmessage({data}); return messages.at(-1);};
    const input = [node('a', [1, 0, 0]), node('b', [0.9, 0.1, 0]), node('c', [0, 0, 1])];
    const layout = send({type: 'layout', requestId: 7, nodes: input, modelId});
    assert.equal(layout.type, 'layout'); assert.equal(layout.requestId, 7); assert.equal(layout.dimensions, 3); finiteGeometry(layout);
    const exact = send({type: 'neighbors', requestId: 7, queryId: 14, nodeId: 'a', limit: 4999});
    assert.equal(exact.exact, true); assert.equal(exact.queryId, 14); assert.equal(exact.nodeId, 'a');
    assert.deepEqual(exact.neighbors, exactNeighbors(input, 'a', {limit: 4999}));
    const stale = send({type: 'neighbors', requestId: 6, queryId: 15, nodeId: 'a', limit: 4999});
    assert.deepEqual({type: stale.type, requestId: stale.requestId, queryId: stale.queryId, nodeId: stale.nodeId, code: stale.error.code},
      {type: 'neighbors', requestId: 6, queryId: 15, nodeId: 'a', code: 'STALE_LAYOUT'});
    const invalid = send({type: 'layout', requestId: 8, nodes: [node('bad', [0, 0])], modelId});
    assert.equal(invalid.error.code, 'ZERO_VECTOR');
    assert.equal(send({type: 'neighbors', requestId: 7, queryId: 16, nodeId: 'a'}).error.code, 'STALE_LAYOUT');
    send({type: 'layout', requestId: 9, nodes: input, modelId});
    assert.equal(send({type: 'clear', requestId: 9}).type, 'cleared');
    assert.equal(send({type: 'neighbors', requestId: 9, queryId: 17, nodeId: 'a'}).error.code, 'STALE_LAYOUT');
    assert.equal(send(null).error.code, 'INVALID_NODES');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'self', previous); else delete globalThis.self;
  }
});
