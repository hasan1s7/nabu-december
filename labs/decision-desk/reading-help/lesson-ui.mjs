// Each attempt records one skill. Practice stays optional and inside the source encounter.
function lessonChoice(box){
 const launch=n('details');launch.append(n('summary','A lesson for my goal'));
 const select=n('select');select.setAttribute('aria-label','Lesson goal');
 for(const [id,task] of Object.entries(lessons)){const o=n('option',task.goal);o.value=id;select.append(o);}
 launch.append(select,btn('Start lesson',()=>{
  const id=select.value,t=lessons[id],key='ru/room/'+id+'/v1',history=events(), shown=history.some(x=>x.kind==='lesson-shown'&&x.promptId===key);
  const started=Date.now(),ev=append('lesson-shown',{promptId:key,page,skill:t.skill,goal:t.goal,priorPresentation:shown});
  const dialog=n('dialog'), q=n('p',t.prompt),form=n('form');dialog.setAttribute('aria-label',t.goal);
  dialog.append(n('h2',t.goal),n('small',shown?'Revisit':'New prompt'),q,form);document.body.append(dialog);
  const finish=()=>{dialog.close();dialog.remove();};
  const send=raw=>{const grade=outcome(t,raw);if(!grade)return;
   if(!safe(()=>append('lesson-answer',{term:'каморка',promptId:key,shownId:ev.id,page,skill:t.skill,goal:t.goal,shownAt:started,firstPresentation:!shown,helpInCheck:false,prompt:t.prompt,response:raw,status:grade})))return;
   form.replaceChildren(n('p',grade==='awaiting review'?'Your sentence is saved for a human reader.':grade==='correct'?'This answer matches.':'Saved for review.'),btn('Back to the passage',finish));};
  if(t.choices){for(const v of t.choices)form.append(btn(v,()=>send(v)));}
  else {const field=n('textarea');field.setAttribute('aria-label','Your answer');field.required=true;form.append(field,btn('Record first answer',()=>send(field.value)));}
  dialog.append(btn('Close',finish));dialog.addEventListener('cancel',ev=>{ev.preventDefault();finish();});dialog.showModal();
 }));box.append(launch);
}
function noteExchange(box,w,pageIndex,userKey){
 const d=n('details');d.append(n('summary','Exchange a reader’s note'));
 const by=n('input');by.placeholder='Contributor credit';by.setAttribute('aria-label','Contributor credit');
 const note=n('textarea');note.setAttribute('aria-label','Portable reading note');note.placeholder='Paste a note for this occurrence';
 const status=n('p');status.setAttribute('role','status');
 const pin=()=>({format:'nabu.source-note/1',work:book.id,page:pageIndex,start:w.start,end:w.end,word:w.word});
 d.append(by,btn('Prepare my saved note',()=>{try{
   const pure=validSharedNote(book,pageIndex,w,{...pin(),by:by.value,text:load(userKey,'')});
   note.value=JSON.stringify(pure);note.focus();note.select();status.textContent='Copy the selected note to share it. It includes your credit and this source location.';
 }catch{status.textContent='Save your own note and enter a contributor credit first.';}}),note,btn('Add pasted note',()=>{
  try{const item=validSharedNote(book,pageIndex,w,JSON.parse(note.value));set(userKey+'/contribution',item);
   status.textContent=item.by+' · '+item.text;}catch(err){status.textContent=err.message;}
 }),status);
 const existing=load(userKey+'/contribution',null);
 if(existing)status.textContent=existing.by+' · '+existing.text;
 box.append(d);
}
