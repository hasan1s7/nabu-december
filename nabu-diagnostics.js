/* Diagnostics never read learner stores or export a session response. */
const FIELDS=['schemaVersion','applicationVersion','targetRelease','channel','releaseAccepted','buildId','sourceCommit','sourceFingerprint','sourceFileCount','sourceDirtyAtBuild','schemaVersions','productMode','integrityStatus','integrityIssues','currentCommit','currentBranch','provenance','frontendMatchesBackend'];
const text=(value,fallback='Unavailable')=>typeof value==='string'?value:typeof value==='number'||typeof value==='boolean'?String(value):fallback;
export function safeBuild(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const result={};
  for(const key of FIELDS){
    const v=value[key];
    if(v===null||typeof v==='boolean'||typeof v==='number')result[key]=v;
    else if(typeof v==='string')result[key]=v.slice(0,180);
    else if(key==='integrityIssues'&&Array.isArray(v))result[key]=v.filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]+$/.test(x)).slice(0,30);
    else if(key==='schemaVersions'&&v&&typeof v==='object')result[key]=Object.fromEntries(Object.entries(v).filter(([k,x])=>/^[a-zA-Z0-9_-]+$/.test(k)&&['string','number'].includes(typeof x)).map(([k,x])=>[k,text(x).slice(0,50)]));
  }
  return result;
}
export function identitiesMatch(frontend,backend){
  return !!(frontend&&backend&&frontend.buildId&&frontend.sourceFingerprint&&frontend.buildId===backend.buildId&&frontend.sourceFingerprint===backend.sourceFingerprint&&backend.integrityStatus==='matched');
}
export function supportReport(frontend,backend,accountState,originKind){
  const providers={};
  for(const name of ['translation','speech','readerHelp','council']){
    const p=backend?.providers?.[name];
    if(p)providers[name]={configured:p.configured===true,liveVerified:false,reasonCode:typeof p.reasonCode==='string'&&/^[a-z0-9_]+$/.test(p.reasonCode)?p.reasonCode:null};
  }
  const backup=backend?.backup;
  const lastError=backup?.lastError;
  return {schemaVersion:1,generatedAt:new Date().toISOString(),frontend:safeBuild(frontend),backend:safeBuild(backend?.build),
    identityMatched:identitiesMatch(frontend,backend?.build),connection:{backendReachable:!!backend,accountState:backend&&['signed-in','signed-out','unavailable'].includes(accountState)?accountState:'unavailable',originKind},
    installationId:typeof backend?.installationId==='string'&&/^[a-f0-9]{12,64}$/.test(backend.installationId)?backend.installationId:null,
    instanceId:typeof backend?.instanceId==='string'&&/^[a-zA-Z0-9_-]{8,128}$/.test(backend.instanceId)?backend.instanceId:null,
    prerequisites:backend?.prerequisites?{decisionRuntime:{detected:backend.prerequisites.decisionRuntime?.detected===true,versionChecked:false,executedForDiagnostics:false}}:null,
    providers,backup:backup?{enabled:backup.enabled===true,state:text(backup.state),lastAttempt:typeof backup.lastAttempt==='number'?backup.lastAttempt:null,lastSuccess:typeof backup.lastSuccess==='number'?backup.lastSuccess:null,lastError:lastError?{code:typeof lastError.code==='string'&&/^[a-zA-Z0-9_-]+$/.test(lastError.code)?lastError.code:null,errno:Number.isInteger(lastError.errno)?lastError.errno:null,winerror:Number.isInteger(lastError.winerror)?lastError.winerror:null}:null}:null,
    productMode:null,containsLearnerContent:false,containsCredentials:false,windowsAcceptance:false,desktopAlphaAccepted:false};
}

async function getJSON(path){
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),5000);
  try{const response=await fetch(new URL(path,location.href),{cache:'no-store',credentials:'same-origin',signal:control.signal});if(!response.ok)throw Error('Unavailable');return await response.json();}finally{clearTimeout(timer);}
}
const fallbackEntries=[
 ['Explore','index.html#explore','Browse the existing media collection.'],
 ['Lexa','lexa','Read your own texts. Start the full Nabu server to open this reader.',false],
 ['Read / Saved / Practice','index.html#learn','Open the reading beta and choose its Read, Saved or Practice tab. Account features need the full server.'],
 ['Capture demo','capture-demo.html','Account-free concept demonstration; its actions do not save to your account.']
];
function item(title,value){const div=document.createElement('div'),h=document.createElement('h3'),p=document.createElement('p');h.textContent=title;p.textContent=value;div.append(h,p);return div;}
export async function refreshDiagnostics(){
  const status=document.getElementById('diagnostics-status'),download=document.getElementById('download-diagnostics');
  status.textContent='Checking this copy…';download.disabled=true;
  const [frontResult,backResult,sessionResult]=await Promise.allSettled([getJSON('build-info.json'),getJSON('api/diagnostics'),getJSON('api/session')]);
  const frontend=frontResult.status==='fulfilled'?safeBuild(frontResult.value):null;
  const backend=backResult.status==='fulfilled'&&backResult.value?.service==='nabu'&&backResult.value?.schemaVersion===1?backResult.value:null;
  let account='unavailable';
  if(backend&&sessionResult.status==='fulfilled'&&sessionResult.value&&Object.hasOwn(sessionResult.value,'user')){
    if(sessionResult.value.user===null)account='signed-out';
    else if(typeof sessionResult.value.user?.id==='string'&&sessionResult.value.user.id)account='signed-in';
  }
  const matched=identitiesMatch(frontend,backend?.build);
  status.dataset.problem=String(!matched);
  status.textContent=matched?'The served frontend manifest and running server match this build. Desktop Alpha acceptance is still pending.':backend?'This copy needs an identity check. The frontend and server are missing or disagreeing on their build information.':'The account server is unavailable at this address. This may be a static preview or a stopped server.';
  const details=document.getElementById('build-details');details.replaceChildren();
  for(const [key,value] of [['Frontend version',frontend?.applicationVersion],['Frontend build',frontend?.buildId],['Server version',backend?.build?.applicationVersion],['Server build',backend?.build?.buildId],['Source commit',backend?.build?.sourceCommit],['Source fingerprint',backend?.build?.sourceFingerprint],['Integrity',backend?.build?.integrityStatus],['Release status','Foundations candidate; Desktop Alpha not accepted'],['Application address',location.origin]]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=text(value);details.append(dt,dd);}
  document.getElementById('identity-help').textContent=matched?'Use this build information when reporting a problem. Reload already-open Nabu tabs after an update; this check does not inspect another tab’s loaded code.':'Open the documented launcher from the extracted package. If the server is running, stop it before replacing application files, then restart and refresh. Use Repair app loading if an old page remains; do not clear site data.';
  document.getElementById('server-state').textContent=backend?'Connected to the Nabu account server at this address.':'Start the full Nabu launcher to use accounts and server backups. Static browser reading does not create a server account.';
  document.getElementById('account-state').textContent=account==='signed-in'?'Signed in on this server. Main Nabu and Lexa use this same account session.':account==='signed-out'?'Signed out. Open the account controls in Nabu or Sign in / data in Lexa.':'Account status could not be verified. Check the connection before assuming work is synced.';
  const services=document.getElementById('services');services.replaceChildren();
  if(backend?.prerequisites?.decisionRuntime){const runtime=backend.prerequisites.decisionRuntime;services.append(item('Connected practice runtime',(runtime.detected?'Detected. ':'Unavailable. ')+text(runtime.nextAction)));}
  if(backend)for(const [key,title] of [['translation','Translation'],['speech','Cloud speech'],['readerHelp','Lexa requested help'],['council','Council dialogue']]){const p=backend.providers?.[key];services.append(item(title,p?(p.configured?'Configured. ':'Unavailable. ')+text(p.nextAction,'Check the server configuration.'):'Status unavailable.'));}
  else services.append(item('Connected services','Status unavailable. Existing guest material and the offline word bank do not require an external provider.'));
  const backup=document.getElementById('backup-state');backup.replaceChildren();
  if(backend?.backup){const b=backend.backup;backup.append(item('Status',text(b.state)));backup.append(item('Next action',b.lastError?.remediation||b.nextAction||(b.enabled?'Check the latest backup and verify a restore into a separate location.':'Automatic server backups are disabled. Use the documented backup command before upgrading.')));}
  else backup.append(item('Status','Unavailable. No backup or restore success can be inferred from this page.'));
  const entries=document.getElementById('entry-points');entries.replaceChildren();
  const rows=backend?.entryPoints?.map(e=>[e.label,e.path,e.purpose,e.available])||fallbackEntries;
  for(const [label,path,purpose,available=true] of rows){const div=item(label,purpose);div.className='entry';if(available&&typeof path==='string'&&/^[a-zA-Z0-9_.#/-]+$/.test(path)&&!path.includes('..')){const a=document.createElement('a');a.href=new URL(path,location.href).href;a.textContent='Open '+label;div.append(a);}else{const p=document.createElement('p');p.textContent=backend?'Disabled by this server.':'Start the full Nabu server to use this entry point.';div.append(p);}entries.append(div);}
  const originKind=['127.0.0.1','localhost','[::1]'].includes(location.hostname)?'loopback':location.protocol==='https:'?'https-hosted':'other';
  const report=supportReport(frontend,backend,account,originKind);
  document.getElementById('report-preview').textContent=JSON.stringify(report,null,2);
  download.disabled=false;download.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Nabu-redacted-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  return report;
}
if(typeof document!=='undefined'&&document.getElementById('diagnostics-status')){
  document.getElementById('refresh-diagnostics').addEventListener('click',()=>refreshDiagnostics());
  refreshDiagnostics();
}
