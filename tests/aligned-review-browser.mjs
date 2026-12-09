// Loaded by review-browser.mjs inside an ephemeral mock-microphone WebKit view.
const host=document.querySelector('main'), frame=document.querySelector('iframe');
const checks=[], report={passed:false,checks};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function check(condition,description){
  if(!condition)throw Error(description);
  checks.push(description);
}
async function waitFor(find,description){
  const deadline=performance.now()+12000;
  while(performance.now()<deadline){
    const value=find();
    if(value)return value;
    await sleep(40);
  }
  throw Error('Timed out waiting for '+description+'. '+(frame.contentDocument?.getElementById('status')?.textContent??''));
}
function button(parent,label){
  return [...parent.querySelectorAll('button')].find(b=>b.textContent===label);
}
async function api(path,method='GET',body){
  const res=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Error(path+' '+res.status+' '+data.error);
  return data;
}
async function switchAccount(pairingKey){
  await api('aligned/session','DELETE',{});
  await api('aligned/session','POST',{pairingKey});
}
async function digest(bytes){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function reviewEdition(page){
  const open=await waitFor(()=>button(page,'Open blind item'),'blinded item queue');
  check(page.querySelectorAll('#workspace section').length>=3,'Authorized reviewer can reach the delayed reading, language and speaking queues');
  const section=open.closest('section'), picker=section.querySelector('select');
  picker.value=[...picker.options].find(o=>o.text.includes('Alignment')).value;
  open.click();
  await waitFor(()=>section.querySelector('textarea'),'blind interpretation form');
  check(!section.textContent.includes('Compare your committed interpretation'),'The original interpretation stays hidden before the blind judgment');
  const fields=section.querySelectorAll('textarea');
  fields[0].value='Simulated blind interpretation';
  fields[1].value='Synthetic fixture for independent review';
  section.querySelectorAll('select')[1].value='unresolved';
  section.querySelector('input[type=checkbox]').click();
  button(section,'Commit blind judgment').click();
  const save=await waitFor(()=>button(section,'Save edition decision'),'edition comparison');
  check(section.textContent.includes('meaning')||section.textContent.includes('cue'),'The committed interpretation unlocks the frozen source ranges');
  section.querySelector('textarea').value='Simulation only';
  section.querySelectorAll('select')[1].value='revise';
  save.click();
  await waitFor(()=>page.getElementById('status').textContent==='Edition decision recorded.','persisted edition decision');
  check(button(page,'Export my edition decisions'),'The reviewer can export the two-stage decision');
  const {myAssessments}=await api('review/state');
  check(myAssessments.length===1 && myAssessments[0].independentResponse===fields[0].value,'SQLite preserves the single decision and the original blind response');
  check((await fetch('/word-card/independent-review.mjs')).status===404,'Server-side review logic is inaccessible through public asset routes');
  check((await fetch('/decision-desk-private/review-holdouts.mjs')).status===404,'Held-out stimuli are inaccessible through public asset routes');
}
try{
  const {exercises,documents,alignmentGraph}=await import('/word-card/alignment-packs/index.mjs');
  const {presentExercise}=await import('/word-card/aligned-simulator-ui.mjs');
  const {makePin}=await import('/word-card/alignment.mjs');
  const {accountJournal}=await import('/word-card/journal-sync.mjs');
  const {dueQueue}=await import('/word-card/aligned-exercises.mjs');
  const exercise=exercises.find(e=>e.sourceLanguage==='fr' && e.format==='recording');
  const ref=alignmentGraph.relationsFor(exercise.targetIds[0]).find(r=>documents.some(d=>d.id===r.docId && d.lang===exercise.sourceLanguage));
  const doc=documents.find(d=>d.id===ref.docId && d.edition===ref.edition);
  const piece=doc.relations.find(r=>r.id===ref.relationId).pieces.find(p=>p.role==='meaning' && doc.lines.find(l=>l.id===p.line)?.kind==='source');
  const anchor={...makePin(doc,piece.line,piece.start),contextId:doc.id};
  const {learnerId,pairingKey}=await api('aligned/account','POST',{});
  const service=accountJournal(learnerId);
  await service.flush();
  presentExercise(host,{exercise,learnerId,anchor,record:service.record,read:service.read});
  button(host,'Record my answer').click();
  await waitFor(()=>host.innerText.includes('Recording · up to'),'microphone capture');
  await sleep(1000);
  button(host,'Stop recording').click();
  const preview=await waitFor(()=>host.querySelector('audio:not([hidden])'),'recording preview');
  const blob=await (await fetch(preview.src)).blob();
  const sha=await digest(await blob.arrayBuffer());
  button(host,'Use this recording').click();
  const upload=await waitFor(()=>button(host,'Send recording for review'),'recording receipt');
  await service.flush();
  const first=service.read().find(e=>e.kind==='answer');
  check(first.response==='sha256:'+sha && !first.independent && first.grade==='pending_review','The native mock-microphone recording reaches the signed first answer with pending review');
  check(upload.disabled && !(await api('review/state')).clips.length,'The initial consent state stores no recording on the server');
  host.querySelector('.voice-review input').click();
  upload.click();
  await waitFor(()=>host.innerText.includes('Shared. Open Review'),'consented upload');
  const {clips}=await api('review/state');
  check(clips.length===1 && clips[0].retained,'Consent uploads the original take');
  report.recording={mime:blob.type,bytes:blob.size};
  await switchAccount(document.querySelector('script[data-review-key]').dataset.reviewKey);
  const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
  frame.src='/word-card/review.html';
  await loaded;
  const page=frame.contentDocument;
  await reviewEdition(page);
  const job=await waitFor(()=>[...page.querySelectorAll('button')].find(b=>b.textContent.startsWith('Review recording ·')),'blinded recording queue');
  job.click();
  const verdict=await waitFor(()=>button(page,'Record speaking judgment'),'spoken rubric');
  const area=verdict.parentElement, player=area.querySelector('audio');
  check(sha===await digest(await (await fetch(player.src)).arrayBuffer()) && !area.textContent.includes(learnerId),'The independent account receives SHA-identical audio without learner identity');
  area.querySelector('select').value='unresolved';
  area.querySelector('textarea').value='Mock microphone capture supplies no linguistic judgment.';
  area.querySelector('input').click();
  verdict.click();
  await waitFor(()=>page.getElementById('status').textContent.includes('Listen to the complete'),'premature judgment rejection');
  check(true,'The reviewer cannot submit before playback');
  const ended=new Promise(resolve=>player.addEventListener('ended',resolve,{once:true}));
  await player.play();
  await ended;
  check(player.ended,'The reviewer plays the retained take to completion');
  verdict.click();
  await waitFor(()=>page.getElementById('status').textContent==='Speaking judgment recorded.','saved spoken judgment');
  await switchAccount(pairingKey);
  await service.flush();
  check(service.read().filter(e=>e.kind==='review').length===1 && !dueQueue(service.read(),learnerId).some(d=>d.independentCount>0),'One unresolved review returns to the learner with zero independent speaking credit');
  report.passed=true;
}catch(error){
  report.error=error.message;
}
await fetch('/__result'+location.search,{method:'POST',body:JSON.stringify(report)});
