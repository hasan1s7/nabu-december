/* ---------- tutorial: a tour of the parts of Lexa, top to bottom ---------- */
var TOUR=[
  {k:"library",t:"The library",d:"Every text lives in the library. Add one with a title, a language and tags, then paste it or load a file.",q:'#crumb [data-act="library"]'},
  {k:"text",t:"The text",d:"Tap any term you do not know. Line numbers select a line, letters select a verse, and dragging across terms selects a passage.",q:'.slot[data-view="text"]'},
  {k:"card",t:"The dictionary",d:"A card keeps to the essentials: the term with its sound, its lemma underneath and its translation to the right. Tap the term again, or the button, for the second view. The longer explanation is in the Scribe.",q:'.slot[data-view="card"]'},
  {k:"sort",t:"Sorting",d:"Study or Known, fixed at the bottom of the card. On a keyboard: ← study, → known, ↑ and ↓ for the term before and the next term.",q:"#cardf .pad"},
  {k:"progress",t:"Progress and study",d:"The bar fills with what you know. The button beside it opens study: flashcards to sort, study or revise the terms.",q:"#prog"},
  {k:"line",t:"The Scribe",d:"It follows what you select: a term, a line, a verse or a passage. For a term it shows the grammar and context at once. Press Analyse, or ask it anything in the box at the bottom.",q:'.slot[data-view="line"]'},
  {k:"views",t:"Views",d:"Text, Dictionary and Scribe are three views. Switch what a place shows, drag a view to another place, hide it, or pop it out. The pen edits a view.",q:".slot .cp-h"},
  {k:"settings",t:"Settings",d:"Edit the text, set what each view shows, open the tables behind the text, and change the system language.",q:"#gear"}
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
  if(i<0||i>=TOUR.length||!tourText()){tour=-1;placeTour();return;}
  var k=TOUR[i].k,v={card:"card",sort:"card",line:"line",text:"text"}[k];
  drop="";layoutOpen="";
  if(focus&&(!v||focus!==slotOf(v))){focus="";renderMain();}
  if(v)showView(v);
  renderDrops();renderLayout();
  if((k==="card"||k==="sort"||k==="line")&&!sel)step(1);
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
  var W=window.innerWidth,H=window.innerHeight,r=el?el.getBoundingClientRect():null,tw=tip.offsetWidth,th=tip.offsetHeight,x,y;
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

