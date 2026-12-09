import {scenes,packs,languages,meanings,span,cited} from './scenes.mjs';
import {lookup,present,occurrencesForGloss} from './retrieve.mjs';
const main=document.getElementById('main');document.title='Score the graph · Nabu';document.body.className='room';
const css=document.createElement('link');css.rel='stylesheet';css.href='./control.css';document.head.append(css);
const e=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const add=(id,options)=>{const node=document.getElementById(id);for(const [v,label] of options){const opt=e('option',label);opt.value=v;node.append(opt);}return node;};
const $=id=>document.getElementById(id);
document.getElementById('founder-link').textContent='Action trace';
main.innerHTML=`<div class="eyeline">Decision Desk / Retrieval rehearsal</div><h1>Score the graph</h1>
<div class="filters"><label>Passage <select id="scene"></select></label><label>Help in <select id="help"></select></label>
<label>Goal <select id="intent"><option value="read">Keep reading</option><option value="practice">Practice the distinction</option></select></label></div>
<section class="case"><article id="excerpt"></article><div id="clue"></div></section>
<details class="case" id="why"><summary>Inspect this tap</summary><pre id="trace" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre></details>
<details class="case"><summary>Find occurrences from a meaning</summary><label>Meaning in the selected help language <input id="gloss"></label><button id="find">Find passages</button><div id="matches"></div></details>
<details class="case"><summary>Retrieval audition · synthetic</summary><div id="bench"></div></details>`;
const languageName=l=>new Intl.DisplayNames([l],{type:'language'}).of(l);
const scene=add('scene',scenes.map(s=>[s.id,s.pack+' · '+s.id]));
const help=add('help',languages.map(l=>[l,languageName(l)]));help.value='en';
let tapButton=null;const history=[],shown=new Set();let cursor=null;
function button(label,fn){const b=e('button',label);b.type='button';b.onclick=fn;return b;}
function render(){
 const s=scenes.find(v=>v.id===scene.value),p=packs[s.pack],article=$('excerpt');article.replaceChildren();$('clue').replaceChildren();$('trace').textContent='Tap the marked word.';cursor=null;
 article.lang=p.lang;article.dir=p.lang==='ar'?'rtl':'auto';
 for(const l of s.lines){const row=e('p');if(l.id!=='tap')row.textContent=l.text;else{
  const pin=span(s,'tap',p.form),chars=Array.from(l.text);
  tapButton=button(pin.text,()=>open(s));tapButton.dataset.pin=s.id+'/1/tap/'+pin.start+'-'+pin.end;
  row.append(chars.slice(0,pin.start).join(''),tapButton,chars.slice(pin.end).join(''));}article.append(row);}
 $('gloss').placeholder=meanings[p.candidates[0]][help.value];$('matches').replaceChildren();
}
function open(s){
 const r=lookup(s),p=packs[s.pack],ui=present(s,r,{help:help.value,goal:$('intent').value,evidence:history});
 if(!cursor)cursor={pin:r.tap,scroll:window.scrollY};const div=$('clue');div.replaceChildren();
 const gloss=e('h3',ui.clue);gloss.lang=help.value;gloss.dir='auto';div.append(gloss);
 const detail=e('details');detail.append(e('summary','Why this reading?'),e('p',p.morphology),e('p',r.citations.map(x=>x.text).join(' / ')||'No decisive surrounding line. Both are possible.'));
 if(ui.note)detail.append(e('p',ui.note.credit+' · '+ui.note.note));div.append(detail);
 if(!ui.explain)detail.querySelector('p').remove();
 const report={...r,goal:$('intent').value,help:help.value,note:ui.note,explain:ui.explain,evidenceWrites:[],next:ui.options.length?'optional fresh contrast':'return',shownProbeIds:[...shown]};
 const trace=()=>$('trace').textContent=JSON.stringify(report,null,2);trace();
 div.append(button('Keep reading',()=>{if(!cited(s,cursor.pin)){div.textContent='Original occurrence unavailable.';return;}
  div.replaceChildren();tapButton.focus({preventScroll:true});window.scrollTo(0,cursor.scroll);cursor=null;}));
 const fresh=ui.options.find(x=>!shown.has(x.id));
 if(fresh)div.append(button('Try a fresh line',()=>{
  shown.add(fresh.id);div.querySelectorAll('button').forEach(b=>{if(b.textContent==='Try a fresh line')b.remove();});const task=e('div');task.append(e('p',fresh.text));
  const finish=choice=>{const outcome=choice===null?'unobserved':choice===fresh.key?'independent-recognition':'independent-miss';
   const event={family:p.family,promptId:fresh.id,skill:'reading-recognition',outcome,helpDuringCheck:null,sourceRevision:1,chosen:choice};
   history.push(event);report.evidenceWrites=[event];trace();task.replaceChildren(e('p',outcome));};
  for(const id of p.candidates)task.append(button(meanings[id][help.value],()=>finish(id)));
  task.append(button('Skip',()=>finish(null)));div.append(task);
 }));
}
for(const id of ['scene','help','intent'])$(id).onchange=render;
$('find').onclick=()=>{const matches=$('matches');matches.replaceChildren();for(const pin of occurrencesForGloss($('gloss').value,help.value,scenes)){
 matches.append(button(pin.work,()=>{scene.value=pin.work;render();tapButton.focus();}));}
 if(!matches.children.length)matches.textContent='No authored match.';};
render();
const report=await (await fetch('../motif/audition.json')).json();
const table=e('table');for(const fields of [['Method','Correct / 11','Cited / 11','Uncertain / 4','Median µs'],...report.rows.map(r=>[r.spec,r.correct,r.supported,r.abstain,r.p50us])]){
 const tr=e('tr');for(const f of fields)tr.append(e('td',f));table.append(tr);}
$('bench').append(table,e('p','Same frozen answerer and admission budget. Dense embeddings, human scoring and remote model latency are unrun.'));
