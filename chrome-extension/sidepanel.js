import {LANGUAGES,readerSelectionPacket,capturePayload,saveFingerprint,draftStorageKey,storedDraft,draftStorageValues,connectionIdentity} from './common.js';
import * as M from './nabu-media.js';
import {installCircuitPanel} from './circuit-panel.js';
const $=id=>document.getElementById(id);let draft={},config=null,blob=null,url='',busy=false,recording=false,transcribing=false,translationGeneration=0,connectionGeneration=0,recordGeneration=0;
const say=text=>{$('status').textContent=text;};
const speech=M.createDeviceSpeaker({onMessage:say});
async function message(payload){const r=await chrome.runtime.sendMessage(payload);if(!r?.ok)throw new Error(r?.error||'The extension worker did not respond. Your draft is still here.');return r.data;}
const staleConnection=()=>new Error('The connected account changed. This older action was discarded.');
async function api(path,body,generation=connectionGeneration){const {connection}=await chrome.storage.local.get('connection');if(generation!==connectionGeneration)throw staleConnection();const result=await message({type:'server-request',path,method:body?'POST':'GET',body,expectedAccount:connection?.accountId||null,expectedConnection:connectionIdentity(connection)});if(generation!==connectionGeneration)throw staleConnection();return result;}
for(const id of ['source-language','target-language']){for(const [value,name] of LANGUAGES){const option=document.createElement('option');option.value=value;option.textContent=name;$(id).append(option);}}
function values(){
 const next={...draft,text:$('selection').value,meaning:$('meaning').value,context:$('context').value,note:$('note').value,sourceLang:$('source-language').value,targetLang:$('target-language').value,sourceUrl:$('source-url').value,sourceTitle:$('source-title').value,includeSource:$('include-source').checked,offsetSeconds:$('offset').value,transcript:$('transcript').value};
 if(next.text!==draft.text||next.context!==draft.context){delete next.contextSelectionStart;delete next.contextSelectionEnd;}
 return next;
}
function clearReading(){ $('reading').hidden=true;$('reading').textContent='';$('show-reading').textContent='Show transliteration';$('show-reading').setAttribute('aria-expanded','false');}
async function persistDraft(value,generation=connectionGeneration){const {connection}=await chrome.storage.local.get('connection');if(generation!==connectionGeneration)throw staleConnection();const record=draftStorageValues(value,connection);await chrome.storage.session.set(record);if(generation!==connectionGeneration)throw staleConnection();draft=storedDraft(record,connection);}
async function persist(){await persistDraft(values());}
async function loadDraft(){const generation=connectionGeneration;const {connection}=await chrome.storage.local.get('connection');if(generation!==connectionGeneration)return false;const record=await chrome.storage.session.get(['draft',draftStorageKey(connection)]);if(generation!==connectionGeneration)return false;const kept=storedDraft(record,connection);fill(kept);if(connection?.accountId&&record.draft&&!record.draft._nabuDraftOwner&&Object.keys(record.draft).length){say('An older unbound draft is retained on this device. Its owner cannot be verified, so it has not been opened or imported into this account.');return Object.keys(kept).length>0;}return true;}
function fill(d){draft=d||{};$('selection').value=draft.text||'';$('meaning').value=draft.meaning||'';$('context').value=draft.context||'';$('note').value=draft.note||'';$('source-language').value=draft.sourceLang||'en';$('target-language').value=draft.targetLang||'es';$('source-url').value=draft.sourceUrl||'';$('source-title').value=draft.sourceTitle||'';$('include-source').checked=draft.includeSource!==false;$('offset').value=draft.offsetSeconds??'';$('transcript').value=draft.transcript||'';$('save').disabled=!!draft.acknowledged;$('save').textContent=draft.acknowledged?'Saved to Nabu':'Save word & note to Nabu';$('choices').replaceChildren();clearReading();}
async function connection(){const generation=connectionGeneration;try{const result=await api('status',undefined,generation);if(generation!==connectionGeneration)return;config=result;$('connection-status').textContent='Connected to @'+config.handle;$('transcription-info').textContent=config.transcriptionEnabled?'Audio is sent only to your Nabu server for local transcription, then deleted there.':config.transcriptionSetup;}catch(e){if(generation!==connectionGeneration)return;config=null;$('connection-status').textContent=e.message;$('transcription-info').textContent='Connect the extension and enable local transcription on the Nabu server. You may still type a transcript.';}recordControls();}
function action(id,fn){$(id).addEventListener('click',async event=>{event.preventDefault();if($(id).disabled)return;try{await fn();}catch(e){say(e.message);}});}
$('capture-form').addEventListener('input',async event=>{if(busy)return;if(['selection','source-language'].includes(event.target.id))clearReading();draft.acknowledged=false;$('save').disabled=false;$('save').textContent='Save word & note to Nabu';if(['selection','meaning','source-language','target-language'].includes(event.target.id)){draft.conceptId='';translationGeneration++;}try{await persist();}catch(e){say('Draft could not be kept: '+e.message);}});
$('capture-form').addEventListener('change',async event=>{if(event.target.id==='source-language'){draft.sourceLanguageEdited=true;draft.sourceLanguageOrigin='learner-declared';}if(['source-language','target-language'].includes(event.target.id)){clearReading();draft.conceptId='';translationGeneration++;draft.acknowledged=false;$('save').disabled=false;}try{await persist();}catch(e){say(e.message);}});
action('settings',()=>chrome.runtime.openOptionsPage());
action('export-reader-selection',()=>{
 const packet=readerSelectionPacket(values());
 const file=new Blob([JSON.stringify(packet)],{type:'application/json'});
 const objectUrl=URL.createObjectURL(file);
 const link=document.createElement('a');
 link.href=objectUrl;link.download='nabu-selection.nabu.json';
 document.body.append(link);
 try{
  link.click();
  say('Selection file prepared. In the founder reader, open the file, check its text and language, then choose Start reading.');
 }finally{
  link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
 }
});
action('capture',async()=>{if(busy)throw new Error('Finish the current save first.');const generation=connectionGeneration,pending=values();const replace=!pending.acknowledged&&!!(pending.text||pending.meaning||pending.note);if(replace&&!confirm('Replace the unsaved capture? Its unsaved text and note will be discarded.')){say('Kept your current draft.');return;}await persistDraft(pending,generation);if(generation!==connectionGeneration)return;const d=await message({type:'capture-selection',replace});if(generation!==connectionGeneration)return;fill(d);say('Selection captured. Check the context, then find or enter its meaning.');});
action('listen',()=>speech.play({text:$('selection').value,language:$('source-language').value,rate:1}));
action('show-reading',()=>{const r=M.romanize($('selection').value,$('source-language').value);if(!$('selection').value.trim())throw new Error('Select or type a word first.');const el=$('reading');el.hidden=!el.hidden;el.textContent=(r.available?r.text+' - ':'')+r.warning;$('show-reading').textContent=el.hidden?'Show transliteration':'Hide transliteration';$('show-reading').setAttribute('aria-expanded',String(!el.hidden));});
action('translate',async()=>{
 const d=values();if(!d.text.trim())throw new Error('Select or type a word first.');if(d.sourceLang===d.targetLang)throw new Error('Choose different languages.');
 const generation=++translationGeneration;$('translate').disabled=true;say('Looking up the selected text...');
 try{const r=await api('translate',{text:d.text,sourceLang:d.sourceLang,targetLang:d.targetLang,context:d.context,allowProvider:$('allow-provider').checked});if(generation!==translationGeneration){say('The text changed. Find its meaning again.');return;}draft.conceptId='';draft.provider=r.provider||'';$('choices').replaceChildren();
 if(r.status==='choose-meaning'){
  const p=document.createElement('p');p.textContent='Choose a dictionary meaning that fits your sentence:';$('choices').append(p);
  for(const candidate of r.candidates){const b=document.createElement('button');b.type='button';b.className='secondary choice';b.textContent=candidate.meaning+' - '+candidate.sense;b.onclick=async()=>{try{$('meaning').value=candidate.meaning;draft.conceptId=candidate.conceptId;draft.acknowledged=false;$('save').disabled=false;$('save').textContent='Save word & note to Nabu';$('choices').replaceChildren();say('Meaning selected. Check it and add your note before saving.');await persist();}catch(error){say(error.message);}};$('choices').append(b);}
  say('These are draft bank meanings, not automatic contextual understanding.');
 }else if(r.status==='translated'){$('meaning').value=r.meaning;say('Machine translation ready. Review it before saving.');}
 else say(r.message||'Enter a meaning yourself.');
 draft.acknowledged=false;$('save').disabled=false;await persist();
 }finally{$('translate').disabled=false;}
});
$('capture-form').addEventListener('submit',async event=>{
 event.preventDefault();if(busy||draft.acknowledged)return;busy=true;const ownerGeneration=connectionGeneration;const controls=[...$('capture-form').querySelectorAll('input,textarea,select,button')].map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);$('capture').disabled=true;
 try{draft=values();let payload=capturePayload(draft,crypto.randomUUID());const fingerprint=saveFingerprint(payload);
 if(draft.pendingSave?.fingerprint===fingerprint)payload.requestId=draft.pendingSave.requestId;
 else draft.pendingSave={requestId:payload.requestId,fingerprint};
 await persistDraft(draft,ownerGeneration);if(ownerGeneration!==connectionGeneration)return;say('Saving to your Nabu account...');const r=await api('capture',payload,ownerGeneration);if(ownerGeneration!==connectionGeneration)return;if(!r.saved)throw new Error('The server did not confirm the save.');draft.acknowledged=true;draft.savedCardId=r.cardId;await persistDraft(draft,ownerGeneration);if(ownerGeneration!==connectionGeneration)return;$('save').textContent='Saved to Nabu';say(r.duplicate?'Word already in your library. This source and private note were saved as a separate encounter.':'Saved to your Nabu library, with its source and note.');
 }catch(e){if(ownerGeneration===connectionGeneration)say(e.message+' Your draft is still here. Retrying uses the same save ID.');}finally{busy=false;controls.forEach(([el,disabled])=>el.disabled=disabled);$('capture').disabled=false;$('save').disabled=!!draft.acknowledged;}
});
action('open-nabu',async()=>{const {connection}=await chrome.storage.local.get('connection');if(!connection?.origin)throw new Error('Connect your Nabu server first.');await chrome.tabs.create({url:connection.origin+'/library'});});
function recordControls(){$('record-mic').disabled=recording||transcribing;$('record-tab').disabled=recording||transcribing;$('stop').disabled=!recording;$('discard').disabled=!blob&&!recording;$('transcribe').disabled=!blob||recording||transcribing||!config?.transcriptionEnabled;}
const recorder=M.createRecorder({onState:s=>{recording=['requesting','recording','stopping'].includes(s.state);$('record-status').textContent=s.message+(s.state==='recording'?' '+s.elapsed+'s':'');recordControls();},onReady:b=>{blob=b;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(b);$('audio').src=url;$('audio').hidden=false;recordControls();}});
action('record-mic',async()=>{clearAudio();await recorder.start('microphone');});
action('record-tab',async()=>{clearAudio();await recorder.start('tab');});
function clearAudio(){blob=null;if(url)URL.revokeObjectURL(url);url='';$('audio').removeAttribute('src');$('audio').hidden=true;}
action('stop',()=>{if(recorder.getState()==='requesting')recorder.discard();else recorder.stop();});
action('discard',()=>{recordGeneration++;transcribing=false;recorder.discard();blob=null;if(url)URL.revokeObjectURL(url);url='';$('audio').removeAttribute('src');$('audio').hidden=true;recordControls();});
action('transcribe',async()=>{if(!blob)throw new Error('Record an excerpt first.');const before=$('transcript').value,ownerGeneration=connectionGeneration,generation=++recordGeneration,audioBlob=blob,language=$('source-language').value;transcribing=true;recordControls();$('record-status').textContent='Transcribing on your Nabu server...';try{const audio=await M.audioBase64(audioBlob);if(ownerGeneration!==connectionGeneration||generation!==recordGeneration)return;const r=await api('transcribe',{audio,mime:audioBlob.type.split(';')[0],language},ownerGeneration);if(ownerGeneration!==connectionGeneration||generation!==recordGeneration)return;if($('transcript').value===before)$('transcript').value=r.text;else{$('transcript').value+='\n\n[New draft transcript]\n'+r.text;}$('record-status').textContent='Draft transcript ready. Correct it before using it.';await persist();}catch(e){if(ownerGeneration===connectionGeneration&&generation===recordGeneration)$('record-status').textContent=e.message+' The recording is still here.';}finally{if(generation===recordGeneration){transcribing=false;recordControls();}}});
action('use-transcript',async()=>{const text=$('transcript').value.trim();if(!text)throw new Error('Type or transcribe an excerpt first.');if(text.length>2000)throw new Error('Select a shorter transcript of at most 2,000 characters.');translationGeneration++;clearReading();$('selection').value=text;$('meaning').value='';$('context').value='';$('source-url').value='';$('source-title').value='';$('offset').value='';draft.conceptId='';draft.acknowledged=false;$('save').disabled=false;await persist();say('Transcript copied. Find or enter its meaning and add the original source details. The tab picker does not supply a source URL.');});
$('transcript').addEventListener('input',()=>persist().catch(e=>say(e.message)));
chrome.runtime.onMessage.addListener(m=>{if(m.type==='connection-permission-changed'){connectionGeneration++;recordGeneration++;translationGeneration++;config=null;transcribing=false;connection();}if(m.type==='draft-updated'&&!busy){translationGeneration++;loadDraft().then(loaded=>{if(loaded)say('Selection captured. Check its meaning before saving.');}).catch(e=>say(e.message));}});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.connection){connectionGeneration++;recordGeneration++;translationGeneration++;transcribing=false;speech.stop();recorder.discard();blob=null;if(url)URL.revokeObjectURL(url);url='';$('audio').removeAttribute('src');$('audio').hidden=true;fill({});loadDraft().catch(e=>say(e.message));connection();}if(area==='session'&&changes.captureError?.newValue)say(changes.captureError.newValue);});
window.addEventListener('pagehide',()=>{recorder.discard();speech.stop();if(url)URL.revokeObjectURL(url);});
await loadDraft();await connection();
const circuitPanel=await installCircuitPanel({captureValues:values,say,chrome});
window.addEventListener('pagehide',()=>circuitPanel.dispose());
