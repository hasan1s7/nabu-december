/** Trusted extension transport for the same Circuit commands used on the web.
 * No tokens leave the existing service-worker bridge; no learner model lives here.
 */
const identity = value => value ? JSON.stringify([value.origin,value.accountId,value.token]) : '';
const stale = () => Object.assign(new Error('The connected account changed. Reopen this view.'),{status:409});
const abort = () => Object.assign(new Error('This request was cancelled.'),{name:'AbortError'});

export function createExtensionCircuitTransport({chrome,onReset=()=>{}}) {
  let active=null, actor=null, status=null, epoch=0, disposed=false;
  async function send(message) {
    const reply=await chrome.runtime.sendMessage(message);
    if(!reply?.ok)throw Object.assign(new Error(reply?.error||'Nabu could not complete this request.'),{status:reply?.status||0});
    return reply.data;
  }
  async function refresh() {
    const generation=++epoch;
    active=null;actor=null;status=null;
    const connection=(await chrome.storage.local.get('connection')).connection;
    if(disposed||generation!==epoch)return null;
    if(!connection?.accountId){onReset('connection-unavailable');return null;}
    try {
      const result=await send({type:'server-request',path:'status',method:'GET',expectedAccount:connection.accountId,expectedConnection:identity(connection)});
      const current=(await chrome.storage.local.get('connection')).connection;
      if(disposed||generation!==epoch||identity(current)!==identity(connection))throw stale();
      if(result.accountId!==connection.accountId)throw stale();
      active=connection;actor={userId:result.accountId,tenantId:null};status=result;
      onReset('connection-verified');
      return {...result};
    } catch(error) {
      if(generation===epoch){active=null;actor=null;status=null;onReset('connection-unavailable');}
      throw error;
    }
  }
  function invalidate(reason){epoch++;active=null;actor=null;status=null;onReset(reason);}
  async function controlled({path,method='GET',body,signal,actor:expected}) {
    if(signal?.aborted)throw abort();
    if(disposed||!actor||expected?.userId!==actor.userId||expected?.tenantId!=null)throw stale();
    if(typeof path!=='string'||!(path.startsWith('circuit/')||path==='translate'))throw Error('Unsupported Circuit path.');
    const owner={...actor}, generation=epoch, connection=active;
    const current=(await chrome.storage.local.get('connection')).connection;
    if(generation!==epoch||identity(current)!==identity(connection)){invalidate('connection-changed');throw stale();}
    let result;
    try{result=await send({type:'server-request',path,method,body,expectedAccount:owner.userId,expectedConnection:identity(connection)});}
    catch(error){if(generation===epoch&&[401,403].includes(error.status))invalidate('authorization-lost');throw error;}
    const after=(await chrome.storage.local.get('connection')).connection;
    if(signal?.aborted)throw abort();
    if(disposed||generation!==epoch||identity(after)!==identity(connection)||owner.userId!==actor?.userId){if(!disposed&&generation===epoch)invalidate('connection-changed');throw stale();}
    return result;
  }
  const transport=request=>{
    if(typeof request.path!=='string'||!request.path.startsWith('/')||request.path.startsWith('//'))return Promise.reject(Error('Unsupported Circuit path.'));
    return controlled({...request,path:'circuit'+request.path});
  };
  const changed=(changes,area)=>{
    if(area!=='local'||!changes.connection||disposed)return;
    invalidate('connection-changed');
    void refresh().catch(()=>{});
  };
  const permissionRemoved=()=>{if(!disposed)invalidate('permission-removed');};
  chrome.permissions?.onRemoved?.addListener(permissionRemoved);
  chrome.storage.onChanged.addListener(changed);
  return {transport,lookup:body=>controlled({path:'translate',method:'POST',body,actor}),refresh,getActor:()=>actor?{...actor}:null,getStatus:()=>status?{...status}:null,
    dispose(){disposed=true;epoch++;active=null;actor=null;status=null;chrome.storage.onChanged.removeListener?.(changed);chrome.permissions?.onRemoved?.removeListener?.(permissionRemoved);}};
}
