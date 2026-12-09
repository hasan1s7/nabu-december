import {scenes,packs,languages,meanings,span,cited} from './scenes.mjs';
import {lookup,present,retrieve,occurrencesForGloss} from './retrieve.mjs';
import {startTap,record,acknowledge,route,outcome,hintFork} from './receipt.mjs';
import {element as e,button,inspectDisplay} from './receipt-view.mjs';

const $=id=>document.getElementById(id);
const style=name=>{const link=e('link');link.rel='stylesheet';link.href='../motif/'+name;document.head.append(link);};
style('desk.css');style('display.css');
document.title='Decision Desk · Nabu';document.body.classList.add('terrain');
$('founder-link').textContent='Action replay';$('reader-link').textContent='Open a chapter';$('reader-link').href='../chapter/index.html';
$('main').innerHTML=`<div class="heading"><div><p class="brow">Founder rehearsal</p><h1>Decision Desk</h1></div><p>Follow a clue through the passage.<br>Choose where the reader can go next.</p></div>
<div class="settings"><label>Read in<select id="source"></select></label><label>Passage<select id="scene"></select></label><label>Explain in<select id="help"></select></label><label>Reader’s goal<select id="intent"><option value="read">Keep reading</option><option value="practice">Practise the distinction</option></select></label></div>
<div class="spread"><section class="pagebox"><div class="paneltop"><span class="brow">Reader</span><span id="edition"></span></div><h2 id="scene-title"></h2><article id="excerpt"></article><div id="clue"></div></section>
<section class="mapbox"><div class="paneltop"><span class="brow">Available directions</span><span>Synthetic session</span></div><div class="map-head"><h2>Move map</h2><label>Skill <select id="skill"><option>Recognition</option><option>Recall</option><option>Production</option></select></label></div><div class="orbit" role="group" aria-label="Select a language activity"><svg viewBox="0 0 400 250" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="200" cy="125" rx="139" ry="88"/><ellipse cx="200" cy="125" rx="93" ry="59"/><path d="M200 38 V212 M59 125 H341"/><path class="course" d="M200 125 V37"/></svg><span class="hub" id="hub">Goal</span></div><div id="move-info" aria-live="polite"></div></section></div>
<section class="rung"><div><span class="brow">Goal progress</span><h2 id="progress-title"></h2></div><div id="progress"></div></section>
<section class="paper"><div class="paneltop"><h2>Why this clue?</h2><span id="receipt-status"></span></div><div id="route-map"></div><div id="trace" aria-live="polite"></div><div id="events"></div></section>
<section class="paper"><div class="paneltop"><h2>Change one condition</h2><select id="fork" aria-label="Comparison"><option value="edge">Reference link</option><option value="hint">Hint timing</option></select></div><div id="fork-body"></div><details><summary>Decision for the roadmap</summary><p id="roadmap"></p><button id="copy">Copy decision</button><span id="copy-state" role="status"></span></details></section>
<details class="extra"><summary>Find passages from a meaning</summary><label>Meaning in the selected explanation language <input id="gloss"></label><button id="find">Find passages</button><div id="matches"></div></details>
<details class="extra"><summary>Retrieval audition · synthetic</summary><div id="bench"></div></details>`;
const names=new Intl.DisplayNames(['en'],{type:'language'});
const titles={'el-timbre':'At the door','la-cita':'The appointment','el-indice':'Two studio bookings','la-copia':'The amended copy','sin-marco':'A line on its own','dos-preguntas':'Two questions','el-portal':'Outside the building','el-turno':'The next shift','ar-consultation':'At the clinic','ar-hillside':'On the hillside','ar-alone':'A line on its own'};
const title=s=>titles[s.id]??(s.id.endsWith('-now')?'Where are they now?':'The next appointment');
const source=$('source'),scene=$('scene'),help=$('help'),goal=$('intent');
for(const lang of languages){source.add(new Option(names.of(lang),lang));help.add(new Option(names.of(lang),lang));}
source.value='es';help.value='en';
const build=(await (await fetch('./control-build.json')).json()).build;
const history=[],shown=new Set();let tap=null,receipt=null,r=null,ui=null,selected='Read',tapButton=null,initialY=0,opened=false,attempt=null,taskOpen=false;
const current=()=>scenes.find(s=>s.id===scene.value);
const currentPack=()=>packs[current().pack];
const past=()=>history.filter(x=>x.family===currentPack().family);
const next=()=>route(goal.value,ui?.options??[],shown,past().at(-1),attempt?'answer':'tap');
function passageChoices(id){
 scene.replaceChildren();for(const s of scenes.filter(s=>s.pack===source.value))scene.add(new Option(title(s),s.id));
 if(id)scene.value=id;
 render();
}
function jump(pin){
 const s=current();if(!cited(s,pin)){$('trace').textContent='Original revision unavailable.';return;}
 const row=[...$('excerpt').children].find(n=>n.dataset.line===pin.line);if(!row)return;
 for(const n of $('excerpt').children)n.classList.toggle('lit',n===row);
 const dest=pin.line==='tap'?tapButton:row;dest.focus({preventScroll:true});dest.scrollIntoView({block:'nearest'});
}
function render(){
 const s=current(),p=currentPack();opened=false;taskOpen=false;tap=null;receipt=null;attempt=null;r=null;ui=null;selected='Read';
 $('excerpt').replaceChildren();$('clue').replaceChildren();$('scene-title').textContent=title(s);
 $('edition').textContent=names.of(s.pack)+' · ed. '+s.revision;
 $('excerpt').dir=s.pack==='ar'?'rtl':'auto';$('excerpt').lang=s.pack;
 for(const l of s.lines){
  const row=e('p');row.dataset.line=l.id;row.tabIndex=-1;if(l.id!=='tap')row.textContent=l.text;
  else{const pin=span(s,'tap',p.form),chars=Array.from(l.text);
   tapButton=button(pin.text,()=>{if(!opened)open();else inspect();});tapButton.dataset.pin=s.id+'/'+s.revision+'/tap/'+pin.start+'-'+pin.end;
   row.append(chars.slice(0,pin.start).join(''),tapButton,chars.slice(pin.end).join(''));}
  $('excerpt').append(row);
 }
 $('gloss').placeholder=meanings[p.candidates[0]][help.value];$('matches').replaceChildren();
 $('clue').append(e('small','Select the underlined expression to open its clue.'));
 update();
}
function open(){
 const s=current();initialY=window.scrollY;opened=true;taskOpen=false;attempt=null;
 r=lookup(s);ui=present(s,r,{help:help.value,goal:goal.value,evidence:past()});
 tap=startTap({pin:r.tap,sourceLanguage:s.pack,helpLanguage:help.value,goal:goal.value,mode:'synthetic',build});
 const origin=record(tap,'retrieve',{policy:r.policy,meaning:r.meaning,citations:r.citations,edges:r.edges,stop:r.stop});
 const div=$('clue');div.replaceChildren();const gloss=e('h3',ui.clue);gloss.dir='auto';gloss.lang=help.value;
 div.append(e('small','Clue · '+names.of(help.value)),gloss);
 const d=e('details');d.append(e('summary','Why this reading?'));
 if(ui.explain)d.append(e('p',currentPack().morphology));
 for(const pin of r.citations)d.append(button(pin.text,()=>jump(pin)));
 if(!r.citations.length)d.append(e('p','No decisive source line.'));
 if(ui.note)d.append(e('p',ui.note.credit+' · '+ui.note.note));div.append(d);
 const back=button('Keep reading',close);div.append(back);
 const offer=next();const recommended=record(tap,'recommend',{action:offer.action,reason:offer.reason,prompt:offer.prompt?.id??null});
 const controls=[back];
 if(offer.prompt){const b=button(offer.label,()=>startPractice(offer.prompt));b.className='offer';div.append(b);controls.push(b);}
 receipt=acknowledge(tap,origin,gloss,{origin:'occurrence-clue',offered:recommended.id,controls,
  context:r.citations.map((pin,i)=>({label:'Reopen source '+(i+1),pin}))});
 update();
}
function close(){
 opened=false;taskOpen=false;record(tap,'return',{pin:r.tap});$('clue').replaceChildren();
 if(!cited(current(),r.tap)){$('clue').textContent='Original occurrence unavailable.';return;}
 tapButton.focus({preventScroll:true});window.scrollTo(0,initialY);update();
}
function inspect(){if(receipt)inspectDisplay(tap,receipt,{locate:p=>cited(current(),p),returnTo:jump});}
function startPractice(probe){
 if(shown.has(probe.id)||taskOpen)return;shown.add(probe.id);taskOpen=true;
 $('clue').querySelector('.offer')?.remove();const s=current(),p=currentPack();
 const prompt=record(tap,'prompt',{prompt:probe.id,text:probe.text,lang:s.pack,revision:s.revision,helpAt:null});
 const box=e('div');box.className='practice';const text=e('p',probe.text);text.dir='auto';text.lang=s.pack;box.append(e('small','Fresh reading · '+names.of(s.pack)),text);
 const hint=button('Show hint',()=>{if(prompt.helpAt!==null)return;const event=record(tap,'hint',{prompt:probe.id});prompt.helpAt=event.at;
  hint.replaceWith(e('p','Hint · '+meanings[probe.key][help.value]));update();});box.append(hint);
 function finish(choice){
  if(!taskOpen)return;taskOpen=false;
  attempt={choice,key:probe.key,shownAt:prompt.at,answeredAt:performance.now()-tap.started,helpAt:prompt.helpAt};
  const result=outcome(attempt);const ev=record(tap,'answer',{family:p.family,promptId:probe.id,sourceLang:s.pack,helpLanguage:help.value,skill:'written recognition',sourceRevision:s.revision,
   shownAt:attempt.shownAt,answeredAt:attempt.answeredAt,helpAt:attempt.helpAt,choice,outcome:result});
  history.push(ev);const n=next();record(tap,'recommend',{action:n.action,reason:n.reason,prompt:n.prompt?.id??null});
  box.replaceChildren(e('p',resultName(result)));const label=e('strong',n.label);box.append(label,e('p',n.reason));
  const b=n.prompt?button(n.label,()=>{box.remove();startPractice(n.prompt);}):button('Return to line',close);box.append(b);
  record(tap,'decision-display',{displayed:b.textContent});$('fork').value='hint';update();
 }
 for(const id of p.candidates)box.append(button(meanings[id][help.value],()=>finish(id)));
 box.append(button('Skip',()=>finish(null)));$('clue').append(box);update();
}
function resultName(s){return {'independent-recognition':'Correct without help','independent-miss':'Independent answer missed','assisted-match':'Correct after a hint','assisted-miss':'Missed after a hint',unobserved:'Skipped · answer unobserved'}[s];}
const moveCopy={Listen:['Receptive · spoken','Proposed. This passage has no listening stimulus and reviewed audio question.'],Speak:['Productive · spoken','Proposed. A spoken prompt, recording and scoring rule are needed.'],Write:['Productive · written','Unassessed here. This passage has no writing prompt. Supplying a form requires its own evidence.']};
const orbit=$('hub').parentElement;
for(const [i,m] of ['Read','Speak','Write','Listen'].entries()){
 const b=button(m,()=>{selected=m;updateMap();showSkill();});b.className='direction dir'+i;b.dataset.move=m;orbit.append(b);
}
function updateMap(){
 for(const b of orbit.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.move===selected));
 orbit.dataset.selected=selected;$('hub').textContent=goal.value==='practice'?'Practise':'Read on';
 orbit.querySelector('.course').setAttribute('d',{Read:'M200 125 V37',Speak:'M200 125 H341',Write:'M200 125 V212',Listen:'M200 125 H59'}[selected]);
 const info=$('move-info');info.replaceChildren(e('small',selected==='Read'?'Receptive · written':moveCopy[selected][0]),e('h3',selected==='Read'?(opened&&taskOpen?'Reading check in progress':opened?next().label:'Read this passage'):selected));
 info.append(e('p',selected==='Read'?(taskOpen?'The first answer and the timing of any hint will determine what was demonstrated.':opened?next().reason:'Select the expression to see its source and the available reading move.'):moveCopy[selected][1]));
}
function showSkill(){
 const skill=$('skill').value;
 for(const b of orbit.querySelectorAll('button')){
  const m=b.dataset.move,available=m==='Read'&&skill==='Recognition';
  let tag=b.querySelector('small');if(!tag){tag=e('small');b.append(tag);}
  tag.textContent=available?'Available':m==='Speak'||m==='Listen'?'Proposed':'Unassessed';
 }
 if(skill==='Recognition'&&selected==='Read')return;
 const info=$('move-info');
 const phrase=skill==='Recognition'?'identifying what a cue means':skill==='Recall'?'retrieving a previously encountered expression':'creating a new utterance';
 info.append(e('p',skill+' here would require '+phrase+'. This passage records written recognition only.'));
 if(skill!=='Recognition'&&selected==='Read')info.replaceChildren(e('small','Receptive · written'),e('h3',skill+' is unassessed'),e('p','Reading supplies the input. A separate response is required to demonstrate '+skill.toLowerCase()+'.'));
}
function progress(){
 const observed=past(),independent=observed.filter(x=>x.outcome==='independent-recognition');
 $('progress-title').textContent=goal.value==='practice'?'Interpret a fresh passage':'Stay with the passage';
 const list=$('progress');list.replaceChildren();
 const reached=goal.value==='read'?[true,!!receipt,tap?.events.some(x=>x.kind==='return')]:[true,observed.some(x=>x.outcome!=='unobserved'),independent.length>0];
 const labels=goal.value==='read'?['Reading','Clue shown','Back at the line']:['Goal chosen','Answer observed','Independent match'];
 for(const [i,name] of labels.entries()){const n=e('span',name);n.className=reached[i]?'reached':'';n.setAttribute('aria-label',name+' · '+(reached[i]?'reached':'pending'));list.append(n);}
}
function routeView(){
 const panel=$('route-map'),trace=$('trace'),evs=$('events');panel.replaceChildren();evs.replaceChildren();
 $('receipt-status').textContent=receipt?'Display recorded':'Awaiting tap';
 if(!receipt){trace.textContent='Tap the expression to see which source the reader’s clue used.';return;}
 const from=button(r.tap.text,()=>jump(r.tap));from.dir='auto';panel.append(from);
 const via=e('span',r.citations.length?(r.hops?'matched entry':'nearby context'):'no decisive source');via.className='edge';panel.append(via);
 for(const c of r.citations){const b=button(c.text,()=>jump(c));b.dir='auto';panel.append(b);}
 if(!r.citations.length)panel.append(e('strong','Both readings remain'));
 const rejected=r.edges.find(x=>x.decision==='rejected');
 trace.textContent=(rejected?'Excluded · '+rejected.reason+'. ':'')+(past().length?resultName(past().at(-1).outcome)+'. ':'')+'Showing a clue adds no learning evidence.';
 const labels={tap:'Tapped words',retrieve:'Found source',recommend:'Selected move',display:'Displayed clue',return:'Returned',prompt:'Opened check',hint:'Used hint',answer:'Answered', 'decision-display':'Displayed move'};
 for(const event of tap.events){
  const b=button(event.kind==='answer'&&event.outcome==='unobserved'?'Skipped':labels[event.kind],()=>{
   if(event.kind==='tap'||event.kind==='return')jump(tap.pin);
   if(event.kind==='display'){inspect();return;}
   const reasons={tap:'The reader selected these words.',return:'Focus returned to the exact occurrence.',retrieve:event.stop,recommend:event.reason,
    prompt:event.text,hint:'The hint was shown before the answer.',answer:resultName(event.outcome),'decision-display':event.displayed};
   trace.textContent=reasons[event.kind];});evs.append(b);
 }
}
function compare(){
 const s=current(),p=currentPack(),container=$('fork-body'),hint=$('fork').value==='hint';
 let pairs,why,decision;
 if(hint){
  const options=present(s,retrieve(s),{goal:'practice'}).options;
  const a=attempt??{choice:options[0].key,key:options[0].key,shownAt:1,answeredAt:2};
  const seen=attempt?shown:new Set([options[0].id]);
  const forkGoal=attempt?goal.value:'practice';
  const [left,right]=hintFork(a,forkGoal,options,seen);
  pairs=[['Without hint',resultName(left.result),left.next.label],['Hint before answer',resultName(right.result),right.next.label]];
  why=(attempt?'Replay of this answer. ':'Synthetic practice example. ')+(a.choice===null?'A skip leaves both answers unobserved.':'The first change is hint exposure. ')+(left.next.action===right.next.action?'The next move ties.':'The next decision changes after the answer.');
  decision=left.next.action===right.next.action?'Keep both paths on the same next move.':'Preserve hint timing when deciding whether to offer the other reading.';
 }else{
  const withLink=retrieve(s),without=retrieve(s,'typed',{without:'entry'});
  const summarize=v=>v.meaning?meanings[v.meaning][help.value]:v.citations.length?'Conflicting clues':'Unresolved';
  pairs=[['Reference available',summarize(withLink),withLink.citations[0]?.text??'No decisive citation'],['Reference removed',summarize(without),without.citations[0]?.text??'No decisive citation']];
  why=withLink.meaning===without.meaning?'Same reading in both versions. This passage does not need that reference link.':'The matching entry supplies a decisive line. Without the link, the reading stays open.';
  decision=withLink.meaning===without.meaning?'Use the simpler retrieval for this passage.':'Keep the edition-bound reference link for this passage.';
 }
 container.replaceChildren();
 for(const [name,finding,detail] of pairs){const cell=e('div');cell.append(e('small',name),e('strong',finding),e('p',detail));cell.dir='auto';container.append(cell);}
 container.append(e('p',why));$('roadmap').textContent='Synthetic rehearsal · '+names.of(s.pack)+' / '+title(s)+' · '+(hint?'Hint timing':'Reference link')+'. '+decision+' '+why;
 $('copy-state').textContent='';
}
function update(){updateMap();showSkill();progress();routeView();compare();}
$('skill').onchange=()=>{updateMap();showSkill();};
source.onchange=()=>passageChoices();scene.onchange=render;help.onchange=render;goal.onchange=render;$('fork').onchange=compare;
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('roadmap').textContent);$('copy-state').textContent=' Copied.';}catch{$('copy-state').textContent=' Select the decision above to copy it.';}};
$('find').onclick=()=>{const matches=$('matches');matches.replaceChildren();for(const pin of occurrencesForGloss($('gloss').value,help.value,scenes)){
 matches.append(button(title(scenes.find(s=>s.id===pin.work)),()=>{source.value=scenes.find(s=>s.id===pin.work).pack;passageChoices(pin.work);tapButton.focus();}));matches.lastChild.dataset.work=pin.work;}
 if(!matches.children.length)matches.textContent='No authored match.';};
passageChoices();
const report=await (await fetch('../motif/audition.json')).json();
const table=e('table');for(const fields of [['Method','Correct / 11','Cited / 11','Uncertain / 4'],...report.rows.map(r=>[r.spec,r.correct,r.supported,r.abstain])]){
 const tr=e('tr');for(const f of fields)tr.append(e('td',f));table.append(tr);}
$('bench').append(table,e('p','Recorded results from authored fixtures.'));
