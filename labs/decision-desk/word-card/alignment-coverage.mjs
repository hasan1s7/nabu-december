// Inspect the assembled, versioned bank from the command line without a DOM.
import {languageRows,resolveLanguage} from './alignment-packs/index.mjs';
import {targetFamilies} from './alignment.mjs';

const relationReport = process.argv.includes('--relations');
const rows = process.argv.includes('--varieties') ? ['ar-LB','pt-BR','zh-Hans'].map(resolveLanguage) : languageRows;
const emit = fields => console.log(fields.join('\t'));
if (relationReport) {
  emit(['Language','Source','Edition','Relation','Help languages','Availability','Authored exercise IDs']);
  for (const row of rows) for (const doc of row.coverage) for (const rel of doc.relations) {
    emit([row.id,doc.id,doc.edition,rel.id,rel.helpLanguages.join(','),rel.exercises.length ? 'playable' : 'explanation only',rel.exercises.join(',')]);
  }
} else {
  const moves = ['reveal','contrast','fresh','use'];
  emit(['Language','Registry ID','Editions',...moves,'Listening clips','Speaking rubrics','Explanation-only relations','Contract dimensions','Families']);
  for (const row of rows) {
    const relations = row.coverage.flatMap(doc => doc.relations);
    const families = new Set(row.documents.flatMap(doc => doc.targets.map(t => t.family)));
    emit([row.id,row.registryId ?? 'historical',row.documents.length,
      ...moves.map(move => row.exercises.filter(ex => ex.move === move).length),
      row.exercises.filter(e=>e.audio).length,row.exercises.filter(e=>e.format==='recording').length,
      relations.filter(r => !r.exercises.length).length,row.capabilities.independentlyAssessed.join(','),
      targetFamilies.filter(f => families.has(f)).join(',')]);
  }
}
