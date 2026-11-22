/* Il Canto degli Italiani: Goffredo Mameli, 1847. Public domain. Refrain after each stanza, as sung in full. */
var RIT="Stringiamci a coorte,\nsiam pronti alla morte.\nSiam pronti alla morte,\nl’Italia chiamò.";
var INNO=[
"Fratelli d’Italia,\nl’Italia s’è desta,\ndell’elmo di Scipio\ns’è cinta la testa.\nDov’è la Vittoria?\nLe porga la chioma,\nché schiava di Roma\nIddio la creò.",
"Noi fummo da secoli\ncalpesti, derisi,\nperché non siam popolo,\nperché siam divisi.\nRaccolgaci un’unica\nbandiera, una speme:\ndi fonderci insieme\ngià l’ora suonò.",
"Uniamoci, amiamoci,\nl’unione e l’amore\nrivelano ai popoli\nle vie del Signore.\nGiuriamo far libero\nil suolo natio:\nuniti, per Dio,\nchi vincer ci può?",
"Dall’Alpi a Sicilia\ndovunque è Legnano,\nogn’uom di Ferruccio\nha il core, ha la mano,\ni bimbi d’Italia\nsi chiaman Balilla,\nil suon d’ogni squilla\ni Vespri suonò.",
"Son giunchi che piegano\nle spade vendute:\ngià l’Aquila d’Austria\nle penne ha perdute.\nIl sangue d’Italia,\nil sangue Polacco,\nbevé, col cosacco,\nma il cor le bruciò."
].map(function(s){return s+"\n\n"+RIT;}).join("\n\n");

/* La Marseillaise: Rouget de Lisle, 1792; the seventh couplet was added the same year. Public domain. Refrain after each couplet. */
var REFR="Aux armes, citoyens,\nformez vos bataillons,\nmarchons, marchons !\nQu’un sang impur\nabreuve nos sillons !";
var MARS=[
"Allons enfants de la Patrie,\nle jour de gloire est arrivé !\nContre nous de la tyrannie,\nl’étendard sanglant est levé,\nl’étendard sanglant est levé,\nentendez-vous dans les campagnes\nmugir ces féroces soldats ?\nIls viennent jusque dans vos bras\négorger vos fils, vos compagnes !",
"Que veut cette horde d’esclaves,\nde traîtres, de rois conjurés ?\nPour qui ces ignobles entraves,\nces fers dès longtemps préparés ?\nFrançais, pour nous, ah ! quel outrage !\nQuels transports il doit exciter !\nC’est nous qu’on ose méditer\nde rendre à l’antique esclavage !",
"Quoi ! des cohortes étrangères\nferaient la loi dans nos foyers !\nQuoi ! ces phalanges mercenaires\nterrasseraient nos fiers guerriers !\nGrand Dieu ! par des mains enchaînées\nnos fronts sous le joug se ploieraient !\nDe vils despotes deviendraient\nles maîtres de nos destinées !",
"Tremblez, tyrans et vous perfides,\nl’opprobre de tous les partis,\ntremblez ! vos projets parricides\nvont enfin recevoir leurs prix !\nTout est soldat pour vous combattre,\ns’ils tombent, nos jeunes héros,\nla terre en produit de nouveaux,\ncontre vous tout prêts à se battre !",
"Français, en guerriers magnanimes,\nportez ou retenez vos coups !\nÉpargnez ces tristes victimes,\nà regret s’armant contre nous.\nMais ces despotes sanguinaires,\nmais ces complices de Bouillé,\ntous ces tigres qui, sans pitié,\ndéchirent le sein de leur mère !",
"Amour sacré de la Patrie,\nconduis, soutiens nos bras vengeurs !\nLiberté, Liberté chérie,\ncombats avec tes défenseurs !\nSous nos drapeaux, que la victoire\naccoure à tes mâles accents !\nQue tes ennemis expirants\nvoient ton triomphe et notre gloire !",
"Nous entrerons dans la carrière\nquand nos aînés n’y seront plus ;\nnous y trouverons leur poussière\net la trace de leurs vertus.\nBien moins jaloux de leur survivre\nque de partager leur cercueil,\nnous aurons le sublime orgueil\nde les venger ou de les suivre !"
].map(function(s){return s+"\n\n"+REFR;}).join("\n\n");

/* Saluti: a short lesson, written for this draft. Each verse is one situation: meeting, asking after someone, courtesy, leaving. */
var SALUTI="Ciao!\nBuongiorno, signora.\nBuonasera a tutti.\nPiacere, mi chiamo Anna.\n\nCome stai?\nBene, grazie. E tu?\nNon c’è male.\nSono un po’ stanco.\n\nPer favore.\nGrazie mille.\nPrego.\nScusi, non ho capito.\n\nArrivederci.\nA presto!\nBuonanotte.\nCi vediamo domani.";
var DEFAULTS=[
  {id:"jawaz",title:"جواز سفر",sub:"Passport · Mahmoud Darwish",language:"Arabic",lang:"ar",audio:""},
  {id:"yijianmei",title:"一剪梅",sub:"Yi Jian Mei · Fei Yu-ching",language:"Chinese",lang:"zh",audio:"https://www.youtube.com/watch?v=UFQkmCDa93o"},
  {id:"redsun",title:"Red Sun in the Sky",sub:"Tu Honggang",language:"Chinese",lang:"zh",audio:""},
  {id:"inno",title:"Il Canto degli Italiani",sub:"Goffredo Mameli · 1847",language:"Italian",lang:"latin",audio:"https://www.youtube.com/watch?v=WBCEsNUYKjk",tags:["anthem","song"],text:INNO},
  {id:"marseillaise",title:"La Marseillaise",sub:"Rouget de Lisle · 1792",language:"French",lang:"latin",audio:"https://www.youtube.com/watch?v=tK7B9ItKjoo",tags:["anthem","song"],text:MARS},
  {id:"saluti",title:"Saluti",sub:"Lesson · greetings",language:"Italian",lang:"latin",audio:"",tags:["lesson"],text:SALUTI}
];
var LANGUAGES=["Arabic","Chinese","Italian","Spanish","French","German","English","Other"];
var STATES=["Unsorted","Study","Known"];
var SORTS=[["opened","Last opened"],["added","Added"],["az","A–Z"],["progress","Progress"],["language","Language"]];
var STORE="clickable-reader-v0";
var state=null;
var LSORTS=[["freq","Frequency"],["read","Reading order"],["az","A–Z"],["state","State"]];
var PARTS=[[1,"Term",null],[2,"Transliteration","tr"],[3,"Sound","sound"],[4,"Image","image"],[5,"Translation","meaning"],[6,"Grammar tag","lemma"],[7,"Forms","root"],[8,"Grammar","form"],[9,"Interpretation","context"],[10,"Your call",null],[11,"My note","note"],[12,"Terms","chips"],[13,"From the text","help"]];
var SIDEKEYS=["tr","sound","image","meaning","lemma","root","form","context","note","chips","help"];
/* one layout for every card. Most parts belong to a term card; two belong to the card of a line, a verse or the text; two are on every card. */
var SCOPE={tr:"term",sound:"term",image:"term",meaning:"all",lemma:"term",root:"term",form:"term",context:"all",note:"term",chips:"line · verse",help:"line · verse"};
/* the parts short enough to sit on the key card, around the term */
var KEYCAP={tr:1,sound:1,meaning:1,lemma:1};
var ZONES=[["front","Key card","What shows while you read."],["back","Full card","Shows when the card is opened, with the Scribe."],["off","Hidden","Not on the card."]];
var LPARTS=[[1,"The line’s terms","chips"],[2,"Translation","m"],[3,"Grammar","s"],[4,"Interpretation","i"],[5,"Help lines from the text","help"]];
var HUES=[168,28,265,205,340,95,48,230];
var CARDV=10;
var storageOk=true,A=null,sel=null,selLine=null,tlines=[],sampleFn=null,sampleState="pending",
    busy=null,lineBusy=false,errMsg="",lineErr="",blobs={},drop="",confirmAct="",rmode="line",editing=false,layoutOpen="",
    focus="",lq="",playerOpen="",embedBlocked=false,playerSig="";

function $(q){return document.querySelector(q);}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function scriptOf(language,text){
  if(language==="Arabic")return "ar";
  if(language==="Chinese")return (text&&!HAN.test(text))?"latin":"zh";
  if(language==="Other"&&text)return detectLang(text)||"latin";
  return "latin";
}
function languageOf(script){return script==="ar"?"Arabic":script==="zh"?"Chinese":"Other";}
function defLayout(script){
  var nl=script!=="latin";
  return {v:16,pad:true,above:nl,sides:{tr:nl?"front":"off",sound:"front",image:"off",meaning:"front",lemma:"front",root:"back",form:"back",context:"back",note:"back",chips:"back",help:"back"}};
}
function fixLayout(L,owner=state){
  if(!L.sides){
    var back=L.meaningTap!==false?"back":"front";
    L.sides={tr:L.tr?"front":"off",media:L.media?"front":"off",meaning:back,lemma:L.lemma?back:"off",root:L.root?back:"off",form:L.form?back:"off",context:L.context?back:"off",intext:L.intext?"front":"off",note:L.note?"front":"off"};
  }
  if(!(L.v>=9)){
    /* 0.9: sound and image are two parts; the dictionary entry sits beside the term */
    if(L.sides.media)L.sides.sound=L.sides.image=L.sides.media;
    delete L.sides.media;
    L.sides.lemma="front";L.v=9;
  }
  if(!(L.v>=10)){
    /* 0.10: the Forms row (root and standard forms) is on for every language */
    if(L.sides.root==="off"||!L.sides.root)L.sides.root="back";
    L.v=10;
  }
  if(!(L.v>=11)){
    /* 0.11: frequency lives in the table, not on the card */
    delete L.sides.intext;L.v=11;
  }
  if(!(L.v>=12)){
    /* 0.12: the card keeps to what a table can fill. Context moves to the Scribe; the translation sits right of the term; the sound icon is on; the Study/Known pad can be hidden */
    delete L.sides.context;L.sides.meaning="front";
    if(!L.sides.sound||L.sides.sound==="off")L.sides.sound="front";
    if(L.pad==null)L.pad=true;
    L.v=12;
  }
  if(!(L.v>=14)){
    /* 0.14: the key card shows while reading; everything else is in the full card, which opens with the Scribe. Context returns, in the full card. */
    if(!L.sides.context||L.sides.context==="off")L.sides.context="back";
    Object.keys(L.sides).forEach(function(k){ if(L.sides[k]==="front"&&!KEYCAP[k])L.sides[k]="back"; });
    L.v=14;
  }
  if(!(L.v>=16)){
    /* 0.16: one layout for every card. What the separate analysis layout held (the terms of a line, the help lines) moves into it. */
    var LL0=null; if(owner?.lineLay)Object.keys(owner.layouts||{}).forEach(function(n){ if(owner.layouts[n]===L)LL0=owner.lineLay[n]; });
    L.sides.chips=LL0&&LL0.chips===false?"off":"back";
    L.sides.help=LL0&&LL0.help===false?"off":"back";
    L.v=16;
  }
  SIDEKEYS.forEach(function(k){if(!L.sides[k])L.sides[k]="off";});
  return L;
}
function layoutOf(T){ if(!state.layouts[T.language])state.layouts[T.language]=defLayout(T.lang); return fixLayout(state.layouts[T.language]); }
function lineLayOf(T){ if(!state.lineLay[T.language])state.lineLay[T.language]={chips:true,m:true,s:true,i:true,help:true}; return state.lineLay[T.language]; }
function blank(d){return {id:d.id,title:d.title,sub:d.sub||"",language:d.language||"Other",lang:d.lang||"latin",tags:(d.tags||[]).slice(),text:d.text||"",audio:d.audio||"",gloss:{},status:{},helpers:false,size:d.lang==="ar"?28:26,order:"read",lines:{},notes:{},added:Date.now(),opened:0};}
var peek=null; /* a text being studied from the library, without opening it */
function cur(){var id=peek||state.view;return state.texts.find(function(t){return t.id===id;})||null;}
function load(){
  var raw=null;
  try{raw=JSON.parse(localStorage.getItem(STORE)||"null");}catch(e){storageOk=false;}
  if(raw&&raw.v===3&&Array.isArray(raw.texts))state=raw;
  else{
    state={v:3,view:"library",seed8:1,seed8b:1,seed9:1,seed13:1,texts:DEFAULTS.map(function(d){
      var t=blank(d),o=raw&&raw.slots&&raw.slots[d.id];
      if(o){ t.text=o.text||""; t.lang=o.lang||t.lang; if(o.audio!=null)t.audio=o.audio; t.gloss=o.gloss||{}; t.status=o.status||{}; t.helpers=!!o.helpers; if(o.size)t.size=o.size; }
      return t;
    })};
  }
  /* 0.8: the anthem joins the library once; taking it out keeps it out */
  if(!state.seed8){ state.seed8=1; if(!state.texts.some(function(t){return t.id==="inno";}))state.texts.push(blank(DEFAULTS[3])); }
  if(!state.seed8b){ state.seed8b=1; var inno=state.texts.find(function(t){return t.id==="inno";}); if(inno&&!inno.audio)inno.audio=DEFAULTS[3].audio; }
  if(!state.seed9){ state.seed9=1; if(!state.texts.some(function(t){return t.id==="marseillaise";}))state.texts.push(blank(DEFAULTS[4])); }
  /* 0.13: one lesson joins the library once, to test a lesson as a text; taking it out keeps it out */
  if(!state.seed13){ state.seed13=1; if(!state.texts.some(function(t){return t.id==="saluti";}))state.texts.push(blank(DEFAULTS[5])); }
  if(state.sys!=="de")state.sys="en";
  /* 0.14: two views in two places. The Scribe is no longer a view: it opens over the screen with the full card. */
  /* 0.15: the Dictionary is a side panel, left or right of the text. The two views no longer trade places: the panel changes side. */
  if(state.flip==null)state.flip=!!(state.slots&&state.slots.L==="text"&&state.slots.C==="card");
  state.slots={L:"card",C:"text"};
  /* library filters: any number of languages and tags */
  /* filter categories: Language is built in; the others are the user's own. The first one holds every tag written without a category. */
  if(!Array.isArray(state.cats))state.cats=["Text type"];
  if(!state.lfl)state.lfl={langs:[],tags:state.tagFilter?[state.tagFilter]:[]};
  fixTags(state);
  /* what a flashcard shows on its front and on its back */
  if(!state.slay||state.slay.v!==15)state.slay={v:15,sides:{sound:"front",tr:"back",meaning:"back",tag:"back",forms:"back",line:"back",ltr:"back"}};
  if(!state.hid)state.hid={L:!!state.hideL,R:!!state.hideR};
  if(["term","line","verse"].indexOf(state.unit)<0)state.unit="line";
  if(!state.model)state.model="sonnet";
  if(!state.sort)state.sort="opened";
  if(!state.lsort)state.lsort="freq";
  if(!state.layouts)state.layouts={};
  if(!state.lineLay)state.lineLay={};
  if(!state.tagc)state.tagc={};
  state.texts.forEach(function(T,i){
    T.lines=T.lines||{}; T.notes=T.notes||{}; T.tags=T.tags||[]; if(!T.order)T.order="read";
    if(!T.lang)T.lang="latin";
    if(!T.language)T.language=languageOf(T.lang);
    if(!T.added)T.added=Date.now()-i; if(!T.opened)T.opened=0;
    if(!state.layouts[T.language]){
      var L=defLayout(T.lang),c=state.card;
      if(c&&c.tr!=null){ L.above=c.above!==false&&T.lang!=="latin"; L.sides.tr=(c.tr&&T.lang!=="latin")?"front":"off"; }
      state.layouts[T.language]=L;
    }
  });
  Object.keys(state.layouts).forEach(function(k){fixLayout(state.layouts[k]);});
  if(state.view!=="library"&&state.view!=="add"&&!cur())state.view="library";
}
function save(){try{localStorage.setItem(STORE,JSON.stringify(state));storageOk=true;}catch(e){storageOk=false;} $("#banner").hidden=storageOk;}
function okUrl(u){return /^https?:\/\/\S+$/i.test(u||"");}
function host(u){try{return new URL(u).hostname.replace(/^www\./,"");}catch(e){return "link";}}
function ytId(u){var m=/(?:youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(u||"");return m?m[1]:"";}
function dirOf(lang){return lang==="ar"?"rtl":"ltr";}
function tallyOf(T,a){
  var k=0,l=0,kt=0,lt=0,ut=0;
  a.terms.forEach(function(t){ var v=nabuMark(T,t.key); if(v===2){k+=t.count;kt++;} else if(v===1){l+=t.count;lt++;} else ut++; });
  return {pct:a.total?Math.round(k/a.total*100):0,lpct:a.total?Math.round(l/a.total*100):0,knownTok:k,learnTok:l,known:kt,learn:lt,unsorted:ut};
}
/* a tag is a value in a filter (a category), and is stored with it: "Text type: song". Written alone it goes to the first filter.
   Language is a filter like the others; a text has one main language, which sets its script, voice and card layout, and may have more. */
function langCat(){return state.langCat||"Language";}
function langsOf(T){var out=[T.language];(T.also||[]).forEach(function(n){if(out.indexOf(n)<0)out.push(n);});return out;}
function listOf(s){var out=[];String(s||"").split(",").forEach(function(x){x=x.trim();if(!x)return;x=x.charAt(0).toUpperCase()+x.slice(1);if(out.indexOf(x)<0)out.push(x);});return out;}
function normTag(x,cat){
  x=String(x||"").trim(); if(!x)return "";
  var i=x.indexOf(":"),c=cat,v=x;
  if(i>0){c=x.slice(0,i).trim();v=x.slice(i+1).trim(); if(!v)return "";}
  if(!c){ if(!state.cats.length)state.cats.push("Tags"); c=state.cats[0]; }
  if(c.toLowerCase()===langCat().toLowerCase())return langCat()+": "+listOf(v)[0];
  var have=state.cats.filter(function(n){return n.toLowerCase()===c.toLowerCase();})[0];
  if(have)c=have; else state.cats.push(c);
  return c+": "+v;
}
function parseTags(s,cat){var out=[];String(s||"").split(",").forEach(function(x){x=normTag(x,cat);if(x&&out.indexOf(x)<0)out.push(x);});return out;}
function tagCat(g){var i=g.indexOf(":");return i>0?g.slice(0,i).trim():(state.cats[0]||"");}
function tagVal(g){var i=g.indexOf(":");return i>0?g.slice(i+1).trim():g;}
function valsOf(T,cat){return T.tags.filter(function(g){return tagCat(g)===cat;}).map(tagVal);}
/* tags go onto the text; a tag in the Language filter is one more language of the text */
function putTags(X,list,replace){
  if(replace)X.tags=[];
  X.also=X.also||[];
  list.forEach(function(g){
    if(tagCat(g)===langCat()){var n=tagVal(g); if(n!==X.language&&X.also.indexOf(n)<0)X.also.push(n);}
    else if(X.tags.indexOf(g)<0)X.tags.push(g);
  });
}
/* 0.17: every tag carries its filter. Tags written before that belong to the first filter. */
function fixTags(state){
  if(!Array.isArray(state.cats))state.cats=["Text type"];
  state.tagc=state.tagc||{};
  var bare=false;
  state.texts.forEach(function(T){ if(!Array.isArray(T.also))T.also=[]; if(T.tags.some(function(g){return g.indexOf(":")<=0;}))bare=true; });
  if(!bare)return;
  if(!state.cats.length)state.cats.push("Text type");
  var first=state.cats[0],mv=function(g){return g.indexOf(":")>0?g:first+": "+g;};
  state.texts.forEach(function(T){T.tags=T.tags.map(mv);});
  Object.keys(state.tagc).forEach(function(g){ if(g.indexOf(":")<=0){ if(state.tagc[first+": "+g]==null)state.tagc[first+": "+g]=state.tagc[g]; delete state.tagc[g]; } });
  if(state.lfl)state.lfl.tags=state.lfl.tags.map(mv);
}
/* renaming and deleting a filter, moving a tag to another filter */
function retag(from,to){
  if(from===to)return;
  state.texts.forEach(function(T){ var i=T.tags.indexOf(from); if(i<0)return; if(T.tags.indexOf(to)>=0)T.tags.splice(i,1); else T.tags[i]=to; });
  if(state.tagc[from]!=null){ if(state.tagc[to]==null)state.tagc[to]=state.tagc[from]; delete state.tagc[from]; }
  state.lfl.tags=state.lfl.tags.map(function(g){return g===from?to:g;}).filter(function(g,i,a){return a.indexOf(g)===i;});
}
function allTags(){var o=[];state.texts.forEach(function(T){T.tags.forEach(function(g){if(o.indexOf(g)<0)o.push(g);});});return o;}
function catTaken(n,but){n=n.toLowerCase();return (but!==langCat()&&langCat().toLowerCase()===n)||state.cats.some(function(c){return c!==but&&c.toLowerCase()===n;});}
function renameCat(old,nw){
  nw=String(nw||"").trim().replace(/[:,]/g,"");
  if(!nw||nw===old||catTaken(nw,old))return false;
  if(old===langCat()){
    Object.keys(state.tagc).forEach(function(g){ if(g.indexOf(":")>0&&tagCat(g)===old){state.tagc[nw+": "+tagVal(g)]=state.tagc[g];delete state.tagc[g];} });
    state.langCat=nw;save();return true;
  }
  var i=state.cats.indexOf(old); if(i<0)return false;
  var mine=allTags().filter(function(g){return tagCat(g)===old;});
  state.cats[i]=nw;
  mine.forEach(function(g){retag(g,nw+": "+tagVal(g));});
  save();return true;
}
function moveTag(g,cat){ if(!g||cat===langCat()||tagCat(g)===cat||state.cats.indexOf(cat)<0)return; retag(g,cat+": "+tagVal(g)); save(); }
function delCat(name){
  var i=state.cats.indexOf(name); if(i<0)return;
  state.texts.forEach(function(T){T.tags=T.tags.filter(function(g){return tagCat(g)!==name;});});
  state.lfl.tags=state.lfl.tags.filter(function(g){return tagCat(g)!==name;});
  state.cats.splice(i,1);save();
}
function tagHue(g){ if(state.tagc[g]==null)state.tagc[g]=Object.keys(state.tagc).length%HUES.length; return HUES[state.tagc[g]%HUES.length]; }
function tagChip(g,id){return '<span class="tag tc" style="--h:'+tagHue(g)+'" title="'+esc(tagCat(g)+": "+tagVal(g))+'">'+esc(tagVal(g))+'<button data-act="tag-del" data-id="'+esc(id)+'" data-tag="'+esc(g)+'" aria-label="Remove tag '+esc(g)+'">×</button></span>';}
/* adding a tag: a quiet "+ tag" that turns into a box when tapped */
var tagEdit="",libEdit=false,catPick="",catConfirm="";
function tagAdd(id){return tagEdit===id?'<input type="text" class="tagin" data-tagin="'+esc(id)+'" placeholder="tag" aria-label="New tag">':'<button class="tagplus" data-act="tag-open" data-id="'+esc(id)+'" aria-label="Add a tag" title="Add a tag">+ tag</button>';}

/* ---------- top rows, player, library, add ---------- */
function renderTop(){
  var T=cur(),inText=!!(T&&A),row=$("#crumb"),c="";
  $("#gear").hidden=false;
  $("#gear").setAttribute("aria-pressed",drop==="more");$("#bulb").setAttribute("aria-pressed",layoutOpen==="tips");
  $("#banner").hidden=storageOk;
  row.hidden=state.view==="library";
  if(!row.hidden){
    c='<button class="btn tolib" data-act="library">← Library</button>';
    if(T){
      c+='<b>'+esc(T.title)+'</b>'+(T.sub?'<small>'+esc(T.sub)+'</small>':'');
      /* the source sits at the far end of the row, as an icon: a play mark for a video or a song, a link mark for anything else */
      if(inText)c+=okUrl(T.audio)?'<a class="ib src" href="'+esc(T.audio)+'" target="_blank" rel="noopener" aria-label="Open the source: '+esc(host(T.audio))+'" title="Open the source: '+esc(host(T.audio))+'">'+(/(youtube\.com|youtu\.be|vimeo\.com|soundcloud\.com|spotify\.com)$/i.test(host(T.audio))?ICON_PLAY:ICON_LINK)+'</a>'
        :'<button class="ib src add" data-act="more" aria-label="Add a source link" title="Add a source link">'+ICON_LINK+'</button>';
    }else c+='<b>New text</b>';
    row.innerHTML=c;
  }
  renderPlayer();
}
function renderPlayer(){
  var el=$("#player"),T=cur(),h="",sig="";
  if(T&&A){
    var y=ytId(T.audio),lk='<a href="'+esc(T.audio)+'" target="_blank" rel="noopener">Open on YouTube ↗</a>';
    if(playerOpen===T.id&&y){
      sig+="y"+y+embedBlocked;
      h+=embedBlocked?'<div class="small"><b>The player was blocked.</b> This viewer does not let a page show players from other sites, so the video cannot sit inside Lexa here. It will once Lexa runs on its own address. '+lk+'</div>'
        :'<iframe src="https://www.youtube-nocookie.com/embed/'+y+'?rel=0" title="YouTube player" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="small"><b>Embed test.</b> If this box stays empty, the viewer is blocking players from other sites. '+lk+'</div>';
      h+='<button class="ib" data-act="close-player" aria-label="Close the player" title="Close">×</button>';
    }
    if(blobs[T.id]){sig+="b"+blobs[T.id];h+='<audio controls src="'+blobs[T.id]+'"></audio>';}
  }
  if(sig===playerSig)return;
  playerSig=sig;el.hidden=!h;el.innerHTML=h;
}
function libCard(T){
  var stat,prog="",LC=langCat();
  if(T.text){
    var a=analyze(T.text,T.lang,T.language),y=tallyOf(T,a),k=y.knownTok/(a.total||1)*100,l=y.learnTok/(a.total||1)*100,kr=Math.round(k),inside=k>=14;
    stat=a.terms.length+' terms · '+a.lineCount+' lines';
    /* the same bar as in the text, along the bottom of the card; the bar takes the whole row and opens the study window */
    prog='<div class="lc-prog"><button class="hbar" data-act="lib-study" data-id="'+esc(T.id)+'" aria-label="'+kr+' percent of tokens marked Known. Open Study" title="Study this text"><i class="p2" style="width:'+k.toFixed(2)+'%">'+(inside?'<b>'+kr+'% marked Known</b>':'')+'</i>'+(inside?'':'<b class="out">'+kr+'% marked Known</b>')+'<i class="p1" style="width:'+l.toFixed(2)+'%"></i></button></div>';
  }else stat='No text yet. Open to add it.';
  return '<div class="libcard"><button class="lc-main" data-open="'+esc(T.id)+'"><span><b>'+esc(T.title)+'</b>'+(T.sub?'<small>'+esc(T.sub)+'</small>':'')+'<small class="stat">'+stat+'</small></span></button>'+
    '<div class="lc-tags">'+langsOf(T).map(function(n,i){return '<span class="tag tc lng" style="--h:'+tagHue(LC+": "+n)+'" title="'+esc(LC+": "+n)+'">'+esc(n)+(i?'<button data-act="also-del" data-id="'+esc(T.id)+'" data-v="'+esc(n)+'" aria-label="Remove '+esc(n)+'">×</button>':'')+'</span>';}).join("")+
    T.tags.map(function(g){return tagChip(g,T.id);}).join("")+tagAdd(T.id)+'</div>'+prog+'</div>';
}
function pctOf(T){ if(!T.text)return -1; var a=analyze(T.text,T.lang,T.language); return tallyOf(T,a).knownTok/(a.total||1); }
/* library: two controls that never move. Filter on the left opens a panel over the list; what is switched on shows in its own row of chips. Sort sits on the right.
   Every filter is built the same, Language included: a name and its tags. Editing renames and deletes filters and moves tags between them. */
function libraryView(){
  fixTags(state);
  var F=state.lfl,s=state.sort,LC=langCat(),langs=[],lc={},tc={},byCat={};
  state.cats.forEach(function(c){byCat[c]=[];});
  state.texts.forEach(function(T){
    langsOf(T).forEach(function(n){ if(langs.indexOf(n)<0)langs.push(n); lc[n]=(lc[n]||0)+1; });
    T.tags.forEach(function(g){var c=tagCat(g); if(!byCat[c]){byCat[c]=[];state.cats.push(c);} if(byCat[c].indexOf(g)<0)byCat[c].push(g); tc[g]=(tc[g]||0)+1;});
  });
  langs.sort();state.cats.forEach(function(c){byCat[c].sort();});
  F.tags=F.tags.filter(function(g){return tc[g];});F.langs=F.langs.filter(function(g){return lc[g];});
  /* within a filter any match counts; across filters every one must match */
  var want={};F.tags.forEach(function(g){var c=tagCat(g);(want[c]=want[c]||[]).push(g);});
  var list=state.texts.filter(function(T){
    return (!F.langs.length||langsOf(T).some(function(n){return F.langs.indexOf(n)>=0;}))&&Object.keys(want).every(function(c){return T.tags.some(function(g){return want[c].indexOf(g)>=0;});});
  });
  if(s==="az")list.sort(function(a,b){return a.title.localeCompare(b.title);});
  else if(s==="added")list.sort(function(a,b){return b.added-a.added;});
  else if(s==="progress"){var p={};list.forEach(function(T){p[T.id]=pctOf(T);});list.sort(function(a,b){return p[b.id]-p[a.id];});}
  else if(s==="language")list.sort(function(a,b){return a.language.localeCompare(b.language)||b.opened-a.opened;});
  else list.sort(function(a,b){return b.opened-a.opened||b.added-a.added;});
  if(state.sortRev)list.reverse();
  var n=F.langs.length+F.tags.length,open=libopen==="filter";
  var chip=function(g,v,label,hk){return '<button class="tag on tc" style="--h:'+tagHue(hk)+'" data-act="lf-toggle" data-g="'+g+'" data-v="'+esc(v)+'" aria-label="Remove the filter '+esc(label)+'">'+esc(label)+' <span aria-hidden="true">×</span></button>';};
  var rowOf=function(name,isLang,vals){
    var body;
    if(libEdit){
      body=vals.map(function(x){
        return isLang?'<span class="tag tc fixed" style="--h:'+tagHue(x.g)+'">'+esc(x.label)+' · '+x.n+'</span>'
          :'<button class="tag tc mv'+(catPick===x.g?' picked':'')+'" style="--h:'+tagHue(x.g)+'" draggable="true" data-act="tag-pick" data-tag="'+esc(x.g)+'" aria-pressed="'+(catPick===x.g)+'" title="Drag to another filter, or tap it and choose where it goes">'+esc(x.label)+' · '+x.n+'</button>';
      }).join("")+(catPick&&!isLang&&tagCat(catPick)!==name?'<button class="btn sm" data-act="cat-drop" data-v="'+esc(name)+'">Move “'+esc(tagVal(catPick))+'” here</button>':'');
      return '<div class="fgroup ed"'+(isLang?'':' data-drop="'+esc(name)+'"')+'><input type="text" class="catname" data-v="'+esc(name)+'" value="'+esc(name)+'" aria-label="Name of this filter">'+
        '<span class="fvals">'+(body||'<span class="small">Empty</span>')+'</span>'+
        (isLang?'<span class="catx"></span>':'<button class="ib catx" data-act="cat-del" data-v="'+esc(name)+'" aria-label="Delete the filter '+esc(name)+'" title="Delete this filter">×</button>')+'</div>'+
        (catConfirm===name?'<div class="confirm"><span>Delete “'+esc(name)+'” and its '+vals.length+(vals.length===1?' tag':' tags')+'? The texts stay. This cannot be undone.</span><span><button class="btn danger" data-act="cat-del-yes" data-v="'+esc(name)+'">Delete</button> <button class="btn" data-act="cat-del-no">Keep</button></span></div>':'');
    }
    body=vals.map(function(x){return '<span class="tagf" style="--h:'+tagHue(x.g)+'"><button class="tag tc" data-act="lf-toggle" data-g="'+(isLang?"langs":"tags")+'" data-v="'+esc(x.v)+'" aria-pressed="'+x.on+'">'+esc(x.label)+' · '+x.n+'</button><button class="swatch" data-act="tag-color" data-tag="'+esc(x.g)+'" aria-label="Change the colour of '+esc(x.label)+'" title="Change colour"></button></span>';}).join("");
    return '<div class="fgroup"><b>'+esc(name)+'</b><span class="fvals">'+(body||'<span class="small">Empty</span>')+'</span></div>';
  };
  var h='<div class="page"><div class="col"><div><h2>Your library</h2><div class="small">Songs, poems, articles, lessons: anything to read and understand.</div></div>'+
    '<button class="addbig" data-act="add">+ Add a text</button><div class="lctl">'+
    '<div class="lbar"><div class="lbar-l"><button class="btn fbtn" data-act="libopen" data-v="filter" aria-expanded="'+open+'">Filter</button><span class="lcount">'+(n?list.length+' of '+state.texts.length:state.texts.length)+' texts</span></div>'+
    '<div class="lbar-r"><label class="sortl" for="lib-sort">Sort</label><select id="lib-sort" data-act="sort-sel">'+SORTS.map(function(x){return '<option value="'+x[0]+'"'+(s===x[0]?" selected":"")+'>'+x[1]+'</option>';}).join("")+'</select>'+
    '<button class="ib" data-act="sort-rev" aria-label="Reverse the order" title="Reverse the order" aria-pressed="'+!!state.sortRev+'">'+(state.sortRev?"↑":"↓")+'</button></div></div>'+
    '<div class="lchips">'+(n?F.langs.map(function(v){return chip("langs",v,v,LC+": "+v);}).join("")+F.tags.map(function(v){return chip("tags",v,tagVal(v),v);}).join("")+'<button class="txtbtn" data-act="lf-clear">Clear</button>':'<span class="small">No filters</span>')+'</div>';
  if(open){
    h+='<div class="fpanel'+(libEdit?' editing':'')+'">'+rowOf(LC,true,langs.map(function(x){return {g:LC+": "+x,v:x,label:x,n:lc[x],on:F.langs.indexOf(x)>=0};}));
    state.cats.forEach(function(c){ h+=rowOf(c,false,byCat[c].map(function(g){return {g:g,v:g,label:tagVal(g),n:tc[g],on:F.tags.indexOf(g)>=0};})); });
    if(libEdit)h+='<div class="fgroup fnew"><b>New filter</b><span class="fvals"><input type="text" id="cat-new" placeholder="Level, Topic, Source…" aria-label="Name of a new filter"><button class="btn sm" data-act="cat-add">Add</button></span></div>';
    h+='<div class="fend"><button class="txtbtn" data-act="lib-edit" aria-pressed="'+libEdit+'">'+(libEdit?'Finish editing':'Edit filters')+'</button><button class="btn sm" data-act="libopen" data-v="filter">Done</button></div></div>';
  }
  h+='</div>';
  var last=null;
  list.forEach(function(T){
    if(s==="language"&&T.language!==last){last=T.language;h+='<h3>'+esc(last)+'</h3>';}
    h+=libCard(T);
  });
  if(!list.length)h+='<div class="empty"><b>No text matches these filters.</b><p><button class="btn" data-act="lf-clear">Clear the filters</button></p></div>';
  return h+'</div></div>';
}
function langOptions(sel,withAuto){
  return (withAuto?'<option value="">Choose a source language</option>':'')+LANGUAGES.map(function(n){return '<option value="'+n+'"'+(n===sel?" selected":"")+'>'+n+'</option>';}).join("");
}
function pasteView(T){
  var h='<div class="page"><div class="col"><section class="paste">';
  h+='<h2>'+(T?'Bring the text of '+esc(T.title):'Add a text')+'</h2>';
  h+='<div class="row" style="margin:8px 0 10px"><label for="new-title">Title</label><input type="text" id="new-title" value="'+esc(T?T.title:"")+'" placeholder="Song, poem or article"><label for="new-sub">By</label><input type="text" id="new-sub" value="'+esc(T?T.sub:"")+'" placeholder="optional"></div>';
  h+='<div class="row catrow" style="margin:0 0 10px"><label for="new-lang">'+esc(langCat())+'</label><select id="new-lang">'+langOptions(T?T.language:"",true)+'</select><input type="text" id="new-also" value="'+esc(T&&T.also?T.also.join(", "):"")+'" placeholder="more languages, if the text mixes them" aria-label="More languages in this text"></div>';
  /* one row per category, so tags never share a row with anything else */
  h+=state.cats.map(function(c,i){return '<div class="row catrow" style="margin:0 0 10px"><label for="new-cat-'+i+'">'+esc(c)+'</label><input type="text" id="new-cat-'+i+'" data-cat="'+esc(c)+'" value="'+esc(T?valsOf(T,c).join(", "):"")+'" placeholder="'+(i?"commas between":"song, poem, article")+'"></div>';}).join("");
  h+='<div class="row" style="margin:0 0 10px"><label for="new-variety">Variety or script, optional</label><input type="text" id="new-variety" maxlength="100" value="'+esc(T?T.variety||'':'')+'" placeholder="Your description; not a reviewed language claim"></div>';
  h+='<div class="row" style="margin:0 0 10px"><label for="paste-file" class="btn">Load TXT, SRT or VTT</label><input type="file" id="paste-file" accept=".txt,.srt,.vtt,text/plain,text/vtt" data-act="load-txt" style="position:absolute;opacity:0;width:1px;height:1px"><span class="small">UTF-8, at most 100 KB; passage at most 20,000 UTF-16 units. Original files and supplied subtitle timings are retained. Guest texts stay in this browser; signed-in texts sync to your account.</span></div>'+
    '<textarea id="paste-text" dir="auto" aria-label="Text to study" placeholder="Paste the text here"></textarea>'+
    '<div class="row"><label for="paste-audio">Source link, optional</label><input type="url" id="paste-audio" value="'+esc(T?T.audio:"")+'" placeholder="https://… a video, a song, an article, a post"></div>'+
    '<div class="row"><button class="btn primary" data-act="use-text">Open the text</button><span class="err" id="paste-err"></span></div></section></div></div>';
  return h;
}
function editView(T){
  return '<div class="page"><div class="col"><section class="paste"><h2>Edit the text</h2>'+
    '<p>Corrections create a new source revision. Your previous notes, cards and marks are kept in source history.</p>'+
    '<textarea id="edit-text" dir="auto" aria-label="The text" style="height:56vh">'+esc(T.text)+'</textarea>'+
    '<div class="row"><button class="btn primary" data-act="edit-save">Save</button><button class="btn" data-act="edit-cancel">Cancel</button><span class="err" id="paste-err"></span></div></section></div></div>';
}
function render(){
  peek=null;applyPreview();
  span=null;study=null;sel=null;selLine=null;drop="";confirmAct="";errMsg="";lineErr="";rmode="line";layoutOpen="";focus="";lq="";
  var T=cur(),main=$("#main");
  if(state.view==="library"||state.view==="add"||!T.text||editing){
    A=null;renderTop();renderDrops();renderProg();renderLayout();
    main.innerHTML=state.view==="library"?libraryView():(editing&&T&&T.text)?editView(T):pasteView(T);return;
  }
  A=analyze(T.text,T.lang,T.language);
  renderTop();renderMain();renderDrops();renderLayout();prepare();
}
function ck(act,k,label,on){return '<label class="ck"><input type="checkbox" data-act="'+act+'" data-k="'+k+'"'+(on?" checked":"")+'>'+label+'</label>';}
/* settings: some are the same everywhere (the app), some belong to the text that is open (this text, reading, layouts, tables).
   The gear shows everywhere; each section says what it applies to. */
function renderDrops(){
  var more=$("#more"),tips=$("#tips"),T=cur(),inText=!!(T&&A);
  $("#gear").setAttribute("aria-pressed",drop==="more");$("#bulb").setAttribute("aria-pressed",layoutOpen==="tips");
  tips.hidden=true;
  more.hidden=drop!=="more";
  if(more.hidden)return;
  var keep=more.scrollTop;
  var h='<div class="set"><h2>Settings</h2>';
  if(inText){
    var L=layoutOf(T),LL=lineLayOf(T);
    h+='<h3>This text</h3>'+
      '<div class="rowx"><label for="set-title">Title</label><input type="text" id="set-title" data-act="set-title" value="'+esc(T.title)+'"></div>'+
      '<div class="rowx"><label for="set-sub">By</label><input type="text" id="set-sub" data-act="set-sub" value="'+esc(T.sub)+'"></div>'+
      state.cats.map(function(c,i){return '<div class="rowx"><label for="set-cat-'+i+'">'+esc(c)+'</label><input type="text" id="set-cat-'+i+'" data-cat="'+esc(c)+'" value="'+esc(valsOf(T,c).join(", "))+'" placeholder="'+(i?"commas between":"song, poem, article")+'"></div>';}).join("")+
      '<div class="rowx"><label for="audio-url">Source link</label><input type="url" id="audio-url" data-act="set-audio" value="'+esc(T.audio)+'" placeholder="https://…"></div>'+
      '<div class="rowx"><label for="set-also">Also in</label><input type="text" id="set-also" value="'+esc((T.also||[]).join(", "))+'" placeholder="more languages, commas between"></div>'+
      '<div class="rowx"><span class="small">Title, by, tags and link</span><button class="btn primary" data-act="set-save">Save</button></div>'+
      '<div class="rowx"><label for="set-lang">Language</label><select id="set-lang" data-act="set-lang">'+langOptions(T.language,false)+'</select></div>'+
      '<div class="rowx"><label for="audio-file">Play a file</label><input type="file" id="audio-file" accept="audio/*,video/mp4" data-act="file" style="max-width:100%"></div>'+
      '<div class="rowx"><span>Typos, changes, your own writing</span><button class="btn" data-act="edit-text">Edit the text</button></div>'+
      (confirmAct==="reset"?'<div class="rowx confirm"><span>Reset what you marked in this text? Cards and notes stay. This cannot be undone.</span><span><button class="btn danger" data-act="reset-yes">Reset</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>'
        :'<div class="rowx"><span class="small">Marks every term of this text as unsorted again</span><button class="txtbtn" data-act="reset-ask">Reset progress</button></div>');
    h+='<h3>Reading · this text</h3>'+
      '<div class="rowx"><label for="set-size">Text size</label><input type="range" id="set-size" data-act="size-range" min="14" max="48" step="1" value="'+T.size+'"></div>'+
      ck("lay","above","Transliteration above the text",L.above)+
      ck("ltr","","Translation above the lines",T.ltr)+
      (A.hasAux?ck("helpers","","Line help under each line",T.helpers):'');
    var f=0,b=0;SIDEKEYS.forEach(function(k){if(L.sides[k]==="front")f++;else if(L.sides[k]==="back")b++;});
    h+='<h3>Layouts · saved for '+esc(T.language)+'</h3>'+
      '<div class="rowx"><span class="small">One layout for every card: '+(f+1)+' parts on the key card, '+b+' more in the full view</span><button class="btn" data-act="open-layout" data-v="card">Edit the card layout</button></div>'+
      '';
    h+='<h3>Tables · this text</h3><div class="rowx"><span class="small">Every term and every line of this text</span><button class="btn" data-act="open-table">Open the tables</button></div><div class="small">The data behind this text, for building and checking rather than for reading.</div>';
  }
  h+='<h3>App · the same everywhere</h3>'+
    (realNarrow()?'':'<div class="rowx"><span>Preview as</span><span class="duo"><button data-act="preview" data-v="desktop" aria-pressed="'+!phoneOn()+'">Desktop</button><button data-act="preview" data-v="phone" aria-pressed="'+phoneOn()+'">Phone</button></span></div><div class="small">Phone shows the app at a phone’s width on this screen, to test that layout from a laptop.</div>')+
    (realNarrow()||phoneOn()?'':'<div class="rowx"><span>Dictionary</span><span class="duo"><button data-act="side-set" data-v="l" aria-pressed="'+!state.flip+'">Left</button><button data-act="side-set" data-v="r" aria-pressed="'+!!state.flip+'">Right</button></span></div>')+
    '<div class="rowx"><label for="set-sys">System language</label><select id="set-sys" data-act="set-sys"><option value="en"'+(state.sys!=="de"?" selected":"")+'>English</option><option value="de"'+(state.sys==="de"?" selected":"")+'>Deutsch</option></select></div>'+
    '<div class="small">The language of the app and of what cards and analyses are written in. Cards are kept for each language, so switching back costs nothing.</div>'+
    '<div class="rowx"><span>Generated help</span><span class="duo"><button data-act="model" data-v="sonnet" aria-pressed="'+(state.model!=="default")+'">Sonnet</button><button data-act="model" data-v="default" aria-pressed="'+(state.model==="default")+'">Default</button></span></div>';
  if(!inText)h+='<div class="small">Open a text for its own settings: title and source, reading, layouts and tables.</div>';
  else{
    h+='<h3>Advanced · this text</h3>'+
      '<div class="rowx"><span>All cards of this text</span><button class="btn" data-act="rewrite">Write them again</button></div>'+
      '<div class="small">Throws away the cards and analyses Claude wrote for this text and writes fresh ones. What you marked and your notes stay. Use it when cards look wrong or after changing who writes them.</div>'+
      '<div class="small">'+A.terms.length+' different terms · '+A.total+' with repeats'+(T.lang==="zh"?' · '+A.chars+' different characters':'')+' · '+A.distinct+' different lines of '+A.lineCount+'</div>';
    if(confirmAct==="remove")h+='<div class="rowx"><span>Take this text out of the library?</span><span><button class="btn" data-act="remove-yes">Take out</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>';
    else h+='<div class="rowx"><button class="btn" data-act="remove">Take out of library</button></div>';
    h+='<div class="small">Removes this text from this browser, with its cards, what you marked and your notes. It cannot be undone.</div>';
  }
  more.innerHTML=h+'</div>';more.scrollTop=keep;
}
