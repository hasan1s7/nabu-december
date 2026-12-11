(() => {
'use strict';
const $ = id => document.getElementById(id);
const svg = $('sky');
const rows = JSON.parse($('catalog-data').textContent).rows;
const byId = new Map(rows.map(row => [row.id, row]));
const actual = rows.filter(row => !row.positionKind.endsWith('marker'));
const outside = rows.filter(row => row.positionKind.endsWith('marker'));
const NS = 'http://www.w3.org/2000/svg';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const modes = [
  {id:'reading',title:'Reading',color:'#b5d5a8',base:[137,160,99],guide:'The learner takes in written language. A picture label and a long passage can both involve reading.'},
  {id:'writing',title:'Writing',color:'#ecc899',base:[192,148,98],guide:'The learner supplies written language. Copying a line and composing an original message occupy different ladder positions.'},
  {id:'listening',title:'Listening',color:'#8edac6',base:[87,159,143],guide:'The learner takes in spoken language. An available clip becomes a listening event when there is evidence the learner listened.'},
  {id:'speaking',title:'Speaking',color:'#f0b67f',base:[196,131,93],guide:'The learner supplies spoken language. Repeating a supplied word and telling an original joke are different turns.'}
];
const cut = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function el(name,attrs={},parent=null,txt=null) {
  const e = document.createElementNS(NS,name);
  for (const [key,value] of Object.entries(attrs)) e.setAttribute(key,String(value));
  if (txt !== null) e.textContent=txt;
  if (parent) parent.appendChild(e);
  return e;
}
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const f=n=>Number(n.toFixed(2));
function rand(seed){let state=seed>>>0;return ()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);}
function rgbAt(p){const q=p/100;return 'rgb('+[lerp(143,244,q),lerp(211,188,q),lerp(187,129,q)].map(Math.round).join(',')+')';}
const have = roles => Object.keys(roles).filter(k=>roles[k]>0);
const channels = roles => have(roles).map(k=>k[0].toUpperCase()+k.slice(1)).join(' + ')||'Unspecified';
const jump = (label, id, className='list-chip') =>
  '<button type="button" class="'+className+'" data-exercise="'+cut(id)+'">'+cut(label)+' <span aria-hidden="true">↗</span></button>';
const stage = $('world'), sky = {w:0,h:0,mode:'plane',scale:1,tx:0,ty:0,frame:0,selection:{kind:'tour',key:0},visible:9};
const points = new Map(), bodies=new Map();
function noise(x,y,seed){
  const hash=(i,j)=>{let k=Math.imul(i,374761393)+Math.imul(j,668265263)+seed;k=Math.imul(k^(k>>>13),1274126177);return ((k^(k>>>16))>>>0)/4294967295;};
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,fx=u*u*(3-2*u),fy=v*v*(3-2*v);
  return lerp(lerp(hash(i,j),hash(i+1,j),fx),lerp(hash(i,j+1),hash(i+1,j+1),fx),fy);
}
// Sphere textures are generated from unit-sphere normals, so each projection works offline.
function makePlanet(index) {
  const size=130, canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');canvas.width=size;canvas.height=size;
  const buf=ctx.createImageData(size,size),palette=modes[index].base,phase=index*1.564;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=(2*i+1-size)/size,y=(2*j+1-size)/size,d=x*x+y*y;
    if(d>1)continue;
    const z=Math.sqrt(1-d),longitude=Math.atan2(x,z),lat=Math.asin(y);
    const a=longitude*5.2+phase,b=lat*5.3;
    const coarse=noise(a,b,924+index*137), fine=noise(a*3,b*3,392+index*849),grain=noise(a*9,b*9,79+index);
    const band=Math.sin(36*(y+x*.20)+Math.sin(a+coarse*3)*2+fine*1.2);
    const relief=.60*coarse+.26*fine+.14*grain;
    const cloud=index===2||index===1 ? .60*relief+.28*(.5+.5*band)+.12*grain : Math.min(1,relief*1.15+(relief>.60?.20:0));
    const light=Math.max(0,-x*.64-y*.48+z*.51),rim=Math.pow(1-z,3)*Math.max(.12,1-x)*.4;
    const shade=.14+.96*Math.pow(light,.8);
    let local=.59+.71*cloud;
    if(index===3) local+=.11*Math.sin(8*latitudeWarp(lat,longitude));
    for(let ch=0;ch<3;ch++) buf.data[4*(j*size+i)+ch]=Math.min(255,palette[ch]*local*shade+(ch===2?130:105)*rim+8);
    buf.data[4*(j*size+i)+3]=Math.min(255,Math.floor((1-Math.sqrt(d))*size*400));
  }
  ctx.putImageData(buf,0,0);return canvas.toDataURL('image/png');
}
function latitudeWarp(lat,lon){return lat+Math.sin(2*lon)*.17;}
const planetImg=modes.map((_,i)=>makePlanet(i));
const positions={};
const control = (group,label)=>{group.setAttribute('role','button');group.setAttribute('aria-label',label);group.setAttribute('tabindex','0');group.setAttribute('class','spot');};
function backdrop(){
  const g=$('background');g.textContent="";const {w,h}=sky,r=rand(41873);
  const count=Math.round(w*h/1100);
  for(let i=0;i<count;i++){
    const cx=r()*w,cy=r()*h,b=r(),col=r()>.82?'#e3bb8e':'#d5e2e0';
    el('circle',{cx:f(cx),cy:f(cy),r:f(.25+b*b*.9),fill:col,opacity:f(.17+b*.55)},g);
    if(b>.98)el('path',{d:'M'+f(cx-2.2)+' '+f(cy)+'h4.4M'+f(cx)+' '+f(cy-2.2)+'v4.4',stroke:col,'stroke-width':.45,opacity:.66},g);
  }
}
function makePositions(){
  const {w,h}=sky; const top=h<340?.255:.235,bot=h<340?.665:.69;
  for(const m of modes){const left=['reading','listening'].includes(m.id),upper=['reading','writing'].includes(m.id);positions[m.id]=[w*(left?.14:.86),h*(upper?top:bot)];}
  positions.lens=[w*.54,h*.50];positions.belt=[w*.45,h*(w<450?.715:.765)];
}
function curve(g,d,stroke,width,alpha,dash=''){
  el('path',{d,fill:'none',stroke,'stroke-width':width,opacity:alpha,'stroke-dasharray':dash},g);
}
function planet(g,m,index){
  const {w}=sky,[x,y]=positions[m.id],r=clamp(w*.029,12,27)*(index===3?.87:1);
  const node=el('g',{'data-cluster':m.id,transform:'translate('+f(x)+' '+f(y)+')'},g);control(node,'Zoom to '+m.title);
  el('circle',{r:r+10,fill:'transparent'},node);
  el('circle',{r:r+2.8,fill:'none',stroke:m.color,'stroke-width':.8,opacity:.22},node);
  if(index===1||index===2)el('ellipse',{cx:0,cy:1,rx:r*1.57,ry:r*.34,fill:'none',stroke:m.color,'stroke-width':2.1,opacity:.48,transform:'rotate(-23)'},node);
  el('image',{x:-r,y:-r,width:r*2,height:r*2,href:planetImg[index]},node);
  if(index===1||index===2)curve(node,'M'+f(-r*1.40)+' '+f(r*.59)+'Q'+f(-r*.42)+' '+f(r*.95)+' '+f(r*1.41)+' '+f(-r*.50),m.color,1.2,.78);
  el('circle',{r:r+5,class:'focusring'},node);
  el('text',{x:0,y:r+(w<540?14:20),'text-anchor':'middle',class:'plan-name'},node,m.title);
  bodies.set(m.id,{x,y});
}
function lens(g){
  const [x,y]=positions.lens,r=Math.min(sky.w*.085,54);
  const node=el('g',{'data-feature':'lens',transform:'translate('+f(x)+' '+f(y)+')'},g);control(node,'Explore recall as dark matter');
  el('circle',{r:r*1.45,fill:'url(#well)'},node);
  el('circle',{r:r*.5,fill:'url(#umbra)',stroke:'#8c7b97','stroke-width':.65,opacity:.91},node);
  const disc=el('g',{transform:'rotate(-21)'},node);
  for(const [rx,ry,width,opacity] of [[1,.23,7,.10],[.97,.23,3,.21],[1,.23,1.2,.8],[.79,.18,1,.56],[1.18,.28,.7,.4]]){
    el('ellipse',{rx:r*rx,ry:r*ry,fill:'none',stroke:'url(#lens)','stroke-width':width,opacity},disc);
  }
  curve(disc,'M'+f(-r*.63)+' 0Q'+f(-r*.36)+' '+f(-r*.9)+' '+f(r*.16)+' '+f(-r*.54)+'Q'+f(r*.49)+' '+f(-r*.41)+' '+f(r*.77)+' 0','url(#lens)',1.6,.88);
  el('circle',{r:r*.75,class:'focusring'},node);
  el('text',{x:r*.32,y:r*.72,'text-anchor':'middle',class:'quiet-label'},node,'Recall');
  bodies.set('lens',{x,y});
}
function asteroid(g,x,y,size,rot,ink){
  const n=el('g',{transform:'translate('+f(x)+' '+f(y)+') rotate('+f(rot)+') scale('+f(size)+')'},g);
  el('path',{d:'M-1 -.1L-.53 -.76 .36 -.96 .94 -.34 .81 .36 .21 .82 -.65 .65Z',fill:ink},n);
  el('path',{d:'M-1 -.1L-.53 -.76 .36 -.96 .14 -.22 -.44 .13Z',fill:'#e1c5a9',opacity:.7},n);
  el('path',{d:'M-.44 .13L.14 -.22 .94 -.34 .81 .36 .21 .82Z',fill:'#4e4a46',opacity:.64},n);
}
function belt(g){
  const {w,h}=sky,[x,y]=positions.belt,r=rand(802);
  const node=el('g',{'data-feature':'belt'},g);control(node,'Explore the cue barriers');
  const span=w*.32;
  for(let i=0;i<26;i++){
    const t=(i+r()*.7)/26,dx=(t-.5)*span,dy=-(t-.5)*h*.13+Math.sin(t*Math.PI)*7+(r()-.5)*h*.044;
    asteroid(node,x+dx,y+dy,(1+r()**2*3.8)*clamp(w/600,.62,1.15),r()*160,['#807365','#927e6e','#847f73'][i%3]);
  }
  el('ellipse',{cx:x,cy:y,rx:span/2,ry:Math.min(10,h*.025),fill:'transparent',transform:'rotate(-10 '+f(x)+' '+f(y)+')'},node);
  el('text',{x:x+span*.04,y:y+h*.062,'text-anchor':'middle',class:'quiet-label'},node,'Cue barriers');
  bodies.set('belt',{x,y});
}
function coordinate(row){
  const w=sky.w,h=sky.h;
  // Authored coordinates remain on the row. A small packing displacement separates tied entries.
  return {x:w*(.18+.64*row.x/100), y:h*(.17+.68*row.y/100)};
}

const researchStars=[
 {id:'identity',title:'Lexical identity',short:'Identity',pos:[.34,.145],near:'reading',papers:[[5,'OntoLex · 2016','Forms, senses and concepts are distinct. Two words can share a meaning without becoming the same word.']]},
 {id:'geometry',title:'Grammar in embeddings',short:'Geometry',pos:[.66,.145],near:'writing',papers:[[3,'Hewitt & Manning · 2019','A learned linear transformation recovered syntactic tree distances. PCA alone cannot isolate grammar.'],[4,'Brinkmann et al. · 2025','Shared morphosyntactic features can be probed and intervened on across languages.']]},
 {id:'script',title:'Script and abstraction',short:'Script',pos:[.115,.45],near:'reading',papers:[[7,'ACL · 2026','Script can dominate multilingual representations; compare native and transliterated forms before claiming shared grammar.']]},
 {id:'routes',title:'Finding a route',short:'Routes',pos:[.885,.45],near:'speaking',papers:[[0,'Dijkstra · 1959','Find the lowest total cost among paths with nonnegative edge costs.'],[1,'Golovin & Krause · 2011','Choose observations for expected information, subject to assumptions about diminishing returns.']]},
 {id:'recall',title:'The invisible learner state',short:'Recall research',pos:[.65,.80],near:'lens',papers:[[2,'Corbett & Anderson · 1994','Infer latent knowledge from observed responses. Recall itself is not directly observed.']]},
 {id:'compute',title:'Test and build',short:'Experiments',pos:[.33,.79],near:'belt',papers:[[6,'Belrose et al. · 2023','Erase linearly detectable information and compare performance against controls.'],[8,'Dettmers et al. · 2023','Train adapters on a frozen quantized model to reduce memory; validate representation geometry before quantizing.']]}
];
function drawResearch(g){
  const {w,h}=sky;
  for(const r of researchStars){
    let x=w*r.pos[0],y=h*r.pos[1];
    const narrow=w<480,anchor=r.pos[0]<.2?'start':r.pos[0]>.8?'end':'middle';
    const target=positions[r.near];if(target)curve(g,'M'+f(x)+' '+f(y)+'L'+f(target[0])+' '+f(target[1]),'#d4bc88',.65,.26,'2 5');
    const n=el('g',{'data-research':r.id,transform:'translate('+f(x)+' '+f(y)+')'},g);
    control(n,'Research guide: '+r.title+' ('+r.papers.length+' '+(r.papers.length===1?'source':'sources')+')');
    el('title',{},n,r.title+' · '+r.papers.map(p=>p[1]).join('; '));
    el('circle',{r:17,fill:'transparent'},n);
    el('circle',{r:13,fill:'#192b2c',stroke:'#bda675','stroke-width':.8,opacity:.98},n);
    el('circle',{r:15.5,class:'focusring'},n);
    el('circle',{cy:-4,r:3.4,fill:'#e1c58d'},n);
    el('path',{d:'M-7 8V5Q-7 0 0 0Q7 0 7 5V8Z',fill:'#699a85'},n);
    if(r.papers.length>1)el('circle',{cx:10,cy:-10,r:3.2,fill:'#e1c58d'},n);
    if(sky.selection.kind==='research'&&sky.selection.key===r.id)el('circle',{r:17,fill:'none',stroke:'#f7d695','stroke-width':1.7},n);
    el('text',{x:anchor==='start'?17:anchor==='end'?-17:0,y:anchor==='middle'?(r.pos[1]>.7?-20:25):4,'text-anchor':anchor,class:'research-label'},n,narrow&&r.id==='recall'?'Memory':r.short);
    bodies.set('research-'+r.id,{x,y});
  }
}

function mapData(){
  const grid=$('gridlines'), cel=$('celestial'), marks=$('stars'), notes=$('annotations'), guides=$('research-stars'),{w,h}=sky;
  [grid,cel,marks,notes,guides].forEach(g=>{g.textContent="";}); points.clear();bodies.clear();makePositions();
  if(sky.mode==='plane'){
    for(const [a,b] of [['reading','speaking'],['listening','writing']]){
      const p=positions[a],q=positions[b];curve(grid,'M'+f(p[0])+' '+f(p[1])+'L'+f(q[0])+' '+f(q[1]),'#9dbeb0',.65,.23,'2 6');
    }
    for(let i=0;i<3;i++){el('ellipse',{cx:w*.47,cy:h*.50,rx:w*(.31+i*.055),ry:h*(.20+i*.045),fill:'none',stroke:i===1?'#c3a079':'#8da5a4','stroke-width':.65,'stroke-dasharray':i===1?'2 6':'',opacity:.24,transform:'rotate(-14 '+f(w*.47)+' '+f(h*.50)+')'},grid);}
    lens(cel);belt(cel);
    modes.forEach((m,i)=>planet(notes,m,i));
  }else{
    const left=w*.10,right=w*.90,y=h*.64;
    curve(grid,'M'+f(left)+' '+f(y)+'H'+f(right),'url(#ladder-line)',2,.9);
    for(const pct of [0,25,50,75,100]){const x=lerp(left,right,pct/100);curve(grid,'M'+f(x)+' '+f(y-5)+'v11','#adc0b9',.8,.66);el('text',{x,y:y+20,'text-anchor':'middle',class:'axisValue'},notes,String(pct));}
    el('text',{x:left,y:y+39,class:'axislabel'},notes,'Consume');el('text',{x:right,y:y+39,'text-anchor':'end',class:'axislabel'},notes,'Produce');
  }
  const low=h*(w<450?.828:.869), rack=el('g',{},grid),base=w*.075,room=Math.min(w*.19,104);
  curve(rack,'M'+f(base-6)+' '+f(low)+'H'+f(base+room+5),'#8c9b9a',.55,.46);
  el('text',{x:base+room+12,y:low+3,class:'tagline'},rack, w<480?'Outside scale':'Outside language turns');
  const used=[],counts=new Map(),peakCount=Math.max(...actual.map(r=>actual.filter(n=>n.position===r.position).length));
  const packed=(home,rho)=>{
    for(let i=0;i<200;i++){
      const k=rho*Math.sqrt(i)*.68,a=i*2.399963;
      const candidate={x:home.x+k*Math.cos(a),y:home.y+k*Math.sin(a)};
      if(used.every(p=>Math.hypot(candidate.x-p.x,candidate.y-p.y)>rho)){used.push(candidate);return candidate;}
    }
    used.push(home);return home;
  };
  for(const row of rows){
    const marker=row.positionKind.endsWith('marker');let point;
    if(marker){const i=outside.indexOf(row);point={x:base+room*i/Math.max(1,outside.length-1),y:low};}
    else if(sky.mode==='plane')point=packed(coordinate(row),clamp(w*.009,3.7,7.4));
    else{const k=counts.get(row.position)||0;counts.set(row.position,k+1);const pitch=Math.min(9,(h*.43)/(peakCount+1));point={x:w*(.10+.8*row.position/100),y:h*.64-7-k*pitch};}
    points.set(row.id,point);
    const selected=sky.selection.kind==='exercise'&&sky.selection.key===row.id;const rr=marker?2.1:clamp(w/280,1.6,2.9);
    const n=el('g',{transform:'translate('+f(point.x)+' '+f(point.y)+')','data-star':row.id,'aria-label':row.label,class:'spot'},marks);el('title',{},n,row.label);
    el('circle',{r:Math.max(3.4,rr+1),class:'star-hit'},n);
    if(marker){el('path',{d:'M0 -3L3 0 0 3 -3 0Z',fill:'#162026',stroke:'#c6cdc2','stroke-width':.8},n);}
    else{el('circle',{r:rr,fill:row.status==='defined'?rgbAt(row.position):'#15252b',stroke:rgbAt(row.position),'stroke-width':.95},n);}
    if(selected)el('circle',{r:7,fill:'none',stroke:'#ffdb9c','stroke-width':1.35},n);
  }
  if(sky.mode==='plane'){
    // Labels remain above the data points and keep their own pointer/touch targets.
    for(const m of modes) {const p=positions[m.id];el('circle',{cx:p[0],cy:p[1],r:0,fill:'none'},notes);}
    drawResearch(guides);
  }
  $('plot-label').textContent=sky.mode==='plane'?'Channel map':'Exercise ladder';
  $('map-status').textContent=sky.mode==='plane'?'Four language channels':'0 consume – 100 produce';
  $('plane-mode').setAttribute('aria-pressed',sky.mode==='plane');$('ladder-mode').setAttribute('aria-pressed',sky.mode==='ladder');
}
function transform(){
  stage.setAttribute('transform','translate('+f(sky.tx)+' '+f(sky.ty)+') scale('+f(sky.scale)+')');
  $('zoom-readout').textContent=Math.round(sky.scale*100)+'%';svg.classList.toggle('zoomed',sky.scale>1.02);
  $('zoom-out').disabled=sky.scale<=1.001;$('zoom-in').disabled=sky.scale>=4.999;
}
function bounded(x,y,z){return {x:clamp(x,sky.w*(1-z),0),y:clamp(y,sky.h*(1-z),0)};}
function stop(){cancelAnimationFrame(sky.frame);}
function camera(z,tx,ty,animate=true){
  stop();z=clamp(z,1,5);const target=bounded(tx,ty,z),start=[sky.scale,sky.tx,sky.ty];
  function set(t){sky.scale=lerp(start[0],z,t);sky.tx=lerp(start[1],target.x,t);sky.ty=lerp(start[2],target.y,t);transform();}
  if(!animate||reduced.matches){set(1);return;}
  const began=performance.now();function step(time){const u=Math.min(1,(time-began)/310);set(1-(1-u)**3);if(u<1)sky.frame=requestAnimationFrame(step);}
  sky.frame=requestAnimationFrame(step);
}
function focusPoint(p,z,animate=true){if(!p)return;camera(z,sky.w*.5-p.x*z,sky.h*.5-p.y*z,animate);}
function zoomAt(x,y,z,animate=true){z=clamp(z,1,5);const r=z/sky.scale;camera(z,x-(x-sky.tx)*r,y-(y-sky.ty)*r,animate);}
function focusCurrent(animate=true){
  const {kind,key}=sky.selection;
  if(kind==='exercise')focusPoint(points.get(key),2.7,animate);
  else if(kind==='research')focusPoint(bodies.get('research-'+key),2.0,animate);
  else if(kind==='cluster')focusPoint(bodies.get(key),1.95,animate);
  else if(kind==='feature')focusPoint(bodies.get(key),2.1,animate);
  else if(kind==='tour'&&key>0){const id=['','listening','speaking','lens'][key];focusPoint(bodies.get(id),key===3?2.1:1.72,animate);}
  else camera(1,0,0,animate);
}
const tour=[
  {title:'A word during a game.',body:'A player needs an Arabic word for a joke. A friend supplies it. Follow what each person contributes to the exchange.',note:'A single exchange can cross the whole map.',next:'Follow the exchange'},
  {title:'A friend supplies the word.',body:'The player listens for the Arabic expression. Its wording comes from someone else.',note:'Listening · 0 on the ladder for this act.',next:'Follow the reply'},
  {title:'The player builds the joke.',body:'The player chooses a message and says an original sentence using the borrowed word.',note:'Speaking · 100 for the message. The word still has a source.',next:'Look for recall'},
  {title:'Will the word come back?',body:'The game ends before the player uses it again. A fresh prompt another day could show whether they can supply the word with the target hidden.',note:'Later response · unknown.',next:'Return to the whole map'}
];
const btn=(id,label)=>'<button type="button" class="primary" id="'+id+'">'+cut(label)+' <span aria-hidden="true">→</span></button>';
const eyebrow=t=>'<p class="eyebrow">'+cut(t)+'</p>';
const head=t=>'<h2 id="detail-title">'+cut(t)+'</h2>';
function panel(){
  const {kind,key}=sky.selection,body=$('detail-interior'),actions=$('side-actions');
  if(kind==='tour'){
    const d=tour[key];body.innerHTML=eyebrow('Field guide · '+(key+1)+' / 4')+head(d.title)+'<p>'+cut(d.body)+'</p><div class="route" aria-hidden="true">'+tour.map((_,i)=>'<i class="'+(i<=key?'done':'')+'"></i>').join('')+'</div><p class="phase-note">'+cut(d.note)+'</p>';
    actions.innerHTML=btn('tour-next',d.next);
  }else if(kind==='research'){
    const r=researchStars.find(r=>r.id===key);
    body.innerHTML=eyebrow('Research constellation · '+r.papers.length+' '+(r.papers.length===1?'source':'sources'))+head(r.title)+'<p class="phase-note">Welcome. We are paper-based guides to '+cut(r.title.toLowerCase())+'. Let us show you what the research means for Nabu.</p>'+r.papers.map(p=>'<div class="paper-note"><span class="phase">'+cut(p[1])+'</span><p><b>Meet the guide.</b> '+cut(p[2])+'</p><a href="./routes.html#guide-'+p[0]+'">Explore diagram &amp; ask the guide ↗</a></div>').join('')+'<p class="phase-note">Curated research summaries, not the authors speaking. The dotted tether is a conceptual connection, not a measured coordinate.</p>';
    actions.innerHTML=btn('detail-back','Return to the whole sky');
  }else if(kind==='research-index'){
    body.innerHTML=eyebrow('Sky observatory · 9 sources')+head('Meet the research guides.')+'<p>Every constellation is attached to the part of the engine it helps explain.</p>'+researchStars.map(r=>'<button type="button" class="list-chip" data-guide-star="'+r.id+'">'+cut(r.title)+' · '+r.papers.length+' ↗</button>').join('');
    actions.innerHTML=btn('detail-back','Return to the whole sky');
  }else if(kind==='cluster'){
    const m=modes.find(m=>m.id===key), nearby=actual.filter(r=>r.cueRoles[key]>0||r.responseRoles[key]>0);
    const keep={reading:['reader_text','context'],listening:['clip','dictation'],writing:['dictation','peer'],speaking:['dlg_repeat','aiconv']}[key].filter(id=>nearby.some(r=>r.id===id));
    body.innerHTML=eyebrow('Channel')+head(m.title)+'<p>'+cut(m.guide)+'</p><hr class="pane-rule"><span class="phase">Exercises using this channel</span>'+keep.map(id=>jump(byId.get(id).label,id)).join('');
    actions.innerHTML=btn('detail-back','View the whole map');
  }else if(kind==='exercise'){
    const row=byId.get(key),marker=row.positionKind.endsWith('marker'),scope=marker?(row.positionKind==='workflow-marker'?'Workflow entry':'Unspecified format'):
      (row.range[0]===row.range[1]?'Position '+row.position+' / 100':'Example '+row.position+' / 100 · Range '+row.range.join('–'));
    body.innerHTML=eyebrow('Exercise · '+row.family)+head(row.label.includes(' · ')?row.label.split(' · ').slice(1).join(' · '):row.label)+'<div class="tag">'+cut(scope)+'</div><p>'+cut(row.reason)+'</p><hr class="pane-rule"><dl class="channels"><dt>Cue</dt><dd>'+cut(channels(row.cueRoles))+'</dd><dt>Response</dt><dd>'+cut(channels(row.responseRoles))+'</dd></dl>';
    actions.innerHTML=btn('detail-back','View the whole map');
  }else{
    const isLens=key==='lens';
    body.innerHTML=eyebrow(isLens?'Dark matter':'Asteroid field')+head(isLens?'Recall leaves traces.':'What did the cue reveal?')+
      (isLens?'<p>A word can come to mind silently. That moment is hidden. On another day, show a picture of a cat, hide its name and record the first word the learner gives before any hint.</p><hr class="pane-rule"><p class="phase-note">The answer is evidence under that cue. The halo has no measured size. A skipped prompt leaves recall unknown.</p>':
      '<p>The rocks mark barriers to interpreting recall. A picture leaves a name to supply. A first letter supplies part of it. A key showing 猫 supplies the complete answer.</p><hr class="pane-rule"><p class="phase-note">Help can make the task easier. Record what was available when the learner answered. Silence leaves the outcome open.</p>');
    actions.innerHTML=btn('detail-back','View the whole map');
  }
}
function select(kind,key,scroll=false){
  if((kind==='cluster'||kind==='feature'||kind==='tour'||kind==='research'||kind==='research-index')&&sky.mode==='ladder'&&!(kind==='tour'&&key===0))sky.mode='plane';
  sky.selection={kind,key};mapData();panel();focusCurrent();
  if(scroll){
    $('skyframe').scrollIntoView({behavior:reduced.matches?'auto':'smooth',block:'start'});
    $('detail-title').setAttribute('tabindex','-1');$('detail-title').focus({preventScroll:true});
  }
}
function switchProjection(mode){
  if(mode===sky.mode)return;sky.mode=mode;
  if(sky.selection.kind!=='exercise')sky.selection={kind:'tour',key:0};
  mapData();panel();focusCurrent(false);
}
function routeAction(target){
  const r=target.closest('[data-guide-star]');if(r){select('research',r.dataset.guideStar);return;}
  const e=target.closest('[data-exercise]');if(e){select('exercise',e.dataset.exercise,Boolean(e.closest('#bank-list')));return;}
  if(target.closest('#tour-next')){select('tour',(sky.selection.key+1)%tour.length);return;}
  if(target.closest('#detail-back'))select('tour',0);
}
$('detail').addEventListener('click',e=>routeAction(e.target));
$('bank-list').addEventListener('click',e=>routeAction(e.target));
$('plane-mode').onclick=()=>switchProjection('plane');$('ladder-mode').onclick=()=>switchProjection('ladder');
$('zoom-in').onclick=()=>zoomAt(sky.w/2,sky.h/2,sky.scale*1.4);
$('zoom-out').onclick=()=>zoomAt(sky.w/2,sky.h/2,sky.scale/1.4);
$('open-research').onclick=()=>select('research-index',0);
$('reset').onclick=()=>select('tour',0);$('open-belt').onclick=()=>select('feature','belt');$('open-lens').onclick=()=>select('feature','lens');
function coords(e){const rect=svg.getBoundingClientRect();return {x:(e.clientX-rect.left)*sky.w/rect.width,y:(e.clientY-rect.top)*sky.h/rect.height};}
function activateNode(node){
  if(!node)return false;
  const star=node.closest('[data-star]'),cluster=node.closest('[data-cluster]'),feature=node.closest('[data-feature]'),research=node.closest('[data-research]');
  if(research)select('research',research.dataset.research);else if(cluster)select('cluster',cluster.dataset.cluster);else if(feature)select('feature',feature.dataset.feature);else if(star)select('exercise',star.dataset.star);else return false;
  return true;
}
svg.addEventListener('wheel',e=>{
  if(e.deltaY===0)return;e.preventDefault();const at=coords(e);
  const delta=e.deltaY*(e.deltaMode===1?12:e.deltaMode===2?sky.h:1);
  zoomAt(at.x,at.y,sky.scale*Math.exp(-clamp(delta,-180,180)*.003),false);
},{passive:false});
svg.addEventListener('keydown',e=>{
  if(e.key==='Enter'||e.key===' '){if(activateNode(e.target))e.preventDefault();return;}
  if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();zoomAt(sky.w/2,sky.h/2,sky.scale*(e.key==='-'?1/1.4:1.4));}
  else if(e.key==='Home'||e.key==='Escape'){e.preventDefault();select('tour',0);}
  else if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const dx=e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0,dy=e.key==='ArrowUp'?40:e.key==='ArrowDown'?-40:0;camera(sky.scale,sky.tx+dx,sky.ty+dy,false);}
});
const pointers=new Map();let movement=null,suppressClick=false;
function currentGesture(){
  const pp=[...pointers.values()];
  if(pp.length===1)return {kind:'one',x:pp[0].x,y:pp[0].y,z:sky.scale,tx:sky.tx,ty:sky.ty,drag:false};
  if(pp.length===2){const a=pp[0],b=pp[1];return {kind:'two',x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),z:sky.scale,tx:sky.tx,ty:sky.ty,drag:true};}
  return null;
}
svg.addEventListener('pointerdown',e=>{
  if(e.button!==0||pointers.size>=2)return;stop();const p=coords(e);
  pointers.set(e.pointerId,p);movement=currentGesture();suppressClick=Boolean(movement&&movement.kind==='two');
});
svg.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)||!movement)return;const p=coords(e);pointers.set(e.pointerId,p);
  if(pointers.size===1&&movement.kind==='one'){
    const dx=p.x-movement.x,dy=p.y-movement.y;if(!movement.drag&&Math.hypot(dx,dy)>5){
      movement.drag=true;suppressClick=true;try{svg.setPointerCapture(e.pointerId);}catch{}
    }
    if(movement.drag&&sky.scale>1)camera(movement.z,movement.tx+dx,movement.ty+dy,false);
  }else if(pointers.size===2&&movement.kind==='two'){
    const [a,b]=[...pointers.values()],z=clamp(movement.z*Math.hypot(a.x-b.x,a.y-b.y)/movement.dist,1,5);
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2,ratio=z/movement.z;
    camera(z,x-(movement.x-movement.tx)*ratio,y-(movement.y-movement.ty)*ratio,false);suppressClick=true;
  }
});
function release(e){if(pointers.has(e.pointerId)){pointers.delete(e.pointerId);movement=currentGesture();}}
svg.addEventListener('pointerup',release);svg.addEventListener('pointercancel',release);
svg.addEventListener('click',e=>{if(suppressClick){suppressClick=false;return;}activateNode(e.target);});
function index(){
  const query=$('query').value.toLowerCase().trim(), matches=rows.filter(r=>[r.label,r.id,r.family,...have(r.cueRoles),...have(r.responseRoles)].join(' ').toLowerCase().includes(query));
  $('index-count').textContent=query?matches.length+' matching '+(matches.length===1?'entry.':'entries.'):actual.length+' language turns and examples · '+outside.length+' workflow or unspecified entries';
  const box=$('bank-list');box.className='bank-grid';const shown=query?matches:matches.slice(0,sky.visible);
  box.innerHTML=shown.length?shown.map(r=>'<button type="button" class="bank-row" data-exercise="'+cut(r.id)+'"><span class="row-number">'+(r.positionKind.endsWith('marker')?'—':String(r.position))+'</span><strong>'+cut(r.label)+'</strong><small aria-hidden="true">↗</small></button>').join(''):'<p class="no-match">No matching exercises.</p>';
  $('more').hidden=Boolean(query)||shown.length>=matches.length;
}
$('more').onclick=()=>{sky.visible=rows.length;index();};
$('query').addEventListener('input',index);
function resize(){
  const box=svg.getBoundingClientRect(),w=Math.round(box.width),h=Math.round(box.height);if(!w||!h||w===sky.w&&h===sky.h)return;
  const oldW=sky.w,oldH=sky.h,oldZ=sky.scale,oldX=sky.tx,oldY=sky.ty;
  sky.w=w;sky.h=h;svg.setAttribute('viewBox','0 0 '+w+' '+h);
  backdrop();mapData();
  if(oldW&&oldH)camera(oldZ,oldX*w/oldW,oldY*h/oldH,false);else transform();
}
panel();index();resize();if(typeof ResizeObserver!=='undefined')new ResizeObserver(resize).observe($('skyframe'));window.addEventListener('resize',resize);
})();
