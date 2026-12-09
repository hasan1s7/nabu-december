import {reviewApi} from './review-client.mjs';
import {readerReturnUrl} from './review-route.mjs';
import {DEVICE_CHANGE} from './journal-sync.mjs';
const byId=id=>document.getElementById(id);
const work=byId('workspace'), status=byId('status');
const query=new URLSearchParams(location.search);
const returnUrl=readerReturnUrl(query);
if(returnUrl)byId('return-to-reader').href=returnUrl;
let audioUrl, displayedAccount;
function clearPrivateView(){
  work.replaceChildren();
  if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl=null;}
  status.textContent='Checking this account…';
}
async function checkAccount(){
  if(document.hidden || !displayedAccount)return;
  try{
    const response=await fetch('/api/aligned/session',{credentials:'same-origin',cache:'no-store'});
    if(!response.ok || (await response.json()).learnerId!==displayedAccount){
      clearPrivateView();location.reload();return;
    }
    work.hidden=false;
  }catch{
    work.hidden=true;status.textContent='Reconnect to verify this account and reopen its follow-up.';
  }
}
window.addEventListener('storage',event=>{
  if(event.key===DEVICE_CHANGE){clearPrivateView();location.reload();}
});
window.addEventListener('pagehide',clearPrivateView);
window.addEventListener('pageshow',event=>{if(event.persisted){clearPrivateView();location.reload();}});
window.addEventListener('focus',checkAccount);
document.addEventListener('visibilitychange',()=>{if(document.hidden)work.hidden=true;else checkAccount();});
function el(tag,text) {const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;}
function label(parent,title,input){const l=el('label',title);l.append(input);parent.append(l);return input;}
function select(parent,title,items){const node=el('select');for(const [key,value] of items)node.add(new Option(value,key));return label(parent,title,node);}
function consent(parent,title){const input=el('input');input.type='checkbox';const l=el('label');l.append(input,' '+title);parent.append(l);return input;}
function button(parent,title,action){
  const b=el('button',title);b.type='button';parent.append(b);
  b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){status.textContent=e.message;}finally{b.disabled=false;}};
  return b;
}
function section(title){const s=el('section');s.append(el('h2',title));work.append(s);return s;}
function date(at){return new Date(at).toLocaleString();}
function source(parent,text,lang){const line=el('blockquote',text);line.dir='auto';line.lang=lang;parent.append(line);}
function player(parent,url){const audio=el('audio');audio.controls=true;audio.src=url;parent.append(audio);return audio;}
function download(value,name){
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const link=el('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function itemDescription(parent,item) {
  if(item.stimulus)source(parent,item.stimulus,item.stimulusLanguage);
  if(item.audio)player(parent,new URL(item.audio.src,document.baseURI));
  parent.append(el('p',item.prompt));
  if(item.options?.length){const list=el('ul');for(const option of item.options)list.append(el('li',option));parent.append(list);}
}
function linguistic(parent,state) {
  const choices=state.items.map(item=>[item.id,item.label]);
  if(!choices.length)return;
  const id=select(parent,'Item to inspect',choices);
  if(state.requestedItem)id.value=state.requestedItem;
  const pane=el('div');
  button(parent,'Open blind item',async()=>{
    const task=await reviewApi('item/open',{subject:id.value});pane.replaceChildren();
    if(task.assessed){pane.append(el('p','You assessed this edition on '+date(task.assessed)+'.'));return;}
    if(task.submitted){compare(pane,task.id,task.keyed);return;}
    itemDescription(pane,task.item);
    const answer=label(pane,'Your independent answer or intended interpretation',el('textarea'));
    const vote=select(pane,'Quality judgment',[['','Choose a judgment'],['accept','Accept as written'],['revise','Needs a revision'],['unresolved','Unresolved']]);
    const reason=label(pane,'What linguistic evidence supports your judgment?',el('textarea'));
    const check=consent(pane,'I can review this language and did not author, edit, or inspect the answer key for this item.');
    button(pane,'Commit blind judgment',async()=>{
      const r=await reviewApi('item/submit',{id:task.id,response:answer.value,rationale:reason.value,disposition:vote.value,independent:check.checked});
      compare(pane,task.id,r.keyed);
    });
  });
  parent.append(pane);
}
function compare(pane,id,keyed){
  pane.replaceChildren(el('h3','Compare your committed interpretation with the authored analysis'));
  if(keyed.explanation)pane.append(el('p',keyed.explanation));
  if(keyed.pieces){
    const list=el('ul');for(const p of keyed.pieces)list.append(el('li',p.line+' ['+p.start+','+p.end+') · '+p.role+' · '+p.quote));pane.append(list);
  }
  for(const alt of keyed.alternatives??[])pane.append(el('p',[alt.label,alt.cue].filter(Boolean).join(' · ')));
  if(keyed.accepted?.length)pane.append(el('p','Authored key · '+keyed.accepted.join(' / ')));
  if(keyed.rubric)pane.append(el('p',keyed.rubric.criteria.map(c=>c.label??c).join(' / ')));
  if(keyed.ambiguity)pane.append(el('p',keyed.ambiguity));
  const judgement=select(pane,'Edition decision',[['','Choose'],['accept','Accept this analysis'],['revise','Request correction'],['unresolved','Unresolved']]);
  const note=label(pane,'Agreement or correction',el('textarea'));
  button(pane,'Save edition decision',async()=>{
    await reviewApi('item/compare',{id,verdict:judgement.value,comparison:note.value});await refresh('Edition decision recorded.');
  });
}
function voice(parent,state){
  const workspace=el('div');
  for(const row of state.pending)button(parent,'Review recording · '+row.exercise,async()=>{
    const task=await reviewApi('voice/open',{id:row.id});workspace.replaceChildren();
    if(audioUrl)URL.revokeObjectURL(audioUrl);
    audioUrl=URL.createObjectURL(new Blob([Uint8Array.from(atob(task.data),c=>c.charCodeAt(0))],{type:task.mime}));
    itemDescription(workspace,task.item);const audio=player(workspace,audioUrl);
    const criteria=el('ul');for(const c of task.rubric.criteria)criteria.append(el('li',c.label??c));workspace.append(criteria);
    const vote=select(workspace,'Spoken response',[['','Choose a judgment'],['match','Meets the rubric'],['mismatch','Misses a criterion'],['unresolved','Cannot resolve']]);
    const reason=label(workspace,'What did you hear?',el('textarea'));
    const check=consent(workspace,'I can assess this language and listened to this recording independently.');
    let played=false;
    audio.addEventListener('ended',()=>{
      const ranges=audio.played;
      let heard=0;
      for(let i=0;i<ranges.length;i++)heard+=ranges.end(i)-ranges.start(i);
      played=Number.isFinite(audio.duration) && audio.duration>0 && heard>=audio.duration*.95;
    });
    button(workspace,'Record speaking judgment',async()=>{
      if(!played)throw Error('Listen to the complete recording first.');
      await reviewApi('voice/submit',{id:row.id,verdict:vote.value,rationale:reason.value,independent:check.checked});
      await refresh('Speaking judgment recorded.');
    });
  });
  if(!state.pending.length)parent.append(el('p','No recordings are awaiting your review.'));
  parent.append(workspace);
}
async function delayedForm(row,parent){
  const trial=await reviewApi('trial/open',{id:row.id});parent.replaceChildren();
  source(parent,trial.stimulus,trial.language);parent.append(el('p',trial.prompt));
  const answer=select(parent,'First answer',[['','Choose an answer'],...[...trial.options,'I’m not sure'].map(x=>[x,x])]);
  const aid=select(parent,'Assistance during this check',[['','Choose a response'],['none','I answered without help'],['used','I used help'],['unsure','I am unsure']]);
  const prior=select(parent,'Before this check, had you seen this passage?',[['','Choose a response'],['unseen','It was new to me'],['seen','I had seen it before'],['unsure','I am unsure']]);
  button(parent,'Submit first answer',async()=>{
    await reviewApi('trial/submit',{id:row.id,answer:answer.value,assistance:aid.value,priorExposure:prior.value});await refresh('First answer saved.');
  });
}
function participant(state) {
  const trial=section('48-hour reading check');
  trial.append(el('p','Complete a practice answer for the target in the reader, then enroll. A new passage opens 48 hours after enrollment. This account saves your practice exposure, first answer and assistance report.'));
  const lang=select(trial,'Study language',state.studyLanguages.map(l=>[l,new Intl.DisplayNames(['en'],{type:'language'}).of(l)]));
  const agree=consent(trial,'I agree to save my delayed response and practice summary for this check.');
  button(trial,'Enroll in the follow-up',async()=>{await reviewApi('trial/enroll',{language:lang.value,consent:agree.checked});await refresh('Follow-up scheduled.');});
  for(const row of state.trials) {
    const pane=el('div');trial.append(pane);
    pane.append(el('p',row.language+' · '+(row.submitted?'Submitted '+date(row.submitted):'Opens '+date(row.due))));
    if(row.outcome){
      pane.append(el('p',(row.outcome.correct?'Keyed response matched. ':'Keyed response missed. ')+(row.outcome.countsAsUnaided?'First presentation with no reported help.':'Assisted, reopened or indeterminate.')));
      button(pane,'Export my observation',()=>download(row,'nabu-delayed-reading.json'));
    }else if(Date.now()>=row.due)button(pane,'Open the fresh passage',()=>delayedForm(row,pane));
    button(pane,'Withdraw from this check',async()=>{await reviewApi('trial/withdraw',{id:row.id});await refresh('Response removed.');});
  }
  if(state.clips.length){
    const clips=section('Shared recordings');
    for(const row of state.clips){
      const item=el('div');item.append(el('p',row.exercise+' · '+(row.verdict??'awaiting judgment')));clips.append(item);
      if(row.retained)button(item,'Withdraw recording',async()=>{await reviewApi('voice/withdraw',{id:row.id});await refresh('Audio removed from the review queue.');});
    }
  }
}
async function refresh(message=''){
  const state=await reviewApi('state'+(query.has('exercise')?'?exercise='+encodeURIComponent(query.get('exercise')):''));
  if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl=null;}
  work.replaceChildren();status.textContent=message||'Paired account · '+state.learnerId;
  displayedAccount=state.learnerId;work.hidden=document.hidden;
  participant(state);
  if(state.reviewer){
    const review=section('Blind language review');linguistic(review,state);
    if(state.myAssessments.length)button(review,'Export my edition decisions',()=>download(state.myAssessments,'nabu-language-review.json'));
    voice(section('Speaking review'),state);
  }
}
refresh().catch(e=>{status.textContent=e.message+' Pair this device from the reader to open personal follow-up.';});
