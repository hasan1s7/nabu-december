/* ---------- shared state of the views ---------- */
var VIEWS=[["text","Text","¶"],["card","Dictionary","◧"],["line","Scribe","≡"]];
var LCOLS=[["form","Term"],["tr","Transliteration"],["m","Translation"],["l","Lemma"],["pos","Tag"],["forms","Forms"],["f","Grammar note"],["count","Frequency"],["share","Share of text"],["line","First line"],["verse","Verse"],["state","State"]];
var ZOOMS=[75,100,125,150,175];
var NUM={};PARTS.forEach(function(p){if(p[2])NUM[p[2]]=p[0];});
var lopen="",libopen="",ltBusy=null,dragging=null,span=null,study=null,tableTab="terms",colsOpen=false,chatBusy=false,runId=0;
var ICON_STUDY='<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="2" y="4.5" width="9.5" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 2.5h7.5a1.5 1.5 0 0 1 1.5 1.5v6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
var ICON_PEN='<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2.5 13.5l.6-3L10.6 3a1.2 1.2 0 0 1 1.7 0l.7.7a1.2 1.2 0 0 1 0 1.7L5.5 12.9z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
function vname(v){var x=VIEWS.filter(function(y){return y[0]===v;})[0];return x?x[1]:v;}
function vlet(i){var s="";i++;while(i>0){i--;s=String.fromCharCode(65+i%26)+s;i=Math.floor(i/26);}return s;}
function slotOf(v){return ["L","C","R"].filter(function(k){return state.slots[k]===v;})[0];}
function shown(v){return !!document.querySelector('.slot[data-view="'+v+'"]');}
function narrow(){return window.matchMedia("(max-width:900px)").matches;}
function baseSize(T){return T.lang==="ar"?28:26;}
function zoomPct(T){var p=Math.round(T.size/baseSize(T)*100),near=ZOOMS.filter(function(z){return Math.abs(z-p)<=3;})[0];return near||p;}
function listLay(){
  var LY=state.listLay;
  if(!LY||!LY.v11){LY=state.listLay={v11:1,cols:LCOLS.map(function(c){return c[0];}),off:{tr:true,forms:true,f:true,share:true,line:true,verse:true}};}
  LCOLS.forEach(function(c){if(LY.cols.indexOf(c[0])<0)LY.cols.push(c[0]);});
  return LY;
}

/* ---------- text view ---------- */
function lineSig(l,T){return l.segs.filter(function(x){return x.w;}).map(function(x){return keyOf(x.s,T.lang);}).join(" ");}
function lineTr(T,l){var s=lineSig(l,T),R=T.lines[s];return (T.lt&&T.lt[s])||(R&&R.v===CARDV&&R.m)||"";}
function verseLines(b){var out=[];tlines.forEach(function(l,i){if(l.bi===b)out.push(i);});return out;}
/* what the Scribe is looking at: a highlighted span, one term, one line, or one verse */
function subj(){
  var T=cur(),nb=tlines.length?tlines[tlines.length-1].bi+1:0;
  function words(ix){var w=[];ix.forEach(function(i){tlines[i].segs.forEach(function(x){if(x.w)w.push({s:x.s,n:x.n,li:i,key:keyOf(x.s,T.lang)});});});return w;}
  if(span){
    var parts=[],ix=[],w=[];
    tlines.forEach(function(l,i){
      var on=false,buf="",pend="";
      l.segs.forEach(function(x){
        if(x.w&&x.n>=span.a&&x.n<=span.b){buf+=(on?pend:"")+x.s;pend="";on=true;w.push({s:x.s,n:x.n,li:i,key:keyOf(x.s,T.lang)});}
        else if(on)pend+=x.s;
      });
      if(on){parts.push(buf);ix.push(i);}
    });
    if(w.length)return {kind:"span",what:"passage",ix:ix,words:w,text:parts.join("\n"),sig:"S|"+w.map(function(x){return x.key;}).join(" "),
      label:"Selection · "+w.length+" terms · "+(ix.length>1?"lines "+(ix[0]+1)+"–"+(ix[ix.length-1]+1):"line "+(ix[0]+1)),lit:false};
  }
  if(state.unit==="term"){
    if(!sel||!sel.key||sel.li==null||!tlines[sel.li]||!A.byKey.has(sel.key))return null;
    var t=A.byKey.get(sel.key);
    return {kind:"term",what:"term",ix:[sel.li],words:words([sel.li]),text:t.form,ctx:tlines[sel.li].raw,sig:"T|"+sel.key+"|"+lineSig(tlines[sel.li],T),label:"Term · "+t.form+" · line "+(sel.li+1),lit:false};
  }
  if(selLine==null||!tlines[selLine])return null;
  if(state.unit==="verse"){
    var b=tlines[selLine].bi,vx=verseLines(b),a=vx[0],z=vx[vx.length-1];
    return {kind:"verse",what:"verse",ix:vx,words:words(vx),text:vx.map(function(i){return tlines[i].raw;}).join("\n"),sig:"V|"+vx.map(function(i){return lineSig(tlines[i],T);}).join("|"),
      label:"Verse "+vlet(b)+" of "+vlet(nb-1)+" · "+(a===z?"line "+(a+1):"lines "+(a+1)+"–"+(z+1)),lit:true};
  }
  return {kind:"line",what:"line",ix:[selLine],words:words([selLine]),text:tlines[selLine].raw,sig:lineSig(tlines[selLine],T),label:"Line "+(selLine+1)+" of "+tlines.length,lit:true};
}
function renderText(){
  var T=cur(),box=$("#sheet"),n=0,li=0,bi=0,gap=false,lastB=-1; if(!box)return;
  var above=layoutOf(T).above&&A.terms.some(function(t){var g=T.gloss[t.key];return g&&g.r;});
  box.className="sheet lang-"+T.lang+(above?" rd":"");
  box.dir=dirOf(T.lang); box.style.fontSize=T.size+"px";
  /* lines and verses come from the text as it was brought in: a new line is a line break, a new verse is an empty line */
  tlines=[];
  A.lines.forEach(function(l){
    if(l.type==="gap"||l.type==="label"){gap=true;return;}
    if(l.type!=="line")return;
    if(gap&&tlines.length)bi++;
    gap=false;l.bi=bi;tlines.push(l);
  });
  if(!A.terms.length){ box.innerHTML='<div class="note">No terms found when reading this as '+LANGS[T.lang]+'. Open settings and change the language, or replace the text.</div>'; return; }
  var S=$("#lineb")?subj():null,hit={}; if(S&&S.lit)S.ix.forEach(function(i){hit[i]=1;});
  box.innerHTML=A.lines.map(function(l){
    if(l.type==="gap")return '<div class="'+(A.hasBig&&l.n<2?"gap1":"gap2")+'"></div>';
    if(l.type==="label")return '<div class="label" dir="ltr">'+esc(l.text)+'</div>';
    if(l.type==="aux")return (T.helpers&&!l.att)?'<div class="line aux" dir="auto">'+esc(l.raw)+'</div>':'';
    var my=li++;
    var inner=l.segs.map(function(x){
      if(!x.w)return esc(x.s);
      var k=keyOf(x.s,T.lang),t=A.byKey.get(k),g=T.gloss[k],st=T.status[k]||0;
      var body=(above&&g&&g.r)?'<ruby>'+esc(x.s)+'<rt>'+esc(g.r)+'</rt></ruby>':esc(x.s);
      x.n=n;
      return '<button type="button" class="t st'+st+(sel&&sel.key===k?(sel.n===n?" hit":" same"):"")+(span&&n>=span.a&&n<=span.b?" insp":"")+'" data-i="'+(t.rank-1)+'" data-n="'+(n++)+'" data-li="'+my+'">'+body+'</button>';
    }).join("");
    var tr=T.ltr?lineTr(T,l):"";
    var help=(T.helpers&&l.help)?'<div class="help" dir="auto">'+l.help.map(esc).join("<br>")+'</div>':'';
    var vl=l.bi!==lastB?'<button type="button" class="vl" data-verse="'+l.bi+'" dir="ltr" aria-label="Verse '+vlet(l.bi)+'" title="Select this verse">'+vlet(l.bi)+'</button>':'';
    lastB=l.bi;
    return vl+'<div class="line'+(hit[my]?" lhit":"")+'" data-line-row="'+my+'">'+(tr?'<div class="ltr" dir="auto">'+esc(tr)+'</div>':'')+'<button type="button" class="ln" data-line="'+my+'" aria-label="Line '+(my+1)+'" title="Select this line">'+(my+1)+'</button>'+inner+help+'</div>';
  }).join("");
}
function paintSpan(a,b){
  document.querySelectorAll("#sheet .t").forEach(function(e){var n=+e.dataset.n;e.classList.toggle("insp",a!=null&&n>=a&&n<=b);});
}
function markHits(){
  document.querySelectorAll(".t.hit,.t.same").forEach(function(e){e.classList.remove("hit","same");});
  document.querySelectorAll(".line.lhit").forEach(function(e){e.classList.remove("lhit");});
  paintSpan(span?span.a:null,span?span.b:null);
  var S=$("#lineb")?subj():null;
  if(S&&S.lit)S.ix.forEach(function(i){var r=document.querySelector('[data-line-row="'+i+'"]'); if(r)r.classList.add("lhit");});
  if(!sel||!sel.key||!A.byKey.has(sel.key))return;
  var i=A.byKey.get(sel.key).rank-1;
  document.querySelectorAll('.t[data-i="'+i+'"]').forEach(function(e){e.classList.add(+e.dataset.n===sel.n?"hit":"same");});
}

/* ---------- three views in three places: left, centre, right ---------- */
function head(k,v){
  var pop=focus===k,T=cur();
  var pen=v==="text"?'data-act="edit-text" aria-label="Edit the text" title="Edit the text"':'data-act="open-layout" data-v="'+v+'" aria-label="Edit the layout of this view" title="Edit the layout of this view"';
  return '<span class="grab" draggable="true" data-drag-slot="'+k+'" title="Drag to another place" aria-hidden="true">⋮⋮</span>'+
    '<select class="vsw" data-act="set-view" data-slot="'+k+'" aria-label="View shown here">'+VIEWS.map(function(x){return '<option value="'+x[0]+'"'+(x[0]===v?" selected":"")+'>'+x[2]+' '+x[1]+'</option>';}).join("")+'</select>'+
    '<span class="tools">'+(v==="text"?'<button class="zl" id="zoomb" data-act="zoom-loop" aria-label="Text size" title="Text size: tap to step through">'+zoomPct(T)+'%</button>':'')+
    '<button class="ib" '+pen+'>'+ICON_PEN+'</button>'+
    '<button class="ib" data-act="'+(pop?"unfocus":"focus")+'" data-v="'+k+'" aria-label="'+(pop?"Back to its place":"Focus on this")+'" title="'+(pop?"Back to its place":"Focus: pop this out")+'">'+(pop?"×":"⤢")+'</button>'+
    (pop||k==="C"?'':'<button class="ib" data-act="hide" data-v="'+k+'" aria-label="Hide this view" title="Hide this view">'+{L:"‹",R:"›"}[k]+'</button>')+'</span>';
}
function shell(v){
  if(v==="text")return '<div class="text" id="text"><div class="sheet" id="sheet"></div></div>';
  var id={card:"card",line:"lineb"}[v],f={card:"cardf",line:"linef"}[v];
  return '<div class="vbody card" id="'+id+'"></div><div class="vfoot" id="'+f+'"></div>';
}
function slotHtml(k,nw){
  var v=state.slots[k],pop=focus===k;
  if(nw&&k==="R"&&!pop)return "";
  if(k!=="C"&&state.hid[k]&&!pop)
    return '<div class="rail '+{L:"l",R:"r"}[k]+'" data-slot="'+k+'"><button class="ib" data-act="show" data-v="'+k+'" aria-label="Show this view" title="Show this view">'+{L:"›",R:"‹"}[k]+'</button><span>'+vname(v)+'</span></div>';
  return '<section class="slot s-'+k+' v-'+v+(pop?" pop":"")+'" data-slot="'+k+'" data-view="'+v+'"><div class="cp-h">'+head(k,v)+'</div>'+shell(v)+'</section>';
}
function renderMain(){
  var main=$("#main"),old=$("#text"),keep=old?old.scrollTop:0,nw=narrow();
  main.innerHTML=slotHtml("L",nw)+'<div class="mid">'+slotHtml("C",nw)+'</div>'+slotHtml("R",nw)+
    (nw?'<div class="rail phone"><button class="btn sm" data-act="focus" data-v="R">'+vname(state.slots.R)+'</button></div>':'')+
    (focus?'<div class="veil" data-act="unfocus"></div>':'');
  renderText();renderCard();renderLine();renderProg();
  if($("#text"))$("#text").scrollTop=keep;
}
/* bring a view on screen; true when the whole screen was redrawn */
function showView(v){
  var k=slotOf(v);
  if(narrow()&&k==="R"){ if(focus!==k){focus=k;renderMain();return true;} return false; }
  if(k!=="C"&&state.hid[k]&&focus!==k){state.hid[k]=false;save();renderMain();return true;}
  return false;
}
function swapSlots(a,b){
  if(!a||!b||a===b)return;
  var t=state.slots[a];state.slots[a]=state.slots[b];state.slots[b]=t;
  if(focus)focus="";
  save();renderMain();
}

/* ---------- progress row: the bar and the way into study ---------- */
function needsCard(t){var g=cur().gloss[t.key];return !g||g.v!==CARDV;}
function renderProg(){
  var el=$("#prog"),T=cur();
  if(!A||!T){el.hidden=true;return;}
  el.hidden=false;
  var y=tallyOf(T,A);
  var st=sel&&sel.key&&A.byKey.has(sel.key)?A.byKey.get(sel.key):null,sst=st?(T.status[st.key]||0):2;
  var k=y.knownTok/A.total*100,l=y.learnTok/A.total*100,p=0;
  if(st&&sst!==2){p=st.count/A.total*100; if(sst===1)l=Math.max(0,l-p);}
  var need=A.terms.filter(needsCard).length,kr=Math.round(k),inside=k>=14;
  var h='<div class="hbar" role="img" aria-label="'+kr+' percent of the text known"><i class="p2" style="width:'+k.toFixed(2)+'%">'+(inside?'<b>'+kr+'% known</b>':'')+'</i>'+(inside?'':'<b class="out">'+kr+'% known</b>')+
    '<i class="pp" style="width:'+p.toFixed(2)+'%'+(p?'':';border:0')+'"></i><i class="p1" style="width:'+l.toFixed(2)+'%"></i></div>';
  h+='<button class="ib lst" data-act="open-study" aria-label="Study" title="Study: sort, study or revise the terms">'+ICON_STUDY+'</button>';
  var s2="";
  if(busy)s2='Writing cards, '+busy.done+' of '+busy.total;
  else if(ltBusy)s2='Translating lines, '+ltBusy.done+' of '+ltBusy.total;
  else if(errMsg)s2='<span class="err">'+esc(errMsg)+'</span> '+(need&&sampleState==="ready"?'<button class="btn sm" data-act="prepare">Try again</button>':'');
  else if(need&&sampleState==="ready")s2='<button class="btn sm" data-act="prepare">Write '+need+' cards</button>';
  else if(need&&sampleState==="none")s2='Cards need Claude: open this page on claude.ai while signed in.';
  if(s2)h+='<span class="pstat">'+s2+'</span>';
  el.innerHTML=h;
}

/* ---------- Dictionary view: the card ---------- */
function sOpts(){return state.model==="default"?{modelTier:"default"}:{model:"claude-sonnet-5-5",modelTier:"default"};}
function row(dt,dd){return '<dl class="subs"><dt>'+dt+'</dt><dd>'+dd+'</dd></dl>';}
function orderOf(L){
  if(!L.order)L.order=SIDEKEYS.slice();
  L.order=L.order.filter(function(k){return SIDEKEYS.indexOf(k)>=0;});
  SIDEKEYS.forEach(function(k){if(L.order.indexOf(k)<0)L.order.push(k);});
  return L.order;
}
function padHtml(st,on,act){
  var dis=on?'':' disabled',a=act||"status",s=act?"study-step":"step";
  return '<div class="pad"><button class="btn v1" data-act="'+a+'" data-v="1" aria-pressed="'+(on&&st===1)+'"'+dis+'>'+(on&&st===1?"← Study ✓":"← Study")+'</button>'+
    '<span class="ud"><button class="btn" data-act="'+s+'" data-v="-1" aria-label="Previous term" title="Previous term">↑</button><button class="btn" data-act="'+s+'" data-v="1" aria-label="Next term" title="Next term">↓</button></span>'+
    '<button class="btn v2" data-act="'+a+'" data-v="2" aria-pressed="'+(on&&st===2)+'"'+dis+'>'+(on&&st===2?"Known ✓ →":"Known →")+'</button></div>';
}
function lemHtml(T,g){
  var dir=dirOf(T.lang);
  return (g.l?'<b class="lang-'+T.lang+'" dir="'+dir+'">'+esc(g.l)+'</b>':'')+(g.pos?'<span class="d-tag">'+esc(g.pos)+'</span>':'');
}
function dictSimple(T,g){ var x=lemHtml(T,g); return x?'<div class="dict"><div class="d-head">'+x+'</div></div>':""; }
function formsHtml(T,g){
  var dir=dirOf(T.lang),forms=(g.d||[]).filter(function(x){return x&&x.v;}),fr="";
  if(g.root)fr+='<div>'+esc(g.root)+(g.rm?' · '+esc(g.rm):'')+'</div>';
  if(forms.length)fr+='<div class="d-parts">'+forms.map(function(x){return '<span class="d-p"><small>'+esc(x.k)+'</small><span dir="'+dir+'">'+esc(x.v)+'</span></span>';}).join("")+'</div>';
  return fr;
}
/* sound: the term exactly as it appears in the text. Until recorded audio exists, the device's own voice reads it. */
var ICON_SAY='<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2.5 6.2h2.3L8 3.5v9L4.8 9.8H2.5z" fill="currentColor"/><path d="M10.3 5.6a3.4 3.4 0 0 1 0 4.8M12.2 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
var SPEAK={Italian:"it-IT",French:"fr-FR",German:"de-DE",Spanish:"es-ES",Portuguese:"pt-PT",English:"en-GB",Arabic:"ar-SA",Chinese:"zh-CN",Russian:"ru-RU",Japanese:"ja-JP",Korean:"ko-KR",Dutch:"nl-NL",Greek:"el-GR",Turkish:"tr-TR"};
function canSay(){ try{return "speechSynthesis" in window&&typeof SpeechSynthesisUtterance==="function";}catch(e){return false;} }
function sayTerm(){
  if(!sel||!sel.key||!A||!canSay())return;
  var T=cur(),t=A.byKey.get(sel.key); if(!t)return;
  try{
    var u=new SpeechSynthesisUtterance(t.form),code=SPEAK[T.language]||(T.lang==="ar"?"ar-SA":T.lang==="zh"?"zh-CN":"");
    if(code)u.lang=code;
    u.rate=.85;window.speechSynthesis.cancel();window.speechSynthesis.speak(u);
  }catch(e){}
}
function sayBtn(preview){
  var ok=canSay();
  return '<button class="ib say" '+(preview?'disabled':'data-act="say"')+(ok||preview?'':' disabled')+' aria-label="Hear the term as it appears" title="'+(ok?"Hear the term as it appears (your device’s voice for now)":"Sound comes later: the term as it appears")+'">'+ICON_SAY+'</button>';
}
/* The card keeps to what a table can fill: the term, its sound, its lemma, its translation, its forms and its pieces.
   Three parts have a fixed place around the term: the sound icon to its right, the lemma under it, the translation at the far right.
   The longer explanation (the grammar in a phrase, the context) is the Scribe's. */
var EMB={sound:1,meaning:1,lemma:1};
function cardParts(T,L,t,g,o){
  var dir=dirOf(T.lang),P=[],S=L.sides,H={},late=0;
  function emb(k,html,cls,tag){
    if(!html||S[k]==="off")return "";
    var bk=S[k]==="back";
    if(bk&&!o.preview){late++; if(!o.show)return "";}
    return '<'+tag+' class="'+cls+(bk&&o.preview?' late':'')+'">'+(o.preview?'<i class="num">'+NUM[k]+'</i>':'')+html+'</'+tag+'>';
  }
  var say=emb("sound",sayBtn(o.preview),"c-say","span"),
      lem=g?emb("lemma",lemHtml(T,g),"c-lem","div"):"",
      tr=g?emb("meaning",esc(g.m||""),"c-tr c-m","div"):"";
  P.push([1,'<div class="c-top"><div class="c-main"><div class="c-line"><div class="c-form lang-'+T.lang+'" dir="'+dir+'">'+esc(t.form)+'</div>'+say+'</div>'+lem+'</div>'+tr+'</div>',"front"]);
  if(g&&g.r)H.tr='<div class="c-read">'+esc(g.r)+(g.h?' · '+esc(g.h):'')+'</div>';
  H.image='<div class="ph">image, later</div>';
  if(g){
    var fr=formsHtml(T,g); if(fr)H.root=row("Forms",fr);
    /* grammar is the breakdown alone: each piece carries its own text. A form that cannot be split is one piece. */
    var pcs=(g.p&&g.p.length)?g.p:((g.f||g.n)?[{s:t.form,m:g.f||g.n}]:[]);
    if(pcs.length)H.form=row("Grammar",'<ul class="pieces">'+pcs.map(function(x){return '<li><b dir="'+dir+'">'+esc(x.s)+'</b>'+esc(x.m)+'</li>';}).join("")+'</ul>');
  }
  H.note='<input class="note-in" type="text" '+(o.preview?'disabled':'id="note-in" data-act="note"')+' value="'+esc(o.preview?"":(T.notes[t.key]||""))+'" placeholder="My note: a correction or a reminder">';
  orderOf(L).forEach(function(k){ if(!EMB[k]&&S[k]!=="off"&&H[k])P.push([NUM[k],H[k],S[k]]); });
  if(!g)P.push([5,'<div class="small">'+(busy?"Its card is being written…":sampleState==="pending"?"Connecting to Claude…":sampleState==="ready"?"Asking Claude…":"Cards need Claude, which is not available in this view.")+'</div>',"front"]);
  if(L.pad!==false)P.push([9,padHtml(T.status[t.key]||0,!o.preview),"fix"]);
  P.late=late;
  return P;
}
function sideOf(P,s){return P.filter(function(p){return p[2]===s;});}
function flow(a,num){
  return a.map(function(p){return num?'<div class="pv"><i class="num">'+p[0]+'</i><div>'+p[1]+'</div></div>':p[1];}).join("");
}
function renderCard(){
  var el=$("#card"),ft=$("#cardf"),T=cur(); if(!el)return;
  var L=layoutOf(T);
  if(!sel||!sel.key||!A.byKey.has(sel.key)){
    el.innerHTML='<div class="empty"><b>Tap a term you do not know.</b><p>Its card opens here. Tap the term again for the second view.</p></div>';
    ft.innerHTML=L.pad!==false?padHtml(0,false):"";ft.hidden=L.pad===false;return;
  }
  var t=A.byKey.get(sel.key),g=T.gloss[t.key];
  var P=cardParts(T,L,t,g,{show:sel.show}),bk=sideOf(P,"back"),nb=bk.length+P.late;
  el.innerHTML=flow(sideOf(P,"front"))+
    (nb?(sel.show?'<div class="rev">'+flow(bk)+'<button class="link" data-act="reveal">Hide the second view</button></div>':'<button class="btn wide" data-act="reveal">Second view · '+nb+' more</button>'):'')+
    (g&&(g.f||g.c)?'<button class="link more-s" data-act="scribe-term">Grammar and context in the Scribe ›</button>':'');
  var fx=flow(sideOf(P,"fix")); ft.innerHTML=fx;ft.hidden=!fx;
}

/* ---------- Scribe view: analyse a term, a line, a verse or a selection, and ask about it ---------- */
function subjRes(T,S){var R=S?T.lines[S.sig]:null;return R&&R.v===CARDV?R:null;}
/* for a term, the longer explanation written with its card (the grammar in a phrase, the context) lives here, not on the card */
function cardRes(T,S){ if(!S||S.kind!=="term"||!sel)return null; var g=T.gloss[sel.key]; return g&&(g.f||g.c)?{m:g.m||"",s:g.f||"",i:g.c||"",card:true}:null; }
function growAsk(b){ if(!b)return; b.style.height="auto"; b.style.height=Math.min(b.scrollHeight+2,150)+"px"; }
function lineParts(T,S,R,LL,o){
  var L=layoutOf(T),dir=dirOf(T.lang),P=[],help=[],byLine={};
  S.words.forEach(function(w){(byLine[w.li]=byLine[w.li]||[]).push(w);});
  if(LL.chips)P.push([1,Object.keys(byLine).map(function(i){
    return '<div class="chips" dir="'+dir+'">'+byLine[i].map(function(w){
      var t=A.byKey.get(w.key),g=T.gloss[w.key],st=T.status[w.key]||0,me=S.kind==="term"&&sel&&w.n===sel.n;
      return '<button class="chip st'+st+' lang-'+T.lang+(me?" me":"")+'" '+(o.preview?'disabled':'data-act="chip" data-i="'+(t.rank-1)+'" data-n="'+w.n+'" data-li="'+w.li+'"')+'>'+esc(w.s)+(L.sides.tr!=="off"&&g&&g.r?'<small>'+esc(g.r)+'</small>':'')+'</button>';
    }).join("")+'</div>';
  }).join("")]);
  if(R){
    if(LL.m)P.push([2,row("Translation",'<span class="l-m">'+esc(R.m)+'</span>')]);
    if(LL.s&&R.s)P.push([3,row("Grammar",esc(R.s))]);
    if(LL.i&&R.i)P.push([4,row(R.card?"Context":"Interpretation",esc(R.i))]);
  }
  S.ix.forEach(function(i){if(tlines[i].help)help=help.concat(tlines[i].help);});
  if(LL.help&&help.length)P.push([5,row("From the text",'<div class="c-help" dir="auto">'+help.map(esc).join("<br>")+'</div>')]);
  return P;
}
function renderLine(){
  var b=$("#lineb"),ft=$("#linef"); if(!b)return;
  var T=cur(),LL=lineLayOf(T),S=subj(),u=state.unit,old=$("#ask-in"),draft=old?old.value:"",hadFocus=old&&document.activeElement===old;
  var top='<div class="urow"><span class="duo">'+[["term","Term"],["line","Line"],["verse","Verse"]].map(function(x){return '<button data-act="unit" data-v="'+x[0]+'" aria-pressed="'+(!span&&u===x[0])+'">'+x[1]+'</button>';}).join("")+'</span>'+
    (span?'<button class="tag fl1" data-act="span-clear" title="Clear the selection">Selection ×</button>':'')+'</div>';
  var ask='<div class="askrow"><textarea id="ask-in" rows="1" data-ask="1" placeholder="Ask anything about this" aria-label="Your question"'+(S&&sampleState==="ready"?'':' disabled')+'></textarea><button class="btn primary" data-act="ask-send"'+(S&&sampleState==="ready"&&!chatBusy?'':' disabled')+'>Ask</button></div>';
  if(!S){
    b.innerHTML=top+'<div class="empty"><b>Tap a term, a line number or a verse letter.</b><p>The Scribe analyses it: translation, grammar and what it means. You can also drag across several terms to select a passage, then ask anything about it.</p></div>';
    ft.innerHTML=ask;var b0=$("#ask-in");if(b0){b0.value=draft;growAsk(b0);}return;
  }
  var R=subjRes(T,S),Rc=R||cardRes(T,S),qa=(T.qa&&T.qa[S.sig])||[];
  var h=top+'<div class="small">'+esc(S.label)+'</div>'+lineParts(T,S,Rc,LL,{}).map(function(p){return p[1];}).join("")+(Rc&&!R?'<div class="small">From its card. Analyse goes further, in its line.</div>':'');
  if(!R){
    if(lineErr)h+='<div class="err">'+esc(lineErr)+'</div><button class="btn wide" data-act="line-ask">Ask Claude again</button>';
    else if(lineBusy)h+='<div class="small">Analysing…</div>';
    else if(sampleState==="ready")h+='<button class="btn wide" data-act="line-ask">Analyse</button>';
    else if(Rc)h+="";
    else h+='<div class="small">The Scribe needs Claude, which is not available in this view.</div>';
  }
  if(qa.length||chatBusy)h+='<div class="chat">'+qa.map(function(x){return '<div class="q">'+esc(x.q)+'</div><div class="a">'+esc(x.a)+'</div>';}).join("")+(chatBusy?'<div class="small">Thinking…</div>':'')+'</div>';
  if(lineErr&&R)h+='<div class="err">'+esc(lineErr)+'</div>';
  b.innerHTML=h;
  var nav="";
  if(S.kind==="line"||S.kind==="verse"){
    var a=S.ix[0],z=S.ix[S.ix.length-1],vs=S.kind==="verse";
    nav='<div class="nav2"><button class="btn" data-act="line-step" data-v="-1"'+(a>0?'':' disabled')+'>'+(vs?"‹ Verse before":"‹ Line before")+'</button><button class="btn" data-act="line-step" data-v="1"'+(z<tlines.length-1?'':' disabled')+'>'+(vs?"Next verse ›":"Next line ›")+'</button></div>';
  }
  ft.innerHTML=ask+nav;
  var box=$("#ask-in"); if(box){box.value=draft; growAsk(box); if(hadFocus)box.focus();}
  if(qa.length||chatBusy)b.scrollTop=b.scrollHeight;
}
function refresh(){renderText();renderCard();renderLine();renderProg();}
function afterCards(){refresh();if(layoutOpen&&layoutOpen!=="study")renderLayout();}

/* ---------- windows over the screen: layouts, the tables, study ---------- */
function previewTerm(T){
  if(!A)return null;
  if(sel&&sel.key&&T.gloss[sel.key]&&A.byKey.has(sel.key))return A.byKey.get(sel.key);
  var best=null,score=-1;
  A.terms.forEach(function(t){var g=T.gloss[t.key]; if(!g)return; var s=(g.r?1:0)+(g.l?1:0)+(g.root?1:0)+(g.f?1:0)+(g.c?1:0)+(g.p&&g.p.length?2:0)+(g.d&&g.d.length?1:0); if(s>score){score=s;best=t;}});
  return best||A.terms[0]||null;
}
function pv(a){return a.map(function(p){return '<div class="pv"><i class="num">'+p[0]+'</i><div>'+p[1]+'</div></div>';}).join("");}
function nameOf(k){return PARTS.filter(function(p){return p[2]===k;})[0];}
function cardLayoutBody(T){
  var L=layoutOf(T),t=previewTerm(T),g=t&&T.gloss[t.key],ord=orderOf(L);
  var gp=g||{r:"transliteration",m:"translation",l:"headword",pos:"noun (m)",d:[{k:"sing.",v:"…"},{k:"pl.",v:"…"}],root:"",rm:"",f:"what this exact form is",c:"how it works in its line, and what it means there",p:[{s:"stem-",m:"stem of the headword"},{s:"-ending",m:"what the ending marks"}]};
  var P=t?cardParts(T,L,t,gp,{preview:true}):[],has={};
  P.forEach(function(p){has[p[0]]=1;});
  has[NUM.sound]=1;has[NUM.meaning]=!!gp.m;has[NUM.lemma]=!!(gp.l||gp.pos);
  var PLACE={meaning:"(right of the term)",lemma:"(under the term)",sound:"(beside the term)"};
  var zones=ZONES.map(function(z){
    var keys=ord.filter(function(k){return L.sides[k]===z[0];});
    var rows=(z[0]==="front"?'<div class="mrow"><i class="num">1</i><span class="ml">Term</span><span class="always">always first</span></div>':'')+
      keys.map(function(k,i){
        var p=nameOf(k);
        return '<div class="mrow" draggable="true" data-k="'+k+'"><i class="num">'+p[0]+'</i><span class="grip" aria-hidden="true">⋮⋮</span><span class="ml">'+p[1]+(z[0]!=="off"&&!has[p[0]]?' <em>(this term has none)</em>':z[0]!=="off"&&PLACE[k]?' <em>'+PLACE[k]+'</em>':'')+'</span>'+
          '<span class="mv"><button data-act="part-nudge" data-k="'+k+'" data-v="-1" aria-label="Move up"'+(i?'':' disabled')+'>↑</button><button data-act="part-nudge" data-k="'+k+'" data-v="1" aria-label="Move down"'+(i<keys.length-1?'':' disabled')+'>↓</button></span>'+
          '<span class="seg3" role="group">'+[["front","1st"],["back","2nd"],["off","Hide"]].map(function(o){return '<button data-act="side" data-k="'+k+'" data-v="'+o[0]+'" aria-pressed="'+(L.sides[k]===o[0])+'">'+o[1]+'</button>';}).join("")+'</span></div>';
      }).join("");
    return '<div class="zone z-'+z[0]+'" data-zone="'+z[0]+'"><div class="zh"><b>'+z[1]+'</b><span class="small">'+z[2]+'</span></div>'+(rows||'<div class="small">Drag a part here.</div>')+'</div>';
  }).join("");
  var bk=sideOf(P,"back");
  return '<div class="msel"><div class="small">Drag a part to reorder it or to move it to another view. The arrows and 1st · 2nd · Hide do the same. The numbers match the preview.</div>'+zones+
    '<div class="mrow'+(L.pad===false?' off':'')+'"><i class="num">9</i><span class="ml">Your call <em>(fixed at the bottom)</em></span><span class="seg3" role="group"><button data-act="pad-set" data-v="1" aria-pressed="'+(L.pad!==false)+'">Show</button><button data-act="pad-set" data-v="0" aria-pressed="'+(L.pad===false)+'">Hide</button></span></div>'+
    '<div class="small">Only the term itself cannot be hidden: without it there is no card. With Your call hidden, the arrow keys and swipes still mark a term.</div></div>'+
    '<div class="mprev"><div class="small">'+(g?'Preview':'Preview (no card written yet, placeholders shown)')+'</div><div class="pvcard">'+
    '<div class="pvdiv z-front">First view · first tap</div>'+flow(sideOf(P,"front"),true)+
    (bk.length?'<div class="pvdiv z-back">Second view · second tap</div>'+flow(bk,true):'')+
    (L.pad!==false?'<div class="pvdiv">Fixed at the bottom</div>'+flow(sideOf(P,"fix"),true):'')+'</div></div>';
}
function lineLayoutBody(T){
  var LL=lineLayOf(T),S=subj(),R=null;
  if(S)R=subjRes(T,S); else if(tlines.length){var keep=[selLine,state.unit,span];selLine=0;state.unit="line";span=null;S=subj();selLine=keep[0];state.unit=keep[1];span=keep[2];}
  var Rp=R||{m:"What it says, in plain words.",s:"How it is built: which word does what.",i:"What it means beyond its literal words."};
  var P=S?lineParts(T,S,Rp,LL,{preview:true}):[],has={};
  P.forEach(function(p){has[p[0]]=1;});
  var rows=LPARTS.map(function(p){
    var on=LL[p[2]];
    return '<label class="mrow'+(on?'':' off')+'"><i class="num">'+p[0]+'</i><input type="checkbox" data-act="llay" data-k="'+p[2]+'"'+(on?' checked':'')+'><span class="ml">'+p[1]+(on&&!has[p[0]]?' <em>(none here)</em>':'')+'</span></label>';
  }).join("");
  return '<div class="msel"><div class="small">Choose what an analysis in the Scribe shows. The numbers match the preview.</div>'+rows+
    '<label class="ck" style="margin-top:8px"><input type="checkbox" data-act="ltr"'+(T.ltr?' checked':'')+'>Translation above the lines, in the text</label></div>'+
    '<div class="mprev"><div class="small">'+(R?'Preview':'Preview (not analysed yet, placeholders shown)')+'</div><div class="pvcard">'+pv(P)+'</div></div>';
}
/* the tables behind a text: every term with its card fields, and every line */
function termRows(){
  var T=cur(),U=A.terms.length,s=state.lsort,list=A.terms.slice(),q=lq.trim().toLowerCase(),lf=state.lf,LY=listLay();
  var cols=LY.cols.filter(function(c){return c==="form"||!LY.off[c];});
  if(s==="read")list.sort(function(a,b){return a.first-b.first;});
  else if(s==="az")list.sort(function(a,b){return a.form.localeCompare(b.form);});
  else if(s==="state")list.sort(function(a,b){return (T.status[a.key]||0)-(T.status[b.key]||0)||a.rank-b.rank;});
  if(state.lrev)list.reverse();
  if(lf!=null)list=list.filter(function(t){return (T.status[t.key]||0)===lf;});
  if(q)list=list.filter(function(t){var g=T.gloss[t.key]||{};return (t.form+" "+(g.r||"")+" "+(g.m||"")+" "+(g.l||"")).toLowerCase().indexOf(q)>=0;});
  if(!list.length)return '<div class="small" style="padding:10px 6px">No terms match.</div>';
  var firstLine={};tlines.forEach(function(l,i){l.segs.forEach(function(x){if(x.w){var k=keyOf(x.s,T.lang);if(firstLine[k]==null)firstLine[k]=i;}});});
  var h='<table><tr>'+cols.map(function(c){return '<th>'+LCOLS.filter(function(x){return x[0]===c;})[0][1]+'</th>';}).join("")+'</tr>';
  list.forEach(function(t){
    var g=T.gloss[t.key]||{},st=T.status[t.key]||0,fl=firstLine[t.key];
    h+='<tr class="jump'+(sel&&sel.key===t.key?" cur":"")+'" data-i="'+(t.rank-1)+'">'+cols.map(function(c){
      if(c==="form")return '<td class="f lang-'+T.lang+'">'+esc(t.form)+'</td>';
      if(c==="tr")return '<td class="r">'+esc(g.r||"")+'</td>';
      if(c==="m")return '<td class="r">'+esc(g.m||"")+'</td>';
      if(c==="l")return '<td class="r">'+esc(g.l||"")+'</td>';
      if(c==="pos")return '<td class="r">'+esc(g.pos||"")+'</td>';
      if(c==="forms")return '<td class="r">'+esc((g.root?g.root+" · ":"")+(g.d||[]).map(function(x){return x.v;}).join(", "))+'</td>';
      if(c==="f")return '<td class="r">'+esc(g.f||"")+'</td>';
      if(c==="count")return '<td class="n">'+t.count+'×</td>';
      if(c==="share")return '<td class="n">'+(t.count/A.total*100).toFixed(1)+'%</td>';
      if(c==="line")return '<td class="n">'+(fl!=null?fl+1:"")+'</td>';
      if(c==="verse")return '<td class="n">'+(fl!=null?vlet(tlines[fl].bi):"")+'</td>';
      return '<td class="r"><span class="dot d'+st+'"></span> '+STATES[st]+'</td>';
    }).join("")+'</tr>';
  });
  return h+'</table>';
}
function lineRows(){
  var T=cur();
  return '<table><tr><th>Line</th><th>Verse</th><th>Text</th><th>Translation</th><th>Analysed</th></tr>'+tlines.map(function(l,i){
    var R=T.lines[lineSig(l,T)];
    return '<tr class="lrow" data-line="'+i+'"><td class="n">'+(i+1)+'</td><td class="n">'+vlet(l.bi)+'</td><td class="f lang-'+T.lang+'" dir="'+dirOf(T.lang)+'">'+esc(l.raw)+'</td><td class="r">'+esc(lineTr(T,l))+'</td><td class="n">'+(R&&R.v===CARDV?"✓":"")+'</td></tr>';
  }).join("")+'</table>';
}
function tableBody(T){
  var s=state.lsort,lf=state.lf,rv=!!state.lrev,y=tallyOf(T,A),cnt=[y.unsorted,y.learn,y.known],LY=listLay();
  var tabs='<span class="duo"><button data-act="table-tab" data-v="terms" aria-pressed="'+(tableTab==="terms")+'">Terms · '+A.terms.length+'</button><button data-act="table-tab" data-v="lines" aria-pressed="'+(tableTab==="lines")+'">Lines · '+tlines.length+'</button></span>';
  if(tableTab==="lines")return '<div class="tbl"><div class="lctl">'+tabs+'<div class="small">Every line as it was brought in, with its verse, its translation when one was written, and whether it was analysed. Tap a row to open that line.</div></div><div class="freq wide" id="ltable">'+lineRows()+'</div></div>';
  var sname=LSORTS.filter(function(x){return x[0]===s;})[0][1];
  var dirLabel={freq:rv?"rarest first":"most frequent first",read:rv?"last to first":"first to last",az:rv?"Z to A":"A to Z",state:rv?"known first":"unsorted first"}[s];
  var h='<div class="tbl"><div class="lctl">'+tabs+'<div class="lsum">'+
    '<button class="lbtn" data-act="lopen" data-v="filter" aria-expanded="'+(lopen==="filter")+'"><span class="small">Filter</span><span class="tag fl'+(lf==null?"a":lf)+'">'+(lf==null?"All · "+A.terms.length:STATES[lf]+" · "+cnt[lf])+'</span></button>'+
    '<button class="lbtn" data-act="lopen" data-v="sort" aria-expanded="'+(lopen==="sort")+'"><span class="small">Sort</span><span class="tag">'+sname+' '+(rv?"↑":"↓")+'</span><span class="small">'+dirLabel+'</span></button>'+
    '<button class="lbtn" data-act="lopen" data-v="cols" aria-expanded="'+(lopen==="cols")+'"><span class="small">Columns</span><span class="tag">'+LY.cols.filter(function(c){return c==="form"||!LY.off[c];}).length+' of '+LCOLS.length+'</span></button></div>';
  if(lopen==="filter")h+='<div class="sorts"><button class="tag fla" data-act="lfilter" data-v="" aria-pressed="'+(lf==null)+'">All · '+A.terms.length+'</button>'+
    [0,1,2].map(function(v){return '<button class="tag fl'+v+'" data-act="lfilter" data-v="'+v+'" aria-pressed="'+(lf===v)+'">'+STATES[v]+' · '+cnt[v]+'</button>';}).join("")+'</div>';
  if(lopen==="sort")h+='<div class="sorts">'+LSORTS.map(function(x){return '<button class="tag" data-act="lsort" data-v="'+x[0]+'" aria-pressed="'+(s===x[0])+'">'+x[1]+'</button>';}).join("")+
    '<button class="tag" data-act="lrev" aria-pressed="'+rv+'" aria-label="Flip the order" title="Flip the order">'+(rv?"↑":"↓")+' Flip</button></div>';
  if(lopen==="cols")h+='<div class="sorts cols">'+LY.cols.map(function(c,i){
    var nm=LCOLS.filter(function(x){return x[0]===c;})[0][1],on=c==="form"||!LY.off[c];
    return '<span class="colp'+(on?'':' off')+'"><label><input type="checkbox" data-act="lcol" data-k="'+c+'"'+(on?' checked':'')+(c==="form"?' disabled':'')+'>'+nm+'</label><span class="mv"><button data-act="col-nudge" data-k="'+c+'" data-v="-1" aria-label="Move left"'+(i?'':' disabled')+'>←</button><button data-act="col-nudge" data-k="'+c+'" data-v="1" aria-label="Move right"'+(i<LY.cols.length-1?'':' disabled')+'>→</button></span></span>';
  }).join("")+'</div>';
  h+='<input class="lq" id="lq" type="search" data-act="lq" value="'+esc(lq)+'" placeholder="Find a term or a translation" aria-label="Find in the table"></div><div class="freq wide" id="ltable">'+termRows()+'</div></div>';
  return h;
}
/* study: flashcards for sorting, studying or revising the terms of this text */
function studyQueue(mode,scope){
  var T=cur(),seen={},out=[];
  tlines.forEach(function(l){
    if(scope!=="all"&&l.bi!==+scope)return;
    l.segs.forEach(function(x){
      if(!x.w)return;
      var k=keyOf(x.s,T.lang); if(seen[k])return; seen[k]=1;
      var st=T.status[k]||0;
      if(mode==="sort"?st===0:mode==="study"?st===1:st>0)out.push(k);
    });
  });
  return out;
}
var SMODES=[["sort","Sort","Go through the unsorted terms"],["study","Study","The terms you marked Study"],["revise","Revise","Known and Study together"]];
function firstLineOf(key,scope){
  var T=cur(),out=-1;
  tlines.some(function(l,i){
    if(scope!=="all"&&l.bi!==+scope)return false;
    if(l.segs.some(function(x){return x.w&&keyOf(x.s,T.lang)===key;})){out=i;return true;}
    return false;
  });
  return out;
}
function lineMarked(T,l,key){ return l.segs.map(function(x){return x.w&&keyOf(x.s,T.lang)===key?'<mark>'+esc(x.s)+'</mark>':esc(x.s);}).join(""); }
function studyBody(T){
  var nb=tlines.length?tlines[tlines.length-1].bi+1:0,isV=study.scope!=="all",dir=dirOf(T.lang);
  if(!study.mode){
    var sc='<div class="srow"><span class="duo"><button data-act="study-scope" data-v="all" aria-pressed="'+!isV+'">Full text</button><button data-act="study-scope" data-v="verse" aria-pressed="'+isV+'"'+(nb>1?'':' disabled')+'>Verse</button></span></div>';
    if(isV){
      sc+='<div class="vlist" role="listbox" aria-label="Choose a verse">';
      for(var b=0;b<nb;b++){
        var vx=verseLines(b);
        sc+='<button class="vopt" role="option" data-act="study-verse" data-v="'+b+'" aria-selected="'+(String(study.scope)===String(b))+'"><b>'+vlet(b)+'</b><span class="vsnip lang-'+T.lang+'" dir="'+dir+'">'+esc(tlines[vx[0]].raw)+'</span><span class="small">'+(vx.length>1?'lines '+(vx[0]+1)+'–'+(vx[vx.length-1]+1):'line '+(vx[0]+1))+'</span></button>';
      }
      sc+='</div>';
    }
    return '<div class="sbody">'+sc+
      SMODES.map(function(m){var n=studyQueue(m[0],study.scope).length;return '<button class="sopt" data-act="study-mode" data-v="'+m[0]+'"'+(n?'':' disabled')+'><b>'+m[1]+'</b><span class="small">'+m[2]+'</span><span class="tag">'+n+'</span></button>';}).join("")+
      '<div class="small">Terms come in the order they appear in the text. Tap a card to turn it, then say Study or Known.</div></div>';
  }
  var q=study.q,n=q.length,mn=SMODES.filter(function(m){return m[0]===study.mode;})[0][1];
  var top='<div class="srow"><b>'+mn+'</b><span class="small">'+(isV?"Verse "+vlet(+study.scope):"Full text")+'</span><span class="small">'+(study.i<n?(study.i+1)+' of '+n:n+' of '+n)+'</span>'+
    '<button class="btn undo" data-act="study-undo"'+(study.hist.length?'':' disabled')+' title="Back to the last card, and take its mark off">↶ Undo</button><button class="link" data-act="study-back">Change</button></div>';
  if(study.i>=n){
    return '<div class="sbody">'+top+'<div class="fcard done"><b>Done.</b><p>Known: '+study.k+' · Study: '+study.s+'</p></div></div><div class="vfoot"><div class="nav2"><button class="btn" data-act="study-back">Choose again</button><button class="btn primary" data-act="layout-close">Close</button></div></div>';
  }
  var key=q[study.i],t=A.byKey.get(key),g=T.gloss[key],st=T.status[key]||0;
  var li=firstLineOf(key,study.scope),l=li>=0?tlines[li]:null,ltr=l?lineTr(T,l):"";
  var back=g?'<div class="c-m">'+esc(g.m||"")+'</div>'+dictSimple(T,g)+formsHtml(T,g):'<div class="small">Its card is not written yet.</div>';
  if(l)back+='<div class="sline"><div class="sl-t lang-'+T.lang+'" dir="'+dir+'">'+lineMarked(T,l,key)+'</div>'+(ltr?'<div class="sl-m">'+esc(ltr)+'</div>':'')+'<div class="small">line '+(li+1)+'</div></div>';
  return '<div class="sbody">'+top+'<button class="fcard" data-act="study-flip" aria-label="Turn the card"><span class="c-form lang-'+T.lang+'" dir="'+dir+'">'+esc(t.form)+'</span>'+
    (study.show?'<span class="fback">'+back+'</span>':'<span class="small">Tap to turn</span>')+'</button></div>'+
    '<div class="vfoot">'+padHtml(st,true,"study-mark")+'</div>';
}
function renderLayout(){
  var el=$("#modal"),T=cur();
  if(!layoutOpen||!A||!T){el.hidden=true;el.innerHTML="";return;}
  el.hidden=false;
  var g=el.querySelector(".mgrid,.freq,.sbody"),keep=g?g.scrollTop:0;
  if(layoutOpen==="study"){
    el.innerHTML='<div class="mbox sbox" role="dialog" aria-label="Study"><div class="mh"><b>Study</b><span class="small">'+esc(T.title)+'</span><button class="btn" data-act="layout-close">Close</button></div>'+studyBody(T)+'</div>';
    return;
  }
  if(layoutOpen==="table"){
    el.innerHTML='<div class="mbox tbox" role="dialog" aria-label="Tables"><div class="mh"><b>Tables</b><span class="small">the data behind '+esc(T.title)+'</span><button class="btn primary" data-act="layout-close">Done</button></div>'+tableBody(T)+'</div>';
    var f=el.querySelector(".freq"); if(f)f.scrollTop=keep;
    return;
  }
  el.innerHTML='<div class="mbox" role="dialog" aria-label="Layout"><div class="mh"><span class="duo">'+[["card","Card layout"],["line","Scribe layout"]].map(function(x){return '<button data-act="open-layout" data-v="'+x[0]+'" aria-pressed="'+(layoutOpen===x[0])+'">'+x[1]+'</button>';}).join("")+'</span>'+
    '<span class="small">saved for '+esc(T.language)+'</span><button class="btn primary" data-act="layout-close">Done</button></div>'+
    '<div class="mgrid">'+(layoutOpen==="line"?lineLayoutBody(T):cardLayoutBody(T))+'</div></div>';
  el.querySelector(".mgrid").scrollTop=keep;
}
function closeWindow(){
  var was=layoutOpen;layoutOpen="";study=null;renderLayout();
  if(was==="study"&&A)refresh();
}
function openStudy(){ if(!A)return; study={mode:null,scope:"all",hist:[]};drop="";layoutOpen="study";renderDrops();renderLayout(); }
function studyStart(mode){ study.mode=mode;study.q=studyQueue(mode,study.scope);study.i=0;study.show=false;study.k=0;study.s=0;study.hist=[];renderLayout(); }
function studyMark(v){
  if(!study||!study.mode||study.i>=study.q.length)return;
  var T=cur(),key=study.q[study.i];
  study.hist.push({i:study.i,key:key,had:Object.prototype.hasOwnProperty.call(T.status,key),prev:T.status[key],v:v});
  T.status[key]=v;save();
  if(v===2)study.k++; else study.s++;
  study.i++;study.show=false;renderLayout();
}
/* undo: back to the last card that was marked, with its mark taken off again */
function studyUndo(){
  if(!study||!study.mode||!study.hist.length)return;
  var T=cur(),h=study.hist.pop();
  if(h.had)T.status[h.key]=h.prev; else delete T.status[h.key];
  save();
  if(h.v===2)study.k--; else study.s--;
  study.i=h.i;study.show=false;renderLayout();
}
function studyStep(d){
  if(!study||!study.mode)return;
  var j=study.i+d; if(j<0||j>study.q.length)return;
  study.i=j;study.show=false;renderLayout();
}
function movePart(k,before,side){
  if(SIDEKEYS.indexOf(k)<0||["front","back","off"].indexOf(side)<0)return;
  var L=layoutOf(cur()),o=orderOf(L).filter(function(x){return x!==k;});
  if(before&&before!==k&&o.indexOf(before)>=0)o.splice(o.indexOf(before),0,k);
  else{ var last=-1;o.forEach(function(x,i){if(L.sides[x]===side)last=i;}); if(last<0)o.push(k); else o.splice(last+1,0,k); }
  L.order=o;L.sides[k]=side;save();renderCard();renderLine();renderLayout();
}
function setSide(k,v){ var L=layoutOf(cur()); if(L.sides[k]!==v)movePart(k,null,v); }
function nudgePart(k,d){
  var L=layoutOf(cur()),o=orderOf(L),same=o.filter(function(x){return L.sides[x]===L.sides[k];}),j=same.indexOf(k)+d;
  if(j<0||j>=same.length)return;
  var a=o.indexOf(k),b=o.indexOf(same[j]);o[a]=same[j];o[b]=k;save();renderCard();renderLayout();
}
function nudgeCol(c,d){
  var LY=listLay(),i=LY.cols.indexOf(c),j=i+d;
  if(i<0||j<0||j>=LY.cols.length)return;
  LY.cols[i]=LY.cols[j];LY.cols[j]=c;save();renderLayout();
}

/* ---------- selecting and moving ---------- */
var tries={};
function prepare(again){
  if(!A||busy||sampleState!=="ready")return;
  var id=state.view+"|"+state.sys,need=A.terms.filter(needsCard);
  if(again)need.forEach(function(t){tries[id+t.key]=0;});
  need=need.filter(function(t){return (tries[id+t.key]||0)<2;});
  need.forEach(function(t){tries[id+t.key]=(tries[id+t.key]||0)+1;});
  if(need.length)explain(chunks(need,15)); else prepareLt();
}
function select(key,n,li){
  var again=sel&&sel.key===key&&sel.n===n&&!sel.show;
  sel={key:key,n:n,li:li,show:!!again};
  /* the Scribe follows the term (no question to Claude until asked) */
  var had=!!span; span=null;
  if(li!=null&&!isNaN(li)&&tlines[li]){selLine=li;lineErr="";}
  var ck=slotOf("card");
  if(ck!=="C"&&state.hid[ck]&&focus!==ck&&!(narrow()&&ck!=="L")){state.hid[ck]=false;save();renderMain();}
  else{markHits();renderCard();renderProg();if(!again||had)renderLine();}
  if(!cur().gloss[key]&&sampleState==="ready"&&!busy)explain([[A.byKey.get(key)]]);
}
function firstEl(key){return document.querySelector('.t[data-i="'+(A.byKey.get(key).rank-1)+'"]');}
function jump(key){
  if(focus){focus="";renderMain();}
  var el=firstEl(key); if(!el)return;
  el.scrollIntoView({block:"center"});
  select(key,+el.dataset.n,+el.dataset.li);
}
/* hop: the next (d=1) or previous (d=-1) different term in reading order; s is a state, or -1 for any */
function hop(s,d){
  var T=cur(),els=Array.from(document.querySelectorAll("#sheet .t")),n=els.length; if(!n)return;
  var from=sel&&sel.key!=null&&sel.n!=null?sel.n:(d>0?-1:n);
  for(var j=1;j<=n;j++){
    var el=els[(((from+d*j)%n)+n)%n],k=A.terms[+el.dataset.i].key;
    if((s<0||(T.status[k]||0)===s)&&!(sel&&k===sel.key)){
      el.scrollIntoView({block:"center"});
      select(k,+el.dataset.n,+el.dataset.li);return;
    }
  }
}
function step(d){hop(-1,d);}
function openLine(i,unit){
  if(i<0||i>=tlines.length)return;
  span=null;selLine=i;lineErr="";
  if(unit)state.unit=unit; else if(state.unit==="term")state.unit="line";
  if(!showView("line")){markHits();renderLine();}
  var r=document.querySelector('[data-line-row="'+i+'"]'); if(r)r.scrollIntoView({block:"nearest"});
}
function setSpan(a,b){
  span={a:Math.min(a,b),b:Math.max(a,b)};lineErr="";
  if(!showView("line")){markHits();renderLine();}
}
function setStatus(v,keep){
  var T=cur(); if(!sel||!sel.key)return;
  if(keep&&T.status[sel.key]===v)return;
  T.status[sel.key]=(T.status[sel.key]===v)?0:v;save();refresh();
}
function chunks(a,n){var out=[];for(var i=0;i<a.length;i+=n)out.push(a.slice(i,i+n));return out;}

