/** Explicit native share/selection handoff. This JS layer performs no storage
 * or network I/O. Android retains a bounded app-private handoff; iOS uses an
 * explicitly confirmed app-group handoff. Both bind it to the current account.
 */
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_TEXT=20000, MAX_AGE=10*60*1000;
const error=code=>Object.assign(new Error('The shared text could not be opened. Share a shorter plain-text selection again.'),{code});

function plain(value,max,{empty=false}={}) {
 if(typeof value!=='string'||value.length>max||(!empty&&!value.trim())||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))return false;
 for(let i=0;i<value.length;i++) {
  const unit=value.charCodeAt(i);
  if(unit>=0xd800&&unit<=0xdbff){const next=value.charCodeAt(++i);if(!(next>=0xdc00&&next<=0xdfff))return false;}
  else if(unit>=0xdc00&&unit<=0xdfff)return false;
 }
 return true;
}

export function normalizeNativeCapture(raw,{now=Date.now()}={}) {
 if(!raw||typeof raw!=='object'||!ID.test(raw.id||'')||!['share','selection'].includes(raw.kind))throw error('NATIVE_CAPTURE_INVALID');
 if(!Number.isSafeInteger(raw.createdAt)||!Number.isSafeInteger(raw.expiresAt)||raw.expiresAt-raw.createdAt!==MAX_AGE||raw.createdAt>now+30000||raw.expiresAt<=now)throw error('NATIVE_CAPTURE_EXPIRED');
 if(typeof raw.text==='string'&&raw.text.length>MAX_TEXT)throw error('NATIVE_CAPTURE_TOO_LONG');
 if(!plain(raw.text,MAX_TEXT)||!plain(raw.title??'',100,{empty:true}))throw error('NATIVE_CAPTURE_INVALID');
 const text=raw.text;
 let sourceUrl='';
 // A shared link is a locator only. It is never fetched, and it is not silently
 // treated as a transcript. Keep legitimate media query identifiers intact.
 if(/^https?:\/\/\S+$/i.test(text.trim())) {
  try {
   const url=new URL(text.trim());
   if(!['https:','http:'].includes(url.protocol)||!url.hostname||url.username||url.password||url.href.length>2000)throw error('NATIVE_CAPTURE_INVALID');
   sourceUrl=url.href;
  } catch {throw error('NATIVE_CAPTURE_INVALID');}
 }
 return {id:raw.id,kind:raw.kind,title:raw.title||'Shared '+(raw.kind==='selection'?'selection':'text'),
  text:sourceUrl?'':text,sourceUrl,language:null,createdAt:raw.createdAt,expiresAt:raw.expiresAt};
}

export function createInboundCaptureBridge({plugin,notify=()=>{},now=()=>Date.now()}={}) {
 if(!plugin||typeof plugin.getPending!=='function'||typeof plugin.clearPending!=='function')throw error('NATIVE_CAPTURE_UNAVAILABLE');
 let epoch=0;
 const listener=Promise.resolve(plugin.addListener('captureAvailable',()=>notify())).catch(()=>null);
 return {
  async bindAccount(accountId) {
   if(accountId!==null&&(!plain(accountId,256)||typeof accountId!=='string'))throw error('NATIVE_CAPTURE_INVALID');
   if(typeof plugin.bindAccount!=='function')throw error('NATIVE_CAPTURE_UNAVAILABLE');
   epoch++;
   return plugin.bindAccount({accountId});
  },
  async read() {
   const token=epoch,result=await plugin.getPending();
   if(token!==epoch)return null;
   if(result?.error)throw error(['too-long','expired','sign-in-required'].includes(result.error)?'NATIVE_CAPTURE_'+result.error.replaceAll('-','_').toUpperCase():'NATIVE_CAPTURE_INVALID');
   if(!result?.capture)return null;
   try {const capture=normalizeNativeCapture(result.capture,{now:now()});return result.replacementRejected===true?{...capture,replacementRejected:true}:capture;}
   catch(failure){if(ID.test(result.capture.id||''))await plugin.clearPending({id:result.capture.id});throw failure;}
  },
  async clear(id) {
   epoch++;
   if(id!==undefined&&!ID.test(id))throw error('NATIVE_CAPTURE_INVALID');
   return plugin.clearPending(id?{id}:{});
  },
  async dispose() {epoch++;await (await listener)?.remove?.();},
 };
}
