/** Same-origin, session-bound adapter for the independent vocabulary-map view.
 * The Nabu library remains authoritative. No account data is persisted here.
 */
import {parseVocabularyImport, projectVocabulary, VOCABULARY_LIMITS} from './graph-state.mjs';
import {LANGUAGES} from '../nabu-core.js';
import {parseAccountLearnerMetadata} from './learner-profile.mjs';

const codes = LANGUAGES.map(([code]) => code);
const MAX_RESPONSE_BYTES = VOCABULARY_LIMITS.maxBytes;
const DAY_MS = 86400000;
const fail = (message, code, status = 0) => Object.assign(new Error(message), {code, status});
const stale = () => fail('Your account changed. Refresh the map to continue.', 'STALE_ACCOUNT', 409);
const invalidSnapshot = () => fail('A saved record cannot be represented safely in this map. Your Nabu library is retained.', 'INVALID_SNAPSHOT', 422);
const invalidSave = () => fail('The server did not confirm the save. Refresh before retrying.', 'INVALID_SAVE_ACK', 503);
const tooLarge = () => fail('The account snapshot is too large for this view. Your complete Nabu library is retained.', 'SNAPSHOT_LIMIT', 413);
const same = (a, b) => !!a?.user?.id && a.user.id === b?.user?.id && a.csrf === b.csrf;

function checkedSession(value) {
  if (!value?.user) throw fail('Sign in to Nabu, then refresh this map.', 'SIGN_IN_REQUIRED', 401);
  if (typeof value.user.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.user.id)
      || typeof value.csrf !== 'string' || !value.csrf || value.csrf.length > 256)
    throw fail('The Nabu session could not be checked.', 'INVALID_SESSION', 503);
  return {user: {id: value.user.id}, csrf: value.csrf};
}

export function parseAccountSnapshot(raw, ownerId) {
  if (raw?.profile?.id !== ownerId) throw stale();
  if (!Array.isArray(raw.events)) throw invalidSnapshot();
  // The authenticated bridge currently attests scheduling only. A future
  // assessment feed requires its own versioned server-side target binding.
  if (raw.learnerEvidence != null) throw invalidSnapshot();
  let parsed;
  try {
    const text = JSON.stringify(raw, (_key, value) => {
      // JSON.parse accepts an overflowing JSON number such as 1e400. Do not
      // let reserialization silently turn its source timestamp into null.
      if (typeof value === 'number' && !Number.isFinite(value)) throw invalidSnapshot();
      return value;
    });
    parsed = parseVocabularyImport(text, {profileId: ownerId, supportedLanguages: codes, maxNodes: VOCABULARY_LIMITS.maxNodes});
  } catch (error) {
    // The standalone importer may include a rejected field's value in an
    // explanation. Account errors must not reflect private source data.
    if (error.code === 'IMPORT_LIMIT') throw tooLarge();
    throw invalidSnapshot();
  }
  const ids = new Set(parsed.nodes.map(node => node.id));
  const metadata = raw.metadata;
  const binding = metadata?.libraryBinding;
  if (binding !== undefined && (!binding || binding.accountId !== ownerId
      || !Number.isSafeInteger(binding.libraryGeneration) || binding.libraryGeneration < 0
      || !Number.isSafeInteger(binding.libraryRevision) || binding.libraryRevision < 0)) throw invalidSnapshot();
  if (!metadata || metadata.schemaVersion !== 1 || metadata.profileId !== ownerId
      || metadata.source !== 'nabu-authenticated-library-and-content-progress'
      || metadata.ownership !== 'authenticated-account-library'
      || metadata.growthBasis !== 'attested-saved-timestamps-only' || metadata.dayBoundary !== 'UTC'
      || metadata.totalWords !== ids.size || metadata.maxNodes !== VOCABULARY_LIMITS.maxNodes || metadata.truncated !== false
      || metadata.maxDay !== parsed.maxDay
      || raw.masteryUpdated !== false || raw.automaticEvidenceTransfer !== false
      || metadata.masteryUpdated !== false || metadata.automaticEvidenceTransfer !== false
      || !Array.isArray(metadata.ownedNodeIds) || !Array.isArray(metadata.missingSavedTimestampNodeIds))
    throw invalidSnapshot();
  const owned = metadata.ownedNodeIds, missing = metadata.missingSavedTimestampNodeIds;
  // This version of the account bridge contains attested saves only. An
  // encounter, an undated event or a demonstration is not a saved timestamp.
  if (parsed.events.some(event => event.type !== 'saved' || !Number.isSafeInteger(event.at) || event.simulation === true))
    throw invalidSnapshot();
  const dated = new Set(parsed.events.map(event => event.nodeId));
  const origin = parsed.events.length
    ? Math.floor(parsed.events.reduce((minimum, event) => Math.min(minimum, event.at), Infinity) / DAY_MS) * DAY_MS
    : null;
  if (new Set(owned).size !== owned.length || owned.length !== ids.size || owned.some(id => !ids.has(id))
      || new Set(missing).size !== missing.length || missing.some(id => !ids.has(id))
      || metadata.missingSavedTimestampCount !== missing.length
      || missing.length !== ids.size - dated.size || missing.some(id => dated.has(id))
      || metadata.timeOrigin !== origin
      || parsed.events.some(event => event.day !== Math.floor((event.at - origin) / DAY_MS) + 1))
    throw invalidSnapshot();
  let learnerSchedules;
  try{learnerSchedules=parseAccountLearnerMetadata(metadata.learnerProfiles,{profileId:ownerId,nodes:parsed.nodes});}
  catch{throw invalidSnapshot();}
  const nodes = Object.freeze(parsed.nodes.map((node, index) => {
    // Only the versioned, exactly bound account extension may add scheduling.
    // Arbitrary node fields accepted for local imports grant no account authority.
    const {learnerSchedule:_importedScheduling,...original}=node;
    node=Object.freeze({...original,...(learnerSchedules.get(node.id)?{learnerSchedule:learnerSchedules.get(node.id)}:{})});
    const {embeddingStatus: status, embeddingUnavailableReason: reason} = raw.nodes[index];
    if (status === undefined && reason === undefined) return node;
    if (status === 'encoded') {
      if (!node.vector || reason !== null) throw invalidSnapshot();
    } else if (status === 'awaiting-embedding') {
      if (node.vector !== null || !['model-not-configured', 'embedding_input_character_limit', 'embedding_input_token_limit'].includes(reason)
          || (reason === 'model-not-configured') !== (parsed.model === null)) throw invalidSnapshot();
    } else throw invalidSnapshot();
    return Object.freeze({...node, embeddingStatus: status, embeddingUnavailableReason: reason});
  }));
  const encoded = nodes.filter(node => node.vector !== null).length, awaiting = nodes.length - encoded;
  const embedding = metadata.embedding;
  const embeddingStatus = awaiting ? (encoded ? 'partial' : 'awaiting-embeddings')
    : parsed.model ? 'encoded' : 'awaiting-embeddings';
  if (!embedding || embedding.status !== embeddingStatus || embedding.input !== 'canonical-label-only-v1'
      || embedding.similarityIsLearningEvidence !== false
      || (embedding.encodedNodeCount !== undefined && embedding.encodedNodeCount !== encoded)
      || (embedding.awaitingNodeCount !== undefined && embedding.awaitingNodeCount !== awaiting)
      || (parsed.model ? !embedding.manifest || embedding.manifest.id !== parsed.model.id
        || embedding.manifest.dimension !== parsed.model.dimension || embedding.manifest.provenance !== parsed.model.provenance
        : embedding.manifest !== null)) throw invalidSnapshot();
  return Object.freeze({...parsed, nodes, account: true, accountMetadata: Object.freeze({
    ownedNodeIds: Object.freeze([...owned]), missingSavedTimestampNodeIds: Object.freeze([...missing]),
    timeOrigin:metadata.timeOrigin,
    embedding: Object.freeze({status: embeddingStatus, encodedNodeCount: encoded, awaitingNodeCount: awaiting}),
  })});
}

/** Undated membership is visible only at the current snapshot, never assigned
 * a position in saved-word chronology or counted as an encounter. */
export function projectAccountVocabulary(profile, day) {
  const projected = projectVocabulary({profileId: profile.id, nodes: profile.nodes, events: profile.events, day});
  if (!profile.account || day !== profile.maxDay) return projected;
  const undated = profile.accountMetadata.missingSavedTimestampNodeIds;
  return Object.freeze({...projected,
    ownedIds: Object.freeze([...new Set([...projected.ownedIds, ...undated])]),
    savedIds: Object.freeze([...new Set([...projected.savedIds, ...undated])]),
  });
}

export function createAccountMapClient({fetcher = globalThis.fetch, onClear = () => {}, onSnapshot = () => {}} = {}) {
  if (typeof fetcher !== 'function') throw Error('A same-origin HTTP transport is required.');
  let epoch = 0, controller = null, session = null, current = null;
  function clear(reason = 'Refresh your Nabu connection.') {
    epoch++; controller?.abort(); controller = null; session = null; current = null;
    onClear(reason);
  }
  async function json(path, options = {}) {
    const response = await fetcher(path, {credentials: 'same-origin', cache: 'no-store', ...options,
      headers: {Accept: 'application/json', ...options.headers}});
    const declared = response.headers.get('content-length');
    if (declared && /^\d+$/.test(declared) && Number(declared) > MAX_RESPONSE_BYTES) {
      await response.body?.cancel().catch(() => {});
      throw tooLarge();
    }
    if (!response.body?.getReader) throw fail('The Nabu server could not be reached.', 'INVALID_RESPONSE', 503);
    const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', {fatal: true});
    let content = '', length = 0;
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        // Check bytes before decoding or retaining the next chunk, including
        // a single hostile chunk larger than the entire response allowance.
        if (!(value instanceof Uint8Array)) throw fail('The Nabu server could not be reached.', 'INVALID_RESPONSE', 503);
        if (value.byteLength > MAX_RESPONSE_BYTES - length) throw tooLarge();
        length += value.byteLength;
        content += decoder.decode(value, {stream: true});
      }
      content += decoder.decode();
    } catch (error) {
      await reader.cancel().catch(() => {});
      if (error.code === 'SNAPSHOT_LIMIT' || error.name === 'AbortError') throw error;
      throw fail('The Nabu server could not be reached.', 'INVALID_RESPONSE', 503);
    } finally { reader.releaseLock(); }
    let value;
    try { value = JSON.parse(content); } catch { throw fail('The Nabu server could not be reached.', 'INVALID_RESPONSE', 503); }
    if (!response.ok) {
      const messages = {401: 'Sign in to Nabu, then refresh this map.', 403: 'Your session changed. Refresh the map.',
        409: 'Your account or vocabulary changed. Refresh the map.', 413: 'This view supports up to 5,000 words within a 64 MiB and bounded JSON-history budget. Your complete Nabu library is retained.',
        422: 'A saved record cannot be represented safely in this map. Your Nabu library is retained.',
        429: 'Give Nabu a moment, then refresh the map.', 503: 'The configured embedding model is unavailable. Your Nabu library is retained.'};
      throw fail(messages[response.status] || 'The vocabulary map could not be loaded. Try again.',
        response.status === 401 ? 'SIGN_IN_REQUIRED' : 'REQUEST_FAILED', response.status);
    }
    return value;
  }
  const active = run => run === epoch;
  async function confirm(expected, run, signal) {
    if (!active(run) || signal?.aborted) throw stale();
    const actual = checkedSession(await json('/api/session', {signal}));
    if (!active(run) || !same(expected, actual)) throw stale();
  }
  async function refresh({expectedSession = null, savedCard = null} = {}) {
    clear('Checking your Nabu account…');
    const run = epoch, abort = controller = new AbortController();
    try {
      const expected = checkedSession(await json('/api/session', {signal: abort.signal}));
      if (!active(run)) return null;
      if (expectedSession && !same(expectedSession, expected)) throw stale();
      const raw = await json('/api/vocabulary-map', {signal: abort.signal, headers: {'X-Nabu-Account': expected.user.id}});
      await confirm(expected, run, abort.signal);
      const profile = parseAccountSnapshot(raw, expected.user.id);
      if (!active(run)) return null;
      if (savedCard) {
        const saved = profile.nodes.find(node => node.id === savedCard.id);
        if (!saved || saved.label !== savedCard.front || saved.gloss !== savedCard.back
            || saved.language !== savedCard.sourceLang || saved.glossLanguage !== savedCard.targetLang)
          throw invalidSave();
      }
      session = expected; current = raw;
      onSnapshot({profile, snapshot: structuredClone(raw)});
      return profile;
    } catch (error) {
      if (!active(run)) return null;
      clear(error.message || 'The connection was interrupted. Refresh the map.');
      throw error;
    }
  }
  async function saveCard(card) {
    if (!session) throw fail('Sign in and load your vocabulary before saving.', 'SIGN_IN_REQUIRED', 401);
    const expected = session, run = epoch, signal = controller?.signal;
    const binding = current?.metadata?.libraryBinding;
    if (!binding || binding.accountId !== expected.user.id || !Number.isSafeInteger(binding.libraryGeneration))
      throw fail('Refresh this map from the current Nabu server before saving.', 'LIBRARY_GENERATION_REQUIRED', 428);
    // Keep the original epoch across preflight and transport. A library clear
    // must reject this prepared save, even when the login did not change.
    const libraryGeneration = binding.libraryGeneration;
    try {
      await confirm(expected, run, signal);
      const result = await json('/api/library/cards', {method: 'POST', signal,
        headers: {'X-Nabu-Account': expected.user.id, 'X-CSRF-Token': expected.csrf, 'Content-Type': 'application/json'},
        body: JSON.stringify({cards: [card], libraryGeneration})});
      await confirm(expected, run, signal);
      const saved = result?.cards?.[0];
      if (!Array.isArray(result?.cards) || result.cards.length !== 1
          || typeof saved?.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(saved.id)
          || typeof saved.front !== 'string' || typeof saved.back !== 'string'
          || !codes.includes(saved.sourceLang) || !codes.includes(saved.targetLang) || saved.sourceLang === saved.targetLang
          || ![0, 1].includes(result.added) || ![0, 1].includes(result.duplicates) || result.added + result.duplicates !== 1)
        throw invalidSave();
      const refreshed = await refresh({expectedSession: expected, savedCard: saved});
      if (!refreshed) throw stale();
      return {card: result.cards[0], profile: refreshed};
    } catch (error) {
      if (active(run)) clear(error.message || 'The save could not be confirmed. Refresh the map.');
      throw error;
    }
  }
  async function exportSnapshot() {
    if (!current || !session) throw fail('Load your account vocabulary before exporting.', 'NO_SNAPSHOT');
    const expected = session, run = epoch, snapshot = current, signal = controller?.signal;
    try {
      await confirm(expected, run, signal);
      return structuredClone(snapshot);
    } catch (error) {
      if (active(run)) clear(error.message || 'The export could not be confirmed. Refresh the map.');
      throw error;
    }
  }
  return Object.freeze({refresh, clear, saveCard,
    exportSnapshot,
    get connected() { return !!session; },
  });
}
