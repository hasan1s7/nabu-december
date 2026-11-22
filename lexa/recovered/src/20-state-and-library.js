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

var DEFAULTS=[
  {id:"jawaz",title:"جواز سفر",sub:"Passport · Mahmoud Darwish",language:"Arabic",lang:"ar",audio:""},
  {id:"yijianmei",title:"一剪梅",sub:"Yi Jian Mei · Fei Yu-ching",language:"Chinese",lang:"zh",audio:"https://www.youtube.com/watch?v=UFQkmCDa93o"},
  {id:"redsun",title:"Red Sun in the Sky",sub:"Tu Honggang",language:"Chinese",lang:"zh",audio:""},
  {id:"inno",title:"Il Canto degli Italiani",sub:"Goffredo Mameli · 1847",language:"Italian",lang:"latin",audio:"https://www.youtube.com/watch?v=WBCEsNUYKjk",tags:["anthem","song"],text:INNO},
  {id:"marseillaise",title:"La Marseillaise",sub:"Rouget de Lisle · 1792",language:"French",lang:"latin",audio:"https://www.youtube.com/watch?v=tK7B9ItKjoo",tags:["anthem","song"],text:MARS}
];
var LANGUAGES=["Arabic","Chinese","Italian","Spanish","French","German","English","Other"];
var STATES=["Unsorted","Study","Known"];
var SORTS=[["opened","Last opened"],["added","Added"],["az","A–Z"],["progress","Progress"],["language","Language"]];
var STORE="clickable-reader-v0";
var state=null;
var LSORTS=[["freq","Frequency"],["read","Reading order"],["az","A–Z"],["state","State"]];
var PARTS=[[1,"Term",null],[2,"Transliteration","tr"],[3,"Sound","sound"],[4,"Image","image"],[5,"Translation","meaning"],[6,"Lemma","lemma"],[7,"Forms","root"],[8,"Grammar","form"],[9,"Your call",null],[10,"My note","note"]];
var SIDEKEYS=["tr","sound","image","meaning","lemma","root","form","note"];
var ZONES=[["front","First view","Shows on the first tap."],["back","Second view","Shows on the second tap."],["off","Hidden","Not on the card."]];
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
  return {v:12,pad:true,above:nl,sides:{tr:nl?"front":"off",sound:"front",image:"off",meaning:"front",lemma:"front",root:"back",form:"back",note:"off"}};
}
function fixLayout(L){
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
  SIDEKEYS.forEach(function(k){if(!L.sides[k])L.sides[k]="off";});
  return L;
}
function layoutOf(T){ if(!state.layouts[T.language])state.layouts[T.language]=defLayout(T.lang); return fixLayout(state.layouts[T.language]); }
function lineLayOf(T){ if(!state.lineLay[T.language])state.lineLay[T.language]={chips:true,m:true,s:true,i:true,help:true}; return state.lineLay[T.language]; }
function blank(d){return {id:d.id,title:d.title,sub:d.sub||"",language:d.language||"Other",lang:d.lang||"latin",tags:(d.tags||[]).slice(),text:d.text||"",audio:d.audio||"",gloss:{},status:{},helpers:false,size:d.lang==="ar"?28:26,order:"read",lines:{},notes:{},added:Date.now(),opened:0};}
function cur(){return state.texts.find(function(t){return t.id===state.view;})||null;}
function load(){
  var raw=null;
  try{raw=JSON.parse(localStorage.getItem(STORE)||"null");}catch(e){storageOk=false;}
  if(raw&&raw.v===3&&Array.isArray(raw.texts))state=raw;
  else{
    state={v:3,view:"library",seed8:1,seed8b:1,seed9:1,texts:DEFAULTS.map(function(d){
      var t=blank(d),o=raw&&raw.slots&&raw.slots[d.id];
      if(o){ t.text=o.text||""; t.lang=o.lang||t.lang; if(o.audio!=null)t.audio=o.audio; t.gloss=o.gloss||{}; t.status=o.status||{}; t.helpers=!!o.helpers; if(o.size)t.size=o.size; }
      return t;
    })};
  }
  /* 0.8: the anthem joins the library once; taking it out keeps it out */
  if(!state.seed8){ state.seed8=1; if(!state.texts.some(function(t){return t.id==="inno";}))state.texts.push(blank(DEFAULTS[3])); }
  if(!state.seed8b){ state.seed8b=1; var inno=state.texts.find(function(t){return t.id==="inno";}); if(inno&&!inno.audio)inno.audio=DEFAULTS[3].audio; }
  if(!state.seed9){ state.seed9=1; if(!state.texts.some(function(t){return t.id==="marseillaise";}))state.texts.push(blank(DEFAULTS[4])); }
  if(state.sys!=="de")state.sys="en";
  var sv=state.slots?["L","C","R"].map(function(k){return state.slots[k];}).sort().join():"";
  if(sv!=="card,line,text"||state.slots.B)state.slots={L:"card",C:"text",R:"line"};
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
  a.terms.forEach(function(t){ var v=T.status[t.key]||0; if(v===2){k+=t.count;kt++;} else if(v===1){l+=t.count;lt++;} else ut++; });
  return {pct:a.total?Math.round(k/a.total*100):0,lpct:a.total?Math.round(l/a.total*100):0,knownTok:k,learnTok:l,known:kt,learn:lt,unsorted:ut};
}
function parseTags(s){var out=[];String(s||"").split(",").forEach(function(x){x=x.trim();if(x&&out.indexOf(x)<0)out.push(x);});return out;}
function tagHue(g){ if(state.tagc[g]==null)state.tagc[g]=Object.keys(state.tagc).length%HUES.length; return HUES[state.tagc[g]%HUES.length]; }
function tagChip(g,id){return '<span class="tag tc" style="--h:'+tagHue(g)+'">'+esc(g)+'<button data-act="tag-del" data-id="'+esc(id)+'" data-tag="'+esc(g)+'" aria-label="Remove tag '+esc(g)+'">×</button></span>';}
function tagAdd(id){return '<span class="tagadd"><input type="text" data-tagin="'+esc(id)+'" placeholder="+ tag" aria-label="New tag"><button class="btn sm" data-act="tag-add" data-id="'+esc(id)+'">Add</button></span>';}

/* ---------- top rows, player, library, add ---------- */
function renderTop(){
  var T=cur(),inText=!!(T&&A),row=$("#crumb"),c="";
  $("#gear").hidden=!inText;
  $("#gear").setAttribute("aria-pressed",drop==="more");$("#bulb").setAttribute("aria-pressed",drop==="tips");
  $("#banner").hidden=storageOk;
  row.hidden=state.view==="library";
  if(!row.hidden){
    c='<button class="btn" data-act="library">‹ Library</button>';
    if(T){
      c+='<b>'+esc(T.title)+'</b>'+(T.sub?'<small>'+esc(T.sub)+'</small>':'');
      if(inText){
        c+='<button class="tag lang" data-act="more" title="Change the language in settings">'+esc(T.language)+'</button>';
        var a=okUrl(T.audio)?'<a href="'+esc(T.audio)+'" target="_blank" rel="noopener">Open the source: '+esc(host(T.audio))+' ↗</a>':'<button class="link" data-act="more">Add a source link</button>';
        c+='<span class="aud">'+a+'</span>';
      }
    }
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
  var stat,mini='<span class="mini"></span>';
  if(T.text){
    var a=analyze(T.text,T.lang),y=tallyOf(T,a);
    mini='<span class="mini"><i class="m2" style="height:'+y.pct+'%"></i><i class="m1" style="height:'+y.lpct+'%"></i></span>';
    stat=a.terms.length+' terms · '+a.lineCount+' lines · '+y.pct+'% known';
  }else stat='No text yet. Open to add it.';
  return '<div class="libcard"><button class="lc-main" data-open="'+esc(T.id)+'">'+mini+'<span><b>'+esc(T.title)+'</b>'+(T.sub?'<small>'+esc(T.sub)+'</small>':'')+'<small class="stat">'+stat+'</small></span></button>'+
    '<div class="lc-tags"><span class="tag lang">'+esc(T.language)+'</span>'+T.tags.map(function(g){return tagChip(g,T.id);}).join("")+tagAdd(T.id)+(T.text?'<button class="ib study" data-act="lib-study" data-id="'+esc(T.id)+'" aria-label="Study this text" title="Study this text">'+ICON_STUDY+'</button>':'')+'</div></div>';
}
function pctOf(T){ if(!T.text)return -1; var a=analyze(T.text,T.lang); return tallyOf(T,a).knownTok/(a.total||1); }
function libraryView(){
  var list=state.texts.slice(),s=state.sort,tags=[];
  state.texts.forEach(function(T){T.tags.forEach(function(g){if(tags.indexOf(g)<0)tags.push(g);});});
  if(state.tagFilter&&tags.indexOf(state.tagFilter)<0)state.tagFilter="";
  if(state.tagFilter)list=list.filter(function(T){return T.tags.indexOf(state.tagFilter)>=0;});
  if(s==="az")list.sort(function(a,b){return a.title.localeCompare(b.title);});
  else if(s==="added")list.sort(function(a,b){return b.added-a.added;});
  else if(s==="progress"){var p={};list.forEach(function(T){p[T.id]=pctOf(T);});list.sort(function(a,b){return p[b.id]-p[a.id];});}
  else if(s==="language")list.sort(function(a,b){return a.language.localeCompare(b.language)||b.opened-a.opened;});
  else list.sort(function(a,b){return b.opened-a.opened||b.added-a.added;});
  if(state.sortRev)list.reverse();
  var cnt={},tf=state.tagFilter,sname=SORTS.filter(function(x){return x[0]===s;})[0][1];
  state.texts.forEach(function(T){T.tags.forEach(function(g){cnt[g]=(cnt[g]||0)+1;});});
  var h='<div class="page"><div class="col"><div><h2>Your library</h2><div class="small">Songs, poems, articles: anything to read and understand.</div></div>'+
    '<button class="addbig" data-act="add">+ Add a text</button><div class="lctl"><div class="lsum">'+
    '<button class="lbtn" data-act="libopen" data-v="filter" aria-expanded="'+(libopen==="filter")+'"><span class="small">Filter</span>'+(tf?'<span class="tag tc" style="--h:'+tagHue(tf)+'">'+esc(tf)+' · '+cnt[tf]+'</span>':'<span class="tag">All · '+state.texts.length+'</span>')+'</button>'+
    '<button class="lbtn" data-act="libopen" data-v="sort" aria-expanded="'+(libopen==="sort")+'"><span class="small">Sort</span><span class="tag">'+sname+' '+(state.sortRev?"↑":"↓")+'</span></button></div>';
  if(libopen==="filter")h+='<div class="sorts"><button class="tag" data-act="tag-filter" data-v="" aria-pressed="'+!tf+'">All · '+state.texts.length+'</button>'+
    tags.map(function(g){return '<span class="tagf" style="--h:'+tagHue(g)+'"><button class="tag tc" data-act="tag-filter" data-v="'+esc(g)+'" aria-pressed="'+(tf===g)+'">'+esc(g)+' · '+cnt[g]+'</button><button class="swatch" data-act="tag-color" data-tag="'+esc(g)+'" aria-label="Change the colour of '+esc(g)+'" title="Change colour"></button></span>';}).join("")+
    (tags.length?'':'<span class="small">No tags yet. Add one on a text below.</span>')+'</div>';
  if(libopen==="sort")h+='<div class="sorts">'+SORTS.map(function(x){return '<button class="tag" data-act="sort" data-v="'+x[0]+'" aria-pressed="'+(s===x[0])+'">'+x[1]+'</button>';}).join("")+
    '<button class="tag" data-act="sort-rev" aria-pressed="'+!!state.sortRev+'" aria-label="Reverse the order">'+(state.sortRev?"↑":"↓")+' Flip</button></div>';
  h+='</div>';
  var last=null;
  list.forEach(function(T){
    if(s==="language"&&T.language!==last){last=T.language;h+='<h3>'+esc(last)+'</h3>';}
    h+=libCard(T);
  });
  return h+'</div></div>';
}
function langOptions(sel,withAuto){
  return (withAuto?'<option value="">Detect from the text</option>':'')+LANGUAGES.map(function(n){return '<option value="'+n+'"'+(n===sel?" selected":"")+'>'+n+'</option>';}).join("");
}
function pasteView(T){
  var h='<div class="page"><div class="col"><section class="paste">';
  h+='<h2>'+(T?'Bring the text of '+esc(T.title):'Add a text')+'</h2>';
  h+='<div class="row" style="margin:8px 0 10px"><label for="new-title">Title</label><input type="text" id="new-title" value="'+esc(T?T.title:"")+'" placeholder="Song, poem or article"><label for="new-sub">By</label><input type="text" id="new-sub" value="'+esc(T?T.sub:"")+'" placeholder="optional"></div>';
  h+='<div class="row" style="margin:0 0 10px"><label for="new-lang">Language</label><select id="new-lang">'+langOptions(T?T.language:"",true)+'</select><label for="new-tags">Tags</label><input type="text" id="new-tags" value="'+esc(T?T.tags.join(", "):"")+'" placeholder="song, anthem (commas between)"></div>';
  h+='<div class="row" style="margin:0 0 10px"><label for="paste-file" class="btn">Load a .txt file</label><input type="file" id="paste-file" accept=".txt,text/plain" data-act="load-txt" style="position:absolute;opacity:0;width:1px;height:1px"><span class="small">or paste below. The text stays in this browser.</span></div>'+
    '<textarea id="paste-text" dir="auto" aria-label="Text to study" placeholder="Paste the text here"></textarea>'+
    '<div class="row"><label for="paste-audio">Source link, optional</label><input type="url" id="paste-audio" value="'+esc(T?T.audio:"")+'" placeholder="https://… a video, a song, an article, a post"></div>'+
    '<div class="row"><button class="btn primary" data-act="use-text">Open the text</button><span class="err" id="paste-err"></span></div></section></div></div>';
  return h;
}
function editView(T){
  return '<div class="page"><div class="col"><section class="paste"><h2>Edit the text</h2>'+
    '<p>Fix typos or rewrite it freely. Cards and what you marked stay for every term that is still there.</p>'+
    '<textarea id="edit-text" dir="auto" aria-label="The text" style="height:56vh">'+esc(T.text)+'</textarea>'+
    '<div class="row"><button class="btn primary" data-act="edit-save">Save</button><button class="btn" data-act="edit-cancel">Cancel</button><span class="err" id="paste-err"></span></div></section></div></div>';
}
function render(){
  span=null;study=null;sel=null;selLine=null;drop="";confirmAct="";errMsg="";lineErr="";rmode="line";layoutOpen="";focus="";lq="";
  var T=cur(),main=$("#main");
  if(state.view==="library"||state.view==="add"||!T.text||editing){
    A=null;renderTop();renderDrops();renderProg();renderLayout();
    main.innerHTML=state.view==="library"?libraryView():(editing&&T&&T.text)?editView(T):pasteView(T);return;
  }
  A=analyze(T.text,T.lang);
  renderTop();renderMain();renderDrops();renderLayout();prepare();
}
function ck(act,k,label,on){return '<label class="ck"><input type="checkbox" data-act="'+act+'" data-k="'+k+'"'+(on?" checked":"")+'>'+label+'</label>';}
function renderDrops(){
  var more=$("#more"),tips=$("#tips"),T=cur();
  $("#gear").setAttribute("aria-pressed",drop==="more");$("#bulb").setAttribute("aria-pressed",drop==="tips");
  tips.hidden=drop!=="tips";
  if(!tips.hidden)tips.innerHTML='<h2>How to use Lexa</h2><div class="small">A tour of the parts of Lexa, top to bottom. Start it, or go straight to one step.</div>'+
    '<button class="btn primary" data-act="tour-go" data-i="0">Start the tutorial</button><ol class="steps">'+
    TOUR.map(function(s,i){return '<li><button class="link" data-act="tour-go" data-i="'+i+'"><b>'+s.t+'</b></button><div class="small">'+s.d+'</div></li>';}).join("")+'</ol>';
  more.hidden=drop!=="more"||!A;
  if(more.hidden)return;
  var keep=more.scrollTop,L=layoutOf(T),LL=lineLayOf(T);
  var h='<div class="set"><h2>Settings</h2>';
  h+='<h3>This text</h3>'+
    '<div class="rowx"><label for="set-title">Title</label><input type="text" id="set-title" data-act="set-title" value="'+esc(T.title)+'"></div>'+
    '<div class="rowx"><label for="set-sub">By</label><input type="text" id="set-sub" data-act="set-sub" value="'+esc(T.sub)+'"></div>'+
    '<div class="rowx"><label for="set-tags">Tags</label><input type="text" id="set-tags" data-act="set-tags" value="'+esc(T.tags.join(", "))+'" placeholder="commas between"></div>'+
    '<div class="rowx"><label for="audio-url">Source link</label><input type="url" id="audio-url" data-act="set-audio" value="'+esc(T.audio)+'" placeholder="https://…"></div>'+
    '<div class="rowx"><span class="small">Title, by, tags and link</span><button class="btn primary" data-act="set-save">Save</button></div>'+
    '<div class="rowx"><label for="set-lang">Language</label><select id="set-lang" data-act="set-lang">'+langOptions(T.language,false)+'</select></div>'+
    '<div class="rowx"><label for="audio-file">Play a file</label><input type="file" id="audio-file" accept="audio/*,video/mp4" data-act="file" style="max-width:100%"></div>'+
    '<div class="rowx"><span>Typos, changes, your own writing</span><button class="btn" data-act="edit-text">Edit the text</button></div>';
  h+='<h3>Reading</h3>'+
    '<div class="rowx"><label for="set-size">Text size</label><input type="range" id="set-size" data-act="size-range" min="14" max="48" step="1" value="'+T.size+'"></div>'+
    ck("lay","above","Transliteration above the text",L.above)+
    ck("ltr","","Translation above the lines",T.ltr)+
    (A.hasAux?ck("helpers","","Line help under each line",T.helpers):'');
  var f=0,b=0;SIDEKEYS.forEach(function(k){if(L.sides[k]==="front")f++;else if(L.sides[k]==="back")b++;});
  h+='<h3>Layouts · saved for '+esc(T.language)+'</h3>'+
    '<div class="rowx"><span class="small">Card: '+(f+1)+' parts on the first view, '+b+' on the second</span><button class="btn" data-act="open-layout" data-v="card">Edit the card layout</button></div>'+
    '<div class="rowx"><span class="small">Scribe: '+LPARTS.filter(function(p){return LL[p[2]];}).length+' of '+LPARTS.length+' parts shown</span><button class="btn" data-act="open-layout" data-v="line">Edit the Scribe layout</button></div>';
  h+='<h3>Tables</h3><div class="rowx"><span class="small">Every term and every line of this text</span><button class="btn" data-act="open-table">Open the tables</button></div><div class="small">The data behind this text, for building and checking rather than for reading.</div>';
  h+='<h3>App</h3>'+
    '<div class="rowx"><label for="set-sys">System language</label><select id="set-sys" data-act="set-sys"><option value="en"'+(state.sys!=="de"?" selected":"")+'>English</option><option value="de"'+(state.sys==="de"?" selected":"")+'>Deutsch</option></select></div>'+
    '<div class="small">The language of the app and of what cards and line analyses are written in. Cards are kept for each language, so switching back costs nothing.</div>';
  h+='<h3>Advanced</h3>'+
    '<div class="rowx"><span>Cards written by</span><span class="duo"><button data-act="model" data-v="sonnet" aria-pressed="'+(state.model!=="default")+'">Sonnet</button><button data-act="model" data-v="default" aria-pressed="'+(state.model==="default")+'">Default</button></span></div>'+
    '<div class="rowx"><span>All cards of this text</span><button class="btn" data-act="rewrite">Write them again</button></div>'+
    '<div class="small">Throws away the cards and line analyses Claude wrote for this text and writes fresh ones. What you marked and your notes stay. Use it when cards look wrong or after changing who writes them.</div>'+
    '<div class="small">'+A.terms.length+' different terms · '+A.total+' with repeats'+(T.lang==="zh"?' · '+A.chars+' different characters':'')+' · '+A.distinct+' different lines of '+A.lineCount+'</div>';
  if(confirmAct==="remove")h+='<div class="rowx"><span>Take this text out of the library?</span><span><button class="btn" data-act="remove-yes">Take out</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>';
  else h+='<div class="rowx"><button class="btn" data-act="remove">Take out of library</button></div>';
  h+='<div class="small">Removes this text from this browser, with its cards, what you marked and your notes. It cannot be undone.</div>';
  more.innerHTML=h+'</div>';more.scrollTop=keep;
}

