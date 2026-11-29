/** Browser-local vocabulary intake and event projection.
 * Imported profile labels and payload owner fields never grant identity.
 * No embeddings, encounters, proficiency or authentication are inferred.
 */
import {normalizeLearnerSchedule,normalizeLearnerEvidence,parseAccountLearnerMetadata} from './learner-profile.mjs';
export const VOCABULARY_LIMITS = Object.freeze({
  maxNodes: 5000, maxBytes: 64 * 1024 * 1024, maxDepth: 24,
  maxValues: 2_200_000, maxDimensions: 4096, maxEvents: 100000,
});
const MAX_NODES = VOCABULARY_LIMITS.maxNodes;
const MAX_BYTES = VOCABULARY_LIMITS.maxBytes;
const MAX_DEPTH = VOCABULARY_LIMITS.maxDepth;
const MAX_VALUES = VOCABULARY_LIMITS.maxValues;
const MAX_DIMENSIONS = VOCABULARY_LIMITS.maxDimensions;
const MAX_DAYS = 365250;
const DAY_MS = 86400000;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

function fail(code, message) { throw Object.assign(new Error(message), {code}); }
function record(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    fail('INVALID_IMPORT', `${name} must be an object.`);
  }
  return value;
}
function wellFormed(value) {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = value.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}
function string(value, name, max = 1000, optional = false) {
  if (optional && value == null) return '';
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.length > max
      || !wellFormed(value) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    fail('INVALID_IMPORT', `${name} must be bounded, well-formed text.`);
  }
  return value;
}
function id(value, name = 'id', max = 200) {
  if (typeof value !== 'string' || value.length > max
      || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value) || FORBIDDEN.has(value)) {
    fail('INVALID_IMPORT', `${name} must be a safe stable identifier.`);
  }
  return value;
}
function integer(value, name, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail('INVALID_IMPORT', `${name} is out of range.`);
  return value;
}
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function scanJson(value) {
  let count = 0;
  const queue = [[value, 0]];
  while (queue.length) {
    const [current, depth] = queue.pop();
    if (++count > MAX_VALUES || depth > MAX_DEPTH) fail('IMPORT_LIMIT', 'The import is too large or deeply nested.');
    if (typeof current === 'number' && !Number.isFinite(current)) fail('INVALID_IMPORT', 'Non-finite JSON numbers are not accepted.');
    if (current && typeof current === 'object') {
      for (const key of Object.keys(current)) {
        if (FORBIDDEN.has(key)) fail('INVALID_IMPORT', 'Unsafe object keys are not accepted.');
        queue.push([current[key], depth + 1]);
      }
    }
  }
  return count;
}
function language(value, supported) {
  if (typeof value !== 'string' || !supported.has(value)) fail('UNSUPPORTED_LANGUAGE', `Unsupported language: ${String(value)}.`);
  return value;
}
function modelSpec(input) {
  if (input == null) return null;
  record(input, 'embeddingModel');
  const modelId = string(input.id, 'embeddingModel.id', 256);
  if (modelId.trim() !== modelId || /[\r\n\t]/u.test(modelId)) fail('INVALID_VECTOR', 'The embedding model ID must be exact and whitespace-free at its boundaries.');
  const dimension = integer(input.dimension ?? input.dimensions, 'embeddingModel.dimension', 1, MAX_DIMENSIONS);
  if (input.dimension != null && input.dimensions != null && input.dimension !== input.dimensions) {
    fail('INVALID_VECTOR', 'Conflicting embedding dimensions.');
  }
  const provenance = input.provenance == null ? 'imported; not independently validated'
    : string(input.provenance, 'embeddingModel.provenance', 2000);
  return {id: modelId, dimension, dimensions: dimension, provenance, normalized: true};
}
function vector(input, model, modelId, embeddingModelId) {
  for (const declaredId of [modelId, embeddingModelId]) {
    if (declaredId != null && (!model || declaredId !== model.id)) fail('MIXED_EMBEDDINGS', 'All vectors must use the declared embedding model.');
  }
  if (input == null) return null;
  if (!model) fail('INVALID_VECTOR', 'Vectors require a declared common embedding model.');
  if (!Array.isArray(input) || input.length !== model.dimension) fail('INVALID_VECTOR', 'A vector has the wrong dimension.');
  let maximum = 0;
  for (let i = 0; i < input.length; i++) {
    if (!Object.hasOwn(input, i) || typeof input[i] !== 'number' || !Number.isFinite(input[i])) {
      fail('INVALID_VECTOR', 'Every vector component must be a finite number.');
    }
    maximum = Math.max(maximum, Math.abs(input[i]));
  }
  if (!maximum) fail('INVALID_VECTOR', 'Zero vectors do not have cosine similarity.');
  const scaled = input.map(value => value / maximum);
  const norm = Math.sqrt(scaled.reduce((sum, value) => sum + value * value, 0));
  // A previously normalized vector is already unit length to floating-point
  // precision. Preserve its exact components so repeated import/export cycles
  // do not change their decimal representations or the interchange byte count.
  if (Math.abs(maximum * norm - 1) <= 8 * Number.EPSILON * input.length) return input.slice();
  return scaled.map(value => value / norm);
}
function ensureUnique(nodes) {
  const ids = new Set();
  for (const node of nodes) {
    if (ids.has(node.id)) fail('DUPLICATE_NODE', `Duplicate vocabulary ID: ${node.id}.`);
    ids.add(node.id);
  }
}

function learnerSchedule(input,asOf=null){
  if(input.learnerSchedule!=null){
    const raw=record(input.learnerSchedule,'learnerSchedule');
    if(raw.schemaVersion!==1 || raw.snapshotOnly!==true)fail('INVALID_IMPORT','Unsupported learner scheduling snapshot.');
    if(raw.asOf!=null)integer(raw.asOf,'learnerSchedule.asOf',0,8_640_000_000_000_000);
    return normalizeLearnerSchedule(raw,{asOf:raw.asOf??asOf,provenance:'imported-scheduling'});
  }
  return normalizeLearnerSchedule(input,{asOf,provenance:'imported-scheduling'});
}

function boundedProfile(profile) {
  const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
  // Budget the complete normalized catalog, even though the UI exports only
  // owned nodes. Reserve the longest allowed destination profile ID, canonical
  // event flags, and presentation metadata that can change during reimport.
  const destinationId = 'p'.repeat(128);
  const demonstration = 'authored-demonstration';
  const provenance = profile.model && bytes(profile.model.provenance) > bytes(demonstration)
    ? profile.model.provenance : demonstration;
  const canonical = {
    schemaVersion: 1,
    profile: {id: destinationId, name: profile.label, scope: 'browser-local', isDemo: false},
    embeddingModel: profile.model ? {id: profile.model.id, dimension: profile.model.dimension, provenance} : null,
    nodes: profile.nodes.map(node => ({...node, firstSeenDay: MAX_DAYS,
      firstSeenKind: 'reported-encounter', provenance: 'imported-vocabulary'})),
    events: profile.events.map(event => ({...event, profileId: destinationId,
      masteryUpdated: false, automaticEvidenceTransfer: false})),
    ...(profile.learnerEvidence?{learnerEvidence:{...profile.learnerEvidence,profileId:destinationId,
      records:profile.learnerEvidence.records.map(event=>({...event,profileId:destinationId,
        binding:{...event.binding,profileId:destinationId}}))}}:{}),
    masteryUpdated: false, automaticEvidenceTransfer: false,
  };
  let requiredBytes = bytes(canonical) + 1; // The export's trailing newline.
  let requiredValues = scanJson(canonical);
  const savedIds = new Set(profile.events.filter(event => event.type === 'saved').map(event => event.nodeId));
  for (const node of profile.nodes) {
    if (savedIds.has(node.id)) continue;
    // saveWord permits one explicit browser save per previously unsaved node.
    // Once that save is present, its actual bytes replace this reservation;
    // reimport does not reserve the same saved node a second time.
    const reservedSave = {id: 'local-save-' + '0'.repeat(36), profileId: destinationId,
      nodeId: node.id, day: MAX_DAYS, type: 'saved', at: 8_640_000_000_000_000,
      provenance: 'explicit-browser-save', simulation: false,
      masteryUpdated: false, automaticEvidenceTransfer: false};
    requiredBytes += bytes(reservedSave) + 1;
    requiredValues += scanJson(reservedSave);
  }
  if (requiredBytes > MAX_BYTES || requiredValues > MAX_VALUES) {
    fail('IMPORT_LIMIT', 'Normalized vectors and vocabulary history exceed the supported 64 MiB or JSON-value budget. Import fewer words.');
  }
  return freeze(profile);
}

/**
 * Supported inputs:
 * A. Nabu backup {app:'nabu',version:1,cards,...}. No embeddings are invented.
 * B. {schemaVersion:1,embeddingModel:{id,dimension,provenance?},profile?:{name},nodes:[...]}
 * Output profileId is supplied by this app, never taken from an imported owner.
 */
export function parseVocabularyImport(text, {profileId, supportedLanguages, maxNodes = MAX_NODES} = {}) {
  const localId = id(profileId, 'profileId', 128);
  integer(maxNodes, 'maxNodes', 1, MAX_NODES);
  if (!Array.isArray(supportedLanguages) || !supportedLanguages.length
      || supportedLanguages.some(value => typeof value !== 'string' || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value))
      || new Set(supportedLanguages).size !== supportedLanguages.length) {
    fail('INVALID_REGISTRY', 'Supply the actual unique supported language codes.');
  }
  const supported = new Set(supportedLanguages);
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_BYTES) fail('IMPORT_LIMIT', 'Choose a JSON file no larger than 64 MiB.');
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { fail('INVALID_JSON', 'The file is not valid JSON.'); }
  scanJson(data); record(data, 'import');

  if (data.app === 'nabu') {
    if (data.version !== 1 || !Array.isArray(data.cards)) fail('INVALID_IMPORT', 'This is not a supported Nabu backup.');
    if (data.cards.length > maxNodes) fail('IMPORT_LIMIT', `Import no more than ${maxNodes} cards.`);
    let firstDay = Infinity;
    const exportedAt=typeof data.exportedAt==='string'?Date.parse(data.exportedAt):null;
    const nodes = data.cards.map(card => {
      record(card, 'card');
      const createdAt = integer(card.createdAt, 'card.createdAt', 0, 8_640_000_000_000_000);
      firstDay = Math.min(firstDay, Math.floor(createdAt / DAY_MS));
      const sourceLang = language(card.sourceLang, supported);
      const targetLang = language(card.targetLang, supported);
      if (sourceLang === targetLang) fail('INVALID_IMPORT', 'A Nabu card must retain distinct source and target languages.');
      if (card.archived != null && typeof card.archived !== 'boolean') fail('INVALID_IMPORT', 'Invalid card archive status.');
      const scheduling=learnerSchedule(card,Number.isSafeInteger(exportedAt)?exportedAt:null);
      return {id: id(card.id, 'card.id'), label: string(card.front, 'card.front', 10000),
        language: sourceLang, gloss: string(card.back, 'card.back', 10000), glossLanguage: targetLang,
        context: string(card.context, 'card.context', 1500, true),
        conceptId: card.conceptId ? id(card.conceptId, 'card.conceptId') : null,
        vector: null, modelId: null, sourceTimestamp: createdAt,
        archived: card.archived === true, provenance: 'imported-nabu-card',
        ...(scheduling?{learnerSchedule:scheduling}:{}),
        firstSeenKind: 'saved'};
    });
    ensureUnique(nodes);
    for (const node of nodes) node.firstSeenDay = Math.floor(node.sourceTimestamp / DAY_MS) - firstDay + 1;
    const events = nodes.map(node => ({id: `${localId}:saved:${node.id}`, profileId: localId,
      nodeId: node.id, day: node.firstSeenDay, type: 'saved', at: node.sourceTimestamp,
      provenance: 'nabu-card-createdAt'}));
    const maxDay = Math.max(1, ...events.map(event => event.day));
    if (maxDay > MAX_DAYS) fail('IMPORT_LIMIT', 'The saved-card timeline exceeds the supported range.');
    const label = data.settings?.alias ? string(data.settings.alias, 'settings.alias', 200) : 'Imported Nabu vocabulary';
    return boundedProfile({id: localId, label, isDemo: false, model: null, nodes, events, maxDay,
      source: {kind: 'nabu-backup', version: 1, authenticated: false,
        ownership: 'explicit-browser-local-profile', growthBasis: 'saved-card-createdAt',
        dayBoundary: 'UTC', timeOrigin: nodes.length ? firstDay * DAY_MS : null,
        sourceTimestamp: data.exportedAt == null ? null : string(data.exportedAt, 'exportedAt', 100),
        embeddings: 'missing', masteryImported: false,
        note: 'Saved timestamps do not establish first exposure or mastery. Archived cards remain marked as archived.'}});
  }

  if (data.schemaVersion !== 1 || !Array.isArray(data.nodes)) fail('INVALID_IMPORT', 'Use a vocabulary schemaVersion 1 export or a Nabu backup.');
  if (data.nodes.length > maxNodes) fail('IMPORT_LIMIT', `Import no more than ${maxNodes} nodes.`);
  const model = modelSpec(data.embeddingModel);
  const nodes = data.nodes.map(node => {
    record(node, 'node');
    const firstSeenDay = node.firstSeenDay == null ? 1 : integer(node.firstSeenDay, 'firstSeenDay', 1, MAX_DAYS);
    const embedding = vector(node.vector, model, node.modelId, node.embeddingModelId);
    if (node.archived != null && typeof node.archived !== 'boolean') fail('INVALID_IMPORT', 'Invalid node archive status.');
    const sourceTimestamp = node.sourceTimestamp == null ? null
      : integer(node.sourceTimestamp, 'node.sourceTimestamp', 0, 8_640_000_000_000_000);
    const scheduling=learnerSchedule(node);
    return {id: id(node.id, 'node.id'), label: string(node.label, 'node.label', 10000),
      language: language(node.language, supported), gloss: string(node.gloss, 'node.gloss', 10000, true),
      ...(node.glossLanguage != null ? {glossLanguage: language(node.glossLanguage, supported)} : {}),
      context: string(node.context, 'node.context', 1500, true),
      ...(node.sense!=null?{sense:string(node.sense,'node.sense',1500,true)}:{}),
      conceptId: node.conceptId == null ? null : id(node.conceptId, 'node.conceptId'),
      vector: embedding, modelId: embedding ? model.id : null, firstSeenDay,
      firstSeenKind: node.firstSeenDay == null ? 'import-snapshot' : 'reported-encounter',
      provenance: 'imported-vocabulary', sourceTimestamp, archived: node.archived === true,
      ...(scheduling?{learnerSchedule:scheduling}:{})};
  });
  ensureUnique(nodes);
  if (data.profile != null) record(data.profile, 'profile');
  const label = data.profile?.name ? string(data.profile.name, 'profile.name', 200) : 'Imported vocabulary';
  if(data.metadata?.learnerProfiles!=null){
    // An account export is still an untrusted, browser-local import here. The
    // server-shaped envelope is checked for internal target consistency only;
    // neither its original owner ID nor provenance grants authentication.
    record(data.metadata,'metadata');
    const sourceId=id(data.profile?.id,'profile.id',128);
    const schedules=parseAccountLearnerMetadata(data.metadata.learnerProfiles,{profileId:sourceId,nodes});
    for(const node of nodes){
      const raw=schedules.get(node.id);
      const incoming=raw?normalizeLearnerSchedule(raw,{asOf:raw.asOf,provenance:'imported-scheduling'}):null;
      if(node.learnerSchedule && JSON.stringify(node.learnerSchedule)!==JSON.stringify(incoming))
        fail('INVALID_IMPORT','The per-word and account-export scheduling snapshots disagree.');
      if(incoming)node.learnerSchedule=incoming;
    }
  }
  let events, importedSourceProfileId = null, growthBasis;
  if (Object.hasOwn(data, 'events')) {
    // Event-bearing exports declare their old local profile solely to validate
    // internal consistency. It never becomes the destination or an identity.
    if (!data.profile || typeof data.profile.id !== 'string') fail('INVALID_IMPORT', 'Event bundles require a declared profile.id.');
    importedSourceProfileId = id(data.profile.id, 'profile.id', 128);
    const history = projectVocabulary({profileId: importedSourceProfileId,
      nodes, events: data.events, day: MAX_DAYS});
    events = data.events.map(event => {
      if (event.simulation != null && typeof event.simulation !== 'boolean') fail('INVALID_IMPORT', 'Invalid event simulation flag.');
      return {id: event.id, profileId: localId, nodeId: event.nodeId, day: event.day, type: event.type,
        ...(event.at != null ? {at: event.at} : {}),
        provenance: event.provenance == null ? 'imported-event-bundle'
          : string(event.provenance, 'event.provenance', 2000),
        ...(event.simulation != null ? {simulation: event.simulation} : {}),
        masteryUpdated: false, automaticEvidenceTransfer: false};
    });
    const earliestByNode = new Map();
    for (const event of events) {
      const earlier = earliestByNode.get(event.nodeId);
      if (!earlier || event.day < earlier.day
          || event.day === earlier.day && event.id.localeCompare(earlier.id, 'en') < 0) {
        earliestByNode.set(event.nodeId, event);
      }
    }
    for (const node of nodes) {
      node.firstSeenDay = history.firstSeenDay[node.id] ?? null;
      const earliest = earliestByNode.get(node.id);
      node.firstSeenKind = earliest ? (earliest.type === 'saved' ? 'saved' : 'reported-encounter') : 'not-in-history';
    }
    growthBasis = 'imported-scoped-event-history';
  } else {
    events = nodes.map(node => ({id: `${localId}:import:${node.id}`, profileId: localId,
      nodeId: node.id, day: node.firstSeenDay,
      type: node.firstSeenKind === 'reported-encounter' ? 'encounter' : 'saved',
      provenance: node.firstSeenKind === 'reported-encounter' ? 'user-supplied-unverified' : 'import-snapshot-placement'}));
    growthBasis = 'declared-firstSeenDay-or-import-day-one';
  }
  if(data.learnerEvidence!=null && !data.profile?.id)fail('INVALID_IMPORT','Learner observations require a declared source profile.id.');
  const learnerEvidence=normalizeLearnerEvidence(data.learnerEvidence,{nodes,
    sourceProfileId:data.profile?.id,profileId:localId,provenance:'imported-unverified'});
  const maxDay=Math.max(events.reduce((maximum,event)=>Math.max(maximum,event.day),1),
    learnerEvidence?.records.reduce((maximum,event)=>Math.max(maximum,event.day),1)||1);
  // Vocabulary growth may use relative days (including explicit browser saves)
  // while observations declare their own checked UTC origin. Never rewrite a
  // real save timestamp to force it onto a fictional or relative chronology.
  return boundedProfile({id: localId, label, isDemo: false, model, nodes, events,maxDay,
    ...(learnerEvidence?{learnerEvidence}:{}),
    source: {kind: 'vocabulary-vector-import', schemaVersion: 1, authenticated: false,
      ownership: 'explicit-browser-local-profile', growthBasis,
      importedSourceProfileId,
      embeddings: model ? 'user-supplied; semantic-model-not-independently-validated' : 'missing',
      masteryImported: false,
      note: importedSourceProfileId
        ? 'The source profile ID is untrusted import metadata. Its history is validated, then rebound to this new local profile; no identity or proficiency is imported.'
        : 'Imported owner fields and claimed proficiency are ignored. Missing event dates are placed at import Day 1.'}});
}

/** Pure, scoped projection. Every event must belong to the requested profile. */
export function projectVocabulary({profileId, nodes, events, day} = {}) {
  id(profileId, 'profileId', 128);
  integer(day, 'day', 0, MAX_DAYS);
  if (!Array.isArray(nodes) || nodes.length > MAX_NODES || !Array.isArray(events) || events.length > VOCABULARY_LIMITS.maxEvents) {
    fail('IMPORT_LIMIT', 'Vocabulary or event input is not a bounded array.');
  }
  const nodeIds = new Set();
  for (let i = 0; i < nodes.length; i++) {
    if (!Object.hasOwn(nodes, i)) fail('INVALID_IMPORT', 'Sparse node arrays are not accepted.');
    record(nodes[i], 'node'); const nodeId = id(nodes[i].id, 'node.id');
    if (nodeIds.has(nodeId)) fail('DUPLICATE_NODE', 'Duplicate node IDs are not accepted.');
    nodeIds.add(nodeId);
  }
  const eventIds = new Set(), valid = [];
  let maxDay = 1;
  for (let i = 0; i < events.length; i++) {
    if (!Object.hasOwn(events, i)) fail('INVALID_IMPORT', 'Sparse event arrays are not accepted.');
    const event = record(events[i], 'event');
    if (event.profileId !== profileId) fail('CROSS_PROFILE_EVENT', 'An event belongs to another local profile.');
    const eventId = id(event.id, 'event.id', 600);
    if (eventIds.has(eventId)) fail('DUPLICATE_EVENT', 'Duplicate event identities are not accepted.');
    eventIds.add(eventId);
    const nodeId = id(event.nodeId, 'event.nodeId');
    if (!nodeIds.has(nodeId)) fail('UNKNOWN_NODE', 'An event references an unavailable vocabulary node.');
    const atDay = integer(event.day, 'event.day', 1, MAX_DAYS);
    if (!['saved', 'encounter'].includes(event.type)) fail('INVALID_IMPORT', 'Unknown vocabulary event type.');
    if (event.at != null) integer(event.at, 'event.at', 0, 8_640_000_000_000_000);
    maxDay = Math.max(maxDay, atDay);
    if (atDay <= day) valid.push({nodeId, day: atDay, type: event.type, id: eventId});
  }
  valid.sort((a, b) => a.day - b.day || a.id.localeCompare(b.id, 'en'));
  const owned = new Set(), saved = new Set(), encounterCounts = Object.create(null), firstSeenDay = Object.create(null);
  for (const event of valid) {
    owned.add(event.nodeId);
    if (firstSeenDay[event.nodeId] == null) firstSeenDay[event.nodeId] = event.day;
    if (event.type === 'saved') saved.add(event.nodeId);
    else encounterCounts[event.nodeId] = (encounterCounts[event.nodeId] || 0) + 1;
  }
  return freeze({ownedIds: [...owned], savedIds: [...saved], encounterCounts, firstSeenDay, maxDay});
}
