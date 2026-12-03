function idx(){
 if(!graphCache.has(state.lang))graphCache.set(state.lang,G.createIncidenceIndex(K.graphFixture(p())));
 return graphCache.get(state.lang);
}
function renderMap(){
 const root=clear("map"),head=el(root,"div","headrow");el(head,"h2",null,t("map"));button(head,t("back"),backToSource,"quiet");
 const wrap=el(root,"div","grid"), left=el(wrap,"div"),board=el(left,"div","maparea");
 const coordinates={transfer:[50,50],give:[21,27],receive:[80,29],key:[20,75],people:[80,76],question:[50,12]};
 const ownRows=state.rows.filter(r=>r.lang===state.lang);
 const node=state.mapNode, index=idx(), nearby=new Set(index.queryNeighborhood({seedIds:[node],relationTypes:["scene association"],maxDepth:1,includeFixtures:true}).answers.map(a=>a.nodeId));
 const canvas=el(board,"canvas");canvas.setAttribute("aria-hidden","true");
 function draw(){const box=board.getBoundingClientRect();if(!box.width)return;const ratio=window.devicePixelRatio||1;canvas.width=Math.round(box.width*ratio);canvas.height=Math.round(box.height*ratio);const ctx=canvas.getContext("2d");if(!ctx)return;ctx.scale(ratio,ratio);
  const xy=k=>[box.width*coordinates[k][0]/100,box.height*coordinates[k][1]/100];for(const k of K.NODES.slice(1)){ctx.beginPath();ctx.moveTo(...xy("transfer"));ctx.lineTo(...xy(k));ctx.strokeStyle=k===node||node==="transfer"?"#698675":"#c8cebf";ctx.lineWidth=1.3;ctx.stroke();}}
 for(const k of K.NODES){const got=k==="transfer"&&ownRows.some(r=>["recognition","recall","partner"].includes(r.operation))||k==="question"&&ownRows.some(r=>r.operation==="uncertainty");const b=button(board,p().terms[k],()=>{state.mapNode=k;log("map_focus",{node:k});renderMap();},"mapnode"+(got?" observed":""));b.style.left=coordinates[k][0]+"%";b.style.top=coordinates[k][1]+"%";b.setAttribute("aria-pressed",String(node===k));b.dir=p().dir;b.lang=state.lang;}
 requestAnimationFrame(draw);if(window.ResizeObserver){if(state.resize)state.resize.disconnect();state.resize=new ResizeObserver(draw);state.resize.observe(board);}
 const panel=el(wrap,"div","panel");
 el(panel,"span","eyebrow","Selected meaning");present(el(panel,"h2"),p(),p().terms[node]);smallPrompt(panel,h().terms[node]+" · "+p().title);
 for(const [op,label] of [["recognition","Scene recognition"],["recall","Recall without choices"],["partner","Partner understood a spoken message"],["uncertainty","Asked when the message omitted a fact"]]){
  const relevant=ownRows.filter(r=>(node==="transfer"&&op!=="uncertainty"||node==="question"&&op==="uncertainty")&&r.operation===op);
  const row=el(panel,"div","listrow");el(row,"span",null,label);
  if(!relevant.length)el(row,"span","stat","Unassessed");else{
   const by={};for(const a of relevant){const group=a.mode+" · "+(a.assisted?"supported":a.fresh?"first response":"revisit");if(!by[group])by[group]=[0,0,0];if(a.status==="needs_review")by[group][2]++;else{by[group][1]++;if(["match","assisted_match","appropriate_clarification"].includes(a.status))by[group][0]++;}}
   el(row,"span","stat",Object.entries(by).map(([k,v])=>k+" "+v[0]+"/"+v[1]+(v[2]?" · "+v[2]+" for review":"")).join(" | "));
  }
 }
 lab(panel,"fine","Connected here: "+Array.from(nearby).map(k=>p().terms[k]).join(" · ")+". Each result belongs to the tested relation.");
 const g=el(left,"div","controls navpack");button(g,t("edit"),()=>{const a=caseFor();state.edit={...((a?.item.frame!=="open"&&a?.item)||K.scene("give",0))};renderMap();},"primary");button(g,t("recall"),beginRecall);
 if(state.edit){
  const it=state.edit;state.seen.add(it.id);
  const a=caseFor();if(a&&!a.recorded&&!a.closed&&a.item.id===it.id&&!a.aids.includes("editor preview"))recordAid(a,"editor preview");
  const stage=el(left,"div","stage");smallPrompt(stage,"Editing table · practice preview");present(el(stage,"p","sourceQuote"),p(),K.sentence(p(),it));present(el(stage,"p","fine"),h(),K.sentence(h(),it));
  const ev=el(stage,"div","eventline");face(ev,p(),responseName(it.g));el(ev,"span","moving travelkey");el(ev,"span",null,"→");face(ev,p(),responseName(it.r));
  const buttons=el(stage,"div","controls");
  function edit(frame,giver,action){state.edit=K.scene(frame,giver,it.otherPair);log("scene_edit",{item:state.edit.id,action,answerExposed:true});renderMap();}
  button(buttons,t("swap"),()=>edit(it.frame,(it.r%2),"swap roles"));
  button(buttons,t("retell"),()=>edit(it.frame==="give"?"receive":"give",it.g%2,"change viewpoint"));
  button(buttons,t("close"),()=>{state.edit=null;renderMap();},"textbtn");
 }
 const fit=el(root,"details");el(fit,"summary",null,"Which shortcuts could still explain my answers?");
 fit.addEventListener("toggle",()=>{if(fit.open){log("hypothesis_inspected");const a=caseFor();if(a&&!a.first&&!a.closed&&!a.aids.includes("strategy explanation"))recordAid(a,"strategy explanation");}});
 lab(fit,"muted","A rule can imitate a correct answer by accident. Compare only first, unaided scene choices. Side is the displayed order of the drawers.");
 for(const rule of K.shortcuts(ownRows)){const line=el(fit,"div","listrow");el(line,"span",null,modelNames[rule.id]);el(line,"span","stat",rule.n?rule.matches+" of "+rule.n+" answers reproduced":"No comparable answers yet");}
}
function renderPair(){
 const root=clear("pair");el(root,"h2",null,t("pair"));lab(root,"lead","One person sees a handoff. The other receives only their message. Use "+p().title+" and pass the device between turns.");
 const stage=el(root,"div","filecard"),a=state.pair;
 if(!a){button(stage,"Draw a private scene",()=>{const item=K.scene("give",coin()?0:1);state.pair={id:"p"+(++state.next),item,phase:"director",repaired:false,layout:coin()?[0,1]:[1,0],targetConfirmed:false};log("partner_begin");renderPair();},"primary");return;}
 if(a.phase==="director"){
  lab(stage,"eyebrow","First person only");const secret=el(stage,"div","secret");
  el(secret,"div","fine",t("agent")+" → "+t("recipient")).style.color="#e0e9d7";
  face(secret,p(),responseName(a.item.g));secret.append(document.createTextNode("  →  "));face(secret,p(),responseName(a.item.r));
  lab(stage,"muted","Tell your partner what happened in the language you’re practicing. Keep the screen out of sight.");
  button(stage,"Hide the scene & pass the device",()=>{a.phase="handover";renderPair();},"primary");
 }else if(a.phase==="handover"){
  el(stage,"h3",null,"Hand the device to the listener.");button(stage,"I’m the listener",()=>{a.phase="listener";renderPair();},"primary");
 }else if(a.phase==="listener"){
  el(stage,"h3",null,t("who"));lab(stage,"muted","Confirm that you heard the message in "+p().title+" before recording a result.");
  const l=el(stage,"label","field"),ck=el(l,"input");ck.type="checkbox";ck.checked=a.targetConfirmed;l.append(document.createTextNode(" I heard the message in the chosen language."));
  const d=drawers(stage,a.layout,i=>{if(!a.targetConfirmed)return;const status=i===a.item.r?(a.repaired?"assisted_match":"match"):"mismatch";
   state.rows.push({attempt:a.id,lang:state.lang,item:a.item,operation:"partner",mode:"spoken · partner report",status,choice:i,fresh:true,assisted:a.repaired});
   log("partner_report",{attempt:a.id,status,targetConfirmed:true,clarification:a.repaired});a.phase="finished";a.status=status;renderPair();
  },!ck.checked);
  ck.onchange=()=>{a.targetConfirmed=ck.checked;Array.from(d.children).forEach(b=>b.disabled=!ck.checked);};
  const ask=button(stage,"Ask the speaker to clarify",()=>{a.repaired=true;log("partner_repair",{attempt:a.id});renderPair();},"quiet");ask.disabled=a.repaired;
 }else{
  el(stage,"strong",null,a.status==="mismatch"?"The two interpretations differed.":"The listener reconstructed the handoff.");
  lab(stage,"muted","One partner report. The listener had two choices. Pronunciation, syntax and independent speaking proficiency remain unassessed.");
  button(stage,"Trade places",()=>{state.pair=null;renderPair();},"primary");
 }
 if(a.phase!=="finished")button(stage,"End this turn",()=>{log("partner_skip",{attempt:a.id});state.pair=null;renderPair();},"textbtn");
}
function roomState(c){
 if(!state.rooms.has(c.id))state.rooms.set(c.id,{version:1,branch:"assignment",history:[],mode:"en",target:"",scope:"",notice:"",layout:coin()?["a","b"]:["b","a"]});
 return state.rooms.get(c.id);
}
const statusText={unassessed:"No read-back yet",different_source:"Different source",stale:"Superseded · reconfirm",appropriate_clarification:"Missing assignment recognized",source_incomplete:"Source leaves the answer open",clarification_requested:"Clarification requested",mismatch:"Interpretation differs",assisted_match:"Matches with support",match:"Matches this source version"};
function renderRoom(){
 const root=clear("decisions"), c=byCase.get(state.sector), s=roomState(c);
 const h=el(root,"div","headrow");el(h,"h2",null,"Where a changed word changes a decision.");button(h,"Founder brief",showBrief,"quiet");
 lab(root,"lead","Read a source, return your interpretation, then issue an amendment. See which part of the previous handoff needs another look.");
 const nav=el(root,"div","roomlinks");cases.forEach(x=>button(nav,x.sector,()=>{state.sector=x.id;log("sector_open",{case:x.id});renderRoom();},x.id===c.id?"chosen":""));
 const wrap=el(root,"div","roomgrid"),left=el(wrap,"article","filecard"),side=el(wrap,"aside","panel");
 el(left,"p","eyebrow",c.sector+" · source v"+s.version);el(left,"h3","cardtitle",c.title);
 const controls=el(left,"div","controls");field(controls,"Source language",box=>options(box,[["en","English"],[c.local,packs.get(c.local)?.title||c.local]],s.mode,v=>{s.mode=v;log("source_language",{case:c.id,version:s.version,language:v});renderRoom();}));
 const q=el(left,"p","sourceQuote",s.version===2&&s.branch==="wording"?c.restatement[s.mode]:c.copy[s.mode][s.version-1]);q.lang=s.mode;q.dir=packs.get(s.mode)?.dir||"ltr";
 el(left,"strong",null,c.question);
 if(s.carryTarget){const t=el(left,"div","insert");el(t,"strong",null,"Interpretation carried from v"+s.carryTarget.step);lab(t,"fine",c.targets[s.target==="a"?0:1]);button(t,"Re-enter interpretation",()=>{s.carryTarget=null;s.target="";renderRoom();},"textbtn");}
 else field(left,"My interpretation",box=>options(box,[["","Choose…"],...s.layout.map(k=>[k,c.targets[k==="a"?0:1]]),["ask","Ask for the missing assignment"]],s.target,v=>{s.target=v;renderRoom();}));
 if(s.carried){const reused=el(left,"div","insert");el(reused,"strong",null,"Scope carried from v"+s.carried.step);lab(reused,"fine",c.limit);button(reused,"Re-enter scope",()=>{s.carried=null;s.scope="";renderRoom();},"textbtn");}
 else field(left,"What does the source cover?",box=>options(box,[["","Choose…"],...(s.layout[0]==="a"?[["limited",c.limit],["overreach",c.bad]]:[["overreach",c.bad],["limited",c.limit]])],s.scope,v=>{s.scope=v;renderRoom();}));
 const actions=el(left,"div","controls");
 const submit=button(actions,s.carryTarget&&s.carried?"Confirm unchanged interpretation":"Commit read-back",()=>{
  if(!s.target||s.target!=="ask"&&!s.scope)return;
  const src=K.versionForCase(c,s.version,s.branch),assisted=s.history.some(r=>r.step===s.version)||Boolean(s.carryTarget&&s.carried);
  const ans={sourceId:c.id,version:src.version,kind:s.target==="ask"?"ask":"answer",fields:s.target==="ask"?{}:{target:s.target,scope:s.scope},assisted};
  const latest=s.history[s.history.length-1];if(latest&&latest.step===s.version&&JSON.stringify(latest.fields)===JSON.stringify(ans.fields)&&latest.kind===ans.kind)return;
  const result=K.assess(src,ans);const receipt={...ans,id:"org"+(++state.seq),step:s.version,originalStatus:result.status,carried:[...(s.carried?[{field:"scope",from:s.carried.id}]:[]),...(s.carryTarget?[{field:"target",from:s.carryTarget.id}]:[])],sourceLocale:s.mode};
  state.ledger.commit(receipt.id,receipt);s.history.push(receipt);s.notice=statusText[result.status]+(result.diff.length?" · "+result.diff.join(", "):"");
  log("institution_readback",{case:c.id,version:s.version,sourceLanguage:s.mode,sourceRevision:src.version,kind:ans.kind,fields:ans.fields,status:result.status,diff:result.diff,assisted});renderRoom();
 },"primary");const last=s.history[s.history.length-1];submit.disabled=(!s.target||(s.target!=="ask"&&!s.scope))||Boolean(last?.step===s.version&&last.kind===(s.target==="ask"?"ask":"answer")&&(s.target==="ask"||last.fields.target===s.target&&last.fields.scope===s.scope));
 if(s.version<3)button(actions,"Issue source v"+(s.version+1),()=>{const previous=K.versionForCase(c,s.version,s.branch),previousReceipt=s.history.filter(r=>r.step===s.version).slice(-1)[0];s.version++;if(s.version===2)s.branch=coin()?"wording":"assignment";s.target=s.scope="";s.carried=s.carryTarget=null;const delta=K.reviewDelta(previous,K.versionForCase(c,s.version,s.branch),previousReceipt);if(delta.preserved.includes("target")){s.target=previousReceipt.fields.target;s.carryTarget=previousReceipt;}if(delta.preserved.includes("scope")){s.scope="limited";s.carried=previousReceipt;}s.notice="The source changed. Compare the earlier receipt with this revision.";log("source_revised",{case:c.id,version:s.version,carried:delta.preserved,recheck:delta.recheck});renderRoom();},"quiet");
 if(s.notice)lab(left,"receipt",s.notice);
 el(side,"p","eyebrow","Decision record");el(side,"h3","cardtitle","Current source · v"+s.version);
 if(!s.history.length)lab(side,"muted","Your first interpretation will appear here.");
 else{const list=el(side,"ol","history");s.history.forEach(r=>{const result=K.assess(K.versionForCase(c,s.version,s.branch),r);const li=el(list,"li");el(li,"strong",null, "v"+r.step+" · "+statusText[r.originalStatus]);if(r.version!==K.versionForCase(c,s.version,s.branch).version)el(li,"p","stamp",statusText[result.status]);});}
 if(s.history.length)button(side,"Download this decision record",()=>download(JSON.stringify(K.decisionRecord(c,s.version,s.branch,s.history),null,2),"application/json","nabu-"+c.id+"-record.json"),"quiet small");
 el(side,"hr","divider");el(side,"strong",null,"Pilot buyer");lab(side,"muted",c.buyer);el(side,"strong",null,"Measure");lab(side,"muted",c.value);
 smallPrompt(side,"Authored training fixture. The record captures an interpretation. Approval and any real action stay with the responsible person.");
}
function modal(title){
 if($("shade").hidden)returnFocus=document.activeElement;
 $("shade").hidden=false;document.querySelector(".shell").inert=true;const body=clear("modalbody");el(body,"h2",null,title);$("dismiss").focus();return body;
}
function closeModal(){$("shade").hidden=true;document.querySelector(".shell").inert=false;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});}
function showBrief(){
 const b=modal("One protocol, eight entry points");lab(b,"lead","Nabu’s long bet is that a decision-bearing message can travel with a small, reviewable account of how its recipient interpreted it.");
 for(const [title,body] of [
 ["First buyer","A university language-program director can run the initial trial using permissioned material and teacher-graded, unseen items. Offer a four-week, two-section pilot at an illustrative $2,000."],
 ["First institutional expansion","Reuse the source-and-read-back record for multilingual staff training. Start in shadow mode. A revised source reopens only the fields whose meaning changed; the desk keeps the original receipt and carries forward a previously matched, unchanged scope."],
 ["What compounds","Permissioned contrasts, alternative valid readings, version histories, rater disagreements and delayed checks form a reusable evaluation set. Keep identifiable learner histories tenant-controlled."],
 ["When to stop","If the version-aware read-back produces the same next action as the existing checklist, while adding review time, keep the checklist. A wider rollout needs human outcome evidence and an accountable owner."]]){el(b,"h3",null,title);lab(b,"muted",body);}
 lab(b,"fine","The accompanying sprint kit includes the full operating thesis, pilot offer, executable benchmark and acceptance gates.");
}
function download(content,type,filename){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function showStudio(){
 const body=modal(t("settings"));lab(body,"fine","Facilitator & research controls · English");
 button(body,"Open Nabu reader excerpt",()=>showReaderAnchor(),"quiet");
 el(body,"h3",null,"Local evidence log");lab(body,"muted","Choose whether to collect an exportable event log for this session. It contains ordered role choices, support, timing buckets and source revisions. Typed answers and recordings stay out of the export. Closing the page clears this session.");
 const label=el(body,"label"),ck=el(label,"input");ck.type="checkbox";ck.checked=state.record;label.append(document.createTextNode(" Collect research events on this device"));
 ck.onchange=()=>{state.record=ck.checked;state.events=[];state.start=tick();state.journal=ck.checked?uid():"";if(ck.checked)log("consent_enabled");setHeader();showStudio();};
 const row=el(body,"div","controls");button(row,"Download event log ("+state.events.length+")",()=>download(JSON.stringify({schema:"nabu.desk.research/v1",journal:state.journal,events:state.events},null,2),"application/json","nabu-session.json")).disabled=!state.record;
 button(row,"Erase local history",()=>{if(!confirm("Erase this learner’s session, including evidence, saved moments, local recordings and research events?"))return;for(const url of state.audio.values())URL.revokeObjectURL(url);window.location.reload();},"quiet");
 el(body,"h3",null,"Reading and listening");lab(body,"muted","English includes synthetic audio. For another variety, a facilitator can attach a recording of a specific script. A new note opens in listening mode only when its matching audio is available.");
 field(body,"Preferred mode for the next note",box=>options(box,[["reading","Reading"],["listening","Listening when matching audio is available"]],state.mod,v=>{state.mod=v;log("mode_preference",{mode:v});}));
 const group=el(body,"div","controls");button(group,"Try an English audio note",()=>{state.mod="listening";state.lang="en";selectLanguages();const it=K.nextItem(p(),state.seen,[],null,rand)||K.scene("give",0);begin(it);closeModal();go("desk");});
 const detail=el(body,"details");el(detail,"summary",null,"Recording scripts and language packs");
 const allItems=["give","receive"].flatMap(f=>[0,1].flatMap(n=>[K.scene(f,n),K.scene(f,n,true)])).concat(K.scene("open",0));
 let selected=allItems[0];field(detail,"Attach audio for this item in "+p().title,box=>options(box,allItems.map(i=>[i.id,i.id]),selected.id,id=>{selected=allItems.find(i=>i.id===id);}));
 const file=el(detail,"input");file.type="file";file.accept="audio/*";file.onchange=()=>{const f=file.files[0];if(!f)return;if(f.size>24*1024*1024){announce("Choose an audio recording smaller than 24 MB.");return;}const k=keyFor(p(),selected);if(state.audio.has(k))URL.revokeObjectURL(state.audio.get(k));state.audio.set(k,URL.createObjectURL(f));lab(detail,"fine","Attached locally to "+selected.id+".");};
 button(detail,"Open selected recording",()=>{if(!asset(selected)){lab(detail,"fine","Attach its local recording first.");return;}state.mod="listening";begin(selected,selected.otherPair?"recall":"recognition");closeModal();go("desk");});
 button(detail,"Download scripts for a facilitator",()=>{for(const item of allItems)state.seen.add(item.id);const a=caseFor();if(a&&!a.first)recordAid(a,"script packet opened");download(allItems.map(i=>i.id+"\\n"+K.sentence(p(),i)).join("\\n\\n").split("\\n").join("\n"),"text/plain","key-room-scripts-"+state.lang+".txt");log("script_packet_opened");});
 lab(detail,"fine","A script download marks those variants as previewed in this session. For independent listening, have another person prepare the recordings before the learner opens their copy.");
 button(detail,"Download this language pack",()=>{for(const i of allItems)state.seen.add(i.id);const a=caseFor();if(a&&!a.first)recordAid(a,"language pack opened");download(JSON.stringify(p(),null,2),"application/json","key-room-"+state.lang+".json");});
 const importFile=field(detail,"Add a new authored language or variety (.json)",box=>{const f=el(box,"input");f.type="file";f.accept="application/json,.json";return f;});
 importFile.onchange=async()=>{try{const f=importFile.files[0];if(!f||f.size>64000)throw Error("Choose a pack under 64 KB.");const imported=K.validatePack(JSON.parse(await f.text()));if(packs.has(imported.id))throw Error("Use a unique language/variety ID for this session.");packs.set(imported.id,imported);selectLanguages();lab(detail,"receipt","Added "+imported.title+" to the practice menu.");}catch(e){lab(detail,"notice",String(e.message));}};
 const credit=el(body,"details");el(credit,"summary",null,"Source & evidence notes");lab(credit,"fine","The scene and all institutional sources are authored illustrations awaiting independent review. The station photograph was generated for this setting. The English recordings are synthetic. The map uses Nabu’s public typed-incidence graph kernel; map neighbors convey associations. Nothing here runs a real institutional workflow.");
}
$("shade").addEventListener("click",e=>{if(e.target===$("shade"))closeModal();});$("dismiss").onclick=closeModal;document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("shade").hidden)closeModal();});
$("target").onchange=e=>{stopAudio();state.lang=e.target.value;state.edit=null;state.pair=null;state.activeLens=false;audioKey="";if(!caseFor())begin(K.scene("give",0));log("language_change");renderDesk();setHeader();};
$("uiLang").onchange=e=>{state.ui=e.target.value;log("menu_language",{ui:state.ui});renderDesk();setHeader();};
$("settings").onclick=showStudio;$("privacy").onclick=showStudio;
selectLanguages();const initial=window.location.hash.slice(1);
go(Object.prototype.hasOwnProperty.call(nodeLabels(),initial)?initial:"desk");
})();
