import { uniquePiece } from '../alignment.mjs';

// Editorial notation only. The output contains checked, half-open Unicode scalar
// ranges. Whitespace, punctuation, and combining marks stay in the source.
export function line(id, kind, lang, text, metadata = {}) {
  return {id, kind, lang, text, ...metadata};
}

export function target(id, type, family, label) {
  return {id, type, family, label};
}

export function authorRelation(document) {
  return (key, level, targets, excerpts, en, fr, details = {}) => ({
    id: document.id + '/' + key,
    level,
    targets,
    pieces: excerpts.map(piece => Array.isArray(piece)
      ? uniquePiece(document.lines, ...piece)
      : piece),
    explanations: {en, fr},
    ...details
  });
}

// A move may demand more than it diagnoses. Authors override supports when a
// stimulus exposes an answer or the whole response cannot isolate a demand.
export function demand(targetId, skill, modality) {
  return {targetId, skill, modality};
}

export function authorMove(document, targetId) {
  return (key, move, spec) => {
    const reveal = move === 'reveal';
    const language = document.lang;
    const skill = spec.skill || (move === 'use' ? 'production' : 'recognition');
    const modality = spec.modality || (move === 'use' ? 'writing' : 'reading');
    const demands = spec.demands || [demand(targetId, skill, modality)];
    const contextId = spec.contextId || (reveal ? document.id : document.id + '/context/' + key);
    return {
      id: document.id + '/exercise/' + key, move,
      sourceLanguage: language, stimulusLanguage: spec.stimulusLanguage || language, promptLanguage: 'en',
      responseLanguage: spec.responseLanguage || (move === 'use' ? language : 'en'),
      targetIds: [...new Set(demands.map(item => item.targetId))], contextId,
      format: reveal ? 'reveal' : spec.options ? 'choice' : 'text',
      stimulus: spec.stimulus, prompt: spec.prompt,
      ...(spec.options && {options: spec.options}), ...(spec.hint && {hint: spec.hint}),
      answer: {status: spec.status || 'authored', accepted: spec.accepted || [], ...(spec.wrong && {wrong: spec.wrong})},
      demands,
      supports: spec.supports || (reveal || spec.status === 'draft' ? [] : demands),
      ambiguity: spec.ambiguity,
      ...(spec.exposureKeys && {exposureKeys:spec.exposureKeys}),
      ...(spec.discloses && {discloses:spec.discloses}),
      ...(spec.provenance && {provenance:spec.provenance}),
      ...(spec.combinationReason && {combines:true, combinationReason:spec.combinationReason})
    };
  };
}
