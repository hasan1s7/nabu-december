/* ---------- tutorial: a tour of the parts of Lexa, top to bottom ---------- */
var TOUR=[
  {k:"library",t:"The library",d:"Every text lives in the library. Add one with a title, a language and tags, then paste it or load a file. Open a text to go on.",q:"#main .page .col"},
  {k:"text",t:"The text",d:"Tap any term you do not know. Line numbers select a line, letters select a verse, and highlighting several terms selects a passage.",q:'.slot[data-view="text"]'},
  {k:"card",t:"The dictionary",d:"The card shows the key information for what you tapped: a term, a line or a verse. With nothing tapped it shows the text as a whole. It never changes size.",q:'.slot[data-view="card"]'},
  {k:"sort",t:"Sorting",d:"Study or Known, fixed at the bottom of the card. On a keyboard: ← study, → known, ↑ and ↓ for the term before and the next term.",q:"#cardf .pad"},
  {k:"progress",t:"Progress and study",d:"The bar fills with what you know. Tap it to open flashcards: sort, study or revise the terms.",q:"#prog"},
  {k:"line",t:"The full view",d:"A second tap on the same thing, a tap on the card, or the space bar opens the full view: the whole card, and the Scribe to ask anything.",q:'#card'},
  {k:"views",t:"Views",d:"Text and Dictionary are two views. The arrow hides the Dictionary. The pen edits a view.",q:".slot .cp-h"},
  {k:"settings",t:"Settings",d:"Some settings are the same everywhere; others belong to the text that is open: its title and source, reading, layouts and tables.",q:"#gear"}
];
var tour=-1;
function tourText(){
  if(cur()&&A)return true;
  var c=state.texts.filter(function(t){return t.text;}).sort(function(a,b){return b.opened-a.opened;})[0];
  if(!c)return false;
  editing=false;state.view=c.id;c.opened=Date.now();save();render();
  return true;
}
function tourGo(i){
  if(i<0||i>=TOUR.length){tour=-1;placeTour();return;}
  /* the tour starts outside any text, in the library; opening a text there, or Next, goes on */
  if(i===0){
    if(state.view!=="library"||editing){editing=false;state.view="library";save();render();}
    else{drop="";layoutOpen="";renderDrops();renderLayout();}
    tour=0;placeTour();return;
  }
  if(!tourText()){tour=-1;placeTour();return;}
  var k=TOUR[i].k,v={card:"card",sort:"card",line:"card",text:"text"}[k];
  drop="";layoutOpen="";
  if(focus&&(!v||focus!==slotOf(v))){focus="";renderMain();}
  if(v)showView(v);
  renderDrops();renderLayout();
  if((k==="card"||k==="sort"||k==="line")&&!selOn())step(1);
  tour=i;placeTour();
}
function placeTour(){
  var ring=$("#tourring"),tip=$("#tourtip");
  if(tour<0){ring.hidden=true;tip.hidden=true;return;}
  var s=TOUR[tour],el=document.querySelector(s.q),n=TOUR.length;
  tip.hidden=false;
  var html='<div class="small">Tutorial · step '+(tour+1)+' of '+n+'</div><b>'+s.t+'</b><p>'+s.d+'</p><div class="trow"><button class="btn sm" data-act="tour-go" data-i="'+(tour-1)+'"'+(tour?'':' disabled')+'>‹ Previous</button>'+
    (tour<n-1?'<button class="btn sm primary" data-act="tour-go" data-i="'+(tour+1)+'">Next ›</button>':'<button class="btn sm primary" data-act="tour-exit">Finish</button>')+
    '<button class="link" data-act="tour-exit">Exit the tutorial</button></div>';
  if(tip.dataset.step!==String(tour)+state.sys){tip.dataset.step=String(tour)+state.sys;tip.innerHTML=html;}
  var B=phoneOn()?document.body.getBoundingClientRect():null,ox=B?B.left:0,oy=B?B.top:0,W=B?B.width:window.innerWidth,H=B?B.height:window.innerHeight,r0=el?el.getBoundingClientRect():null,tw=tip.offsetWidth,th=tip.offsetHeight,x,y;
  var r=r0?{left:r0.left-ox,right:r0.right-ox,top:r0.top-oy,bottom:r0.bottom-oy,width:r0.width,height:r0.height}:null;
  if(!r||!r.width){ring.hidden=true;tip.style.left=Math.max(8,(W-tw)/2)+"px";tip.style.top=Math.max(8,(H-th)/2)+"px";return;}
  ring.hidden=false;
  ring.style.left=(r.left-4)+"px";ring.style.top=(r.top-4)+"px";ring.style.width=(r.width+8)+"px";ring.style.height=(r.height+8)+"px";
  if(r.height>H*0.5){
    x=r.right+12+tw<=W?r.right+12:(r.left-12-tw>=0?r.left-12-tw:Math.max(8,W-tw-8));
    y=Math.min(Math.max(8,r.top+24),H-th-8);
  }else{
    y=r.bottom+12+th<=H?r.bottom+12:Math.max(8,r.top-12-th);
    x=Math.min(Math.max(8,r.left),W-tw-8);
  }
  tip.style.left=x+"px";tip.style.top=y+"px";
}
