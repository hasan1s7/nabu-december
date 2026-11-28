/** Read-only preservation of Patrick's Lens 0.4 capture semantics. No skill events. */
const clone = value => JSON.parse(JSON.stringify(value));
const flag = value => typeof value === 'boolean' ? value : null;
export function adaptLensCapture(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('A Lens capture object is required.');
  const received = flag(raw.answered);
  const requestedAudio = flag(raw.heard);
  const openedFull = flag(raw.full);
  const requestedTranslation = flag(raw.tr);
  return {
    adapterVersion: 'lens-0.4-preservation-v1', raw: clone(raw),
    lookupAnswerReceived: received, audioRequested: requestedAudio,
    fullCardOpened: openedFull, explicitTranslationRequested: requestedTranslation,
    assistance: received === true || openedFull === true || requestedTranslation === true ? 'present' : 'unknown',
    assistanceRequested: requestedAudio === true || openedFull === true || requestedTranslation === true,
    translationWasVisible: 'unknown', // Default key cards can show translation while tr is false.
    audioPlayedSuccessfully: 'unknown', keyCardWasEnough: 'unknown',
    source: null, sourceBinding: 'unbound', item: null, attempt: null,
    sourceContext: typeof raw.around === 'string' ? raw.around : null,
    language: typeof raw.lang === 'string' && raw.lang ? raw.lang : 'unknown',
    learnerResponse: 'not_recorded', proficiency: 'unknown', retention: 'unknown',
    modalityEvidence: { reading: 'unknown', listening: 'unknown', speaking: 'unknown', writing: 'unknown' },
    executableSkillEvents: [],
    reason: 'Lens answered means a lookup returned; heard means an audio request. Context text supplies no exact source revision or anchor.'
  };
}
