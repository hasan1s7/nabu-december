import {writeFileSync} from 'node:fs';
import {scenes,cited} from './scenes.mjs';
import {retrieve,present} from './retrieve.mjs';
const key={
 'el-timbre':['guess',['cue']],'la-cita':['later',['cue']],'el-indice':['later',['cue']],
 'la-copia':[null,[]],'sin-marco':[null,[]],'dos-preguntas':[null,['first','second']],
 'el-portal':['guess',['cue']],'el-turno':['later',['cue']],
 'ar-consultation':['organ',['cue']],'ar-hillside':['spring',['cue']],'ar-alone':[null,[]]
};
const suite=scenes.filter(s=>Object.hasOwn(key,s.id));
const specs=['direct','window','vector','typed',...['form','neighbor','entry','binding','note','transfer'].map(k=>'typed/'+k)];
const report={runtime:process.version,model:'frozen lexical cue reader v1; no LLM',iterations:400,budget:'tap + ≤2 lines; ≤36 word tokens',rows:[]};
for(const spec of specs){
 const [method,without]=spec.split('/'),trials=[];
 let correct=0,supported=0,abstain=0,notes=0,practice=0;
 const details=suite.map(s=>{
  const r=retrieve(s,method,{without}),[gold,spans]=key[s.id],ids=r.citations.map(x=>x.line);
  const ok=r.meaning===gold,grounded=ok&&ids.every(x=>spans.includes(x))&&spans.every(x=>ids.includes(x))&&r.citations.every(c=>cited(s,c));
  correct+=+ok;supported+=+grounded;abstain+=+(gold===null&&ok);
  const extra=present(s,r,{without,goal:'practice'});notes+=Number(!!extra.note);practice+=Number(!!extra.options.length);
  return {case:s.id,result:r.meaning,citations:ids,correct:ok,grounded};
 });
 for(let i=0;i<420;i++)for(const s of suite){const r=retrieve(s,method,{without});if(i>=20)trials.push(r.ms*1000);}
 trials.sort((a,b)=>a-b);
 report.rows.push({spec,correct,supported,abstain,notes,practice,p50us:+trials[Math.floor(trials.length*.5)].toFixed(1),p95us:+trials[Math.floor(trials.length*.95)].toFixed(1),details});
}
const s=scenes.find(x=>x.id==='el-indice'),r=retrieve(s);
report.trace={...r,presentation:present(s,r,{help:'ar',goal:'practice'}),mode:'synthetic'};
writeFileSync(new URL('audition.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.table(report.rows.map(({details,...row})=>row));
