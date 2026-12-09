export const LANGUAGES=[['en','English'],['es','Spanish'],['fr','French'],['ar','Arabic'],['zh-CN','Chinese'],['ru','Russian'],['de','German'],['it','Italian'],['ja','Japanese'],['ko','Korean'],['pt','Portuguese'],['tr','Turkish']];
// Account-bound slots keep late writes from replacing another account's work.
// An unbound legacy draft stays untouched and is readable only as a guest.
export const connectionIdentity=value=>value?JSON.stringify([value.origin,value.accountId,value.token]):'';
export const draftStorageKey=connection=>'captureDraft:'+JSON.stringify([connection?.origin||null,connection?.accountId||null]);
export function storedDraft(storage,connection){const key=draftStorageKey(connection),draft=storage[key]||storage.draft;return draft&&(draft._nabuDraftOwner===key||(!connection?.accountId&&!draft._nabuDraftOwner))?draft:{};}
export function draftStorageValues(draft,connection){const key=draftStorageKey(connection);return {[key]:{...draft,_nabuDraftOwner:key}};}
export function serverOrigin(value){let u;try{u=new URL(String(value).trim());}catch{throw new Error('Enter your Nabu server address.');}if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname))))throw new Error('Use HTTPS, or http://127.0.0.1:8000 for your local server. No path, password or query.');return u.origin;}
export function sourceURL(value){if(!value)return '';let u;try{u=new URL(value);}catch{throw new Error('The source URL is invalid.');}if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new Error('Only HTTP(S) source links are supported.');const safe=new URL(u.origin+u.pathname);if(/(^|\.)youtube\.com$/.test(u.hostname)&&u.pathname==='/watch'&&/^[A-Za-z0-9_-]{11}$/.test(u.searchParams.get('v')||''))safe.searchParams.set('v',u.searchParams.get('v'));return safe.href;}
export function capturePayload(draft,requestId){
 const front=String(draft.text||'').normalize('NFC').trim(),back=String(draft.meaning||'').normalize('NFC').trim();
 if(!front||!back)throw new Error('Add the selected text and its meaning before saving.');
 if(front.length>2000||back.length>2000)throw new Error('Save an excerpt of 2,000 characters or fewer.');
 if(!LANGUAGES.some(x=>x[0]===draft.sourceLang)||!LANGUAGES.some(x=>x[0]===draft.targetLang)||draft.sourceLang===draft.targetLang)throw new Error('Choose two different supported languages.');
 if((draft.context||'').length>1500||(draft.note||'').length>1000)throw new Error('Shorten the context to 1,500 characters and the note to 1,000.');
 const offset=draft.offsetSeconds===''||draft.offsetSeconds==null?null:Number(draft.offsetSeconds);
 if(offset!==null&&(!Number.isFinite(offset)||offset<0||offset>604800))throw new Error('Enter a valid source position in seconds.');
 return {requestId,content:{front,back,sourceLang:draft.sourceLang,targetLang:draft.targetLang,context:draft.context||'',note:draft.note||'',conceptId:draft.conceptId||'',deck:'From my media',learningMode:'reference',provenance:draft.provider||'Learner capture',reviewStatus:'draft'},sourceUrl:draft.includeSource===false?'':sourceURL(draft.sourceUrl||''),sourceTitle:String(draft.sourceTitle||'').slice(0,300),offsetSeconds:offset};
}
export function saveFingerprint(payload){const {requestId,...body}=payload;return JSON.stringify(body);}
export function pageLanguageHint(value){
 if(typeof value!=='string'||value.length>80)return null;
 const tag=value.trim().toLowerCase().replaceAll('_','-');
 if(!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag))return null;
 const exact=LANGUAGES.find(([code])=>code.toLowerCase()===tag);if(exact)return exact[0];
 if(/^zh(?:-(?:cn|sg|hans)(?:-[a-z0-9]{2,8})*)?$/.test(tag))return 'zh-CN';
 return LANGUAGES.find(([code])=>code===tag.split('-')[0])?.[0]||null;
}
export function capturedCircuitSource(draft){
 const selected=String(draft.text||'').trim();
 if(!selected)throw Error('Capture or paste a selection first.');
 if(!LANGUAGES.some(([code])=>code===draft.sourceLang))throw Error('Choose the language of this selection.');
 const context=String(draft.context||'');
 let offset=-1;
 if(draft.contextSelectionStart!==undefined||draft.contextSelectionEnd!==undefined){
  const start=draft.contextSelectionStart,end=draft.contextSelectionEnd;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>context.length||context.slice(start,end)!==selected)
   throw Error('The captured selection no longer matches its context. Capture it again or clear the context to use only the selected text.');
  offset=start;
 }else{
  const first=context.indexOf(selected);
  // A hand-edited capture without a precise anchor must not silently choose
  // the first of several identical occurrences. Preserve the selection alone.
  if(first>=0&&context.indexOf(selected,first+1)<0)offset=first;
 }
 const text=offset>=0?context:selected;
 let title='';for(const character of String(draft.sourceTitle||'My captured passage')){if(title.length+character.length>100)break;title+=character;}
 const source={text,title,language:draft.sourceLang,origin:'extension',selectionStart:offset>=0?offset:0,selectionEnd:(offset>=0?offset:0)+selected.length};
 if(draft.includeSource!==false){
  if(draft.sourceUrl)source.sourceUrl=sourceURL(draft.sourceUrl);
  if(draft.offsetSeconds!==''&&draft.offsetSeconds!=null){const seconds=Number(draft.offsetSeconds);if(!Number.isFinite(seconds)||seconds<0||seconds>86400)throw Error('Use a media position within 24 hours for this reading passage.');source.seconds=Math.round(seconds);}
 }
 return source;
}
/** Explicit local handoff to the versioned chapter reader. Restrict the file
 * to the selection, its visible source text and a known language hint. */
export function readerSelectionPacket(draft){
 const quote=String(draft.text??'').trim();
 const context=String(draft.context??'');
 if(!quote||quote.length>2000||context.length>1500)throw Error('Choose up to 2,000 characters and up to 1,500 characters of context.');
 const {contextSelectionStart:start,contextSelectionEnd:end}=draft;
 let text,selection;
 if(start!==undefined||end!==undefined){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>context.length||context.slice(start,end)!==quote)
   throw Error('The selection no longer matches its context. Capture the words again.');
  text=context;selection={start,end,unit:'utf16',quote};
 }else{
  // Let the reader ask about repeated occurrences instead of choosing one here.
  text=context.includes(quote)?context:quote;
  selection={quote};
 }
 const lang=draft.sourceLanguageEdited?pageLanguageHint(draft.sourceLang):pageLanguageHint(draft.pageLanguage);
 const packet={schema:'nabu.app-capture/1',kind:draft.sourceUrl?'web':'text',text,selection};
 if(lang)packet.lang=lang==='zh-CN'?'zh':lang;
 return packet;
}
export function allowsCircuitRequest(path,method){
 if(typeof path!=='string'||path.length>1000||!path.startsWith('circuit/')||/[\\#\s]/u.test(path))return false;
 let url,route;try{url=new URL(path,'https://nabu.invalid/');route=decodeURIComponent(url.pathname.slice(1));}catch{return false;}
 if(url.origin!=='https://nabu.invalid'||/[%.\\]/u.test(route))return false;
 const fixed={
  'circuit/catalogue':['GET'],'circuit/preferences':['GET','PUT'],
  'circuit/saved':['GET'],'circuit/snapshot':['POST'],'circuit/intake':['POST'],
  'circuit/keep':['POST'],'circuit/prepare':['POST'],'circuit/export':['GET'],
  'circuit/history':['DELETE'],'circuit/practice/start':['POST'],
  'circuit/feedback':['GET','POST','DELETE'],
  'circuit/workspace':['GET','PUT'],'circuit/goal':['POST'],
  'circuit/sources/analysis':['POST'],'circuit/sources/revise':['POST'],'circuit/sources/bridge':['POST'],'circuit/sources/exposure':['POST'],
 };
 let ok=fixed[route]?.includes(method)||false;
 const id='[A-Za-z0-9_-]{16,80}',task='[A-Za-z0-9_:@-]{1,200}';
 if(new RegExp('^circuit/interventions/'+id+'$').test(route))ok=method==='GET';
 if(new RegExp('^circuit/interventions/'+id+'/(evaluate|deliver|cancel)$').test(route))ok=method==='POST';
 if(new RegExp('^circuit/decisions/'+id+'$').test(route))ok=method==='GET';
 if(new RegExp('^circuit/decisions/'+id+'/replay$').test(route))ok=method==='POST';
 if(new RegExp('^circuit/tasks/'+task+'(?:/supports/'+task+')?$').test(route))ok=method==='GET';
 if(new RegExp('^circuit/practice/'+id+'$').test(route))ok=method==='GET';
 if(new RegExp('^circuit/practice/'+id+'/(support|playback|answer|cancel)$').test(route))ok=method==='POST';
 if(!ok)return false;
 // Query scope and version values never turn this into a generic URL proxy.
 const seen=new Set();
 for(const [key,value] of url.searchParams){
  if(seen.has(key))return false;seen.add(key);
  if(key==='version'&&method==='GET'&&route.startsWith('circuit/tasks/')&&/^[1-9][0-9]{0,5}$/.test(value))continue;
  if(key==='tenantId'&&['circuit/preferences','circuit/saved','circuit/export','circuit/workspace'].includes(route)&&/^[A-Za-z0-9_-]{3,64}$/.test(value))continue;
  if(key==='language'&&route==='circuit/saved'&&method==='GET'&&LANGUAGES.some(x=>x[0]===value))continue;
  if(key==='offset'&&route==='circuit/saved'&&method==='GET'&&/^[0-9]{1,7}$/.test(value))continue;
  if(key==='limit'&&route==='circuit/saved'&&method==='GET'&&/^[1-9][0-9]{0,2}$/.test(value)&&Number(value)<=100)continue;
  return false;
 }
 return true;
}
export async function requestServer(config,path,{method='GET',body,signal}={}){
 const allowed={status:'GET',translate:'POST',capture:'POST',transcribe:'POST'};
 const circuit=allowsCircuitRequest(path,method);
 if(allowed[path]!==method&&!circuit)throw new Error('Unsupported extension request.');
 const origin=serverOrigin(config?.origin||'');if(!/^nabu_ext_[A-Za-z0-9_-]{40,100}$/.test(config?.token||''))throw new Error('Connect this extension in its settings first.');
 if(circuit&&!/^[A-Za-z0-9_-]{16,80}$/.test(config?.accountId||''))throw new Error('Reconnect the extension to confirm the account before opening your learning records.');
 const controller=new AbortController(),abort=()=>controller.abort();if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,path==='transcribe'?120000:35000);
 try{const response=await fetch(origin+'/api/extension/'+path,{method,redirect:'error',credentials:'omit',cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+config.token,Accept:'application/json',...(config?.accountId?{'X-Nabu-Account':config.accountId}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});let data;try{data=await response.json();}catch{throw new Error('This address did not return a Nabu response.');}if(!response.ok){const error=new Error(typeof data.detail==='string'?data.detail:'The request failed. Your draft has been kept.');error.status=response.status;throw error;}if(path==='status'&&config.accountId&&data.accountId!==config.accountId){const error=new Error('The connected account changed. Reconnect in extension settings.');error.status=409;throw error;}return data;}
 catch(error){if(error.name==='AbortError')throw new Error('Request timed out or was cancelled. Your draft remains here; retry manually.');throw error;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
