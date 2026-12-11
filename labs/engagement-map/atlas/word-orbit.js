/* A single-source V2 walkthrough embedded in the vocabulary sky and the original night sky. */
(() => {
  'use strict';
  const host = document.createElement('section');
  host.id = 'word-orbit';
  const header = document.querySelector('header');
  header.after(host);
  const root = host.attachShadow({mode:'open'});
  const isV2 = location.pathname.endsWith('/v2.html');
  const primary = isV2 || location.pathname.endsWith('/journey.html');
  const controls = Array.from(document.querySelectorAll('a[data-orbit-open]'));
  const label = {continue:'Keep reading',chooseForm:'Recognize the form',supply:'Retrieve the word',write:'Write a message'};
  const orbitNames=['Reading','Recognition','Retrieval','Use'];
  const scaleByAction={chooseForm:1,supply:2,write:3};
  const base={termId:'ru:книга',senseId:'book',formId:'nom-pl',language:'ru'};
  const passages=['На столе лежат книги. Я возьму одну в поезд.','Вот новые книги для поездки.'];
  const history=[], encounters=[];
  const storageKey='nabu-one-word-orbit-v1';
  let stage='read', chosen=null, inspected=null, hint=false, response='', attempt=0, zoom=1, turn=0;
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { const p=sessionStorage.getItem('nabu-sky-motion'); if(p) paused=p==='paused'; } catch {}
  let targets=[], pressX=0, pressY=0, pinching=false; const fingers=new Map();
  let data, coords, pos, frame=0, clock=0, last=0, drag=null, started=false, opened=false;
  const node=id=>root.getElementById(id);
  const stamp=()=>Date.now();
  const occurrence=(id)=>Object.assign({id},base);
  const nextInput=(events)=>({occurrence:occurrence('upcoming-prompt'),history:events,now:stamp(),goal:'produce',intent:'practice',focus:'form',productionChannel:'writing',availableChannels:['reading','writing'],availableActionIds:['chooseForm','supply','write'],budgetSeconds:60,policy:'history',objective:'balanced'});
  const next=(events=history)=>window.NabuV2.recommend(nextInput(events)).action.id;
  const ring=()=>Math.max(0,...history.filter(e=>e.outcome==='accepted').map(e=>scaleByAction[e.actionId]||0));
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function record(action,outcome,title,detail,assisted=false) {
    const from=ring(), before=next(), i=history.length+1;
    history.push(Object.assign({},base,{id:'encounter-'+i,occurrenceId:'cue-'+i,actionId:action,channel:['supply','write'].includes(action)?'writing':'reading',at:stamp(),outcome,assisted}));
    encounters.push({i,title,detail,from,to:ring(),before,after:next(),decisive:next(history.slice(0,-1))!==next(),outcome});
    inspected=null;
  }
  function button(text,act,secondary=false){return '<button type="button" data-act="'+act+'" class="'+(secondary?'sub':'primary')+'">'+esc(text)+'</button>'}
  function sentence(){return '<blockquote lang="ru">На столе лежат <mark>книги</mark>. Я возьму одну в поезд.</blockquote>'}
  function normalized(s){return s.normalize('NFC').toLowerCase().trim().replace(/[.,!?…]/g,'').replace(/\s+/g,' ')}
  function testResponse(raw) {
    const x=normalized(raw);
    if(!x)return;
    if(chosen==='write' && history.some(e=>e.actionId==='write'&&e.outcome==='hint') && x==='книги на полке') {
      response=raw;record(chosen,'unresolved','Wrote with a model','Your sentence matches the model you saw. It is saved as supported writing.');stage='supported';render();return;
    }
    if(chosen==='supply' && x==='книги' && history.some(e=>e.actionId==='supply'&&e.outcome==='hint')){
      record(chosen,'unresolved','Supplied it after a hint','You supplied the word after seeing it earlier in this visit. This supported attempt leaves independent retrieval open.');stage='afterHelp';
    } else if(chosen==='supply' && x==='книги') {
      record(chosen,'accepted','Retrieved the word','You supplied the Russian plural with the target hidden.');stage='receipt';
    } else if(chosen==='write' && /^(?:(?:те|эти|твои|ваши|наши|новые) )?книги (?:лежат |стоят |находятся )?на (?:верхней |нижней )?полке$|^на (?:верхней |нижней )?полке (?:лежат |стоят |находятся )?(?:(?:те|эти|твои|ваши|наши|новые) )?книги$/.test(x)) {
      response=raw;record(chosen,'accepted','Used it in a new message','Your message locates the books on the shelf and uses the plural form.');stage='done';
    } else {response=raw;record(chosen,'unresolved','Answer left open','This response falls outside the small authored answer key. You can revise it or return to the passage.');stage='receipt';}
    render();
  }
  root.innerHTML=`<style>
  :host{display:block;background:#0b1a20;color:#e7eee4;--gold:#f1cf92;font:15px/1.45 system-ui,sans-serif}*{box-sizing:border-box}button,input,textarea{font:inherit}button{cursor:pointer}button:focus-visible,textarea:focus-visible{outline:3px solid #dfad64;outline-offset:3px}.shell{max-width:1640px;margin:auto;padding:clamp(12px,2.5vw,42px)}.top,.tools,.line,.log{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.top{justify-content:space-between;margin-bottom:16px}.brand,.eyebrow{letter-spacing:.09em;text-transform:uppercase;font:600 11px/1.5 ui-monospace,monospace}.brand{color:#a7d5bc}.exit,.tools button,.log button{color:#e4ebdf;background:#1b3435;border:1px solid #476364;border-radius:8px;padding:7px 11px}.grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(305px,1fr);border:1px solid #53685f;border-radius:18px;overflow:hidden}.left{background:radial-gradient(ellipse at 50% 50%,#243c38,#0a1821 72%);min-width:0}.skyhead{padding:14px 16px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.tools button{font-size:13px;min-height:36px}.routepill{position:absolute;bottom:8px;left:12px;z-index:1;max-width:calc(100% - 24px);background:#122a2bea;color:#efdfbc;padding:5px 10px;border:1px solid #6d735c;border-radius:18px;font-size:12px;pointer-events:none}.map{position:relative;height:clamp(360px,52vh,650px)}canvas{width:100%;height:100%;touch-action:pan-y;display:block;cursor:grab}.logbox{padding:12px 17px 16px;border-top:1px solid #435a54}.log{margin:7px 0}.log button{border-radius:20px;font-size:13px}.log [aria-pressed=true]{border-color:var(--gold);color:var(--gold)}.why{margin:7px 0 0;min-height:42px;font-size:14px;color:#cfdfd5}.note{font-size:12px;color:#acc1b9;margin:5px 0 0}.story{color:#163c31;background:#f1f4ec;padding:clamp(19px,2.2vw,38px)}h1{font:normal clamp(32px,3.4vw,53px)/1.06 Georgia,serif;margin:9px 0 16px;letter-spacing:-.035em}p{margin:10px 0}blockquote{font:clamp(23px,2.2vw,34px)/1.38 Georgia,serif;background:#fff;border-left:3px solid #bc9451;margin:20px 0;padding:13px 16px}mark{color:inherit;background:#f2dcaa;border-radius:3px}button.primary,button.sub{border-radius:9px;border:1px solid #557a66;padding:10px 13px;text-align:left}button.primary{background:#18503e;color:#fff}button.sub{background:transparent;color:#285140}.line{margin-top:17px}.story small{display:block;color:#4c6659}.cue{width:100%;margin-top:9px;min-height:68px;padding:10px;border:1px solid #8ba397;border-radius:7px}.receipt{padding:12px;background:#dfeadf;border-radius:8px;margin:14px 0}.step{color:#496b57;font-size:13px}.answer{display:block;margin:10px 0;width:100%}.highlight{color:#edd7ad}.skyhead strong{font:20px Georgia}.status{padding:0 16px}.entry{display:block;margin:10px auto;background:#1c5144;color:white;border:0;border-radius:8px;padding:9px 15px}@media(max-width:780px){.grid{grid-template-columns:1fr}.map{height:clamp(220px,36vh,340px)}.top{margin-bottom:9px}.story{padding:17px}.logbox{padding:8px 13px}.why{min-height:0}.shell{padding:8px}.skyhead{padding:9px 12px 0}.tools{gap:3px}.tools button{padding:5px 7px}.note{font-size:11px}}
  </style><button class="entry" data-act="open">Follow one word through the sky</button><main class="shell" hidden><div class="top"><span class="brand">Nabu · vocabulary sky</span><button class="exit" data-act="close">Back to the wider sky</button></div><div class="grid"><section class="left" aria-label="Vocabulary and encounter orbits"><div class="skyhead"><strong id="skytitle"></strong><div class="tools"><button data-act="minus" aria-label="Zoom out">−</button><output id="zoom"></output><button data-act="plus" aria-label="Zoom in">+</button><button data-act="fit">Fit</button><button data-act="pause"></button></div></div><div class="map"><div class="routepill" aria-live="polite"></div><canvas aria-label="Word orbit diagram. The encounter timeline below gives the same information."></canvas></div><p class="status" role="status"></p><div class="logbox"><span class="eyebrow">Encounter trail</span><div class="log" aria-label="Inspect encounters"></div><p class="why" aria-live="polite"></p><p class="note">The central pin marks the lexical entry. Rings show the furthest demonstrated use in this visit. The violet drift is illustrative.</p></div></section><section class="story" aria-live="polite"></section></div></main>`;
  const shell=root.querySelector('.shell'), entry=root.querySelector('.entry'), plot=root.querySelector('canvas');
  const style=document.createElement('style');style.textContent='body.orbit-open > main,body.orbit-open > footer,body.orbit-open > header{display:none!important}body.orbit-open{margin:0;background:#0b1a20}';document.head.append(style);
  function resume(){try{const v=JSON.parse(sessionStorage.getItem(storageKey)||'null');
    if(!v||!Array.isArray(v.history)||!v.history.length||v.history.length!==v.encounters.length||!['read','help','exercise','receipt','done','supported','afterHelp'].includes(v.stage))return false;
    history.push(...v.history);encounters.push(...v.encounters);stage=v.stage;chosen=v.chosen;attempt=v.attempt;hint=v.hint;response=v.response||'';return true;
  }catch{return false}}
  function remember(){try{sessionStorage.setItem(storageKey,JSON.stringify({history,encounters,stage,chosen,attempt,hint,response}))}catch{}}
  function open(){ if(opened)return;opened=true;shell.hidden=false;entry.hidden=true;entry.style.display='none';document.body.classList.add('orbit-open');if(!started){started=true;if(!resume())record('continue','seen','Read the passage','You encountered the plural form in the train passage. Reading alone leaves the exercise at form recognition.');loadSky();}render();window.scrollTo(0,0);}
  function close(){opened=false;shell.hidden=true;entry.hidden=false;entry.style.display='';document.body.classList.remove('orbit-open');cancelAnimationFrame(frame);frame=0;entry.focus();}
  controls.forEach(c=>c.addEventListener('click',ev=>{ev.preventDefault();open()}));
  function drawTrail(){
    const idx=inspected===null?encounters.length-1:inspected;
    root.querySelector('.log').innerHTML=encounters.map((r,i)=>'<button data-index="'+i+'" aria-pressed="'+(i===idx)+'">'+r.i+' · '+esc(r.title)+'</button>').join('');
    const r=encounters[idx];
    root.querySelector('.routepill').textContent=r.to===3?'Use demonstrated · return to the passage':('After encounter '+r.i+' · Next: '+label[r.after]);
    root.querySelector('.why').innerHTML='<b class="highlight">Encounter '+r.i+' · '+orbitNames[r.from]+(r.to!==r.from?' → '+orbitNames[r.to]:' orbit retained')+'.</b> '+esc(r.detail)+(r.decisive?' Without this encounter the next exercise would be “'+esc(label[r.before])+'.” With it: “'+esc(label[r.after])+'.”':'');
  }
  function start(){chosen=next();attempt++;stage='exercise';hint=false;inspected=null;render()}
  function render(){
    remember();const masking=stage==='exercise' && chosen!=='chooseForm';
    node('skytitle').textContent=masking?'Your word in orbit':'книги · books';
    let title,body,act='';
    if(stage==='read'){title='Books for the train';body=sentence()+'<p>There are books on the table. You’re taking one on the train.</p>';act=button('Follow книги','start')+button('Word help','help',true);}
    if(stage==='help'){title='One book or several?';body=sentence()+'<p><b>книга</b> is the dictionary form. Here, <b>книги</b> means “books.” The plural verb <i>лежат</i> is the clue.</p>';act=button('Try a fresh sentence','start');}
    if(stage==='exercise'){
      if(chosen==='chooseForm'){title='How many books?';body='<blockquote lang="ru">'+passages[attempt%2]+'</blockquote><p>Which reading fits this sentence?</p>';act=button('Several books','correct')+button('One book','miss',true);}
      else if(chosen==='supply'){title='Bring the word back';body=(history.some(e=>e.actionId==='supply'&&e.outcome==='hint')?'<p>At the library, label a stack for the Russian shelf. Write the plural word for books.</p>':'<p>A friend asks what you packed. Write the Russian plural for “books.”</p>')+'<form><label for="reply">Your word</label><textarea class="cue" id="reply" required autocomplete="off"></textarea><button class="primary">Check my word</button></form>';act=button('Show the word','hint',true);}
      else{title='Leave a note for a friend';body='<p>Your friend is looking for the books. Leave them a Russian message saying the books are on the shelf.</p><small>Useful phrase: <span lang="ru">на полке</span> means “on the shelf.”</small><form><label for="reply">Your message</label><textarea id="reply" class="cue" required autocomplete="off"></textarea><button class="primary">Save my message</button></form>';act=button('Show a model message','hint',true);}
      act+=button('Back to the passage','back',true);
    }
    if(stage==='receipt'){
      const r=encounters[encounters.length-1];title=r.title;body='<p>'+esc(r.detail)+'</p>'+(hint?'<blockquote lang="ru">'+(chosen==='write'?'Книги на полке.':'книги')+'</blockquote>':'')+'<div class="receipt"><small>Next exercise</small><strong>'+label[next()]+'</strong></div>';act=button('Try the next exercise','start')+button('Read the passage again','back',true);
    }
    if(stage==='afterHelp'){title='You found the word again';body='<p>You used a recent cue. You can try the word in a message of your own.</p>';act=button('Try writing a message','practiceWrite')+button('Back to the passage','back',true);}
    if(stage==='supported'){title='Your note is ready';body='<blockquote lang="ru">'+esc(response)+'</blockquote><p>The writing attempt is recorded with help. The demonstrated orbit stays where it was.</p>';act=button('Return to the passage','back');}
    if(stage==='done'){title='You used it.';body='<p>Your friend now knows where to look.</p><blockquote lang="ru">'+esc(response)+'</blockquote><p>You went from reading the word to writing a new message. Encounter '+encounters.length+' moved it into the use orbit.</p>';act=button('Return to the train passage','back')+button('Start a new trail','reset',true);}
    const panel=root.querySelector('.story');panel.innerHTML='<div class="step">Russian · train journey</div><h1>'+title+'</h1>'+body+'<div class="line">'+act+'</div>'+(stage==='read'?'<p><small>Next exercise · '+label[next()]+'</small></p>':'');
    if(panel.querySelector('form'))panel.querySelector('form').onsubmit=ev=>{ev.preventDefault();testResponse(node('reply').value)};
    drawTrail();node('zoom').textContent=Math.round(zoom*100)+'%';root.querySelector('[data-act=pause]').textContent=paused?'Resume drift':'Pause drift';schedule();
  }
  root.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b)return;
    if(b.dataset.index!==undefined){inspected=Number(b.dataset.index);drawTrail();schedule();return}
    switch(b.dataset.act){
      case 'reset':history.length=0;encounters.length=0;inspected=null;response='';attempt=0;chosen=null;hint=false;stage='read';record('continue','seen','Read the passage','You opened the train passage.');render();break;case 'practiceWrite':chosen='write';stage='exercise';hint=false;render();break;case 'open':open();break;case 'close':close();break;case 'start':start();break;
      case 'help':record('meaning','hint','Looked up the word','The meaning was revealed. The orbit stays at the demonstrated level.');stage='help';render();break;
      case 'correct':record('chooseForm','accepted','Recognized the plural','You recognized several books in context.');stage='receipt';render();break;
      case 'miss':record('chooseForm','missed','Checked the form','The cue refers to several books. This response leaves the recognition check open.');stage='receipt';render();break;
      case 'hint':hint=true;record(chosen,'hint','Revealed a cue','You opened the model. This is recorded as help.');stage='receipt';render();break;
      case 'back':if(stage==='exercise')record(chosen,'skipped','Returned to reading','You left the exercise before answering.');stage='read';hint=false;render();break;
      case 'pause':paused=!paused;try{sessionStorage.setItem('nabu-sky-motion',paused?'paused':'playing')}catch{}render();break;
      case 'minus':case 'plus':zoom=Math.min(4,Math.max(.7,zoom*(b.dataset.act==='plus'?1.25:.8)));render();break;
      case 'fit':zoom=1;turn=0;render();break;
    }
  });
  async function loadSky(){try{const r=await fetch('./embedding-data.json?v=1');if(!r.ok)throw Error();data=await r.json();const bytes=Uint8Array.from(atob(data.coords),x=>x.charCodeAt(0)),v=new DataView(bytes.buffer);coords=Int16Array.from({length:bytes.length/2},(_,i)=>v.getInt16(i*2,true));pos=data.concepts.indexOf('work.book')*data.languages.length+data.languages.findIndex(x=>x.code==='ru');root.querySelector('.status').textContent=data.nodes.toLocaleString()+' projected word forms · drag to turn, pinch to zoom';schedule()}catch{root.querySelector('.status').textContent='The vocabulary background could not load. The encounter orbit still works.'}}
  function schedule(){if(!opened||frame||document.hidden)return;frame=requestAnimationFrame(paint)}
  function paint(now){
    frame=0;if(!opened||document.hidden)return;if(!paused && last)clock+=Math.min(80,now-last);last=now;
    const box=plot.getBoundingClientRect(),W=box.width,H=box.height;if(!W||!H)return;
    const ratio=Math.min(devicePixelRatio||1,2);if(plot.width!==Math.round(W*ratio)||plot.height!==Math.round(H*ratio)){plot.width=Math.round(W*ratio);plot.height=Math.round(H*ratio)}
    const c=plot.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,W,H);
    const cx=W*.49,cy=H*.5,UNIT=Math.min(W*.109,H*.106)*zoom;
    if(coords){const a=Math.cos(turn),b=Math.sin(turn),s=Math.min(W,H)*zoom/44000;
      c.fillStyle='#accfbd';c.globalAlpha=.36;
      for(let i=0;i<coords.length;i+=3){const dx=coords[i]-coords[pos*3],dy=coords[i+1]-coords[pos*3+1],dz=coords[i+2]-coords[pos*3+2];c.fillRect(cx+(dx*a+dz*b)*s,cy-(dy*.91+dz*.15)*s,1.7,1.7)}
      c.globalAlpha=1;
    }
    const idx=inspected===null?encounters.length-1:inspected,r=encounters[idx];if(!r)return;
    const angle=-.65+Math.sin(clock*.0006)*.08;
    for(let i=0;i<4;i++){c.beginPath();c.ellipse(cx,cy,UNIT*(i+1),UNIT*(i+1)*.71,-.12,0,2*Math.PI);c.strokeStyle=i===r.to?'#edc886':i===r.from?'#86ba9f':'#4a6562';c.lineWidth=i===r.to?2.2:1;c.stroke()}
    const orbitPoint=i=>{const x=UNIT*(1+i)*Math.cos(angle),y=UNIT*(1+i)*.71*Math.sin(angle);return [cx+x*Math.cos(-.12)-y*Math.sin(-.12),cy+x*Math.sin(-.12)+y*Math.cos(-.12)]};
    const [x,y]=orbitPoint(r.to);if(r.from!==r.to){const [px,py]=orbitPoint(r.from);c.strokeStyle='#9dc7ac';c.setLineDash([3,3]);c.beginPath();c.moveTo(px,py);c.lineTo(x,y);c.stroke();c.setLineDash([]);c.beginPath();c.arc(px,py,4,0,Math.PI*2);c.stroke()}
    c.fillStyle='#d1a2ec21';c.beginPath();c.arc(cx+3*Math.sin(clock*.0007),cy,UNIT*.67,0,Math.PI*2);c.fill();
    c.fillStyle='#ffe2a0';c.beginPath();c.arc(cx,cy,4,0,2*Math.PI);c.fill();c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill();
    c.font='600 14px system-ui';c.lineWidth=4;c.strokeStyle='#11252a';c.textAlign='center';
    const masked=stage==='exercise'&&chosen!=='chooseForm';const drawText=(txt,xx,yy)=>{c.strokeText(txt,xx,yy);c.fillStyle='#fff1d1';c.fillText(txt,xx,yy)};
    targets=[];
    const titles=['book','livre','كتاب','libro'];
    if(coords&&!masked){
      const langs=['en','fr','ar','es'], L=data.languages.length, group=Math.floor(pos/L)*L;
      const occupied=[];c.font='12px system-ui';c.textAlign='left';
      langs.forEach((code,k)=>{const i=3*(group+data.languages.findIndex(l=>l.code===code)),dx=coords[i]-coords[pos*3],dy=coords[i+1]-coords[pos*3+1],dz=coords[i+2]-coords[pos*3+2],s=Math.min(W,H)*zoom/44000;
        const px=cx+(dx*Math.cos(turn)+dz*Math.sin(turn))*s,py=cy-(dy*.91+dz*.15)*s;
        if(px<12||px>W-60||py<20||py>H-15||Math.hypot(px-cx,py-cy)<70||occupied.some(p=>Math.abs(p[0]-px)<60&&Math.abs(p[1]-py)<22))return;
        occupied.push([px,py]);c.fillStyle='#a6c6ba';c.fillRect(px-2,py-2,4,4);c.fillText(titles[k],px+6,py+3);
      });
    }
    c.textAlign='center';c.font='600 14px system-ui';
    encounters.forEach((event,i)=>{if(i===idx)return;
      const a=1.6+i*1.9,rx=UNIT*(event.to+1),ox=rx*Math.cos(a),oy=rx*.71*Math.sin(a),px=cx+ox*Math.cos(-.12)-oy*Math.sin(-.12),py=cy+ox*Math.sin(-.12)+oy*Math.cos(-.12);
      c.beginPath();c.arc(px,py,9,0,2*Math.PI);c.fillStyle='#263e3c';c.fill();c.strokeStyle='#92b4a3';c.lineWidth=1;c.stroke();c.fillStyle='#deebda';c.fillText(event.i,px,py+4);targets.push({i,x:px,y:py});
    });
    targets.push({i:idx,x,y});
    c.lineWidth=4;c.strokeStyle='#11252a';drawText(masked?'Lexical anchor':'книга',cx,cy+22);drawText(orbitNames[r.to]+' · '+r.i,Math.max(55,Math.min(W-57,x)),Math.max(17,y-15));
    if(!paused)schedule();
  }
  const gap=()=>{const [a,b]=Array.from(fingers.values());return Math.hypot(a.x-b.x,a.y-b.y)};
  plot.style.touchAction='none';
  plot.addEventListener('pointerdown',ev=>{if(!fingers.size){pinching=false;pressX=ev.clientX;pressY=ev.clientY}fingers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});pinching=pinching||fingers.size>1;drag=ev.clientX;plot.setPointerCapture(ev.pointerId)});
  plot.addEventListener('pointermove',ev=>{if(!fingers.has(ev.pointerId))return;const old=fingers.size===2?gap():0;fingers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
    if(old>0){zoom=Math.max(.7,Math.min(4,zoom*gap()/old));node('zoom').textContent=Math.round(zoom*100)+'%'}
    else if(!pinching&&drag!==null)turn+=(ev.clientX-drag)*.009;drag=ev.clientX;schedule()});
  plot.onpointerup=ev=>{if(!pinching&&Math.hypot(ev.clientX-pressX,ev.clientY-pressY)<6){const b=plot.getBoundingClientRect();const hit=targets.find(t=>Math.hypot(t.x+b.left-ev.clientX,t.y+b.top-ev.clientY)<16);if(hit){inspected=hit.i;drawTrail();schedule()}}fingers.delete(ev.pointerId);drag=null};
  plot.onpointercancel=ev=>{fingers.delete(ev.pointerId);drag=null};
  plot.addEventListener('wheel',ev=>{if(!ev.ctrlKey)return;ev.preventDefault();zoom=Math.min(4,Math.max(.7,zoom*Math.exp(-ev.deltaY*.004)));render()},{passive:false});
  window.addEventListener('resize',schedule);document.addEventListener('visibilitychange',()=>{last=0;schedule()});
  // Preserve a scheduled fresh assessment on the original V2 entry.
  const due=isV2 && !!document.querySelector('#delayedForm');
  if(location.hash==='#word-orbit'||(primary&&!location.hash&&!due))open();
})();
