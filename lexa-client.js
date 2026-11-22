/** Durable browser command transport. Guest data is never uploaded on login. */
import {inspectSnapshot,mergeCanonical} from './lexa-core.js';
import {accountInput,accountSession} from './nabu-auth-contract.js';
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>JSON.stringify(x,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
const userState=value=>{const state=clone(value);for(const text of state.texts)delete text._nabu;return canonical(state);};
const error=(message,status=0,code='LEXA_REQUEST_FAILED')=>Object.assign(new Error(message),{status,code});
const messages={401:'Sign in again to continue.',403:'This action is no longer authorized. Refresh your connection.',404:'This record is unavailable in this account.',409:'This record changed. Export local edits and reload before continuing.',413:'This content exceeds the server limit.',422:'The submitted content is invalid. Your original is preserved.',429:'The service limit was reached. Existing work can still be inspected or cancelled.',503:'The service is unavailable. An accepted command may still have completed; retry the same command.'};
export class LexaClient {
  constructor({fetcher=(...args)=>globalThis.fetch(...args),storage,uuid=()=>globalThis.crypto.randomUUID(),onAccountChanged=()=>{},onStatus=()=>{},onCanonical=()=>{}}={}){
    if(storage===undefined){
      try{storage=globalThis.localStorage;}
      catch{const unavailable=()=>{throw error('Browser storage is unavailable. Export current work.',0,'LEXA_STORAGE');};storage={getItem:unavailable,setItem:unavailable,removeItem:unavailable};}
    }
    Object.assign(this,{fetcher,storage,uuid,onAccountChanged,onStatus,onCanonical});this.session={user:null,csrf:''};this.epoch=0;this.sessionCheck=0;this.revision=0;this.running=null;this.desired=null;this.paused=false;this.controllers=new Set();
  }
  key(suffix){if(!this.session.user?.id)throw error('Sign in to synchronize.',401);return 'nabu-lexa:account:'+this.session.user.id+':'+suffix;}
  accountInput(input,mode){return accountInput(input,mode);}
  stateResult(value,pending=null){
    const invalid=()=>{throw error('The server returned an invalid state receipt. Your draft and pending command were kept; retry the same command.',503,'LEXA_INVALID_RECEIPT');};
    if(!value||value.schemaVersion!==1||!Number.isSafeInteger(value.revision)||value.revision<0)invalid();
    let checked;try{checked=inspectSnapshot(value.state);}catch{invalid();}
    if(new Set(checked.texts.map(t=>t.id)).size!==checked.texts.length)invalid();
    if(pending){
      if(value.revision!==pending.expectedRevision+1||checked.texts.length!==pending.state.texts.length)invalid();
      const expected=clone(pending.state),received=clone(checked);
      for(let i=0;i<expected.texts.length;i++){
        const t=expected.texts[i],remote=received.texts[i];if(remote.id!==t.id||remote.text!==t.text)invalid();
        const correction=remote._nabu?.correction;
        if(correction?.historicalDataPreserved===true&&correction?.activeSourceBoundDataReset===true)
          for(const field of ['gloss','status','lines','notes','lt','qa','gl','ll','tl','lexicalFacts'])if(Object.hasOwn(t,field))t[field]={};
        if(correction?.historicalDataPreserved===true&&correction?.activePositionReset===true&&expected.positions&&typeof expected.positions==='object')delete expected.positions[t.id];
        delete t._nabu;delete remote._nabu;
      }
      if(canonical(expected)!==canonical(received))invalid();
    }
    return {...value,state:checked};
  }
  persist(key,value){try{this.storage.setItem(key,JSON.stringify(value));}catch{throw error('Browser storage is full or unavailable. Export your work before continuing.',0,'LEXA_STORAGE');}}
  read(key){try{return JSON.parse(this.storage.getItem(key)||'null');}catch{throw error('A saved pending command could not be read. Export the browser data before resetting it.',0,'LEXA_STORAGE');}}
  setSession(value){const changed=value.user?.id!==this.session.user?.id||value.csrf!==this.session.csrf; if(changed){const prior=this.session;this.epoch++;for(const c of this.controllers)c.abort();this.controllers.clear();this.desired=null;this.running=null;this.paused=false;this.session=value;this.onAccountChanged(value,prior);}else this.session=value;}
  async refreshSession(){const sequence=++this.sessionCheck,epoch=this.epoch;const res=await this.fetcher('/api/session',{credentials:'same-origin',cache:'no-store'});if(!res.ok)throw error('The account could not be checked.',res.status);const value=accountSession(await res.json());if(sequence===this.sessionCheck&&epoch===this.epoch)this.setSession(value);return this.session;}
  async confirm(expected,epoch){if(epoch!==this.epoch)throw error('Your account changed. The old result was discarded.',409,'LEXA_STALE');const res=await this.fetcher('/api/session',{credentials:'same-origin',cache:'no-store'});if(!res.ok)throw error('The account could not be checked.',res.status);const actual=accountSession(await res.json());if(epoch!==this.epoch)throw error('Your account changed.',409,'LEXA_STALE');if(actual.user?.id!==expected.user.id||actual.csrf!==expected.csrf){this.setSession(actual);throw error('Your account changed. The old result was discarded.',409,'LEXA_STALE');}}
  async request(path,{method='GET',body,guard}={}){
    if(!/^\/api\/(lexa|circuit|research)(?:\/|\?|$)/.test(path)||path.includes('..'))throw error('Invalid request route.',422);
    if(!this.session.user?.id||!this.session.csrf)throw error('Sign in to use the connected service.',401);
    const expected=clone(this.session),epoch=this.epoch;await this.confirm(expected,epoch);if(guard)guard();const controller=new AbortController();this.controllers.add(controller);
    try{const res=await this.fetcher(path,{method,signal:controller.signal,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','X-Nabu-Account':expected.user.id,...(method!=='GET'?{'X-CSRF-Token':expected.csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});let data;try{data=await res.json();}catch{throw error('The response could not be read. Retry the same command.',503);}await this.confirm(expected,epoch);if(guard)guard();if(!res.ok)throw error(messages[res.status]||'The action could not be completed.',res.status);return data;}finally{this.controllers.delete(controller);}
  }
  async command(path,body,method='POST',validate=null,guard=null){
    const epoch=this.epoch,key=this.key('commands'),pending=this.read(key)||{},logical=method+' '+path+' '+JSON.stringify(body);let saved=pending[logical];
    if(!saved){if(Object.keys(pending).length>=64)throw error('Too many unresolved commands. Reconcile existing work first.',429);saved={...clone(body),requestId:body.requestId||this.uuid()};pending[logical]=saved;this.persist(key,pending);}
    let result;try{result=await this.request(path,{method,body:saved,guard});if(validate)result=validate(result);}catch(e){if(epoch===this.epoch&&e.status>=400&&e.status<500){const now=this.read(key)||{};delete now[logical];this.persist(key,now);}throw e;}
    if(epoch!==this.epoch)throw error('Your account changed.',409,'LEXA_STALE');const now=this.read(key)||{};delete now[logical];this.persist(key,now);return result;
  }
  reconcileReceipt(path,body,method='POST'){const key=this.key('commands'),pending=this.read(key)||{};delete pending[method+' '+path+' '+JSON.stringify(body)];this.persist(key,pending);}
  async load(){const result=this.stateResult(await this.request('/api/lexa/state'));this.revision=result.revision;return result;}
  async importSnapshot(snapshot){
    const key=this.key('pending-import'),epoch=this.epoch,checked=inspectSnapshot(snapshot);let pending=this.read(key);
    if(pending&&JSON.stringify(pending.snapshot)!==JSON.stringify(checked))throw error('A previous import needs reconciliation. Retry that import before choosing another.',409);
    if(!pending){pending={requestId:this.uuid(),expectedRevision:this.revision,snapshot:checked,confirmImport:true};this.persist(key,pending);}
    let result;try{result=await this.command('/api/lexa/import',pending,'POST',value=>{
      const result=this.stateResult(value),receipt=result.importReceipt;
      if(!receipt||typeof receipt.id!=='string'||!Array.isArray(receipt.mapping)||receipt.mapping.length!==checked.texts.length||typeof result.alreadyImported!=='boolean')throw error('The import receipt could not be verified. Your original and pending import were kept.',503,'LEXA_INVALID_RECEIPT');
      return result;
    });}catch(e){
      if(epoch===this.epoch&&[400,404,409,413,422].includes(e.status)){
        this.persist(this.key('rejected-import'),{pending,error:e.message});this.storage.removeItem(key);
      }
      throw e;
    }
    if(epoch!==this.epoch)throw error('Your account changed.',409,'LEXA_STALE');
    this.revision=result.revision;this.storage.removeItem(key);return result;
  }
  saveSnapshot(state){if(!this.session.user)return Promise.reject(error('Sign in to synchronize.',401));this.desired=inspectSnapshot(state);this.persist(this.key('draft'),this.desired);if(this.paused)return Promise.reject(error('Synchronization is paused. Export local edits and reload, or retry the pending command.',409));if(this.running)return this.running;return this.pump();}
  async pump(){const epoch=this.epoch,key=this.key('pending-state'),draftKey=this.key('draft');
    const run=async()=>{
      let acknowledged=false;
      while(epoch===this.epoch){
        let pending=this.read(key);
        if(pending&&!this.desired){
          // A restart loses the in-memory queue, not the newer durable draft.
          // Replay the exact old command first, then save any newer user edits.
          const draft=this.read(draftKey);
          if(draft){const checked=inspectSnapshot(draft);if(userState(checked)!==userState(pending.state))this.desired=checked;}
        }
        if(!pending){
          if(!this.desired)break;
          pending={requestId:this.uuid(),expectedRevision:this.revision,state:clone(this.desired)};
          this.persist(key,pending);this.desired=null;
        }
        this.onStatus('saving');
        const result=this.stateResult(await this.request('/api/lexa/state',{method:'POST',body:pending}),pending);
        if(epoch!==this.epoch)throw error('Your account changed.',409,'LEXA_STALE');
        if(result.revision<this.revision)throw error('The original save was accepted, but this account has newer changes. Export your local draft and reload the account before continuing.',409,'LEXA_REVISION_ADVANCED');
        if(this.desired)this.desired=mergeCanonical(this.desired,pending.state,result.state);
        this.persist(draftKey,this.desired||result.state);
        this.onCanonical(result,pending.state);this.revision=result.revision;
        if(this.desired){
          // Replace the old outbox entry atomically. There is never an interval
          // with a newer durable draft but no pending command after an ACK.
          this.persist(key,{requestId:this.uuid(),expectedRevision:this.revision,state:clone(this.desired)});
          this.desired=null;
        }else this.storage.removeItem(key);
        acknowledged=true;
      }
      if(acknowledged&&epoch===this.epoch)this.onStatus('saved');
      return this.revision;
    };
    const promise=run().catch(e=>{if(epoch===this.epoch){this.paused=true;this.onStatus(e.message);}throw e;}).finally(()=>{if(epoch===this.epoch)this.running=null;});this.running=promise;return promise;
  }
  retry(){this.paused=false;return this.running||this.pump();}
  async discardAndReload(){if(this.running)throw error('Wait for the pending save to finish before reloading.',409);const key=this.key('pending-state');this.persist(this.key('recovery'),{pending:this.read(key),draft:this.read(this.key('draft'))});this.storage.removeItem(key);this.desired=null;this.paused=false;return this.load();}
  hasPending(){return !!this.running||!!this.desired||!!this.read(this.key('pending-state'));}
}
