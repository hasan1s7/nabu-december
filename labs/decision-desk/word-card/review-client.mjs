let account;
export async function reviewApi(path, body) {
  const res=await fetch('/api/review/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,expectedAccount:account})}:{})});
  const value=await res.json().catch(()=>({}));
  if (!res.ok) throw Error(value.error || 'Open the shared reader, pair this browser, and retry.');
  if(path.startsWith('state'))account=value.learnerId;
  return value;
}

function asBase64(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.onerror=()=>reject(Error('Could not read this recording.'));
    reader.readAsDataURL(blob);
  });
}

export function mountVoiceReview(host,{blob,answerId,attemptId,exerciseId,learnerId,synthetic}) {
  if(synthetic || !blob || !learnerId?.startsWith('account:')) return;
  const group=document.createElement('fieldset');
  const legend=document.createElement('legend');legend.textContent='Independent speaking review';
  const checkbox=document.createElement('input');checkbox.type='checkbox';
  const label=document.createElement('label');label.append(checkbox,' I agree to share this recording with an authorized reviewer.');
  const send=document.createElement('button');send.type='button';send.textContent='Send recording for review';send.disabled=true;
  const status=document.createElement('p');status.setAttribute('role','status');
  checkbox.onchange=()=>{send.disabled=!checkbox.checked;};
  send.onclick=async()=>{
    if(!checkbox.checked)return;
    checkbox.disabled=send.disabled=true;
    try{
      const session=await reviewApi('state');
      if(session.learnerId!==learnerId)throw Error('The active account changed. Reopen this attempt.');
      if(blob.size>2*1024*1024)throw Error('The recording exceeds the two-megabyte review limit.');
      await reviewApi('voice',{answerId,attemptId,exerciseId,mime:blob.type,data:await asBase64(blob),consent:true});
      status.textContent='Shared. Open Review and follow-up to check the judgment or withdraw the recording.';
    }catch(e){status.textContent=e.message;checkbox.disabled=false;send.disabled=!checkbox.checked;}
  };
  group.append(legend,label,send,status);host.append(group);
}
