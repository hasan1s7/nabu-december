import {OCCURRENCES, PROMPTS, resolveOccurrence} from '../content.mjs';
import {uniquePiece} from '../alignment.mjs';
import {target, demand} from './authored.mjs';

const nativeIds = ['es-storm','es-hold','es-hold-v2','es-present','es-past'];
const future = OCCURRENCES['es-storm'].constructionId;
const person = 'es/first-person-plural';
const time = 'es/future-time';
const repeated = 'es/aguantamos/time-in-context';
const lemma = 'es/lemma/aguantar';
const sourceDocId = o => 'word-card/' + o.sourceId + '/' + o.segmentId;
const formOf = o => 'es/form/' + o.surface;

// English translations of the entire native source segment. The card's
// established choice of English sense is retained in each new full line.
const text = {
  'es-storm': ['I passed her the last blanket. “If another gust comes, we’ll hold out here until the storm lets up.”',
    'we’ll hold out','hold out','hasta que amaine'],
  'es-hold': ['The door gave way again. “Then we’ll hold the door in place together,” said Inés.',
    'we’ll hold the door in place','hold','la puerta entre los dos'],
  'es-hold-v2': ['Inés pointed to the latch. “Then we’ll hold the door in place together.”',
    'we’ll hold the door in place','hold','la puerta entre los dos'],
  'es-present': [OCCURRENCES['es-present'].meaning,'We put up with','put up with','Cada noche'],
  'es-past': [OCCURRENCES['es-past'].meaning,'We put up with','put up with','Anoche'],
};

function project(id) {
  const o = OCCURRENCES[id];
  const located = resolveOccurrence(o.ref);
  if (located.status !== 'located') throw Error('Original word-card occurrence unavailable: ' + id);
  const segment = located.source.segments.find(s => s.id === o.segmentId);
  const [translation, verb, sense, cue] = text[id];
  const lines = [{id:'source',kind:'source',lang:'es',text:segment.text},
    {id:'en',kind:'translation',lang:'en',text:translation}];
  const ref = {line:'source',start:o.start,end:o.end,quote:o.surface,role:'meaning'};
  const p = (line,quote,role) => uniquePiece(lines,line,quote,role);
  const isFuture = o.constructionId === future;
  const holdDoor = o.senseId === OCCURRENCES['es-hold'].senseId;
  const actualPerson = isFuture ? 'we’ll' : 'We';
  const senseLabel = holdDoor ? 'Hold something in place' : 'Hold out or endure';
  const construction = target(o.constructionId,'construction','form/grammar',
    isFuture ? 'Infinitive + -emos · first-person plural future' : id === 'es-present' ? 'First-person plural present' : 'First-person plural preterite');
  const group = isFuture ? target(time,'form','form/grammar','Future time on a finite verb')
    : target(repeated,'construction','form/grammar','Present or preterite from the time cue');
  const targets = [construction,group,target(person,'form','form/grammar','First-person plural subject'),
    target(formOf(o),'form','form/grammar',o.surface),target(lemma,'term','word/sense','aguantar'),
    target(o.senseId,'term','word/sense',senseLabel)];
  const relation = (key,level,targetIds,pieces,en,es,more={}) => ({id:id+'/'+key,level,targets:targetIds,
    pieces,explanations:{en,es},...more});
  const reading = holdDoor ? 'Aguantar means to hold something in place here. La puerta is what the speakers will hold.'
    : isFuture ? 'The speakers intend to hold out at the shelter until the storm lets up.'
    : id === 'es-present' ? 'Cada noche frames enduring the cold as a repeated habit.' : 'Anoche places the endurance of the cold on the previous night.';
  // In the door translation “the door” corresponds to the explicit Spanish
  // object. It is never licensed as a translation of the verb alone.
  const enMeaning = holdDoor ? [p('en','we’ll hold'),p('en','in place')] : [p('en',verb)];
  const relations = [
    relation('word','lexical',[o.senseId,formOf(o),o.constructionId,person,group.id],
      [ref,...enMeaning,p('source',cue,'cue')],reading,
      holdDoor ? 'Aquí aguantar significa sostener la puerta.' : 'Aquí aguantar significa resistir.',
      {exposureKeys:[o.senseId,formOf(o)]}),
  ];
  if (isFuture) {
    relations.push(relation('infinitive','morphology',[o.senseId,lemma],
      [p('source','aguantar'),p('en',sense),...(holdDoor?[p('en','in place')]:[])],
      'Aguantar is the infinitive base of this future form.', 'Aguantar es el infinitivo que sirve de base al futuro.'));
  }
  const ending = isFuture ? 'emos' : 'amos';
  const grammar = relation('ending','morphology',[formOf(o),o.constructionId,person,group.id],
    [p('source',ending),p('en',actualPerson),...(isFuture?[]:[p('source',cue,'cue')])], o.build,
    isFuture ? 'El infinitivo aguantar más -emos expresa la primera persona del plural del futuro.'
    : 'La terminación -amos aparece tanto en el presente como en el pretérito. El complemento temporal orienta la lectura.',
    isFuture ? {} : {alternatives:[{label:'Habitual present',cue:'Cada noche'}, {label:'Completed past',cue:'Anoche'}],
      missing:'The ending alone cannot distinguish present from preterite.'});
  relations.push(grammar);
  if (holdDoor) {
    relations.push(relation('object','syntax',[],[p('source','la puerta'),p('en','the door')],
      'La puerta is the direct object of the verb in the quoted speech.',
      'La puerta es el complemento directo de aguantar en las palabras de Inés.'));
    relations.push(relation('together','phrase',[],[p('source','entre los dos'),p('en','together')],
      'The phrase entre los dos indicates a shared effort.', 'Entre los dos indica que colaboran.'));
  }
  return {id:sourceDocId(o),edition:o.revision,lang:'es',dir:'ltr',script:'Latn',register:'Contemporary written Spanish',
    title:o.title+' · '+(isFuture?(holdDoor?'la puerta':'la tormenta'):cue)+' · v'+o.revision,
    lines,relations,targets,edges:[{from:formOf(o),to:lemma,type:'inflection_of'}],
    provenance:{kind:'authored example',source:'word-card/content.mjs',ref:o.ref,sourceId:o.sourceId,
      segmentId:o.segmentId,annotationId:o.id,start:o.start,end:o.end,quote:o.surface}};
}
const documents = nativeIds.map(project);

function existingPrompt(id,move,targets,skill,modality,ambiguity,exposureKeys=[]) {
  const q = PROMPTS[id];
  const demands = targets.map(t => demand(t,skill,modality));
  const isChoice = q.mode === 'choice';
  return {id:'word-card/exercise/'+q.id,move,targetIds:targets,sourceLanguage:'es',stimulusLanguage:'es',promptLanguage:'en',
    responseLanguage:isChoice?'en':'es',contextId:sourceDocId(q.anchor),format:isChoice?'choice':'text',
    stimulus:q.stimulus,prompt:q.question,...(isChoice?{options:q.options}:{}),
    answer:{status:'authored',accepted:isChoice?[q.key]:q.accepted,wrong:q.wrong},demands,supports:demands,
    exposureKeys,ambiguity,provenance:{source:'word-card/content.mjs',ref:q.anchor.ref,prompt:q.id,revision:q.anchor.revision}};
}
const exercises = documents.map((doc,i) => {
  const o = OCCURRENCES[nativeIds[i]];
  const demands = [demand(o.constructionId,'recognition','reading')];
  return {id:'word-card/reveal/'+o.id,move:'reveal',targetIds:[o.constructionId],sourceLanguage:'es',promptLanguage:'en',
    responseLanguage:'en',contextId:doc.id,format:'reveal',stimulus:doc.lines[0].text,prompt:o.build,
    answer:{status:'authored',accepted:[]},demands,supports:[],ambiguity:'Reading the supplied explanation creates no independent observation.',
    provenance:{ref:o.ref,revision:o.revision}};
});
exercises.push(
  existingPrompt('es-meaning','contrast',[OCCURRENCES['es-storm'].senseId],'recognition','reading','Identifies the intended sense in the shelter scene.',[OCCURRENCES['es-storm'].senseId]),
  existingPrompt('es-hold-meaning','contrast',[OCCURRENCES['es-hold'].senseId],'recognition','reading','Identifies the physical-support sense in the door scene.',[OCCURRENCES['es-hold'].senseId]),
  existingPrompt('es-recall','contrast',[formOf(OCCURRENCES['es-storm'])],'recall','writing','Recalls the entire written future form from its supplied meaning.',[formOf(OCCURRENCES['es-storm'])]),
  ...['es-prior-who','es-who'].map(id=>existingPrompt(id,'fresh',[person],'recognition','reading','This identifies the subject person and number on a different verb. The response does not identify tense.')),
  ...['es-prior-when','es-when'].map(id=>existingPrompt(id,'fresh',[time],'recognition','reading','This identifies future time on a different verb. The response does not identify the subject.')),
  ...['es-present-when','es-past-when'].map(id=>existingPrompt(id,'contrast',[repeated],'recognition','reading','Reading the time expression distinguishes the interpretation. A correct answer does not show that the spelling disambiguates tense.')),
  ...['es-production','es-prior-production'].map(id=>existingPrompt(id,'use',[future],'production','writing','Produces a written first-person plural future from the supplied infinitive and intended meaning.'))
);
export const wordCardPack = {documents,exercises};

// Resolve the native occurrence against the original immutable edition, then
// verify its exact source text and meaning range in the selected catalog.
export function wordCardAlignmentLink(ref, docs) {
  const o = OCCURRENCES[ref?.annotationId];
  if (!o || !Array.isArray(docs) || (!nativeIds.includes(o.id) && o.id !== 'ar-loan')) return null;
  if (ref.contentId !== o.sourceId || ref.version !== o.revision) return null;
  const located = resolveOccurrence(ref);
  if (located.status !== 'located') return null;
  const original = located.source.segments.find(s => s.id === o.segmentId);
  const id = o.id === 'ar-loan' ? o.sourceId : sourceDocId(o);
  const relationId = o.id === 'ar-loan' ? id+'/verb' : o.id+'/word';
  const matches = docs.filter(d=>d.id===id && d.edition===o.revision && d.lang===o.lang);
  if (matches.length!==1 || !original) return null;
  const doc = matches[0];
  const source = doc.lines.find(l=>l.kind==='source' && l.id==='source');
  const relation = doc.relations.find(r=>r.id===relationId);
  const bound = doc.provenance?.ref;
  if (bound?.contentId!==o.sourceId || bound.version!==o.revision || bound.annotationId!==o.id ||
      source?.text!==original.text || !relation?.pieces.some(p=>p.line===source.id && p.start===o.start &&
      p.end===o.end && p.quote===o.surface && p.role==='meaning')) return null;
  return {aligned:o.lang,occurrence:doc.id,edition:doc.edition,relation:relation.id};
}
