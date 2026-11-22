/** Shared account-scoped Circuit commands for the web and extension.
 * Transport owns authentication. This adapter owns cancellation, stale-response
 * rejection and idempotent retries. Private request bodies live in memory only.
 */
export function createCircuitClient({transport, getActor, onReset = () => {}}) {
  if (typeof transport !== 'function' || typeof getActor !== 'function') throw Error('A transport and current actor are required.');
  const clone = value => structuredClone(value);
  const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  const id = () => globalThis.crypto.randomUUID();
  const normal = value => value?.userId ? {userId:value.userId,tenantId:value.tenantId ?? null} : null;
  const failure = (message, code, status=0) => Object.assign(new Error(message), {code,status});
  let actor=normal(getActor()), epoch=0, sessionId=id(), disposed=false;
  const controllers=new Set(), pending=new Map(), running=new Map(), listeners=new Set();
  function reset(reason='account-changed') {
    epoch++; actor=normal(getActor()); sessionId=id();
    for(const controller of controllers) controller.abort();
    controllers.clear();pending.clear();running.clear();
    onReset(reason);
    for(const listener of listeners) listener(reason);
  }
  function check() {
    if(disposed) throw failure('This view has closed.','CIRCUIT_CLOSED');
    if(stable(normal(getActor()))!==stable(actor)) reset('account-changed');
    return actor;
  }
  async function request(path, method='GET', body) {
    const owner=check();
    if(!owner) throw failure('Sign in to open your private learning space.','CIRCUIT_AUTH_REQUIRED',401);
    const generation=epoch, captured=clone(owner), controller=new AbortController();
    controllers.add(controller);
    try {
      const result=await transport({path,method,body:body===undefined?undefined:clone(body),signal:controller.signal,actor:captured});
      check();
      if(generation!==epoch || controller.signal.aborted) throw failure('Your account changed. The previous response was discarded.','CIRCUIT_STALE');
      return result;
    } catch(error) {
      check();
      if(generation!==epoch || controller.signal.aborted) throw failure('Your account changed. The previous response was discarded.','CIRCUIT_STALE');
      throw error;
    } finally {controllers.delete(controller);}
  }
  function scoped(body) {const owner=check();return owner?.tenantId?{...body,tenantId:owner.tenantId}:body;}
  function query(path, fields={}) {
    const owner=check(), values={...fields,...(owner?.tenantId?{tenantId:owner.tenantId}:{})};
    const params=new URLSearchParams();
    for(const [key,value] of Object.entries(values)) if(value!==undefined && value!==null)params.set(key,String(value));
    return path+(params.size?'?'+params:'');
  }
  function command(path, body, key=path+':'+stable(body), method='POST') {
    check();
    if(running.has(key))return running.get(key);
    // A lost acknowledgement retains the exact original command, including
    // an answer. Changed text must not silently replace an uncertain write.
    if(!pending.has(key))pending.set(key,{...clone(body),requestId:body.requestId||id()});
    const original=pending.get(key), generation=epoch;
    const task=request(path,method,original).then(result=>{
      if(generation===epoch)pending.delete(key);
      return result;
    }).catch(error=>{
      // A definite validation/auth/conflict rejection did not commit this
      // command. Let the learner correct it; retain ambiguous timeouts/5xx.
      if(generation===epoch && error.status>=400 && error.status<500 && error.status!==408) pending.delete(key);
      throw error;
    }).finally(()=>{if(generation===epoch)running.delete(key);});
    running.set(key,task);
    return task;
  }
  const snapshotBody = body => scoped({sessionId,...body});
  const lifecycle = (item, context) => ({expectedRevision:item.revision,context:context||{requested:!!item.requested}});
  const practiceBody = item => ({expectedRevision:item.revision});
  const api = {
    state:()=>{check();return {actor:actor?clone(actor):null,sessionId,epoch,pending:pending.size};},
    subscribeReset:listener=>{listeners.add(listener);return()=>listeners.delete(listener);},
    reset,
    dispose:()=>{if(disposed)return;disposed=true;reset('closed');listeners.clear();},
    catalogue:()=>request('/catalogue'),
    saved:(options={})=>request(query('/saved',options)),
    preferences:()=>request(query('/preferences')),
    workspace:()=>request(query('/workspace')),
    setWorkspace:body=>command('/workspace',scoped(body),undefined,'PUT'),
    goal:body=>command('/goal',scoped(body)),
    setPreferences:body=>request('/preferences','PUT',scoped(body)),
    snapshot:body=>request('/snapshot','POST',snapshotBody(body)),
    intake:body=>command('/intake',scoped(body)),
    analysis:body=>request('/sources/analysis','POST',snapshotBody(body)),
    revise:body=>command('/sources/revise',scoped(body)),
    bridge:body=>command('/sources/bridge',scoped(body)),
    exposure:body=>command('/sources/exposure',scoped(body)),
    feedback:body=>command('/feedback',scoped(body)),
    keep:body=>command('/keep',scoped(body)),
    prepare:body=>command('/prepare',snapshotBody(body)),
    evaluate:(item,context)=>command('/interventions/'+encodeURIComponent(item.id)+'/evaluate',lifecycle(item,context)),
    deliver:(item,context)=>command('/interventions/'+encodeURIComponent(item.id)+'/deliver',lifecycle(item,context)),
    cancel:(item,reason='learner-cancelled')=>command('/interventions/'+encodeURIComponent(item.id)+'/cancel',{...lifecycle(item),reason}),
    replay:decisionId=>request('/decisions/'+encodeURIComponent(decisionId)+'/replay','POST',{}),
    task:taskRef=>request('/tasks/'+encodeURIComponent(taskRef.id)+'?version='+taskRef.version),
    start:body=>command('/practice/start',snapshotBody(body),'/practice/start:'+stable(scoped({contentId:body.contentId,taskRef:body.taskRef,readOnly:body.readOnly===true}))),
    getAttempt:attemptId=>request('/practice/'+encodeURIComponent(attemptId)),
    reveal:(item,supportId)=>command('/practice/'+encodeURIComponent(item.id)+'/support',{...practiceBody(item),supportId}),
    playback:(item,event)=>command('/practice/'+encodeURIComponent(item.id)+'/playback',{...practiceBody(item),...event}),
    answer:(item,response)=>command('/practice/'+encodeURIComponent(item.id)+'/answer',{...practiceBody(item),response},'answer:'+item.id),
    cancelPractice:item=>command('/practice/'+encodeURIComponent(item.id)+'/cancel',practiceBody(item)),
  };
  api.cancelAttempt=api.cancelPractice;
  return api;
}
