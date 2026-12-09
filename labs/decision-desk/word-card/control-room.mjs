import {defaults,inputs,scenario,fork,compare,envelope,verifyPin,editedEdition,neighborhood,moveInfo,weatherLookup,schema,readRecipe} from './control-contract.mjs';
import {Run} from './control-runner.mjs';
import {tape,control} from './control-tape.mjs';
import {SOURCES,resolveOccurrence,PROMPTS} from './content.mjs';

const css=document.createElement('link');css.rel='stylesheet';css.href='./control.css';document.head.append(css);
document.title='Founder control room · Nabu';
document.body.className='room';document.querySelector('.sheet').className='shell';
document.getElementById('founder-link').href='./instructor.html';document.getElementById('founder-link').textContent='Instructor replay';
const $=id=>document.getElementById(id);
const main=$('main');
main.innerHTML=`<div class="eyeline">Founder workspace <span> / </span> Spanish rehearsal</div><div class="headline"><div><h1>Action trace</h1><p class="deck">Hasta que amaine <span>·</span> aguantaremos</p></div>
<div class="mode"><span id="mode">Recorded replay</span><small>Synthetic session · local</small></div></div>
<div class="bar"><button id="drive">Drive the reader</button><a href="../chapter/index.html">Read a chapter together</a><a href="?view=score">Visual Decision Desk</a><button id="edit">Fork session</button><button id="export">Export redacted trace</button><button id="import">Replay trace file</button><input type="file" accept="application/json,.json" id="trace-file" hidden><span id="status" role="status">Opening the reader…</span></div>
<section id="editor" hidden><h2>Fork one input</h2><div class="choices"><label>Input <select id="setting"></select></label><label>Value <select id="value"></select></label><button id="compare">Replay both branches</button></div><p id="delta"></p><div class="choices"><label>Scenario name <input id="name" maxlength="60"></label><button id="save-scenario">Save locally</button><label>Saved scenarios <select id="library"></select></label><button id="restore">Replay saved scenario</button></div></section>
<div class="panes"><section class="pane front"><div class="panehead"><h2>Reader</h2><span id="which">Baseline</span></div><div class="frames"><iframe id="archive" title="Reader at selected action" sandbox="allow-same-origin"></iframe><iframe id="runner" title="Synthetic reader" hidden></iframe></div><div class="bottom"><span id="caption"></span><button id="next" hidden>Run next action</button></div></section>
<section class="pane"><div class="panehead"><h2>Timeline</h2><span id="count"></span></div><div class="list" id="steps"></div></section>
<section class="pane"><div class="panehead"><h2>Inspector</h2><span id="row-no"></span></div><div id="inspect" class="inspect"></div></section></div>
<footer><span id="stamp"></span><span>Memory-only rehearsal · no staging connection</span></footer>`;
const labels={goal:'Learner goal',priorRecall:'Prior retrieval miss',help:'Hint timing',answer:'Observed response',weather:'Prior weather recognition',bridge:'Construction → fresh example edge'};
const names={friday:'Friday transfer',reading:'Reading for pleasure',present:'Include prior miss',absent:'Remove prior miss',before:'Before the answer',none:'Unaided',submit:'Same correct response',skip:'Skip check',known:'Independent answer on file',unknown:'No prior weather answer',visible:'Keep authored edge',hidden:'Remove from synthetic graph'};
const skillNames={meaning:'Meaning recognition',retrieve:'Form recall',who:'Actor recognition',when:'Time recognition',produce:'Written production'};
const actionNames={read:'Keep reading',retrieve:'Offer form recall',produce:'Offer written production',leave:'Leave alone'};
const el=(tag,str)=>{const e=document.createElement(tag);if(str!==undefined)e.textContent=str;return e;};
function btn(label,fn){const b=el('button',label);b.onclick=fn;return b;}
function option(s,value,label){const o=el('option',label);o.value=value;s.append(o);}
function section(title){const d=el('details');d.append(el('summary',title));return d;}
function field(parent,label,value){const p=el('p');p.append(el('b',label+' '),document.createTextNode(value));parent.append(p);}
let build,base,variant,active,index=1,manual=false,busy=false,move='Write',config=scenario(),lastDiff=null;
const storage='nabu.founder.scenarios/1';
function loadNames(){try{return JSON.parse(localStorage.getItem(storage)||'[]');}catch{return [];}}
function refreshNames(){const s=$('library');s.replaceChildren();loadNames().filter(x=>x.build===build).forEach((x,i)=>option(s,i,x.name));}
function values(){const k=$('setting').value,s=$('value');s.replaceChildren();for(const v of inputs[k])option(s,v,names[v]);s.value=inputs[k].find(v=>v!==config[k]);}
for(const [k,v] of Object.entries(labels))option($('setting'),k,v);
$('setting').value='help';$('setting').onchange=values;values();
async function task(fn){
 if(busy)return;busy=true;main.setAttribute('aria-busy','true');
 try{await fn();}catch(e){$('status').textContent=e.message||'Could not open rehearsal';}
 finally{busy=false;main.removeAttribute('aria-busy');}
}
function line(s){return s.replaceAll('_',' ').replace('previously-seen/','seen · ').replace('fresh/','fresh · ');}
function inspect(r){
 const box=$('inspect');box.replaceChildren();
 box.append(el('h3',r.title),el('p',r.pin.ref.annotationId+' · revision '+r.pin.ref.version+' · ['+r.pin.range.join(', ')+')'));
 const diff=Object.entries(r.after.criteria).filter(([k,v])=>v!==r.before.criteria[k]);
 const result=el('div');result.className='decision';
 if(r.fallback){result.append(el('small','Occurrence fallback'),el('h3','Reviewed sentence note'),el('p',r.fallback.gloss));
  field(result,'Evidence used',r.lookupEvidence.join(', ')||'None. Recognition unknown.');
  if(r.lookupEvidence.length)field(result,'Prior independent answer',weatherLookup.prior.response);
  field(result,'Displayed',r.display.detail?'Sentence explanation expanded':'Sentence explanation folded');field(result,'Practice','None assigned.');
 }else{
  result.append(el('small','Policy after action'),el('h3',actionNames[r.after.action]),el('p',r.after.reason));
  field(result,'Displayed',r.display.shown??(r.display.surface==='practice'?'Practice · '+(r.display.message||'prompt open'):r.display.surface==='card'?'Contextual help · no practice offer':r.display.surface));
  if(r.writes.some(w=>w.origin==='manual-probe'))field(result,'Origin','Reader requested this probe.');
 }
 box.append(result);const delta=section('Before / after');delta.open=true;
 field(delta,r.fallback?'Storm policy (unchanged)':'Recommendation',actionNames[r.before.action]+' → '+actionNames[r.after.action]);
 if(!diff.length)field(delta,'Skill evidence','Nothing changed.');
 for(const [k,v] of diff)field(delta,skillNames[k],line(r.before.criteria[k])+' → '+line(v));
 for(const w of r.writes)field(delta,'Wrote',w.kind+' · '+w.id+(w.prompt?' · '+w.prompt:'')+' · '+line(w.status));
 if(!r.writes.length)field(delta,'Wrote','No encounter receipt.');
 for(const detail of r.detail){
  const w=detail.event,one=section('Receipt '+w.id+' · '+w.kind);
  field(one,'Source',w.source.contentId+' v'+w.source.version+' · '+w.source.annotationId+' ['+w.range.join(', ')+')');
  if(w.prompt){field(one,'Prompt',PROMPTS[w.prompt].question);
   field(one,'Observed response',w.responseClass==='authored-key'?PROMPTS[w.prompt].key:w.responseClass??'No answer at this step.');
   field(one,'In-check help',w.help===null?'None observed':new Date(w.help).toISOString());}
  if(w.offered)field(one,'Frozen card offer',actionNames[w.offered.action]+' · '+(w.offered.prompt??'no task'));
  field(one,'Next task',actionNames[detail.before.action]+' → '+actionNames[detail.after.action]);
  const changed=Object.keys(detail.after.criteria).filter(k=>detail.before.criteria[k]!==detail.after.criteria[k]);
  field(one,'Skill change',changed.map(k=>skillNames[k]+' '+line(detail.before.criteria[k])+' → '+line(detail.after.criteria[k])).join(', ')||'Nothing changed.');
  delta.append(one);
 }
 field(delta,'Observed',r.executed?r.title:'No eligible control or action at this step.');
 box.append(delta);
 const ladder=section('Goal ladder · aguantaremos · '+names[active.config.goal]);
 for(const [k,v] of Object.entries(r.after.criteria))field(ladder,skillNames[k],line(v));
 field(ladder,'Decision receipts',r.after.evidence.join(', ')||'None');box.append(ladder);
 const moves=section('Available moves');moves.open=true;
 const grid=el('div');grid.className='movegrid';const explain=el('p');
 function choose(m){move=m;for(const b of grid.children)b.setAttribute('aria-pressed',String(b.textContent===m));
  const [status,why]=r.fallback?(m==='Read'?['Available','Read the contextual clue for amaine and return to this passage. Recognition record: '+(r.lookupEvidence.length?'one earlier independent response.':'unknown.')]:['No offer','The source-note resolver assigned no practice for amaine.']):moveInfo(m,r.after);explain.textContent=status+' · '+why;}
 for(const m of ['Listen','Read','Speak','Write'])grid.append(btn(m,()=>choose(m)));
 choose(move);moves.append(el('small','Spoken / written · receptive above, productive below'),grid,explain);box.append(moves);
 const graph=section('Language connections');for(const e of neighborhood(r.pin,active.config))field(graph,e.from,e.relation+' → '+e.to+'. '+e.purpose);
 if(!graph.querySelector('p'))graph.append(el('p','No authored graph edge for this occurrence.'));field(graph,'Graph version','word-card/es · v1/'+active.config.bridge+' · typed incidence');box.append(graph);
 const prov=section('Source and implementation');field(prov,'Source',r.pin.ref.contentId+' v'+r.pin.ref.version+' · '+r.pin.segment+' · '+r.pin.units);field(prov,'Frontend',r.handler);
 field(prov,'Decision point',r.fallback?'reading-help/lookup.mjs · resolve':'word-card/engine.mjs · offerAt / choose');
 field(prov,'Reproduction',schema+' · word-card/v1 · '+build);
 field(prov,'Mode','Real local frontend and policy. Mock learner, fixed clock and in-memory writes. Staging disconnected.');
 for(const w of r.writes)if(w.prompt)field(prov,w.prompt,'shown '+w.shown+' · help '+(w.help??'none')+' · observed '+(w.responseClass??w.kind));
 if(r.pin.ref.annotationId==='es-storm'){
  const note=el('p');prov.append(btn('Test edited passage at the same offsets',()=>{
   const edited=editedEdition(),newHit=resolveOccurrence({...r.pin.ref,version:3},[edited]);
   note.textContent='Revision 3 · '+edited.segments.find(s=>s.id==='storm').text+' · '+newHit.scalar.join('–')+
    '. Original archive '+(verifyPin(r.pin,SOURCES)?'opens revision 1.':'unavailable.')+' With only revision 3 available: '+(verifyPin(r.pin,[edited])?'located':'original unavailable')+'.';
  }),note);
 }
 box.append(prov);
}
function show(i){
 if(!active?.rows.length)return;index=Math.min(i,active.rows.length-1);const row=active.rows[index];
 $('row-no').textContent=String(index+1).padStart(2,'0');$('which').textContent=active===variant?'Fork':'Baseline';
 $('mode').textContent=manual?'Running local reader':'Recorded replay';
 $('count').textContent=active.rows.length+' actions';const list=$('steps');list.replaceChildren();
 active.rows.forEach((r,j)=>{const b=btn('',()=>{if(manual)stopManual();show(j);});
  b.append(el('small',String(j+1).padStart(2,'0')),el('span',r.title));b.setAttribute('aria-current',j===index?'step':'false');list.append(b);});
 $('archive').hidden=manual;$('runner').hidden=!manual;
 if(!manual){$('archive').onload=()=>{const d=$('archive').contentDocument;
  if(!d.querySelector('dialog[open]'))d.querySelector('[data-trace-pin]')?.scrollIntoView({block:'nearest'});};
  $('archive').srcdoc=verifyPin(row.pin)?row.snap:'<p>Original revision unavailable.</p>'; }
 $('caption').textContent=(manual?'Click the indicated reader control or use the next-action button.':row.pin.segment+' · '+row.pin.ref.contentId+' · v'+row.pin.ref.version);
 inspect(row);
}
function stopManual(){manual=false;$('next').hidden=true;$('drive').textContent='Drive the reader';}
async function record(conf){return await new Run($('runner'),conf,build).finish();}
function showCompare(){
 const slot=$('delta');slot.replaceChildren();
 if (variant.config.help !== base.config.help) slot.append(el('p','Rule replay. Both branches keep the response fixed while changing hint timing.'));
 const d=lastDiff;const at=x=>x?tape.find(t=>t[0]===x.step)[1]:'no divergence';
 field(slot,'First observation',at(d.observation));field(slot,'First decision',d.decision?at(d.decision)+' · '+actionNames[d.decision.left.action]+' → '+actionNames[d.decision.right.action]:'Same next task throughout.');
 field(slot,'First display change',at(d.display));
 for(const [label,run] of [['Baseline',base],['Fork',variant]])slot.append(btn('Inspect '+label,()=>{active=run;show(index);}));
}
async function compareFork(k,v){
 stopManual();config=scenario();base=await record(config);variant=await record(fork(config,k,v));active=variant;
 lastDiff=compare(base.rows,variant.rows);showCompare();
 const first=lastDiff.decision??lastDiff.display??lastDiff.observation;show(first?tape.findIndex(t=>t[0]===first.step):0);
 $('status').textContent='Replayed both from the frozen fixture.';
}
$('edit').onclick=()=>{$('editor').hidden=!$('editor').hidden;};
$('compare').onclick=()=>task(()=>compareFork($('setting').value,$('value').value));
$('save-scenario').onclick=()=>{if(!variant)return void($('status').textContent='Replay the fork before saving.');
 const name=$('name').value.trim();if(!name)return void($('status').textContent='Enter a scenario name.');
 try{const items=loadNames().filter(x=>x.name!==name);items.push({name,build,config:variant.config});localStorage.setItem(storage,JSON.stringify(items));refreshNames();$('status').textContent='Scenario saved on this device.';}catch{$('status').textContent='Storage unavailable.';}};
$('restore').onclick=()=>task(async()=>{const x=loadNames().filter(x=>x.build===build)[$('library').selectedIndex];if(!x)return;
 const c=scenario(x.config),k=Object.keys(inputs).find(k=>c[k]!==defaults[k])??'help';$('setting').value=k;values();$('value').value=c[k];await compareFork(k,c[k]);});
$('import').onclick=()=>$('trace-file').click();
$('trace-file').onchange=()=>task(async()=>{
 const f=$('trace-file').files[0];$('trace-file').value='';if(!f)return;
 if(f.size>200000)throw Error('Synthetic trace is too large.');
 const bundle=JSON.parse(await f.text()),c=readRecipe(bundle,build);
 stopManual();const replay=new Run($('runner'),c,build);
 for(let i=0;i<bundle.events.length;i++)await replay.advance();
 if(!replay.rows.length||JSON.stringify(envelope(build,c,replay.rows))!==JSON.stringify(bundle))throw Error('Trace did not reproduce on this build.');
 active=replay;variant=replay;lastDiff=null;$('delta').replaceChildren();show(0);$('status').textContent='Export verified event for event.';
});
$('export').onclick=()=>{if(!active)return;const body=envelope(build,active.config,active.rows),a=el('a');
 const url=URL.createObjectURL(new Blob([JSON.stringify(body,null,2)],{type:'application/json'}));a.href=url;a.download='nabu-synthetic-trace.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
async function next(){
 const r=await active.advance();if(!r)return;show(active.rows.length-1);
 if(active.rows.length===tape.length){stopManual();base=active;variant=null;show(index);$('status').textContent='Synthetic run complete.';return;}
 const step=tape[active.rows.length];$('next').textContent=step[1];$('status').textContent='Next · '+step[1];
 const doc=$('runner').contentDocument;
 // Native clicks on the expected control are replayed exactly once through its real handler.
 doc.onclick=null;doc.querySelectorAll('[data-next]').forEach(n=>n.removeAttribute('data-next'));
 const target=control(doc,step[0],active.config);target?.setAttribute('data-next','');
}
$('runner').addEventListener('load',()=>{const doc=$('runner').contentDocument;
 doc.addEventListener('click',ev=>{if(!manual||active.executing)return;ev.preventDefault();ev.stopImmediatePropagation();
 const s=tape[active.rows.length];if(s&&control(doc,s[0],active.config)?.contains(ev.target))queueMicrotask(()=>task(next));},true);
 doc.addEventListener('keydown',ev=>{if(manual&&ev.key==='Escape')ev.preventDefault();},true);
 doc.addEventListener('cancel',ev=>{if(manual){ev.preventDefault();ev.stopImmediatePropagation();}},true);
 doc.addEventListener('beforeinput',e=>e.preventDefault(),true);doc.addEventListener('submit',e=>{if(manual&&e.isTrusted&& !busy)e.preventDefault();},true);
 const style=doc.createElement('style');style.textContent='[data-next]{outline:3px solid #a46727!important;outline-offset:3px}';doc.head.append(style);
});
$('next').onclick=()=>task(next);
$('drive').onclick=()=>task(async()=>{if(manual){stopManual();show(index);return;}
 manual=true;variant=null;$('delta').replaceChildren();active=new Run($('runner'),scenario(),build);$('next').hidden=false;$('drive').textContent='Inspect recorded actions';await next();});
await task(async()=>{const res=await fetch('./control-build.json');if(!res.ok)throw Error('Build manifest unavailable.');
 build=(await res.json()).build;refreshNames();$('stamp').textContent=schema+' · '+build;
 base=await record(config);active=base;show(1);$('status').textContent='Replay ready.';});
