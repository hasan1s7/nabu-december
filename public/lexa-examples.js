import catalog from './lexa-examples.json' with {type:'json'};
import {languageCode, validSpan} from './lexa-core.js';

// Pre-index authored evidence once. This index contains no learner or document data.
const bySelection = new Map();
for (const entry of catalog.entries) {
  for (const word of new Set([entry.frame, ...entry.focus])) {
    const key = entry.language + '|' + word;
    if (!bySelection.has(key)) bySelection.set(key, []);
    bySelection.get(key).push({entry, offset:entry.frame.indexOf(word)});
  }
}
export function exampleFor(source, range) {
  if (!range || !validSpan(source.text, range.start, range.end)) return null;
  const key = languageCode(source.language) + '|' + source.text.slice(range.start, range.end);
  for (const {entry, offset} of bySelection.get(key) || []) {
    const start = range.start - offset;
    if (start < 0 || !source.text.startsWith(entry.frame, start)) continue;
    if (entry.language === 'en') {
      const word=/[\p{L}\p{N}\p{M}]/u;
      const before=source.text.slice(0,start).match(/.$/u)?.[0]??'';
      const after=String.fromCodePoint(source.text.codePointAt(start+entry.frame.length)??0);
      if ((word.test(before)&&word.test(entry.frame[0]))||(word.test(after)&&word.test(entry.frame.at(-1)))) continue;
    }
    return {entry, start};
  }
  return null;
}
export function offlineStructure(source, range) {
  const match = exampleFor(source, range);
  const entry = match?.entry, start = match?.start ?? range.start;
  const selection = {start:range.start,end:range.end,text:source.text.slice(range.start,range.end),offsetUnit:'utf16'};
  const frame = entry?.frame ?? selection.text;
  let cursor = 0;
  const units = entry ? entry.units.map(unit => {
    const offset = frame.indexOf(unit.text,cursor);
    cursor = offset + unit.text.length;
    return {...unit,start:start+offset,end:start+cursor};
  }) : [{...selection,id:'selection',label:'Selected expression',detail:'No morphological segmentation has been verified for this expression.'}];
  return {schemaVersion:1, language:languageCode(source.language), variety:source.variety??null,
    selection,scope:{start,end:start+frame.length,text:frame,reason:entry?.reason??null},units,
    artifactId:entry?.id??null,catalogVersion:catalog.version,
    status:entry?'authored-hypothesis':'surface-only',outputLanguage:'en',lexicalId:entry?.lexical??null,
    lexical:catalog.lexicon[entry?.lexical]??null,meaning:entry?.meaning??null,mnemonic:entry?.mnemonic??null,
    alignment:entry?.alignment??[],rootAndPattern:entry?.rootAndPattern??null,
    interpretation:entry?'One possible reading: “'+entry.meaning+'.”':null,
    alternatives:entry?.alternatives??[],uncertainty:entry?.uncertainty??['The analysis of this occurrence is open.'],
    reviewStatus:'unreviewed',learningEvidenceCreated:false,providerCalls:0};
}
export function exampleCard(source, range, output) {
  if (output !== 'en') return null;
  const found = exampleFor(source,range);
  if (!found) return null;
  const {entry} = found;
  return {...catalog.lexicon[entry.lexical],v:10,m:entry.meaning,c:entry.reason,
    _example:entry.id,lexicalId:entry.lexical,explanationLanguage:'en'};
}
export const examples=catalog.entries;
