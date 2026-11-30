/* Local adapter for the Chinese Pilot 0.8 sentence card. Its graph and tier state stay in the host. */
(() => {
  const $ = s => document.querySelector(s);
  const pilot = typeof focusNode === 'function';
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const label = (text, lang) => '<bdi lang="'+esc(lang)+'">'+esc(text)+'</bdi>';
  let view, anchor, busy=false;
  const dialog=document.createElement('dialog');
  dialog.id='bridge-check';
  dialog.setAttribute('aria-labelledby','bridge-title');
  document.body.append(dialog);
  const note=document.createElement('p');
  note.className='bridge-error';note.setAttribute('role','alert');note.hidden=true;
  document.body.append(note);

  function control(action,label,attrs=''){
    return '<button class="btn" data-bridge="'+esc(action)+'" '+attrs+'>'+esc(label)+'</button>';
  }
  function highlight(text,range,focusable=false){
    if(!range || text.slice(range.start,range.end)!==range.text)throw Error('The source text has changed.');
    return esc(text.slice(0,range.start))+'<mark '+(focusable?'id="bridge-target" tabindex="-1"':'')+'>'+
      esc(range.text)+'</mark>'+esc(text.slice(range.end));
  }
  function card(){
    if (!view || view.phase==='checking') return;
    if (pilot && (UI.sel?.t!=='x' || UI.sel.id!==view.sourceId || UI.res)) return;
    const panel=$('#pbody .kc');
    if (!panel) return;
    if (anchor.sourceId!==view.sourceId || (pilot && SENTBY[view.sourceId]?.zh!==view.text))
      throw Error('The recommendation belongs to another sentence.');
    const header=panel.querySelector('.c-form');
    header.lang=view.language;
    header.dir='auto';
    header.textContent=view.text;
    if(view.decision.suggested || view.phase==='done') header.innerHTML=highlight(view.text,anchor.ranges[0],true);
    if (!pilot) {
      const translation=$('#bridge-translation');
      translation.lang=view.helpLanguage;
      translation.textContent=view.translation;
    }
    panel.querySelector('.bridge-card')?.remove();
    const scenarioLabels={teacher:'Recognizes '+view.knownLabel, neither:'Neither demonstrated', both:'Both demonstrated'};
    const section=document.createElement('section');
    section.className='bridge-card';
    const decision=view.decision;
    let content='<label>Fictional Susan <select id="bridge-case">'+Object.entries(scenarioLabels).map(([k,v])=>
      '<option value="'+k+'" '+(view.scenario===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
    if(view.phase==='done'){
      const r=view.result, kinds=r.practiceHelp.map(p=>p.kind==='gloss'?'term gloss':'sentence translation');
      content+='<h3>Check recorded</h3><p><b>'+esc(r.choice)+'</b> · '+esc(r.outcome)+
        ' · contextual recognition in '+label(view.checkText,view.language)+'</p>'+
        '<p>Earlier help: '+esc(kinds.join(' and '))+'. Hints in this check: '+r.checkHelp.receiptIds.length+'.</p>'+
        '<p>Recall and production: not assessed.</p>'+
        '<p>'+esc(decision.why)+'</p>'+
        control('replay','Replay this starting state');
    } else if(view.phase==='help'){
      content+='<h3>'+label(anchor.ranges[0].text,view.language)+'</h3><p>'+label(view.gloss,view.helpLanguage)+'</p>'+
        control('return','Return to '+view.sourceId+' · '+view.text);
    } else if(view.phase==='returned'){
      const range=anchor.ranges[0];
      content+='<p>Returned to <b>'+esc(view.sourceId)+'</b>, '+label(range.text,view.language)+
        ' at ['+esc(range.start)+', '+esc(range.end)+'). The earlier gloss is recorded.</p>'+
        control('check','Try a fresh reading check');
    } else{
      content+='<h3>'+(decision.suggested?'Why '+esc(decision.suggested.term.form)+' next?':'No suggestion')+'</h3>'+
        '<p>'+esc(decision.why)+'</p><p>Recall and production: not assessed.</p>'+
        (decision.suggested?control('help','Open contextual help'):'');
    }
    section.innerHTML=content;
    const packs=document.createElement('a');
    packs.href='/packs'; packs.textContent='Sentence packs'; section.append(packs);
    panel.append(section);
  }
  if (pilot) {
    const originalPanel=drawPanel;
    drawPanel=function(model){originalPanel(model);card();};
  }

  function paint(data){
    view=data;
    if(data.anchor)anchor=data.anchor;
    document.body.classList.toggle('bridge-testing',data.phase==='checking');
    if(data.phase==='checking'){
      const check=data.check;
      dialog.innerHTML='<h2 id="bridge-title">Fresh reading check</h2><p class="c-form" dir="auto" lang="'+esc(view.language)+'">'+
        highlight(check.sourceText,check.targetSpans[0])+'</p><p lang="'+esc(data.promptLanguage)+'">'+esc(check.prompt)+'</p><div class="bridge-options" dir="auto" lang="'+esc(view.helpLanguage)+'">'+
        check.options.map(o=>control('answer',o.text,'data-choice="'+esc(o.id)+'"')).join('')+'</div>';
      if(!dialog.open)dialog.showModal();
    }else{
      if(dialog.open)dialog.close();
      dialog.replaceChildren();
      if (pilot) {
        UI.modal=null;
        focusNode('x',view.sourceId,true);
      } else {
        card();
      }
      if(data.phase==='returned')$('#bridge-target')?.focus();
    }
    document.body.classList.remove('bridge-loading');
  }
  // A reload of the fresh item has no reason to render its training sentence.
  dialog.addEventListener('cancel',e=>e.preventDefault());
  async function request(name,body){
    const r=await fetch('/api/'+name+location.search,{method:body?'POST':'GET',cache:'no-store',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    const data=await r.json();
    if(!r.ok)throw Error(data.error || 'The local replay could not be read.');
    return data;
  }
  async function run(fn){
    if(busy)return;
    busy=true;note.hidden=true;
    try{paint(await fn());}
    catch(error){note.textContent=error.message;note.hidden=false;}
    finally{busy=false;}
  }
  document.addEventListener('change',e=>{
    if(e.target.id==='bridge-case')run(()=>request('replay',{scenario:e.target.value,runId:view.runId}));
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-bridge]');
    if(!b)return;
    const action=b.dataset.bridge;
    if(action==='replay')return run(()=>request('replay',{scenario:view.scenario,runId:view.runId}));
    run(()=>request(action,{runId:view.runId,anchorId:view.anchorId || anchor?.occurrenceId,
      ...(action==='answer'?{attemptId:view.check.id,optionId:b.dataset.choice}:{})}));
  });
  run(async()=>{
    const snapshot=await request('state');
    return snapshot.phase==='unstarted'?request('replay',{scenario:'teacher'}):snapshot;
  });
})();
