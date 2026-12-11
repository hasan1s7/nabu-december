// A catalogue dot describes an exercise design. These points describe particular recorded acts.
// The sequence is kept in encounter order; an intention, a later pause or a skipped turn
// has no language coordinate of its own.
const inputChannels = ['reading', 'listening'];
const outputChannels = ['speaking', 'writing'];
const channels = [...inputChannels, ...outputChannels];
const operations = new Map([
  ['access',           { position: 0,   channels: inputChannels,  scope: 'material' }],
  ['choose',           { position: 15,  channels: [null],         scope: 'selection' }],
  ['assemble',         { position: 35,  channels: [null],         scope: 'arrangement' }],
  ['reproduce-model',  { position: 45,  channels: outputChannels, scope: 'wording' }],
  ['supply-word',      { position: 65,  channels: outputChannels, scope: 'word' }],
  ['rephrase-message', { position: 85,  channels: outputChannels, scope: 'wording' }],
  ['create-message',   { position: 100, channels: outputChannels, scope: 'message' }]
]);
const contextual = new Set(['offer', 'intent', 'lookup-request', 'silent', 'skip', 'input-unavailable']);
const origins = new Set(['learner', 'partner', 'source', 'system', 'unknown']);
const bases = new Set(['recorded', 'self-report', 'witness-report', 'authored-example']);

function requiredString(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing ' + field);
  return value;
}

function languageTag(value, field) {
  const tag = requiredString(value, field).trim();
  return Intl.getCanonicalLocales(tag)[0];
}

function designFor(bank, revision) {
  if (!bank) return null;
  const { id: bankId, positionKind, status } = bank;
  const workflow = positionKind === 'workflow-marker';
  const unresolved = positionKind === 'unresolved-marker';
  return {
    bankId, revision, status, positionKind,
    position: workflow || unresolved ? null : bank.position,
    range: workflow ? null : bank.range.slice()
  };
}

function describeAction(action) {
  const id = requiredString(action.id, 'action ID');
  if (!bases.has(action.basis)) throw new TypeError('An evidence basis is required');
  const op = operations.get(action.kind);
  if (!op && !contextual.has(action.kind)) throw new TypeError('Unknown action ' + action.kind);
  const channel = action.channel ?? null;
  if (op ? !op.channels.includes(channel) : channel !== null) {
    throw new TypeError('Incompatible channel for ' + action.kind);
  }
  const language = op ? languageTag(action.language, 'language of the actual act') : null;
  const termMatch = action.termMatch ?? 'unknown';
  const termSource = action.termSource ?? 'unknown';
  if (!['aligned', 'other', 'unknown'].includes(termMatch) || !origins.has(termSource)) {
    throw new TypeError('Invalid term alignment or source');
  }
  return { id, kind: action.kind, language, channel, termMatch, termSource, basis: action.basis,
    position: op?.position ?? null, scope: op?.scope ?? null };
}

/**
 * Inputs are explicit observations in encounter order. Use “access” after confirmed access
 * to the relevant part of text/audio. A render or playback offer alone is “offer”.
 * For a reply selected from displayed options, record “choose”. If its print/audio channel
 * was separately established, include a distinct “access” act. Modalities are never inferred
 * from its catalogue row. A word supplied during a self-chosen message retains its termSource.
 */
export function projectTurn(catalog, turn) {
  const id = requiredString(turn.id, 'turn ID');
  const targetLanguage = languageTag(turn.targetLanguage, 'target language');
  const termId = requiredString(turn.termId, 'term or sense ID');
  if (!Array.isArray(turn.actions)) throw new TypeError('actions must be an ordered list');
  const bankId = turn.bankId ?? null;
  const bank = bankId === null ? null : catalog.rows.find(row => row.id === bankId);
  if (bankId !== null && !bank) throw new RangeError('Unknown Bank ID ' + bankId);
  const actions = [], seen = new Map();
  for (const raw of turn.actions) {
    const item = describeAction(raw);
    if (seen.has(item.id)) {
      if (JSON.stringify(seen.get(item.id)) !== JSON.stringify(item)) {
        throw new Error('Conflicting action ID ' + item.id);
      }
      continue;
    }
    seen.set(item.id, item);
    actions.push(item);
  }
  const matching = actions.filter(a => a.position !== null && a.language === targetLanguage && a.termMatch === 'aligned');
  const byChannel = Object.fromEntries(channels.map(channel =>
    [channel, matching.filter(a => a.channel === channel).map(a => a.id)]));
  return {
    id, termId, targetLanguage,
    design: designFor(bank, catalog.revision),
    actions, byChannel, targetPoints: matching.map(a => ({ actionId: a.id, position: a.position, scope: a.scope }))
  };
}
