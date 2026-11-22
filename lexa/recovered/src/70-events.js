/* ---------- events ---------- */
var skipClick=false,dsel=null;
function applyText(T,txt,language){
  var lang=language?scriptOf(language,txt):detectLang(txt);
  T.language=language||languageOf(lang);T.lang=lang;
  T.text=txt;T.gloss={};T.status={};T.lines={};T.lt={};T.qa={};T.notes={};T.size=lang==="ar"?28:26;T.opened=Date.now();
  layoutOf(T);
}
function addTags(id){
  var X=state.texts.find(function(x){return x.id===id;}),box=document.querySelector('[data-tagin="'+id+'"]');
  if(!X||!box||!box.value.trim())return;
  parseTags(box.value).forEach(function(g){ if(X.tags.indexOf(g)<0)X.tags.push(g); });
  save();
  if(state.view==="library")render(); else{renderTop();if(drop==="more")renderDrops();}
}
function sendAsk(){
  var box=$("#ask-in"); if(!box||!box.value.trim())return;
  var q=box.value;box.value="";growAsk(box);askChat(q);
}
document.addEventListener("click",function(ev){
  var el=ev.target.closest("[data-open],[data-act],[data-line],[data-verse],.t,.jump");
  if(drop&&!ev.target.closest('#more,#tips,[data-act="more"],[data-act="tips"]')){drop="";confirmAct="";renderDrops();}
  if(layoutOpen&&ev.target.id==="modal"){closeWindow();return;}
  if(!el||el.tagName==="SELECT"||(el.tagName==="INPUT"&&(el.type==="checkbox"||el.type==="text"||el.type==="search")))return;
  var T=cur();
  if(el.dataset.open){ editing=false;state.view=el.dataset.open; T=cur(); if(T)T.opened=Date.now(); save();render();return; }
  if(el.classList.contains("vl")){ var vx=verseLines(+el.dataset.verse); if(vx.length)openLine(vx[0],"verse"); return; }
  if(el.classList.contains("lrow")){ var li=+el.dataset.line; closeWindow(); openLine(li,"line"); return; }
  if(el.dataset.line!=null&&el.classList.contains("ln")){ openLine(+el.dataset.line,"line");return; }
  if(el.classList.contains("t")){
    if(skipClick){skipClick=false;return;}
    var tn=+el.dataset.n;
    if(ev.shiftKey&&sel&&sel.n!=null&&sel.n!==tn){setSpan(sel.n,tn);return;}
    select(A.terms[+el.dataset.i].key,tn,+el.dataset.li);return;
  }
  if(el.classList.contains("jump")){ var jk=A.terms[+el.dataset.i].key; closeWindow(); jump(jk);return; }
  var act=el.dataset.act;
  if(act==="library"){ editing=false;state.view="library";save();render(); }
  else if(act==="add"){ editing=false;state.view="add";save();render(); }
  else if(act==="tips"||act==="more"){ drop=drop===act?"":act;confirmAct="";renderDrops(); }
  else if(act==="open-layout"){ drop="";layoutOpen=el.dataset.v==="line"?"line":"card";renderDrops();renderLayout(); }
  else if(act==="open-table"){ drop="";layoutOpen="table";renderDrops();renderLayout(); }
  else if(act==="table-tab"){ tableTab=el.dataset.v;renderLayout(); }
  else if(act==="layout-close"){ closeWindow(); }
  else if(act==="side"){ setSide(el.dataset.k,el.dataset.v); }
  else if(act==="part-nudge"){ nudgePart(el.dataset.k,+el.dataset.v); }
  else if(act==="col-nudge"){ nudgeCol(el.dataset.k,+el.dataset.v); }
  else if(act==="libopen"){ libopen=libopen===el.dataset.v?"":el.dataset.v;render(); }
  else if(act==="sort"){ state.sort=el.dataset.v;save();render(); }
  else if(act==="sort-rev"){ state.sortRev=!state.sortRev;save();render(); }
  else if(act==="tag-filter"){ state.tagFilter=el.dataset.v;save();render(); }
  else if(act==="tag-color"){ var g=el.dataset.tag; tagHue(g); state.tagc[g]=(state.tagc[g]+1)%HUES.length; save();render(); }
  else if(act==="tag-add"){ addTags(el.dataset.id); }
  else if(act==="tag-del"){
    var X=state.texts.find(function(x){return x.id===el.dataset.id;});
    if(X){ X.tags=X.tags.filter(function(g){return g!==el.dataset.tag;}); save(); if(state.view==="library")render(); else{renderTop();if(drop==="more")renderDrops();} }
  }
  else if(act==="lib-study"){ editing=false;state.view=el.dataset.id; T=cur(); if(T&&T.text){T.opened=Date.now();save();render();openStudy();} }
  else if(act==="use-text"){
    var txt=$("#paste-text").value,au=$("#paste-audio").value.trim(),language=$("#new-lang").value;
    if(!txt.trim()){$("#paste-err").textContent="Load a file or paste some text first.";return;}
    if(!language&&!detectLang(txt)){$("#paste-err").textContent="No letters found in that text.";return;}
    if(!T){ T=blank({id:"t"+Date.now().toString(36),title:"",lang:"latin"}); state.texts.push(T);state.view=T.id; }
    T.title=$("#new-title").value.trim()||"Untitled text";T.sub=$("#new-sub").value.trim();T.tags=parseTags($("#new-tags").value);
    applyText(T,txt,language);
    if(!au||okUrl(au))T.audio=au;
    save();render();
  }
  else if(act==="edit-text"){ if(busy)return; drop="";focus="";editing=true;render(); }
  else if(act==="edit-cancel"){ editing=false;render(); }
  else if(act==="edit-save"){
    var nt=$("#edit-text").value;
    if(!nt.trim()){$("#paste-err").textContent="The text cannot be empty.";return;}
    T.text=nt;T.lang=scriptOf(T.language,nt);editing=false;save();render();
  }
  else if(act==="set-save"){
    var ti=$("#set-title").value.trim(),u=$("#audio-url").value.trim();
    if(ti)T.title=ti; T.sub=$("#set-sub").value.trim(); T.tags=parseTags($("#set-tags").value); if(!u||okUrl(u))T.audio=u;
    save();renderTop();
    el.textContent="Saved ✓";setTimeout(function(){if(el.isConnected)el.textContent="Save";},1600);
  }
  else if(act==="model"){ state.model=el.dataset.v;save();renderDrops(); }
  else if(act==="rewrite"){ if(busy)return; Object.keys(T.gloss).forEach(function(k){T.gloss[k].v=0;}); T.lines={};T.lt={}; drop="";save();renderDrops();refresh();prepare(true); }
  else if(act==="prepare"){ errMsg="";prepare(true);renderProg(); }
  else if(act==="lopen"){ lopen=lopen===el.dataset.v?"":el.dataset.v;renderLayout(); }
  else if(act==="lsort"){ state.lsort=el.dataset.v;save();renderLayout(); }
  else if(act==="lrev"){ state.lrev=!state.lrev;save();renderLayout(); }
  else if(act==="lfilter"){ state.lf=el.dataset.v===""?null:+el.dataset.v;save();renderLayout(); }
  else if(act==="unit"){ span=null;state.unit=el.dataset.v;lineErr="";save();markHits();renderLine(); }
  else if(act==="span-clear"){ span=null;lineErr="";markHits();renderLine(); }
  else if(act==="hide"){ state.hid[el.dataset.v]=true;focus="";save();renderMain(); }
  else if(act==="show"){ state.hid[el.dataset.v]=false;save();renderMain(); }
  else if(act==="focus"){ focus=el.dataset.v;renderMain(); }
  else if(act==="unfocus"){ focus="";renderMain(); }
  else if(act==="zoom-loop"){
    var z=zoomPct(T),nx=ZOOMS.filter(function(p){return p>z+2;})[0]||ZOOMS[0];
    T.size=Math.round(baseSize(T)*nx/100);save();
    var sh=$("#sheet"); if(sh)sh.style.fontSize=T.size+"px";
    el.textContent=zoomPct(T)+"%";
  }
  else if(act==="remove"){ confirmAct=act;renderDrops(); }
  else if(act==="confirm-no"){ confirmAct="";renderDrops(); }
  else if(act==="remove-yes"){ if(busy)return; state.texts=state.texts.filter(function(x){return x.id!==T.id;});state.view="library";save();render(); }
  else if(act==="reveal"){ if(sel){sel.show=!sel.show;renderCard();} }
  else if(act==="status"){ setStatus(+el.dataset.v); }
  else if(act==="tour-go"){ tourGo(+el.dataset.i); }
  else if(act==="tour-exit"){ tour=-1;placeTour(); }
  else if(act==="step"){ step(+el.dataset.v); }
  else if(act==="line-step"){ var S=subj(); if(S&&S.lit)openLine(+el.dataset.v>0?S.ix[S.ix.length-1]+1:S.ix[0]-1); }
  else if(act==="line-ask"){ askSubj(); }
  else if(act==="ask-send"){ sendAsk(); }
  else if(act==="chip"){ var ckey=A.terms[+el.dataset.i].key,cn=+el.dataset.n,cl=+el.dataset.li,keepSpan=span; if(narrow()&&focus){focus="";renderMain();} select(ckey,cn,cl); if(keepSpan){span=keepSpan;markHits();renderLine();} }
  else if(act==="open-study"){ openStudy(); }
  else if(act==="study-mode"){ studyStart(el.dataset.v); }
  else if(act==="study-back"){ study.mode=null;renderLayout(); }
  else if(act==="study-flip"){ if(study){study.show=!study.show;renderLayout();} }
  else if(act==="study-mark"){ studyMark(+el.dataset.v); }
  else if(act==="study-step"){ studyStep(+el.dataset.v); }
  else if(act==="study-undo"){ studyUndo(); }
  else if(act==="study-scope"){ if(study){ if(el.dataset.v==="all")study.scope="all"; else if(study.scope==="all")study.scope=String(selLine!=null&&tlines[selLine]?tlines[selLine].bi:0); renderLayout(); } }
  else if(act==="study-verse"){ if(study){study.scope=String(el.dataset.v);renderLayout();} }
  else if(act==="say"){ sayTerm(); }
  else if(act==="pad-set"){ layoutOf(cur()).pad=el.dataset.v==="1";save();renderCard();renderLayout(); }
  else if(act==="scribe-term"){ span=null;state.unit="term";lineErr="";save();markHits(); if(!showView("line"))renderLine(); }
});
document.addEventListener("change",function(ev){
  var el=ev.target,T=cur(),act=el.dataset.act;
  if(act==="lay"){ layoutOf(T)[el.dataset.k]=el.checked;save();renderCard();renderLine(); if(el.dataset.k==="above")renderText(); }
  else if(act==="llay"){ lineLayOf(T)[el.dataset.k]=el.checked;save();renderLine();renderLayout(); }
  else if(act==="lcol"){ listLay().off[el.dataset.k]=!el.checked;save();renderLayout(); }
  else if(act==="ltr"){ T.ltr=el.checked;save();renderText();markHits();if(layoutOpen)renderLayout();if(drop==="more")renderDrops();prepareLt(); }
  else if(act==="set-view"){ swapSlots(el.dataset.slot,slotOf(el.value)); }
  else if(act==="helpers"){ T.helpers=el.checked;save();renderText(); }
  else if(act==="set-title"){ T.title=el.value.trim()||T.title;save();renderTop(); }
  else if(act==="set-sub"){ T.sub=el.value.trim();save();renderTop(); }
  else if(act==="set-tags"){ T.tags=parseTags(el.value);save(); }
  else if(act==="set-audio"){ var u=el.value.trim(); if(!u||okUrl(u)){T.audio=u;save();renderTop();} }
  else if(act==="set-lang"){
    if(busy){el.value=T.language;return;}
    var ns=scriptOf(el.value,T.text);
    T.language=el.value; T.gloss={};T.lines={};T.lt={};T.qa={}; if(ns!==T.lang){T.lang=ns;T.status={};T.notes={};}
    layoutOf(T);save();render();
  }
  else if(act==="set-sys"){
    /* switching is always allowed: a run of cards in flight finishes into the language it was asked in */
    setSys(el.value);
    if(state.sys!=="de")applySys();
    render();drop="more";renderDrops();applySys();
  }
  else if(act==="size-range"){ save(); var zb=$("#zoomb"); if(zb)zb.textContent=zoomPct(T)+"%"; }
  else if(act==="note"){ if(sel&&sel.key){ var v=el.value.trim(); if(v)T.notes[sel.key]=v; else delete T.notes[sel.key]; save(); } }
  else if(act==="file"&&el.files&&el.files[0]){
    if(blobs[T.id])URL.revokeObjectURL(blobs[T.id]);
    blobs[T.id]=URL.createObjectURL(el.files[0]);renderTop();
  }
  else if(act==="load-txt"&&el.files&&el.files[0]){
    var fr=new FileReader();
    fr.onload=function(){var box=$("#paste-text"); if(box)box.value=String(fr.result||"");};
    fr.readAsText(el.files[0]);
  }
});
document.addEventListener("input",function(ev){
  var el=ev.target,act=el.dataset?el.dataset.act:"";
  if(el.id==="ask-in"){ growAsk(el); return; }
  if(act==="size-range"){ var T=cur(); T.size=+el.value; var s=$("#sheet"); if(s)s.style.fontSize=T.size+"px"; }
  else if(act==="lq"){ lq=el.value; var b=$("#ltable"); if(b)b.innerHTML=termRows(); }
});
document.addEventListener("keydown",function(ev){
  var tg=ev.target,tn=tg&&tg.tagName||"",typing=/^(INPUT|TEXTAREA|SELECT)$/.test(tn),plain=!ev.metaKey&&!ev.ctrlKey&&!ev.altKey&&!ev.shiftKey;
  if(ev.key==="Escape"){
    if(tour>=0){tour=-1;placeTour();}
    else if(layoutOpen){closeWindow();}
    else if(focus){focus="";renderMain();}
    else if(drop){drop="";confirmAct="";renderDrops();}
    return;
  }
  if(ev.key==="Enter"&&tg.dataset&&tg.dataset.tagin){ ev.preventDefault(); addTags(tg.dataset.tagin); return; }
  /* Enter sends a question; Shift+Enter starts a new line in it */
  if(ev.key==="Enter"&&tg.id==="ask-in"){ if(ev.shiftKey)return; ev.preventDefault(); sendAsk(); return; }
  /* in the study window: space turns the card, left is study, right is known, up and down move */
  if(layoutOpen==="study"&&study&&study.mode&&!typing&&plain){
    if(ev.key===" "||ev.key==="Enter"){ev.preventDefault();study.show=!study.show;renderLayout();}
    else if(ev.key==="ArrowLeft"){ev.preventDefault();studyMark(1);}
    else if(ev.key==="ArrowRight"){ev.preventDefault();studyMark(2);}
    else if(ev.key==="ArrowUp"){ev.preventDefault();studyStep(-1);}
    else if(ev.key==="ArrowDown"){ev.preventDefault();studyStep(1);}
    else if(ev.key==="Backspace"||ev.key==="z"||ev.key==="u"){ev.preventDefault();studyUndo();}
    return;
  }
  /* in the text: up and down move through the terms, left is study, right is known */
  if(/^Arrow/.test(ev.key)&&A&&!layoutOpen&&!drop&&!typing&&plain){
    ev.preventDefault();
    if(ev.key==="ArrowDown")step(1);
    else if(ev.key==="ArrowUp")step(-1);
    else if(sel&&sel.key)setStatus(ev.key==="ArrowRight"?2:1,true);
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
  var r=t.closest('.mrow[draggable="true"]'),g=t.closest(".grab");
  if(r)dragging={kind:"part",k:r.dataset.k};
  else if(g){dragging={kind:"slot",k:g.dataset.dragSlot};var s=g.closest(".slot"); if(s&&ev.dataTransfer.setDragImage)ev.dataTransfer.setDragImage(s.querySelector(".cp-h"),10,10);}
  else return;
  ev.dataTransfer.setData("text/plain",dragging.kind+":"+dragging.k);ev.dataTransfer.effectAllowed="move";
});
function dropTarget(ev){
  if(!dragging||!ev.target.closest)return null;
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
  }else swapSlots(d.k,z.dataset.slot);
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
  else if(sel&&sel.key)setStatus(dx>0?2:1,true);
},{passive:true});
document.addEventListener("click",function(){ if(tour>=0)setTimeout(placeTour,30); });
window.addEventListener("resize",function(){ if(tour>=0)placeTour(); });
try{ window.matchMedia("(max-width:900px)").addEventListener("change",function(){ if(A){focus="";renderMain();if(tour>=0)placeTour();} }); }catch(e){}

load();render();applySys();
(async function(){
  for(var i=0;i<20&&!(window.claude&&window.claude.use);i++)await new Promise(function(r){setTimeout(r,250);});
  try{ if(window.claude&&window.claude.use)sampleFn=await window.claude.use("sample"); }catch(e){sampleFn=null;}
  sampleState=sampleFn?"ready":"none";
  if(A){renderCard();renderLine();renderProg();prepare();}
})();
