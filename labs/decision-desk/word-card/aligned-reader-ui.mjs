import { makePin, restorePin, resolveTap, segmentsFor, toScalarOffset } from './alignment.mjs';
import { languageRows, resolveLanguage, alignmentGraph } from './alignment-packs/index.mjs';
import {connectJournal} from './journal-sync.mjs';
import {reviewPosition,reviewUrl} from './review-route.mjs';
import { dueQueue, selectExercises, exerciseJournalWarning } from './aligned-exercises.mjs';
import { action, element, MOVE_LABELS, dueDescription, presentExercise, simulatorReplay } from './aligned-simulator-ui.mjs';

const $ = id => document.getElementById(id);
const lineLabels = {source:'Original', transliteration:'Transliteration', literal:'Literal gloss',
  translation:'Translation', grammar:'Grammar'};
const levelLabels = {lexical:'Word meaning', morphology:'Form', syntax:'Sentence structure', context:'Context', phrase:'Phrase'};
const names = new Intl.DisplayNames(['en'], {type:'language'});
function langName(lang) {
  try { return names.of(lang); }
  catch { return lang; }
}
const option = (id, label) => Object.assign(element('option', label), {value:id});
const labelFor = (label, input) => { const node = element('label',label); node.append(input); return node; };
const asText = (value, help) => typeof value === 'string' ? value : value?.[help] ?? value?.en ?? '';
const primaryLine = doc => doc.lines.find(line => line.kind === 'source');

function lineBlock(doc, line, relation, activate, onUnavailable, capture) {
  const block = element('div', null, 'aligned-line');
  const title = lineLabels[line.kind] + (line.kind === 'transliteration' ? ' · ' + line.convention : '');
  block.append(element('span', title, 'line-label'));
  const text = element('div', null, 'line-text');
  text.lang = line.lang;
  text.dir = line.dir;
  text.dataset.lineId = line.id;
  for (const segment of segmentsFor(doc, line.id)) {
    const piece = element('span', segment.text);
    if (segment.lang !== line.lang) piece.lang = segment.lang;
    if (segment.dir !== line.dir) piece.dir = segment.dir;
    const hits = segment.hits.filter(hit => hit.relationId === relation?.id);
    if (segment.relations.length) {
      piece.className = 'aligned-piece';
      piece.dataset.start = segment.start;
      piece.dataset.end = segment.end;
      piece.dataset.relations = JSON.stringify(segment.relations);
      piece.dataset.role = [...new Set(hits.map(hit => hit.role))].join(' ');
      piece.tabIndex = 0;
      piece.setAttribute('role','button');
      piece.setAttribute('aria-label',segment.text + (hits.length ? ', ' + hits.map(h => h.role).join(' and ') : ''));
      if (capture) piece.setAttribute('aria-haspopup','dialog');
      const select = event => {
        let scalar = segment.start;
        if (event?.detail > 0 && event.type === 'click') {
          const hit = document.caretPositionFromPoint?.(event.clientX,event.clientY);
          const range = !hit && document.caretRangeFromPoint?.(event.clientX,event.clientY);
          const textNode = hit?.offsetNode ?? range?.startContainer;
          if (textNode === piece.firstChild) {
            const offset = toScalarOffset(segment.text,hit?.offset ?? range.startOffset);
            if (offset !== null) scalar = Math.min(segment.end - 1,segment.start + offset);
          }
        }
        activate(line,segment,piece,scalar);
      };
      piece.addEventListener('click', select);
      piece.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); }
      });
      capture?.(line,segment,piece);
    } else if (segment.text.trim()) {
      piece.title = 'No verified alignment for this range.';
      const notify = () => onUnavailable(line,segment);
      piece.addEventListener('click', notify);
      if (/[\p{L}\p{N}]/u.test(segment.text)) {
        piece.tabIndex = 0;
        piece.setAttribute('role','button');
        piece.setAttribute('aria-label',segment.text + ', alignment unavailable');
        piece.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {event.preventDefault(); notify();}
        });
      }
    }
    text.append(piece);
  }
  block.append(text);
  return block;
}

export async function mountAlignedReader(params) {
  const row = resolveLanguage(params.get('aligned'));
  const requested = params.get('occurrence');
  const edition = params.get('edition') ?? params.get('revision');
  const matching = (row?.documents ?? []).filter(d => (!requested || d.id === requested) &&
    (edition === null || String(d.edition) === edition));
  const doc = requested && matching.length !== 1 ? null : matching[0];
  const requestedLearner = params.get('learner');
  const localId = requestedLearner && !requestedLearner.startsWith('account:') ? requestedLearner : 'local-reader';
  const synthetic = Boolean(globalThis.nabuFounderFixture) || params.get('stream') === 'replay';
  const stream = synthetic ? 'replay' : 'learner';
  let mounted = false;
  const {learnerId,journal} = synthetic ? {learnerId:localId,journal:simulatorReplay(localId)}
    : await connectJournal(localId, $('history-sync'),{onPull:() => {if (mounted && doc) calendar();}});
  mounted = true;
  const historyRows = () => journal.read(learnerId);
  let help = params.get('help') || 'en';
  const goals = {reading:'Reading',listening:'Listening',writing:'Writing',speaking:'Speaking',recognition:'Recognition',recall:'Recall',production:'Production',transfer:'Transfer',review:'Due review'};
  const requestedGoal = params.get('goal') === 'friday' ? 'transfer' : params.get('goal');
  let goal = Object.hasOwn(goals,requestedGoal) ? requestedGoal : 'reading';
  let position, currentPin, relation, relationsAtTap, session, responseLanguage = '';
  const reviewSkill = params.get('skill'), reviewModality = params.get('modality');
  const skills = ['recognition','recall','production'], modalities = ['reading','listening','writing','speaking'];
  let explicitSkill = goal === 'review' ? null : reviewSkill;
  let explicitModality = goal === 'review' ? null : reviewModality;
  let useGoalDimension = Object.hasOwn(goals,requestedGoal), lastPosition;
  function dimensions() {
    return {
      skill:(goal === 'review' && reviewSkill) || (explicitSkill ?? (useGoalDimension && skills.includes(goal) ? goal : '')),
      modality:(goal === 'review' && reviewModality) || (explicitModality ?? (useGoalDimension && modalities.includes(goal) ? goal : ''))
    };
  }
  function reviewLink(exercise,link = element('a','Review and follow-up')) {
    if (!doc || synthetic || !learnerId.startsWith('account:')) return null;
    const destination = () => reviewUrl(doc,{help,exerciseId:exercise?.id,position:position ?? lastPosition});
    link.href = destination();
    link.onclick = async event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      try {
        // Follow-up eligibility reads committed answers on the paired account.
        await journal.flush();
        location.assign(destination());
      } catch {
        const message = element('span','Practice is waiting to sync. Reconnect, then open Review again.','aligned-meta');
        message.setAttribute('role','status');
        if (!link.nextElementSibling?.classList.contains('review-sync-error')) {
          message.classList.add('review-sync-error');
          link.after(message);
        }
      }
    };
    return link;
  }
  const sourcePieces = new Map();

  function route(fields) {
    const url = new URL(location.href);
    url.search = '';
    for (const [key,value] of Object.entries({aligned:row?.id ?? params.get('aligned'), goal, help,
      learner:params.get('learner'), stream:synthetic ? 'replay' : null, ...fields})) {
      if (value != null && value !== '') url.searchParams.set(key,value);
    }
    return url;
  }
  function readingLink() {
    const a = element('a','Open the chapter reader');
    a.href = '../chapter/index.html';
    return a;
  }
  function status(message) {
    $('load-status').hidden = false;
    $('load-status').replaceChildren(element('span',message + ' '), readingLink());
  }
  function record(kind, pin, shown = {}) {
    return journal.record({kind, learnerId, stream, anchor:{...pin, contextId:doc.id}, shown});
  }
  function pinKey(lineId, start) { return JSON.stringify([lineId,start]); }
  function eligible() {
    const targets = alignmentGraph.targetsFor(doc.id, relation.id, doc.edition);
    const dueTarget = goal === 'review' && params.get('target');
    const targetIds = targets.map(t => t.id).filter(id => !dueTarget || id === dueTarget);
    return selectExercises({exercises:row.exercises,contextId:doc.id,edition:doc.edition, targetIds,
      sourceLanguage:doc.lang, events:historyRows(), learnerId, goal,
      mediaCapabilities:{canRecord:Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder),canPlay:typeof Audio === 'function'},
      ...dimensions(),
      responseLanguage:responseLanguage || undefined, stream});
  }
  function readingLines() { return doc.lines.filter(l => l.kind !== 'grammar'); }
  function grammar() { return relation.explanations[help] || 'No authored explanation in ' + langName(help) + '.'; }
  function helpOptions() {
    const codes = [...new Set(doc.relations.flatMap(r => Object.keys(r.explanations)))];
    if (!codes.includes(help)) codes.push(help);
    return codes;
  }
  function chooseHelp(onChange) {
    const select = element('select');
    select.append(...helpOptions().map(id => option(id,langName(id))));
    select.value = help;
    select.addEventListener('change', () => {
      help = select.value;
      const url = new URL(location.href);
      url.searchParams.set('help',help);
      window.history.replaceState(null,'',url);
      onChange();
    });
    return labelFor('Help language',select);
  }
  function grammarReceipt() {
    const pieces = relation.pieces.filter(p => {
      const l = doc.lines.find(v => v.id === p.line);
      return l.kind !== 'grammar' || l.lang === help;
    });
    return {relation:relation.id, language:help, text:grammar(), pieces, missing:asText(relation.missing,help),
      alternatives:(relation.alternatives ?? []).map(a => ({label:asText(a.label,help),cue:asText(a.cue,help)})),
      targetIds:relation.targets, exposureKeys:relation.exposureKeys ?? [],
      exposes:[...new Set(pieces.map(p => p.quote).filter(x => x.trim()))]};
  }

  function calendar() {
    const host = $('review-calendar');
    host.replaceChildren();
    const due = dueQueue(historyRows(), learnerId, Date.now(), stream).filter(d => d.sourceLanguage === doc.lang);
    if (due.length) {
      host.append(element('h2','Review calendar'));
      for (const entry of due) {
        const refs = alignmentGraph.relationsFor(entry.targetId);
        const ref = refs.find(r => r.docId === doc.id) ?? refs[0];
        const target = alignmentGraph.index.getNode(entry.targetId);
        const rowEl = element('p',null,'calendar-entry');
        const label = target?.label || entry.targetId;
        if (ref) {
          const go = element('a',label);
          go.href = route({occurrence:ref.docId,edition:ref.edition,relation:ref.relationId,
            goal:'review',target:entry.targetId,skill:entry.skill,modality:entry.modality});
          rowEl.append(go);
        } else rowEl.append(element('span',label));
        rowEl.append(element('span',dueDescription(entry)));
        host.append(rowEl);
      }
    }
    if (!synthetic && exerciseJournalWarning()) host.append(element('p',exerciseJournalWarning()));
    host.hidden = host.childElementCount === 0;
  }

  function finish() {
    if ($('card').open) $('card').close();
    if ($('practice').open) $('practice').close();
    session = null;
    const saved = position;
    position = null;
    calendar();
    if (!saved) return;
    if (restorePin(doc,saved.pin).status !== 'located' || !saved.node.isConnected) {
      status('This occurrence has changed. The saved range could not be verified.');
      $('load-status').tabIndex = -1;
      $('load-status').focus();
      return;
    }
    lastPosition = saved;
    reviewLink(null,$('reader-review-link'));
    const back = params.get('back');
    if (back) {
      try {
        const handoff = JSON.parse(sessionStorage.getItem('nabu.reader-return/1'));
        if (handoff?.token === back && handoff.target.occurrence === doc.id && handoff.target.edition === doc.edition &&
          handoff.target.relation === params.get('relation') && handoff.target.aligned === doc.lang) {
          sessionStorage.removeItem('nabu.reader-return/1');
          history.back();
          return;
        }
      } catch { /* Continue in the current reader when a tab handoff is unavailable. */ }
    }
    saved.node.focus({preventScroll:true});
    window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
  }

  function startExercise(exercise, ranking) {
    if (restorePin(doc,currentPin).status !== 'located') { finish(); return; }
    // Re-evaluate at activation so another tab can retire an already-seen fresh item.
    const current = eligible();
    if (!current.eligible.some(r => r.exercise.id === exercise.id)) { renderCard(); return; }
    const origin = current.next?.id === exercise.id && ranking === 'recommended' ? 'recommendation' : 'learner-choice';
    $('card').close();
    $('practice').showModal();
    session = presentExercise($('exercise'), {exercise,learnerId,anchor:{...currentPin,contextId:doc.id},
      selection:current, origin, synthetic, read:journal.read, record:journal.record, headingElement:$('practice-heading'), onReturn:finish, onUpdate:calendar, reviewLink,
      helpControl:notify => {
        const wrap = element('div',null,'practice-help');
        const details = element('details');
        const summary = element('summary','Grammar from the card');
        const explanation = element('p',grammar());
        explanation.dir = 'auto'; explanation.lang = help;
        details.append(summary,explanation);
        const show = () => {
          explanation.textContent = grammar();
          explanation.lang = help;
          if (details.open) notify({text:explanation.textContent,language:help,relation:relation.id,targetIds:relation.targets,
            exposureKeys:relation.explanations[help] ? relation.exposureKeys ?? [] : []});
        };
        details.addEventListener('toggle',show);
        wrap.append(chooseHelp(show),details);
        return wrap;
      }
    });
    $('practice-heading').setAttribute('tabindex','-1');
    $('practice-heading').focus();
  }

  function offers(host, ranking) {
    const targets = alignmentGraph.targetsFor(doc.id,relation.id,doc.edition);
    const related = row.exercises.filter(e => e.targetIds.some(id => targets.some(t => t.id === id)));
    if (!related.length) {
      host.append(element('p','No authored exercise for this target. You can keep reading.','passage-note'));
      return;
    }
    host.append(element('h3','Practice this ability'));
    const prefs = element('div',null,'alignment-navigation');
    const goalSelect = element('select');
    goalSelect.append(...Object.entries(goals).map(([id,label]) => option(id,label)));
    goalSelect.value = goal;
    goalSelect.onchange = () => {
      goal = goalSelect.value;
      useGoalDimension = true;
      if (modalities.includes(goal)) explicitModality = null;
      if (skills.includes(goal)) explicitSkill = null;
      renderCard();
    };
    prefs.append(labelFor('Goal',goalSelect));
    function dimensionFilter(name,values,choice,onSelect,locked) {
      const select = element('select');
      select.append(option('','All'));
      for (const value of values) {
        const hasTask = related.some(e => e.demands.some(d => d[name] === value));
        const o = option(value,value + (hasTask ? '' : ' · unavailable'));
        o.disabled = !hasTask;
        select.append(o);
      }
      select.value = choice;
      select.disabled = Boolean(locked);
      select.onchange = () => {onSelect(select.value);renderCard();};
      prefs.append(labelFor(name === 'skill' ? 'Skill' : 'Modality',select));
    }
    const {skill,modality} = dimensions();
    dimensionFilter('skill',skills,skill,value => {explicitSkill = value;},goal === 'review' && reviewSkill);
    dimensionFilter('modality',modalities,modality,value => {explicitModality = value;},goal === 'review' && reviewModality);
    const responses = [...new Set(related.map(e => e.responseLanguage))];
    const rs = element('select');
    rs.append(option('','All authored languages'),...responses.map(id => option(id,langName(id))));
    rs.value = responseLanguage;
    rs.onchange = () => { responseLanguage = rs.value; renderCard(); };
    prefs.append(labelFor('Response language',rs));
    host.append(prefs);
    const moves = element('div',null,'move-options');
    for (const [kind,label] of Object.entries(MOVE_LABELS)) {
      const best = ranking.eligible.find(r => r.exercise.move === kind);
      if (best) {
        const next = ranking.next?.id === best.exercise.id;
        const b = action(label + (next ? ' · next' : ''), () => startExercise(best.exercise,next ? 'recommended' : 'manual'),next ? 'primary' : 'quiet');
        b.dataset.exercise = best.exercise.id;
        moves.append(b);
      } else {
        const reject = ranking.rejected.find(r => r.exercise.move === kind && related.some(e => e.id === r.exercise.id));
        if (reject) {
          const disabled = element('button',label);
          disabled.type = 'button'; disabled.disabled = true; disabled.title = reject.reason;
          moves.append(disabled);
        }
      }
    }
    host.append(moves);
    const why = element('div',null,'next-reason');
    why.append(element('strong','Why next? '), document.createTextNode(ranking.why + (ranking.why.endsWith('.') ? '' : '.')));
    host.append(why,element('p',ranking.alternative,'aligned-meta'));
    for (const due of ranking.due) host.append(element('p',dueDescription(due),'aligned-meta'));
  }

  function unlinked(line, segment) {
    const message = 'No verified alignment for this range.';
    $('announce').textContent = message;
    $('passage-note').textContent = message + ' The underlined pieces have authored links.';
    for (const node of sourcePieces.values()) node.dataset.role = '';
    relation = null;
    currentPin = null;
    if (!$('card').open) return;
    $('card-language').textContent = 'Alignment unavailable';
    $('headword').textContent = segment.text;
    $('headword').lang = line.lang;
    $('meaning').textContent = message;
    $('meaning').lang = 'en';
    $('save').hidden = true;
    const lines = element('div',null,'card-lines');
    for (const l of readingLines()) lines.append(lineBlock(doc,l,null,selectPiece,unlinked));
    $('aligned-card').replaceChildren(lines);
  }
  function renderCard() {
    const host = $('aligned-card');
    host.hidden = false;
    host.replaceChildren();
    $('card-language').textContent = levelLabels[relation.level] + ' · ' + doc.register;
    const sourceLabels = [...new Set(relation.pieces.filter(p =>
      doc.lines.some(l => l.id === p.line && l.kind === 'source') && p.role === 'meaning').map(p => p.quote))];
    $('headword').textContent = sourceLabels.join(' … ') || currentPin.anchor.quote;
    $('headword').lang = doc.lang; $('headword').dir = 'auto';
    $('meaning').textContent = grammar(); $('meaning').lang = help; $('meaning').dir = 'auto';
    host.append(chooseHelp(() => {
      record('help',currentPin,grammarReceipt());
      renderCard();
      host.querySelector('label select').focus({preventScroll:true});
    }));
    if (relationsAtTap.length > 1) {
      const alternatives = element('div',null,'aligned-analyses');
      alternatives.append(element('strong','Analyses at this range'));
      for (const r of relationsAtTap) {
        const targets = alignmentGraph.targetsFor(doc.id,r.id,doc.edition);
        const b = action((levelLabels[r.level] ?? r.level) + ' · ' + (targets[0]?.label ?? r.id), () => {
          relation = r;
          record('help',currentPin,grammarReceipt());
          renderCard();
        });
        b.setAttribute('aria-pressed',String(r.id === relation.id));
        alternatives.append(b);
      }
      host.append(alternatives);
    }
    if (relation.missing) host.append(element('p',asText(relation.missing,help),'alignment-gap'));
    if (relation.alternatives?.length) {
      const ul = element('ul',null,'reading-alternatives');
      for (const alt of relation.alternatives) ul.append(element('li',
        [asText(alt.label,help),asText(alt.cue,help)].filter(Boolean).join(' · ')));
      host.append(ul);
    }
    const legend = element('p',null,'alignment-legend');
    legend.append(element('span','Carries meaning','meaning-key'));
    if (relation.pieces.some(p => p.role === 'cue')) legend.append(element('span','Context cue','cue-key'));
    host.append(legend);
    const lines = element('div',null,'card-lines');
    for (const line of doc.lines.filter(l => l.kind !== 'grammar' || l.lang === help)) {
      lines.append(lineBlock(doc,line,relation,selectPiece,unlinked));
    }
    host.append(lines);
    const note = element('p','','aligned-meta'); note.id = 'aligned-status';note.setAttribute('role','status');host.append(note);
    const actions = element('section',null,'exercise-offers');
    const ranking = eligible();
    offers(actions,ranking);
    host.append(actions);
    record('offer',currentPin,{relation:relation.id,policy:ranking.policy,observedThrough:ranking.observedThrough,
      recommended:ranking.next?.id ?? null,moves:[...actions.querySelectorAll('button')].map(b =>
        ({exerciseId:b.dataset.exercise ?? null,label:b.textContent,disabled:b.disabled,reason:b.title})),
      why:ranking.why,alternative:ranking.alternative,goal,...dimensions(),responseLanguage:responseLanguage || null});
    const saved = historyRows().some(e => e.kind === 'save' && e.anchor.occurrenceId === currentPin.occurrenceId &&
      e.shown.relation === relation.id && e.anchor.edition === doc.edition);
    $('save').hidden = false;
    $('save').textContent = saved ? 'Saved' : 'Save card'; $('save').disabled = saved;
    for (const node of sourcePieces.values()) {
      node.dataset.role = node.dataset.relationHits ? JSON.parse(node.dataset.relationHits)
        .filter(h => h.relationId === relation.id).map(h => h.role).join(' ') : '';
    }
  }
  function selectPiece(line, segment, node, scalar = segment.start, prefer) {
    const pin = makePin(doc,line.id,scalar);
    if (!pin || restorePin(doc,pin).status !== 'located') { status('The original range could not be verified.'); return; }
    const hits = resolveTap(doc,line.id,scalar);
    if (!hits.length || (prefer && !hits.some(r => r.id === prefer))) { status('The requested alignment is unavailable.'); return; }
    if (!position) position = {pin, node, x:window.scrollX, y:window.scrollY};
    currentPin = pin;
    relationsAtTap = hits;
    // Within the card a reverse tap on one of this relationship’s pieces preserves its analysis.
    relation = hits.find(r => r.id === (prefer ?? ($('card').open && relation?.id))) ?? hits[0];
    if (!$('card').open) $('card').showModal();
    record('open',pin,{...grammarReceipt(),stimulus:primaryLine(doc).text});
    renderCard();
  }

  $('open-alignment').textContent = 'Word-card rehearsal'; $('open-alignment').href = './index.html';
  $('open-replay').hidden = true;
  $('aligned-card').hidden = false;
  $('built').hidden = $('translations').hidden = true;
  $('page-content').hidden = false;
  $('target').textContent = row ? (synthetic ? 'Synthetic replay · ' : 'Learning · ') + row.label : 'Aligned reading';
  $('title').textContent = doc?.title ?? 'Choose a passage';
  document.title = $('title').textContent + ' · Nabu Reader';
  $('title').dir = 'auto';
  const nav = $('alignment-navigation');
  nav.hidden = false;
  const language = element('select');
  language.append(...languageRows.map(l => option(l.id,l.label)));
  if (row && !languageRows.some(l => l.id === row.id)) language.append(option(row.id,row.label));
  language.value = row?.id ?? '';
  language.onchange = () => location.assign(route({aligned:language.value}));
  nav.append(labelFor('Reading language',language));
  if (row?.documents.length) {
    const passages = element('select');
    passages.append(...row.documents.map(d => option(JSON.stringify([d.id,d.edition]),d.title)));
    passages.value = doc ? JSON.stringify([doc.id,doc.edition]) : '';
    passages.onchange = () => {
      const [id,version] = JSON.parse(passages.value);
      location.assign(route({occurrence:id,edition:version}));
    };
    nav.append(labelFor('Passage',passages));
  }
  if (!doc) {
    $('passage-note').hidden = true;
    status(requested || edition !== null ? 'The requested occurrence in that edition is unavailable.' :
      'This language has no authored aligned passage here. You can read your own text.');
    return;
  }
  const reviewEntry = $('reader-review-link');
  if (reviewLink(null,reviewEntry)) reviewEntry.hidden = false;
  $('load-status').hidden = true;
  $('passage-note').textContent = 'Tap an underlined piece in any line to inspect its meaning.';
  const capture = (line,s,node) => {
    sourcePieces.set(pinKey(line.id,s.start),node);
    node.dataset.relationHits = JSON.stringify(s.hits);
  };
  for (const line of readingLines()) $('passage').append(lineBlock(doc,line,null,selectPiece,unlinked,capture));
  const firstMarked = readingLines().flatMap(l => segmentsFor(doc,l.id).filter(s => s.hits.length).map(s => ({l,s})))[0];
  if (firstMarked) {
    const {l,s} = firstMarked;
    const pin = makePin(doc,l.id,s.start);
    record('view',pin,{stimulus:primaryLine(doc).text, lines:readingLines().map(({id,lang,text}) => ({id,lang,text})),
      targetIds:[...new Set(doc.relations.filter(r => r.pieces.some(p =>
        doc.lines.some(l => l.id === p.line && ['translation','literal'].includes(l.kind)))).flatMap(r => r.targets))],
      exposureKeys:doc.relations.filter(r => r.pieces.some(p => {
        const kind = doc.lines.find(l => l.id === p.line)?.kind;
        return kind === 'translation' || kind === 'literal';
      })).flatMap(r => r.exposureKeys ?? []),
      exposes:readingLines().filter(l => l.kind === 'translation' || l.kind === 'literal').map(l => l.text).filter(Boolean)});
  }
  $('dismiss-card').onclick = $('return-to-source').onclick = finish;
  $('save').onclick = () => {
    record('save',currentPin,{relation:relation.id});
    $('save').disabled = true;
    $('save').textContent = 'Saved';
    $('aligned-status').textContent = 'Saved at this occurrence.';
  };
  $('dismiss-practice').onclick = () => session?.close();
  for (const id of ['practice','card']) $(id).addEventListener('cancel',event => {
    event.preventDefault();
    if (id === 'practice') session?.close(); else finish();
  });
  calendar();
  if (params.has('resume')) {
    const saved = reviewPosition(doc,params.get('resume'));
    const node = saved && sourcePieces.get(pinKey(saved.pin.lineId,saved.pin.anchor.start));
    if (!node) { status('The saved position could not be verified in this edition.'); return; }
    lastPosition = saved;
    node.focus({preventScroll:true});
    window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
    return;
  }
  if (params.has('relation')) {
    const linked = doc.relations.find(r => r.id === params.get('relation'));
    const piece = linked?.pieces.find(p => doc.lines.some(l => l.id === p.line && l.kind === 'source') && p.role === 'meaning')
      ?? linked?.pieces.find(p => doc.lines.some(l => l.id === p.line && l.kind === 'source'));
    const line = piece && doc.lines.find(l => l.id === piece.line);
    const seg = line && segmentsFor(doc,line.id).find(s => s.start === piece.start);
    const node = seg && sourcePieces.get(pinKey(line.id,seg.start));
    if (node) {
      node.scrollIntoView({block:'nearest'});
      selectPiece(line,seg,node,seg.start,linked.id);
    } else status('The requested relationship has no verified source range in this edition.');
  }
}
