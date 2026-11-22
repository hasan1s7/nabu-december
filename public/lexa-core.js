/** Source-preserving reader helpers. Annotation and manual organization only. */
import {LANGUAGES as REGISTRY} from './nabu-core.js';
import {validateSourceImport} from './nabu-source-intake.js';
export {parseTextImport,decodeTextUpload,checkSourceText,intakeDraft,textareaText,sourceOffsetFromTextarea} from './nabu-source-intake.js';
export const languages=REGISTRY.map(([code,name])=>Object.freeze({code,name}));
export const MAX_STATE_BYTES=4*1024*1024;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function languageCode(value){
  const key=String(value||'').trim().toLowerCase();
  return languages.find(x=>x.code.toLowerCase()===key||x.name.toLowerCase()===key)?.code || (key==='simplified chinese'?'zh-CN':null);
}
export function safeSourceUrl(value){
  if(typeof value!=='string'||!value||value.length>2000||/[\s\x00-\x1f\x7f]/u.test(value))return false;
  try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!!url.hostname&&!url.username&&!url.password;}catch{return false;}
}
export function scriptOf(language,text=''){
  const code=languageCode(language);
  if(code==='ar')return 'ar';
  if(code==='zh-CN')return /\p{Script=Han}/u.test(text)?'zh':'latin';
  return 'latin';
}
export function termKey(s,script,language=''){
  const key=script==='ar'?s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g,''):(script==='zh'?s:s.toLocaleLowerCase(languageCode(language)==='tr'?'tr':undefined));
  return ['__proto__','prototype','constructor'].includes(key)?'term:'+key:key;
}
export function validSpan(text,start,end){
  const split=i=>i>0&&i<text.length&&/[\uD800-\uDBFF]/.test(text[i-1])&&/[\uDC00-\uDFFF]/.test(text[i]);
  return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=text.length&&!split(start)&&!split(end);
}
// Segmenters contain locale rules, never source text or learner state. Reusing
// them avoids rebuilding ICU rules for every line while retaining exact output.
const wordSegmenters=new Map();
function wordSegmenter(code){
  const key=code||'';
  if(!wordSegmenters.has(key)){
    if(wordSegmenters.size>=16)wordSegmenters.delete(wordSegmenters.keys().next().value);
    wordSegmenters.set(key,new Intl.Segmenter(code,{granularity:'word'}));
  }
  return wordSegmenters.get(key);
}
export function segmentLine(raw,script,language='',offset=0){
  const code=languageCode(language)||(script==='ar'?'ar':script==='zh'?'zh':undefined);
  const isWord=s=>script==='ar'?/\p{Script=Arabic}/u.test(s):script==='zh'?/\p{Script=Han}/u.test(s):/\p{L}/u.test(s);
  let segs;
  if(typeof Intl.Segmenter==='function')segs=[...wordSegmenter(code).segment(raw)].map(x=>({s:x.segment,w:!!x.isWordLike&&isWord(x.segment),start:offset+x.index,end:offset+x.index+x.segment.length}));
  else {segs=[];const re=script==='zh'?/[\p{Script=Han}]|[^\p{Script=Han}]+/gu:/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|[^\p{L}\p{M}]+/gu;for(const m of raw.matchAll(re))segs.push({s:m[0],w:isWord(m[0]),start:offset+m.index,end:offset+m.index+m[0].length});}
  return segs;
}
export function analyzeSourceText(text,script,language=''){
  const lines=[],freq=new Map(),chars=new Set(),distinct=new Set();let total=0,order=0,lineCount=0,gapRun=0,started=false,hasBig=false,hasAux=false,offset=0;
  const rawLines=text.split(/\r\n|\r|\n/), endings=[...text.matchAll(/\r\n|\r|\n/g)];
  rawLines.forEach((raw,ix)=>{
    const start=offset,end=start+raw.length;offset=end+(endings[ix]?.[0].length||0);
    if(!raw.trim()){gapRun++;return;}
    if(started&&gapRun){lines.push({type:'gap',n:gapRun});if(gapRun>1)hasBig=true;}gapRun=0;started=true;
    if(/^\[.*\]$/.test(raw.trim())){lines.push({type:'label',text:raw.trim().slice(1,-1),start,end});return;}
    const segs=segmentLine(raw,script,language,start),has=segs.some(x=>x.w),line={type:has?'line':'aux',segs,raw,start,end};lines.push(line);
    if(!has){hasAux=true;return;}lineCount++;const sig=[];
    for(const x of segs){if(!x.w)continue;const key=termKey(x.s,script,language);let e=freq.get(key);if(!e){e={key,form:x.s,count:0,first:order++,occurrences:[]};freq.set(key,e);}e.count++;total++;sig.push(key);e.occurrences.push({id:'o_'+x.start+'_'+x.end,start:x.start,end:x.end,text:x.s,key});for(const ch of x.s)if(/\p{Script=Han}/u.test(ch))chars.add(ch);}
    distinct.add(sig.join('\u0001'));
  });
  let block=[];const flush=()=>{const terms=block.filter(l=>l.type==='line'),aux=block.filter(l=>l.type==='aux');if(terms.length===1&&aux.length){terms[0].help=aux.map(l=>l.raw);aux.forEach(l=>l.att=true);}block=[];};
  for(const l of lines){if(l.type==='gap'||l.type==='label')flush();else block.push(l);}flush();
  const terms=[...freq.values()].sort((a,b)=>b.count-a.count||a.first-b.first);let cum=0,k50=null,k80=null;
  terms.forEach((t,i)=>{t.rank=i+1;cum+=t.count;t.cum=cum/total;if(k50===null&&t.cum>=.5)k50=i+1;if(k80===null&&t.cum>=.8)k80=i+1;});
  return {lines,terms,byKey:freq,total,chars:chars.size,lineCount,distinct:distinct.size,hasBig,hasAux,once:terms.filter(t=>t.count===1).length,k50,k80};
}
export function inspectSnapshot(input){
  if(typeof input==='string'){if(new TextEncoder().encode(input).length>MAX_STATE_BYTES)throw Error('The import exceeds 4 MiB.');input=JSON.parse(input);}
  const state=input?.snapshot||input?.state||input;
  let nodes=0;const walk=(x,depth=0)=>{if(depth>24||++nodes>200000)throw Error('Import nesting or element count is too large.');if(typeof x==='number'&&(!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER))throw Error('Invalid numeric import value.');if(x&&typeof x==='object')for(const k of Object.keys(x)){if(k.length>1024||['__proto__','prototype','constructor'].includes(k))throw Error('Unsafe import property.');walk(x[k],depth+1);}};walk(state);
  if(!state||state.v!==3||!Array.isArray(state.texts)||state.texts.length>100)throw Error('This import needs a supported Lexa v3 snapshot with at most 100 texts. The original has not been changed.');
  for(const t of state.texts)if(!t||typeof t.id!=='string'||!t.id||t.id.length>200||typeof t.text!=='string'||t.text.length>20000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(t.text))throw Error('A text in the import is invalid or exceeds 20,000 UTF-16 units.');
  for(const t of state.texts)validateSourceImport(t.text,t.sourceImport,t.segments);
  if(new TextEncoder().encode(JSON.stringify(state)).length>MAX_STATE_BYTES)throw Error('The import exceeds 4 MiB.');
  return JSON.parse(JSON.stringify(state));
}
export function emptyState(){return {v:3,texts:[],view:'library',sys:'en',seed8:1,seed8b:1,seed9:1};}
export function responseItems(result,requested,field){
  const items=result?.items;if(!Array.isArray(items)||items.length!==requested.length)throw Error('The provider did not return every requested item.');
  const ids=new Set(requested.map(x=>x.id)),seen=new Set(),mapped=new Map();
  for(const item of items){if(!item||!ids.has(item.id)||seen.has(item.id)||!own(item,field))throw Error('The provider returned mismatched item identities.');seen.add(item.id);mapped.set(item.id,item[field]);}
  return mapped;
}
export function mergeCanonical(current,sent,remote){
  const out=JSON.parse(JSON.stringify(current)),lookup=new Map(remote.texts.map(t=>[t.id,t])),before=new Map(sent.texts.map(t=>[t.id,t]));
  out.texts=out.texts.map(t=>{const r=lookup.get(t.id),b=before.get(t.id);if(!r||!b)return t;
    for(const key of new Set([...Object.keys(b),...Object.keys(r)]))if(key==='_nabu'||JSON.stringify(t[key])===JSON.stringify(b[key])){if(own(r,key))t[key]=JSON.parse(JSON.stringify(r[key]));else delete t[key];}return t;});
  for(const r of remote.texts){
    if(r._nabu?.correction?.historicalDataPreserved!==true||r._nabu.correction.activePositionReset!==true)continue;
    if(out.positions&&JSON.stringify(current.positions?.[r.id])===JSON.stringify(sent.positions?.[r.id])){
      if(own(remote.positions||{},r.id))out.positions[r.id]=JSON.parse(JSON.stringify(remote.positions[r.id]));else delete out.positions[r.id];
    }
  }
  return out;
}
export function contextFor(text,stateOutputLanguage,range){
  return {id:text.id,documentId:text._nabu?.documentId,revision:text._nabu?.revision,sourceHash:text._nabu?.sourceHash,sourceRef:text._nabu?.sourceRef?{...text._nabu.sourceRef}:null,sourceText:text.text,language:text.language,variety:text.variety??null,sourceUrl:text.sourceUrl||text.audio||null,sourceImport:text.sourceImport?JSON.parse(JSON.stringify(text.sourceImport)):null,segments:text.segments?JSON.parse(JSON.stringify(text.segments)):null,media:text.media?JSON.parse(JSON.stringify(text.media)):null,outputLanguage:stateOutputLanguage,start:range.start,end:range.end};
}
export function sameSourceRef(a,b){return a?.contentId===b?.contentId&&a?.version===b?.version&&a?.language===b?.language;}
const sourceMetadata=value=>value&&typeof value==='object'?(Array.isArray(value)?value.map(sourceMetadata):Object.fromEntries(Object.keys(value).sort().map(key=>[key,sourceMetadata(value[key])]))):value;
// A synchronous content digest keeps the immediate save path independent of an
// async WebCrypto callback. It binds positions, not authentication or evidence.
export function sourceDigest(value){
  const bytes=new TextEncoder().encode(JSON.stringify(sourceMetadata(value))),padded=new Uint8Array(Math.ceil((bytes.length+9)/64)*64),view=new DataView(padded.buffer);
  padded.set(bytes);padded[bytes.length]=128;view.setUint32(padded.length-8,Math.floor(bytes.length/0x20000000));view.setUint32(padded.length-4,(bytes.length*8)>>>0);
  const k=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],w=new Uint32Array(64),rotr=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let offset=0;offset<padded.length;offset+=64){
    for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4);
    for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=(w[i-16]+(rotr(a,7)^rotr(a,18)^(a>>>3))+w[i-7]+(rotr(b,17)^rotr(b,19)^(b>>>10)))>>>0;}
    let [a,b,c,d,e,f,g,z]=h;
    for(let i=0;i<64;i++){const t1=(z+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+k[i]+w[i])>>>0,t2=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c)))>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
    [a,b,c,d,e,f,g,z].forEach((v,i)=>h[i]=(h[i]+v)>>>0);
  }
  return h.map(v=>v.toString(16).padStart(8,'0')).join('');
}
function positionContext(text){return {text:text.text,language:text.language,variety:text.variety??null,sourceUrl:text.sourceUrl||text.audio||null,sourceImport:text.sourceImport??null,segments:text.segments??null,media:text.media??null};}
export function positionAnchor(text){return {schemaVersion:1,contextHash:sourceDigest(positionContext(text)),documentId:text._nabu?.documentId??null,sourceHash:text._nabu?.sourceHash??null,sourceRef:text._nabu?.sourceRef?{...text._nabu.sourceRef}:null};}
export function positionAnchorCurrent(anchor,text){
  return !!text&&anchor?.schemaVersion===1&&anchor.contextHash===sourceDigest(positionContext(text))&&
    (anchor.documentId==null||anchor.documentId===text._nabu?.documentId)&&
    (anchor.sourceHash==null||anchor.sourceHash===text._nabu?.sourceHash)&&
    (anchor.sourceRef==null||sameSourceRef(anchor.sourceRef,text._nabu?.sourceRef));
}
export function contextCurrent(ctx,text,outputLanguage){return !!text&&ctx.id===text.id&&ctx.sourceText===text.text&&ctx.language===text.language&&ctx.variety===(text.variety??null)&&ctx.sourceUrl===(text.sourceUrl||text.audio||null)&&['sourceImport','segments','media'].every(key=>JSON.stringify(sourceMetadata(ctx[key]??null))===JSON.stringify(sourceMetadata(text[key]??null)))&&ctx.outputLanguage===outputLanguage&&ctx.documentId===text._nabu?.documentId&&ctx.sourceHash===text._nabu?.sourceHash&&sameSourceRef(ctx.sourceRef,text._nabu?.sourceRef);}
export function markCoverage(text,analysis){let known=0,study=0;for(const t of analysis.terms){if(text.status?.[t.key]===2)known+=t.count;else if(text.status?.[t.key]===1)study+=t.count;}return {known,study,total:analysis.total,percent:analysis.total?100*known/analysis.total:0,kind:'manual-token-coverage',assessmentEvidenceCreated:false};}
