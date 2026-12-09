import {pinFor,policy,receipt,neighborhood,seed,weatherLookup} from './control-contract.mjs';
import {tape,control,fill} from './control-tape.mjs';
import {passage,performLookup} from '../reading-help/lookup.mjs';

const start=Date.UTC(2026,11,9,12), cache=new Map();
async function template(kind){
 const url=new URL(kind==='weather'?'../reading-help/index.html':'./index.html',import.meta.url);
 if(!cache.has(kind)){
  const res=await fetch(url);if(!res.ok)throw Error('Reader assets are unavailable');
  const dom=new DOMParser().parseFromString(await res.text(),'text/html');
  const base=dom.createElement('base');base.href=url.href;dom.head.prepend(base);
  const script=dom.createElement('script');script.textContent='globalThis.nabuFounderFixture=parent.fixtureFor(window);globalThis.nabuOfflineRequest=globalThis.nabuFounderFixture.request;';
  dom.head.append(script);
  cache.set(kind,'<!doctype html>'+dom.documentElement.outerHTML);
 }return cache.get(kind);
}
const sessions=new WeakMap();
window.fixtureFor=w=>{const f=sessions.get(w);if(!f)throw Error('No isolated rehearsal');return f;};
function screen(doc){
 const modal=doc.querySelector('dialog[open]'),box=doc.querySelector('aside[data-kind]');
 const surface=modal?.id??(box?'source-note':'passage');
 const shown=modal?.id==='card'&&!doc.getElementById('suggestion').hidden?doc.getElementById('try-action').textContent:null;
 const hint=modal?.querySelector('form > p:not(.stimulus):not([hidden])')?.textContent??null;
 return {surface,shown,hint,heading:modal?.querySelector('h2')?.textContent??null,kind:box?.dataset.kind??null,
  detail:box?.querySelector('details')?.open??null,saved:modal?.id==='card'?doc.getElementById('save').disabled:null,
  message:(modal?.id==='practice'?doc.querySelector('#exercise > p')?.textContent:box?.querySelector('strong')?.textContent)??null};
}
// Capture the real post-handler markup and form state. Archive views are script-free and inert.
function capture(doc,pin){
 const clone=doc.documentElement.cloneNode(true);
 clone.querySelectorAll('script,iframe').forEach(n=>n.remove());
 for(const el of clone.querySelectorAll('input'))el.removeAttribute('value');
 const modal=clone.querySelector('dialog[open]');
 if(modal){for(const n of clone.querySelectorAll('body > :not(dialog)'))n.hidden=true;
   modal.style.cssText='position:relative;inset:auto;display:block;margin:12px auto;max-height:none;max-width:100%;width:100%;box-sizing:border-box';}
 const word=[...clone.querySelectorAll('[data-occurrence],[data-span]')].find(el=>el.dataset.occurrence===pin.ref.annotationId||el.dataset.span===pin.ref.annotationId);
 if(word)word.setAttribute('data-trace-pin','');
 const css=doc.createElement('style');css.textContent='[data-trace-pin]{background:#f2dfac!important}html,body{min-height:0!important}body{pointer-events:none}';clone.querySelector('head').append(css);
 return '<!doctype html>'+clone.outerHTML;
}
export class Run{
 constructor(frame,config,build){
  this.frame=frame;this.config=config;this.build=build;this.rows=[];this.events=[];this.stepIndex=0;this.lookup=null;
  const owner=this;
  this.fixture={seed:seed(config),events:this.events,params:'learner=retrieval&lang=es&goal='+config.goal,
   time:()=>owner.time,nextId:()=>tape[owner.stepIndex][0]+'/'+(++owner.seq),
   request:async(path,body)=>{
    const reader=config.weather==='known'?'returning':'new';
    if(path==='state')return {reader,passage,saved:[],attempts:[]};
    if(path!=='lookup')throw Error('Unsupported synthetic input');
    const value=performLookup({reader,ref:body.ref,previousAttempts:[],requestId:'weather/1',at:new Date(owner.time).toISOString()});
    owner.lookup=value;return value;
   }};
 }
 async load(kind){
  const html=await template(kind),frame=this.frame;
  sessions.set(frame.contentWindow,this.fixture);
  await new Promise((res,rej)=>{const fail=setTimeout(()=>{frame.onload=null;rej(Error('Reader load timed out'));},8000);
   frame.onload=()=>{clearTimeout(fail);res();};frame.srcdoc=html;});
  if(kind!=='weather') await frame.contentWindow.nabuReaderReady;
  if(!frame.contentDocument.querySelector(kind==='weather'?'[data-span="wind-eases"]':'#word-es-storm'))throw Error('Reader failed to open');
 }
 async advance(){
  if(this.rows.length===tape.length)return;
  this.stepIndex=this.rows.length;this.time=start+this.stepIndex*1000;this.seq=0;
  const [step,title,handler]=tape[this.stepIndex];
  const before=policy(this.config,this.events,this.time),n=this.events.length;
  if(step==='read'||step==='weather')await this.load(step);
  const doc=this.frame.contentDocument,b=control(doc,step,this.config);
  if(b){
   fill(doc,step,this.config);
   this.executing=true;
   try{b.click();}finally{this.executing=false;}
   await Promise.resolve();await Promise.resolve();
  }
  if(step==='weather' && !doc.querySelector('aside[data-kind]')){
   await new Promise((res,rej)=>{
    const observer=new MutationObserver(()=>{if(doc.querySelector('aside[data-kind]')){clearTimeout(timer);observer.disconnect();res();}});
    const timer=setTimeout(()=>{observer.disconnect();rej(Error('Source note did not render'));},3000);
    observer.observe(doc.body,{childList:true,subtree:true,attributes:true});
   });
  }
  const writes=this.events.slice(n).map(receipt);
  if(this.lookup&&step==='weather')writes.push({id:'weather/1',kind:'lookup',status:this.lookup.result.status,at:this.time,span:'wind-eases'});
  const pin=pinFor(step==='weather'?'wind-eases':writes.at(-1)?.span??
    (['hint','answer'].includes(step)&&doc.querySelector('#practice[open]')?'es-recall':'es-storm'));
  const detail=this.events.slice(n).map((event,i)=>({
   event:receipt(event),before:policy(this.config,this.events.slice(0,n+i),this.time),
   after:policy(this.config,this.events.slice(0,n+i+1),this.time)
  }));
  const display=screen(doc), snap=capture(doc,pin);
  const row={step,title,handler,detail,executed:step==='read'||!!b,pin,writes,before,
   after:policy(this.config,this.events,this.time),display,snap,
   lookupEvidence:step==='weather'?this.lookup?.result.evidenceIds??[]:[],
   edges:neighborhood(pin,this.config).map(e=>e.kind)};
  if(step==='weather')row.fallback=this.lookup.result;
  this.rows.push(row);return row;
 }
 async finish(){while(this.rows.length<tape.length)await this.advance();return this;}
}
