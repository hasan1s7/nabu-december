// The founder Desk rehearses the same graph query, offer and Simulator form
// as a card. All observations here belong to a disposable replay stream.
import {languageRows, resolveLanguage, alignmentGraph} from '../word-card/alignment-packs/index.mjs';
import {makePin, targetFamilies} from '../word-card/alignment.mjs';
import {selectExercises} from '../word-card/aligned-exercises.mjs';
import {presentExercise, simulatorReplay, MOVE_LABELS, action, element} from '../word-card/aligned-simulator-ui.mjs';

function selector(parent, labelText, entries) {
  const label = element('label', labelText);
  const control = element('select');
  fill(control, entries);
  label.append(control);
  parent.append(label);
  return control;
}
function fill(control, entries, value) {
  control.replaceChildren(...entries.map(([id,label]) => new Option(label,id)));
  if ([...control.options].some(option => option.value === value)) control.value = value;
}
const any = [['','Any']];
const entries = values => values.map(value => [value,value]);

export function mountLandscape(panel, scene, explanationLanguage) {
  const learnerId = 'founder-simulator';
  const replay = simulatorReplay(learnerId);
  const controls = element('div',null,'settings');
  const lang = selector(controls,'Source language',languageRows.map(row => [row.id,row.label]));
  const family = selector(controls,'Target family',[...any,...entries(targetFamilies)]);
  const target = selector(controls,'Ability',[]);
  const goal = selector(controls,'Goal',[
    ['reading','Understand what I read'],['writing','Write a response'],['listening','Understand what I hear'],['speaking','Say it aloud'],['transfer','Use it in a new context'],['review','Review what is due'],
  ]);
  const refine = element('details');
  refine.append(element('summary','Skill and modality'));
  const refinements = element('div',null,'settings');
  const skill = selector(refinements,'Skill',[...any,...entries(['recognition','recall','production'])]);
  const modality = selector(refinements,'Modality',[...any,...entries(['reading','listening','writing','speaking'])]);
  refine.append(refinements);
  const results = element('div',null,'landscape-results');
  panel.append(element('p','Synthetic session · answers stay in this tab.'),controls,refine,results);
  const row = () => resolveLanguage(lang.value);
  let preferredDoc, lastView;
  function targets() {
    const options = new Map();
    for (const doc of row()?.documents ?? []) for (const node of doc.targets) {
      if (!family.value || family.value === node.family) options.set(node.id,node.label);
    }
    fill(target,[...options],target.value);
  }
  function display() {
    results.replaceChildren();
    const language = row();
    const refs = alignmentGraph.relationsFor(target.value);
    const doc = language?.documents.find(doc => doc.id === preferredDoc && refs.some(ref => ref.docId === doc.id && ref.edition === doc.edition))
      ?? language?.documents.find(doc => refs.some(ref => ref.docId === doc.id && ref.edition === doc.edition));
    if (!doc) {
      results.append(element('p','There is no authored occurrence for this selection.'));
      return;
    }
    const matches = doc.relations.filter(r => r.targets.includes(target.value));
    const sourceLines = doc.lines.filter(line => line.kind === 'source');
    const relation = matches.find(r => r.pieces.some(p => sourceLines.some(l => l.id === p.line)));
    const piece = relation?.pieces.find(p => p.role === 'meaning' && sourceLines.some(l => l.id === p.line))
      ?? relation?.pieces.find(p => sourceLines.some(l => l.id === p.line));
    const pin = piece && makePin(doc,piece.line,piece.start);
    if (!pin) {
      results.append(element('p','There is no verified source range for this ability.'));
      return;
    }
    const quote = element('blockquote',sourceLines.map(l => l.text).join('\n'));
    quote.lang = doc.lang;
    quote.dir = doc.dir;
    const back = element('a','Open this occurrence in the reader');
    back.href = './index.html?' + new URLSearchParams({aligned:doc.lang,occurrence:doc.id,
      edition:doc.edition,relation:relation.id,help:explanationLanguage(),stream:'replay',learner:learnerId});
    const anchor = {...pin, contextId:doc.id, relationId:relation.id};
    if (lastView !== pin.occurrenceId) {
      replay.record({kind:'view',anchor,shown:{lines:sourceLines.map(l=>({id:l.id,text:l.text})),targetId:target.value}});
      lastView = pin.occurrenceId;
    }
    const selection = selectExercises({exercises:language.exercises, targetIds:[target.value],
      events:replay.read(), learnerId, sourceLanguage:doc.lang, contextId:doc.id, edition:doc.edition, goal:goal.value,
      stream:'replay',skill:skill.value || undefined,modality:modality.value || undefined,
      mediaCapabilities:{canPlay:typeof Audio === 'function',canRecord:Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder)},
      dueOnly:goal.value === 'review'});
    results.append(quote,back,element('p',selection.why));
    if (selection.alternative) results.append(element('small',selection.alternative));
    const session = element('dialog',null,'exercise-sheet');
    session.setAttribute('aria-label','Exercise Simulator');
    const moves = element('div',null,'landscape-moves');
    const counts = new Map();
    for (const {exercise} of selection.eligible) {
      const count = (counts.get(exercise.move) ?? 0) + 1;
      counts.set(exercise.move,count);
      const name = (exercise.audio ? 'Listen · ' : exercise.format === 'recording' ? 'Speak · ' : '') + MOVE_LABELS[exercise.move] + (count > 1 ? ' · ' + count : '');
      const button = action(name + (exercise.answer.status === 'draft' ? ' · draft' : ''), () => {
        const scroll = {left:window.scrollX,top:window.scrollY,behavior:'instant'};
        document.body.append(session);
        session.showModal();
        const running = presentExercise(session,{exercise,learnerId,anchor,selection,origin:'founder-landscape',
          returnLabel:'Return to the map',synthetic:true,onReturn:() => {
            session.close();
            session.remove();
            display();
            const again = [...results.querySelectorAll('[data-exercise]')].find(b => b.dataset.exercise === exercise.id);
            (again ?? target).focus({preventScroll:true});
            window.scrollTo(scroll);
          }});
        session.oncancel = event => {event.preventDefault();running.close();};
      });
      button.dataset.exercise = exercise.id;
      moves.append(button);
    }
    results.append(moves);
  }
  function follow(nextScene) {
    const selected = resolveLanguage(nextScene.pack);
    if (!selected) return;
    lang.value = selected.id;
    preferredDoc = 'motif/' + nextScene.id;
    family.value = '';
    targets();
    const current = selected.documents.find(d => d.id === preferredDoc);
    if (current?.targets[0]) target.value = current.targets[0].id;
    if (panel.open) display();
  }
  lang.onchange = () => {preferredDoc = null;targets();display();};
  family.onchange = () => {targets();display();};
  for (const control of [target,goal,skill,modality]) control.onchange = display;
  panel.addEventListener('toggle',() => {if (panel.open) display();});
  follow(scene);
  return {follow};
}
