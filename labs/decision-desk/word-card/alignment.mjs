// Ranges refer to Unicode scalars in the exact edition. UI ranges use UTF-16
// only at the DOM boundary; display text is never reconstructed from tokens.
import {locateOccurrence} from '../source-anchor.mjs';
import {createIncidenceIndex} from '../kernel.mjs';

export const ALIGNMENT_SCHEMA = 'nabu.alignment/1';
const pinSchema = 'nabu.alignment-pin/1';
export const targetFamilies = Object.freeze([
  'word/sense', 'form/grammar', 'sentence structure', 'discourse', 'situated use',
]);
const kinds = ['source', 'transliteration', 'literal', 'translation', 'grammar'];
const levels = ['lexical', 'morphology', 'syntax', 'context', 'phrase'];
const prepared = new WeakSet();
const scalarCount = value => Array.from(value).length;
const key = (...parts) => JSON.stringify(parts);

function requireValue(condition, message) {
  if (!condition) throw new Error('Alignment: ' + message);
}
function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function ids(records, name) {
  requireValue(Array.isArray(records), name + ' must be a list');
  const result = new Set();
  for (const record of records) {
    requireValue(nonempty(record?.id) && !result.has(record.id), 'invalid or duplicate ' + name + ' ID: ' + record?.id);
    result.add(record.id);
  }
  return result;
}
function validateDirection(dir) {
  return ['ltr', 'rtl', 'auto'].includes(dir);
}

// For pack authors only. Repeated text requires explicitly authored coordinates.
// Calling code must never use this helper to relocate an existing pin.
export function uniquePiece(lines, lineId, quote, role = 'meaning') {
  const matches = lines.filter(item => item.id === lineId);
  requireValue(matches.length === 1 && typeof quote === 'string' && quote.length > 0, 'missing line or empty quote');
  const text = matches[0].text;
  const index = text.indexOf(quote);
  requireValue(index >= 0 && text.indexOf(quote, index + 1) < 0, 'quote must occur exactly once on ' + lineId + ': ' + quote);
  const start = scalarCount(text.slice(0, index));
  return {line:lineId, start, end:start + scalarCount(quote), quote, role};
}

export function toScalarOffset(text, utf16) {
  if (typeof text !== 'string' || !Number.isSafeInteger(utf16) || utf16 < 0 || utf16 > text.length) return null;
  if (utf16 > 0 && /[\uD800-\uDBFF]/u.test(text[utf16 - 1]) && /[\uDC00-\uDFFF]/u.test(text[utf16] || '')) return null;
  return scalarCount(text.slice(0, utf16));
}

function verifyPiece(doc, line, piece) {
  const chars = Array.from(line.text);
  const annotation = {
    id:piece.occurrenceId, segmentId:line.id, start:piece.start, end:piece.end, quote:piece.quote,
    prefix:chars.slice(0, piece.start).join(''), suffix:chars.slice(piece.end).join(''),
  };
  return locateOccurrence({id:doc.id, version:doc.edition, segments:[line], annotations:[annotation]},
    {contentId:doc.id, version:doc.edition, annotationId:piece.occurrenceId});
}

export function prepareAlignment(input) {
  if (prepared.has(input)) return input;
  requireValue(input && (!input.schema || input.schema === ALIGNMENT_SCHEMA), 'unrecognized contract version');
  requireValue(input.rangeUnit === undefined || input.rangeUnit === 'unicode-scalar', 'unsupported offset unit');
  const doc = structuredClone(input);
  for (const field of ['id','lang','script','register','title']) requireValue(nonempty(doc[field]), 'missing ' + field);
  requireValue(validateDirection(doc.dir), 'invalid source direction');
  requireValue((Number.isSafeInteger(doc.edition) && doc.edition > 0) || nonempty(doc.edition), 'missing edition');
  const lineIds = ids(doc.lines, 'line');
  requireValue(doc.lines.some(line => line.kind === 'source'), 'source line missing');
  for (const line of doc.lines) {
    requireValue(kinds.includes(line.kind) && nonempty(line.lang) && typeof line.text === 'string', 'invalid line ' + line.id);
    if (line.kind === 'source') requireValue(line.lang === doc.lang, 'source language mismatch');
    if (line.kind === 'transliteration') requireValue(nonempty(line.convention), 'specify the transliteration convention');
    if (line.dir === undefined) line.dir = line.kind === 'source' ? doc.dir : 'auto';
    requireValue(validateDirection(line.dir), 'invalid line direction');
  }
  const targetIds = ids(doc.targets, 'target');
  for (const target of doc.targets) {
    requireValue(['term','form','construction'].includes(target.type) && targetFamilies.includes(target.family) &&
      nonempty(target.label), 'invalid target ' + target.id);
  }
  ids(doc.relations, 'relation');
  for (const relation of doc.relations) {
    requireValue(levels.includes(relation.level), 'invalid level on ' + relation.id);
    requireValue(Array.isArray(relation.targets) && relation.targets.every(id => targetIds.has(id)) &&
      new Set(relation.targets).size === relation.targets.length, 'unknown or duplicate target on ' + relation.id);
    requireValue(relation.explanations && Object.keys(relation.explanations).length > 0 &&
      Object.values(relation.explanations).every(nonempty), 'missing explanation on ' + relation.id);
    requireValue(Array.isArray(relation.pieces), 'pieces missing on ' + relation.id);
    const ports = new Set();
    for (const piece of relation.pieces) {
      requireValue(lineIds.has(piece.line) && ['meaning','cue'].includes(piece.role), 'unknown line or role on ' + relation.id);
      if (piece.dir !== undefined) requireValue(validateDirection(piece.dir), 'invalid span direction');
      const line = doc.lines.find(item => item.id === piece.line);
      // The same range can participate in multiple features. Its identity is
      // independent of relation ordering, help language, and UI tokenization.
      piece.occurrenceId = key('range', doc.id, doc.edition, line.id, piece.start, piece.end);
      const port = key(piece.occurrenceId, piece.role);
      requireValue(!ports.has(port), 'duplicate port on ' + relation.id);
      ports.add(port);
      const verified = verifyPiece(doc, line, piece);
      requireValue(verified.status === 'located', 'unverified piece on ' + relation.id + ': ' + verified.status);
    }
  }
  for (const edge of doc.edges || []) {
    requireValue(targetIds.has(edge.from) && targetIds.has(edge.to) && nonempty(edge.type), 'invalid typed target edge');
  }
  doc.schema = ALIGNMENT_SCHEMA;
  doc.rangeUnit = 'unicode-scalar';
  prepared.add(doc);
  return freeze(doc);
}

export function resolveTap(doc, lineId, scalar) {
  if (!Number.isSafeInteger(scalar) || scalar < 0) return [];
  return doc.relations.filter(relation => relation.pieces.some(piece =>
    piece.line === lineId && piece.start <= scalar && scalar < piece.end));
}

// Partition only at recorded boundaries, preserving bidi order, spaces and
// combining marks in each slice. Overlapping relations keep separate roles.
export function segmentsFor(doc, lineId) {
  const line = doc.lines.find(line => line.id === lineId);
  if (!line) return [];
  const chars = Array.from(line.text);
  const boundaries = new Set([0, chars.length]);
  const pieces = [];
  for (const relation of doc.relations) {
    for (const piece of relation.pieces) {
      if (piece.line !== lineId) continue;
      boundaries.add(piece.start);
      boundaries.add(piece.end);
      pieces.push({relationId:relation.id, piece});
    }
  }
  const sorted = [...boundaries].sort((a,b) => a-b);
  return sorted.slice(1).map((end,i) => {
    const start = sorted[i];
    const active = pieces.filter(({piece}) => piece.start <= start && end <= piece.end);
    const hits = active.map(({relationId,piece}) => ({relationId,role:piece.role,occurrenceId:piece.occurrenceId}));
    const directions = new Set(active.map(({piece}) => piece.dir).filter(Boolean));
    const languages = new Set(active.map(({piece}) => piece.lang).filter(Boolean));
    return {text:chars.slice(start,end).join(''), start, end, relations:[...new Set(hits.map(hit => hit.relationId))], hits,
      dir:directions.size === 1 ? [...directions][0] : line.dir,
      lang:languages.size === 1 ? [...languages][0] : line.lang};
  });
}

export function makePin(doc, lineId, scalar) {
  const line = doc.lines.find(line => line.id === lineId);
  const segment = line && segmentsFor(doc, lineId).find(s => s.start <= scalar && scalar < s.end);
  if (!Number.isSafeInteger(scalar) || !segment?.hits.length) return null;
  const occurrenceId = key('range', doc.id, doc.edition, lineId, segment.start, segment.end);
  return freeze({schema:pinSchema, contentId:doc.id, sourceId:doc.id, version:doc.edition, edition:doc.edition,
    sourceLanguage:doc.lang, occurrenceId, lineId, scalar, relationIds:segment.relations,
    anchor:{unit:'unicode-scalar', start:segment.start, end:segment.end, quote:segment.text,
      lineText:line.text, sources:doc.lines.filter(l => l.kind === 'source').map(l => ({id:l.id,text:l.text})),
      hits:segment.hits}});
}

// Compare semantic fields so storage systems may reorder object keys without
// changing an anchor. Source line order is meaningful; declaration order is not.
function anchorSignature(anchor) {
  if (!anchor || !Array.isArray(anchor.sources) || !Array.isArray(anchor.hits)) return null;
  return key(anchor.unit, anchor.start, anchor.end, anchor.quote, anchor.lineText,
    anchor.sources.map(line => [line?.id, line?.text]),
    anchor.hits.map(hit => key(hit?.relationId, hit?.role, hit?.occurrenceId)).sort());
}

export function restorePin(doc, pin) {
  if (!doc || !pin || pin.schema !== pinSchema || pin.contentId !== doc.id || pin.sourceId !== doc.id ||
    pin.edition !== doc.edition || pin.version !== doc.edition)
    return {status:'different_source_version'};
  const line = doc.lines.find(line => line.id === pin.lineId);
  if (!line) return {status:'unknown_segment'};
  if (!Number.isSafeInteger(pin.scalar) || pin.scalar < 0 || pin.scalar >= scalarCount(line.text))
    return {status:'invalid_offset'};
  const current = makePin(doc, pin.lineId, pin.scalar);
  if (!current || current.occurrenceId !== pin.occurrenceId || current.sourceLanguage !== pin.sourceLanguage ||
    anchorSignature(current.anchor) !== anchorSignature(pin.anchor) || !Array.isArray(pin.relationIds) ||
    key([...current.relationIds].sort()) !== key([...pin.relationIds].sort()))
    return {status:'source_changed'};
  return {status:'located', lineId:pin.lineId, scalar:pin.scalar, occurrenceId:current.occurrenceId, pin:current};
}

// Incidence factors retain the relation as a whole. Only direct declared target
// memberships feed selection; graph neighbors never imply learner evidence.
export function buildAlignmentGraph(inputs) {
  const docs = inputs.map(prepareAlignment);
  const targets = new Map(), analyses = new Map(), rangeIds = new Set();
  const nodes = [], sources = [], factors = [], editions = new Map();
  function association(id, type, sourceId, members) {
    return {id,type,semantics:'association',status:'authored-unreviewed',provenanceRefs:[sourceId],members};
  }
  for (const doc of docs) {
    const sourceId = key('edition',doc.id,doc.edition);
    const versions = editions.get(doc.id) || [];
    requireValue(!versions.includes(doc.edition), 'duplicate source edition ' + doc.id);
    editions.set(doc.id,[...versions,doc.edition]);
    sources.push({sourceId,lineageId:doc.id,locator:doc.id,kind:doc.provenance?.kind || 'authored example',
      provenance:doc.provenance || {}});
    for (const target of doc.targets) {
      const old = targets.get(target.id);
      if (old) {
        requireValue(old.type === target.type && old.family === target.family && old.language === doc.lang,
          'conflicting target ' + target.id);
        continue;
      }
      const node = {...target,language:doc.lang};
      targets.set(target.id,node);
      nodes.push(node);
    }
    for (const relation of doc.relations) {
      const id = key('analysis',doc.id,doc.edition,relation.id);
      analyses.set(id,{docId:doc.id,edition:doc.edition,relationId:relation.id});
      nodes.push({id,type:'analysis',language:doc.lang,level:relation.level,provenanceRefs:[sourceId]});
      const members = [{nodeId:id,role:'analysis'}];
      for (const piece of relation.pieces) {
        if (!rangeIds.has(piece.occurrenceId)) {
          rangeIds.add(piece.occurrenceId);
          const line = doc.lines.find(line => line.id === piece.line);
          nodes.push({id:piece.occurrenceId,type:'occurrence',language:line.lang,lineId:line.id,
            start:piece.start,end:piece.end,quote:piece.quote,provenanceRefs:[sourceId]});
        }
        members.push({nodeId:piece.occurrenceId,role:piece.role});
      }
      if (members.length > 1) factors.push(association(key('pieces',id),'licenses-range',sourceId,members));
      if (relation.targets.length) factors.push(association(key('relation',id),'realizes-target',sourceId,
        [{nodeId:id,role:'analysis'}, ...relation.targets.map(nodeId => ({nodeId,role:'target'}))]));
    }
    for (const edge of doc.edges || []) factors.push(association(key('edge',sourceId,edge.from,edge.type,edge.to),edge.type, sourceId,
      [{nodeId:edge.from,role:'from'}, {nodeId:edge.to,role:'to'}]));
  }
  const index = createIncidenceIndex({schemaVersion:1,id:'nabu.alignment',version:ALIGNMENT_SCHEMA,nodes,factors,sources});
  function neighbors(id, role) {
    return index.incident(id,{relationTypes:['realizes-target']}).flatMap(factorId =>
      index.getFactor(factorId).members.filter(m => m.role === role).map(m => m.nodeId));
  }
  return Object.freeze({index,nodes:freeze(nodes),edges:freeze(factors),
    targetsFor(docId,relationId,edition) {
      const versions = editions.get(docId) || [];
      const version = edition ?? (versions.length === 1 ? versions[0] : null);
      return neighbors(key('analysis',docId,version,relationId),'target').map(id => index.getNode(id));
    },
    relationsFor(targetId) {
      return neighbors(targetId,'analysis').map(id => ({...analyses.get(id)}));
    }});
}
