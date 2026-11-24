/** Headless audio-first contract. No DOM, controls, or active reader imports. */
const HASH = /^[0-9a-f]{64}$/;
const VARIANTS = new Set(['gloss-only','gloss-highlight','gloss-highlight-rule']);
const clone = value => structuredClone(value);
const fail = (code, message) => {throw Object.assign(new Error(message), {code});};
const safeInt = value => Number.isSafeInteger(value) && value >= 0;

function sourceEqual(left, right) {
  return !!left && !!right && typeof left.documentId === 'string' && left.documentId.length > 0 &&
    Number.isSafeInteger(left.revision) && left.revision > 0 && HASH.test(left.sourceHash ?? '') &&
    left.documentId === right.documentId &&
    left.revision === right.revision && left.sourceHash === right.sourceHash &&
    !!left.sourceRef && !!right.sourceRef &&
    typeof left.sourceRef.contentId === 'string' && left.sourceRef.contentId.length > 0 &&
    Number.isSafeInteger(left.sourceRef.version) && left.sourceRef.version > 0 &&
    typeof left.sourceRef.language === 'string' && left.sourceRef.language.length > 0 &&
    ['contentId','version','language'].every(key => left.sourceRef[key] === right.sourceRef[key]);
}

function mediaUrl(value) {
  if (typeof value !== 'string' || value.length > 2000 || /[\s\u0000-\u001f\u007f]/u.test(value))
    fail('INVALID_MEDIA', 'Invalid source media reference.');
  let url;
  try {url = new URL(value);} catch {fail('INVALID_MEDIA', 'Invalid source media reference.');}
  if (!(url.protocol === 'https:' || url.protocol === 'http:' &&
      ['localhost','127.0.0.1','[::1]'].includes(url.hostname)) || url.username || url.password)
    fail('INVALID_MEDIA', 'Source media requires HTTPS or HTTP loopback without credentials.');
  return value;
}

export function checkListeningView(view, expectedBinding, expectedRequestBinding = expectedBinding) {
  if (!view || view.schemaVersion !== 1 || view.modality !== 'listening' ||
      !VARIANTS.has(view.variant) || !['open','closed'].includes(view.status) ||
      typeof view.sessionId !== 'string' || !safeInt(view.revision) || view.revision < 1 ||
      !safeInt(view.playbackCount) || view.learningEvidenceCreated !== false || view.masteryUpdated !== false ||
      !sourceEqual(view.binding, expectedBinding))
    fail('STALE_LISTENING_SOURCE', 'This listening view belongs to another source or session.');
  if (!sourceEqual(view.requestBinding ?? view.binding, expectedRequestBinding))
    fail('STALE_LISTENING_AUTHORITY', 'This listening view has a different request authority.');
  const audio = view.audio;
  if (!audio || audio.schemaVersion !== 1 ||
      !['provided-cue','reviewed-cue','synthetic-test-cue'].includes(audio.status) ||
      !['subtitle-cue','subtitle-cues'].includes(audio.granularity) ||
      !Number.isFinite(audio.startSeconds) || !Number.isFinite(audio.endSeconds) ||
      audio.startSeconds < 0 || audio.endSeconds <= audio.startSeconds || audio.endSeconds > 86400 ||
      !sourceEqual(audio.binding, expectedBinding) ||
      !['clipIdentity','mediaIdentity','transcriptIdentity','timingIdentity'].every(key => HASH.test(audio[key] ?? '')) ||
      !['audio','video'].includes(audio.media?.kind) || typeof audio.requiresMediaIntegrity !== 'boolean' ||
      audio.alignmentVerified !== (audio.status === 'reviewed-cue') ||
      audio.learningEvidenceCreated !== false || audio.masteryUpdated !== false)
    fail('INVALID_REPLAY', 'The replay contract is incomplete or inconsistent.');
  mediaUrl(audio.media.url);
  if (audio.requiresMediaIntegrity !== (audio.status !== 'provided-cue') ||
      audio.requiresMediaIntegrity && !HASH.test(audio.mediaContentHash ?? '') ||
      !audio.requiresMediaIntegrity && audio.mediaContentHash !== null)
    fail('INVALID_REPLAY', 'The reviewed media digest is missing or inconsistent.');
  if (audio.status === 'provided-cue' ? audio.review !== null :
      !audio.review || !HASH.test(audio.review.recordIdentity ?? '') ||
      (audio.status === 'reviewed-cue' ? audio.review.reviewStatus !== 'reviewed' || audio.review.method !== 'human-alignment-review' :
        audio.review.reviewStatus !== 'synthetic-test-fixture' || audio.review.method !== 'synthetic-test-fixture'))
    fail('INVALID_REPLAY', 'The replay status has no matching server review identity.');
  for (const container of [view, audio]) {
    if (['text','title','selection','targetSpans','meaning','answer','transcript','cueId','cueIds'].some(key => key in container))
      fail('TRANSCRIPT_LEAK', 'Hidden source text or descriptive identifiers must not enter an audio-first payload.');
  }
  const assistance = view.assistance;
  if (!assistance || ['captionsUsed','replayUsed','assistanceUsed'].some(key => typeof assistance[key] !== 'boolean') ||
      ('playbackUnconfirmed' in assistance && typeof assistance.playbackUnconfirmed !== 'boolean') ||
      assistance.assistanceUsed !== (assistance.captionsUsed || assistance.replayUsed || (assistance.playbackUnconfirmed ?? false)))
    fail('INVALID_ASSISTANCE', 'Listening assistance flags are inconsistent.');
  if (view.phase === 'captions-open') {
    if (view.status !== 'open' || !assistance.captionsUsed || !Array.isArray(view.captions) || !view.captions.length ||
        view.captions.some(c => typeof c.text !== 'string' || !safeInt(c.start) || !safeInt(c.end) || c.end <= c.start))
      fail('INVALID_CAPTIONS', 'Caption exposure needs source-bound text and an assistance receipt.');
  } else if (!['audio-first','closed'].includes(view.phase) || view.captions !== null ||
             (view.status === 'closed') !== (view.phase === 'closed')) {
    fail('TRANSCRIPT_LEAK', 'Captions must remain absent until an explicit reveal.');
  }
  if (view.playback !== null && (!view.playback || view.status !== 'open' ||
      !/^[A-Za-z0-9_-]{20,128}$/.test(view.playback.token ?? '') || !safeInt(view.playback.expiresAt) ||
      !['initial','replay'].includes(view.playback.kind) || view.playback.clipIdentity !== audio.clipIdentity))
    fail('INVALID_PLAYBACK_TOKEN', 'The pending playback token is invalid.');
  return view;
}

async function defaultDigest(bytes) {
  const raw = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(raw), x => x.toString(16).padStart(2,'0')).join('');
}

/** Download bounded bytes without credentials. Never silently bypass a digest. */
export async function fetchReplayBytes(audio, {fetcher = globalThis.fetch, digest = defaultDigest,
                                             signal, maxBytes = 32 * 1024 * 1024} = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 64 * 1024 * 1024)
    fail('MEDIA_BOUND', 'Choose a media byte limit of at most 64 MiB.');
  const url = mediaUrl(audio?.media?.url);
  if (signal?.aborted) fail('STALE_LISTENING_SOURCE', 'The listening request was cancelled.');
  const response = await fetcher(url, {credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', signal});
  if (!response.ok) fail('MEDIA_UNAVAILABLE', 'Source media could not be loaded.');
  const length = response.headers?.get('content-length');
  if (length !== null && length !== undefined && (!/^\d+$/.test(length) || Number(length) > maxBytes))
    fail('MEDIA_BOUND', 'Source media exceeds the allowed byte limit.');
  let bytes;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      for (;;) {
        if (signal?.aborted) fail('STALE_LISTENING_SOURCE', 'The listening request was cancelled.');
        const {done,value} = await reader.read();
        if (done) break;
        if (!(value instanceof Uint8Array) || (size += value.byteLength) > maxBytes)
          fail('MEDIA_BOUND', 'Source media exceeds the allowed byte limit.');
        chunks.push(value);
      }
    } catch (error) {await reader.cancel().catch(() => {}); throw error;}
    bytes = new Uint8Array(size);
    let cursor = 0;
    for (const chunk of chunks) {bytes.set(chunk,cursor); cursor += chunk.byteLength;}
  } else {
    const buffer = await response.arrayBuffer();
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > maxBytes)
      fail('MEDIA_BOUND', 'Source media exceeds the allowed byte limit.');
    bytes = new Uint8Array(buffer);
  }
  if (!bytes.byteLength) fail('MEDIA_UNAVAILABLE', 'The source media was empty.');
  if (signal?.aborted) fail('STALE_LISTENING_SOURCE', 'The listening request was cancelled.');
  const hash = await digest(bytes);
  if (!HASH.test(hash ?? '')) fail('MEDIA_INTEGRITY', 'The media digest could not be computed.');
  if (audio.requiresMediaIntegrity && hash !== audio.mediaContentHash)
    fail('MEDIA_INTEGRITY', 'Loaded media differs from the reviewed media.');
  return {bytes, mediaContentHash:hash};
}

/**
 * sendAction must persist commands/idempotency IDs through the authenticated
 * client's owner-bound outbox. Commands contain sessionId for routing to
 * /contextual-grammar/listening/{sessionId}/actions; omit that routing field from
 * the strict JSON body. All source and session preconditions are supplied here.
 * A failed playback receipt must block evaluation
 * until retried; it must never be rewritten as playback-failed. playBytes must
 * resolve only when the media element actually starts, and observe AbortSignal.
 * It receives the exact bytes and cue interval. It must not add caption tracks.
 * Fresh assessment audio uses expectedBinding for the item and an explicit
 * expectedRequestBinding for its original training document authority. Never
 * infer that authority from an unvalidated response. invalidate accepts an
 * optional third argument to replace it when the training source changes.
 * Patrick owns the presentation consuming the returned state.
 */
export function createListeningController({sendAction, playBytes, stop = () => {},
                                           expectedBinding, expectedRequestBinding = expectedBinding, accountKey,
                                           fetcher, digest, maxBytes, onState = () => {}}) {
  if (typeof sendAction !== 'function' || typeof playBytes !== 'function')
    fail('INVALID_LISTENING_ADAPTER', 'Supply authenticated state and playback adapters.');
  let binding = clone(expectedBinding), requestBinding = clone(expectedRequestBinding), account = accountKey, state = null;
  let generation = 0, playbackGeneration = 0, activeAbort = null, pendingConfirmation = null, pendingReconciliation = null, playbackWork = null;
  const command = value => ({requestId:globalThis.crypto.randomUUID(),
    documentId:requestBinding.documentId,expectedRevision:requestBinding.revision,sourceHash:requestBinding.sourceHash,
    sourceRef:clone(requestBinding.sourceRef),expectedSessionRevision:state?.revision,...value});
  function accept(view) {
    checkListeningView(view,binding,requestBinding);
    if (state && (view.sessionId !== state.sessionId || view.revision < state.revision ||
        view.assistance.captionsUsed < state.assistance.captionsUsed ||
        view.assistance.replayUsed < state.assistance.replayUsed ||
        (view.assistance.playbackUnconfirmed ?? false) < (state.assistance.playbackUnconfirmed ?? false) ||
        view.playbackCount < state.playbackCount))
      fail('STALE_LISTENING_SESSION', 'A late listening response cannot replace current state.');
    state = clone(view); onState(clone(state)); return clone(state);
  }
  function invalidate(nextBinding = binding, nextAccount = account,
                      nextRequestBinding = sourceEqual(requestBinding,binding) ? nextBinding : requestBinding) {
    generation++; playbackGeneration++; activeAbort?.abort(); activeAbort = null;
    stop(); binding = clone(nextBinding); requestBinding = clone(nextRequestBinding);
    account = nextAccount; state = null; pendingConfirmation = null; pendingReconciliation = null; playbackWork = null;
  }
  function current(g, key) {
    if (g !== generation || key !== account) fail('STALE_LISTENING_SOURCE', 'The source or account changed.');
  }
  async function action(kind) {
    const g = generation, key = account;
    if (!state || state.status !== 'open') fail('LISTENING_CLOSED', 'Open a current listening session.');
    if (!['show-captions','hide-captions','close'].includes(kind)) fail('INVALID_LISTENING_ACTION','Use play for playback actions.');
    if (kind === 'close') {
      activeAbort?.abort(); stop();
      // A load cancelled before actual start can honestly report failure. Wait
      // for that exact token to settle before asking the server to close it.
      if (playbackWork) await playbackWork.catch(() => {});
      current(g,key);
    }
    if (pendingConfirmation || pendingReconciliation || state.playback || playbackWork)
      fail('PLAYBACK_RECEIPT_PENDING', 'Reconcile the playback receipt before another session action.');
    const value = await sendAction(command({sessionId:state.sessionId, action:kind}));
    current(g,key); return accept(value.view ?? value);
  }
  async function runPlay(kind = 'play') {
    if (!['play','replay'].includes(kind) || !state || state.status !== 'open')
      fail('LISTENING_CLOSED', 'Open a current listening session.');
    const g = generation, key = account, p = ++playbackGeneration, sessionId = state.sessionId;
    activeAbort?.abort(); stop();
    const abort = new AbortController(); activeAbort = abort;
    let token = null, mediaStarted = false;
    try {
      const requested = await sendAction(command({sessionId,action:kind}));
      current(g,key);
      if (p !== playbackGeneration) fail('STALE_LISTENING_SOURCE','A later playback request superseded this one.');
      const view = accept(requested.view ?? requested); token = view.playback?.token;
      if (!token) fail('INVALID_PLAYBACK_TOKEN','The server did not issue a playback token.');
      const {bytes,mediaContentHash} = await fetchReplayBytes(view.audio, {fetcher,digest,maxBytes,signal:abort.signal});
      current(g,key);
      if (p !== playbackGeneration) fail('STALE_LISTENING_SOURCE','The playback request was cancelled.');
      await playBytes({bytes,media:view.audio.media,startSeconds:view.audio.startSeconds,
                       endSeconds:view.audio.endSeconds,signal:abort.signal});
      mediaStarted = true;
      current(g,key);
      if (p !== playbackGeneration || abort.signal.aborted) fail('STALE_LISTENING_SOURCE','The playback request was cancelled.');
      pendingConfirmation = command({sessionId,action:'playback-started',playbackToken:token,mediaContentHash});
      const started = await sendAction(clone(pendingConfirmation));
      current(g,key);
      if (p !== playbackGeneration) fail('STALE_LISTENING_SOURCE','A later playback request superseded this response.');
      const accepted = accept(started.view ?? started); pendingConfirmation = null; return accepted;
    } catch (error) {
      if (g === generation && key === account && p === playbackGeneration) {
        abort.abort(); stop();
        if (token && !mediaStarted) {
          pendingReconciliation = command({sessionId,action:'playback-failed',playbackToken:token});
          try {
            const failed = await sendAction(clone(pendingReconciliation));
            current(g,key); accept(failed.view ?? failed);pendingReconciliation=null;
          } catch { /* Preserve the original playback error; do not claim exposure. */ }
        }
      }
      throw error;
    }
  }
  async function play(kind = 'play') {
    if (pendingConfirmation || pendingReconciliation || state?.playback || playbackWork)
      fail('PLAYBACK_RECEIPT_PENDING', 'Reconcile the playback receipt before another playback.');
    const work=runPlay(kind); playbackWork=work;
    try {return await work;} finally {if(playbackWork===work)playbackWork=null;}
  }
  async function retryConfirmation() {
    if (pendingReconciliation) return reconcilePending();
    if (!pendingConfirmation) return state ? clone(state) : null;
    const g=generation,key=account,receipt=clone(pendingConfirmation);
    const response=await sendAction(receipt); current(g,key);
    const accepted=accept(response.view ?? response); pendingConfirmation=null; return accepted;
  }
  async function reconcilePending() {
    if (pendingConfirmation) return retryConfirmation();
    if (playbackWork) fail('PLAYBACK_RECEIPT_PENDING','Wait for the active playback operation to settle.');
    if (!pendingReconciliation && !state?.playback) return state ? clone(state) : null;
    const g=generation,key=account;
    // After reload the client cannot know whether the old token reached audio
    // start. Explicit reconciliation records uncertainty, never a false failure.
    pendingReconciliation ??= command({sessionId:state.sessionId,action:'playback-unconfirmed',playbackToken:state.playback.token});
    const response=await sendAction(clone(pendingReconciliation)); current(g,key);
    const accepted=accept(response.view ?? response);pendingReconciliation=null;return accepted;
  }
  return Object.freeze({accept,action,play,invalidate,retryConfirmation,reconcilePending,
    getState:() => state ? clone(state) : null,
    getPendingConfirmation:() => pendingConfirmation ? clone(pendingConfirmation) : null,
    getPendingReconciliation:() => pendingReconciliation ? clone(pendingReconciliation) : null});
}
