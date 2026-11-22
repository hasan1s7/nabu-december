import {serverOrigin,requestServer,connectionIdentity,draftStorageKey} from './common.js';
const $=id=>document.getElementById(id),status=text=>{$('status').textContent=text;};
let operation=0;
const changed=()=>new Error('The connection changed in another view. Check the current account before trying again.');
const transient=['circuitSelection','captureError'];
$('extension-id').textContent=chrome.runtime.id;
const {connection}=await chrome.storage.local.get('connection');
if(connection){$('origin').value=connection.origin;$('disconnect').hidden=false;status('A connection is stored on this device. Enter a token to replace it. Account-bound drafts are kept separately.');}
$('connection-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=$('connect');if(button.disabled)return;
 const currentOperation=++operation;button.disabled=true;
 const fields=[...document.querySelectorAll('#connection-form input')];fields.forEach(el=>el.disabled=true);
 try{
  const before=(await chrome.storage.local.get('connection')).connection;
  const origin=serverOrigin($('origin').value),token=$('token').value.trim();
  if(!token)throw new Error('Paste the connection token created in Nabu.');
  const permission=origin+'/*';
  if(!(await chrome.permissions.contains({origins:[permission]}))&&!(await chrome.permissions.request({origins:[permission]})))throw new Error('Permission to contact this Nabu server was not granted.');
  status('Checking your Nabu account...');
  const result=await requestServer({origin,token},'status');
  if(!(await chrome.permissions.contains({origins:[permission]})))throw new Error('Permission to contact this Nabu server changed. Re-enable site access before connecting.');
  const current=(await chrome.storage.local.get('connection')).connection;
  if(currentOperation!==operation||connectionIdentity(current)!==connectionIdentity(before))throw changed();
  await chrome.storage.local.set({connection:{origin,token,accountId:result.accountId,handle:result.handle}});
  // Never erase an uncertain save or a different account's draft merely to
  // rotate a token. Existing owner keys prevent any implicit adoption.
  await chrome.storage.session.remove(transient);
  $('token').value='';$('disconnect').hidden=false;
  status('Connected to @'+result.handle+'. Account-bound drafts were kept. Open the Nabu side panel to capture a selection.');
 }catch(error){status(error.message);}
 finally{button.disabled=false;fields.forEach(el=>el.disabled=false);}
});
$('disconnect').addEventListener('click',async()=>{
 if(!confirm("Remove this local connection and this account's unsaved capture draft? Other account drafts and saved Nabu words are kept.")){status('Connection and drafts kept.');return;}
 const currentOperation=++operation;
 try{
  const before=(await chrome.storage.local.get('connection')).connection;
  if(currentOperation!==operation)throw changed();
  await chrome.storage.local.remove('connection');
  await chrome.storage.session.remove([...transient,draftStorageKey(before)]);
  $('disconnect').hidden=true;
  status('Local token and this account’s draft removed. Revoke the connection in Nabu Settings as well.');
 }catch(error){status('Could not remove the connection: '+error.message);}
});
