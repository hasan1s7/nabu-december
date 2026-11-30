/**
 * Data boundary for Patrick's 28 November view exports.
 * No renderer, authentication, provider, persistence, scheduler or grader.
 * Hosts must supply their real supported-language registry and authenticated
 * transport. These envelopes do not replace the existing Nabu V1 wire schema.
 */
export const CONTRACT_VERSION = 'patrick-view-intake-2026-11-28-v1';
const MAX_TEXT = 1_000_000;
const MAX_RANGES = 64;
const encoder = new TextEncoder();

function fail(code, message) { throw Object.assign(new Error(message), {code}); }
function text(value, name, max = 256) {
  if (typeof value !== 'string' || !value.length || value.length > max || !value.isWellFormed()
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    fail('INVALID_INPUT', `${name} must be bounded, well-formed text.`);
  }
  return value;
}
function identifier(value, name) {
  text(value, name);
  if (value.trim() !== value || /[\r\n\t]/u.test(value)) fail('INVALID_INPUT', `${name} must be an exact identifier.`);
  return value;
}
function record(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    fail('INVALID_INPUT', `${name} must be a plain object.`);
  }
  return value;
}
function keys(value, names, name) {
  record(value, name);
  if (Object.keys(value).some(k => !names.includes(k))) fail('INVALID_INPUT', `${name} contains an unknown field.`);
}
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
async function digest(domain, value) {
  const bytes = encoder.encode(JSON.stringify([CONTRACT_VERSION, domain, value]));
  if (!globalThis.crypto?.subtle) fail('CRYPTO_UNAVAILABLE', 'SHA-256 requires WebCrypto.');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
}
function stamp(value) {
  if (!Number.isSafeInteger(value) || value < 0) fail('INVALID_INPUT', 'at must be an integer epoch millisecond timestamp.');
  return value;
}
function hash(value, name) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail('INVALID_INPUT', `${name} must be a SHA-256 digest.`);
  return value;
}
function authority(input) {
  keys(input, ['userId', 'tenantId', 'connectionEpoch'], 'authority');
  return {
    userId: identifier(input.userId, 'userId'),
    tenantId: input.tenantId === null ? null : identifier(input.tenantId, 'tenantId'),
    connectionEpoch: identifier(input.connectionEpoch, 'connectionEpoch'),
  };
}
function commonOccurrence(value) {
  record(value, 'occurrence');
  return {
    sourceId: identifier(value.sourceId, 'sourceId'),
    revisionId: hash(value.revisionId, 'revisionId'),
    occurrenceId: hash(value.occurrenceId, 'occurrenceId'),
    language: identifier(value.language, 'language'),
  };
}

/** Original text is never trimmed, case-folded, transliterated or normalized. */
export async function createSource(input, supportedLanguages) {
  keys(input, ['sourceId', 'language', 'text'], 'source');
  if (!Array.isArray(supportedLanguages) || !supportedLanguages.length
      || supportedLanguages.some(v => typeof v !== 'string')
      || new Set(supportedLanguages).size !== supportedLanguages.length) {
    fail('INVALID_REGISTRY', 'Supply the actual unique language codes from the host registry.');
  }
  const sourceId = identifier(input.sourceId, 'sourceId');
  const language = identifier(input.language, 'language');
  if (!supportedLanguages.includes(language)) fail('UNSUPPORTED_LANGUAGE', 'The host does not declare this language.');
  const content = text(input.text, 'text', MAX_TEXT);
  const revisionId = await digest('source-revision', [language, content]);
  return freeze({schemaVersion: 1, sourceId, revisionId, language, text: content});
}

function safeBoundary(content, index) {
  if (index <= 0 || index >= content.length) return true;
  const left = content.charCodeAt(index - 1), right = content.charCodeAt(index);
  return !(left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff);
}

/** UTF-16 source offsets, with explicit discontinuous ranges and exact surfaces. */
export async function createOccurrence(source, ranges) {
  keys(source, ['schemaVersion', 'sourceId', 'revisionId', 'language', 'text'], 'source');
  if (source.schemaVersion !== 1) fail('INVALID_SOURCE', 'Unsupported source schema.');
  const sourceId = identifier(source.sourceId, 'sourceId');
  const language = identifier(source.language, 'language');
  const content = text(source.text, 'text', MAX_TEXT);
  const revisionId = hash(source.revisionId, 'revisionId');
  // Snapshot every caller-owned field before the first await.
  if (!Array.isArray(ranges) || !ranges.length || ranges.length > MAX_RANGES) fail('INVALID_RANGES', 'Provide 1 to 64 source ranges.');
  for (let i = 0; i < ranges.length; i++) {
    if (!Object.hasOwn(ranges, i)) fail('INVALID_RANGES', 'Every range must be explicitly present.');
  }
  let endOfPrevious = -1;
  const copies = ranges.map(range => {
    keys(range, ['start', 'end'], 'range');
    const {start, end} = range;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start
        || end > content.length || start < endOfPrevious
        || !safeBoundary(content, start) || !safeBoundary(content, end)) {
      fail('INVALID_RANGES', 'Ranges must be ordered, disjoint and within exact Unicode source boundaries.');
    }
    endOfPrevious = end;
    return {start, end, text: content.slice(start, end)};
  });
  if (await digest('source-revision', [language, content]) !== revisionId) fail('STALE_SOURCE', 'Source text no longer matches its revision.');
  const occurrenceId = await digest('occurrence', [sourceId, revisionId, language, copies.map(({start, end}) => [start, end])]);
  return freeze({schemaVersion: 1, sourceId, revisionId, occurrenceId, language, offsetUnit: 'utf16', ranges: copies});
}

/** Stable only within this exact authored pack. This is not a semantic alias. */
export async function prototypeNodeId({artifactSha256, language, kind, legacyId}) {
  const artifact = hash(artifactSha256, 'artifactSha256');
  const lang = identifier(language, 'language');
  const type = identifier(kind, 'kind');
  const legacy = text(legacyId, 'legacyId', 2048);
  return `prototype:${await digest('prototype-node', [artifact, lang, type, legacy])}`;
}

/** A manual mark is an intention/self-report. It never becomes an assessment. */
export function makeManualMark({eventId, occurrence, mark, at}) {
  if (!['unsorted', 'study', 'known'].includes(mark)) fail('INVALID_INPUT', 'Unknown manual mark.');
  return freeze({
    schemaVersion: 1, contractVersion: CONTRACT_VERSION,
    eventId: identifier(eventId, 'eventId'), kind: 'manual-mark',
    ...commonOccurrence(occurrence), mark, at: stamp(at),
    provenance: 'learner-self-report', assessment: null,
    masteryUpdated: false, automaticEvidenceTransfer: false, productMode: null,
  });
}

/** Preserve what was observed in the prototype, without interpreting proficiency. */
export function makePrototypeAttempt({eventId, artifactSha256, termId, ladderVersion,
  rungId, exerciseKey, responseMode, result, assistance, at}) {
  if (!['selection', 'typing', 'tile-order', 'drawing', 'self-report', 'generic-demo'].includes(responseMode)) {
    fail('INVALID_INPUT', 'The actual response mode is required.');
  }
  if (![true, false, null].includes(result)) fail('INVALID_INPUT', 'Result must be a reported boolean or null.');
  if (!['reported-used', 'reported-none', 'unknown'].includes(assistance)) fail('INVALID_INPUT', 'Explicit assistance status is required.');
  return freeze({
    schemaVersion: 1, contractVersion: CONTRACT_VERSION,
    eventId: identifier(eventId, 'eventId'), kind: 'prototype-attempt',
    artifactSha256: hash(artifactSha256, 'artifactSha256'),
    termId: identifier(termId, 'termId'), ladderVersion: identifier(ladderVersion, 'ladderVersion'),
    rungId: identifier(rungId, 'rungId'), exerciseKey: identifier(exerciseKey, 'exerciseKey'),
    responseMode, reportedResult: result, assistance, at: stamp(at),
    simulation: true, assessmentEligible: false, sourceOccurrenceId: null,
    masteryUpdated: false, automaticEvidenceTransfer: false, productMode: null,
  });
}

/** This request identity travels inside the existing authenticated host transport. */
export function assistanceRequest({requestId, occurrence, owner, kind}) {
  if (!['card', 'translation', 'scribe', 'pictogram'].includes(kind)) fail('INVALID_INPUT', 'Unknown assistance kind.');
  return freeze({schemaVersion: 1, contractVersion: CONTRACT_VERSION,
    requestId: identifier(requestId, 'requestId'), ...commonOccurrence(occurrence),
    authority: authority(owner), kind});
}

/** Bind a result to the request and current view; never match by array position. */
export function assertCurrentReply({request, reply, currentOccurrence, currentOwner, activeRequestId}) {
  keys(request, ['schemaVersion', 'contractVersion', 'requestId', 'sourceId', 'revisionId',
    'occurrenceId', 'language', 'authority', 'kind'], 'request');
  record(reply, 'reply');
  if (request.contractVersion !== CONTRACT_VERSION || request.schemaVersion !== 1) fail('INVALID_INPUT', 'Unsupported request contract.');
  identifier(request.requestId, 'requestId');
  if (!['card', 'translation', 'scribe', 'pictogram'].includes(request.kind)) fail('INVALID_INPUT', 'Unknown assistance kind.');
  if (reply.schemaVersion !== 1) fail('MISMATCHED_REPLY', 'Unsupported reply schema.');
  if (activeRequestId !== request.requestId) fail('STALE_REPLY', 'This request has been superseded or cancelled.');
  const expected = commonOccurrence(request);
  const current = commonOccurrence(currentOccurrence);
  const originalOwner = authority(request.authority), owner = authority(currentOwner);
  for (const key of Object.keys(expected)) {
    if (reply[key] !== expected[key]) fail('MISMATCHED_REPLY', `Reply ${key} does not match the request.`);
    if (current[key] !== expected[key]) fail('STALE_REPLY', 'The view has moved to a different source revision or occurrence.');
  }
  if (reply.requestId !== request.requestId || reply.kind !== request.kind
      || reply.contractVersion !== request.contractVersion) fail('MISMATCHED_REPLY', 'Reply identity does not match the request.');
  const echoed = authority(reply.authority);
  for (const key of Object.keys(owner)) {
    if (echoed[key] !== originalOwner[key]) fail('MISMATCHED_REPLY', 'Reply authority does not match the request.');
    if (owner[key] !== originalOwner[key]) fail('STALE_REPLY', 'The account, scope or connection changed.');
  }
  return true;
}
