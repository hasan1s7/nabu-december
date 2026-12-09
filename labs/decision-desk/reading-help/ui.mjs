const el=id=>document.getElementById(id);
function make(tag,text) {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function control(label,fn,cls='') {const b=make('button',label);b.type='button';b.className=cls;b.onclick=fn;return b;}
const request=globalThis.nabuOfflineRequest ?? (async function(path,body){
  const response=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error),{status:response.status});return data;
});
let state, active, sequence=0, profileEpoch=0;
const buttons=new Map();
function dismiss(restore=true) {
  sequence++;
  if(!active)return;
  const {button,top,left,box}=active;box.remove();button.setAttribute('aria-expanded','false');active=null;
  if(restore){button.focus({preventScroll:true});window.scrollTo(left,top);}
}
function renderUsage(){
  el('count').textContent='('+state.saved.length+')';
  const list=el('saved');list.replaceChildren();
  if(!state.saved.length)list.append(make('li','No saved places yet.'));
  for(const ref of state.saved){const li=make('li');li.append(control(ref.quote+' · '+ref.segment,()=>{
    const b=buttons.get(ref.span);
    if(ref.source!==state.passage.id || ref.revision!==state.passage.version || !b){el('status').textContent='The saved revision is unavailable.';return;}
    el('saved-panel').open=false;b.focus();b.scrollIntoView({block:'center'});openHelp(ref,b);
  }));list.append(li);}
  el('log').replaceChildren(...state.attempts.map(a=>make('li',a.anchor.quote+' · '+a.status+' · '+a.anchor.source+' v'+a.anchor.revision+' · '+a.anchor.span+' ['+a.anchor.range.join(', ')+') · '+(a.evidenceIds.join(', ')||'no recognition evidence used')+' · no practice assigned')));
}
function renderPassage(){
  const article=el('passage');article.replaceChildren();buttons.clear();el('reader').value=state.reader;
  for(const seg of state.passage.segments){const p=make('p'),chars=Array.from(seg.text);let pos=0;
    for(const a of state.passage.annotations.filter(a=>a.segmentId===seg.id).sort((a,b)=>a.start-b.start)){
      p.append(chars.slice(pos,a.start).join(''));
      const b=control(a.quote,()=>openHelp({source:state.passage.id,revision:state.passage.version,span:a.id},b),'word');
      b.dataset.span=a.id;b.setAttribute('aria-expanded','false');buttons.set(a.id,b);p.append(b);pos=a.end;
    }
    p.append(chars.slice(pos).join(''));article.append(p);
  }
  renderUsage();
}
async function openHelp(ref,b){
  const position=active?.button===b?active:{top:window.scrollY,left:window.scrollX};dismiss(false);
  const id=sequence, epoch=profileEpoch, box=make('aside');box.lang='en';box.tabIndex=-1;box.setAttribute('aria-label','Help for '+b.textContent);
  box.append(make('p','Looking up '+b.textContent+'…'),control('Keep reading',()=>dismiss()));
  b.closest('p').after(box);b.setAttribute('aria-expanded','true');active={top:position.top,left:position.left,button:b,box};box.focus({preventScroll:true});
  try{
    const result=await request('lookup',{id:crypto.randomUUID(),expectedReader:state.reader,ref});
    if(epoch!==profileEpoch)return;
    if(!state.attempts.some(a=>a.id===result.receipt.id)){state.attempts.push(result.receipt);renderUsage();}
    if(id!==sequence)return;
    const {result:r,receipt}=result;box.replaceChildren();box.dataset.kind=r.status;
    const bar=make('div');bar.className='controls';bar.append(control('Keep reading',()=>dismiss(),'primary'));
    if(r.status==='failed'){box.append(make('strong',r.message));bar.append(control('Retry lookup',()=>openHelp(ref,b)));box.append(bar);return;}
    box.append(make('strong',r.gloss));
    const detail=make('details');detail.append(make('summary',r.status==='card'?'How it’s built':'In this sentence'),make('p',r.detail));detail.open=!!r.expanded;box.append(detail);
    if(r.previous){const d=make('details');d.append(make('summary','Earlier example'),make('p',r.previous.quote),make('p',r.previous.prompt+' You answered “'+r.previous.response+'” independently.'));box.append(d);}
    const isSaved=state.saved.some(s=>s.source===ref.source&&s.revision===ref.revision&&s.span===ref.span);
    const save=control(isSaved?'Saved':'Save this place',async()=>{
      save.disabled=true;
      try{const reply=await request('save',{id:receipt.id,expectedReader:state.reader});if(epoch!==profileEpoch)return;
        if(!state.saved.some(s=>s.span===reply.saved.span&&s.source===reply.saved.source&&s.revision===reply.saved.revision))state.saved.push(reply.saved);
        save.textContent='Saved';renderUsage();el('status').textContent='Place saved.';}
      catch{save.disabled=false;el('status').textContent='Save failed. Try again from this place.';}
    });save.disabled=isSaved;bar.append(save);box.append(bar);
  }catch{if(id!==sequence)return;box.dataset.kind='failed';box.replaceChildren(make('strong','Help is unavailable. Your place is here.'),control('Keep reading',()=>dismiss()),control('Retry lookup',()=>openHelp(ref,b)));}
}
async function start(choice){
  const epoch=++profileEpoch;dismiss(false);el('reader').disabled=true;el('status').textContent='';
  try {
    if(choice)await request('session',{reader:choice});
    let next;try{next=await request('state');}catch(e){if(choice||e.status!==401)throw e;await request('session',{reader:'new'});next=await request('state');}
    if(epoch===profileEpoch){state=next;renderPassage();}
  }catch{el('passage').replaceChildren();el('saved').replaceChildren();el('log').replaceChildren();el('count').textContent='';el('status').replaceChildren('The reader could not load. ',control('Try again',()=>start(choice)));}
  finally{if(epoch===profileEpoch)el('reader').disabled=false;}
}
el('reader').onchange=()=>start(el('reader').value);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active){e.preventDefault();dismiss();}});
start();
