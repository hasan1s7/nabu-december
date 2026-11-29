/**
 * Nabu vocabulary geometry. Dependency-free and deterministic.
 *
 * Cosine is measured in one explicitly named embedding space. The 2D map is a
 * weighted stress projection of normalized-vector chord distance, not an exact
 * representation of every high-dimensional relationship. A final small collision
 * pass keeps identical/near-identical vectors individually selectable.
 */
export const SUPPORTED_LANGUAGES = Object.freeze(['en','ar','zh-CN','fr','ru','es','de','it','ja','ko','pt','tr']);
export const ENGINE_VERSION = 'nabu-cosine-stress-v1';
const MAX_NODES = 600;
const MAX_DIMENSION = 4096;
const EPSILON = 1e-12;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };
const exactId = (value, name) => {
  if (typeof value !== 'string' || !value || value.length > 256 || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) {
    fail('INVALID_ID', `${name} must be a nonempty bounded identifier.`);
  }
  return value;
};
const compareIds = (a, b) => a < b ? -1 : a > b ? 1 : 0;

/** Stable norm calculation avoids overflow and underflow for finite vectors. */
export function normalizeVector(vector) {
  if ((!Array.isArray(vector) && !(ArrayBuffer.isView(vector) && !(vector instanceof DataView)))
      || !vector.length || vector.length > MAX_DIMENSION) {
    fail('INVALID_VECTOR', `Expected a numeric vector with 1–${MAX_DIMENSION} dimensions.`);
  }
  let largest = 0;
  for (let i = 0; i < vector.length; i++) {
    if (!Object.hasOwn(vector, i) || typeof vector[i] !== 'number' || !Number.isFinite(vector[i])) fail('INVALID_VECTOR', 'Every embedding component must be an explicit finite number.');
    largest = Math.max(largest, Math.abs(vector[i]));
  }
  if (largest === 0) fail('ZERO_VECTOR', 'A zero vector has no cosine direction.');
  let squares = 0;
  for (const component of vector) squares += (component / largest) ** 2;
  const scaledNorm = Math.sqrt(squares);
  return Array.from(vector, component => (component / largest) / scaledNorm);
}

function dot(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i] * b[i];
  return clamp(total, -1, 1);
}

export function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) fail('DIMENSION_MISMATCH', 'Cosine requires vectors with equal dimensions.');
  return dot(normalizeVector(a), normalizeVector(b));
}

export function cosineToChord(similarity) {
  if (typeof similarity !== 'number' || !Number.isFinite(similarity) || similarity < -1 || similarity > 1) fail('INVALID_SIMILARITY', 'Cosine similarity must be between −1 and 1.');
  return Math.sqrt(Math.max(0, 2 - 2 * similarity));
}

function prepareNodes(input, {modelId = null, maxNodes = MAX_NODES} = {}) {
  if (!Array.isArray(input) || input.length > maxNodes || input.length > MAX_NODES) fail('INVALID_NODES', `Provide at most ${Math.min(maxNodes, MAX_NODES)} nodes.`);
  const seen = new Set(), nodes = [], unmapped = [], declaredModels = new Set();
  if (modelId !== null) declaredModels.add(exactId(modelId, 'modelId'));
  let dimension = null;
  for (let index = 0; index < input.length; index++) {
    const node = input[index];
    if (!plain(node)) fail('INVALID_NODE', 'Each node must be a plain object.');
    const id = exactId(node.id, 'node.id');
    if (seen.has(id)) fail('DUPLICATE_NODE_ID', `Duplicate node id: ${id}`);
    seen.add(id);
    // Neither alias may conceal a contradictory model declaration.
    for (const field of ['embeddingModelId', 'modelId']) {
      if (node[field] != null) declaredModels.add(exactId(node[field], `node.${field}`));
    }
    if (node.vector === null || node.vector === undefined) {
      unmapped.push({...node, reason: 'embedding-missing'});
      continue;
    }
    const unitVector = normalizeVector(node.vector);
    if (dimension === null) dimension = unitVector.length;
    else if (dimension !== unitVector.length) fail('DIMENSION_MISMATCH', 'A graph cannot mix embedding dimensions.');
    nodes.push({...node, vector: Array.from(node.vector), unitVector});
  }
  if (declaredModels.size > 1) fail('MODEL_MISMATCH', 'Vectors from different embedding spaces cannot share cosine geometry.');
  if (nodes.length && declaredModels.size !== 1) fail('MISSING_MODEL_ID', 'Name the common embedding model or authored feature space explicitly.');
  const resolvedModelId = declaredModels.size ? [...declaredModels][0] : null;
  return {nodes: nodes.map(node => ({...node, embeddingModelId: resolvedModelId})), unmapped, dimension, modelId: resolvedModelId};
}

/** Validate an import; vocabulary entries without vectors remain explicitly unmapped. */
export function validateGraphPayload(payload, {supportedLanguages = SUPPORTED_LANGUAGES, maxNodes = MAX_NODES} = {}) {
  if (!plain(payload) || payload.schemaVersion !== 1 || !plain(payload.embeddingModel)) fail('INVALID_PAYLOAD', 'Expected schemaVersion 1 and an embeddingModel object.');
  const modelId = exactId(payload.embeddingModel.id, 'embeddingModel.id');
  const dimension = payload.embeddingModel.dimension;
  if (!Number.isSafeInteger(dimension) || dimension < 1 || dimension > MAX_DIMENSION) fail('INVALID_DIMENSION', 'Invalid embedding model dimension.');
  const prepared = prepareNodes(payload.nodes, {modelId, maxNodes});
  if (prepared.dimension !== null && prepared.dimension !== dimension) fail('DIMENSION_MISMATCH', 'Vector dimensions do not match embeddingModel.dimension.');
  for (const node of [...prepared.nodes, ...prepared.unmapped]) {
    if (!supportedLanguages.includes(node.language)) fail('UNSUPPORTED_LANGUAGE', `Unsupported language: ${String(node.language)}`);
    if (typeof node.label !== 'string' || !node.label || node.label.length > 512) fail('INVALID_LABEL', 'Every node needs a bounded display label.');
    if (node.addedAt !== undefined && (!Number.isFinite(node.addedAt) || node.addedAt < 0)) fail('INVALID_TIMESTAMP', 'addedAt must be a nonnegative epoch millisecond timestamp.');
  }
  return {
    schemaVersion: 1,
    embeddingModel: {...payload.embeddingModel, id: modelId, dimension},
    nodes: [...prepared.nodes.map(({unitVector, ...node}) => node), ...prepared.unmapped.map(({reason, ...node}) => node)],
    mappedCount: prepared.nodes.length, unmappedCount: prepared.unmapped.length,
  };
}

/**
 * Symmetrized k-nearest-neighbor graph, additionally filtered by exact cosine.
 * k limits each node's nominations; the union can give an endpoint degree > k.
 */
export function buildSimilarityGraph(input, {minSimilarity = 0.5, maxNeighbors = 6, modelId = null} = {}) {
  if (!Number.isFinite(minSimilarity) || minSimilarity < -1 || minSimilarity > 1) fail('INVALID_THRESHOLD', 'minSimilarity must be between −1 and 1.');
  if (!Number.isSafeInteger(maxNeighbors) || maxNeighbors < 0) fail('INVALID_NEIGHBOR_COUNT', 'maxNeighbors must be a nonnegative safe integer.');
  const prepared = prepareNodes(input, {modelId});
  const nodes = [...prepared.nodes].sort((a, b) => compareIds(a.id, b.id));
  const effectiveK = Math.min(maxNeighbors, Math.max(0, nodes.length - 1));
  const neighbors = Object.create(null), nominations = new Map();
  for (const node of nodes) neighbors[node.id] = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const similarity = dot(nodes[i].unitVector, nodes[j].unitVector);
    const chordDistance = cosineToChord(similarity);
    neighbors[nodes[i].id].push({id: nodes[j].id, similarity, chordDistance});
    neighbors[nodes[j].id].push({id: nodes[i].id, similarity, chordDistance});
  }
  for (const node of nodes) {
    neighbors[node.id].sort((a, b) => b.similarity - a.similarity || compareIds(a.id, b.id));
    for (const neighbor of neighbors[node.id].filter(value => value.similarity >= minSimilarity).slice(0, effectiveK)) {
      const pair = [node.id, neighbor.id].sort(compareIds), key = JSON.stringify(pair);
      if (!nominations.has(key)) nominations.set(key, {source: pair[0], target: pair[1], similarity: neighbor.similarity, chordDistance: neighbor.chordDistance});
    }
  }
  return {...prepared, nodes, edges: [...nominations.values()].sort((a, b) => b.similarity - a.similarity || compareIds(a.source, b.source) || compareIds(a.target, b.target)),
    neighbors, minSimilarity, maxNeighbors: effectiveK, requestedMaxNeighbors: maxNeighbors, edgePolicy: 'union-of-top-k-above-threshold', engineVersion: ENGINE_VERSION};
}

function seededNumber(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

function matrix(input) {
  const n = input.length;
  const similarities = new Float64Array(n * n), distances = new Float64Array(n * n), weights = new Float64Array(n * n), sums = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    similarities[i * n + i] = 1;
    for (let j = i + 1; j < n; j++) {
      const similarity = dot(input[i].unitVector, input[j].unitVector), distance = cosineToChord(similarity);
      // Near neighbors receive stronger geometric pressure. The finite floor
      // prevents identical vectors from producing infinite weights.
      const weight = 1 / (0.055 + distance * distance);
      similarities[i * n + j] = similarities[j * n + i] = similarity;
      distances[i * n + j] = distances[j * n + i] = distance;
      weights[i * n + j] = weights[j * n + i] = weight;
      sums[i] += weight; sums[j] += weight;
    }
  }
  return {similarities, distances, weights, sums};
}

function principalCoordinates(nodes, similarities) {
  const n = nodes.length;
  if (n === 0) return [];
  if (n === 1) return [[0, 0]];
  const rowMeans = new Float64Array(n); let mean = 0;
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) rowMeans[i] += similarities[i * n + j] / n; mean += rowMeans[i] / n; }
  const gram = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) gram[i * n + j] = similarities[i * n + j] - rowMeans[i] - rowMeans[j] + mean;
  const axes = [], values = [];
  for (let axis = 0; axis < 2; axis++) {
    let v = Float64Array.from(nodes, node => seededNumber(`${axis}:${node.id}`) - 0.5);
    let eigenvalue = 0;
    for (let iteration = 0; iteration < 45; iteration++) {
      const next = new Float64Array(n);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) next[i] += gram[i * n + j] * v[j];
      for (const previous of axes) {
        let projection = 0;
        for (let i = 0; i < n; i++) projection += next[i] * previous[i];
        for (let i = 0; i < n; i++) next[i] -= projection * previous[i];
      }
      const norm = Math.hypot(...next);
      if (norm < EPSILON) { v.fill(0); eigenvalue = 0; break; }
      v = Float64Array.from(next, value => value / norm);
      eigenvalue = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) eigenvalue += v[i] * gram[i * n + j] * v[j];
    }
    const first = Array.from(v).find(value => Math.abs(value) > 1e-9);
    if (first < 0) for (let i = 0; i < n; i++) v[i] *= -1;
    axes.push(v); values.push(Math.sqrt(Math.max(0, eigenvalue)));
  }
  return nodes.map((node, i) => [axes[0][i] * values[0] + 0.0001 * (seededNumber(`x:${node.id}`) - 0.5), axes[1][i] * values[1] + 0.0001 * (seededNumber(`y:${node.id}`) - 0.5)]);
}

function priorAt(prior, id) {
  const item = prior instanceof Map ? prior.get(id) : prior && Object.hasOwn(prior, id) ? prior[id] : null;
  return item && Number.isFinite(item.x) && Number.isFinite(item.y) ? [item.x, item.y] : null;
}

/** Align orientation, including reflection, without changing cosine distances. */
function alignToPrevious(points, nodes, previousPositions) {
  const shared = nodes.map((node, index) => ({index, previous: priorAt(previousPositions, node.id)})).filter(item => item.previous);
  if (shared.length < 2) return points;
  const currentMean = [0, 0], priorMean = [0, 0];
  for (const item of shared) for (let axis = 0; axis < 2; axis++) { currentMean[axis] += points[item.index][axis] / shared.length; priorMean[axis] += item.previous[axis] / shared.length; }
  let best = null;
  for (const reflection of [1, -1]) {
    let cosineTerm = 0, sineTerm = 0;
    for (const item of shared) {
      const x = reflection * (points[item.index][0] - currentMean[0]), y = points[item.index][1] - currentMean[1];
      const px = item.previous[0] - priorMean[0], py = item.previous[1] - priorMean[1];
      cosineTerm += x * px + y * py; sineTerm += x * py - y * px;
    }
    const angle = Math.atan2(sineTerm, cosineTerm), c = Math.cos(angle), s = Math.sin(angle);
    const aligned = points.map(point => { const x = reflection * (point[0] - currentMean[0]), y = point[1] - currentMean[1]; return [c * x - s * y, s * x + c * y]; });
    let numerator = 0, denominator = 0;
    for (const item of shared) { const p = aligned[item.index]; numerator += p[0] * (item.previous[0] - priorMean[0]) + p[1] * (item.previous[1] - priorMean[1]); denominator += p[0] ** 2 + p[1] ** 2; }
    const scale = denominator > EPSILON ? numerator / denominator : 0;
    let error = 0;
    for (const item of shared) { const p = aligned[item.index]; error += (scale * p[0] - (item.previous[0] - priorMean[0])) ** 2 + (scale * p[1] - (item.previous[1] - priorMean[1])) ** 2; }
    if (!best || error < best.error) best = {points: aligned, error};
  }
  return best.points;
}

function center(points) {
  if (!points.length) return;
  const mean = [0, 0]; for (const point of points) { mean[0] += point[0] / points.length; mean[1] += point[1] / points.length; }
  for (const point of points) { point[0] -= mean[0]; point[1] -= mean[1]; }
}

function relax(points, nodes, geometry, iterations) {
  const n = points.length;
  for (let iteration = 0; iteration < iterations; iteration++) {
    const fx = new Float64Array(n), fy = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = points[i][0] - points[j][0], dy = points[i][1] - points[j][1];
      let length = Math.hypot(dx, dy);
      const target = geometry.distances[i * n + j], weight = geometry.weights[i * n + j];
      if (length < EPSILON) {
        if (target < EPSILON) continue;
        const angle = seededNumber(`${nodes[i].id}\u0000${nodes[j].id}`) * 2 * Math.PI;
        dx = 1e-6 * Math.cos(angle); dy = 1e-6 * Math.sin(angle); length = 1e-6;
      }
      const correction = weight * (length - target) / length;
      fx[i] -= correction * dx; fy[i] -= correction * dy;
      fx[j] += correction * dx; fy[j] += correction * dy;
    }
    let movement = 0;
    for (let i = 0; i < n; i++) {
      const denominator = Math.max(EPSILON, geometry.sums[i]);
      const dx = 0.76 * fx[i] / denominator, dy = 0.76 * fy[i] / denominator;
      points[i][0] += dx; points[i][1] += dy; movement += dx * dx + dy * dy;
    }
    center(points);
    if (iteration > 15 && movement < 1e-13) return iteration + 1;
  }
  return iterations;
}

function projectPixels(points, nodes, {width, height, padding, anchorId}) {
  if (!points.length) return [];
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  let cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const anchorIndex = nodes.findIndex(node => node.id === anchorId);
  if (anchorIndex >= 0) [cx, cy] = points[anchorIndex];
  let halfX = Math.max(...xs.map(x => Math.abs(x - cx)), 0.15), halfY = Math.max(...ys.map(y => Math.abs(y - cy)), 0.15);
  const scale = Math.min((width / 2 - padding) / halfX, (height / 2 - padding) / halfY);
  return points.map(([x, y]) => ({x: width / 2 + (x - cx) * scale, y: height / 2 + (y - cy) * scale}));
}

function separateCollisions(points, nodes, {width, height, padding, collisionRadius, anchorId}) {
  if (collisionRadius <= 0) return;
  const minimum = 2 * collisionRadius;
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
      let dx = points[j].x - points[i].x, dy = points[j].y - points[i].y, length = Math.hypot(dx, dy);
      if (length >= minimum) continue;
      changed = true;
      if (length < 1e-6) { const angle = seededNumber(`${nodes[i].id}:${nodes[j].id}`) * 2 * Math.PI; dx = Math.cos(angle); dy = Math.sin(angle); length = 1; }
      const displacement = (minimum - Math.min(length, minimum)) / 2 + 0.05;
      const sx = dx / length * displacement, sy = dy / length * displacement;
      const anchoredI = nodes[i].id === anchorId, anchoredJ = nodes[j].id === anchorId;
      if (!anchoredI) { points[i].x -= sx * (anchoredJ ? 2 : 1); points[i].y -= sy * (anchoredJ ? 2 : 1); }
      if (!anchoredJ) { points[j].x += sx * (anchoredI ? 2 : 1); points[j].y += sy * (anchoredI ? 2 : 1); }
    }
    for (const point of points) { point.x = clamp(point.x, padding, width - padding); point.y = clamp(point.y, padding, height - padding); }
    if (!changed) break;
  }
}

function correlation(pairs, aKey, bKey) {
  if (pairs.length < 2) return null;
  let a = 0, b = 0;
  for (const pair of pairs) { a += pair[aKey] / pairs.length; b += pair[bKey] / pairs.length; }
  let aa = 0, bb = 0, ab = 0;
  for (const pair of pairs) { const x = pair[aKey] - a, y = pair[bKey] - b; aa += x * x; bb += y * y; ab += x * y; }
  return aa < EPSILON || bb < EPSILON ? null : clamp(ab / Math.sqrt(aa * bb), -1, 1);
}

function qualityMetrics(points, geometry) {
  const n = points.length, pairs = [];
  let scaleNumerator = 0, scaleDenominator = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const pair = {cosine: geometry.similarities[i * n + j], target: geometry.distances[i * n + j], weight: geometry.weights[i * n + j], pixels: Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)};
    pairs.push(pair); scaleNumerator += pair.weight * pair.pixels * pair.target; scaleDenominator += pair.weight * pair.pixels ** 2;
  }
  const scale = scaleDenominator > EPSILON ? scaleNumerator / scaleDenominator : 0;
  let error = 0, targetSquared = 0;
  for (const pair of pairs) { error += pair.weight * (scale * pair.pixels - pair.target) ** 2; targetSquared += pair.weight * pair.target ** 2; }
  const near = pairs.filter(pair => pair.cosine >= 0.85), far = pairs.filter(pair => pair.cosine <= 0.3);
  const mean = input => input.length ? input.reduce((sum, pair) => sum + pair.pixels, 0) / input.length : null;
  const nearMean = mean(near), farMean = mean(far);
  return {
    pairCount: pairs.length,
    weightedNormalizedStress: targetSquared > EPSILON ? Math.sqrt(error / targetSquared) : 0,
    cosineDistanceCorrelation: correlation(pairs, 'cosine', 'pixels'),
    chordDistanceCorrelation: correlation(pairs, 'target', 'pixels'),
    nearPairCount: near.length, farPairCount: far.length,
    nearPairMeanPixels: nearMean, farPairMeanPixels: farMean,
    nearFarDistanceRatio: nearMean !== null && farMean > EPSILON ? nearMean / farMean : null,
    interpretation: '2D approximation; exact cosine values and neighbor ranking remain authoritative.',
  };
}

/**
 * Complete-pair cosine geometry is independent of the displayed edge threshold.
 * previousPositions aligns orientation/reflection; it does not pin old nodes or
 * promise a zero-motion incremental embedding. The host can animate interpolation.
 */
export function layoutGraph(input, edges = [], {
  width = 1000, height = 720, padding = 48, iterations = 70,
  previousPositions = null, anchorId = null, collisionRadius = 1, modelId = null,
} = {}) {
  for (const [name, value] of Object.entries({width, height, padding, collisionRadius})) if (!Number.isFinite(value) || value < 0) fail('INVALID_LAYOUT', `${name} must be a finite nonnegative number.`);
  if (width <= 2 * padding || height <= 2 * padding) fail('INVALID_LAYOUT', 'Layout must have a positive drawing area.');
  if (!Number.isSafeInteger(iterations) || iterations < 0 || iterations > 200) fail('INVALID_LAYOUT', 'iterations must be an integer from 0 to 200.');
  if (!Array.isArray(edges)) fail('INVALID_EDGES', 'edges must be an array.');
  // buildSimilarityGraph stamps its declared shared model onto every node.
  // Raw-node callers must name that space here or on their nodes.
  const prepared = prepareNodes(input, {modelId});
  const nodes = [...prepared.nodes].sort((a, b) => compareIds(a.id, b.id));
  const ids = new Set(nodes.map(node => node.id));
  for (const edge of edges) if (!edge || !ids.has(edge.source) || !ids.has(edge.target)) fail('INVALID_EDGES', 'Every displayed edge must reference a mapped node.');
  const geometry = matrix(nodes);
  let natural = principalCoordinates(nodes, geometry.similarities);
  const usedIterations = relax(natural, nodes, geometry, iterations);
  natural = alignToPrevious(natural, nodes, previousPositions);
  const pixels = projectPixels(natural, nodes, {width, height, padding, anchorId});
  separateCollisions(pixels, nodes, {width, height, padding, collisionRadius, anchorId});
  const positions = Object.create(null);
  for (let i = 0; i < nodes.length; i++) positions[nodes[i].id] = {...pixels[i]};
  return {
    positions,
    nodes: nodes.map((node, i) => ({...node, ...pixels[i]})),
    unmapped: prepared.unmapped,
    quality: qualityMetrics(pixels, geometry),
    stats: {engineVersion: ENGINE_VERSION, nodeCount: nodes.length, iterations: usedIterations,
      distance: 'sqrt(2 - 2*cosine)', collisionRadius, layoutApproximation: true,
      priorOrientationAligned: Boolean(previousPositions), edgeThresholdChangesGeometry: false},
  };
}
