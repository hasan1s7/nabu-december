/** Internal inspector for the authenticated Circuit API. No fake learner events,
 * auto-delivery, local credentials, or changes to the existing reader. */
import { LANGUAGES, uid } from './nabu-core.js';

const $ = id => document.getElementById(id);
const directions = ['reading', 'listening', 'writing', 'speaking'];
const terminal = new Set(['delivered', 'cancelled', 'expired', 'shadowed']);
const state = { user:null, csrf:'', epoch:0, busy:false, operation:null, catalogue:null, preferences:null,
  preferenceRevision:0, current:null, snapshot:null, intervention:null, decision:null,
  sessionId:uid(), requestIds:new Map(), controllers:new Set() };

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function aborted() { return new DOMException('The account changed.', 'AbortError'); }
function node(tag, text, className) {
  const value=document.createElement(tag);
  if(text !== undefined && text !== null) value.textContent=String(text);
  if(className) value.className=className;
  return value;
}
function words(value) { return String(value ?? '').replaceAll('-', ' ').replaceAll('_', ' '); }
function when(value) { return Number.isFinite(value) ? new Date(value).toLocaleString() : 'Not measured'; }
function message(text, isError=false) {
  $(isError?'error':'status').textContent=text;
  if(isError) $('error').hidden=!text;
  else { $('error').hidden=true; $('error').textContent=''; }
}
function clearAccountData(preserveOperation=false) {
  const operation=state.operation, busy=state.busy;
  state.epoch++;
  for(const controller of state.controllers) controller.abort();
  state.controllers.clear();
  state.catalogue=null; state.preferences=null; state.preferenceRevision=0;
  state.current=null; state.snapshot=null; state.intervention=null; state.decision=null;
  state.sessionId=uid(); state.requestIds.clear();
  state.busy=preserveOperation?busy:false; state.operation=preserveOperation?operation:null;
  $('workspace').setAttribute('aria-busy',String(state.busy));
  $('language').value='en'; $('source').replaceChildren(node('option','Choose a source'));
  $('source').firstElementChild.value='';
  $('source-title').value=''; $('source-text').value=''; $('password').value=''; $('handle').value='';
  $('snapshot-panel').hidden=true; $('replay-details').hidden=true;
  $('keep-note').textContent='Keeping is personal. Private selections must fit the existing 600 UTF-16-unit saved excerpt limit.';
  for(const id of ['common-card','ladder','recommendation','candidates','belief','snapshot-json','lifecycle-result','replay-json']) $(id).replaceChildren();
  $('intervention-label').textContent='No proposal prepared.';
  $('preferences-version').textContent='';
  $('source-note').textContent='The catalogue lists its available task coverage.';
  $('goal').value='understand'; $('boundary').checked=true; $('busy').checked=false;
  $('requested').checked=false; $('requested-action').value=''; $('requested-action').disabled=true;
  $('unsolicited').checked=false; $('allow-audio').checked=false;
  $('max-count').value='3'; $('max-seconds').value='120'; $('min-gap').value='120';
  $('mode').value='shadow';
  for(const input of document.querySelectorAll('[name="direction"]')) input.checked=input.value==='reading';
}
function acceptSession(session, preserveOperation=false) {
  const user=session?.user && typeof session.user.id==='string' ? session.user : null;
  const csrf=user && typeof session.csrf==='string' ? session.csrf : '';
  const changed=state.user?.id!==user?.id || state.csrf!==csrf;
  if(changed) clearAccountData(preserveOperation);
  state.user=user; state.csrf=csrf;
  $('session-label').textContent=user?`Signed in as ${user.handle}`:'Not signed in';
  $('signin').hidden=!!user; $('workspace').hidden=!user; $('logout').hidden=!user;
  syncButtons();
  return changed;
}
function errorFor(status) {
  return ({401:'Sign in again to inspect this account.',403:'Your session or permissions changed. Check the session before continuing.',
    404:'This record or capability is unavailable on this server.',409:'This record changed. Refresh the proposal or source before retrying.',
    422:'The request could not be accepted. Check the source, selected directions and field limits.',
    429:'Too many requests. Wait before trying again.',503:'The circuit service is unavailable. Check that the full backend and required Node runtime are running.'})[status]
    || 'The request could not be completed. Your existing records have not been cleared.';
}
async function fetchJSON(path, {method='GET', body, account=false, epoch=state.epoch}={}) {
  const controller=new AbortController(); state.controllers.add(controller);
  const headers={Accept:'application/json'};
  if(body!==undefined) headers['Content-Type']='application/json';
  if(account) { headers['X-Nabu-Account']=state.user?.id || ''; headers['X-CSRF-Token']=state.csrf; }
  try {
    const response=await fetch(path,{method,headers,credentials:'same-origin',cache:'no-store',signal:controller.signal,
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    let data; try { data=await response.json(); } catch { throw new RequestError(response.status,'This inspector needs the full Nabu server; a static preview cannot provide account APIs.'); }
    if(epoch!==state.epoch) throw aborted();
    if(!response.ok) throw new RequestError(response.status,errorFor(response.status));
    return data;
  } catch(error) {
    if(error.name==='AbortError' || error instanceof RequestError) throw error;
    throw new RequestError(0,'The server could not be reached. Check the connection, then retry the same operation.');
  } finally { state.controllers.delete(controller); }
}
async function api(path, options={}) {
  if(!state.user) throw new RequestError(401,errorFor(401));
  const owner=state.user.id, epoch=state.epoch;
  let result;
  try { result=await fetchJSON('/api/circuit'+path,{...options,account:true,epoch}); }
  catch(error) {
    if([401,403,409].includes(error.status)) await checkSession(true).catch(()=>{});
    throw error;
  }
  // The cookie may have changed in another tab while this request was pending.
  // Verify again before rendering a private response or offering an export.
  const session=await fetchJSON('/api/session',{epoch});
  if(session.user?.id!==owner || session.csrf!==state.csrf) {
    acceptSession(session);
    message('The active account changed. Check the session to load its records.');
    throw aborted();
  }
  if(epoch!==state.epoch) throw aborted();
  return result;
}
async function checkSession(quiet=false) {
  const session=await fetchJSON('/api/session');
  const changed=acceptSession(session,!quiet);
  if(changed && quiet) message('The active account changed. Private views were cleared; check the session to reload.');
  if(!quiet && state.user) await loadEnvironment();
  if(!quiet && !state.user) message('Sign in with an existing Nabu account.');
}
function syncButtons() {
  for(const button of document.querySelectorAll('#workspace button, #signin button, #logout')) button.disabled=state.busy;
  $('load-source').disabled=state.busy || !$('source').value;
  const ready=!!state.current;
  $('refresh-snapshot').disabled=state.busy || !ready;
  const overKeepLimit=state.current?.origin==='learner' && (state.current.selectedText??state.current.text??'').length>600;
  for(const id of ['keep-practice','keep-reference']) $(id).disabled=state.busy || !ready || overKeepLimit;
  const pending=!!state.intervention && !terminal.has(state.intervention.status);
  $('requested').disabled=state.busy || pending;
  $('prepare').disabled=state.busy || !ready || pending;
  for(const id of ['evaluate','deliver','cancel']) $(id).disabled=state.busy || !pending;
  $('refresh-intervention').disabled=state.busy || !state.intervention;
  $('replay').disabled=state.busy || !state.decision?.id;
  $('requested-action').disabled=!$('requested').checked;
}
async function run(label, action) {
  if(state.busy) return;
  const operation={}; state.operation=operation;
  state.busy=true; syncButtons(); message(label);
  $('workspace').setAttribute('aria-busy','true');
  try { await action(); }
  catch(error) { if(error.name!=='AbortError' && state.operation===operation) message(error.message || 'The operation could not be completed.',true); }
  finally { if(state.operation===operation) {state.busy=false;state.operation=null;$('workspace').setAttribute('aria-busy','false');syncButtons();} }
}
function requestBody(operation, data) {
  const key=operation+'\n'+JSON.stringify(data);
  if(!state.requestIds.has(key)) state.requestIds.set(key,uid());
  return {key, body:{...data,requestId:state.requestIds.get(key)}};
}
async function command(path, operation, data) {
  const pending=requestBody(operation,data);
  const result=await api(path,{method:'POST',body:pending.body});
  state.requestIds.delete(pending.key);
  return result;
}
function selectedDirections() {
  const selected=[...document.querySelectorAll('[name="direction"]:checked')].map(input=>input.value);
  if(!selected.length) throw new Error('Select at least one direction.');
  return selected;
}
function context() {
  return {goalMode:$('goal').value,boundary:$('boundary').checked,busy:$('busy').checked,
    requested:$('requested').checked,requestedAction:$('requested').checked && $('requested-action').value ? $('requested-action').value : null};
}
function snapshotInput() {
  if(!state.current) throw new Error('Inspect a source first.');
  return {contentId:state.current.contentId,language:state.current.language,sessionId:state.sessionId,context:context()};
}
function fillSources() {
  const language=$('language').value, selected=$('source').value;
  const options=[node('option','Choose a source')]; options[0].value='';
  for(const source of state.catalogue?.scenes || []) {
    if(source.language!==language) continue;
    const option=node('option',source.title); option.value=source.contentId; options.push(option);
  }
  if(state.current?.language===language && !options.some(o=>o.value===state.current.contentId)) {
    const option=node('option',state.current.title); option.value=state.current.contentId; options.push(option);
  }
  $('source').replaceChildren(...options);
  if(options.some(o=>o.value===selected)) $('source').value=selected;
  else if(options.length>1) $('source').selectedIndex=1;
  updateSourceNote(); syncButtons();
}
function updateSourceNote() {
  const source=state.catalogue?.scenes?.find(s=>s.contentId===$('source').value);
  $('source-note').textContent=source?`${source.reviewedTasks?.length || 0} versioned authored tasks listed. Independent review is not verified. Eligibility still depends on modality, evidence and context.`
    :$('source').value?'Your pasted source has no invented task rubric.':'Choose a catalogue source or bring your own text.';
}
async function loadEnvironment() {
  const [catalogue,prefs]=await Promise.all([api('/catalogue'),api('/preferences')]);
  if(!Array.isArray(catalogue.languages) || !Array.isArray(catalogue.scenes)) throw new Error('The catalogue response is unavailable.');
  const codes=new Set(catalogue.languages.map(l=>l.code));
  if(LANGUAGES.some(([code])=>!codes.has(code))) throw new Error('This server does not expose the complete language registry. Update the backend before using this inspector.');
  state.catalogue=catalogue; applyPreferences(prefs); fillSources();
  message('Account ready. Inspect a source to see its real evidence and available decisions.');
}
function applyPreferences(result) {
  if(!result?.preferences || !Number.isInteger(result.revision)) throw new Error('Preferences could not be read.');
  const p=result.preferences; state.preferences=p; state.preferenceRevision=result.revision;
  $('unsolicited').checked=p.unsolicitedEnabled===true; $('allow-audio').checked=p.allowAudio===true;
  $('max-count').value=String(p.maxPerSession??3); $('max-seconds').value=String(p.maxSecondsPerSession??120);
  $('min-gap').value=String((p.minGapMs??120000)/1000);
  if(['understand','practice','browse'].includes(p.goalMode)) $('goal').value=p.goalMode;
  if(Array.isArray(p.directions)) for(const input of document.querySelectorAll('[name="direction"]')) input.checked=p.directions.includes(input.value);
  $('preferences-version').textContent=`Revision ${result.revision}`;
}
function table(headers, rows) {
  const result=node('table'), head=node('thead'), tr=node('tr'), body=node('tbody');
  for(const title of headers) { const th=node('th',title); th.scope='col'; tr.append(th); }
  head.append(tr);
  for(const row of rows) { const tr=node('tr'); row.forEach((value,i)=>{const cell=node(i===0?'th':'td');if(i===0)cell.scope='row';cell.append(value instanceof Node?value:document.createTextNode(String(value??'')));tr.append(cell);});body.append(tr); }
  result.append(head,body); return result;
}
function reasonList(reasons) {
  const ul=node('ul'); for(const reason of reasons || []) ul.append(node('li',words(reason))); return ul;
}
function definition(items) {
  const dl=node('dl',null,'card-meta');
  for(const [label,value] of items) dl.append(node('dt',label),node('dd',value));
  return dl;
}
function paintSnapshot(snapshot) {
  if(!snapshot?.card?.source) throw new Error('The source snapshot is unavailable.');
  state.snapshot=snapshot; state.current=snapshot.card.source;
  const card=snapshot.card, source=card.source;
  const excerptLength=(source.selectedText??source.text??'').length;
  $('keep-note').textContent=source.origin==='learner' && excerptLength>600
    ? `This private selection is ${excerptLength} UTF-16 units; keeping supports up to 600. The source is preserved. Create a source with a shorter highlighted selection to keep it.`
    : 'Keeping is personal. A save does not create learning evidence.';
  $('language').value=source.language; fillSources(); $('source').value=source.contentId;
  $('snapshot-panel').hidden=false;
  $('snapshot-version').textContent=snapshot.policyVersion || 'Versioned policy';
  const quote=node('p',source.text,'source-quote'); quote.dir='auto'; quote.lang=source.language;
  const title=node('h3',source.title); title.dir='auto';
  const selection=source.selectedText && source.selectedText!==source.text ? node('p',`Selected: ${source.selectedText}`) : null;
  if(selection) {selection.dir='auto';selection.lang=source.language;}
  $('common-card').replaceChildren(title,...(selection?[selection]:[]),quote,definition([
    ['Source',source.contentId],['Language / variety',[source.language,source.variety].filter(Boolean).join(' · ')],
    ['Kept',card.kept?`Yes · ${card.mode}`:'Not kept'],['Contextual help',card.help?.available?'Available on request; no translation is auto-revealed here.':'Authored help unavailable for this source.'],
    ['Practice',card.practice?.available?`${card.practice.taskCount} versioned authored tasks; independent review not verified`:(card.practice?.unavailableReason || 'No versioned task attached')]
  ]));
  $('ladder').replaceChildren(table(['Direction','Demonstrated contexts','Today: correct independent / assisted or dependent attempts','Retention','Next return'],directions.map(d=>{
    const row=snapshot.ladder?.[d] || {};
    return [words(d),row.demonstratedContexts??'Unknown',`${row.sameDay?.independentCorrect??0} / ${row.sameDay?.assistedResponses??0}`,
      words(row.retention?.status || 'unmeasured'),when(row.retention?.dueAt)];
  })));
  const chosen=snapshot.selected || {};
  $('recommendation').replaceChildren(node('h3',words(chosen.action || 'continue')),reasonList(chosen.reasonCodes),node('p',`Estimated duration: ${chosen.estimatedSeconds??0} seconds. This is a scheduling estimate, not a measured learning benefit.`,'muted'));
  $('candidates').replaceChildren(table(['Action','Eligible','Named-rule priority','Seconds','Reasons'],(snapshot.candidates || []).map(c=>[c.action,c.eligible?'Yes':'No',c.priority,c.estimatedSeconds,reasonList(c.reasons)])));
  const belief=snapshot.belief || {}, estimates=belief.estimates || [];
  const beliefNodes=[node('p',`${belief.directJointObservations??0} direct joint observations. ${words(belief.inferenceRole || 'shadow-only')}; calibration is not established.`,'muted')];
  if(!estimates.length) beliefNodes.push(node('p','No admitted response evidence for this source. Unknown is not failure.','empty'));
  for(const estimate of estimates) {
    const detail=node('details'); detail.append(node('summary',`${words(estimate.taskType)} · ${estimate.inputModality} → ${estimate.responseModality} · ${estimate.independent?'independent condition':'assisted or dependent condition'}`));
    detail.append(node('p',`Direct observations: ${estimate.directObservations??0}. Observed: ${when(estimate.observedAt)}.`,'muted'),node('pre',JSON.stringify({atObservation:estimate.atObservation,prediction:estimate.prediction,assistance:estimate.assistance,eventIds:estimate.eventIds},null,2)));
    beliefNodes.push(detail);
  }
  $('belief').replaceChildren(...beliefNodes); $('snapshot-json').textContent=JSON.stringify(snapshot,null,2); syncButtons();
}
async function refreshSnapshot() { paintSnapshot(await api('/snapshot',{method:'POST',body:snapshotInput()})); }
function paintLifecycle(response) {
  if(response.intervention) state.intervention=response.intervention;
  if(response.decision) state.decision=response.decision;
  const record=state.intervention, decision=state.decision;
  if(!record) return;
  const source=record.contentId || record.source?.contentId || record.input?.contentId || 'See recorded decision';
  $('intervention-label').textContent=`${record.status} · revision ${record.revision} · ${record.id} · source ${source}`;
  const result=decision?.result;
  const rows=[];
  if(result?.selected) rows.push(node('h3',`Recorded choice: ${words(result.selected.action)}`),reasonList(result.selected.reasonCodes));
  rows.push(node('p','This receipt does not represent a response, mastery, or a measured teaching effect.','muted'));
  if(record.deliveredAt)rows.push(node('p','The delivery timestamp records the command commit, not verified display or attention. Any charged duration is an estimate.','muted'));
  const detail=node('details'); detail.append(node('summary','Proposal and decision receipt'),node('pre',JSON.stringify(response,null,2))); rows.push(detail);
  $('lifecycle-result').replaceChildren(...rows); syncButtons();
}

for(const [code,name] of LANGUAGES) { const option=node('option',name);option.value=code;$('language').append(option); }
$('language').addEventListener('change',fillSources);
$('source').addEventListener('change',()=>{updateSourceNote();syncButtons();});
$('requested').addEventListener('change',syncButtons);
for(const input of document.querySelectorAll('#goal,#boundary,#busy,#requested,#requested-action,[name="direction"]')) input.addEventListener('change',()=>{if(state.snapshot)message('Context changed. Refresh the current decision or reconsider the prepared proposal.');});
$('session-refresh').addEventListener('click',()=>run('Checking session…',()=>checkSession()));
$('signin-form').addEventListener('submit',event=>{event.preventDefault();void run('Signing in…',async()=>{
  const body={handle:$('handle').value.trim(),password:$('password').value};
  try { const result=await fetchJSON('/api/login',{method:'POST',body});acceptSession(result,true);await loadEnvironment(); }
  finally { $('password').value=''; }
});});
$('logout').addEventListener('click',()=>run('Signing out…',async()=>{
  await fetchJSON('/api/logout',{method:'POST',body:{},account:true});acceptSession({user:null,csrf:''},true);message('Signed out. Private views and pending client requests were cleared.');
}));
$('load-source').addEventListener('click',()=>run('Reading source and evidence…',async()=>{
  const source=state.catalogue?.scenes?.find(s=>s.contentId===$('source').value) || (state.current?.contentId===$('source').value?state.current:null);
  if(!source) throw new Error('Choose a source first.');
  const result=await api('/snapshot',{method:'POST',body:{contentId:source.contentId,language:source.language,sessionId:state.sessionId,context:context()}});
  paintSnapshot(result);message('Snapshot loaded. No response or mastery event was created.');
}));
$('refresh-snapshot').addEventListener('click',()=>run('Refreshing current evidence…',async()=>{await refreshSnapshot();message('Decision refreshed from current account evidence.');}));
$('intake-form').addEventListener('submit',event=>{event.preventDefault();void run('Creating a source…',async()=>{
  const input=$('source-text');
  const selection=input.selectionEnd>input.selectionStart ? {selectionStart:input.selectionStart,selectionEnd:input.selectionEnd} : {};
  const result=await command('/intake','intake',{language:$('language').value,text:input.value,title:$('source-title').value.trim(),origin:'pasted',...selection});
  if(result.snapshot) paintSnapshot(result.snapshot);
  else {state.current={...result.source,contentId:result.contentId};await refreshSnapshot();}
  message('Source created. Keep it explicitly if you want to return to it.');
});});
$('preferences-form').addEventListener('submit',event=>{event.preventDefault();void run('Saving account preferences…',async()=>{
  const current=context(); const preferences={unsolicitedEnabled:$('unsolicited').checked,maxPerSession:Number($('max-count').value),
    maxSecondsPerSession:Number($('max-seconds').value),minGapMs:Math.round(Number($('min-gap').value)*1000),allowAudio:$('allow-audio').checked,directions:selectedDirections(),goalMode:current.goalMode};
  applyPreferences(await api('/preferences',{method:'PUT',body:{expectedRevision:state.preferenceRevision,preferences}}));
  if(state.current) await refreshSnapshot();message('Preferences saved. Delivery will check current permissions again.');
});});
for(const mode of ['practice','reference']) $('keep-'+mode).addEventListener('click',()=>run('Keeping this source…',async()=>{
  await command('/keep','keep:'+mode,{contentId:state.current.contentId,mode});await refreshSnapshot();message(mode==='practice'?'Kept for practice. This save is not evidence of knowledge.':'Kept as reference. Practice was not enrolled.');
}));
$('prepare').addEventListener('click',()=>run('Preparing a proposal…',async()=>{
  const result=await command('/prepare','prepare',{...snapshotInput(),mode:$('mode').value});paintLifecycle(result);message('Proposal prepared. No learner response was recorded.');
}));
for(const action of ['evaluate','deliver','cancel']) $(action).addEventListener('click',()=>run(action==='evaluate'?'Reconsidering with current information…':action==='cancel'?'Canceling proposal…':'Recording delivery proposal…',async()=>{
  const record=state.intervention;
  const body={expectedRevision:record.revision,context:context(),...(action==='cancel'?{reason:'learner-cancelled-in-inspector'}:{})};
  const result=await command('/interventions/'+encodeURIComponent(record.id)+'/'+action,action+':'+record.id,body);
  paintLifecycle(result);
  message(action==='deliver'?'Delivery receipt recorded. This is not learning evidence.':action==='cancel'?'Proposal canceled.':'Fresh decision recorded using the prepared candidate menu.');
}));
$('refresh-intervention').addEventListener('click',()=>run('Refreshing proposal record…',async()=>{
  const result=await api('/interventions/'+encodeURIComponent(state.intervention.id));paintLifecycle(result.intervention?result:{intervention:result});message('Proposal record refreshed.');
}));
$('replay').addEventListener('click',()=>run('Replaying recorded inputs…',async()=>{
  const result=await api('/decisions/'+encodeURIComponent(state.decision.id)+'/replay',{method:'POST',body:{}});
  $('replay-json').textContent=JSON.stringify(result,null,2);$('replay-details').hidden=false;$('replay-details').open=true;
  message(result.matched?'Replay matched the recorded decision.':'Replay completed. Inspect the recorded comparison.');
}));
$('export').addEventListener('click',()=>run('Preparing your account export…',async()=>{
  const data=await api('/export');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=node('a');link.href=url;link.download='nabu-circuit-export-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);message('Export downloaded. Keep it private.');
}));
window.addEventListener('focus',()=>{void checkSession(true).catch(()=>{});});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void checkSession(true).catch(()=>{});});
window.setInterval(()=>{if(document.visibilityState==='visible')void checkSession(true).catch(()=>{});},30000);
window.addEventListener('pagehide',()=>{for(const controller of state.controllers)controller.abort();});
void run('Checking session…',()=>checkSession());
