import {modes,bands,available,lenses,matchesForm,writingPrompt} from './move-map.mjs';
import {scenes,packs,languages,meanings,span,cited} from './scenes.mjs';
import {lookup,present,retrieve,occurrencesForGloss} from './retrieve.mjs';
import {startTap,record,acknowledge,route,outcome,hintFork} from './receipt.mjs';
import {element as e,button,inspectDisplay} from './receipt-view.mjs';

const $=id=>document.getElementById(id);
const style=name=>{const link=e('link');link.rel='stylesheet';link.href='../motif/'+name;document.head.append(link);};
style('desk.css');style('display.css');
document.title='Decision Desk · Nabu';document.body.classList.add('terrain');
$('founder-link').textContent='Action replay';$('reader-link').textContent='Bring your own text';$('reader-link').href='../chapter/index.html';
$('main').innerHTML=`<div class="reader-top"><h1 id="scene-title"></h1><span id="edition"></span></div>
<section class="sample"><article id="excerpt" aria-label="Reading passage"></article><div id="clue"></div></section>
<section class="skillsheet" aria-labelledby="map-title"><h2 id="map-title">What can I do with this word?</h2><p class="map-intro">Try an outlined move, or keep reading.</p><div id="all-moves"></div><div id="move-info" role="status"></div></section>
<details class="extra" id="settings-panel"><summary>Change passage or language</summary>
<div class="settings"><label>Read in<select id="source"></select></label><label>Passage<select id="scene"></select></label><label>Explain in<select id="help"></select></label><label>Reader’s goal<select id="intent"><option value="read">Keep reading</option><option value="practice">Practise the distinction</option></select></label></div></details>
<details class="extra" id="aligned-simulator"><summary>Exercise Simulator</summary></details>
<div class="example-links"><button id="share-example">Copy this example</button><span role="status" id="shared"></span></div>
<details class="extra" id="founders"><summary>Founder notes</summary>
<section class="rung"><div><span class="brow">This rehearsal</span><h2 id="progress-title"></h2></div><div id="progress"></div></section>
<section class="paper"><div class="paneltop"><h2>Where did that meaning come from?</h2><span id="receipt-status"></span></div><div id="route-map"></div><div id="trace" aria-live="polite"></div><div id="events"></div></section>
<section class="paper"><div class="paneltop"><h2>Change one thing</h2><select id="fork" aria-label="Comparison"><option value="edge">Source link</option><option value="hint">Hint timing</option></select></div><div id="fork-body"></div><details><summary>Decision for the roadmap</summary><p id="roadmap"></p><button id="copy">Copy decision</button><span id="copy-state" role="status"></span></details></section>
<details class="extra"><summary>Find passages from a meaning</summary><label>Meaning in the selected explanation language <input id="gloss"></label><button id="find">Find passages</button><div id="matches"></div></details>
<details class="extra"><summary>Compare lookup methods</summary><div id="bench"></div></details></details>`;
$('founders').append($('founder-link'));
const names=new Intl.DisplayNames(['en'],{type:'language'});
const titles={'el-timbre':'At the door','la-cita':'The appointment','el-indice':'Two studio bookings','la-copia':'The amended copy','sin-marco':'A line on its own','dos-preguntas':'Two questions','el-portal':'Outside the building','el-turno':'The next shift','ar-consultation':'At the clinic','ar-hillside':'On the hillside','ar-alone':'A line on its own'};
const title=s=>titles[s.id]??(s.id.endsWith('-now')?'Where are they now?':'The next appointment');
const source=$('source'),scene=$('scene'),help=$('help'),goal=$('intent');
for(const lang of languages){source.add(new Option(names.of(lang),lang));help.add(new Option(names.of(lang),lang));}
const query=new URLSearchParams(location.search);
const initial=scenes.find(s=>s.id===query.get('scene'))??scenes[0];
source.value=initial.pack;help.value=languages.includes(query.get('help'))?query.get('help'):'en';
const build=(await (await fetch('./control-build.json')).json()).build;
const history=[],shown=new Set();let tap=null,receipt=null,r=null,ui=null,selected=null,tapButton=null,initialY=0,opened=false,attempt=null,taskOpen=false;
let landscape;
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
 const s=current(),p=currentPack();landscape?.follow(s);$('shared').textContent='';$('move-info').replaceChildren();opened=false;taskOpen=false;tap=null;receipt=null;attempt=null;r=null;ui=null;selected=null;
 $('excerpt').replaceChildren();$('clue').replaceChildren();$('scene-title').textContent=title(s);
 $('edition').textContent=names.of(s.pack)+' · ed. '+s.revision;
 $('excerpt').dir=s.pack==='ar'?'rtl':'auto';$('excerpt').lang=s.pack;
 for(const l of s.lines){
  const row=e('p');row.dataset.line=l.id;row.tabIndex=-1;if(l.id!=='tap')row.textContent=l.text;
  else{const pin=span(s,'tap',p.form),chars=Array.from(l.text);
   tapButton=button(pin.text,()=>{if(!opened)open();else close();});tapButton.dataset.pin=s.id+'/'+s.revision+'/tap/'+pin.start+'-'+pin.end;
   row.append(chars.slice(0,pin.start).join(''),tapButton,chars.slice(pin.end).join(''));}
  $('excerpt').append(row);
 }
 $('gloss').placeholder=meanings[p.candidates[0]][help.value];$('matches').replaceChildren();
 $('clue').append(e('small','Tap the highlighted word for its meaning here.'));
 update();
}
function open(){
 const s=current();initialY=window.scrollY;opened=true;taskOpen=false;attempt=null;
 r=lookup(s);ui=present(s,r,{help:help.value,goal:goal.value,evidence:past()});
 tap=startTap({pin:r.tap,sourceLanguage:s.pack,helpLanguage:help.value,goal:goal.value,mode:'synthetic',build});
 const origin=record(tap,'retrieve',{policy:r.policy,meaning:r.meaning,citations:r.citations,edges:r.edges,stop:r.stop});
 const div=$('clue');div.replaceChildren();const gloss=e('h3',ui.clue);gloss.dir='auto';gloss.lang=help.value;
 div.append(e('small','Here it means'),gloss);
 const d=e('details');d.className='word-lens';const lens=lenses[s.pack];
 d.append(e('summary',lens?'How the word is built':'Look at the expression'));
 if(lens){
  const parts=e('div');parts.className='word-parts';parts.dir=s.pack==='ar'?'rtl':'ltr';
  for(const [part,note,type] of lens.parts){const tile=e('span');tile.className='piece '+type;
   const form=e('strong',part);form.lang=s.pack;tile.append(form,e('small',note));parts.append(tile);}
  d.append(parts);if(lens.reading)d.append(e('p','Read it as '+lens.reading+'.'));
 }else d.append(e('p','The expression means “studio” here. The surrounding question tells you whether the speaker means now or later.'));
 if(s.pack==='es'&&r.meaning==='guess')d.append(e('p','Someone asks where the person is now. The speaker uses this form to make a guess.'));
 div.append(d);
 const proof=e('details');proof.append(e('summary','Show me the line'));
 for(const pin of r.citations)proof.append(button(pin.text,()=>jump(pin)));
 if(!r.citations.length)proof.append(e('p','The passage leaves both readings open.'));
 if(ui.note)proof.append(e('p',ui.note.credit+' · '+ui.note.note));div.append(proof);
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
const writing=new Map();
const mapButtons=new Map();
const wordKey=()=>[current().id,current().revision,currentPack().form].join('/');
function buildMap(){
 const table=e('table');table.className='moves';table.setAttribute('aria-label','Three ways to practise across four activities');
 const head=table.createTHead().insertRow();head.append(e('th','Skill'));
 for(const mode of modes){const h=e('th',mode);h.scope='col';head.append(h);}
 const body=table.createTBody();
 for(const band of bands){
  const row=body.insertRow();row.dataset.band=band.key;
  const h=e('th');h.scope='row';h.append(e('strong',band.label),e('small',band.detail));row.append(h);
  modes.forEach((mode,i)=>{
   const cell=row.insertCell(),key=band.key+'/'+mode;
   const active=available(band.key,mode);
   const b=button(band.cells[i],()=>pick(band,mode));
   b.className=active?'ready':'example';b.setAttribute('aria-label',band.label+' · '+mode+' · '+band.cells[i]+(active?'':' · example only'));
   b.dataset.cell=key;mapButtons.set(key,b);cell.append(b);
  });
 }
 $('all-moves').append(table);
}
function pick(band,mode){
 selected=band.key+'/'+mode;updateMap();
 const info=$('move-info');
 if(!available(band.key,mode)){
  const msg=mode==='Listen'?'This example has no audio.':mode==='Speak'?'This example has no spoken-response task.':
   band.key==='use'?'A model can inspire your own sentence. Reading one alone does not show you can make one.':
   'This example checks understanding by choosing a meaning on a new line.';
  info.textContent=band.cells[modes.indexOf(mode)]+' · '+msg;return;
 }
 if(taskOpen){info.textContent='Finish or skip the question already open in the passage.';return;}
 if(!opened)open();
 if(band.key==='recognize'){
  const options=present(current(),r,{help:help.value,goal:'practice'}).options;
  const probe=options.find(x=>!shown.has(x.id));
  if(!probe){info.textContent='You’ve seen both fresh lines for this passage.';return;}
  record(tap,'manual-practice',{skill:'recognition',mode,origin:'move-map'});
  startPractice(probe);info.textContent='Choose a meaning in the new line above.';const task=$('clue').querySelector('.practice');
  task?.scrollIntoView({block:'center'});task?.querySelector('button')?.focus({preventScroll:true});return;
 }
 writingTask(band,mode);
}
function updateMap(){
 for(const [key,b] of mapButtons){
  b.setAttribute('aria-pressed',String(key===selected));
  const state=writing.get(wordKey());
  const answered=key==='recognize/Read'&&past().some(a=>a.outcome==='independent-recognition');
  const remembered=key==='recall/Write'&&state?.recall==='matched';
  const drafted=key==='use/Write'&&state?.draft;
  b.dataset.done=answered||remembered||drafted?'true':'false';
  b.title=answered?'One independent reading answer':remembered?'Recalled in the passage you just saw':drafted?'Draft in this tab · unreviewed':b.className==='ready'?'Try this now':'View this possibility';
 }
}
function writingTask(band,mode){
 const s=current(),p=currentPack(),key=wordKey(),state=writing.get(key)??{};
 const localTap=tap;const writingForm=band.key==='recall'&&mode==='Write',production=band.key==='use';
 const d=e('dialog');d.className='exercise-sheet';const promptId='map/'+s.id+'/'+band.key+'/'+mode;
 const prompt=record(localTap,'prompt',{prompt:promptId,skill:band.key,mode,pin:r.tap,seenInPassage:true});
 const head=e('h2',production?'Say it your way':writingForm?'Write the missing word':'Can you remember the word?');
 const closeButton=button('Back to the passage',()=>d.close());
 d.append(e('small',names.of(s.pack)+' · '+band.label),head);
 const at=tap.pin,chars=Array.from(s.lines.find(l=>l.id==='tap').text);
 if(!production){
  const line=e('blockquote',chars.slice(0,at.start).join('')+' _____ '+chars.slice(at.end).join(''));line.lang=s.pack;line.dir='auto';d.append(line);
 }else d.append(e('p',writingPrompt(r.meaning,s.pack)));
 const message=e('p');message.setAttribute('role','status');
 if(mode==='Read'){
  const reveal=button('Reveal the word',()=>{record(localTap,'reveal',{prompt:promptId,skill:'recall',scored:false});
   message.textContent=p.form+' · You checked it yourself.';reveal.disabled=true;});d.append(reveal);
 }else{
  const form=e('form'),label=e('label',production?'Your sentence':'Your answer'),input=e(production?'textarea':'input');
  input.dir='auto';input.lang=s.pack;input.required=true;input.maxLength=production?1200:160;
  input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocapitalize','off');if(production)input.value=state.draft??'';
  label.append(input);const submit=e('button',production?'Keep my sentence':'Check my word');submit.type='submit';form.append(label,submit);
  form.onsubmit=ev=>{
   ev.preventDefault();if(!input.value.trim()||submit.disabled)return;
   if(production){state.draft=input.value.trim();message.textContent='Sentence kept in this tab. It has not been graded.';}
   else{const hit=matchesForm(input.value,p.form,s.pack);state.recall=hit?'matched':'missed';
    message.textContent=hit?'You remembered the word from this line.':'The printed word was '+p.form+'.';}
   writing.set(key,state);record(localTap,'writing-response',{prompt:promptId,skill:band.key,mode,
    shownAt:prompt.at,result:production?'draft-unreviewed':state.recall,priorExposure:'just-read',fresh:false});
   submit.disabled=true;input.readOnly=true;updateMap();
  };d.append(form);
 }
 d.append(message,closeButton);document.body.append(d);
 d.addEventListener('close',()=>{d.remove();tapButton.focus({preventScroll:true});tapButton.scrollIntoView({block:'nearest'});
  $('move-info').textContent=message.textContent;},{once:true});d.showModal();
}
buildMap();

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
 const labels={'manual-practice':'Chose practice',reveal:'Revealed word','writing-response':'Wrote an answer',tap:'Tapped words',retrieve:'Found source',recommend:'Selected move',display:'Displayed clue',return:'Returned',prompt:'Opened check',hint:'Used hint',answer:'Answered', 'decision-display':'Displayed move'};
 for(const event of tap.events){
  const b=button(event.kind==='answer'&&event.outcome==='unobserved'?'Skipped':labels[event.kind],()=>{
   if(event.kind==='tap'||event.kind==='return')jump(tap.pin);
   if(event.kind==='display'){inspect();return;}
   const reasons={'manual-practice':'The reader chose a fresh line from the map.',reveal:'The original word was revealed for self-checking.','writing-response':event.result==='draft-unreviewed'?'Original sentence kept in this tab, ungraded.':event.result==='matched'?'Matched the printed word from the passage just read.':'The response differed from the printed word.',tap:'The reader selected these words.',return:'Focus returned to the exact occurrence.',retrieve:event.stop,recommend:event.reason,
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
  why='Rule replay with a fixed answer. '+(attempt?'Both branches use this recorded response. ':'Both branches use the same synthetic response. ')+(a.choice===null?'A skip leaves both answers unobserved.':'The first change is hint exposure. ')+(left.next.action===right.next.action?'The next move ties.':'The next decision changes after the answer.');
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
function update(){updateMap();progress();routeView();compare();}
source.onchange=()=>passageChoices();scene.onchange=render;help.onchange=render;goal.onchange=render;$('fork').onchange=compare;
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('roadmap').textContent);$('copy-state').textContent=' Copied.';}catch{$('copy-state').textContent=' Select the decision above to copy it.';}};
$('find').onclick=()=>{const matches=$('matches');matches.replaceChildren();for(const pin of occurrencesForGloss($('gloss').value,help.value,scenes)){
 matches.append(button(title(scenes.find(s=>s.id===pin.work)),()=>{source.value=scenes.find(s=>s.id===pin.work).pack;passageChoices(pin.work);tapButton.focus();}));matches.lastChild.dataset.work=pin.work;}
 if(!matches.children.length)matches.textContent='No authored match.';};
$('share-example').onclick=async()=>{
 const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('view','score');
 u.searchParams.set('scene',current().id);u.searchParams.set('help',help.value);
 try{await navigator.clipboard.writeText(u.href);$('shared').textContent=' Link copied. It opens this passage.';}
 catch{const link=e('a','Link to this passage');link.href=u.href;$('shared').replaceChildren(link);}
};
passageChoices(initial.id);
const simulatorPanel = $('aligned-simulator');
simulatorPanel.addEventListener('toggle', async () => {
 if (!simulatorPanel.open || landscape) return;
 try {
  const {mountLandscape} = await import('./exercise-landscape.mjs');
  landscape ??= mountLandscape(simulatorPanel,current(),() => help.value);
 } catch (error) {
  const status = e('p','The exercise bank could not be opened.');
  status.setAttribute('role','status');
  simulatorPanel.append(status);
  console.error(error);
 }
});


const report=await (await fetch('../motif/audition.json')).json();
const table=e('table');for(const fields of [['Method','Correct / 11','Cited / 11','Uncertain / 4'],...report.rows.map(r=>[r.spec,r.correct,r.supported,r.abstain])]){
 const tr=e('tr');for(const f of fields)tr.append(e('td',f));table.append(tr);}
$('bench').append(table,e('p','Recorded results from authored fixtures.'));
