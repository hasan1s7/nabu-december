// Convert recovered occurrence-bound authoring data, never arbitrary input text.
// The CJK and RTL editions retain their source bytes, even at editorial boundaries.
import {uniquePiece} from '../alignment.mjs';
import {archiveRows} from './archive-rows.mjs';

export const scripts = {ar:'Arab',he:'Hebr',ja:'Jpan',ko:'Kore',ru:'Cyrl',zh:'Hans'};
const rtl = new Set(['ar','he']);
const grammarSkills = new Set(['ar-she-pronoun','ar-books-number','it-negation','es-no-hay','pt-negation',
  'tr-three','pt-three','ko-two-books','ja-three-books','zh-two-volumes']);
// These old choice sets distinguish quantities only. A correct choice does not
// isolate the classifier, inflection, or the noun read alongside the number.
const measuredQuantities = new Map([
  ['ar-books-number','One book or more than one'], ['zh-two-volumes','The quantity two'],
  ['ko-two-books','The quantity two'], ['ja-three-books','The quantity three'],
  ['pt-three','The quantity three'], ['tr-three','The quantity three']
]);
// These four checks require applying the form to a new proposition; the
// remaining archived choices repeat the same gloss or quantity distinction.
const transferChecks = new Set(['es-no-hay','de-without','it-negation','pt-negation']);
function exposureKeys(row) {
  return transferChecks.has(row.id) ? [] : ['archive/gloss/'+row.skill];
}
const archives = {
  'Nabu/index.html':'83cad7e701b1e9fc21882f72b7fbc6f6c74f382ebd69d26afccb0ed20df9ff6a',
  'Nabu/reading/lines.mjs':'c7fe92ceca826365c48d29db19921cceb0d185881f5a54ba345a57b779a3a81a',
  'Nabu/reading/guide.mjs':'02aa2cbe1abce1c05db04e28522f4c74f83664d7abe10ea8dc6842c0ee5f65ba'
};
const count = value => Array.from(value).length;

// Start/end coordinates are computed from the exact editorial boundaries, not
// searched or zipped to words. Punctuation belongs to its archived phrase.
function boundaries(parts, id, separator='') {
  let offset = 0;
  return parts.map(part => {
    const start = offset + count(part) - count(part.trimStart());
    const quote = part.trim();
    offset += count(part) + count(separator);
    return {line:id,start,end:start+count(quote),quote,role:'meaning'};
  });
}

function sourceAndAnalysis(row) {
  const isGrammar = grammarSkills.has(row.id);
  const source = row.sourceParts.join('');
  const lines = [{id:'source',kind:'source',lang:row.lang,text:source}];
  const original = boundaries(row.sourceParts,'source');
  const roman = row.readingParts && boundaries(row.readingParts,'reading',' ');
  if (roman) lines.push({id:'reading',kind:'transliteration',lang:row.lang+'-Latn',dir:'ltr',
    convention:row.lang === 'zh' ? 'Hanyu Pinyin (archived reading)' : 'Nabu Aligned Reader · authored Latin reading',
    text:row.readingParts.join(' ')});
  const english = row.english.map(entry => entry[1]);
  lines.push({id:'en',kind:'translation',lang:'en',text:english.join(' ')});
  const translated = boundaries(english,'en',' ');
  const selected = uniquePiece(lines,'source',row.target);
  const overlaps = p => p.start < selected.end && selected.start < p.end;
  const quantity = measuredQuantities.get(row.id);
  const target = {id:row.skill,type:isGrammar?'construction':'term',
    family:quantity?'word/sense':isGrammar?'form/grammar':'word/sense',
    label:quantity??(row.target+' · '+row.gloss)};
  const meaning = [selected];

  // A direct target-to-English link requires the selected span to cover every
  // source unit supporting that English fragment. Permit outside punctuation
  // only; "bank" in "on the bank" never inherits a word-to-word alignment.
  const covered = new Set();
  for (const [i,p] of original.entries()) {
    if (!overlaps(p)) continue;
    const chars = Array.from(source);
    const outside = chars.slice(p.start,Math.max(p.start,selected.start)).join('') +
      chars.slice(Math.min(p.end,selected.end),p.end).join('');
    if (outside && /[^\s\p{P}]/u.test(outside)) continue;
    covered.add(i);
    if (roman) meaning.push(roman[i]);
  }
  row.english.forEach(([ids],n) => {
    if (ids.every(i=>covered.has(i))) meaning.push(translated[n]);
  });
  // A printed metalinguistic cue such as "三 + 冊" is not a source range.
  if (row.cue!==row.target && source.includes(row.cue) && source.indexOf(row.cue)===source.lastIndexOf(row.cue)) {
    meaning.push(uniquePiece(lines,'source',row.cue,'cue'));
  }
  const relations = [{id:row.anchor,level:isGrammar?'syntax':'lexical',targets:[target.id],
    pieces:meaning,explanations:{en:row.explanation},exposureKeys:exposureKeys(row)}];
  row.english.forEach(([ids,label],i) => {
    const parts = ids.map(n=>original[n]);
    const focused = parts.some(overlaps);
    if (ids.length===1 && covered.has(ids[0]) && row.english.filter(([others])=>others.includes(ids[0])).length===1
      && covered.size===1 && parts[0].start===selected.start && parts[0].end===selected.end) return;
    const pieces = [...parts,...(roman?ids.map(n=>roman[n]):[]),translated[i]];
    relations.push({id:'phrase-'+i,level:'phrase',targets:focused?[target.id]:[],pieces,exposureKeys:focused?exposureKeys(row):[],
      explanations:{en:'In this passage, '+parts.map(p=>'“'+p.quote+'”').join(' and ')+' correspond to “'+label+'”.'}});
  });
  return {id:'archive/'+row.id,edition:row.edition,lang:row.lang,title:row.title,dir:rtl.has(row.lang)?'rtl':'ltr',
    script:scripts[row.lang]??'Latn',register:'Written · authored reader example',targets:[target],relations,lines,
    provenance:{kind:'authored example',sourceId:row.sourceId,anchor:row.anchor,
      archive:'Nabu-Map-and-Aligned-Reader.zip',members:archives,reviewStatus:'Independent language review pending.'}};
}

function sourceCheck(row) {
  const targetId = row.skill;
  const demand = {targetId,skill:'recognition',modality:'reading'};
  const accepted = row.options.filter(([id])=>id===row.answerKey).map(([,label])=>label);
  if (accepted.length!==1) throw Error('Missing archived answer key for '+row.itemId);
  return {id:'archive/'+row.itemId,move:transferChecks.has(row.id)?'fresh':'contrast',targetIds:[targetId],sourceLanguage:row.lang,
    promptLanguage:'en',responseLanguage:'en',contextId:'archive/'+row.itemId+'/'+row.itemRevision,
    format:'choice',stimulus:row.stimulus,
    prompt:row.prompt==='What does the highlighted part mean here?' ? 'What does “'+row.target+'” mean here?' : row.prompt,
    options:row.options.map(([,label])=>label),hint:row.hint,
    answer:{status:'authored',accepted},exposureKeys:exposureKeys(row),feedback:row.feedback,demands:[demand],supports:[demand],
    ambiguity:measuredQuantities.has(row.id) ? 'This choice distinguishes the quantity in context. It cannot separate use of the numeral, noun form, or classifier.' : 'Choosing the keyed interpretation supports reading recognition for this target. Recall and production remain unmeasured.',
    provenance:{archive:'Nabu-Map-and-Aligned-Reader.zip',file:'Nabu/index.html',item:row.itemId,
      revision:row.itemRevision,key:row.answerKey,reviewStatus:'Independent language review pending.'}};
}
export const archived = {
  documents:archiveRows.map(sourceAndAnalysis),
  exercises:archiveRows.map(sourceCheck)
};
