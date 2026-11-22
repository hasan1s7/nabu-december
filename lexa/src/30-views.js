/* ---------- shared state of the views ---------- */
var VIEWS=[["text","Text","¶"],["card","Dictionary","◧"]];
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
/* phone preview: on a wide screen the app can be shown at a phone's width. The phone-width style rules are switched on by hand, and the page is framed. */
var PHONE_W=390,MQ=null;
function realNarrow(){return window.matchMedia("(max-width:900px)").matches;}
function phoneOn(){return state.preview==="phone"&&!realNarrow();}
function narrow(){return phoneOn()||realNarrow();}
function applyPreview(){
  var on=phoneOn();
  document.documentElement.classList.toggle("as-phone",on);
  if(!MQ){
    MQ=[];
    try{[].forEach.call(document.styleSheets,function(sh){
      var rs; try{rs=sh.cssRules;}catch(e){return;}
      [].forEach.call(rs,function(r){ var m=r.media?/max-width:\s*(\d+)px/.exec(r.media.mediaText):null; if(m)MQ.push({r:r,t:r.media.mediaText,w:+m[1]}); });
    });}catch(e){}
  }
  MQ.forEach(function(q){ try{q.r.media.mediaText=on&&PHONE_W<=q.w?"all":q.t;}catch(e){} });
}
var ICON_LOUPE='<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.2 10.2l3.3 3.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
function zoomStep(d){
  var T=cur(); if(!T)return;
  var z=zoomPct(T),up=ZOOMS.filter(function(p){return p>z+2;}),dn=ZOOMS.filter(function(p){return p<z-2;});
  var nx=d>0?(up.length?up[0]:ZOOMS[ZOOMS.length-1]):(dn.length?dn[dn.length-1]:ZOOMS[0]);
  T.size=Math.round(baseSize(T)*nx/100);save();
  var sh=$("#sheet"); if(sh)sh.style.fontSize=T.size+"px";
  var zb=$("#zoomb"); if(zb)zb.textContent=zoomPct(T)+"%";
}
/* lines and verses come from the text as it was brought in: a new line is a line break, a new verse is an empty line */
function buildLines(){
  var bi=0,gap=false;
  tlines=[];
  A.lines.forEach(function(l){
    if(l.type==="gap"||l.type==="label"){gap=true;return;}
    if(l.type!=="line")return;
    if(gap&&tlines.length)bi++;
    gap=false;l.bi=bi;tlines.push(l);
  });
}
/* the grammar tag under the term: what this form is, in one phrase (noun, masculine, plural). The lemma itself is the first of the Forms. */
function gramTag(g){
  var pos=(g.pos||"").trim(),f=(g.f||"").trim();
  if(!f)return pos;
  if(!pos)return f;
  var base=/\b(masculine|feminine|neuter|maskulin|feminin|neutrum)\b/i.test(f)?pos.replace(/\s*\((?:m|f|n|m\/f|f\/m)\)\s*/i," ").trim():pos;
  var b0=base.toLowerCase().split(/[\s(]/)[0].replace(/[^a-zäöüß]/g,"");
  return b0&&new RegExp("(^|[^a-zäöüß])"+b0+"([^a-zäöüß]|$)","i").test(f)?f:base+", "+f;
}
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
function lineTr(T,l){var value=nabuLineHelp(T,l);return value?value.text:"";}
function verseLines(b){var out=[];tlines.forEach(function(l,i){if(l.bi===b)out.push(i);});return out;}
/* what is selected, and so what the card and the Scribe show: a highlighted passage, one term, one line, or one verse */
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
  var above=layoutOf(T).above&&A.terms.some(function(t){var g=nabuCard(T,t.key);return g&&g.r;});
  box.className="sheet lang-"+T.lang+(above?" rd":"");
  box.dir=dirOf(T.lang); box.style.fontSize=T.size+"px";
  buildLines();
  if(!A.terms.length){ box.innerHTML='<div class="note">No terms found when reading this as '+LANGS[T.lang]+'. Open settings and change the language, or replace the text.</div>'; return; }
  var S=subj(),hit={},son=selOn(); if(S&&S.lit)S.ix.forEach(function(i){hit[i]=1;});
  box.innerHTML='<div class="tver"><span class="vlab">Title</span><button type="button" class="thead'+(S?'':' lhit')+'" data-act="pick-text" dir="auto">'+esc(T.title)+(T.sub?'<small>'+esc(T.sub)+'</small>':'')+'</button></div>'+A.lines.map(function(l){
    if(l.type==="gap")return '<div class="'+(A.hasBig&&l.n<2?"gap1":"gap2")+'"></div>';
    if(l.type==="label")return '<div class="label" dir="ltr">'+esc(l.text)+'</div>';
    if(l.type==="aux")return (T.helpers&&!l.att)?'<div class="line aux" dir="auto">'+esc(l.raw)+'</div>':'';
    var my=li++;
    var inner=l.segs.map(function(x){
      if(!x.w)return esc(x.s);
      var k=keyOf(x.s,T.lang),t=A.byKey.get(k),g=nabuCard(T,k,x),st=nabuMark(T,k);
      var body=(above&&g&&g.r)?'<ruby>'+esc(x.s)+'<rt>'+esc(g.r)+'</rt></ruby>':esc(x.s);
      x.n=n;
      return '<button type="button" class="t st'+st+(son&&sel.key===k?(sel.n===n?" hit":" same"):"")+(span&&n>=span.a&&n<=span.b?" insp":"")+'" data-start="'+x.start+'" data-end="'+x.end+'" data-i="'+(t.rank-1)+'" data-n="'+(n++)+'" data-li="'+my+'">'+body+'</button>';
    }).join("");
    var translated=T.ltr?nabuLineHelp(T,l):null,tr=translated?.text||"";
    var help=(T.helpers&&l.help)?'<div class="help" dir="auto">'+l.help.map(esc).join("<br>")+'</div>':'';
    var vl=l.bi!==lastB?'<button type="button" class="vl" data-verse="'+l.bi+'" dir="ltr" aria-label="Verse '+vlet(l.bi)+'" title="Select this verse">'+vlet(l.bi)+'</button>':'';
    lastB=l.bi;
    return vl+'<div class="line'+(hit[my]?" lhit":"")+'" data-line-row="'+my+'">'+(tr?'<div class="ltr" dir="auto">'+esc(tr)+'<small class="nabu-annotation">'+esc(nabuAnnotationLabel(translated))+'</small></div>':'')+'<button type="button" class="ln" data-line="'+my+'" aria-label="Line '+(my+1)+'" title="Select this line">'+(my+1)+'</button>'+inner+help+'</div>';
  }).join("");
}
function paintSpan(a,b){
  document.querySelectorAll("#sheet .t").forEach(function(e){var n=+e.dataset.n;e.classList.toggle("insp",a!=null&&n>=a&&n<=b);});
}
function markHits(){
  document.querySelectorAll(".t.hit,.t.same").forEach(function(e){e.classList.remove("hit","same");});
  document.querySelectorAll(".line.lhit").forEach(function(e){e.classList.remove("lhit");});
  paintSpan(span?span.a:null,span?span.b:null);
  var S=subj(),th=document.querySelector("#sheet .thead"); if(th)th.classList.toggle("lhit",!S);
  if(S&&S.lit)S.ix.forEach(function(i){var r=document.querySelector('[data-line-row="'+i+'"]'); if(r)r.classList.add("lhit");});
  if(!selOn()||!A.byKey.has(sel.key))return;
  var i=A.byKey.get(sel.key).rank-1;
  document.querySelectorAll('.t[data-i="'+i+'"]').forEach(function(e){e.classList.add(+e.dataset.n===sel.n?"hit":"same");});
}

/* ---------- two views in two places: the Dictionary beside the Text ---------- */
function head(k,v){
  var T=cur(),x=VIEWS.filter(function(y){return y[0]===v;})[0];
  var pen=v==="text"?'data-act="edit-text" aria-label="Edit the text" title="Edit the text"':'data-act="open-layout" data-v="'+v+'" aria-label="Edit the card layout" title="Edit the card layout"';
  /* the arrow that hides the Dictionary points to where it goes: down on a phone, to its own side on a wide screen */
  var arrow=narrow()?"⌄":(state.flip?"›":"‹");
  /* Dictionary: hide at the far left, then the name; Text: the name. On the right the view's own controls, and the pen last. */
  return (v==="card"?'<button class="ib hideb" data-act="hide" data-v="'+k+'" aria-label="Hide the Dictionary" title="Hide the Dictionary">'+arrow+'</button>':'')+
    '<span class="vname">'+x[2]+' '+x[1]+'</span>'+
    '<span class="tools">'+(v==="text"?'<span class="zoomc" role="group" aria-label="Text size"><button class="zb" data-act="zoom-step" data-d="-1" aria-label="Smaller text" title="Smaller text">−</button><button class="zl" id="zoomb" data-act="zoom-loop" aria-label="Text size" title="Text size: tap to step through">'+zoomPct(T)+'%</button><button class="zb" data-act="zoom-step" data-d="1" aria-label="Larger text" title="Larger text">+</button></span>':'')+
    '<button class="ib penb" '+pen+'>'+ICON_PEN+'</button></span>';
}
function shell(v){
  if(v==="text")return '<div class="text" id="text"><div class="sheet" id="sheet"></div></div>';
  var id={card:"card",line:"lineb"}[v],f={card:"cardf",line:"linef"}[v];
  return '<div class="vbody card" id="'+id+'"></div><div class="vfoot" id="'+f+'"></div>';
}
function slotHtml(k,nw){
  var v=state.slots[k];
  if(k!=="C"&&state.hid[k])
    return '<div class="rail '+(state.flip&&!nw?"r":"l")+'" data-slot="'+k+'"><button class="ib" data-act="show" data-v="'+k+'" aria-label="Show the Dictionary" title="Show the Dictionary">'+(nw?"⌃":(state.flip?"‹":"›"))+'</button><span>'+vname(v)+'</span></div>';
  return '<section class="slot s-'+k+' v-'+v+'" data-slot="'+k+'" data-view="'+v+'"><div class="cp-h">'+head(k,v)+'</div>'+shell(v)+'</section>';
}
function renderMain(){
  var main=$("#main"),old=$("#text"),keep=old?old.scrollTop:0,nw=narrow();
  focus="";
  main.classList.toggle("flip",!!state.flip&&!nw);
  main.innerHTML=slotHtml("L",nw)+'<div class="mid">'+slotHtml("C",nw)+'</div>';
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
/* dragging one view onto the other moves the Dictionary to the other side of the text */
function swapSlots(a,b){
  if(!a||!b||a===b)return;
  state.flip=!state.flip;save();renderMain();
}

/* ---------- progress row: the bar and the way into study ---------- */
function needsCard(t){var g=nabuCard(cur(),t.key);return !g||g.v!==CARDV;}
function renderProg(){
  var el=$("#prog"),T=cur();
  if(!A||!T){el.hidden=true;return;}
  el.hidden=false;
  var y=tallyOf(T,A);
  var st=sel&&sel.key&&A.byKey.has(sel.key)?A.byKey.get(sel.key):null,sst=st?(T.status[st.key]||0):2;
  var k=A.total?y.knownTok/A.total*100:0,l=A.total?y.learnTok/A.total*100:0,p=0;
  if(st&&sst!==2){p=st.count/A.total*100; if(sst===1)l=Math.max(0,l-p);}
  var need=A.terms.filter(needsCard).length,kr=Math.round(k);
  var countLabel=y.knownTok+' of '+A.total+' word occurrences marked Known';
  var h='<button class="hbar" data-act="open-study" aria-label="'+kr+' percent of tokens manually marked Known. Open Study" title="'+esc(countLabel)+'"><i class="p2" style="width:'+k.toFixed(2)+'%"></i>'+
    '<i class="pp" style="width:'+p.toFixed(2)+'%'+(p?'':';border:0')+'"></i><i class="p1" style="width:'+l.toFixed(2)+'%"></i><span class="nabu-count">'+esc(countLabel)+'</span></button>';
  var s2="";
  if(busy)s2='Writing cards, '+busy.done+' of '+busy.total;
  else if(ltBusy)s2='Translating lines, '+ltBusy.done+' of '+ltBusy.total;
  else if(errMsg)s2='<span class="err">'+esc(errMsg)+'</span> '+(need&&sampleState==="ready"?'<button class="btn sm" data-act="prepare">Try again</button>':'');
  else if(need&&sampleState==="ready")s2='<button class="btn sm" data-act="prepare">Write '+need+' cards</button>';
  else if(need&&sampleState==="none")s2='';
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
  return '<div class="pad"><button class="btn v1" title="Mark this form for Study throughout this text" data-act="'+a+'" data-v="1" aria-pressed="'+(on&&st===1)+'"'+dis+'>'+(on&&st===1?"← Study ✓":"← Study")+'</button>'+
    '<span class="ud"><button class="btn" data-act="'+s+'" data-v="-1" aria-label="Previous term" title="Previous term">↑</button><button class="btn" data-act="'+s+'" data-v="1" aria-label="Next term" title="Next term">↓</button></span>'+
    '<button class="btn v2" title="Mark this form Known throughout this text" data-act="'+a+'" data-v="2" aria-pressed="'+(on&&st===2)+'"'+dis+'>'+(on&&st===2?"Known ✓ →":"Known →")+'</button></div>';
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
function sayTerm(key){
  key=key||(sel&&sel.key);
  if(!key||!A||!canSay())return;
  var T=cur(),t=A.byKey.get(key); if(!t)return;
  try{
    var range=layoutOpen==='study'?studyRange(T,key):sel?.key===key?nabuSelectedRange():t.occurrences[0];
    var spoken=range?T.text.slice(range.start,range.end):t.form,epoch=nabuClient.epoch;
    var u=new SpeechSynthesisUtterance(spoken),code=SPEAK[T.language]||(T.lang==="ar"?"ar-SA":T.lang==="zh"?"zh-CN":"");
    if(code)u.lang=code;
    u.onstart=function(){if(epoch===nabuClient.epoch&&range&&cur()?.id===T.id)nabuRecordExposure(range,T,true,'audio','device-speech','device:'+N.sourceDigest([code,spoken]),crypto.randomUUID());};
    u.rate=.85;window.speechSynthesis.cancel();window.speechSynthesis.speak(u);
  }catch(e){}
}
function sayBtn(preview){
  var ok=canSay();
  return '<button class="ib say" '+(preview?'disabled':'data-act="say"')+(ok||preview?'':' disabled')+' aria-label="Hear the term as it appears" title="'+(ok?"Hear the term as it appears (your device’s voice for now)":"Sound comes later: the term as it appears")+'">'+ICON_SAY+'</button>';
}
/* The card has two sizes, both with a fixed format.
   The key card is what shows beside the text while reading: for a term, the term with its sound, its grammar tag and its translation;
   for a line, a verse or a passage, the words and their translation. It never changes size.
   The full card opens over the screen with the Scribe: every part that is not hidden, always in the same order, a dash where a term has nothing. */
var SCRV=14;
var ICON_LIB='<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 2.6v10.4M6.3 2.6v10.4M9.4 3.4l3 9.6M1.8 13.4h12.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
var ICON_PLAY='<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.7 5.4v5.2L10.9 8z" fill="currentColor"/></svg>';
var ICON_LINK='<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
function selOn(){return !!sel&&!!sel.key&&state.unit==="term"&&!span;}
function nil(){return '<span class="nil">—</span>';}
/* the breakdown of a form: one row per piece, the piece on the left and what it is on the right, never run together */
function piecesHtml(dir,p){
  return '<div class="pcs">'+p.map(function(x){return '<b dir="'+dir+'">'+esc(x.s)+'</b><span>'+esc(x.m)+'</span>';}).join("")+'</div>';
}
/* the translation of a line, a verse or a passage: from its analysis, from the line translations, or asked for on its own */
function subjTr(T,S){
  if(S.kind==="line"){const help=nabuLineHelp(T,tlines[S.ix[0]]);if(help)return help.text;}
  return nabuAnalysis(T,S)?.m||"";
}
var ICON_ENTER='<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M13 3.5v4a2 2 0 0 1-2 2H4M6.8 6.6L3.8 9.5l3 2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
var KL="",layoutBack="";
function keyTerm(T,L,t,g,o){
  var dir=dirOf(T.lang),S=L.sides,pv=o.preview;
  function on(k){return S[k]==="front"||(o.full&&S[k]==="back");}
  function num(k){return pv?'<i class="num">'+NUM[k]+'</i>':'';}
  var say=on("sound")?'<span class="c-say">'+num("sound")+sayBtn(pv)+'</span>':'';
  var tr=on("meaning")?'<div class="kc-tr c-m">'+num("meaning")+(g?esc(g.m||""):"")+'</div>':'';
  var bits=[],tag=g?gramTag(g):"";
  if(on("tr")&&g&&g.r)bits.push('<span class="c-read">'+num("tr")+esc(g.r)+(g.h?' · '+esc(g.h):'')+'</span>');
  if(on("lemma")&&tag)bits.push('<span class="kc-tag">'+num("lemma")+esc(tag)+'</span>');
  var msg=g?"":(busy?"Its card is being written…":sampleState==="pending"?"Checking help availability…":sampleState==="ready"?"Choose Generate for this occurrence.":"No contextual card for this occurrence.");
  return '<div class="kc k-term"><div class="kc-a"><div class="c-line">'+(pv?'<i class="num">1</i>':'')+'<div class="c-form lang-'+T.lang+'" dir="'+dir+'">'+esc(t.form)+'</div>'+say+'</div>'+tr+'</div>'+
    '<div class="kc-b"><span class="kc-bt"'+(tag?' title="'+esc(tag)+'"':'')+'>'+(bits.join('<i class="sep">·</i>')||'<span class="small">'+(msg||"&nbsp;")+'</span>')+'</span>'+(pv||o.full?'':KL)+'</div></div>';
}
/* the key card of a line, a verse, a passage or the whole text: the same build, the words and what they say */
function keyPassage(T,S){
  var dir=dirOf(T.lang),tr=subjTr(T,S),whole=S.kind==="text";
  var wait=trErr||(whole?"Select a passage or open the full card.":"Open the full card for contextual help.");
  return '<div class="kc k-pass"><div class="kc-text'+(whole?'':' lang-'+T.lang)+'" dir="'+(whole?"auto":dir)+'">'+esc(whole?T.title:S.text.replace(/\n/g," / "))+'</div>'+
    '<div class="kc-tr2 c-m">'+(tr?esc(tr):'<span class="small">'+esc(wait)+'</span>')+'</div><div class="kc-b"><span class="kc-bt"><span class="small">'+esc(S.label)+'</span></span>'+KL+'</div></div>';
}
function fullTerm(T,L,t,g,o){
  var dir=dirOf(T.lang),S=L.sides,H={},out=keyTerm(T,L,t,g,{full:true,preview:o.preview});
  if(g){
    H.root=formsHtml(T,g);
    H.form=(g.p&&g.p.length>1)?piecesHtml(dir,g.p):"";
    H.context=g.c?esc(g.c):"";
  }
  H.image="";
  H.note='<input class="note-in" type="text" '+(o.preview?'disabled':'id="note-in" data-act="note"')+' value="'+esc(o.preview?"":nabuNote(T,t.key))+'" placeholder="My note: a correction or a reminder">';
  var LAB={image:"Image",root:"Forms",form:"Grammar",context:"Interpretation",note:"My note"};
  orderOf(L).forEach(function(k){
    if(!LAB[k]||S[k]==="off"||(k==="image"&&!H.image))return;
    out+='<div class="frow">'+(o.preview?'<i class="num">'+NUM[k]+'</i>':'')+row(LAB[k],H[k]||nil())+'</div>';
  });
  return out;
}
function sideOf(P,s){return P.filter(function(p){return p[2]===s;});}
function renderCard(){
  var el=$("#card"),ft=$("#cardf"),T=cur(); if(!el)return;
  var L=layoutOf(T),S=scribeSubj(),pad=L.pad!==false,wrap='<div class="kwrap" role="button" tabindex="0" data-act="open-scribe" title="Open the full view">';
  if(S.kind==="term"){
    var t={...A.byKey.get(sel.key),form:S.text},g=nabuCard(T,t.key,S);
    el.innerHTML=wrap+keyTerm(T,L,t,g,{})+'</div>';
    ft.innerHTML=pad?padHtml(nabuMark(T,t.key),true):"";ft.hidden=!pad;return;
  }
  el.innerHTML=wrap+keyPassage(T,S)+'</div>';
  ft.hidden=false;
  if(S.kind==="text")ft.innerHTML='<div class="nav2"><button class="btn" disabled>‹ Line before</button><button class="btn" data-act="line-first">First line ›</button></div>';
  else if(S.kind==="span")ft.innerHTML='<div class="nav2"><button class="btn" data-act="span-clear">Clear the selection</button><button class="btn" data-act="open-scribe">Open the full view</button></div>';
  else{
    var a=S.ix[0],z=S.ix[S.ix.length-1],vs=S.kind==="verse";
    ft.innerHTML='<div class="nav2"><button class="btn" data-act="line-step" data-v="-1"'+(a>0?'':' disabled')+'>'+(vs?"‹ Verse before":"‹ Line before")+'</button><button class="btn" data-act="line-step" data-v="1"'+(z<tlines.length-1?'':' disabled')+'>'+(vs?"Next verse ›":"Next line ›")+'</button></div>';
  }

}

/* ---------- the full view of the Dictionary: opens over the screen for what is selected (a term, a line, a verse, a passage or the whole text): the full card, its analysis, and the Scribe to ask anything ---------- */
function subjRes(T,S){return nabuAnalysis(T,S);}
/* for a term, the longer explanation written with its card (the grammar in a phrase, the context) lives here, not on the card */
function cardRes(T,S){ if(!S||S.kind!=="term"||!sel)return null; var g=nabuCard(T,sel.key,nabuSelectedRange()); return g&&(g.f||g.c)?{m:g.m||"",s:g.f||"",i:g.c||"",card:true,_nabu:g._nabu}:null; }
function growAsk(b){ if(!b)return; b.style.height="auto"; b.style.height=Math.min(b.scrollHeight+2,150)+"px"; }
/* with nothing selected the Scribe still answers, about the text as a whole */
function textSubj(){ var T=cur(),nb=tlines.length?tlines[tlines.length-1].bi+1:0; return {kind:"text",what:"text",ix:[],words:[],text:T.text,start:0,end:T.text.length,sig:"text:0:"+T.text.length+":"+nabuOutput(),label:"The whole text · "+tlines.length+" lines"+(nb>1?" · "+nb+" verses":""),lit:false}; }
function scribeSubj(){ return subj()||textSubj(); }
function lineParts(T,S,R,LL,o){
  var L=layoutOf(T),dir=dirOf(T.lang),P=[],help=[],byLine={};
  S.words.forEach(function(w){(byLine[w.li]=byLine[w.li]||[]).push(w);});
  if(LL.chips)P.push([1,Object.keys(byLine).map(function(i){
    return '<div class="chips" dir="'+dir+'">'+byLine[i].map(function(w){
      var t=A.byKey.get(w.key),g=nabuCard(T,w.key,tlines[w.li].segs.find(x=>x.w&&x.n===w.n)),st=nabuMark(T,w.key);
      return '<button class="chip st'+st+' lang-'+T.lang+'" '+(o.preview?'disabled':'data-act="chip" data-i="'+(t.rank-1)+'" data-n="'+w.n+'" data-li="'+w.li+'"')+'>'+esc(w.s)+(L.sides.tr!=="off"&&g&&g.r?'<small>'+esc(g.r)+'</small>':'')+'</button>';
    }).join("")+'</div>';
  }).join("")]);
  if(R){
    if(LL.m)P.push([2,row("Translation",'<span class="l-m">'+esc(R.m)+'</span>')]);
    if(LL.s&&R.s)P.push([3,row("Grammar",esc(R.s))]);
    if(LL.i&&R.i)P.push([4,row("Interpretation",esc(R.i))]);
  }
  S.ix.forEach(function(i){if(tlines[i].help)help=help.concat(tlines[i].help);});
  if(LL.help&&help.length)P.push([5,row("From the text",'<div class="c-help" dir="auto">'+help.map(esc).join("<br>")+'</div>')]);
  return P;
}
/* the full view: the full card of what is selected, then the questions asked about it. There is no separate analysis: the interpretation is one row of the card, and anything further is a question to the Scribe. */
function renderLine(){
  var b=$("#lineb"),ft=$("#linef"); if(!b)return;
  var T=cur(),L=layoutOf(T),S=scribeSubj(),old=$("#ask-in"),draft=old?old.value:"",hadFocus=old&&document.activeElement===old,dir=dirOf(T.lang);
  var can=sampleState==="ready",R=subjRes(T,S),qa=nabuQuestions(T,S),h="",whole=S.kind==="text",SS=L.sides;
  var ask='<div class="askrow"><textarea id="ask-in" rows="1" data-ask="1" placeholder="Ask the Scribe anything about this" aria-label="Your question to the Scribe"'+(can?'':' disabled')+'></textarea><button class="btn primary askb" data-act="ask-send" aria-label="Ask the Scribe" title="Ask the Scribe (Enter)"'+(can&&!chatBusy?'':' disabled')+'>'+ICON_ENTER+'</button></div>';
  if(S.kind==="term"){
    var t=A.byKey.get(sel.key);
    h+='<div class="fullc">'+fullTerm(T,L,{...t,form:S.text},nabuCard(T,t.key,S),{})+'</div>';
  }else{
    var tr=subjTr(T,S),nb=tlines.length?tlines[tlines.length-1].bi+1:0,help=[],byLine={};
    var wait=trErr?'<span class="err">'+esc(trErr)+'</span>':trBusy?'<span class="small">Writing…</span>':nil();
    S.ix.forEach(function(i){if(tlines[i].help)help=help.concat(tlines[i].help);});
    S.words.forEach(function(w){(byLine[w.li]=byLine[w.li]||[]).push(w);});
    var chips=Object.keys(byLine).map(function(i){
      return '<div class="chips" dir="'+dir+'">'+byLine[i].map(function(w){
        var tt=A.byKey.get(w.key),g=nabuCard(T,w.key,tlines[w.li].segs.find(x=>x.w&&x.n===w.n)),st=nabuMark(T,w.key);
        return '<button class="chip st'+st+' lang-'+T.lang+'" data-act="chip" data-i="'+(tt.rank-1)+'" data-n="'+w.n+'" data-li="'+w.li+'">'+esc(w.s)+(SS.tr!=="off"&&g&&g.r?'<small>'+esc(g.r)+'</small>':'')+'</button>';
      }).join("")+'</div>';
    }).join("");
    h+='<div class="fullc"><div class="kc-full'+(whole?'':' lang-'+T.lang)+'" dir="'+(whole?"auto":dir)+'">'+(whole?esc(T.title)+(T.sub?'<small> · '+esc(T.sub)+'</small>':''):esc(S.text).replace(/\n/g,"<br>"))+'</div>'+
      (span?'<div><button class="tag fl1" data-act="span-clear" title="Clear the selection">Selection ×</button></div>':'')+
      '<div class="frow">'+row(whole?"In short":"Translation",tr?'<span class="l-m">'+esc(tr)+'</span>':wait)+'</div>'+
      (whole?'<div class="frow">'+row("Structure",esc((nb>1?nb+" verses · ":"")+tlines.length+" lines · "+A.terms.length+" different terms"))+'</div>':'')+
      (!whole&&SS.chips!=="off"&&chips?'<div class="frow">'+row("Terms",chips)+'</div>':'')+
      (SS.context!=="off"?'<div class="frow">'+row("Interpretation",R&&R.i?esc(R.i):(R?nil():wait))+'</div>':'')+
      (!whole&&SS.help!=="off"&&help.length?'<div class="frow">'+row("From the text",'<div class="c-help" dir="auto">'+help.map(esc).join("<br>")+'</div>')+'</div>':'')+'</div>';
    /* the interpretation comes with the translation: ask once when it is missing */

  }
  if(R)h+='<p class="nabu-annotation">'+esc(nabuAnnotationLabel(R))+'</p>';
  if(R?.m&&S.kind!=='term'&&R.m!==subjTr(T,S))h+='<p>'+esc(R.m)+'</p>';
  if(lineErr)h+='<div class="err">'+esc(lineErr)+'</div>';
  if(qa.length||chatBusy)h+='<div class="chat">'+qa.map(function(x){return '<div class="q"><small>'+esc(x._nabu?.contextScope==='topic'?'General discussion':'About this source')+'</small><br>'+esc(x.q)+'</div><div class="a">'+esc(x.a)+'</div><small>'+esc(nabuAnnotationLabel(x))+'</small>';}).join("")+(chatBusy?'<div class="small">Thinking…</div>':'')+'</div>';
  var keep=b.scrollTop,same=b.dataset.sig===S.sig;
  b.innerHTML=h;b.dataset.sig=S.sig;
  var nav="";
  if(S.kind==="line"||S.kind==="verse"){
    var a=S.ix[0],z=S.ix[S.ix.length-1],vs=S.kind==="verse";
    nav='<div class="nav2"><button class="btn" data-act="line-step" data-v="-1"'+(a>0?'':' disabled')+'>'+(vs?"‹ Verse before":"‹ Line before")+'</button><button class="btn" data-act="line-step" data-v="1"'+(z<tlines.length-1?'':' disabled')+'>'+(vs?"Next verse ›":"Next line ›")+'</button></div>';
  }
  var scopeOptions=[['selection','Selected text only'],['line','Include the surrounding line'],['nearby','Include nearby text (up to 8,000 text units)'],['topic','Discuss the selection as a general topic']];
  var sourceControls='<label class="nabu-scope-control">Context for this request <select id="nabu-scribe-scope">'+scopeOptions.map(o=>'<option value="'+o[0]+'"'+(scribeScope===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select></label>';
  var generate=can&&S.kind!=='term'?'<button class="btn sm" data-nabu="passage-help">Explain this selection</button>':'';
  ft.innerHTML=sourceControls+ask+generate+nav;
  var box=$("#ask-in"); if(box){box.value=draft; growAsk(box); if(hadFocus)box.focus();}
  b.scrollTop=chatBusy||(same&&qa.length&&keep>0)?b.scrollHeight:(same?keep:0);
}
/* the title stands for the whole text: a tap puts the text itself on the card; a second tap opens its full view */
function pickText(){
  var was=!subj();
  sel=null;selLine=null;span=null;lineErr="";trErr="";
  if(!showCard()){markHits();renderCard();renderProg();renderLine();}
  if(was&&layoutOpen!=="scribe")openScribe();
}
function openScribe(){ if(!A)return; drop="";layoutOpen="scribe";renderDrops();renderLayout(); }
function refresh(){renderText();renderCard();renderLine();renderProg();}
function afterCards(){refresh();if(layoutOpen&&layoutOpen!=="study")renderLayout();}

/* ---------- windows over the screen: layouts, the tables, study ---------- */
function previewTerm(T){
  if(!A)return null;
  if(sel&&sel.key&&nabuCard(T,sel.key,nabuSelectedRange())&&A.byKey.has(sel.key))return A.byKey.get(sel.key);
  var best=null,score=-1;
  A.terms.forEach(function(t){var g=nabuCard(T,t.key); if(!g)return; var s=(g.r?1:0)+(g.l?1:0)+(g.root?1:0)+(g.f?1:0)+(g.c?1:0)+(g.p&&g.p.length?2:0)+(g.d&&g.d.length?1:0); if(s>score){score=s;best=t;}});
  return best||A.terms[0]||null;
}
function pv(a){return a.map(function(p){return '<div class="pv"><i class="num">'+p[0]+'</i><div>'+p[1]+'</div></div>';}).join("");}
function nameOf(k){return PARTS.filter(function(p){return p[2]===k;})[0];}
function cardLayoutBody(T){
  var L=layoutOf(T),t=previewTerm(T),g=t&&nabuCard(T,t.key),ord=orderOf(L),dir=dirOf(T.lang),S=L.sides;
  var gp=g||{r:"transliteration",m:"translation",l:"headword",pos:"noun (m)",d:[{k:"sing.",v:"…"},{k:"pl.",v:"…"}],root:"",rm:"",f:"what this exact form is",c:"how it works in its line, and what it means there",p:[{s:"stem-",m:"stem of the headword"},{s:"-ending",m:"what the ending marks"}]};
  var PLACE={meaning:"(right of the term)",lemma:"(under the term)",sound:"(beside the term)",tr:"(under the term)"};
  var zones=ZONES.map(function(z){
    var keys=ord.filter(function(k){return S[k]===z[0];});
    var rows=(z[0]==="front"?'<div class="mrow"><i class="num">1</i><span class="ml">Term</span><span class="always">always first</span></div>':'')+
      keys.map(function(k,i){
        var p=nameOf(k);
        return '<div class="mrow" draggable="true" data-k="'+k+'"><i class="num">'+p[0]+'</i><span class="grip" aria-hidden="true">⋮⋮</span><span class="ml">'+p[1]+(z[0]==="front"&&PLACE[k]?' <em>'+PLACE[k]+'</em>':'')+(SCOPE[k]!=="all"?' <i class="scope">'+SCOPE[k]+'</i>':'')+'</span>'+
          '<span class="mv"><button data-act="part-nudge" data-k="'+k+'" data-v="-1" aria-label="Move up"'+(i?'':' disabled')+'>↑</button><button data-act="part-nudge" data-k="'+k+'" data-v="1" aria-label="Move down"'+(i<keys.length-1?'':' disabled')+'>↓</button></span>'+
          '<span class="seg3" role="group">'+[["front","Key"],["back","Full"],["off","Hide"]].map(function(o){return '<button data-act="side" data-k="'+k+'" data-v="'+o[0]+'" aria-pressed="'+(S[k]===o[0])+'"'+(o[0]==="front"&&!KEYCAP[k]?' disabled title="Too long for the key card"':'')+'>'+o[1]+'</button>';}).join("")+'</span></div>';
      }).join("");
    return '<div class="zone z-'+z[0]+'" data-zone="'+z[0]+'"><div class="zh"><b>'+z[1]+'</b><span class="small">'+z[2]+'</span></div>'+(rows||'<div class="small">Drag a part here.</div>')+'</div>';
  }).join("");
  /* the preview of a line's card: the first line of the text */
  var l0=tlines[0],ltr=l0?lineTr(T,l0):"",pass="";
  if(l0){
    var hp=l0.help&&l0.help.length;
    pass='<div class="kc k-pass"><div class="kc-text lang-'+T.lang+'" dir="'+dir+'">'+esc(l0.raw)+'</div><div class="kc-tr2 c-m"><i class="num">5</i>'+esc(ltr||"translation")+'</div></div>'+
      (S.chips!=="off"?'<div class="frow"><i class="num">12</i>'+row("Terms",'<div class="chips" dir="'+dir+'">'+l0.segs.filter(function(x){return x.w;}).map(function(x){return '<button class="chip lang-'+T.lang+'" disabled>'+esc(x.s)+'</button>';}).join("")+'</div>')+'</div>':'')+
      (S.context!=="off"?'<div class="frow"><i class="num">9</i>'+row("Interpretation",'<span class="small">what it means beyond its literal words</span>')+'</div>':'')+
      (S.help!=="off"&&hp?'<div class="frow"><i class="num">13</i>'+row("From the text",'<div class="c-help" dir="auto">'+l0.help.map(esc).join("<br>")+'</div>')+'</div>':'');
  }
  /* the preview comes first: what the cards look like, then the choices that shape them */
  return '<div class="mprev"><div class="small">'+(g?'Preview':'Preview (no card written yet, placeholders shown)')+'</div><div class="pvcard">'+
    '<div class="pvdiv z-front">A term · key card</div>'+(t?keyTerm(T,L,t,gp,{preview:true}):'')+
    '<div class="pvdiv z-back">A term · full view</div>'+(t?fullTerm(T,L,t,gp,{preview:true}):'')+
    '<div class="pvdiv">A line, a verse or the text · key card, then full view</div>'+pass+
    (L.pad!==false?'<div class="pvdiv">Fixed at the bottom</div><div class="pv"><i class="num">10</i><div>'+padHtml(0,false)+'</div></div>':'')+'</div></div>'+
    '<div class="msel">'+zones+
    '<div class="mrow'+(L.pad===false?' off':'')+'"><i class="num">10</i><span class="ml">Your call <em>(fixed at the bottom)</em> <i class="scope">term</i></span><span class="seg3" role="group"><button data-act="pad-set" data-v="1" aria-pressed="'+(L.pad!==false)+'">Show</button><button data-act="pad-set" data-v="0" aria-pressed="'+(L.pad===false)+'">Hide</button></span></div></div>';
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
  if(lf!=null)list=list.filter(function(t){return (nabuMark(T,t.key))===lf;});
  if(q)list=list.filter(function(t){var g=nabuCard(T,t.key)||{};return (t.form+" "+(g.r||"")+" "+(g.m||"")+" "+(g.l||"")).toLowerCase().indexOf(q)>=0;});
  if(!list.length)return '<div class="small" style="padding:10px 6px">No terms match.</div>';
  var firstLine={};tlines.forEach(function(l,i){l.segs.forEach(function(x){if(x.w){var k=keyOf(x.s,T.lang);if(firstLine[k]==null)firstLine[k]=i;}});});
  var h='<table><tr>'+cols.map(function(c){return '<th>'+LCOLS.filter(function(x){return x[0]===c;})[0][1]+'</th>';}).join("")+'</tr>';
  list.forEach(function(t){
    var g=nabuCard(T,t.key)||{},st=nabuMark(T,t.key),fl=firstLine[t.key];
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
    var R=nabuAnalysis(T,{kind:"line",sig:lineSig(l,T),start:l.start,end:l.end,ix:[i]});
    return '<tr class="lrow" data-line="'+i+'"><td class="n">'+(i+1)+'</td><td class="n">'+vlet(l.bi)+'</td><td class="f lang-'+T.lang+'" dir="'+dirOf(T.lang)+'">'+esc(l.raw)+'</td><td class="r">'+esc(lineTr(T,l))+'</td><td class="n">'+(R&&R.v===SCRV?"✓":"")+'</td></tr>';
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
/* what is studied: the full text, or any number of its verses */
function inScope(l,scope){return scope==="all"||scope.indexOf(l.bi)>=0;}
function scopeName(scope){return scope==="all"?"Full text":(scope.length>1?"Verses ":"Verse ")+scope.slice().sort(function(a,b){return a-b;}).map(vlet).join(", ");}
function studyQueue(mode,scope){
  var T=cur(),seen={},out=[];
  tlines.forEach(function(l){
    if(!inScope(l,scope))return;
    l.segs.forEach(function(x){
      if(!x.w)return;
      var k=keyOf(x.s,T.lang); if(seen[k])return; seen[k]=1;
      var st=nabuMark(T,k);
      /* one option for each status: unsorted, study, known */
      if(st===(mode==="sort"?0:mode==="study"?1:2))out.push(k);
    });
  });
  return out;
}
var SMODES=[["sort","Sort","Go through the unsorted terms"],["study","Study","The terms you marked Study"],["revise","Revise","The terms you marked Known"]];
function firstLineOf(key,scope){
  var T=cur(),out=-1;
  tlines.some(function(l,i){
    if(!inScope(l,scope))return false;
    if(l.segs.some(function(x){return x.w&&keyOf(x.s,T.lang)===key;})){out=i;return true;}
    return false;
  });
  return out;
}
function lineMarked(T,l,key){ var occurrence=studyRange(T,key);return l.segs.map(function(x){return x.w&&x.start===occurrence?.start?'<mark>'+esc(x.s)+'</mark>':esc(x.s);}).join(""); }
var SPARTS=[["sound","Sound"],["tr","Transliteration"],["meaning","Translation"],["tag","Grammar tag"],["forms","Forms"],["line","Its line, with the term marked"],["ltr","Translation of that line"]];
function studyRange(T,key){
  var occurrences=studyOccurrences(T,key),wanted=study?.anchors?.[key]??(sel?.key===key?nabuSelectedRange()?.start:null);
  return occurrences.find(x=>x.start===wanted)||occurrences[0];
}
function studyOccurrences(T,key){
  return tlines.filter(l=>inScope(l,study?.scope||'all')).flatMap(l=>l.segs.filter(x=>x.w&&keyOf(x.s,T.lang)===key));
}
function studyFace(T,key,side){
  var S=state.slay.sides,g=nabuCard(T,key,studyRange(T,key)),dir=dirOf(T.lang),out="";
  function on(k){return S[k]===side;}
  if(on("tr")&&g&&g.r)out+='<span class="c-read">'+esc(g.r)+'</span>';
  if(on("meaning"))out+=g?'<span class="c-m">'+esc(g.m||"")+'</span>':'<span class="small">Its card is not written yet.</span>';
  if(on("tag")&&g&&gramTag(g))out+='<span class="c-lem">'+esc(gramTag(g))+'</span>';
  if(on("forms")&&g){var f=formsHtml(T,g); if(f)out+='<div class="ff">'+f+'</div>';}
  if(on("line")||on("ltr")){
    var r=studyRange(T,key),li=tlines.findIndex(l=>r&&l.start<=r.start&&r.end<=l.end),l=tlines[li],ltr=l?lineTr(T,l):"";
    if(l&&(on("line")||ltr))out+='<div class="sline">'+(on("line")?'<div class="sl-t lang-'+T.lang+'" dir="'+dir+'">'+lineMarked(T,l,key)+'</div>':'')+(on("ltr")&&ltr?'<div class="sl-m">'+esc(ltr)+'</div>':'')+(on("line")?'<div class="small">line '+(li+1)+'</div>':'')+'</div>';
  }
  return out;
}
function studyLayBody(T){
  var S=state.slay.sides;
  return '<div class="sbody"><div class="small">What a flashcard shows before and after it is turned. The term is always on the front.</div>'+
    '<div class="mrow"><span class="ml">Term</span><span class="always">always on the front</span></div>'+
    SPARTS.map(function(p){
      return '<div class="mrow'+(S[p[0]]==="off"?" off":"")+'"><span class="ml">'+p[1]+'</span><span class="seg3" role="group">'+[["front","Front"],["back","Back"],["off","Hide"]].map(function(o){return '<button data-act="slay" data-k="'+p[0]+'" data-v="'+o[0]+'" aria-pressed="'+(S[p[0]]===o[0])+'">'+o[1]+'</button>';}).join("")+'</span></div>';
    }).join("")+
    '<div class="small">This is the first exercise. Others will be built the same way, from the parts of the term card.</div></div>'+
    '<div class="vfoot"><div class="nav2"><button class="btn" data-act="slay-reset">Back to the standard</button><button class="btn primary" data-act="study-edit">Done</button></div></div>';
}
function studyBody(T){
  if(study.edit)return studyLayBody(T);
  var nb=tlines.length?tlines[tlines.length-1].bi+1:0,sc=study.scope,dir=dirOf(T.lang);
  if(!study.mode){
    /* one bar that says what is studied; its menu opens over the window and moves nothing */
    var bar='<div class="sscope"><button class="sbar" data-act="study-menu" aria-haspopup="true" aria-expanded="'+!!study.menu+'"><span class="small">Study</span><b>'+scopeName(sc)+'</b></button>';
    if(study.menu){
      bar+='<div class="smenu" role="menu"><button class="sitem" role="menuitemradio" data-act="scope-all" aria-checked="'+(sc==="all")+'"><i class="box"></i><b>Full text</b><span class="small">'+tlines.length+' lines</span></button>';
      for(var b=0;b<nb&&nb>1;b++){
        var vx=verseLines(b),on=sc!=="all"&&sc.indexOf(b)>=0;
        bar+='<button class="sitem" role="menuitemcheckbox" data-act="scope-verse" data-v="'+b+'" aria-checked="'+on+'"><i class="box"></i><b>'+vlet(b)+'</b><span class="vsnip lang-'+T.lang+'" dir="'+dir+'">'+esc(tlines[vx[0]].raw)+'</span><span class="small">'+(vx.length>1?'lines '+(vx[0]+1)+'–'+(vx[vx.length-1]+1):'line '+(vx[0]+1))+'</span></button>';
      }
      bar+='<div class="smend"><button class="btn sm" data-act="study-menu">Done</button></div></div>';
    }
    bar+='</div>';
    return '<div class="sbody">'+bar+
      SMODES.map(function(m){var n=studyQueue(m[0],sc).length;return '<button class="sopt" data-act="study-mode" data-v="'+m[0]+'"'+(n?'':' disabled')+'><b>'+m[1]+'</b><span class="small">'+m[2]+'</span><span class="tag">'+n+'</span></button>';}).join("")+
      (confirmAct==="reset"?'<div class="confirm srst"><span>Reset what you marked in this text? Cards and notes stay. This cannot be undone.</span><span><button class="btn danger" data-act="reset-yes">Reset</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>'
        :'<div class="srst"><button class="txtbtn" data-act="reset-ask">Reset progress</button></div>')+'</div>';
  }
  var q=study.q,n=q.length,mn=SMODES.filter(function(m){return m[0]===study.mode;})[0][1];
  var top='<div class="srow"><b>'+mn+'</b><span class="small">'+scopeName(sc)+'</span><span class="small">'+(study.i<n?(study.i+1)+' of '+n:n+' of '+n)+'</span>'+
    '<button class="btn undo" data-act="study-undo"'+(study.hist.length?'':' disabled')+' title="Back to the last card, and take its mark off">↶ Undo</button><button class="link" data-act="study-back">Change</button></div>';
  if(study.i>=n){
    return '<div class="sbody">'+top+'<div class="fcard done"><b>Done.</b><p>Known: '+study.k+' · Study: '+study.s+'</p></div></div><div class="vfoot"><div class="nav2"><button class="btn" data-act="study-back">Choose again</button><button class="btn primary" data-act="layout-close">Close</button></div></div>';
  }
  var key=q[study.i],t=A.byKey.get(key),st=nabuMark(T,key),SS=state.slay.sides;
  var uses=studyOccurrences(T,key),shown=studyRange(T,key),index=uses.findIndex(x=>x.start===shown?.start);
  if(uses.length>1)top+='<button class="btn sm" data-act="study-use">Use '+(index+1)+' of '+uses.length+' · Next occurrence</button>';
  var front=studyFace(T,key,"front"),back=studyFace(T,key,"back"),hasBack=!!back||SS.sound==="back";
  var say=(SS.sound==="front"||(SS.sound==="back"&&study.show))?'<button class="ib say" data-act="say" data-key="'+esc(key)+'"'+(canSay()?'':' disabled')+' aria-label="Hear the term as it appears" title="Hear the term as it appears">'+ICON_SAY+'</button>':'';
  return '<div class="sbody">'+top+'<div class="fcard" role="button" tabindex="0" data-act="study-flip" aria-label="Turn the card"><span class="fterm"><span class="c-form lang-'+T.lang+'" dir="'+dir+'">'+esc(t.form)+'</span>'+say+'</span>'+
    (front?'<span class="fface">'+front+'</span>':'')+
    (study.show?(back?'<span class="fback">'+back+'</span>':''):(hasBack?'<span class="small">Tap to turn</span>':''))+'</div></div>'+
    '<div class="vfoot">'+padHtml(st,true,"study-mark")+'</div>';
}
/* reset progress: every term of this text goes back to unsorted. Cards, translations and notes stay. */
function resetProgress(){
  var T=cur(); if(!T)return;
  T.status={};confirmAct="";save();
  if(study){study.mode=null;study.hist=[];}
  if(A&&!peek)refresh();
  renderDrops();renderLayout();
}
function renderLayout(){
  var el=$("#modal"),T=cur();
  /* the tutorial opens as one view with every step on it, from anywhere, the library included */
  if(layoutOpen==="tips"){
    el.hidden=false;
    el.innerHTML='<div class="mbox tipbox" role="dialog" aria-label="How to use Lexa"><div class="mh"><b>How to use Lexa</b><span class="small">eight steps, top to bottom</span><button class="btn" data-act="layout-close">Close</button></div>'+
      '<div class="tipgrid">'+TOUR.map(function(s,i){return '<button class="tipc" data-act="tour-go" data-i="'+i+'"><i class="num">'+(i+1)+'</i><span class="tipt"><b>'+s.t+'</b><span class="small">'+s.d+'</span></span></button>';}).join("")+'</div>'+
      '<div class="tipf"><span class="small">Pick a step, or go through them in order.</span><button class="btn primary" data-act="tour-go" data-i="0">Start from the top</button></div></div>';
    return;
  }
  if(!layoutOpen||!A||!T){el.hidden=true;el.innerHTML="";return;}
  el.hidden=false;
  var g=el.querySelector(".mgrid,.freq,.sbody"),keep=g?g.scrollTop:0;
  if(layoutOpen==="study"){
    el.innerHTML='<div class="mbox sbox" role="dialog" aria-label="Study"><div class="mh"><b>Study</b><span class="small">'+esc(T.title)+'</span><button class="ib" data-act="study-edit" aria-pressed="'+!!study.edit+'" aria-label="Set what the flashcard shows" title="Set what the front and the back show">'+ICON_PEN+'</button><button class="btn" data-act="layout-close">Close</button></div>'+studyBody(T)+'</div>';
    return;
  }
  if(layoutOpen==="scribe"){
    /* built once and then filled, so a question being typed survives every refresh */
    if(!el.querySelector(".scr"))el.innerHTML='<div class="mbox scr" role="dialog" aria-label="Dictionary, full view"><div class="mh"><b>Dictionary</b><span class="small"></span><button class="ib" data-act="open-layout" data-v="card" aria-label="Edit the card layout" title="Edit the card layout">'+ICON_PEN+'</button><button class="btn" data-act="layout-close">Close</button></div><div class="vbody card" id="lineb"></div><div class="vfoot" id="linef"></div></div>';
    renderLine();return;
  }
  if(layoutOpen==="table"){
    el.innerHTML='<div class="mbox tbox" role="dialog" aria-label="Tables"><div class="mh"><b>Tables</b><span class="small">the data behind '+esc(T.title)+'</span><button class="btn primary" data-act="layout-close">Done</button></div>'+tableBody(T)+'</div>';
    var f=el.querySelector(".freq"); if(f)f.scrollTop=keep;
    return;
  }
  el.innerHTML='<div class="mbox" role="dialog" aria-label="Card layout"><div class="mh"><b>Card layout</b>'+
    '<span class="small">one layout for every card · saved for '+esc(T.language)+'</span><button class="btn primary" data-act="layout-close">Done</button></div>'+
    '<div class="mgrid">'+cardLayoutBody(T)+'</div></div>';
  el.querySelector(".mgrid").scrollTop=keep;
}
function closeWindow(){
  var was=layoutOpen;layoutOpen="";study=null;
  if(peek){render();return;} /* study was opened from the library: back to the library, with its counts fresh */
  renderLayout();
  if(was==="study"&&A)refresh();
}
function studyFromLibrary(id){
  var T=state.texts.find(function(t){return t.id===id;}); if(!T||!T.text)return;
  peek=id;A=analyze(T.text,T.lang,T.language);buildLines();openStudy();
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
  if(side==="front"&&!KEYCAP[k])side="back"; /* only the short parts fit the key card */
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
/* bring the Dictionary on screen if it was hidden; true when the whole screen was redrawn */
function showCard(){ var ck=slotOf("card"); if(ck!=="C"&&state.hid[ck]&&focus!==ck){state.hid[ck]=false;save();renderMain();return true;} return false; }
/* a tap on a term: its key card. A second tap on the same term opens the full card with the Scribe. */
function select(key,n,li,tap){
  var again=tap&&selOn()&&sel.key===key&&sel.n===n;
  sel={key:key,n:n,li:li};
  span=null;state.unit="term";
  if(li!=null&&!isNaN(li)&&tlines[li]){selLine=li;lineErr="";}
  if(!showCard()){markHits();renderCard();renderProg();renderLine();}
  if(again&&layoutOpen!=="scribe")openScribe();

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
    if((s<0||(nabuMark(T,k))===s)&&!(sel&&k===sel.key)){
      el.scrollIntoView({block:"center"});
      select(k,+el.dataset.n,+el.dataset.li);return;
    }
  }
}
function step(d){hop(-1,d);}
/* a tap on a line number or a verse letter: its key card. A second tap on the same one opens the full card with the Scribe. */
function openLine(i,unit,tap){
  if(i<0||i>=tlines.length)return;
  var u=unit||(state.unit==="term"?"line":state.unit);
  var again=tap&&!span&&state.unit===u&&selLine!=null&&tlines[selLine]&&(u==="verse"?tlines[selLine].bi===tlines[i].bi:selLine===i);
  span=null;selLine=i;lineErr="";trErr="";state.unit=u;
  if(!showCard()){markHits();renderCard();renderLine();}
  var r=document.querySelector('[data-line-row="'+i+'"]'); if(r)r.scrollIntoView({block:"nearest"});
  if(again&&layoutOpen!=="scribe")openScribe();
}
function setSpan(a,b){
  span={a:Math.min(a,b),b:Math.max(a,b)};lineErr="";trErr="";
  if(!showCard()){markHits();renderCard();renderLine();}
}
function setStatus(v,keep){
  var T=cur(); if(!selOn())return;
  if(keep&&T.status[sel.key]===v)return;
  var prior=T.status[sel.key],next=prior===v?0:v;
  nabuLastMark={id:T.id,text:T.text,form:sel.key,had:Object.hasOwn(T.status,sel.key),prior,next};
  T.status[sel.key]=next;save();refresh();
}
function chunks(a,n){var out=[];for(var i=0;i<a.length;i+=n)out.push(a.slice(i,i+n));return out;}
