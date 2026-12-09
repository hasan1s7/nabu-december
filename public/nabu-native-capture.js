/** Review an explicit native share in the current account. This controller has
 * no automatic export or fetch boundary. A reader can explicitly send a local
 * passage file to the existing native export chooser.
 */
export function installNativeCaptureReview({document=globalThis.document,window=globalThis.window,native=window?.NabuNative,getSession,stageDraft,before=document?.querySelector('#main')}={}) {
 if(!native?.pendingCapture||!native?.discardCapture)return {start:async()=>{},destroy(){}};
 let started=false,destroyed=false,epoch=0,readSerial=0,pending=null,owner=null,notice=null,busy=false,refreshPending=false,clearBarrier=Promise.resolve();
 const session=()=>{const s=getSession?.();return s?.user?.id&&s.csrf?{id:s.user.id,csrf:s.csrf}:null;};
 const same=(a,b)=>a?.id===b?.id&&a?.csrf===b?.csrf;
 function clearNative(id){clearBarrier=clearBarrier.catch(()=>{}).then(()=>native.discardCapture(id));return clearBarrier;}
 function bindNative(account){
  if(!native.bindCaptureAccount)return Promise.resolve();
  clearBarrier=clearBarrier.catch(()=>{}).then(()=>native.bindCaptureAccount(account?.id||null));return clearBarrier;
 }
 function removeNotice(){notice?.remove();notice=null;}
 function show(message,{review=false}={}) {
  removeNotice();notice=document.createElement('aside');notice.className='panel native-capture-notice';notice.setAttribute('aria-label','Shared text');
  const copy=document.createElement('p');copy.setAttribute('role','status');copy.textContent=message;notice.append(copy);
  const actions=document.createElement('div');actions.className='button-row';
  if(review){const button=document.createElement('button');button.type='button';button.className='button primary';button.textContent='Review shared text';button.disabled=busy;button.addEventListener('click',()=>void reviewPending());actions.append(button);
   if(pending?.text&&typeof native.exportFile==='function'){
    const save=document.createElement('button');save.type='button';save.className='button secondary';
    save.textContent='Export passage file';save.disabled=busy;
    save.addEventListener('click',()=>void reviewPending({exportPassage:true}));actions.append(save);
   }
  }
  const discard=document.createElement('button');discard.type='button';discard.className='button secondary';discard.textContent='Discard';discard.disabled=busy;
  discard.addEventListener('click',()=>void discardPending());actions.append(discard);notice.append(actions);
  if(before?.parentNode)before.parentNode.insertBefore(notice,before);else document.body.append(notice);
 }
 async function discardPending() {
  const id=pending?.id;epoch++;pending=null;owner=null;removeNotice();
  try {await clearNative(id);}catch{show('The shared draft could not be cleared. Try Discard again; closing this view does not confirm deletion.');}
 }
 async function inspect() {
  if(!started||destroyed)return;
  if(busy){refreshPending=true;return;}
  const token=epoch,serial=++readSerial,account=session();
  try {
   await clearBarrier;
   if(destroyed||token!==epoch||serial!==readSerial||!same(account,session()))return;
   await bindNative(account);
   if(destroyed||token!==epoch||serial!==readSerial||!same(account,session()))return;
   if(busy){refreshPending=true;return;}
   const capture=await native.pendingCapture();
   if(destroyed||token!==epoch||serial!==readSerial||!same(account,session()))return;
   if(busy){refreshPending=true;return;}
   if(!capture){pending=null;owner=null;removeNotice();return;}
   if(!account){
    await clearNative(capture.id);
    if(destroyed||token!==epoch||serial!==readSerial||session())return;
    pending=null;owner=null;show('Sign in to Nabu, then share the text again. It has not been sent or imported.');return;
   }
   pending=capture;owner=account;
   show(capture.replacementRejected?'The new share could not be accepted. Your previous shared draft is still available for review until its original ten-minute expiry.':capture.sourceUrl&&!capture.text?'A link is ready to review. Add its passage or transcript before opening it. It is kept locally for up to ten minutes.':'Text you shared is kept locally for review for up to ten minutes. It has not been sent or imported.',{review:true});
  }catch(error){
   if(!destroyed&&token===epoch&&serial===readSerial){pending=null;owner=null;show(!account&&error?.code==='NATIVE_CAPTURE_SIGN_IN_REQUIRED'?'Sign in to Nabu, then share the text again. It has not been sent or imported.':'This share could not be opened. Keep the original material and retry in Nabu; no import was confirmed.');}
  }
 }
 async function reviewPending({exportPassage=false}={}) {
  if(busy||!pending||destroyed)return;
  const token=epoch,capture=pending,account=owner;
  if(!same(account,session())){await discardPending();return;}
  busy=true;show(exportPassage?'Preparing the passage file…':'Opening the shared draft…');
  try {
   await clearBarrier;
   if(destroyed||token!==epoch||!same(account,session()))return;
   // Recheck identity/expiry in the native handoff immediately before staging.
   const latest=await native.pendingCapture();
   if(destroyed||token!==epoch||!same(account,session()))return;
   if(!latest||latest.id!==capture.id){pending=null;owner=null;show('The shared text changed or expired. Share it again.');return;}
   if(exportPassage){
    if(!latest.text||latest.sourceUrl||typeof native.exportFile!=='function'){
     busy=false;show('Add passage text before exporting a reading copy.',{review:true});return;
    }
    // This is the native handoff's own copy. The sending app gave us no source
    // edition, surrounding text, return URL or verified source-app identity.
    const packet={schema:'nabu.app-capture/1',kind:'text',text:latest.text};
    if(latest.kind==='selection'&&latest.text.length<=2048)packet.selection={quote:latest.text};
    await native.exportFile('nabu-capture.json',JSON.stringify(packet));
    if(destroyed||token!==epoch||!same(account,session()))return;
    busy=false;show('If you saved the file, open it in the chapter reader. Your shared text is still available here until it expires.',{review:true});return;
   }
   const result=await stageDraft({text:latest.text,title:latest.title,sourceUrl:latest.sourceUrl,language:latest.language});
   if(destroyed||token!==epoch||!same(account,session()))return;
   if(result?.staged){
    await clearNative(capture.id);
    if(destroyed||token!==epoch)return;
    pending=null;owner=null;removeNotice();
   }else{
    const messages={
     'draft-present':'Your current draft is still open. Clear it deliberately, then review the shared text.',
     'practice-active':'Finish or leave the current practice, then review the shared text.',
     'busy':'Wait for the current passage to finish opening, then review the shared text.',
     'sign-in-required':'Sign in and share the text again.',
     'invalid-capture':'This share could not become a draft. Share a shorter plain-text selection again.',
    };
    busy=false;show(messages[result?.reason]||'The shared draft could not be opened. Your current passage is still available.',{review:true});
   }
  }catch{if(!destroyed&&token===epoch){busy=false;show(exportPassage?'The export was cancelled or could not finish. You can try again or review the shared text.':'The shared draft could not be opened. Try again while this account is connected.',{review:true});}}
  finally{if(token===epoch){busy=false;if(refreshPending){refreshPending=false;void inspect();}}}
 }
 const captureListener=()=>void inspect();
 const accountListener=()=>{
  if(!started)return;
  epoch++;pending=null;owner=null;busy=false;refreshPending=false;removeNotice();
  // Unqualified clear also invalidates native reads already in flight.
  const token=epoch,account=session();
  void clearNative().then(()=>{
   if(!destroyed&&token===epoch&&same(account,session()))return bindNative(account);
  }).catch(()=>{});
 };
 window.addEventListener('nabu-native-capture',captureListener);
 window.addEventListener('nabu-app-resume',captureListener);
 window.addEventListener('nabu-account-change',accountListener);
 return {start(){started=true;return inspect();},destroy(){destroyed=true;epoch++;pending=null;owner=null;removeNotice();window.removeEventListener('nabu-native-capture',captureListener);window.removeEventListener('nabu-app-resume',captureListener);window.removeEventListener('nabu-account-change',accountListener);}};
}
