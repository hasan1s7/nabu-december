/* ---------- events ---------- */
var skipClick=false,dsel=null;
var textImportDraft=null,textImportBox=null,textImportSequence=0;
function applyText(T,txt,language){
  var lang=language?scriptOf(language,txt):detectLang(txt);
  T.language=language||languageOf(lang);T.lang=lang;
  T.text=txt;T.gloss={};T.status={};T.lines={};T.lt={};T.qa={};T.notes={};T.size=lang==="ar"?28:26;T.opened=Date.now();
}
function intakeError(message){var box=$("#paste-err");if(box)box.textContent=message;}
function validateIntakeDocument(candidate){
  var trial=JSON.parse(JSON.stringify(state)),at=trial.texts.findIndex(function(t){return t.id===candidate.id;});
  if(at<0)trial.texts.push(candidate);else trial.texts[at]=candidate;
  N.inspectSnapshot(trial);
}
/* the tags of a text, read from one input per category */
function catTags(q){
  var out=[];
  document.querySelectorAll(q).forEach(function(inp){ parseTags(inp.value,inp.dataset.cat).forEach(function(g){ if(out.indexOf(g)<0)out.push(g); }); });
  return out;
}
function addTags(id,val){
  var X=state.texts.find(function(x){return x.id===id;}),box=document.querySelector('[data-tagin="'+id+'"]'),s=val!=null?val:(box?box.value:"");
  tagEdit="";
  if(X&&s.trim())putTags(X,parseTags(s));
  save();
  if(state.view==="library")render(); else{renderTop();if(drop==="more")renderDrops();}
}
function sendAsk(){
  var box=$("#ask-in"); if(!box||!box.value.trim())return;
  var q=box.value;box.value="";growAsk(box);askChat(q);
}
document.addEventListener("click",async function(ev){
  var el=ev.target.closest("[data-open],[data-act],[data-line],[data-verse],.t,.jump");
  if(drop&&!ev.target.closest('#more,#tips,[data-act="more"],[data-act="tips"]')){drop="";confirmAct="";renderDrops();}
  if(layoutOpen&&ev.target.id==="modal"){closeWindow();return;}
  /* a click anywhere else closes the filter panel and the study menu */
  if(libopen&&state.view==="library"&&!ev.target.closest(".lctl")){libopen="";libEdit=false;catPick="";catConfirm="";if(!el)render();}
  if(study&&study.menu&&!ev.target.closest(".sscope")){study.menu=false;if(!el)renderLayout();}
  if(!el||el.tagName==="SELECT"||(el.tagName==="INPUT"&&(el.type==="checkbox"||el.type==="text"||el.type==="search")))return;
  var T=cur();
  if(el.dataset.open){ editing=false;state.view=el.dataset.open; T=cur(); if(T)T.opened=Date.now(); save();render(); if(tour===0&&A)tourGo(1); return; }
  if(el.classList.contains("vl")){ var vx=verseLines(+el.dataset.verse); if(vx.length)openLine(vx[0],"verse",true); return; }
  if(el.classList.contains("lrow")){ var li=+el.dataset.line; closeWindow(); openLine(li,"line"); return; }
  if(el.dataset.line!=null&&el.classList.contains("ln")){ openLine(+el.dataset.line,"line",true);return; }
  if(el.classList.contains("t")){
    if(skipClick){skipClick=false;return;}
    var tn=+el.dataset.n;
    if(ev.shiftKey&&sel&&sel.n!=null&&sel.n!==tn){setSpan(sel.n,tn);return;}
    select(A.terms[+el.dataset.i].key,tn,+el.dataset.li,true);return;
  }
  if(el.classList.contains("jump")){ var jk=A.terms[+el.dataset.i].key; closeWindow(); jump(jk);return; }
  var act=el.dataset.act;
  if(act==="library"){ editing=false;state.view="library";save();render(); }
  else if(act==="add"){ editing=false;state.view="add";save();render(); }
  else if(act==="tips"){ drop="";confirmAct="";layoutOpen=layoutOpen==="tips"?"":"tips";study=null;renderDrops();renderLayout(); }
  else if(act==="more"){ drop=drop==="more"?"":"more";confirmAct="";renderDrops(); }
  else if(act==="pick-text"){ pickText(); }
  else if(act==="lf-toggle"){ var fl=state.lfl[el.dataset.g],fi=fl.indexOf(el.dataset.v); if(fi<0)fl.push(el.dataset.v); else fl.splice(fi,1); save();render(); }
  else if(act==="lf-clear"){ state.lfl={langs:[],tags:[]};save();render(); }
  else if(act==="study-edit"){ if(study){study.edit=!study.edit;renderLayout();} }
  else if(act==="study-use"&&study?.q){var k=study.q[study.i],uses=studyOccurrences(T,k),current=studyRange(T,k);if(uses.length){study.anchors??=Object.create(null);study.anchors[k]=uses[(uses.findIndex(x=>x.start===current.start)+1)%uses.length].start;study.show=false;renderLayout();}}
  else if(act==="slay"){ state.slay.sides[el.dataset.k]=el.dataset.v;save();renderLayout(); }
  else if(act==="slay-reset"){ state.slay={v:15,sides:{sound:"front",tr:"back",meaning:"back",tag:"back",forms:"back",line:"back",ltr:"back"}};save();renderLayout(); }
  else if(act==="open-layout"){ layoutBack=layoutOpen==="scribe"?"scribe":"";drop="";layoutOpen="card";renderDrops();renderLayout(); }
  else if(act==="open-table"){ drop="";layoutOpen="table";renderDrops();renderLayout(); }
  else if(act==="table-tab"){ tableTab=el.dataset.v;renderLayout(); }
  else if(act==="layout-close"){ if(layoutOpen==="card"&&layoutBack==="scribe"){layoutBack="";renderCard();openScribe();} else closeWindow(); }
  else if(act==="side"){ setSide(el.dataset.k,el.dataset.v); }
  else if(act==="part-nudge"){ nudgePart(el.dataset.k,+el.dataset.v); }
  else if(act==="col-nudge"){ nudgeCol(el.dataset.k,+el.dataset.v); }
  else if(act==="libopen"){ libopen=libopen===el.dataset.v?"":el.dataset.v;libEdit=false;catPick="";catConfirm="";render(); }
  else if(act==="lib-edit"){ libEdit=!libEdit;catPick="";catConfirm="";render(); }
  else if(act==="tag-pick"){ catPick=catPick===el.dataset.tag?"":el.dataset.tag;render(); }
  else if(act==="cat-drop"){ moveTag(catPick,el.dataset.v);catPick="";render(); }
  else if(act==="cat-del-yes"){ delCat(el.dataset.v);catConfirm="";render(); }
  else if(act==="cat-del-no"){ catConfirm="";render(); }
  else if(act==="tag-open"){ tagEdit=el.dataset.id;render();var tb=document.querySelector(".tagin"); if(tb)tb.focus(); }
  else if(act==="also-del"){ var XA=state.texts.find(function(x){return x.id===el.dataset.id;}); if(XA){XA.also=(XA.also||[]).filter(function(n){return n!==el.dataset.v;});save();render();} }
  else if(act==="side-set"){ state.flip=el.dataset.v==="r";save();if(A)renderMain();renderDrops(); }
  else if(act==="sort"){ state.sort=el.dataset.v;save();render(); }
  else if(act==="sort-rev"){ state.sortRev=!state.sortRev;save();render(); }
  else if(act==="tag-filter"){ state.tagFilter=el.dataset.v;save();render(); }
  else if(act==="tag-color"){ var g=el.dataset.tag; tagHue(g); state.tagc[g]=(state.tagc[g]+1)%HUES.length; save();render(); }
  else if(act==="tag-add"){ addTags(el.dataset.id); }
  else if(act==="tag-del"){
    var X=state.texts.find(function(x){return x.id===el.dataset.id;});
    if(X){ X.tags=X.tags.filter(function(g){return g!==el.dataset.tag;}); save(); if(state.view==="library")render(); else{renderTop();if(drop==="more")renderDrops();} }
  }
  else if(act==="lib-study"){ studyFromLibrary(el.dataset.id); }
  else if(act==="use-text"){
    var box=$("#paste-text"),au=$("#paste-audio").value.trim(),language=$("#new-lang").value,draft,candidate;
    try{
      draft=N.intakeDraft(textImportBox===box?textImportDraft:null,box.value);
      if(!language)throw Error("Choose the source language; use Other if it is not listed.");
      if(au&&!okUrl(au))throw Error("Use an HTTP(S) source link without credentials, or leave it empty.");
      candidate=T?JSON.parse(JSON.stringify(T)):blank({id:"t"+crypto.randomUUID(),title:"",lang:"latin"});
      candidate.title=$("#new-title").value.trim()||"Untitled text";candidate.sub=$("#new-sub").value.trim();candidate.also=listOf($("#new-also").value).filter(n=>n!==language);putTags(candidate,catTags('[id^="new-cat-"]'),true);
      candidate.variety=$("#new-variety").value.trim()||null;if(candidate.variety&&candidate.variety.length>100)throw Error("Keep the declared variety within 100 UTF-16 units.");
      candidate.audio=au;applyText(candidate,draft.text,language);
      if(draft.sourceImport)candidate.sourceImport=draft.sourceImport;else delete candidate.sourceImport;
      if(draft.segments)candidate.segments=draft.segments;else delete candidate.segments;
      validateIntakeDocument(candidate);
    }catch(error){intakeError(error.message);return;}
    if(T&&T.text){if(!await nabuBeforeCorrection(T))return;T=cur();if(T&&T._nabu)candidate._nabu=T._nabu;}
    var at=state.texts.findIndex(function(t){return t.id===candidate.id;});if(at<0)state.texts.push(candidate);else state.texts[at]=candidate;
    T=candidate;state.view=T.id;layoutOf(T);textImportDraft=null;textImportBox=null;textImportSequence++;
    save();render();
  }
  else if(act==="edit-text"){ if(busy)return; drop="";focus="";editing=true;render(); }
  else if(act==="edit-cancel"){ editing=false;render(); }
  else if(act==="edit-save"){
    var nt=$("#edit-text").value;
    if(nt===N.textareaText(T.text)){editing=false;render();return;}
    try{N.checkSourceText(nt);var edited=JSON.parse(JSON.stringify(T));edited.text=nt;if(edited.sourceImport){edited.sourceImport.textStatus='edited';delete edited.sourceImport.timingStatus;}delete edited.segments;validateIntakeDocument(edited);}
    catch(error){intakeError(error.message);return;}
    if(!await nabuBeforeCorrection(T))return;T=cur();T.text=nt;T.lang=scriptOf(T.language,nt);if(T.sourceImport){T.sourceImport.textStatus='edited';delete T.sourceImport.timingStatus;}delete T.segments;editing=false;save();render();
  }
  else if(act==="set-save"){
    var ti=$("#set-title").value.trim(),u=$("#audio-url").value.trim();
    if(ti)T.title=ti; T.sub=$("#set-sub").value.trim(); T.also=listOf(($("#set-also")||{}).value).filter(function(n){return n!==T.language;});putTags(T,catTags('[id^="set-cat-"]'),true); if(!u||okUrl(u))T.audio=u;
    save();renderTop();
    el.textContent="Saved ✓";setTimeout(function(){if(el.isConnected)el.textContent="Save";},1600);
  }
  else if(act==="model"){ state.model=el.dataset.v;save();renderDrops(); }
  else if(act==="rewrite"){ if(busy)return;  drop="";save();renderDrops();refresh();prepare(true); }
  else if(act==="prepare"){ errMsg="";prepare(true);renderProg(); }
  else if(act==="lopen"){ lopen=lopen===el.dataset.v?"":el.dataset.v;renderLayout(); }
  else if(act==="lsort"){ state.lsort=el.dataset.v;save();renderLayout(); }
  else if(act==="lrev"){ state.lrev=!state.lrev;save();renderLayout(); }
  else if(act==="lfilter"){ state.lf=el.dataset.v===""?null:+el.dataset.v;save();renderLayout(); }
  else if(act==="span-clear"){ span=null;lineErr="";markHits();renderCard();renderLine(); }
  else if(act==="open-scribe"){ openScribe(); }
  else if(act==="hide"){ state.hid[el.dataset.v]=true;focus="";save();renderMain(); }
  else if(act==="show"){ state.hid[el.dataset.v]=false;save();renderMain(); }
  else if(act==="focus"){ focus=el.dataset.v;renderMain(); }
  else if(act==="unfocus"){ focus="";renderMain(); }
  else if(act==="zoom-step"){ zoomStep(+el.dataset.d); }
  else if(act==="preview"){ state.preview=el.dataset.v==="phone"?"phone":"desktop";save();render(); if(tour>=0)placeTour(); }
  else if(act==="zoom-loop"){
    var z=zoomPct(T),nx=ZOOMS.filter(function(p){return p>z+2;})[0]||ZOOMS[0];
    T.size=Math.round(baseSize(T)*nx/100);save();
    var sh=$("#sheet"); if(sh)sh.style.fontSize=T.size+"px";
    el.textContent=zoomPct(T)+"%";
  }
  else if(act==="remove"){ confirmAct=act;renderDrops(); }
  else if(act==="confirm-no"){ confirmAct="";renderDrops();if(layoutOpen==="study")renderLayout(); }
  else if(act==="reset-ask"){ confirmAct="reset";renderDrops();if(layoutOpen==="study")renderLayout(); }
  else if(act==="reset-yes"){ resetProgress(); }
  else if(act==="cat-add"){ var cn=$("#cat-new"),cv=cn?cn.value.trim().replace(/[:,]/g,""):""; if(cv&&!catTaken(cv,"")){state.cats.push(cv);save();} render(); }
  else if(act==="cat-del"){ var cd=el.dataset.v; if(allTags().some(function(g){return tagCat(g)===cd;})){catConfirm=cd;} else delCat(cd); render(); }
  else if(act==="line-first"){ openLine(0,"line"); }
  else if(act==="remove-yes"){ if(busy)return; state.texts=state.texts.filter(function(x){return x.id!==T.id;});state.view="library";save();render(); }
  else if(act==="status"){ setStatus(+el.dataset.v); }
  else if(act==="tour-go"){ tourGo(+el.dataset.i); }
  else if(act==="tour-exit"){ tour=-1;placeTour(); }
  else if(act==="step"){ step(+el.dataset.v); }
  else if(act==="line-step"){ var S=subj(); if(S&&S.lit)openLine(+el.dataset.v>0?S.ix[S.ix.length-1]+1:S.ix[0]-1); }
  else if(act==="line-ask"){ askSubj(); }
  else if(act==="ask-send"){ sendAsk(); }
  else if(act==="chip"){ select(A.terms[+el.dataset.i].key,+el.dataset.n,+el.dataset.li); }
  else if(act==="open-study"){ openStudy(); }
  else if(act==="study-mode"){ studyStart(el.dataset.v); }
  else if(act==="study-back"){ study.mode=null;renderLayout(); }
  else if(act==="study-flip"){ if(study){study.show=!study.show;renderLayout();} }
  else if(act==="study-mark"){ studyMark(+el.dataset.v); }
  else if(act==="study-step"){ studyStep(+el.dataset.v); }
  else if(act==="study-undo"){ studyUndo(); }
  else if(act==="study-menu"){ if(study){study.menu=!study.menu;renderLayout();} }
  else if(act==="scope-all"){ if(study){study.scope="all";renderLayout();} }
  else if(act==="scope-verse"){ if(study){ var sv=+el.dataset.v,cur0=study.scope==="all"?[]:study.scope.slice(),si=cur0.indexOf(sv); if(si<0)cur0.push(sv); else cur0.splice(si,1); study.scope=cur0.length?cur0:"all"; renderLayout(); } }
  else if(act==="say"){ sayTerm(el.dataset.key); }
  else if(act==="pad-set"){ layoutOf(cur()).pad=el.dataset.v==="1";save();renderCard();renderLayout(); }
});
document.addEventListener("change",async function(ev){
  var el=ev.target,T=cur(),act=el.dataset.act;
  if(act==="lay"){ layoutOf(T)[el.dataset.k]=el.checked;save();renderCard();renderLine(); if(el.dataset.k==="above")renderText(); }
  else if(act==="llay"){ lineLayOf(T)[el.dataset.k]=el.checked;save();renderLine();renderLayout(); }
  else if(act==="lcol"){ listLay().off[el.dataset.k]=!el.checked;save();renderLayout(); }
  else if(act==="ltr"){ T.ltr=el.checked;save();renderText();markHits();if(layoutOpen)renderLayout();if(drop==="more")renderDrops();prepareLt(); }
  else if(act==="sort-sel"){ state.sort=el.value;save();render(); }
  else if(act==="helpers"){ T.helpers=el.checked;save();renderText(); }
  else if(act==="set-title"){ T.title=el.value.trim()||T.title;save();renderTop(); }
  else if(act==="set-sub"){ T.sub=el.value.trim();save();renderTop(); }
  else if(act==="set-audio"){ var u=el.value.trim(); if(!u||okUrl(u)){T.audio=u;save();renderTop();} }
  else if(act==="set-lang"){
    if(busy){el.value=T.language;return;}
    if(!await nabuBeforeCorrection(T)){el.value=T.language;return;} T=cur();
    var ns=scriptOf(el.value,T.text);
    T.language=el.value; T.lang=ns;
    layoutOf(T);save();render();
  }
  else if(act==="set-sys"){
    /* switching is always allowed: a run of cards in flight finishes into the language it was asked in */
    setSys(el.value);
    if(state.sys!=="de")applySys();
    render();drop="more";renderDrops();applySys();
  }
  else if(act==="size-range"){ save(); var zb=$("#zoomb"); if(zb)zb.textContent=zoomPct(T)+"%"; }
  else if(act==="note"){ if(sel&&sel.key){var r=nabuSelectedRange();if(r){var nk='note:'+r.start+':'+r.end;T.notes[nk]=el.value.trim();save();}} }
  else if(act==="file"&&el.files&&el.files[0]){
    if(blobs[T.id])URL.revokeObjectURL(blobs[T.id]);
    blobs[T.id]=URL.createObjectURL(el.files[0]);renderTop();
  }
  else if(act==="load-txt"&&el.files&&el.files[0]){
    var file=el.files[0],box=$("#paste-text"),sequence=++textImportSequence,epoch=nabuClient.epoch;
    if(!box||box.value){intakeError("Keep or clear the current draft before loading another file.");el.value='';return;}
    if(file.size>100000){intakeError("Choose a UTF-8 TXT, SRT or VTT file of at most 100 KB.");el.value='';return;}
    var fr=new FileReader();
    fr.onload=function(){
      if(epoch!==nabuClient.epoch||sequence!==textImportSequence||box!==$("#paste-text")||box.value)return;
      try{var parsed=N.parseTextImport(N.decodeTextUpload(fr.result),file.name);textImportDraft=parsed;textImportBox=box;box.value=parsed.text;intakeError("Loaded the original file. Choose its language before opening.");}
      catch(error){intakeError(error.message);}
    };
    fr.onerror=function(){if(sequence===textImportSequence&&box===$("#paste-text"))intakeError("The file could not be read. The original and current library are unchanged.");};
    fr.readAsArrayBuffer(file);el.value='';
  }
});
document.addEventListener("input",function(ev){
  var el=ev.target,act=el.dataset?el.dataset.act:"";
  if(el.id==="paste-text"){textImportSequence++;return;}
  if(el.id==="ask-in"){ growAsk(el); return; }
  if(act==="size-range"){ var T=cur(); T.size=+el.value; var s=$("#sheet"); if(s)s.style.fontSize=T.size+"px"; }
  else if(act==="lq"){ lq=el.value; var b=$("#ltable"); if(b)b.innerHTML=termRows(); }
});
document.addEventListener("paste",function(ev){
  var box=ev.target;if(box.id!=="paste-text"||box.value||!ev.clipboardData)return;
  var raw=ev.clipboardData.getData("text/plain");
  try{N.checkSourceText(raw);}catch(error){ev.preventDefault();intakeError(error.message);return;}
  ev.preventDefault();textImportSequence++;textImportBox=box;textImportDraft={text:raw,segments:null,sourceImport:null};box.value=raw;
});
document.addEventListener("keydown",function(ev){
  if(ev.target?.classList?.contains('kwrap')&&['Enter',' '].includes(ev.key)){ev.preventDefault();openScribe();return;}
  var tg=ev.target,tn=tg&&tg.tagName||"",typing=/^(INPUT|TEXTAREA|SELECT)$/.test(tn),interactive=tg?.closest?.('button,a,input,textarea,select,summary,[contenteditable="true"],[role="button"]'),plain=!ev.metaKey&&!ev.ctrlKey&&!ev.altKey&&!ev.shiftKey;
  if(ev.key==="Escape"&&tagEdit){tagEdit="";render();return;}
  if(ev.key==="Escape"){
    if(tour>=0){tour=-1;placeTour();}
    else if(layoutOpen){closeWindow();}
    else if(focus){focus="";renderMain();}
    else if(drop){drop="";confirmAct="";renderDrops();}
    return;
  }
  if(ev.key==="Enter"&&tg.dataset&&tg.dataset.tagin){ ev.preventDefault(); addTags(tg.dataset.tagin); return; }
  if(ev.key==="Enter"&&tg.classList&&tg.classList.contains("catname")){ ev.preventDefault(); tg.blur(); return; }
  if(ev.key==="Enter"&&tg.id==="cat-new"){ ev.preventDefault(); var cb=document.querySelector('[data-act="cat-add"]'); if(cb)cb.click(); return; }
  /* Enter sends a question; Shift+Enter starts a new line in it */
  if(ev.key==="Enter"&&tg.id==="ask-in"){ if(ev.shiftKey)return; ev.preventDefault(); sendAsk(); return; }
  /* in the study window: space turns the card, left is study, right is known, up and down move */
  if(layoutOpen==="study"&&study&&study.mode&&plain&&(!interactive||interactive.matches('.fcard[data-act="study-flip"]')&&ev.key!=="Enter"&&ev.key!==" ")){
    if(study.edit)return;
    if(ev.key===" "||ev.key==="Enter"){ev.preventDefault();study.show=!study.show;renderLayout();}
    else if(ev.key==="ArrowLeft"){ev.preventDefault();studyMark(1);}
    else if(ev.key==="ArrowRight"){ev.preventDefault();studyMark(2);}
    else if(ev.key==="ArrowUp"){ev.preventDefault();studyStep(-1);}
    else if(ev.key==="ArrowDown"){ev.preventDefault();studyStep(1);}
    else if(ev.key==="Backspace"||ev.key==="z"||ev.key==="u"){ev.preventDefault();studyUndo();}
    return;
  }
  /* space opens the full view of what is on the card, and closes it again */
  if(ev.key===" "&&A&&!peek&&!typing&&plain&&!drop&&tour<0&&(!layoutOpen||layoutOpen==="scribe")){
    ev.preventDefault();
    if(layoutOpen==="scribe")closeWindow(); else openScribe();
    return;
  }
  /* in the text: up and down move through the terms, left is study, right is known */
  if(/^Arrow/.test(ev.key)&&A&&!layoutOpen&&!drop&&!typing&&plain){
    ev.preventDefault();
    /* with a line or a verse on the card, up and down move by line or verse */
    var Sk=subj(),ln=Sk&&Sk.lit;
    if(ev.key==="ArrowDown"){ if(ln)openLine(Sk.ix[Sk.ix.length-1]+1); else step(1); }
    else if(ev.key==="ArrowUp"){ if(ln)openLine(Sk.ix[0]-1); else step(-1); }
    else setStatus(ev.key==="ArrowRight"?2:1,true);
    if(tour>=0)setTimeout(placeTour,30);
  }
});
/* highlighting: press on a term and drag across others (mouse), or tap one term and shift-tap another */
document.addEventListener("pointerdown",function(ev){
  if(ev.pointerType!=="mouse"||ev.button!==0||!ev.target.closest)return;
  var t=ev.target.closest("#sheet .t");
  dsel=t?{a:+t.dataset.n,b:+t.dataset.n}:null;
});
document.addEventListener("pointermove",function(ev){
  if(!dsel)return;
  if(!(ev.buttons&1)){dsel=null;return;}
  var el=document.elementFromPoint(ev.clientX,ev.clientY),t=el&&el.closest?el.closest("#sheet .t"):null; if(!t)return;
  var n=+t.dataset.n; if(n===dsel.b)return;
  dsel.b=n;paintSpan(Math.min(dsel.a,n),Math.max(dsel.a,n));
});
document.addEventListener("pointerup",function(){
  var d=dsel;dsel=null; if(!d||d.a===d.b)return;
  skipClick=true;setTimeout(function(){skipClick=false;},80);
  setSpan(d.a,d.b);
});
/* dragging: a card part into another place or view, or a whole view into another place on the screen */
document.addEventListener("dragstart",function(ev){
  var t=ev.target.closest?ev.target:null; if(!t||!ev.dataTransfer)return;
  var r=t.closest('.mrow[draggable="true"]'),g=t.closest(".grab"),m=t.closest(".tag.mv");
  if(r)dragging={kind:"part",k:r.dataset.k};
  else if(m)dragging={kind:"tag",k:m.dataset.tag};
  else if(g){dragging={kind:"slot",k:g.dataset.dragSlot};var s=g.closest(".slot"); if(s&&ev.dataTransfer.setDragImage)ev.dataTransfer.setDragImage(s.querySelector(".cp-h"),10,10);}
  else return;
  ev.dataTransfer.setData("text/plain",dragging.kind+":"+dragging.k);ev.dataTransfer.effectAllowed="move";
});
function dropTarget(ev){
  if(!dragging||!ev.target.closest)return null;
  if(dragging.kind==="tag")return ev.target.closest(".fgroup[data-drop]");
  return dragging.kind==="part"?(ev.target.closest(".mrow[data-k]")||ev.target.closest(".zone")):ev.target.closest("[data-slot]");
}
document.addEventListener("dragover",function(ev){
  var z=dropTarget(ev); if(!z)return;
  ev.preventDefault();
  document.querySelectorAll(".over").forEach(function(e){if(e!==z)e.classList.remove("over");});
  z.classList.add("over");
});
document.addEventListener("drop",function(ev){
  var z=dropTarget(ev),d=dragging; if(!z||!d)return;
  ev.preventDefault();dragging=null;
  if(d.kind==="part"){
    if(z.classList.contains("zone"))movePart(d.k,null,z.dataset.zone);
    else movePart(d.k,z.dataset.k,z.closest(".zone").dataset.zone);
  }else if(d.kind==="tag"){ moveTag(d.k,z.dataset.drop);catPick="";render(); }
  else swapSlots(d.k,z.dataset.slot);
});
document.addEventListener("dragend",function(){
  dragging=null;
  document.querySelectorAll(".over").forEach(function(e){e.classList.remove("over");});
});
/* on a phone: swipe a card right for known, left for study (the dictionary card, and a study card) */
var sw0=null;
document.addEventListener("touchstart",function(ev){
  var c=ev.target.closest?ev.target.closest("#card,.fcard"):null;
  sw0=c&&ev.touches.length===1&&!ev.target.closest("input,.pieces")?{x:ev.touches[0].clientX,y:ev.touches[0].clientY,study:c.classList.contains("fcard")}:null;
},{passive:true});
document.addEventListener("touchend",function(ev){
  if(!sw0||!ev.changedTouches.length)return;
  var dx=ev.changedTouches[0].clientX-sw0.x,dy=ev.changedTouches[0].clientY-sw0.y,st=sw0.study;sw0=null;
  if(Math.abs(dx)<70||Math.abs(dy)>40)return;
  if(st){skipClick=false;studyMark(dx>0?2:1);}
  else setStatus(dx>0?2:1,true);
},{passive:true});
document.addEventListener("click",function(){ if(tour>=0)setTimeout(placeTour,30); });
window.addEventListener("resize",function(){ if(tour>=0)placeTour(); });
try{ window.matchMedia("(max-width:900px)").addEventListener("change",function(){ if(A){focus="";renderMain();if(tour>=0)placeTour();} }); }catch(e){}

/* a filter's name is changed in place; the tag box closes when it is left */
document.addEventListener("change",function(ev){
  var t=ev.target; if(!t||!t.classList||!t.classList.contains("catname"))return;
  renameCat(t.dataset.v,t.value);render();
});
document.addEventListener("focusout",function(ev){
  var t=ev.target; if(!t||!t.classList||!t.classList.contains("tagin"))return;
  var id=t.dataset.tagin,val=t.value;
  /* only when the box is still on the page: after Enter or Escape it is already gone */
  setTimeout(function(){ if(tagEdit!==id||!document.contains(t))return; addTags(id,val); },160);
});
