// Produce one double-clickable rehearsal with the same resolver and UI as the SQLite server.
import {readFileSync,writeFileSync} from 'node:fs';
import {SOURCES,OCCURRENCES} from '../word-card/content.mjs';
import {locateOccurrence} from '../source-anchor.mjs';
import {passage} from './lookup.mjs';
const here = name => new URL(name,import.meta.url);
const raw = file => readFileSync(here(file),'utf8');
const edition=SOURCES.find(s=>s.id===passage.id&&s.version===passage.version);
const terms=Object.fromEntries(edition.annotations.map(a=>[a.id,OCCURRENCES[a.id]]));
const logic=raw('lookup.mjs').replace(/^import .*?;\n/gm,'').replace(/^export /gm,'');
const offline = `
const prefix='nabu.reading-help.portable.v1/';
let reader='new';
try {reader=sessionStorage.getItem(prefix+'reader')||'new';}catch{}
function entries(kind){const p=prefix+reader+'/'+kind+'/';return Object.keys(localStorage).filter(k=>k.startsWith(p)).map(k=>JSON.parse(localStorage.getItem(k)));}
globalThis.nabuOfflineRequest=async (path,body={})=>{
 if(path==='session'){if(!Object.hasOwn(profiles,body.reader))throw Error('Unknown reader');reader=body.reader;sessionStorage.setItem(prefix+'reader',reader);return {reader};}
 const key=prefix+reader+'/';
 if(path==='state')return {reader,passage,profiles,saved:entries('saved'),attempts:entries('attempts').map(x=>x.receipt).sort((a,b)=>a.at.localeCompare(b.at))};
 if(body.expectedReader!==reader)throw Error('Reader changed');
 if(path==='lookup'){
   const cached=localStorage.getItem(key+'attempts/'+body.id);if(cached)return JSON.parse(cached);
   const a=performLookup({reader,ref:body.ref,previousAttempts:entries('attempts').map(x=>x.receipt),requestId:body.id,at:new Date().toISOString()});
   localStorage.setItem(key+'attempts/'+body.id,JSON.stringify(a));return a;
 }
 if(path==='save'){
   const a=JSON.parse(localStorage.getItem(key+'attempts/'+body.id));if(!a||a.result.status==='failed')throw Error('No usable help');
   const ref=a.result.anchor;localStorage.setItem(key+'saved/'+JSON.stringify([ref.source,ref.revision,ref.span]),JSON.stringify(ref));return {saved:ref};
 }
 throw Error('Unknown action');
};`;
const js='const SOURCES='+JSON.stringify([edition])+';const OCCURRENCES='+JSON.stringify(terms)+';\n'+locateOccurrence.toString()+'\n'+logic+'\n'+offline+'\n'+raw('ui.mjs');
const html=raw('index.html').replace('<script type="module" src="./ui.mjs"></script>',()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>');
writeFileSync(here('Nabu-Reading-Help.html'),html);
