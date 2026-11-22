
/*PURE*/
var HAN=/[㐀-䶿一-鿿]/;
var ARL=/[ء-يٮ-ۓ]/;
var LAT=/[A-Za-zÀ-ɏ]/;
var AR_MARKS=/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

function detectLang(text){
  var han=0,ar=0,lat=0;
  for(var ch of text){
    if(HAN.test(ch))han++; else if(ARL.test(ch))ar++; else if(LAT.test(ch))lat++;
  }
  if(han>0&&han>=ar)return "zh";
  if(ar>0)return "ar";
  return lat>0?"latin":null;
}
function keyOf(seg,lang){
  if(lang==="ar")return seg.replace(AR_MARKS,"");
  if(lang==="latin")return seg.toLowerCase();
  return seg;
}
function isTerm(seg,lang){
  if(lang==="zh")return HAN.test(seg);
  if(lang==="ar")return ARL.test(seg);
  return LAT.test(seg);
}
function segmentLine(line,lang){
  var out=[];
  if(typeof Intl!=="undefined"&&Intl.Segmenter){
    var seg=new Intl.Segmenter(lang==="latin"?undefined:lang,{granularity:"word"});
    for(var s of seg.segment(line))out.push({s:s.segment,w:!!s.isWordLike&&isTerm(s.segment,lang)});
    return out;
  }
  if(lang==="zh"){
    for(var ch of line)out.push({s:ch,w:HAN.test(ch)});
    return out;
  }
  line.split(/(\s+)/).forEach(function(p){ if(p)out.push({s:p,w:!/^\s+$/.test(p)&&isTerm(p,lang)}); });
  return out;
}
function analyze(text,lang){
  var lines=[],freq=new Map(),chars=new Set(),distinct=new Set(),total=0,order=0,lineCount=0,gapRun=0,started=false,hasBig=false,hasAux=false;
  text.replace(/\r/g,"").split("\n").forEach(function(raw){
    var t=raw.trim();
    if(!t){ gapRun++; return; }
    if(started&&gapRun){ lines.push({type:"gap",n:gapRun}); if(gapRun>1)hasBig=true; }
    gapRun=0; started=true;
    if(/^\[.*\]$/.test(t)){ lines.push({type:"label",text:t.slice(1,-1)}); return; }
    var segs=segmentLine(t,lang);
    var has=segs.some(function(x){return x.w;});
    lines.push({type:has?"line":"aux",segs:segs,raw:t});
    if(!has){ hasAux=true; return; }
    lineCount++;
    var sig=[];
    segs.forEach(function(x){
      if(!x.w)return;
      var k=keyOf(x.s,lang),e=freq.get(k);
      if(!e){ e={key:k,form:x.s,count:0,first:order++}; freq.set(k,e); }
      e.count++; total++; sig.push(k);
      if(lang==="zh")for(var ch of x.s)if(HAN.test(ch))chars.add(ch);
    });
    distinct.add(sig.join("\u0001"));
  });
  /* helper lines: a block with exactly one term line lends its other lines (translation, romanization) to that line */
  var block=[];
  function flush(){
    var term=block.filter(function(l){return l.type==="line";}),aux=block.filter(function(l){return l.type==="aux";});
    if(term.length===1&&aux.length){ term[0].help=aux.map(function(l){return l.raw;}); aux.forEach(function(l){l.att=true;}); }
    block=[];
  }
  lines.forEach(function(l){ if(l.type==="gap"||l.type==="label")flush(); else block.push(l); });
  flush();
  var terms=Array.from(freq.values()).sort(function(a,b){return b.count-a.count||a.first-b.first;});
  var cum=0,k50=null,k80=null;
  terms.forEach(function(t,i){
    t.rank=i+1; cum+=t.count; t.cum=cum/total;
    if(k50===null&&t.cum>=0.5)k50=i+1;
    if(k80===null&&t.cum>=0.8)k80=i+1;
  });
  return {lines:lines,terms:terms,byKey:freq,total:total,chars:chars.size,lineCount:lineCount,distinct:distinct.size,
    hasBig:hasBig,hasAux:hasAux,once:terms.filter(function(t){return t.count===1;}).length,k50:k50,k80:k80};
}
function extractJson(text){
  if(typeof text!=="string")return text;
  var a=text.indexOf("["),b=text.lastIndexOf("]");
  if(a<0||b<=a)return null;
  try{return JSON.parse(text.slice(a,b+1));}catch(e){return null;}
}
/*ENDPURE*/
