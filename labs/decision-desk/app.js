(() => {
"use strict";
const K=window.KeyCore, G=window.NabuGraph;
const $=id=>document.getElementById(id), data=id=>JSON.parse($(id).textContent);
const packs=new Map(data("packs").map(p=>[p.id,K.validatePack(p)])), ui=data("locales"), cases=data("cases"), sounds=data("sounds");
const byCase=new Map(cases.map(c=>[c.id,c]));
const names=["lastName","left","repeat"];
const modelNames={lastName:"Pick the last name mentioned",left:"Pick the left drawer",repeat:"Repeat the last recipient"};
const state={lang:"ar-LB",ui:"en",tab:"desk",seq:0,attempts:new Map(),rows:[],seen:new Set(),saved:new Set(),last:new Map(),next:0,record:false,events:[],journal:"",start:0,mod:"reading",audio:new Map(),anchor:null,activeLens:false,mapNode:"transfer",edit:null,sector:"edu",rooms:new Map(),revision:1,caseLang:"en",pair:null,slot:0,ledger:K.createLedger(),origin:null,hypRead:new Set()};
let returnFocus=null, audioKey="",activeSince=document.hidden?null:performance.now(),activeMs=0;
const graphCache=new Map();
const p=()=>packs.get(state.lang), h=()=>packs.get(state.ui), t=k=>ui[state.ui]?.[k]||ui.en[k]||k;
const norm=x=>String(x).trim().normalize("NFKC").toLowerCase();
const rand=()=>{const u=new Uint32Array(1);if(window.crypto?.getRandomValues){crypto.getRandomValues(u);return u[0]/4294967296;}return Math.random();};
const coin=()=>rand()<.5;
const uid=()=>Math.floor(rand()*4294967295).toString(36)+"-"+Math.floor(rand()*4294967295).toString(36);
function activeTime(){return (activeMs+(activeSince===null?0:performance.now()-activeSince))/1000;}
document.addEventListener("visibilitychange",()=>{if(document.hidden&&activeSince!==null){activeMs+=performance.now()-activeSince;activeSince=null;}else if(!document.hidden&&activeSince===null){activeSince=performance.now();}});
const tick=()=>Math.round(activeTime()/2)*2;
function log(type,fields={}){
 if(!state.record)return;
 state.events.push({seq:state.events.length+1,type,activeSecond:Math.max(0,tick()-state.start),language:state.lang,view:state.tab,...fields});
}
function el(parent,tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;}
function button(parent,label,fn,cls=""){const b=el(parent,"button",cls,label);b.type="button";b.onclick=fn;return b;}
function clear(id){const n=typeof id==="string"?$(id):id;n.textContent="";return n;}
function opt(select,value,label){const n=el(select,"option",null,label);n.value=value;return n;}
function lab(parent,cls,txt){return el(parent,"p",cls,txt);}
function field(parent,labelText,build){const label=el(parent,"label","field");el(label,"span",null,labelText);return build(label);}
function options(parent,entries,value,change){const s=el(parent,"select");entries.forEach(e=>opt(s,e[0],e[1]));s.value=value;s.onchange=()=>change(s.value);return s;}
function announce(msg){$("announce").textContent=msg;}
function face(parent,pack,value){const n=el(parent,"bdi",null,value);n.lang=pack.id;n.dir=pack.dir;return n;}
function responseName(i){return p().actors[i].base;}
function nodeLabels(){return {desk:t("desk"),map:t("map"),pair:t("pair"),decisions:"Decision room"};}
function setHeader(){
 $("location").textContent=state.tab==="decisions"?"Institutional handoffs":t("station");
 $("deck").textContent=t("sub");$("settings").textContent=t("settings");$("privacy").textContent=state.record?"Local research log · on":"Local research log · off";
 $("cover").classList.toggle("compact",state.tab!=="desk");
 $("cover").querySelector("h1").textContent=state.tab==="decisions"?"The Decision Room":"The Spare Key";
 $("target-label").textContent=t("target");$("help-label").textContent=t("help");
 const tab=clear("tabs");
 for(const [id,label] of Object.entries(nodeLabels())){
  const b=button(tab,label,()=>go(id));if(state.tab===id)b.setAttribute("aria-current","page");
 }
}
function selectLanguages(){
 const target=clear("target"), langs=clear("uiLang");
 for(const pack of packs.values()){opt(target,pack.id,pack.title);if(ui[pack.id])opt(langs,pack.id,pack.title);}
 target.value=state.lang;langs.value=state.ui;
}
function present(elm,pack,msg){elm.lang=pack.id;elm.dir=pack.dir;elm.textContent=msg;}
function caseFor(){return state.attempts.get(state.lang);}
function keyFor(pack,item){return pack.id+"/"+item.id;}
function asset(item){const uploaded=state.audio.get(keyFor(p(),item));if(uploaded)return {url:uploaded,kind:"facilitator recording"};if(state.lang==="en"&&sounds[item.id])return {url:sounds[item.id],kind:"synthetic voice"};return null;}
function begin(item,operation="recognition"){
 stopAudio();const old=caseFor();
 if(old&&!old.recorded&&!old.closed){old.closed=true;log(old.first?"left_after_clarification":"leave_unanswered",{attempt:old.id,item:old.item.id});}
 const mode=state.mod==="listening"&&asset(item)?"listening":"reading";
 const layout=coin()?[item.g,item.r]:[item.r,item.g], prior=state.seen.has(item.id);
 const a={id:"n"+(++state.next),item,layout,mode,operation,prior,shown:false,aids:[],first:null,rows:[],recorded:false,closed:false,asked:false,reply:false,covered:false,played:false,playStarts:0,completedPlays:0,
  cue:K.cues(p(),item,layout,state.last.get(state.lang)),anchor:0,at:tick(),lens:null,status:"",rawUnknown:false,sourceExposed:false,lastPos:0};
 state.attempts.set(state.lang,a);state.activeLens=false;state.edit=null;state.origin=null;audioKey="";
 log("offer",{attempt:a.id,item:item.id,mode,operation,layout,previouslySeen:prior});
 return a;
}
function stopAudio(){const pl=$("player");if(pl){pl.pause();const a=caseFor();if(a&&Number.isFinite(pl.currentTime)&&audioKey===a.id)a.anchor=pl.currentTime;}}
function go(id){
 if(!Object.prototype.hasOwnProperty.call(nodeLabels(),id))return;
 if(state.tab==="desk"&&id!=="desk"){stopAudio();const a=caseFor();state.origin={attempt:a?.id,ms:Math.round((a?.anchor||0)*1000),span:a?.lens?.node||null};}
 state.tab=id;
 for(const k of Object.keys(nodeLabels()))$(k).hidden=k!==id;
 setHeader();log("view",{to:id});if(id==="desk")renderDesk();else if(id==="map")renderMap();else if(id==="pair")renderPair();else renderRoom();
}
function recordAid(a,aid,details={}){
 a.aids.push(aid);log("aid",{attempt:a.id,item:a.item.id,aid,beforeFirst:!a.first,...details});
}
function expose(a){if(a.shown)return;a.shown=true;state.seen.add(a.item.id);log("shown",{attempt:a.id,item:a.item.id,mode:a.mode});}
function savePoint(a){stopAudio();state.origin={attempt:a.id,ms:Math.round(a.anchor*1000),span:a.lens?.node||null};}
function showLens(a,node=null,seg=null){
 savePoint(a);state.activeLens=true;a.lens={node,seg};recordAid(a,node?"occurrence gloss":"meaning line",seg?{span:[seg.start,seg.end],coordinate:"UTF-16"}:{});
 renderDesk();
}
function save(a){
 const k=keyFor(p(),a.item);if(state.saved.has(k))state.saved.delete(k);else state.saved.add(k);
 log("interest",{item:a.item.id,saved:state.saved.has(k)});renderDesk();
}
function backToSource(){
 state.activeLens=false;go("desk");const a=caseFor();
 if(a.mode==="listening"&&audioKey===a.id&&Number.isFinite(a.anchor)){try{$("player").currentTime=a.anchor;}catch{}}
 const target=a.lens?.seg?Array.from($("source").querySelectorAll(".token")).find(n=>Number(n.dataset.start)===a.lens.seg.start):null;
 if(target)target.focus({preventScroll:true});log("source_return",{attempt:a.id,ms:Math.round(a.anchor*1000),span:a.lens?.seg?.start??null});
}
function attachPlayer(a){
 const pl=$("player"),rec=asset(a.item);
 if(!rec||a.mode!=="listening"||a.covered){pl.hidden=true;return;}
 pl.hidden=false;
 if(audioKey===a.id)return;
 audioKey=a.id;pl.ontimeupdate=null;pl.onplay=null;pl.onended=null;pl.onseeking=null;pl.onerror=null;pl.src=rec.url;
 pl.onplay=()=>{if(audioKey!==a.id)return;if(a.playStarts>0&&pl.currentTime<.2&&a.lastPos>.25)recordAid(a,"audio replay");a.playStarts++;expose(a);log("play",{attempt:a.id,voice:rec.kind});};
 pl.ontimeupdate=()=>{if(audioKey===a.id){a.lastPos=Math.max(a.lastPos,pl.currentTime||0);a.anchor=pl.currentTime||0;}};
 pl.onseeking=()=>{if(!a.recorded&&a.lastPos>.35&&pl.currentTime+.3<a.lastPos)recordAid(a,"backward seek");};
 pl.onended=()=>{a.played=true;a.completedPlays++;log("audio_ended",{attempt:a.id,plays:a.completedPlays});renderDesk();};
 pl.onerror=()=>{if(audioKey===a.id){a.status="This audio could not play. Open the written version or skip.";renderDesk();}};
}
function newRow(a,choice,verdict,operation=a.operation){
 const row={attempt:a.id,lang:state.lang,item:{...a.item},operation,mode:a.mode,choice,status:verdict.status,diff:verdict.diff,assisted:a.aids.length>0,fresh:!a.prior,layout:[...a.layout],cues:{...a.cue},aids:[...a.aids],elapsed:Math.max(0,tick()-a.at)};
 if(state.ledger.commit(a.id+"/first",row)){state.rows.push(row);a.rows.push(row);log("first_response",{attempt:a.id,item:a.item.id,choice:choice??null,operation,mode:a.mode,layout:a.layout,status:row.status,fresh:row.fresh,assisted:row.assisted,elapsed:row.elapsed});}
 a.first=row;return row;
}
function decide(a,choice){
 if(a.recorded||a.closed||(a.mode==="listening"&&!a.played&&!a.sourceExposed))return;
 if(a.item.frame==="open"&&!a.reply){
  const v=K.sceneAssessment(a.item,choice,a.aids.length>0);newRow(a,choice,v,"uncertainty");a.reply=true;a.asked=choice==="ask";
  recordAid(a,"sender clarifies");state.seen.add(K.scene("give",a.item.g,a.item.otherPair).id);renderDesk();return;
 }
 if(choice==="ask"){
  a.asked=true;recordAid(a,"sender clarifies");a.reply=true;state.seen.add(K.scene("give",a.item.g,a.item.otherPair).id);renderDesk();return;
 }
 const v=K.sceneAssessment(a.item,choice,a.aids.length>0,a.reply);
 if(!a.first)newRow(a,choice,v);else log("supported_followup",{attempt:a.id,item:a.item.id,choice,status:v.status});
 a.recorded=true;a.answer=choice;a.verdict=v;state.last.set(state.lang,a.item.r);state.activeLens=false;stopAudio();renderDesk();
}
function tokens(parent,pack,item,clickable){
 const n=el(parent,"p","note");n.lang=pack.id;n.dir=pack.dir;
 const parts=K.segments(pack,item);
 for(let i=0;i<parts.length;i++){
  const part=parts[i],next=parts[i+1];
  if(!part.node||!clickable){n.append(document.createTextNode(part.text));continue;}
  // Keep a following punctuation mark with its word across line breaks.
  const joined=next&&!next.node&&/^[.,!?،؛؟。！？、]+$/.test(next.text);
  const parent=joined?el(n,"span","joined-token"):n;
  const b=button(parent,part.text,()=>showLens(caseFor(),part.node,part),"token");
  b.dataset.start=part.start;b.setAttribute("aria-label",part.text+" · "+t("lens"));
  if(joined){parent.append(document.createTextNode(next.text));i++;}
 }
 return n;
}
function smallPrompt(parent,txt){lab(parent,"fine",txt);}
function renderSource(a){
 const source=clear("source"),tools=clear("sourceTools"),lens=clear("lens");
 $("note-type").textContent=t("note")+" · "+p().title;
 $("note-number").textContent=a.mode==="listening"?t("listen"):t("read");
 const canRead=a.mode==="reading"||a.sourceExposed;
 if(!a.covered&&canRead){expose(a);tokens(source,p(),a.item,!a.recorded);}
 if(!a.covered&&!canRead){lab(source,"empty muted",asset(a.item)?.kind==="synthetic voice"?"Audio · synthetic English voice":"Audio · facilitator recording");}
 if(a.covered){lab(source,"empty muted","Message covered for recall.");}
 attachPlayer(a);
 if(!a.covered){
  button(tools,t("lens"),()=>showLens(a),"quiet");
  if(a.mode==="listening"&&!a.sourceExposed)button(tools,t("reader"),()=>{a.sourceExposed=true;expose(a);recordAid(a,"transcript");renderDesk();},"textbtn");
 }
 lens.hidden=!state.activeLens;
 if(state.activeLens){
  const seg=a.lens?.seg,node=a.lens?.node;
  if(seg){const n=el(lens,"p","strong");face(n,p(),seg.text);n.append(document.createTextNode("  ·  "));face(n,h(),seg.person===null?h().terms[node]:h().actors[seg.person].base+(a.item.frame==="open"?"":" · "+(seg.person===a.item.g?t("agent"):t("recipient"))));}
  const tr=el(lens,"p");present(tr,h(),K.sentence(h(),a.item));
  const group=el(lens,"div","controls");
  if(p().roman){button(group,t("sound"),()=>{recordAid(a,"transliteration");const n=lab(lens,"fine",K.sentence(p(),a.item,true));n.dir="ltr";n.lang="und";group.querySelector("button").disabled=true;});}
  button(group,state.saved.has(keyFor(p(),a.item))?t("saved"):t("save"),()=>save(a));
  button(group,t("back"),backToSource,"primary");
 }
}
function drawers(parent,layout,fn,disabled=false){
 const d=el(parent,"div","drawers");layout.forEach(i=>{const b=button(d,responseName(i),()=>fn(i),"drawer");b.dir=p().dir;b.lang=state.lang;b.disabled=disabled;});return d;
}
function advance(){
 const a=caseFor(), rows=state.rows.filter(r=>r.lang===state.lang);
 let item=K.nextItem(p(),state.seen,rows,state.last.get(state.lang),rand);
 // A third encounter should offer a genuinely underdetermined message.
 if(!state.seen.has("open")&&(rows.filter(r=>r.operation==="recognition").length>=2||!item))item=K.scene("open",0);
 if(!item){a.status="All authored contrasts in this scene have been opened. You can revisit them on the word map.";renderDesk();return;}
 begin(item);renderDesk();
}
function beginRecall(){
 const available=[0,1].flatMap(g=>["give","receive"].map(f=>K.scene(f,g,true))).filter(i=>!state.seen.has(i.id));
 if(!available.length){announce("All recall items have been seen.");return;}
 begin(available[Math.floor(rand()*available.length)],"recall");go("desk");
}
function recallPanel(parent,a){
 if(!a.covered){button(parent,t("hide"),()=>{stopAudio();a.covered=true;log("cover",{attempt:a.id});renderDesk();},"primary").disabled=a.mode==="listening"&&!a.played&&!a.sourceExposed;return;}
 const name=field(parent,t("typed"),n=>{const input=el(n,"input");input.type="text";input.autocomplete="off";input.maxLength=48;return input;});
 const submit=()=>{
  const text=norm(name.value);if(!text)return;
  const match=p().actors.findIndex((v,i)=>[...Object.values(v),...Object.values(p().roman?.actors?.[i]||{}),h().actors[i].base].some(x=>norm(x)===text));
  name.value="";if(match<0){newRow(a,null,{status:"needs_review",diff:[]});a.recorded=true;a.verdict={status:"needs_review"};log("adjudication_needed",{attempt:a.id});renderDesk();return;}decide(a,match);
 };
 button(parent,t("send"),submit,"primary");name.onkeydown=e=>{if(e.key==="Enter")submit();};name.focus({preventScroll:true});
}
function renderDesk(){
 const a=caseFor()||begin(K.scene("give",0));renderSource(a);$("question").textContent=t("who");
 const r=clear("responses"),o=clear("outcome"),extra=clear("desk-extra");
 if(a.closed&&!a.recorded){lab(r,"muted","You returned without answering.");button(r,t("next"),advance,"primary");return;}
 if(a.recorded){
  const ok=["match","assisted_match"].includes(a.verdict.status),pending=a.verdict.status==="needs_review";
  const slip=el(o,"div","receipt"+(ok?"":" warn"));el(slip,"strong",null,pending?"Response needs review":ok?t("right"):t("wrong"));
  const line=el(slip,"div","eventline");face(line,p(),responseName(a.item.g));el(line,"span","moving travelkey");el(line,"span",null,"→");face(line,p(),responseName(a.item.r));
  smallPrompt(slip,[a.mode,a.operation,a.prior?"revisited wording":a.aids.length?"with help":"first unaided response"].join(" · "));
  const group=el(r,"div","controls");button(group,t("next"),advance,"primary");button(group,t("map"),()=>go("map"));
  button(extra,t("recall"),beginRecall,"quiet");button(extra,t("pair"),()=>go("pair"),"quiet");
 }else{
  if(a.reply){const box=el(r,"div","receipt");el(box,"strong",null,t("reply"));present(el(box,"p"),p(),K.sentence(p(),K.scene("give",a.item.g,a.item.otherPair)));
    if(a.item.frame==="open")smallPrompt(box,t("unclear"));}
  if(a.operation==="recall"){recallPanel(r,a);}
  else{const locked=a.mode==="listening"&&!a.played&&!a.sourceExposed;drawers(r,a.layout,i=>decide(a,i),locked);if(!a.reply)button(r,t("ask"),()=>decide(a,"ask"),"quiet").disabled=locked;}
  const skip=button(extra,"Return without answering",()=>{a.closed=true;stopAudio();log("skip",{attempt:a.id,item:a.item.id});renderDesk();},"textbtn");skip.lang="en";
 }
 if(a.status)lab(extra,"fine",a.status);
}

