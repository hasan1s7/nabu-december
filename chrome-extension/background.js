import {requestServer,sourceURL,pageLanguageHint,draftStorageKey,storedDraft,draftStorageValues,connectionIdentity,serverOrigin} from './common.js';
// Tokens are never available to injected page code, synced to Google, or put in URLs.
chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(console.error);
chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(console.error);
let captureOperation=0,permissionEpoch=0;
const permissionError=()=>Object.assign(new Error('Permission to contact this Nabu server is unavailable. Re-enable its site access in extension settings, then retry the original pending action.'),{status:403});
async function requireServerPermission(connection){
 const origin=serverOrigin(connection?.origin||'');
 if(!chrome.permissions?.contains||!(await chrome.permissions.contains({origins:[origin+'/*']})))throw permissionError();
}
chrome.permissions.onRemoved.addListener(()=>{
 permissionEpoch++;captureOperation++;
 // Retain account-bound drafts and uncertain command IDs. Revocation stops
 // response application; it does not prove an earlier write was uncommitted.
 chrome.runtime.sendMessage({type:'connection-permission-changed'}).catch(()=>{});
});
function selectedExcerpt(){
 const selection=window.getSelection();
 const editable=node=>{const el=node?.nodeType===1?node:node?.parentElement;return !!el?.closest('input,textarea,[contenteditable="true"],[role="textbox"]');};
 if(!selection?.rangeCount||!selection.toString().trim())return {error:'Highlight a word or short passage on the page first.'};
 if(editable(selection.anchorNode)||editable(selection.focusNode)||editable(document.activeElement))return {error:'Nabu does not capture text from editable fields. Paste a permitted excerpt yourself.'};
 const raw=selection.toString(),text=raw.trim();if(text.length>2000)return {error:'Select 2,000 characters or fewer.'};
 const range=selection.getRangeAt(0),node=range.commonAncestorContainer;
 const el=node.nodeType===1?node:node.parentElement;
 const parent=el?.closest('p,li,blockquote,figcaption,td,h1,h2,h3')||(['BODY','HTML'].includes(el?.tagName)?null:el);
 const full=parent?.textContent||text;
 let offset=-1;
 try{
  const prefix=document.createRange();prefix.selectNodeContents(parent);prefix.setEnd(range.startContainer,range.startOffset);
  const start=prefix.toString().length+(raw.length-raw.trimStart().length);
  if(full.slice(start,start+text.length)===text)offset=start;
 }catch{}
 let context='',contextSelectionStart,contextSelectionEnd;
 if(text.length<=1500){
  if(offset>=0){
   let start=Math.max(0,offset-Math.min(400,1500-text.length));
   if(start<offset&&/[\uDC00-\uDFFF]/.test(full[start]))start++;
   let end=Math.min(full.length,Math.max(start+1500,offset+text.length));
   if(end<full.length&&/[\uDC00-\uDFFF]/.test(full[end]))end--;
   // Trim only surrounding whitespace, retaining the actual selected range.
   const excerpt=full.slice(start,end),lead=excerpt.length-excerpt.trimStart().length;
   context=excerpt.trim();contextSelectionStart=offset-start-lead;contextSelectionEnd=contextSelectionStart+text.length;
  }else{context=text;contextSelectionStart=0;contextSelectionEnd=text.length;}
 }
 const u=new URL(location.href);if(!['http:','https:'].includes(u.protocol))return {error:'Capture a normal HTTP(S) page, not a browser settings page.'};
 const playing=[...document.querySelectorAll('video,audio')].find(x=>!x.paused&&Number.isFinite(x.currentTime));
 const pageLanguage=String(el?.closest('[lang]')?.lang||document.documentElement.lang||'').slice(0,80);
 return {text,context,...(contextSelectionStart===undefined?{}:{contextSelectionStart,contextSelectionEnd}),sourceUrl:u.href,sourceTitle:document.title.slice(0,300),offsetSeconds:playing?Math.round(playing.currentTime):null,pageLanguage};
}
async function captureTab(tabId,replace=false,circuitOnly=false,operation=++captureOperation){
 if(!Number.isInteger(tabId))throw new Error('Choose a browser tab first.');
 const owner=(await chrome.storage.local.get('connection')).connection;const ownerKey=connectionIdentity(owner);
 const old=storedDraft(await chrome.storage.session.get(['draft',draftStorageKey(owner)]),owner);
 const originalDraft=JSON.stringify(old);
 if(!circuitOnly&&!replace&&!old.acknowledged&&(old.text||old.meaning||old.note))throw new Error('You have an unsaved capture. Save it first, or use Capture highlighted text in the panel to replace it deliberately.');
 let result;try{[result]=await chrome.scripting.executeScript({target:{tabId},func:selectedExcerpt});}catch{throw new Error('This page cannot be captured, or access expired. Click the Nabu extension icon on the page again, or paste the excerpt.');}
 if(!result?.result||result.result.error)throw new Error(result?.result?.error||'No selection was returned.');
 result.result.sourceUrl=sourceURL(result.result.sourceUrl);
 // Explicit replacement applies to the draft seen when the gesture began.
 // A later edit or a newer capture must not be overwritten by a slow page.
 const currentDraft=circuitOnly?null:storedDraft(await chrome.storage.session.get(['draft',draftStorageKey(owner)]),owner);
 const currentOwner=(await chrome.storage.local.get('connection')).connection;
 if(connectionIdentity(currentOwner)!==ownerKey)throw new Error('The account connection changed. Capture the selection again.');
 if(operation!==captureOperation)throw new Error('A newer capture was requested. This older result was discarded.');
 if(!circuitOnly&&JSON.stringify(currentDraft)!==originalDraft)throw new Error('Your draft changed while the selection was being captured. Your edited draft was kept; capture again when you are ready.');
 const hint=result.result.pageLanguage?pageLanguageHint(result.result.pageLanguage):null;
 const draft={...old,...result.result,...(hint&&!old.sourceLanguageEdited?{sourceLang:hint,sourceLanguageOrigin:'page-declared'}:{}),meaning:'',conceptId:'',provider:'',note:'',acknowledged:false,pendingSave:null};
 if(result.result.contextSelectionStart===undefined){delete draft.contextSelectionStart;delete draft.contextSelectionEnd;}
 if(circuitOnly){draft.sourceLang=hint||null;draft.sourceLanguageOrigin=hint?'page-declared':null;}
 if(!circuitOnly)await chrome.storage.session.set(draftStorageValues(draft,owner));return draft;
}
chrome.runtime.onInstalled.addListener(()=>{
 chrome.contextMenus.removeAll(()=>{
  chrome.contextMenus.create({id:'nabu-capture',title:'Capture selection in Nabu',contexts:['selection']});
  chrome.contextMenus.create({id:'nabu-understand',title:'Understand selection in Nabu',contexts:['selection']});
 });
});
chrome.action.onClicked.addListener(tab=>{chrome.sidePanel.open({tabId:tab.id}).catch(console.error);});
chrome.contextMenus.onClicked.addListener((info,tab)=>{
 if(!['nabu-capture','nabu-understand'].includes(info.menuItemId))return;
 chrome.sidePanel.open({tabId:tab.id}).catch(console.error);
 (async()=>{
  const operation=++captureOperation;
  const before=(await chrome.storage.local.get('connection')).connection;
  const understanding=info.menuItemId==='nabu-understand';
  const captured=await captureTab(tab.id,false,understanding,operation);
  const connection=(await chrome.storage.local.get('connection')).connection;
  if(connectionIdentity(before)!==connectionIdentity(connection))throw new Error('The account connection changed. Capture the selection again.');
  if(operation!==captureOperation)throw new Error('A newer capture was requested. This older result was discarded.');
  if(understanding){
   const source=Object.fromEntries(['text','context','contextSelectionStart','contextSelectionEnd','sourceLang','sourceUrl','sourceTitle','offsetSeconds','includeSource'].filter(key=>captured[key]!==undefined).map(key=>[key,captured[key]]));
   await chrome.storage.session.set({circuitSelection:{id:crypto.randomUUID(),accountId:connection?.accountId||null,origin:connection?.origin||null,source}});
   await chrome.runtime.sendMessage({type:'circuit-selection-ready'}).catch(()=>{});
  }else{
   await chrome.runtime.sendMessage({type:'draft-updated'}).catch(()=>{});
  }
 })().catch(error=>chrome.storage.session.set({captureError:error.message}));
});
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('')))return false;
 if(!['capture-selection','server-request'].includes(message?.type))return false;
 (async()=>{
  if(message.type==='capture-selection'){const operation=++captureOperation;const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});return captureTab(tab?.id,message.replace===true,false,operation);}
  const {connection}=await chrome.storage.local.get('connection');
  if(message.expectedAccount && connection?.accountId!==message.expectedAccount)throw new Error('The account connection changed. Reopen this view.');
  if(message.expectedConnection!==undefined&&message.expectedConnection!==connectionIdentity(connection))throw new Error('The account connection changed. Reopen this view.');
  const identity=connectionIdentity(connection),permission=permissionEpoch;
  await requireServerPermission(connection);
  const before=(await chrome.storage.local.get('connection')).connection;
  if(connectionIdentity(before)!==identity)throw new Error('The account connection changed. Reopen this view.');
  if(permission!==permissionEpoch)throw permissionError();
  let result;
  try{result=await requestServer(connection,message.path,{method:message.method||'GET',body:message.body});}
  catch(error){if(permission!==permissionEpoch)throw permissionError();throw error;}
  await requireServerPermission(connection);
  if(permission!==permissionEpoch)throw permissionError();
  const current=(await chrome.storage.local.get('connection')).connection;
  if(connectionIdentity(current)!==identity)throw new Error('The account connection changed. This response was discarded.');
  return result;
 })().then(data=>reply({ok:true,data})).catch(error=>reply({ok:false,error:error.message||'The action failed.',status:error.status||null}));
 return true;
});
