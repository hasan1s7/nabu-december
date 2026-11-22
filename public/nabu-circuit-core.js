/** Shared, deterministic UX Circuit read model and conservative decision policy.
 * Existing versioned scoring and conditional inference remain authoritative.
 * Heuristic priorities are scheduling rules, never causal learning utilities.
 */
import { LANGUAGES, DAY, isLanguage } from './nabu-core.js';
import * as Cycle from './nabu-support-cycle.js';
import * as Model from './nabu-support-model.js';
import * as Tasks from './nabu-support-tasks.js';
import * as Moments from './nabu-moments.js';
import { chooseAdaptiveAction } from './nabu-decision-analysis.js';

export const CIRCUIT_VERSION = 'ux-circuit-decision-v4';
export const CIRCUIT_TASK_POLICY = Object.freeze({
  version:'conditional-task-choice-v1',
  targetFullCreditProbability:0.65,
  calibrated:false,
  objective:'Posterior expected squared distance of conditional full-credit probability from an authored challenge target.',
  units:'squared probability',
});
export const DIRECTIONS = Object.freeze(['reading', 'listening', 'writing', 'speaking']);
const copy = value => structuredClone(value);
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const same = (a, b) => Cycle.canonicalSupport(a) === Cycle.canonicalSupport(b);
const ref = task => ({ id: task.id, version: task.version });
const direction = task => task.responseModality === 'speech' ? 'speaking'
  : ['form-recall', 'contextual-production'].includes(task.type) ? 'writing'
  : task.inputModality === 'auditory' ? 'listening' : 'reading';
const unique = values => [...new Set(values)].sort();
const assisted = row => row.condition.extra.length > 0;
function boundedText(value, label, limit = 240) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value))
    throw Error('Invalid ' + label + '.');
  return value;
}
function integer(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw Error('Invalid ' + label + '.');
  return value;
}
function actorFor(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('An actor is required.');
  const userId = raw.userId ?? null, tenantId = raw.tenantId ?? null;
  if (userId !== null) boundedText(userId, 'actor', 160);
  if (userId === '!locked' || tenantId !== null && userId === null) throw Error('Invalid actor scope.');
  if (tenantId !== null && (typeof tenantId !== 'string' || !/^[A-Za-z0-9_-]{3,64}$/.test(tenantId))) throw Error('Invalid tenant scope.');
  return { userId, tenantId };
}
function scopeEvents(events, actor, now) {
  if (!Array.isArray(events) || events.length > 8000) throw Error('Event work bound exceeded.');
  const seen = new Map();
  for (const event of events) {
    // The accepted legacy progress ledger permits fractional milliseconds.
    // Preserve these values without weakening versioned evidence timestamps.
    const strictTime = ['moment','support-cycle','evidence'].includes(event?.kind) || event?.evidence !== undefined;
    if (!event || !Number.isFinite(event.at) || event.at < 0 ||
      strictTime && !Number.isSafeInteger(event.at) || typeof event.id !== 'string') throw Error('Invalid event reference.');
    if (event.at > now) continue;
    if (event.kind === 'support-cycle' && !same(event.cycle?.actor, actor)) continue;
    if (event.kind === 'moment' && (actor.tenantId !== null || event.moment?.userId !== actor.userId)) continue;
    if (!['support-cycle', 'moment'].includes(event.kind)) {
      if (event.evidence?.actor ? !same(event.evidence.actor, actor) : actor.tenantId !== null) continue;
    }
    if (seen.has(event.id) && !same(seen.get(event.id), event)) throw Error('Event identity conflict.');
    seen.set(event.id, event);
  }
  return [...seen.values()].sort((a, b) => a.at - b.at || byId(a, b));
}
function reviewed(task, events, actor) {
  if (!task || task.reviewedCorrection || task.momentStage === 'old-key') return false;
  const analysisRef = Cycle.currentAnalysisRef(events.filter(e => e.kind === 'support-cycle'), actor, task.analysisRef);
  return Cycle.interpretSupportMedia(task, Tasks.supportAnalysis(analysisRef)).status === 'compatible';
}
function taskPlayback(task) {
  // Only this explicitly authored device-voice activity declares synthetic
  // playback as its actual stimulus. Never substitute TTS for original audio.
  if (task.inputModality === 'auditory' && task.condition?.speakerId === 'device-synthetic-voice')
    return {...copy(task.mediaRef), kind:'speech-synthesis', text:task.source,
      language:task.language, provenance:'authored-device-voice-stimulus'};
  return null;
}
function capabilitiesFor(raw) {
  const value = raw ?? {schemaVersion:1,renderers:['text'],responseModes:['choice','text'],playableAssets:[]};
  if (value.schemaVersion !== 1 || !Array.isArray(value.renderers) || !Array.isArray(value.responseModes) ||
      !Array.isArray(value.playableAssets) || value.playableAssets.length > 80 ||
      value.renderers.some(x=>!['text','speech-synthesis','audio','video'].includes(x)) ||
      value.responseModes.some(x=>!['choice','text'].includes(x))) throw Error('Invalid client capability contract.');
  for (const asset of value.playableAssets) {
    boundedText(asset.id,'playable asset',160); integer(asset.version,'asset version',1,1000000);
    if (!['speech-synthesis','audio','video'].includes(asset.kind) || !value.renderers.includes(asset.kind))
      throw Error('Playable asset needs a supported renderer.');
  }
  return copy(value);
}
export function circuitCatalogue() {
  return {
    schemaVersion: 1, policyVersion: CIRCUIT_VERSION,
    languages: LANGUAGES.map(([code, name]) => ({ code, name })),
    scenes: Moments.MOMENT_SCENES.map(scene => {
      const tasks = Tasks.SUPPORT_TASKS.filter(t => t.momentKey === scene.key && reviewed(t, [], {userId:null,tenantId:null}));
      return { contentId: 'moment:' + scene.key, version: 1, language: scene.language,
        title: scene.title, text: scene.source, phrase: scene.phrase, variety: scene.variety,
        helpAvailable: true, reviewStatus: 'versioned-authored-rubric', independentReviewVerified: false,
        reviewedTasks: tasks.map(t => ({ taskRef: ref(t), direction: direction(t), taskType: t.type, mediaRef: copy(t.mediaRef),playback:taskPlayback(t) })) };
    }),
    limits: { events: 8000, supportedDirections: [...DIRECTIONS] },
    caveats: ['Authored task coverage is explicit; arbitrary captured text does not acquire a rubric.',
      'A language selector does not imply scored speaking or listening is available for every source.'],
  };
}
function resolveSource(input, events, actor, now) {
  const moments = Moments.projectMoments(events, actor.userId, now);
  const contentId = input.contentId || input.source?.contentId;
  boundedText(contentId, 'content reference', 200);
  const kept = moments.find(m => m.id === contentId) || null;
  const scene = Moments.MOMENT_SCENES.find(s => contentId === 'moment:' + s.key);
  let source, tasks;
  if (scene) {
    source = { contentId, version: 1, language: scene.language, title: scene.title, text: scene.source,
      phrase: scene.phrase, variety: scene.variety, origin: 'catalogue', momentKey: scene.key, context: scene.context };
    tasks = Tasks.SUPPORT_TASKS.filter(t => t.momentKey === scene.key);
  } else if (kept?.source || input.source) {
    // The private intake retains the full passage. A saved Moment deliberately
    // retains only its excerpt, so saving must not erase available context.
    const raw = input.source || kept.source;
    if (input.source?.contentId && input.source.contentId !== contentId) throw Error('Source identity mismatch.');
    if (!isLanguage(raw.language)) throw Error('Unsupported source language.');
    const text = boundedText(raw.text, 'source text', 20000);
    const selectedText = raw.selectedText == null ? null : boundedText(raw.selectedText, 'selected text', 20000);
    if (selectedText !== null && (integer(raw.offset, 'selection offset', 0, text.length) >=
      integer(raw.endOffset, 'selection end', 0, text.length) || text.slice(raw.offset,raw.endOffset) !== selectedText))
      throw Error('Source selection mismatch.');
    source = { contentId, version: 1, language: raw.language,
      title: boundedText(raw.title, 'source title', 160), text,
      selectedText, phrase:selectedText, variety: raw.variety || null, origin: raw.origin || 'learner', momentKey: null,
      context: raw.context == null ? (selectedText === null ? null : text) : boundedText(raw.context, 'source context', 20000),
      pieceId: raw.pieceId || null, offset: raw.offset ?? null, endOffset: raw.endOffset ?? null, seconds: raw.seconds ?? null,
      sourceUrl: raw.sourceUrl || null,
      ...(raw.media?{media:copy(raw.media)}:{}),...(raw.segments?{segments:copy(raw.segments)}:{}),
      ...(raw.sourceImport?{sourceImport:copy(raw.sourceImport)}:{}),
      ...(raw.revisionOf?{revisionOf:copy(raw.revisionOf),revisionNumber:raw.revisionNumber,anchorStatus:raw.anchorStatus}:{}),
      ...(raw.bridge?{bridge:copy(raw.bridge)}:{}) };
    tasks = [];
  } else {
    tasks = Tasks.SUPPORT_TASKS.filter(t => t.mediaRef.id === contentId);
    const first = tasks[0];
    if (!first) throw Error('Source is not available in this account or reviewed catalogue.');
    source = { contentId, version: first.mediaRef.version, language: first.language, title: first.title,
      text: first.source || first.sourceContext || '', phrase: null, variety: first.condition.variety,
      origin: 'catalogue', momentKey: null, context: first.sourceContext || null };
  }
  if (input.language && input.language !== source.language) throw Error('Source language mismatch.');
  tasks = tasks.filter(t => t.language === source.language && reviewed(t, events, actor)).sort(byId);
  return { source, tasks, kept };
}
function contextFor(input) {
  const c = input.context || {}, p = input.preferences || {}, b = input.burden || {};
  const goalMode = c.goalMode || 'understand';
  if (!['understand', 'practice', 'browse'].includes(goalMode)) throw Error('Unsupported goal mode.');
  const directions = c.directions || ['reading'];
  if (!Array.isArray(directions) || !directions.length || directions.some(d => !DIRECTIONS.includes(d))) throw Error('Unsupported direction.');
  const requestedAction = c.requestedAction ?? null;
  if (requestedAction !== null && !['hint','explain','save','recognition','recall','bridge'].includes(requestedAction)) throw Error('Unsupported requested action.');
  for (const [name, value] of Object.entries({boundary:c.boundary,busy:c.busy,requested:c.requested,unsolicitedEnabled:p.unsolicitedEnabled,allowAudio:p.allowAudio}))
    if (value !== undefined && typeof value !== 'boolean') throw Error('Invalid ' + name + '.');
  for (const name of ['timeBudgetSeconds','helpSecondsRemaining']) {
    if (c[name] != null && (!Number.isFinite(c[name]) || c[name] < 0 || c[name] > 36000))
      throw Error('Invalid ' + name + '.');
  }
  return {
    context: { goalMode, directions: unique(directions), boundary: c.boundary === true, busy: c.busy === true,
      requested: c.requested === true, requestedAction,clientCapabilities:capabilitiesFor(c.clientCapabilities),
      ...(Number.isFinite(c.timeBudgetSeconds)?{timeBudgetSeconds:c.timeBudgetSeconds}:{}),
      ...(Number.isFinite(c.helpSecondsRemaining)?{helpSecondsRemaining:c.helpSecondsRemaining}:{}) },
    preferences: { unsolicitedEnabled: p.unsolicitedEnabled === true,
      maxPerSession: integer(p.maxPerSession ?? 3, 'interruption count', 0, 100),
      maxSecondsPerSession: integer(p.maxSecondsPerSession ?? 120, 'interruption time', 0, 36000),
      minGapMs: integer(p.minGapMs ?? 120000, 'minimum gap', 0, DAY), allowAudio: p.allowAudio === true },
    burden: { deliveredCount: integer(b.deliveredCount ?? 0, 'delivered count'),
      estimatedSeconds: integer(b.estimatedSeconds ?? 0, 'spent seconds'),
      lastDeliveredAt: b.lastDeliveredAt == null ? null : integer(b.lastDeliveredAt, 'last delivery') },
  };
}
function summarizeLadder(rows, source, now, supportEvents=[], targets=new Set(), sourceExposures=[]) {
  const levels = source.momentKey ? Model.momentDirections(rows, source.momentKey) : Object.fromEntries(DIRECTIONS.map(d =>
    [d, Math.min(2, new Set(rows.filter(r => r.admitted && r.independent && r.scoring.score === 1 && direction(r.task) === d).map(r => r.task.condition.contextId)).size)]));
  return Object.fromEntries(DIRECTIONS.map(d => {
    const relevant = rows.filter(r => r.task && direction(r.task) === d);
    const independent = relevant.filter(r => r.admitted && r.independent);
    const exposures = supportEvents.filter(e=>e.cycle.targetIds.some(id=>targets.has(id)) &&
      (['feedback','repair','playback'].includes(e.cycle.observation) ||
       ['support-opened','support-used'].includes(e.cycle.observation) && e.cycle.support?.role==='extra'));
    const sourceExposureTimes=sourceExposures.map(e=>e.at);
    const exposureTimes=[...exposures.map(e=>e.at),...sourceExposureTimes];
    const responseAttempts=new Map(supportEvents.filter(e=>e.cycle.observation==='response').map(e=>[e.id,e.cycle.attemptId]));
    let dueAt = null, delayedCorrect = 0, lastResponseAt = null;
    for (const row of relevant) {
      if (row.admitted && row.independent && row.scoring.score === 1) {
        if (dueAt === null) dueAt = row.at + DAY;
        else if (row.at >= dueAt && lastResponseAt !== null && row.at - Math.max(lastResponseAt,
          ...exposures.filter(e=>e.at<row.at&&!(e.cycle.observation==='playback'&&e.cycle.attemptId===responseAttempts.get(row.eventId))).map(e=>e.at),
          ...sourceExposureTimes.filter(t=>t<row.at)) >= DAY) {
          delayedCorrect++; dueAt = row.at + DAY;
        }
      }
      lastResponseAt = row.at;
    }
    const lastRelevantExposureAt = exposureTimes.length ? Math.max(...exposureTimes) : null;
    if (dueAt !== null && lastRelevantExposureAt !== null) dueAt=Math.max(dueAt,lastRelevantExposureAt+DAY);
    const today = relevant.filter(r => Math.floor(r.at / DAY) === Math.floor(now / DAY));
    return [d, { demonstratedContexts: levels[d],
      sameDay: { responses: today.length, independentCorrect: today.filter(r => r.admitted && r.independent && r.scoring.score === 1).length,
        assistedResponses: today.filter(assisted).length, nonIndependentResponses:today.filter(r => !r.independent).length, calendar: 'UTC' },
      retention: { dueAt, delayedIndependentCorrect: delayedCorrect,
        status: dueAt === null ? 'unmeasured' : now >= dueAt ? 'due' : delayedCorrect ? 'observed-after-delay' : 'not-yet-due',
        intervalMs: DAY, intervalStatus: 'provisional-scheduling-convention',lastRelevantExposureAt,
        recordedExposureOnly:true,outsidePractice:'unobserved' },
      independentResponseCount: independent.length, latestOutcome: independent.at(-1)?.scoring.outcome || null }];
  }));
}
export function circuitMoments(input) {
  const actor=actorFor(input.actor), now=integer(input.now,'snapshot time');
  const events=scopeEvents(input.events||[],actor,now).filter(e=>e.kind==='moment');
  Moments.validateMomentSequence(events);
  return {schemaVersion:1,actor,asOf:now,moments:Moments.projectMoments(events,actor.userId,now)
    .map(m=>({id:m.id,version:m.version,mode:m.mode,dueAt:m.dueAt,practiceSince:m.practiceSince}))};
}
export function circuitSnapshot(input) {
  const actor = actorFor(input.actor), now = integer(input.now, 'snapshot time');
  const events = scopeEvents(input.events || [], actor, now);
  Moments.validateMomentSequence(events.filter(e => e.kind === 'moment'));
  const {source, tasks, kept} = resolveSource(input, events, actor, now);
  const sourceExposures=input.sourceExposures||[];
  if(!Array.isArray(sourceExposures)||sourceExposures.length>8000||sourceExposures.some(e=>!Number.isSafeInteger(e.at)||e.at<0||e.at>now||typeof e.id!=='string'))
    throw Error('Invalid source exposure manifest.');
  const {context, preferences, burden} = contextFor(input);
  const targets = new Set(tasks.flatMap(t => t.targetIds));
  const supportEvents = events.filter(e => e.kind === 'support-cycle');
  const full = Cycle.projectSupportEvidence(supportEvents, {actor, resolveTask:Tasks.supportTask, resolveAnalysis:Tasks.supportAnalysis, now});
  const rows = full.rows.filter(r => r.targetIds.some(id => targets.has(id)) && r.task?.language === source.language);
  const relevantIds = new Set(supportEvents.filter(e => e.cycle.targetIds.some(id => targets.has(id))).map(e => e.id));
  const projection = {...full, rows, ledger: full.ledger.filter(r => relevantIds.has(r.eventId))};
  const model = Model.fitSupportModel(projection, {now});
  const ladder = summarizeLadder(rows, source, now, supportEvents, targets,sourceExposures);
  const dueAt = Math.min(...context.directions.map(d => ladder[d].retention.dueAt).filter(x => x !== null));
  const plan = Model.planSupportCycle(projection, tasks, {now, avoidPractice:context.goalMode !== 'practice'});
  const card = { schemaVersion:1, id:source.contentId, source:copy(source), kept:!!kept,
    mode:kept?.mode || null, practiceEnrolled:kept?.mode === 'practice',
    targetIds:unique([...targets]), senseStatus:tasks.length ? 'authored-task-scope' : 'unresolved',
    help:{available:!!source.momentKey || tasks.length > 0, revealRequired:true, translationShown:false},
    practice:{available:tasks.length > 0, taskCount:tasks.length, reviewStatus:'versioned-authored-rubric', independentReviewVerified:false,
      unavailableReason:tasks.length ? null : 'No versioned authored task is attached to this source.'} };
  const candidates = [];
  const allowed = input.allowedCandidateIds;
  if (allowed !== undefined && (!Array.isArray(allowed) || allowed.length > 500 || allowed.some(x => typeof x !== 'string'))) throw Error('Invalid frozen candidate menu.');
  function candidate(id, action, seconds, priority, reasons = [], extra = {}) {
    const blockers = [];
    if (action !== 'continue') {
      if (allowed && !allowed.includes(id)) blockers.push('outside-prepared-menu');
      // An explicit remaining-time ceiling constrains every policy/comparator,
      // including requested checks. Missing time is unknown, not zero. The
      // separate unsolicited-help allowance must not disable requested help.
      if (context.timeBudgetSeconds != null && seconds > context.timeBudgetSeconds)
        blockers.push('time-budget-exceeded');
      if (!context.requested) {
        if (!preferences.unsolicitedEnabled) blockers.push('unsolicited-disabled');
        if (!context.boundary) blockers.push('wait-for-boundary');
        if (context.busy) blockers.push('learner-busy');
        if (burden.deliveredCount >= preferences.maxPerSession) blockers.push('interruption-count-limit');
        if (burden.estimatedSeconds + seconds > preferences.maxSecondsPerSession) blockers.push('interruption-time-limit');
        if (burden.lastDeliveredAt !== null && now - burden.lastDeliveredAt < preferences.minGapMs) blockers.push('minimum-gap');
      }
    }
    const row = { id, action, estimatedSeconds:seconds, priority, priorityKind:'transparent-rule', learningGain:null,
      cost:{seconds,provenance:'authored-planning-estimate',measured:false},
      expectedObservation:action==='continue'?'none':action==='save'?'deliberate-save-not-knowledge':action==='bridge'?'optional-preview-not-knowledge':action==='explain'||action==='hint'?'support-exposure-not-independent-success':'versioned-task-response',
      eligible:!blockers.length, reasons:unique([...reasons,...blockers]), ...extra };
    candidates.push(row); return row;
  }
  candidate('continue','continue',0,0,['continuation-is-always-available'],{delivery:{kind:'continue'}});
  const helpAvailable = card.help.available;
  const latestRepairRow=context.requested&&context.goalMode==='practice'&&!context.requestedAction
    ?rows.filter(r=>r.admitted&&r.independent&&r.condition.extra.length===0&&context.directions.includes(direction(r.task))).at(-1):null;
  const repairTask=latestRepairRow?.scoring.score<1&&now-latestRepairRow.at<=7*DAY
    ?tasks.find(t=>same(ref(t),latestRepairRow.taskRef)&&t.supports.some(s=>s.role==='extra')):null;
  const helpTask=repairTask||tasks.find(t=>t.momentStage==='first'&&t.inputModality==='written')||tasks.find(t=>t.inputModality==='written');
  const helpDelivery={kind:'contextual-help',taskRef:helpTask?ref(helpTask):null,
    evidenceContext:helpTask?{targetIds:copy(helpTask.targetIds),language:helpTask.language,
      mediaRef:copy(helpTask.mediaRef),condition:copy(helpTask.condition)}:null,
    supports:(helpTask?.supports||[]).map(s=>({id:s.id,type:s.type,visibility:s.visibility,role:s.role}))};
  const explain = candidate('explain','explain',15,context.requested && ['understand','browse'].includes(context.goalMode) ? 100 : -5,
    ['contextual-help-on-request'], { mediaRef:{id:source.contentId,version:source.version},delivery:helpDelivery });
  const hintSupports=helpDelivery.supports.filter(s=>s.role==='extra'&&['gloss','highlighting','segmentation'].includes(s.type));
  const hint = candidate('hint','hint',5,-4,['subtle-help-on-request'],{mediaRef:{id:source.contentId,version:source.version},delivery:{...helpDelivery,supports:hintSupports}});
  if(!hintSupports.length){hint.eligible=false;hint.reasons.push('authored-subtle-hint-unavailable');}
  if (!helpAvailable) for (const c of [explain,hint]) {c.eligible=false;c.reasons.push('reviewed-help-unavailable');}
  const save = candidate('save','save',5,-3,['save-is-a-learner-choice'],{mediaRef:{id:source.contentId,version:source.version}});
  if (kept) { save.eligible=false;save.reasons.push('already-kept'); }
  const defer = candidate('defer','defer',0,-1,['practice-can-wait'],{dueAt:Number.isFinite(dueAt)?dueAt:kept?.dueAt??null});
  const newest = rows.filter(r => r.admitted && r.independent).at(-1);
  if (newest && newest.scoring.score < 1 && context.goalMode === 'practice' && helpAvailable) {
    explain.priority = 50;
    explain.reasons.push('repair-after-assessed-difficulty');
  }
  for (const task of tasks) {
    const d = direction(task), action = task.type === 'recognition' ? 'recognition' : 'recall';
    const taskRows = rows.filter(r => r.taskRef.id === task.id && r.taskRef.version === task.version);
    const successes = taskRows.filter(r => r.admitted && r.independent && r.scoring.score === 1);
    let priority = task.momentStage === 'first' ? 30 : task.momentStage === 'next' ? 20 : 15;
    if (successes.length) priority -= 25;
    if (newest?.scoring.score < 1 && newest.taskRef.id === task.id) priority += 20;
    if (ladder[d].retention.status === 'due') priority += 30;
    if (plan.taskId === task.id && (!plan.dueAt || plan.dueAt <= now)) priority += 5;
    const c = candidate('task:'+task.id+'@'+task.version,action,task.responseModality==='text'?30:15,priority,
      ['ladder-policy','same-source-or-reviewed-variation'],{taskRef:ref(task),mediaRef:copy(task.mediaRef),direction:d,analysisRef:copy(task.analysisRef),
        delivery:{kind:'practice',taskRef:ref(task)},requiredCapabilities:{input:task.inputModality,response:task.responseModality,playback:taskPlayback(task)}});
    if (context.goalMode !== 'practice') {c.eligible=false;c.reasons.push('goal-excludes-practice');}
    if (!context.directions.includes(d)) {c.eligible=false;c.reasons.push('direction-not-selected');}
    if (!context.requested && kept?.mode !== 'practice') {c.eligible=false;c.reasons.push('practice-not-enrolled');}
    if (task.inputModality !== 'written' && !preferences.allowAudio) {c.eligible=false;c.reasons.push('audio-unavailable-or-disabled');}
    const caps=context.clientCapabilities, playback=taskPlayback(task);
    if (task.inputModality==='written'&&!caps.renderers.includes('text') || !caps.responseModes.includes(task.responseModality)) {
      c.eligible=false;c.reasons.push('client-renderer-or-response-unavailable');
    }
    if(task.inputModality!=='written'&&(!playback||!caps.playableAssets.some(a=>a.id===playback.id&&a.version===playback.version&&a.kind===playback.kind))) {
      c.eligible=false;c.reasons.push(playback?'client-playback-unavailable':'authored-playback-asset-unavailable');
    }
    if (task.responseModality === 'speech') {c.eligible=false;c.reasons.push('speech-scoring-unavailable');}
    if (newest?.scoring.score < 1 && !context.requested) {c.eligible=false;c.reasons.push('repair-before-unsolicited-retest');}
    if (successes.length && ladder[d].retention.status !== 'due' && !context.requested) {c.eligible=false;c.reasons.push('independent-return-not-due');}
  }
  for(const bridge of input.sourcePreparation?.bridges||[]) candidate(bridge.id,'bridge',bridge.estimatedSeconds,-2,
    ['source-segment-bridge','heuristic-not-measured-difficulty'],{mediaRef:{id:source.contentId,version:source.version},direction:'reading',
      delivery:{kind:'bridge',segmentId:bridge.segmentId,sourceRef:copy(bridge.sourceRef),position:copy(bridge.position),
        evidenceContext:{language:source.language,variety:source.variety,targetIds:[...targets],taskRefs:tasks.map(ref)}}});
  const technicalBlockers=new Set(['client-renderer-or-response-unavailable','client-playback-unavailable',
    'authored-playback-asset-unavailable','speech-scoring-unavailable','audio-unavailable-or-disabled','direction-not-selected','time-budget-exceeded']);
  const executableTasks=candidates.filter(c=>c.taskRef&&c.delivery?.kind==='practice'&&!c.reasons.some(r=>technicalBlockers.has(r)));
  card.practice.executableTaskCount=executableTasks.length;
  card.practice.available=tasks.length>0&&executableTasks.length>0;
  if(tasks.length&&!executableTasks.length)card.practice.unavailableReason='No check matches the current goal, available time and this client’s media.';
  if (context.requested && context.requestedAction) {
    for (const c of candidates) if (c.action === context.requestedAction && c.eligible) c.priority += 1000;
    if (!candidates.some(c => c.action === context.requestedAction && c.eligible)) {
      for (const c of candidates) if (c.action !== 'continue') {c.eligible=false;c.reasons.push('requested-action-unavailable');}
    }
  }
  // Keep the simple scheduling policy as an explicit comparator and fallback.
  // The model only routes a requested practice choice among already eligible
  // tasks in the learner-selected directions. It cannot acquire interruption permission,
  // replace an explicit help request, borrow another source, or assert learning.
  const simpleSelected = candidates.filter(c => c.eligible).sort((a,b) => b.priority-a.priority || byId(a,b))[0];
  const forecasts = [];
  for (const c of candidates.filter(c => c.eligible && c.taskRef && ['recognition','recall'].includes(c.action))) {
    const task = tasks.find(t => t.id === c.taskRef.id && t.version === c.taskRef.version);
    if (!task) continue;
    const analysisRef = Cycle.currentAnalysisRef(supportEvents,actor,task.analysisRef);
    const forecast = Model.forecastSupportTask(task,Tasks.supportAnalysis(analysisRef),model);
    if (!forecast) continue;
    const loss = forecast.variance + (forecast.predictedFullCredit.mean - CIRCUIT_TASK_POLICY.targetFullCreditProbability)**2;
    c.forecast = forecast;
    c.modelSelectionLoss = loss;
    forecasts.push({candidateId:c.id,taskRef:copy(c.taskRef),key:forecast.key,
      predictedFullCredit:copy(forecast.predictedFullCredit),priorResponses:forecast.priorResponses,
      eventIds:copy(forecast.eventIds),loss,units:CIRCUIT_TASK_POLICY.units});
  }
  let selected = simpleSelected;
  const pool = candidates.filter(c => c.eligible && c.forecast &&
    (!context.requestedAction || c.action === context.requestedAction));
  const usable = context.requested && context.goalMode === 'practice' && !!simpleSelected.taskRef &&
    pool.some(c => c.forecast.priorResponses > 0) && new Set(pool.map(c => c.forecast.key)).size > 1;
  if (usable) {
    selected = [...pool].sort((a,b) => a.modelSelectionLoss-b.modelSelectionLoss ||
      b.priority-a.priority || byId(a,b))[0];
    selected.reasons = unique([...selected.reasons,'conditional-model-task-choice']);
  }
  const decisionPolicy = {version:CIRCUIT_TASK_POLICY.version,
    mode:usable?'conditional-model':'transparent-rule',
    fallbackReason:usable?null:!context.requested?'unsolicited-policy-unchanged':
      context.goalMode!=='practice'?'goal-excludes-practice':!simpleSelected.taskRef?'non-task-choice':
      !pool.some(c=>c.forecast.priorResponses>0)?'no-direct-independent-evidence':'no-distinct-eligible-condition',
    objective:CIRCUIT_TASK_POLICY.objective,units:CIRCUIT_TASK_POLICY.units,
    targetFullCreditProbability:CIRCUIT_TASK_POLICY.targetFullCreditProbability,
    targetStatus:'authored-provisional-not-a-learning-optimum',calibrated:false,
    simpleComparator:{candidateId:simpleSelected.id,priority:simpleSelected.priority,kind:'transparent-ladder-rule'},
    selectedCandidateId:selected.id,changedFromComparator:selected.id!==simpleSelected.id,
    forecasts,learningGain:null,retentionGain:null};
  const adaptation=chooseAdaptiveAction({candidates,rows,context,now});
  const adaptiveCandidate=adaptation?.selectedCandidateId&&candidates.find(c=>c.id===adaptation.selectedCandidateId&&c.eligible);
  if(adaptiveCandidate){selected=adaptiveCandidate;selected.reasons=unique([...selected.reasons,...adaptation.reasonCodes]);}
  decisionPolicy.adaptation=adaptation;
  decisionPolicy.conditionalComparator={candidateId:decisionPolicy.selectedCandidateId,mode:decisionPolicy.mode};
  decisionPolicy.selectedCandidateId=selected.id;
  decisionPolicy.changedFromComparator=selected.id!==simpleSelected.id;
  if(adaptiveCandidate)decisionPolicy.mode='bounded-assistance-rule';
  const allBlockers = unique(candidates.filter(c=>!c.eligible).flatMap(c=>c.reasons));
  const belief = { modelVersion:model.modelVersion, parametersVersion:model.parameters.version, calibrated:false,
    learningGain:null, inferenceRole:usable?'requested-practice-routing':'comparator-and-uncertainty', directJointObservations:model.jointObservations,
    estimates:model.estimates.map(e=>({key:e.key,targetIds:copy(e.task.targetIds),taskType:e.task.type,
      inputModality:e.task.inputModality,responseModality:e.task.responseModality,variety:e.task.condition.variety,
      independent:e.independent,assistance:copy(e.condition),eventIds:copy(e.eventIds),directObservations:e.directObservations,
      observedAt:e.observedAt,atObservation:copy(e.atObservation),prediction:copy(e.prediction),
      predictionTransition:copy(e.predictionTransition),evidenceOrigin:e.evidenceOrigin,generalizationClaim:null})),
    unknownDirections:DIRECTIONS.filter(d=>!rows.some(r=>r.admitted&&r.independent&&direction(r.task)===d)),
    graphTransfer:'No observations are copied to neighboring concepts.' };
  return {schemaVersion:1,policyVersion:CIRCUIT_VERSION,modelVersion:model.modelVersion,asOf:now,actor,
    contentVersion:source.version,card,ladder,belief,candidates,decisionPolicy,
    selected:{candidateId:selected.id,action:selected.action,reasonCodes:selected.action==='continue'?unique([...selected.reasons,...allBlockers]):selected.reasons,
      taskRef:selected.taskRef??null,mediaRef:selected.mediaRef??null,estimatedSeconds:selected.estimatedSeconds,
      delivery:selected.delivery??null,assistancePlan:adaptiveCandidate?adaptation.assistancePlan??null:null},
    continuation:{available:true,kind:'continue'},context,preferences,burden,
    evidenceSummary:{sourceEventIds:unique([...relevantIds]),responses:rows.length,admitted:rows.filter(r=>r.admitted).length,
      assistedResponses:rows.filter(assisted).length,nonIndependentResponses:rows.filter(r=>!r.independent).length,
      excluded:rows.filter(r=>!r.admitted).map(r=>({eventId:r.eventId,reasons:copy(r.exclusionReasons)})),
      exposureIsMastery:false,knowledgeFromNonClicks:false,attentionObserved:false},
    sourceExposureSummary:{count:sourceExposures.length,eventIds:sourceExposures.map(e=>e.id),learningClaim:null,
      mostRecentAt:sourceExposures.length?Math.max(...sourceExposures.map(e=>e.at)):null},
    warnings:['Prior, forgetting and scoring parameters are provisional; predictive intervals are not mastery scores.',
      'Conditional forecasts may route requested checks; their authored challenge target is not a measured learning optimum.',
      ...(tasks.length?[]:['No reviewed exercise is available for this source.'])] };
}
export function circuitTask(input) {
  const task = Tasks.supportTask(input.taskRef);
  if (!task || !reviewed(task, [], {userId:null,tenantId:null})) throw Error('Reviewed task unavailable.');
  const visibleSource = task.supports?.some(s=>s.role==='task'&&s.visibility==='visible'&&s.type==='transcript');
  return {schemaVersion:1,taskRef:ref(task),analysisRef:copy(task.analysisRef),mediaRef:copy(task.mediaRef),
    language:task.language,title:task.title,taskType:task.type,inputModality:task.inputModality,responseModality:task.responseModality,
    targetIds:copy(task.targetIds),condition:copy(task.condition),prompt:task.prompt,options:copy(task.options||null),
    source:visibleSource?task.source:null,sourceHidden:!visibleSource,
    supports:(task.supports||[]).map(s=>({id:s.id,type:s.type,visibility:s.visibility,role:s.role,...(s.visibility==='visible'?{text:s.text}:{})})),
    provenance:task.provenance||'Versioned authored task',reviewStatus:'versioned-authored-rubric',independentReviewVerified:false,
    requiresPlayback:task.inputModality==='auditory',playback:taskPlayback(task)};
}
export function circuitSupport(input) {
  const task = Tasks.supportTask(input.taskRef);
  if (!task || !reviewed(task, [], {userId:null,tenantId:null})) throw Error('Reviewed task unavailable.');
  const support = task.supports?.find(s=>s.id===input.supportId);
  if (!support) throw Error('Support unavailable.');
  return {schemaVersion:1,taskRef:ref(task),support:copy(support)};
}
export function circuitScore(input) {
  const task = Tasks.supportTask(input.taskRef);
  if (!task) throw Error('Task unavailable.');
  const response=input.response;
  if(!response || typeof response!=='object' || Array.isArray(response) || Object.keys(response).length!==1
    || !('choice' in response || 'answer' in response)) throw Error('One bounded response is required.');
  if('choice' in response) integer(response.choice,'response choice',0,99);
  else boundedText(response.answer,'response',300);
  const analysisRef=input.analysisRef||task.analysisRef;
  if(analysisRef.id!==task.analysisRef.id) throw Error('Analysis identity mismatch.');
  return {schemaVersion:1,taskRef:ref(task),analysisRef:copy(analysisRef),
    scoring:Cycle.scoreSupportResponse(task,Tasks.supportAnalysis(analysisRef),response)};
}
export function runCircuitOperation(input) {
  if(!input || typeof input!=='object' || Array.isArray(input)) throw Error('Invalid worker request.');
  switch(input.op){
    case 'catalogue':return circuitCatalogue();
    case 'moments':return circuitMoments(input);
    case 'snapshot':return circuitSnapshot(input);
    case 'task':return circuitTask(input);
    case 'support':return circuitSupport(input);
    case 'score':return circuitScore(input);
    default:throw Error('Unknown circuit operation.');
  }
}
