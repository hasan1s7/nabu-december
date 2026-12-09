// The existing portable reader supplies the endonyms in the standalone build.
// The registry test compares every row with public/nabu-core.js::LANGUAGES.
import {SUPPORT_LANGUAGES} from '../content.mjs';
import {prepareAlignment,buildAlignmentGraph} from '../alignment.mjs';
import {validateExerciseBank} from '../aligned-exercises.mjs';
import fr from './fr.mjs';
import zh from './zh.mjs';
import ru from './ru.mjs';
import ar from './ar.mjs';
import {archived} from './archive.mjs';
import {historicalArabic} from './historical-ar.mjs';
import {motif} from './motif.mjs';
import {oral} from './oral.mjs';
import {keyrooms} from './keyroom.mjs';
import {wordCardPack} from './word-card.mjs';

function freeze(value) {
  if (value && typeof value==='object' && !Object.isFrozen(value)) {
    for (const member of Object.values(value)) freeze(member);
    Object.freeze(value);
  }
  return value;
}
const packs = [fr,zh,ru,ar,{documents:historicalArabic,exercises:[]},wordCardPack,archived,motif,keyrooms,oral];
export const documents = Object.freeze(packs.flatMap(p=>p.documents).map(prepareAlignment));
export const alignmentGraph = buildAlignmentGraph(documents);
export const exercises = freeze(validateExerciseBank(packs.flatMap(p=>p.exercises),
  documents.flatMap(doc=>doc.targets.map(t=>t.id))));

const distinct = values => [...new Set(values)].sort();
function row(id,label,registryId,variants) {
  const docs = documents.filter(doc=>variants.includes(doc.lang));
  const bank = exercises.filter(ex=>variants.includes(ex.sourceLanguage));
  const targetBank = new Map();
  for (const exercise of bank) for (const targetId of exercise.targetIds) {
    if (!targetBank.has(targetId)) targetBank.set(targetId,[]);
    targetBank.get(targetId).push(exercise);
  }
  const coverage = docs.map(doc=>({
    id:doc.id,edition:doc.edition,
    relations:doc.relations.map(rel=>({
      id:rel.id,exercises:distinct(rel.targets.flatMap(t=>(targetBank.get(t)??[])
        .filter(ex=>ex.sourceLanguage===doc.lang).map(ex=>ex.id))),
      helpLanguages:Object.keys(rel.explanations)
    }))
  }));
  return freeze({id,label,registryId,documents:docs,exercises:bank,coverage,
    status:bank.length?'playable':docs.length?'explanation-only':'reading-only',
    capabilities:{
      moves:distinct(bank.map(e=>e.move)),
      helpLanguages:distinct(docs.flatMap(d=>d.relations.flatMap(r=>Object.keys(r.explanations)))),
      responseLanguages:distinct(bank.map(e=>e.responseLanguage)),
      modalities:distinct(bank.flatMap(e=>e.demands.map(d=>d.modality))),
      independentlyAssessed:distinct(bank.flatMap(e=>e.answer.status==='authored'
        ? e.supports.map(d=>d.skill+'/'+d.modality) : [])),
      explanationOnly:coverage.filter(d=>d.relations.every(r=>r.exercises.length===0)).map(d=>d.id)
    }});
}
const variants = {ar:['ar','ar-LB'],zh:['zh','zh-Hans'],pt:['pt','pt-BR']};
const registryId = id=>id==='zh'?'zh-CN':id;
export const languageRows = Object.freeze([
  ...SUPPORT_LANGUAGES.map(({id,label})=>row(id,label,registryId(id),variants[id]??[id])),
  row('he','עברית',null,['he']),row('sw','Kiswahili',null,['sw'])
]);
const rowsById = new Map(languageRows.map(r=>[r.id,r]));
rowsById.set('zh-CN',rowsById.get('zh'));
for (const [variety,parent,label] of [['ar-LB','ar','العربية اللبنانية'],['pt-BR','pt','Português (Brasil)'],['zh-Hans','zh','中文（普通话）']]) {
  rowsById.set(variety,row(variety,label,registryId(parent),[variety]));
}
export function resolveLanguage(id) { return rowsById.get(id)??null; }
