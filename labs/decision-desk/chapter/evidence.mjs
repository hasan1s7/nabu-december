import {lines,verify} from './edition.mjs';
import {words,keyFor} from '../reading-help/book-model.mjs';
const dash=/[‐‑–]/g;
const labelPattern=/(\[\^?[\p{L}\p{N}_-]{1,40}\])|(?<![\p{L}\p{M}\p{N}])([\p{L}]{1,8}[-‐‑–]\p{N}{1,8})(?![\p{L}\p{M}\p{N}])/gu;
const heading=/^\s*(?:(\[\^?[\p{L}\p{N}_-]{1,40}\])|([\p{L}]{1,8}[-‐‑–]\p{N}{1,8}))\s*[:：·—]\s*\S/u;
const definition=/^\s*([^:：\n]{1,60}?)\s*[:：]\s*\S/u;
const refKey=s=>s.replace(dash,'-');
function put(map,key,item){const list=map.get(key)??[];list.push(item);map.set(key,list);}
export function indexChapter(text,rev,lang){
 const rows=lines(text,rev),entries=new Map(),definitions=new Map(),occurrences=new Map();
 for(const row of rows){
  const h=heading.exec(row.text),d=definition.exec(row.text);
  if(h)put(entries,refKey(h[1]??h[2]),row);
  else if(d)put(definitions,keyFor(d[1],lang),row);
  row.words=row.text.trim()?words(row.text,lang):[];
  for(const t of new Set(row.words.map(w=>keyFor(w.word,lang))))put(occurrences,t,row);
 }
 return {text,rev,lang,rows,entries,definitions,occurrences};
}
export function evidence(index,anchor){
 const {text,rev,lang,rows,entries,definitions,occurrences}=index;
 if(!verify(text,rev,anchor))throw Error('The original passage is unavailable.');
 const row=rows.find(r=>r.start<=anchor.start&&r.end>=anchor.end);
 if(!row)throw Error('Select a word in one line.');
 const refs=[...new Set([...row.text.matchAll(labelPattern)].map(m=>refKey(m[1]??m[2])))];
 const hits=new Map(),reasons=[];
 function add(r,kind){if(r.number!==row.number&&!hits.has(r.number))hits.set(r.number,{line:r.number,pin:r.pin,kind});}
 for(const id of refs){
  const matches=(entries.get(id)??[]).filter(r=>r.number!==row.number);
  reasons.push(id+' · '+matches.length+' matching entries');for(const r of matches)add(r,'matching entry');
 }
 const term=keyFor(anchor.quote,lang);
 for(const r of definitions.get(term)??[])add(r,'definition heading');
 let status=hits.size===1?'One matching source line':hits.size>1?'Several possible source lines':'Meaning unresolved';
 if(!hits.size){
  for(const r of occurrences.get(term)??[]){add(r,'same spelling elsewhere');if(hits.size>=3)break;}
  if(!hits.size)for(const near of [rows[row.number-2],rows[row.number]])if(near?.text.trim())add(near,'neighboring line');
 }
 return {status,trace:{revision:rev,target:anchor,term,refs,reasons,sourceLines:rows.length,policy:'chapter-evidence/1'},
  candidates:[...hits.values()].slice(0,6),total:hits.size};
}
