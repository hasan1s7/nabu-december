import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {accountSession} from '../public/nabu-auth-contract.js';
import {backend,page,document,until} from './lexa-fixture.mjs';

// Run the actual main-app transport and connection functions with controlled
// network ordering; the visual shell is not needed to reproduce this race.
const source=readFileSync(new URL('../public/nabu-app.js',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('async function api('),source.indexOf('async function refreshExchange('));
function harness(){
 const c={accountEpoch:0,backendCheckSequence:0,state:{user:{id:'alice'},csrf:'alice-csrf'},accountSession,
  L:{apiURL:path=>path},location:{href:'http://nabu.test/',hostname:'nabu.test'},Palette:{isPagesHost:()=>false},
  DB:{isCloud:()=>true,lastAccount:async()=>null},explore:{configure:async()=>{},sync(){}},intents:{configure:async()=>{}},render(){},expires:0};
 c.expireAccount=()=>{c.expires++;c.accountEpoch++;c.state.user=null;};
 c.activateAccount=async(user,csrf)=>{c.accountEpoch++;c.state.user=user;c.state.csrf=csrf;};
 vm.createContext(c);vm.runInContext(functions,c);return c;
}
const response=(value,status=200)=>({ok:status===200,status,json:async()=>value});

test('late unauthorized response cannot sign out the account selected after dispatch',async()=>{
 const c=harness();let resolve;c.timeoutFetch=()=>new Promise(r=>resolve=r);
 const pending=c.api('friends');c.accountEpoch++;c.state.user={id:'bob'};c.state.csrf='bob-csrf';
 resolve(response({detail:'expired'},401));await assert.rejects(pending,e=>e.code==='NABU_STALE_ACCOUNT');
 assert.equal(c.expires,0);assert.equal(c.state.user.id,'bob');
});
test('incorrect sign-in password does not invalidate an already authenticated account',async()=>{
 const c=harness();c.timeoutFetch=async()=>response({detail:'incorrect password'},401);
 await assert.rejects(c.api('login',{method:'POST',body:{handle:'alice',password:'wrong'}}));
 assert.equal(c.expires,0);assert.equal(c.state.user.id,'alice');
});
test('out-of-order backend session checks cannot replace a newer account',async()=>{
 const c=harness();let resolveOld;let checks=0;
 c.timeoutFetch=async path=>path==='config'?response({service:'nabu',librarySync:true}):++checks===1?await new Promise(r=>resolveOld=r):response({user:{id:'bob'},csrf:'bob-csrf'});
 const old=c.checkBackend();await new Promise(r=>setImmediate(r));
 await c.checkBackend();resolveOld(response({user:null,csrf:''}));await old;
 assert.equal(c.state.user.id,'bob');assert.equal(c.expires,0);
});
test('an invalid session document is a connection failure, not proof of logout',async()=>{
 const c=harness();c.timeoutFetch=async path=>response(path==='config'?{service:'nabu',librarySync:true}:{});
 await c.checkBackend();assert.equal(c.state.user.id,'alice');assert.equal(c.expires,0);
 assert.match(c.state.libraryError,/Offline/);
});
test('late speech authentication errors cannot sign out a newer account',async()=>{
 const c=harness();Object.assign(c,{AbortController,DOMException,setTimeout,clearTimeout});
 const body=source.slice(source.indexOf('async function requestSpeech('),source.indexOf('async function speak('));
 vm.runInContext(body,c);let release;c.networkFetch=()=>new Promise(r=>release=r);
 const pending=c.requestSpeech({text:'private source'},new AbortController().signal);
 c.accountEpoch++;c.state.user={id:'bob'};release(response({detail:'expired'},401));
 await assert.rejects(pending,/account changed/);assert.equal(c.expires,0);assert.equal(c.state.user.id,'bob');
});
test('Lexa reconnects on return after a startup network failure without clearing the saved draft',async()=>{
 const api=backend([document('fr')]),base=api.fetch;let offline=true;
 api.fetch=async(...args)=>{if(offline)throw Error('offline');return base(...args);};
 const ui=await page(api);try{
  assert.equal(ui.w.NabuLexa.client.session.user,null);offline=false;
  ui.w.dispatchEvent(new ui.w.Event('online'));
  await until(()=>ui.w.NabuLexa.client.session.user?.id&&ui.w.NabuLexa.snapshot().texts.length===1);
  assert.equal(ui.w.NabuLexa.source().text,api.state.texts[0].text);assert.equal(ui.w.NabuLexa.snapshot().texts[0].text,api.state.texts[0].text);
  assert.deepEqual(ui.errors,[]);
 }finally{ui.close();}
});
