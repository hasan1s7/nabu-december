import {packs,meanings,span} from './scenes.mjs';
export const policy='motif.1',budget={lines:2,tokens:36,hops:2};
const segmenters=new Map();
function words(s,lang){
 if(!segmenters.has(lang))segmenters.set(lang,new Intl.Segmenter(lang,{granularity:'word'}));
 return Array.from(segmenters.get(lang).segment(s.normalize('NFC').toLocaleLowerCase(lang))).filter(x=>x.isWordLike).map(x=>x.segment);
}
// Identical, deterministic answerer for all retrieval paths. It sees admitted source text only.
export function answer(pack,passages,candidates=pack.candidates){
 const support=new Map();
 for(const p of passages)for(const id of candidates){
  const surface=p.text.normalize('NFC').toLocaleLowerCase(pack.lang);
  const term=pack.cues[id].find(cue=>surface.includes(cue.toLocaleLowerCase(pack.lang)));
  if(term&&!support.has(id))support.set(id,p);
 }
 const chosen=support.size===1?[...support.keys()][0]:null;
 return {meaning:chosen,citations:[...support.values()],candidates:[...candidates]};
}
const indices=new WeakMap();
function vectorIndex(s){
 if(indices.has(s))return indices.get(s);
 const doc=s.lines.map((l,i)=>words([s.lines[i-1]?.text,l.text,s.lines[i+1]?.text].filter(Boolean).join(' '),s.pack));
 const df=new Map();
 for(const d of doc)for(const w of new Set(d))df.set(w,(df.get(w)||0)+1);
 function vec(ws){const m=new Map();for(const w of ws)m.set(w,(m.get(w)||0)+1);
  for(const [w,n] of m)m.set(w,(1+Math.log(n))*(1+Math.log((doc.length+1)/((df.get(w)||0)+1))));
  const norm=Math.sqrt([...m.values()].reduce((x,y)=>x+y*y,0))||1;for(const [w,n] of m)m.set(w,n/norm);return m;}
 const index={matrix:doc.map(vec),vec};indices.set(s,index);return index;
}
export function retrieve(s,method='typed',{without=null,timer=()=>performance.now()}={}){
 const began=timer(),pack=packs[s.pack],tap=span(s,'tap',pack.form),pos=s.lines.findIndex(l=>l.id==='tap');
 const target=span(s,'tap'),admitted=[],edges=[];let tokens=words(target.text,s.pack).length;
 const record=(type,to,decision,reason)=>edges.push({type,to,decision,reason});
 function add(id,type){
  if(!id||id==='tap'||admitted.some(p=>p.line===id))return;
  if(without===type){record(type,id,'removed','ablation');return;}
  const p=span(s,id),cost=words(p.text,s.pack).length;
  if(admitted.length>=budget.lines||tokens+cost>budget.tokens){record(type,id,'rejected','context budget');return;}
  admitted.push(p);tokens+=cost;record(type,id,'admitted',cost+' tokens');
 }
 let candidates=pack.candidates;
 if(method==='typed'){if(without==='form'){candidates=[];record('form',pack.form,'removed','ablation');}else record('form',pack.form,'followed','licensed candidates');}
 const local=[s.lines[pos-1],s.lines[pos+1]].filter(Boolean);
 if(method==='window'||method==='typed')for(const l of local)add(l.id,'neighbor');
 if(method==='vector'){
  const {vec,matrix}=vectorIndex(s);
  const query=vec(words([s.lines[pos-1]?.text,target.text,s.lines[pos+1]?.text].filter(Boolean).join(' '),s.pack));
  const scores=s.lines.map((l,i)=>({id:l.id,i,sim:[...query].reduce((n,[w,v])=>n+v*(matrix[i].get(w)||0),0)}))
   .filter(x=>x.i!==pos).sort((a,b)=>b.sim-a.sim||Math.abs(a.i-pos)-Math.abs(b.i-pos)||a.i-b.i);
  for(const item of scores){if(admitted.length>=budget.lines)break;add(item.id,'cosine');}
 }
 let result=answer(pack,[target,...admitted],candidates);
 if(method==='typed'&&result.citations.length===0){
  for(const e of s.links??[]){
   if(without==='entry'){record('entry',e.to,'removed','ablation');continue;}
   if(without!=='binding'&&(e.rev!==s.revision||e.entry!==s.entry)){record('binding',e.to,'rejected',e.rev!==s.revision?'old revision':'other entry');continue;}
   record('binding',e.to,without==='binding'?'removed':'verified',without==='binding'?'ablation':'same entry and edition');add(e.to,'entry');
  }
  result=answer(pack,[target,...admitted],candidates);
 }
 const stop=result.meaning?'single supported reading':result.citations.length?'incompatible contextual cues':'no decisive context';
 return {schema:'nabu.retrieval/1',policy,method,tap,target,candidates:result.candidates,edges,admitted,
  meaning:result.meaning,citations:result.citations,stop,tokens,hops:edges.some(e=>e.type==='entry'&&e.decision==='admitted')?2:0,ms:timer()-began};
}
export function present(s,trace,{help='en',goal='read',evidence=[],without=null}={}){
 const p=packs[s.pack],known=evidence.some(x=>x.family===p.family&&x.outcome==='independent-recognition');
 const outcome=trace.meaning?[trace.meaning]:p.candidates;
 const clue=outcome.map(id=>meanings[id][help]).join(' / ');
 const note=s.friend&&without!=='note'?{...s.friend,anchor:span(s,s.friend.pin)}:null;
 const options=goal==='practice'&&without!=='transfer'?p.fresh.map(([text,key],index)=>({id:p.family+'/probe/'+index,text,key})): [];
 return {clue,explain:!known,note,options,evidenceWrites:[],returnTo:trace.tap};
}

// Frozen editions are the cache identity. Replacing an edition object invalidates all its taps.
const byEdition=new WeakMap();
export function lookup(s){
 const started=performance.now(),pin=span(s,'tap',packs[s.pack].form);
 if(!Object.isFrozen(s))return retrieve(s);
 let entries=byEdition.get(s);if(!entries){entries=new Map();byEdition.set(s,entries);}
 const key=JSON.stringify([policy,pin.work,pin.rev,pin.line,pin.start,pin.end,s.pack]);
 if(entries.has(key))return {...structuredClone(entries.get(key)),method:'direct-occurrence-cache',stop:'validated previous retrieval for this edition and occurrence',ms:performance.now()-started};
 const result=retrieve(s);entries.set(key,structuredClone(result));return result;
}
export function occurrencesForGloss(query,help,all){
 const str=x=>x.normalize('NFC').trim().toLocaleLowerCase(help);
 const ids=Object.keys(meanings).filter(k=>str(meanings[k][help])===str(query));
 return all.filter(s=>ids.includes(lookup(s).meaning)).map(s=>span(s,'tap',packs[s.pack].form));
}
