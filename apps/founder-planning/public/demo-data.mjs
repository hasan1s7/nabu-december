/** Public authored vocabulary with actual pinned multilingual embeddings.
 * Labels are an existing AI-assisted draft without native-speaker approval.
 * The three learner histories are explicitly fictional. No account data is read.
 * Await loadDemoCatalog() before reading catalog/profile live bindings. */
const LANGUAGE_ROWS = [
  ['en', 'English', 'EN'], ['ar', 'Arabic', 'AR'], ['zh-CN', 'Chinese', 'ZH'],
  ['fr', 'French', 'FR'], ['ru', 'Russian', 'RU'], ['es', 'Spanish', 'ES'],
  ['de', 'German', 'DE'], ['it', 'Italian', 'IT'], ['ja', 'Japanese', 'JA'],
  ['ko', 'Korean', 'KO'], ['pt', 'Portuguese', 'PT'], ['tr', 'Turkish', 'TR'],
];
const MODEL_ID = 'intfloat/multilingual-e5-small@614241f622f53c4eeff9890bdc4f31cfecc418b3:qint8-avx512-vnni:query-mean-l2-v1';
const DIMENSION = 384, NODE_COUNT = 4320, CONCEPT_COUNT = 360;
const META_FILE = 'catalog-metadata.json', VECTOR_FILE = 'catalog-vectors.f32.bin';
const VECTOR_BYTES = NODE_COUNT * DIMENSION * 4;
const PROFILE_IDS = ['sample-maya', 'sample-samir', 'sample-elena'];
const copy = value => JSON.parse(JSON.stringify(value));
const lexical = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
function fail(code, message) { throw Object.assign(new Error(message), {code}); }
function invariant(condition, message = 'The vocabulary catalog has an unsupported format.') {
  if (!condition) fail('CATALOG_INVALID', message);
}

export const LANGUAGES = deepFreeze(LANGUAGE_ROWS.map(([code, name, short]) => ({code, name, short, dir: code === 'ar' ? 'rtl' : 'ltr'})));
export let DEMO_CONCEPTS = Object.freeze([]);
export let DEMO_NODES = Object.freeze([]);
export let DEMO_PROFILES = Object.freeze([]);
export let DEMO_TOPICS = Object.freeze([]);
export let CATALOG_SOURCE = null;
export let CATALOG_MANIFEST = null;
export let DEMO_MODEL = deepFreeze({id: MODEL_ID, modelId: MODEL_ID, dimension: DIMENSION, dimensions: DIMENSION,
  learned: true, vectors: 'trained-multilingual-encoder', embeddingKind: 'trained-multilingual-encoder',
  label: 'Trained multilingual E5-small vectors', humanReviewed: false});
let nodeById = new Map(), eventsByProfile = new Map(), loaded = false, loading = null, result = null;

/** Fetch only same-package static public assets, with a strict byte budget. */
async function fetchBytes(url, maximum) {
  // Bound both response headers and body reads so a stalled static asset never
  // leaves the boot screen waiting indefinitely.
  const response = await fetch(url, {credentials: 'same-origin', signal: AbortSignal.timeout(30_000)});
  if (!response.ok) fail('CATALOG_FETCH_FAILED', 'The vocabulary assets could not be loaded. Retry the page.');
  const advertised = response.headers.get('content-length');
  if (advertised && (!Number.isSafeInteger(Number(advertised)) || Number(advertised) > maximum)) {
    fail('CATALOG_SIZE', 'A vocabulary asset exceeds its declared size.');
  }
  if (!response.body?.getReader) {
    const value = new Uint8Array(await response.arrayBuffer());
    if (value.byteLength > maximum) fail('CATALOG_SIZE', 'A vocabulary asset exceeds its declared size.');
    return value;
  }
  const reader = response.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximum) {
        await reader.cancel();
        fail('CATALOG_SIZE', 'A vocabulary asset exceeds its declared size.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}
async function readBytes(loader, filename, maximum) {
  const value = await loader(new URL(`./${filename}`, import.meta.url), maximum);
  invariant(value instanceof Uint8Array, 'The vocabulary byte loader must return a Uint8Array.');
  if (value.byteLength > maximum) fail('CATALOG_SIZE', 'A vocabulary asset exceeds its declared size.');
  return value;
}
function parseJson(bytes) {
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)); }
  catch { fail('CATALOG_INVALID', 'A vocabulary metadata file is not valid UTF-8 JSON.'); }
}
async function digest(bytes) {
  if (!globalThis.crypto?.subtle) fail('CATALOG_INTEGRITY_UNAVAILABLE', 'Use HTTPS or localhost to verify the vocabulary assets.');
  const value = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(value)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function assetSpec(manifest, name, maximum) {
  const value = manifest.assets?.[name];
  invariant(value && Number.isSafeInteger(value.bytes) && value.bytes > 0 && value.bytes <= maximum
    && typeof value.sha256 === 'string' && /^[a-f0-9]{64}$/.test(value.sha256));
  return value;
}
function hashId(value) {
  let valueHash = 2166136261;
  for (let i = 0; i < value.length; i++) valueHash = Math.imul(valueHash ^ value.charCodeAt(i), 16777619);
  return valueHash >>> 0;
}

function createHistories(metadata, concepts, lookup) {
  const profiles = metadata.legacy?.profiles;
  invariant(Array.isArray(profiles) && profiles.length === PROFILE_IDS.length
    && profiles.every((profile, i) => profile.id === PROFILE_IDS[i] && profile.isDemo === true));
  const histories = new Map();
  for (const [profileIndex, profile] of profiles.entries()) {
    invariant(Array.isArray(profile.priorityLanguages) && profile.priorityLanguages.length === LANGUAGES.length
      && new Set(profile.priorityLanguages).size === LANGUAGES.length
      && profile.priorityLanguages.every(code => LANGUAGES.some(language => language.code === code)));
    const legacy = metadata.legacy.histories?.[profile.id];
    invariant(Array.isArray(legacy) && legacy.length === 166);
    const seenEventIds = new Set();
    for (const event of legacy) {
      invariant(event.profileId === profile.id && typeof event.id === 'string' && !seenEventIds.has(event.id)
        && lookup.has(event.nodeId) && ['encounter', 'saved'].includes(event.type)
        && Number.isInteger(event.day) && event.day >= 1 && event.day <= 30
        && event.simulation === true && event.masteryUpdated === false && event.automaticEvidenceTransfer === false);
      seenEventIds.add(event.id);
    }
    const legacyOwned = new Set(legacy.filter(event => event.type === 'encounter').map(event => event.nodeId));
    invariant(legacyOwned.size === 108, 'The original fictional history changed unexpectedly.');
    const ordered = [...concepts].sort((a, b) => hashId(`${profile.id}:${a.id}`) - hashId(`${profile.id}:${b.id}`) || lexical(a.id, b.id));
    const byLanguage = profile.priorityLanguages.map((language, rank) => {
      const ids = new Set([...legacyOwned].filter(id => lookup.get(id).language === language));
      const additions = [], start = (rank * 11 + profileIndex * 37) % ordered.length;
      for (let i = 0; i < ordered.length && ids.size < 300; i++) {
        const id = `${language}:${ordered[(start + i) % ordered.length].id}`;
        if (!ids.has(id)) { ids.add(id); additions.push(id); }
      }
      invariant(ids.size === 300, 'Each fictional profile must cover 300 words in every language.');
      return additions;
    });
    const picks = [];
    for (let round = 0; round < Math.max(...byLanguage.map(values => values.length)); round++) {
      for (const values of byLanguage) if (round < values.length) picks.push(values[round]);
    }
    invariant(picks.length === 3492 && new Set(picks).size === picks.length && picks.every(id => !legacyOwned.has(id)));
    const events = copy(legacy);
    for (const [index, nodeId] of picks.entries()) {
      const day = 1 + Math.floor(index * 29 / (picks.length - 1));
      const base = {profileId: profile.id, nodeId, simulation: true, provenance: 'authored-expanded-demo-history',
        masteryUpdated: false, automaticEvidenceTransfer: false};
      events.push({...base, id: `${profile.id}:catalog-v2:encounter:${nodeId}`, type: 'encounter', day});
      // Rotate the save slot across language rounds; index % 3 alone would
      // repeatedly save only four of the twelve interleaved languages.
      if ((Math.floor(index / LANGUAGES.length) + index % LANGUAGES.length) % 3 === 0) {
        events.push({...base, id: `${profile.id}:catalog-v2:saved:${nodeId}`, type: 'saved', day: Math.min(30, day + 1 + index % 2)});
      }
      if (index % 5 === 0) events.push({...base, id: `${profile.id}:catalog-v2:revisit:${nodeId}`, type: 'encounter', day: Math.min(30, day + 3)});
    }
    events.sort((a, b) => a.day - b.day || (a.type === b.type ? lexical(a.id, b.id) : a.type === 'encounter' ? -1 : 1));
    invariant(new Set(events.map(event => event.id)).size === events.length);
    invariant(new Set(events.filter(event => event.type === 'encounter').map(event => event.nodeId)).size === 3600);
    histories.set(profile.id, deepFreeze(events));
  }
  return {profiles: deepFreeze(profiles), histories};
}

async function prepare(loader) {
  const manifest = parseJson(await readBytes(loader, 'catalog-manifest.json', 64 * 1024));
  invariant(manifest.schemaVersion === 1 && manifest.nodes === NODE_COUNT && manifest.concepts === CONCEPT_COUNT
    && manifest.languages === LANGUAGES.length && manifest.dimension === DIMENSION && manifest.modelId === MODEL_ID
    && manifest.learned === true && manifest.storage === 'little-endian-float32'
    && manifest.rowOrder === 'concept-major; language registry order' && manifest.distinctLanguageLabels >= 3456);
  const metadataSpec = assetSpec(manifest, META_FILE, 1024 * 1024);
  const vectorSpec = assetSpec(manifest, VECTOR_FILE, VECTOR_BYTES);
  invariant(vectorSpec.bytes === VECTOR_BYTES);
  const [metadataBytes, binary] = await Promise.all([
    readBytes(loader, META_FILE, metadataSpec.bytes), readBytes(loader, VECTOR_FILE, vectorSpec.bytes),
  ]);
  const [metadataDigest, vectorDigest] = await Promise.all([digest(metadataBytes), digest(binary)]);
  if (metadataBytes.byteLength !== metadataSpec.bytes || binary.byteLength !== vectorSpec.bytes
      || metadataDigest !== metadataSpec.sha256 || vectorDigest !== vectorSpec.sha256) {
    fail('CATALOG_INTEGRITY', 'The vocabulary files are incomplete or do not match their manifest. Reload a complete deployment.');
  }
  const metadata = parseJson(metadataBytes);
  invariant(metadata.schemaVersion === 1 && metadata.catalogId === manifest.catalogId
    && metadata.model?.id === MODEL_ID && metadata.model.dimension === DIMENSION
    && metadata.model.revision === manifest.modelRevision
    && metadata.model.preprocessing?.input === 'canonical-label-only-v1'
    && metadata.model.preprocessing?.prefix === 'query: '
    && metadata.model.preprocessing?.normalization === 'l2-unit'
    && metadata.source?.sha256 === manifest.sourceSha256 && metadata.source.provenance?.humanReviewed === false
    && metadata.legacy?.sha256 === manifest.legacySourceSha256
    && metadata.counts?.nodes === NODE_COUNT && metadata.counts.distinctLanguageLabels === manifest.distinctLanguageLabels);
  invariant(Array.isArray(metadata.languages) && metadata.languages.length === LANGUAGES.length
    && metadata.languages.every((language, i) => ['code', 'name', 'short', 'dir'].every(key => language[key] === LANGUAGES[i][key])));
  invariant(Array.isArray(metadata.concepts) && metadata.concepts.length === CONCEPT_COUNT
    && Array.isArray(metadata.topics) && metadata.topics.length === 44
    && new Set(metadata.concepts.map(concept => concept.id)).size === CONCEPT_COUNT);
  const conceptIds = new Set(metadata.concepts.map(concept => concept.id));
  invariant(metadata.legacy.conceptIds.length === 24 && metadata.legacy.conceptIds.every(id => conceptIds.has(id)));
  const topicIds = new Set(metadata.topics.map(topic => topic.id));
  invariant(topicIds.size === metadata.topics.length);
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength), nodes = [];
  for (const concept of metadata.concepts) {
    invariant(typeof concept.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(concept.id)
      && typeof concept.sense === 'string' && typeof concept.terms?.en === 'string' && topicIds.has(concept.topic));
    for (const language of LANGUAGES) {
      const label = concept.terms[language.code];
      invariant(typeof label === 'string' && label.trim() && label.length <= 2000);
      const vector = new Array(DIMENSION), row = nodes.length;
      let sum = 0;
      for (let column = 0; column < DIMENSION; column++) {
        const value = view.getFloat32((row * DIMENSION + column) * 4, true);
        invariant(Number.isFinite(value), 'The vocabulary file contains a nonfinite vector.');
        vector[column] = value; sum += value * value;
      }
      invariant(Math.abs(Math.sqrt(sum) - 1) <= 2e-6, 'The vocabulary file contains an invalid vector norm.');
      nodes.push({id: `${language.code}:${concept.id}`, language: language.code, languageName: language.name,
        direction: language.dir, conceptId: concept.id, senseId: concept.id,
        label, word: label, gloss: concept.terms.en, sense: concept.sense,
        topic: concept.topic, topicLabel: concept.topicLabel, vector, modelId: MODEL_ID,
        embeddingKind: 'trained-multilingual-encoder', provenance: 'existing-nabu-authored-catalog',
        linguisticReview: 'not-human-reviewed', catalogSourceSha256: metadata.source.sha256});
    }
  }
  const lookup = new Map(nodes.map(node => [node.id, node]));
  invariant(lookup.size === NODE_COUNT);
  const {profiles, histories} = createHistories(metadata, metadata.concepts, lookup);
  const model = deepFreeze({...metadata.model, modelId: MODEL_ID, dimensions: DIMENSION,
    normalization: 'L2', metric: 'cosine', storageDtype: 'little-endian-float32',
    learned: true, vectors: 'trained-multilingual-encoder', embeddingKind: 'trained-multilingual-encoder',
    label: 'Trained multilingual E5-small vectors',
    description: 'Actual local model predictions for exact word labels. Fictional histories and draft labels remain separately identified.',
    humanReviewed: false, linguisticReview: 'existing-authored-catalog; not-human-reviewed',
    catalogSourceSha256: metadata.source.sha256, manifest: metadata.model});
  return {nodes: deepFreeze(nodes), concepts: deepFreeze(metadata.concepts), topics: deepFreeze(metadata.topics),
    source: deepFreeze(metadata.source), manifest: deepFreeze(manifest), model, profiles, lookup, histories};
}

/** Async static asset loading; injectable bytes keep Node verification offline.
 * Concurrent callers share one load. Integrity failures publish no partial data. */
export function loadDemoCatalog({loadBytes = fetchBytes} = {}) {
  if (loaded) return Promise.resolve(result);
  if (loading) return loading;
  if (typeof loadBytes !== 'function') return Promise.reject(new TypeError('loadBytes must be a function.'));
  loading = prepare(loadBytes).then(prepared => {
    DEMO_NODES = prepared.nodes; DEMO_CONCEPTS = prepared.concepts; DEMO_TOPICS = prepared.topics;
    CATALOG_SOURCE = prepared.source; CATALOG_MANIFEST = prepared.manifest; DEMO_MODEL = prepared.model;
    DEMO_PROFILES = prepared.profiles; nodeById = prepared.lookup; eventsByProfile = prepared.histories;
    loaded = true;
    result = Object.freeze({nodes: DEMO_NODES, concepts: DEMO_CONCEPTS, topics: DEMO_TOPICS,
      profiles: DEMO_PROFILES, model: DEMO_MODEL, source: CATALOG_SOURCE, manifest: CATALOG_MANIFEST});
    return result;
  }).catch(error => { loading = null; throw error; });
  return loading;
}

function checkedProfile(profileId) {
  if (!loaded) fail('CATALOG_NOT_LOADED', 'Await loadDemoCatalog() before reading a sample history.');
  const profile = DEMO_PROFILES.find(value => value.id === profileId);
  if (!profile) throw new Error('Unknown sample profile.');
  return profile;
}

/** Fresh event copies prevent a caller from mutating another sample history. */
export function profileEvents(profileId) {
  checkedProfile(profileId);
  return copy(eventsByProfile.get(profileId));
}

/** Nodes are immutable shared catalog records; vectors are not repeatedly copied
 * while replaying the fictional timeline. Unencountered nodes remain candidates. */
export function profileSnapshot(profileId, day = 30) {
  const profile = checkedProfile(profileId);
  if (!Number.isInteger(day) || day < 0 || day > 30) throw new Error('Day must be an integer from 0 to 30.');
  const events = copy(eventsByProfile.get(profileId).filter(event => event.day <= day));
  const encountered = new Set(events.filter(event => event.type === 'encounter').map(event => event.nodeId));
  const saved = new Set(events.filter(event => event.type === 'saved').map(event => event.nodeId));
  const encounteredNodeIds = [...encountered], savedNodeIds = [...saved].filter(id => encountered.has(id));
  const nodes = encounteredNodeIds.map(id => nodeById.get(id));
  return {profileId, profile: copy(profile), day, isDemo: true, nodes, events, encounteredNodeIds, savedNodeIds,
    candidateNodeIds: DEMO_NODES.filter(node => !encountered.has(node.id)).map(node => node.id),
    totals: {encountered: encountered.size, saved: savedNodeIds.length,
      languages: new Set(nodes.map(node => node.language)).size, events: events.length},
    masteryUpdated: false, automaticEvidenceTransfer: false};
}

/** Independent export copies retain full fictional history and trained provenance.
 * The exported profile and scope do not grant authenticated account identity. */
export function exportDemoProfile(profileId, day = 30) {
  const snapshot = profileSnapshot(profileId, day);
  return {schemaVersion: 1, schema: 'nabu.vocabulary-graph.demo.v1', profile: snapshot.profile,
    model: copy(DEMO_MODEL), embeddingModel: {id: DEMO_MODEL.id, dimension: DIMENSION, provenance: DEMO_MODEL.provenance},
    languages: copy(LANGUAGES), nodes: copy(snapshot.nodes), events: snapshot.events, day,
    savedNodeIds: snapshot.savedNodeIds,
    scope: {kind: 'browser-local-sample', authenticated: false, profileId},
    provenance: {kind: 'fictional-sample-history; trained-model-vectors', realUserData: false, catalog: copy(CATALOG_SOURCE)},
    metadata: {embedding: {status: 'encoded', input: 'canonical-label-only-v1', manifest: copy(DEMO_MODEL.manifest)},
      fictionalHistory: true, realUserData: false},
    masteryUpdated: false, automaticEvidenceTransfer: false};
}
