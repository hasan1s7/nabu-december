/** Deterministic, bounded 3D approximation of normalized-vector chord distance.
 * Sampled matrix-free PCA initializes a sparse semantic/landmark stress fit.
 * A bounded random-projection forest and neighbor refinement find candidates.
 * Candidate neighborhoods are approximate; selected queries rank every vector.
 * No n-by-n matrix or complete per-node neighbor catalog is retained.
 */
export const ENGINE_VERSION_3D = 'nabu-cosine-pca-sparse-3d-v1';
export const GEOMETRY_3D_LIMITS = Object.freeze({maxNodes: 5000, maxDimension: 4096,
  maxVectorComponents: 2_100_000, maxLayoutNeighbors: 16, maxSelectedNeighbors: 4999});
const EPS = 1e-12, RANK = 8, CANDIDATES = 768, SEMANTIC_NEIGHBORS = 6, LANDMARKS = 16;
const TREE_COUNT = 16, LEAF_SIZE = 48, REFINEMENT_PASSES = 3, REFINEMENT_LIMIT = 272;
const PCA_TETHER_STRENGTH = 2;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const fail = (code, message) => {throw Object.assign(new Error(message), {code});};
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
function identifier(value) {
  if (typeof value !== 'string' || !value || value.length > 256 || value.trim() !== value
      || /[\u0000-\u001f\u007f]/u.test(value)) fail('INVALID_ID', 'A bounded, exact node or model identifier is required.');
  return value;
}
function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
const random = value => {value ^= value << 13; value ^= value >>> 17; value ^= value << 5; return value >>> 0;};

function prepare(input, modelId) {
  if (!Array.isArray(input) || input.length > GEOMETRY_3D_LIMITS.maxNodes)
    fail('INVALID_NODES', 'The 3D view supports at most 5,000 vocabulary nodes.');
  const seen = new Set(), models = new Set(), mapped = [], unmappedIds = [];
  if (modelId != null) models.add(identifier(modelId));
  let dimension = 0;
  for (let i = 0; i < input.length; i++) {
    const node = input[i];
    if (!Object.hasOwn(input, i) || !plain(node)) fail('INVALID_NODE', 'Each vocabulary node must be an explicit plain object.');
    const id = identifier(node.id);
    if (seen.has(id)) fail('DUPLICATE_NODE_ID', 'Duplicate vocabulary identities cannot share a layout.');
    seen.add(id);
    for (const alias of ['modelId', 'embeddingModelId']) if (node[alias] != null) models.add(identifier(node[alias]));
    if (node.vector == null) {unmappedIds.push(id); continue;}
    const vector = node.vector;
    if ((!Array.isArray(vector) && !(ArrayBuffer.isView(vector) && !(vector instanceof DataView)))
        || vector.length < 1 || vector.length > GEOMETRY_3D_LIMITS.maxDimension)
      fail('INVALID_VECTOR', 'Vectors must have between 1 and 4,096 finite numeric components.');
    if (dimension && vector.length !== dimension) fail('DIMENSION_MISMATCH', 'A 3D map cannot mix embedding dimensions.');
    dimension = vector.length; mapped.push({id, vector});
  }
  if (models.size > 1) fail('MODEL_MISMATCH', 'All vectors and both model aliases must name one common embedding space.');
  if (mapped.length && models.size !== 1) fail('MISSING_MODEL_ID', 'Name the common embedding model explicitly.');
  if (mapped.length * dimension > GEOMETRY_3D_LIMITS.maxVectorComponents)
    fail('VECTOR_BUDGET', 'This layout supports at most 2.1 million vector components; the source vocabulary is retained.');
  mapped.sort((a, b) => compare(a.id, b.id)); unmappedIds.sort(compare);
  const ids = mapped.map(node => node.id), matrix = new Float64Array(mapped.length * dimension);
  for (let i = 0; i < mapped.length; i++) {
    const vector = mapped[i].vector; let largest = 0;
    for (let d = 0; d < dimension; d++) {
      if (!Object.hasOwn(vector, d) || typeof vector[d] !== 'number' || !Number.isFinite(vector[d]))
        fail('INVALID_VECTOR', 'Every embedding component must be an explicit finite number.');
      largest = Math.max(largest, Math.abs(vector[d]));
    }
    if (!largest) fail('ZERO_VECTOR', 'A zero vector has no cosine direction.');
    let sum = 0;
    for (let d = 0; d < dimension; d++) sum += (vector[d] / largest) ** 2;
    const norm = Math.sqrt(sum), offset = i * dimension;
    for (let d = 0; d < dimension; d++) {
      const unit = (vector[d] / largest) / norm;
      matrix[offset + d] = unit === 0 ? 0 : unit;
    }
  }
  return {ids, matrix, dimension, modelId: models.size ? [...models][0] : null, unmappedIds,
    index: new Map(ids.map((id, i) => [id, i])), unmapped: new Set(unmappedIds), dotProducts: 0};
}

function cosine(space, i, j) {
  const {matrix, dimension} = space, a = i * dimension, b = j * dimension; let sum = 0;
  for (let d = 0; d < dimension; d++) sum += matrix[a + d] * matrix[b + d];
  space.dotProducts++; return clamp(sum, -1, 1);
}
const chord = value => Math.sqrt(Math.max(0, 2 - 2 * value));

function duplicateGroups(space) {
  const {matrix, ids, dimension} = space, bits = new Uint32Array(matrix.buffer), buckets = new Map(), groups = [];
  const representative = new Int32Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    let a = 2166136261, b = 2246822519;
    for (let d = i * dimension * 2; d < (i + 1) * dimension * 2; d++) {
      a = Math.imul(a ^ bits[d], 16777619); b = Math.imul(b ^ bits[d], 3266489917);
    }
    const key = `${a >>> 0}:${b >>> 0}`, bucket = buckets.get(key) || [];
    let matching = null;
    for (const group of bucket) {
      let equal = true;
      for (let d = 0; d < dimension; d++) if (matrix[i * dimension + d] !== matrix[group[0] * dimension + d]) {equal = false; break;}
      if (equal) {matching = group; break;}
    }
    if (!matching) {matching = []; bucket.push(matching); buckets.set(key, bucket); groups.push(matching);}
    matching.push(i); representative[i] = matching[0];
  }
  return {groups, representative};
}

function orthonormalize(axes) {
  for (let a = 0; a < axes.length; a++) {
    const axis = axes[a];
    for (let pass = 0; pass < 2; pass++) for (let b = 0; b < a; b++) {
      let projection = 0;
      for (let d = 0; d < axis.length; d++) projection += axis[d] * axes[b][d];
      for (let d = 0; d < axis.length; d++) axis[d] -= projection * axes[b][d];
    }
    let squares = 0; for (const value of axis) squares += value * value;
    const norm = Math.sqrt(squares);
    if (norm < 1e-16) axis.fill(0); else for (let d = 0; d < axis.length; d++) axis[d] /= norm;
  }
}

function eigenSmall(matrix, size) {
  const a = Float64Array.from(matrix), rotations = new Float64Array(size * size);
  for (let i = 0; i < size; i++) rotations[i * size + i] = 1;
  for (let sweep = 0; sweep < 40; sweep++) {
    let largest = 0;
    for (let p = 0; p < size; p++) for (let q = p + 1; q < size; q++) {
      const apq = a[p * size + q]; largest = Math.max(largest, Math.abs(apq));
      if (Math.abs(apq) < 1e-15) continue;
      const tau = (a[q * size + q] - a[p * size + p]) / (2 * apq);
      const t = (tau < 0 ? -1 : 1) / (Math.abs(tau) + Math.hypot(1, tau));
      const c = 1 / Math.hypot(1, t), s = t * c;
      a[p * size + p] -= t * apq; a[q * size + q] += t * apq;
      a[p * size + q] = a[q * size + p] = 0;
      for (let k = 0; k < size; k++) {
        if (k !== p && k !== q) {
          const x = a[k * size + p], y = a[k * size + q];
          a[k * size + p] = a[p * size + k] = c * x - s * y;
          a[k * size + q] = a[q * size + k] = s * x + c * y;
        }
        const x = rotations[k * size + p], y = rotations[k * size + q];
        rotations[k * size + p] = c * x - s * y; rotations[k * size + q] = s * x + c * y;
      }
    }
    if (largest < 1e-13) break;
  }
  const order = Array.from({length: size}, (_, i) => i).sort((i, j) => a[j * size + j] - a[i * size + i] || i - j);
  return {rotations, order, values: order.map(i => Math.max(0, a[i * size + i]))};
}

function principalProjection(space) {
  const {ids, matrix, dimension: d} = space, n = ids.length;
  const rank = Math.min(RANK, d, Math.max(0, n - 1)), mean = new Float64Array(d);
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) mean[j] += matrix[i * d + j] / n;
  let variance = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) variance += (matrix[i * d + j] - mean[j]) ** 2 / n;
  if (!rank || variance < 1e-18) return {rank: 0, scores: new Float64Array(0), points: new Float64Array(n * 3),
    sampleSize: n, variance, explainedVarianceRatio: null, eigenvalues: []};
  const sampleSize = Math.min(n, 768, Math.max(32, Math.floor(2_359_296 / (d * rank))));
  const sample = new Float64Array(sampleSize * d), sampleIndices = new Int32Array(sampleSize);
  for (let row = 0; row < sampleSize; row++) {
    const i = sampleSize === 1 ? 0 : Math.floor(row * (n - 1) / (sampleSize - 1)); sampleIndices[row] = i;
    for (let j = 0; j < d; j++) sample[row * d + j] = matrix[i * d + j] - mean[j];
  }
  let axes = Array.from({length: rank}, (_, a) => Float64Array.from({length: d}, (_, j) =>
    (hash(`pca:${a}:${j}`) / 4294967296) - 0.5));
  orthonormalize(axes);
  for (let iteration = 0; iteration < 8; iteration++) {
    const next = Array.from({length: rank}, () => new Float64Array(d));
    for (let a = 0; a < rank; a++) for (let row = 0; row < sampleSize; row++) {
      const offset = row * d; let product = 0;
      for (let j = 0; j < d; j++) product += sample[offset + j] * axes[a][j];
      for (let j = 0; j < d; j++) next[a][j] += sample[offset + j] * product;
    }
    orthonormalize(next); axes = next;
  }
  const projected = new Float64Array(n * rank);
  for (let i = 0; i < n; i++) for (let a = 0; a < rank; a++) {
    let value = 0;
    for (let j = 0; j < d; j++) value += (matrix[i * d + j] - mean[j]) * axes[a][j];
    projected[i * rank + a] = value;
  }
  const small = new Float64Array(rank * rank);
  for (const i of sampleIndices) for (let a = 0; a < rank; a++) for (let b = 0; b < rank; b++)
    small[a * rank + b] += projected[i * rank + a] * projected[i * rank + b] / sampleSize;
  const eigen = eigenSmall(small, rank), scores = new Float64Array(n * rank);
  for (let a = 0; a < rank; a++) {
    const column = eigen.order[a];
    for (let i = 0; i < n; i++) for (let b = 0; b < rank; b++)
      scores[i * rank + a] += projected[i * rank + b] * eigen.rotations[b * rank + column];
    let first = 0;
    while (first < n && Math.abs(scores[first * rank + a]) < 1e-10) first++;
    if (first < n && scores[first * rank + a] < 0) for (let i = 0; i < n; i++) scores[i * rank + a] *= -1;
  }
  const points = new Float64Array(n * 3); let retained = 0;
  for (let i = 0; i < n; i++) for (let a = 0; a < Math.min(3, rank); a++) {
    const value = scores[i * rank + a]; points[i * 3 + a] = value; retained += value * value / n;
  }
  return {rank, scores, points, sampleSize, variance,
    explainedVarianceRatio: clamp(retained / variance, 0, 1), eigenvalues: eigen.values};
}

function scoreDistance(scores, rank, i, j) {
  let sum = 0;
  for (let a = 0; a < rank; a++) sum += (scores[i * rank + a] - scores[j * rank + a]) ** 2;
  return sum;
}
function selectLandmarks(pca, n) {
  if (!n) return [];
  if (!pca.rank) return [0];
  let first = 0, norm = Infinity;
  for (let i = 0; i < n; i++) {
    let value = 0; for (let a = 0; a < pca.rank; a++) value += pca.scores[i * pca.rank + a] ** 2;
    if (value < norm) {first = i; norm = value;}
  }
  const selected = [], chosen = new Set(), nearest = new Float64Array(n).fill(Infinity); let next = first;
  for (let count = 0; count < Math.min(LANDMARKS, n); count++) {
    selected.push(next); chosen.add(next); let furthest = -1, maximum = -1;
    for (let i = 0; i < n; i++) {
      nearest[i] = Math.min(nearest[i], scoreDistance(pca.scores, pca.rank, i, next));
      if (!chosen.has(i) && nearest[i] > maximum) {maximum = nearest[i]; furthest = i;}
    }
    if (furthest < 0 || maximum < 1e-18) break;
    next = furthest;
  }
  return selected;
}

function projectionForest(space) {
  const n = space.ids.length, d = space.dimension, leavesByNode = Array.from({length: n}, () => []);
  const projection = new Float64Array(n);
  let splitProducts = 0;
  function split(indices, seed) {
    if (indices.length <= LEAF_SIZE) {for (const i of indices) leavesByNode[i].push(indices); return;}
    seed = random(seed || 1); const first = indices[seed % indices.length];
    seed = random(seed); let second = indices[seed % indices.length];
    if (first === second) second = indices[(indices.indexOf(first) + 1) % indices.length];
    const direction = new Float64Array(d); let squares = 0;
    for (let j = 0; j < d; j++) {direction[j] = space.matrix[first * d + j] - space.matrix[second * d + j]; squares += direction[j] ** 2;}
    if (squares > 1e-20) {
      for (const i of indices) {
        let value = 0;
        for (let j = 0; j < d; j++) value += space.matrix[i * d + j] * direction[j];
        projection[i] = value;
      }
      splitProducts += indices.length;
      indices.sort((i, j) => projection[i] - projection[j] || i - j);
    } else indices.sort((i, j) => i - j);
    const middle = Math.floor(indices.length / 2);
    split(indices.slice(0, middle), random(seed ^ 0x9e3779b9));
    split(indices.slice(middle), random(seed ^ 0x85ebca6b));
  }
  for (let tree = 0; tree < TREE_COUNT; tree++) split(Array.from({length: n}, (_, i) => i), hash(`semantic-tree:${tree}`));
  return {leavesByNode, splitProducts};
}

function sparseNeighborhoods(space, landmarks) {
  const n = space.ids.length, forest = n > CANDIDATES + 1 ? projectionForest(space) : null;
  let neighborhoods = [];
  function best(i, candidates, known = new Map()) {
    return [...candidates].map(j => {
      if (known.has(j)) return known.get(j);
      const similarity = cosine(space, i, j); return {index: j, similarity, chordDistance: chord(similarity)};
    }).sort((a, b) => b.similarity - a.similarity || a.index - b.index).slice(0, 16);
  }
  for (let i = 0; i < n; i++) {
    const candidates = new Set(landmarks);
    if (forest) {
      for (const leaf of forest.leavesByNode[i]) for (const j of leaf) candidates.add(j);
    } else for (let j = 0; j < n; j++) candidates.add(j);
    candidates.delete(i);
    // At most16 leaves of48 entries plus16 landmarks, excluding self in each.
    if (candidates.size > CANDIDATES) fail('LAYOUT_BUDGET', 'The bounded neighbor candidate budget was exceeded.');
    neighborhoods.push(best(i, candidates));
  }
  let refinementProducts = 0;
  if (forest) for (let pass = 0; pass < REFINEMENT_PASSES; pass++) {
    const before = space.dotProducts, reverse = Array.from({length: n}, () => []);
    for (let i = 0; i < n; i++) for (const neighbor of neighborhoods[i]) reverse[neighbor.index].push({index: i, similarity: neighbor.similarity});
    for (const values of reverse) values.sort((a, b) => b.similarity - a.similarity || a.index - b.index);
    const next = [];
    for (let i = 0; i < n; i++) {
      const known = new Map(neighborhoods[i].map(item => [item.index, item])), candidates = new Set(known.keys());
      const frontier = [...neighborhoods[i].slice(0, 12), ...reverse[i].slice(0, 4)];
      for (const neighbor of frontier) {
        if (neighbor.index !== i && candidates.size < REFINEMENT_LIMIT) candidates.add(neighbor.index);
        for (const item of neighborhoods[neighbor.index]) {
          if (item.index !== i && candidates.size < REFINEMENT_LIMIT) candidates.add(item.index);
        }
      }
      next.push(best(i, candidates, known));
    }
    neighborhoods = next; refinementProducts += space.dotProducts - before;
  }
  return {lists: neighborhoods, forestSplitProducts: forest?.splitProducts || 0, refinementProducts};
}

function constraints(space, neighborhoods, landmarks, representative) {
  const n = space.ids.length, pairs = new Map();
  function add(i, j, distance) {
    if (i === j || representative[i] === representative[j]) return;
    const low = Math.min(i, j), high = Math.max(i, j), key = low * n + high;
    if (pairs.has(key)) return;
    pairs.set(key, {i: low, j: high, target: distance ?? chord(cosine(space, low, high))});
  }
  for (let i = 0; i < n; i++) {
    for (const neighbor of neighborhoods[i].slice(0, SEMANTIC_NEIGHBORS)) add(i, neighbor.index, neighbor.chordDistance);
    for (const anchor of landmarks) add(i, anchor);
  }
  const count = pairs.size, from = new Int32Array(count), to = new Int32Array(count);
  const targets = new Float64Array(count), weights = new Float64Array(count), sums = new Float64Array(n); let index = 0;
  for (const {i, j, target} of pairs.values()) {
    const weight = 1 / (0.055 + target * target);
    from[index] = i; to[index] = j; targets[index] = target; weights[index] = weight;
    sums[i] += weight; sums[j] += weight; index++;
  }
  return {from, to, targets, weights, sums, count};
}

function constraintEnergy(points, edges) {
  let energy = 0;
  for (let e = 0; e < edges.count; e++) {
    const i = edges.from[e] * 3, j = edges.to[e] * 3;
    const distance = Math.hypot(points[i] - points[j], points[i + 1] - points[j + 1], points[i + 2] - points[j + 2]);
    energy += edges.weights[e] * (distance - edges.targets[e]) ** 2;
  }
  return energy;
}
function centered(points) {
  const n = points.length / 3, mean = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) mean[a] += points[i * 3 + a] / n;
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) points[i * 3 + a] -= mean[a];
}
function pcaReference(initial, edges) {
  let numerator = 0, denominator = 0;
  for (let e = 0; e < edges.count; e++) {
    const i = edges.from[e] * 3, j = edges.to[e] * 3;
    const distance = Math.hypot(initial[i] - initial[j], initial[i + 1] - initial[j + 1], initial[i + 2] - initial[j + 2]);
    numerator += edges.weights[e] * distance * edges.targets[e];
    denominator += edges.weights[e] * distance * distance;
  }
  const scale = denominator > EPS ? clamp(numerator / denominator, 0.05, 20) : 1;
  return {points: Float64Array.from(initial, value => value * scale), scale};
}
function tetherEnergy(points, reference, edges) {
  let energy = 0;
  for (let i = 0; i < edges.sums.length; i++) {
    const offset = i * 3;
    energy += PCA_TETHER_STRENGTH * edges.sums[i] * ((points[offset] - reference[offset]) ** 2
      + (points[offset + 1] - reference[offset + 1]) ** 2 + (points[offset + 2] - reference[offset + 2]) ** 2);
  }
  return energy;
}
function relax(initial, edges, groups, iterations) {
  const reference = pcaReference(initial, edges);
  let points = Float64Array.from(reference.points), energy = constraintEnergy(points, edges), used = 0;
  const initialEnergy = energy;
  const result = () => ({points, reference: reference.points, pcaScale: reference.scale,
    iterations: used, initialEnergy, finalEnergy: constraintEnergy(points, edges), finalRegularizedEnergy: energy});
  if (!edges.count || energy < 1e-18) return result();
  const force = new Float64Array(points.length);
  for (let iteration = 0; iteration < iterations; iteration++) {
    force.fill(0);
    for (let e = 0; e < edges.count; e++) {
      const i = edges.from[e] * 3, j = edges.to[e] * 3;
      let x = points[i] - points[j], y = points[i + 1] - points[j + 1], z = points[i + 2] - points[j + 2];
      const distance = Math.hypot(x, y, z);
      if (distance < EPS) {
        if (edges.targets[e] < EPS) continue;
        const seed = hash(`spring:${edges.from[e]}:${edges.to[e]}`), azimuth = seed / 4294967296 * Math.PI * 2;
        const vertical = random(seed || 1) / 4294967296 * 2 - 1, radius = Math.sqrt(1 - vertical * vertical);
        x = radius * Math.cos(azimuth); y = radius * Math.sin(azimuth); z = vertical;
        const correction = -edges.weights[e] * edges.targets[e];
        force[i] -= correction * x; force[j] += correction * x;
        force[i + 1] -= correction * y; force[j + 1] += correction * y;
        force[i + 2] -= correction * z; force[j + 2] += correction * z;
      } else {
        const correction = edges.weights[e] * (distance - edges.targets[e]) / distance;
        force[i] -= correction * x; force[j] += correction * x;
        force[i + 1] -= correction * y; force[j + 1] += correction * y;
        force[i + 2] -= correction * z; force[j + 2] += correction * z;
      }
    }
    // A spring-only fit to high-dimensional chord lengths can expand close
    // neighbors into an almost uniform shell. Per-node PCA tethers preserve
    // the measured global structure while permitting bounded local movement.
    for (let i = 0; i < edges.sums.length; i++) for (let a = 0; a < 3; a++)
      force[i * 3 + a] += PCA_TETHER_STRENGTH * edges.sums[i] * (reference.points[i * 3 + a] - points[i * 3 + a]);
    let accepted = false, step = 0.7;
    for (let attempt = 0; attempt < 7; attempt++, step *= 0.5) {
      const next = Float64Array.from(points); let movement = 0;
      for (const group of groups) {
        let weight = 0, x = 0, y = 0, z = 0;
        for (const i of group) {weight += (1 + PCA_TETHER_STRENGTH) * edges.sums[i]; x += force[i * 3]; y += force[i * 3 + 1]; z += force[i * 3 + 2];}
        if (!weight) continue;
        x *= step / weight; y *= step / weight; z *= step / weight;
        movement = Math.max(movement, Math.hypot(x, y, z));
        const representative = group[0] * 3;
        for (const i of group) {next[i * 3] = points[representative] + x; next[i * 3 + 1] = points[representative + 1] + y; next[i * 3 + 2] = points[representative + 2] + z;}
      }
      centered(next);
      const nextEnergy = constraintEnergy(next, edges) + tetherEnergy(next, reference.points, edges);
      if (nextEnergy <= energy + 1e-12 * Math.max(1, energy)) {
        points = next; energy = nextEnergy; used++; accepted = true;
        if (movement < 1e-7) return result();
        break;
      }
    }
    if (!accepted) break;
  }
  return result();
}

function pairSample(n, maximum = 8192) {
  const total = n * (n - 1) / 2, result = [];
  if (total <= maximum) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) result.push([i, j]);
  } else {
    const used = new Set(); let seed = 0x6d2b79f5;
    while (result.length < maximum) {
      seed = random(seed); const a = seed % n; seed = random(seed); const b = seed % n;
      if (a === b) continue;
      const i = Math.min(a, b), j = Math.max(a, b), key = i * n + j;
      if (!used.has(key)) {used.add(key); result.push([i, j]);}
    }
  }
  return result;
}
function correlation(a, b) {
  if (a.length < 2) return null;
  let am = 0, bm = 0;
  for (let i = 0; i < a.length; i++) {am += a[i] / a.length; bm += b[i] / b.length;}
  let aa = 0, bb = 0, ab = 0;
  for (let i = 0; i < a.length; i++) {const x = a[i] - am, y = b[i] - bm; aa += x * x; bb += y * y; ab += x * y;}
  return aa < EPS || bb < EPS ? null : clamp(ab / Math.sqrt(aa * bb), -1, 1);
}
function quality(space, points, pca, neighborhoods) {
  const pairs = pairSample(space.ids.length), cosines = [], targets = [], distances = [], weights = [], initialDistances = [];
  let numerator = 0, denominator = 0, initialNumerator = 0, initialDenominator = 0;
  for (const [i, j] of pairs) {
    const similarity = cosine(space, i, j), target = chord(similarity), weight = 1 / (0.055 + target * target);
    const distance = Math.hypot(points[i * 3] - points[j * 3], points[i * 3 + 1] - points[j * 3 + 1], points[i * 3 + 2] - points[j * 3 + 2]);
    const initialDistance = Math.hypot(pca.points[i * 3] - pca.points[j * 3], pca.points[i * 3 + 1] - pca.points[j * 3 + 1], pca.points[i * 3 + 2] - pca.points[j * 3 + 2]);
    cosines.push(similarity); targets.push(target); distances.push(distance); weights.push(weight);
    initialDistances.push(initialDistance);
    numerator += weight * target * distance; denominator += weight * distance * distance;
    initialNumerator += weight * target * initialDistance; initialDenominator += weight * initialDistance * initialDistance;
  }
  const scale = denominator > EPS ? numerator / denominator : 0, initialScale = initialDenominator > EPS ? initialNumerator / initialDenominator : 0;
  let error = 0, targetSquares = 0, initialError = 0;
  for (let i = 0; i < pairs.length; i++) {
    error += weights[i] * (scale * distances[i] - targets[i]) ** 2;
    initialError += weights[i] * (initialScale * initialDistances[i] - targets[i]) ** 2;
    targetSquares += weights[i] * targets[i] ** 2;
  }
  const total = space.ids.length * (space.ids.length - 1) / 2;
  let localDistance = 0, initialLocalDistance = 0, localCount = 0;
  for (let i = 0; i < neighborhoods.length; i++) for (const neighbor of neighborhoods[i].slice(0, 6)) {
    const j = neighbor.index;
    localDistance += Math.hypot(points[i * 3] - points[j * 3], points[i * 3 + 1] - points[j * 3 + 1], points[i * 3 + 2] - points[j * 3 + 2]);
    initialLocalDistance += Math.hypot(pca.points[i * 3] - pca.points[j * 3], pca.points[i * 3 + 1] - pca.points[j * 3 + 1], pca.points[i * 3 + 2] - pca.points[j * 3 + 2]);
    localCount++;
  }
  const meanDistance = distances.length ? distances.reduce((sum, value) => sum + value, 0) / distances.length : 0;
  const initialMeanDistance = initialDistances.length ? initialDistances.reduce((sum, value) => sum + value, 0) / initialDistances.length : 0;
  return {pairCount: pairs.length, totalPossiblePairCount: total, sampled: pairs.length < total,
    sampleMethod: pairs.length < total ? 'deterministic-uniform-index-pair-sample' : 'complete-small-space',
    weightedNormalizedStress: targetSquares > EPS ? Math.sqrt(error / targetSquares) : 0,
    initialPcaWeightedNormalizedStress: targetSquares > EPS ? Math.sqrt(initialError / targetSquares) : 0,
    initialPcaChordDistanceCorrelation: correlation(targets, initialDistances),
    approximateTop6ToSampledPairDistanceRatio: localCount && meanDistance > EPS ? localDistance / localCount / meanDistance : null,
    initialPcaApproximateTop6ToSampledPairDistanceRatio: localCount && initialMeanDistance > EPS
      ? initialLocalDistance / localCount / initialMeanDistance : null,
    cosineDistanceCorrelation: correlation(cosines, distances), chordDistanceCorrelation: correlation(targets, distances),
    pcaExplainedVarianceRatio: pca.explainedVarianceRatio, pcaSampleSize: pca.sampleSize,
    pcaSubspaceDimensions: pca.rank, pcaMethod: 'sampled-matrix-free-block-power-with-rayleigh-ritz',
    interpretation: '3D approximation with PCA structure preservation; sampled fit is measured before tiny duplicate display offsets. Candidate neighborhoods are approximate; selected-node cosine rankings are exhaustive.'};
}

function displayPositions(space, points, groups, duplicateRadius) {
  let maximum = 0;
  for (let i = 0; i < space.ids.length; i++) maximum = Math.max(maximum, Math.hypot(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]));
  const scale = 0.98 / Math.max(0.05, maximum), positions = Object.create(null);
  for (let i = 0; i < space.ids.length; i++) positions[space.ids[i]] = {x: points[i * 3] * scale, y: points[i * 3 + 1] * scale, z: points[i * 3 + 2] * scale};
  if (duplicateRadius) for (const group of groups) {
    if (group.length < 2) continue;
    const offsets = [], mean = [0, 0, 0], phase = hash(space.ids[group[0]]) / 4294967296 * Math.PI * 2;
    for (let j = 0; j < group.length; j++) {
      const z = 1 - 2 * (j + 0.5) / group.length, r = Math.sqrt(Math.max(0, 1 - z * z));
      const angle = phase + j * Math.PI * (3 - Math.sqrt(5)), offset = [r * Math.cos(angle), r * Math.sin(angle), z];
      offsets.push(offset); for (let a = 0; a < 3; a++) mean[a] += offset[a] / group.length;
    }
    let extent = 0;
    for (const offset of offsets) {for (let a = 0; a < 3; a++) offset[a] -= mean[a]; extent = Math.max(extent, Math.hypot(...offset));}
    for (let j = 0; j < group.length; j++) {
      const point = positions[space.ids[group[j]]], offset = offsets[j], amount = extent ? duplicateRadius / extent : 0;
      point.x += offset[0] * amount; point.y += offset[1] * amount; point.z += offset[2] * amount;
    }
  }
  return {positions, scale};
}

function selectedNeighbors(space, nodeId, {limit = 64, eligibleIds = null} = {}) {
  identifier(nodeId);
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > GEOMETRY_3D_LIMITS.maxSelectedNeighbors)
    fail('INVALID_NEIGHBOR_COUNT', 'Selected-node queries support between 0 and 4,999 neighbors.');
  if (space.unmapped.has(nodeId)) return [];
  const i = space.index.get(nodeId);
  if (i === undefined) fail('UNKNOWN_NODE', 'The selected word is not part of this embedding snapshot.');
  let eligible = null;
  if (eligibleIds !== null) {
    if (!Array.isArray(eligibleIds) || eligibleIds.length > GEOMETRY_3D_LIMITS.maxNodes)
      fail('INVALID_NEIGHBOR_SCOPE', 'The selected-neighbor scope must be a bounded array of identities.');
    eligible = new Set(eligibleIds.map(identifier));
  }
  if (!limit) return [];
  const values = [];
  for (let j = 0; j < space.ids.length; j++) if (i !== j && (!eligible || eligible.has(space.ids[j]))) {
    const similarity = cosine(space, i, j); values.push({id: space.ids[j], similarity, chordDistance: chord(similarity)});
  }
  values.sort((a, b) => b.similarity - a.similarity || compare(a.id, b.id));
  return values.slice(0, limit);
}

/** Build once per complete dataset. Filtering/history never changes positions. */
export function createGeometrySession(input, {modelId = null, maxNeighbors = 16, minSimilarity = 0.6,
  iterations = 36, duplicateRadius = 0.006} = {}) {
  if (!Number.isSafeInteger(maxNeighbors) || maxNeighbors < 0 || maxNeighbors > GEOMETRY_3D_LIMITS.maxLayoutNeighbors)
    fail('INVALID_NEIGHBOR_COUNT', 'The layout stores at most 16 candidate neighbors per node.');
  if (!Number.isFinite(minSimilarity) || minSimilarity < -1 || minSimilarity > 1)
    fail('INVALID_THRESHOLD', 'The edge threshold must be a cosine between -1 and 1.');
  if (!Number.isSafeInteger(iterations) || iterations < 0 || iterations > 100
      || !Number.isFinite(duplicateRadius) || duplicateRadius < 0 || duplicateRadius > 0.02)
    fail('INVALID_LAYOUT', 'Use 0–100 sparse iterations and a duplicate display radius between 0 and 0.02.');
  const start = performance.now(), space = prepare(input, modelId), duplicate = duplicateGroups(space);
  const preparedAt = performance.now(), pca = principalProjection(space), pcaAt = performance.now();
  const landmarks = selectLandmarks(pca, space.ids.length);
  const candidates = sparseNeighborhoods(space, landmarks), lists = candidates.lists;
  const sparse = constraints(space, lists, landmarks, duplicate.representative), graphAt = performance.now();
  const relaxed = relax(pca.points, sparse, duplicate.groups, iterations), relaxedAt = performance.now();
  let points = relaxed.points, measured = quality(space, points, pca, lists), projectionMode = 'regularized-sparse-chord-fit';
  const candidateQuality = {weightedNormalizedStress: measured.weightedNormalizedStress,
    chordDistanceCorrelation: measured.chordDistanceCorrelation,
    approximateTop6ToSampledPairDistanceRatio: measured.approximateTop6ToSampledPairDistanceRatio};
  const degradedGlobalFit = measured.initialPcaChordDistanceCorrelation !== null
    && (measured.chordDistanceCorrelation === null || measured.chordDistanceCorrelation < measured.initialPcaChordDistanceCorrelation - 0.03);
  const degradedLocalFit = measured.initialPcaApproximateTop6ToSampledPairDistanceRatio !== null
    && measured.approximateTop6ToSampledPairDistanceRatio > measured.initialPcaApproximateTop6ToSampledPairDistanceRatio * 1.05;
  if (degradedGlobalFit || degradedLocalFit) {
    points = relaxed.reference; measured = quality(space, points, pca, lists); projectionMode = 'pca-structure-preserving-fallback';
  }
  measured.projectionMode = projectionMode;
  const shown = displayPositions(space, points, duplicate.groups, duplicateRadius);
  const neighbors = Object.create(null), edges = [], edgeIds = new Set(), n = space.ids.length;
  for (let i = 0; i < n; i++) {
    neighbors[space.ids[i]] = lists[i].slice(0, maxNeighbors).map(({index, similarity, chordDistance}) =>
      ({id: space.ids[index], similarity, chordDistance}));
    for (const entry of lists[i].slice(0, SEMANTIC_NEIGHBORS)) {
      if (entry.similarity < minSimilarity) continue;
      const low = Math.min(i, entry.index), high = Math.max(i, entry.index), key = low * n + high;
      if (!edgeIds.has(key)) {edgeIds.add(key); edges.push({source: space.ids[low], target: space.ids[high],
        similarity: entry.similarity, chordDistance: entry.chordDistance});}
    }
  }
  edges.sort((a, b) => b.similarity - a.similarity || compare(a.source, b.source) || compare(a.target, b.target));
  const geometry = {dimensions: 3, engineVersion: ENGINE_VERSION_3D, positions: shown.positions, neighbors, edges,
    mappedIds: [...space.ids], unmappedIds: [...space.unmappedIds], quality: measured,
    stats: {engineVersion: ENGINE_VERSION_3D, nodeCount: n, inputNodeCount: input.length, dimension: space.dimension,
      modelId: space.modelId, layoutApproximation: true, distance: 'sqrt(2 - 2*cosine)',
      neighborRanking: 'exact-cosines-over-random-projection-forest-and-refined-candidates', selectedNeighborRanking: 'exhaustive-exact-cosine',
      neighborEntries: n * Math.min(maxNeighbors, Math.max(0, n - 1)), candidateLimit: CANDIDATES,
      semanticNeighbors: SEMANTIC_NEIGHBORS, landmarkCount: landmarks.length, constraintCount: sparse.count,
      projectionTreeCount: n > CANDIDATES + 1 ? TREE_COUNT : 0, projectionLeafSize: LEAF_SIZE,
      forestSplitProducts: candidates.forestSplitProducts, refinementDotProducts: candidates.refinementProducts,
      refinementPasses: n > CANDIDATES + 1 ? REFINEMENT_PASSES : 0, refinementCandidateLimit: REFINEMENT_LIMIT,
      dotProducts: space.dotProducts, workingMatrixBytes: space.matrix.byteLength, fullPairwiseMatrix: false,
      pcaSampleSize: pca.sampleSize, iterations: relaxed.iterations, requestedIterations: iterations,
      initialSparseStress: relaxed.initialEnergy, finalSparseStress: constraintEnergy(points, sparse),
      regularizedCandidateSparseStress: relaxed.finalEnergy, regularizedCandidateObjective: relaxed.finalRegularizedEnergy,
      pcaTetherStrength: PCA_TETHER_STRENGTH, pcaReferenceScale: relaxed.pcaScale,
      projectionMode, candidateQuality, fallbackReason: degradedGlobalFit ? 'sampled-global-relation-degraded'
        : degradedLocalFit ? 'local-neighbor-relation-degraded' : null,
      duplicateGroupCount: duplicate.groups.filter(group => group.length > 1).length,
      duplicateDisplayRadius: duplicateRadius, worldRadiusLimit: 1, worldScale: shown.scale,
      qualityBeforeDuplicateOffsets: true, edgeThresholdChangesGeometry: false,
      preparationMs: preparedAt - start, pcaMs: pcaAt - preparedAt, graphMs: graphAt - pcaAt,
      relaxationMs: relaxedAt - graphAt, qualityAndOutputMs: performance.now() - relaxedAt,
      elapsedMs: performance.now() - start}};
  return Object.freeze({geometry, exactNeighbors: (nodeId, options) => selectedNeighbors(space, nodeId, options)});
}

export function createGeometry3D(input, options) {return createGeometrySession(input, options).geometry;}
/** Convenience API; retain a session for repeated selection queries. */
export function exactNeighbors(input, nodeId, {modelId = null, ...options} = {}) {
  return selectedNeighbors(prepare(input, modelId), nodeId, options);
}
