import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../public/nabu-core.js';
import {backend,page,document,until,samples} from './lexa-fixture.mjs';

for(const [code,name] of LANGUAGES)test(`reader ${code}: exact selection, explicit help, manual marks, save and workspace return`,async()=>{
  const api=backend([document(code)]),ui=await page(api);try{
    assert.deepEqual(Object.keys(samples).sort(),LANGUAGES.map(x=>x[0]).sort());assert.ok(ui.w.document.querySelectorAll('#sheet .t').length>1);assert.equal(api.jobs.size,0);
    const first=ui.click('#sheet .t'),text=first.textContent,start=api.state.texts[0].text.indexOf(text);await new Promise(r=>setTimeout(r,10));assert.equal(api.jobs.size,0);
    ui.click('[data-nabu="term"]');await until(()=>api.jobs.size===1&&Object.values(ui.w.NabuLexa.source().gloss).some(x=>x._nabu),'generated saved');
    assert.ok(ui.w.document.querySelector('#card').textContent.includes('help-'+start+'-en'));assert.equal([...api.jobs.values()][0].sourceRef.language,code);
    ui.click('[data-act="status"][data-v="2"]');await ui.w.NabuLexa.flush();assert.equal(Object.values(api.state.texts[0].status).filter(x=>x===2).length,1);assert.match(ui.w.document.querySelector('#prog').textContent,/marked Known/);
    ui.click('[data-nabu="keep"]');await until(()=>api.requests.some(x=>x.path==='/api/circuit/keep'),'saved source');
    const intake=api.requests.find(x=>x.path==='/api/circuit/intake');assert.equal(intake.body.text,api.state.texts[0].text);assert.equal(intake.body.text.slice(intake.body.selectionStart,intake.body.selectionEnd),text);
    ui.click('[data-nabu="practice"]');await until(()=>api.workspace.workspace.space==='practice','workspace navigation');assert.equal(api.workspace.workspace.sourceRef.language,code);assert.equal(api.workspace.workspace.productMode,null);assert.ok(api.requests.some(x=>x.path==='/api/lexa/exposures'));assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
});
test('repeated occurrence gets distinct help; interface language does not move output caches',async()=>{
  const api=backend([document('en',0,{text:'read read'})]),ui=await page(api);try{
    ui.click('#sheet .t');ui.click('[data-nabu="term"]');await until(()=>Object.keys(ui.w.NabuLexa.source().gloss).length===1);
    const terms=ui.w.document.querySelectorAll('#sheet .t');terms[1].click();assert.ok(!ui.w.document.querySelector('#card').textContent.includes('help-0-en'));ui.click('[data-nabu="term"]');await until(()=>Object.keys(ui.w.NabuLexa.source().gloss).length===2);assert.match(ui.w.document.querySelector('#card').textContent,/help-5-en/);
    ui.click('#gear');const sys=ui.w.document.querySelector('#set-sys');sys.value='de';sys.dispatchEvent(new ui.w.Event('change',{bubbles:true}));await ui.w.NabuLexa.flush();assert.equal(Object.keys(ui.w.NabuLexa.source().gloss).length,2);assert.equal(ui.w.NabuLexa.snapshot().explanationLanguage,'en');
  }finally{ui.close();}
});
test('pending completion cannot attach to a newly opened text',async()=>{
  const api=backend([document('fr',0),document('de',1)]);let finish;api.delayRun=new Promise(r=>finish=r);const ui=await page(api);try{
    const request=ui.w.NabuLexa.generate('term-cards',[{start:0,end:2}]);await until(()=>[...api.jobs.values()].some(x=>x.status==='running'));
    ui.click('[data-act="library"]');ui.click('[data-open="text-1"]');finish();await assert.rejects(request,/previous view|revision/);assert.equal(ui.w.NabuLexa.source().id,'text-1');assert.equal(Object.keys(ui.w.NabuLexa.source().gloss).length,0);
  }finally{finish();ui.close();}
});
test('account changes clear open history and imported preview dialogs immediately',async()=>{
  const api=backend(),ui=await page(api);try{
    ui.click('[data-nabu="history"]');await until(()=>ui.w.document.querySelector('#nabu-dialog').textContent.includes('old-source-secret'));
    api.session.user={id:'account-b',handle:'bob'};api.session.csrf='csrf-b';await ui.w.NabuLexa.client.refreshSession();assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,true);assert.ok(!ui.w.document.body.textContent.includes('old-source-secret'));assert.equal(ui.w.NabuLexa.snapshot().texts.length,0);
  }finally{ui.close();}
});
test('logout uses the real JSON mutation contract even when sync is paused',async()=>{
  const api=backend(),ui=await page(api);try{
    ui.w.NabuLexa.client.paused=true;ui.click('[data-nabu="account"]');ui.click('[data-nabu="logout"]');await until(()=>api.session.user===null);await until(()=>ui.w.NabuLexa.client.session.user===null);assert.equal(api.requests.find(x=>x.path==='/api/logout').body.constructor,Object);
    assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,true);
  }finally{ui.close();}
});
test('source correction preserves historical marks and resets the corrected active source',async()=>{
  const api=backend([document('fr',0,{status:{je:2},notes:{je:'private note'}})]),ui=await page(api);try{
    ui.click('[data-act="edit-text"]');ui.w.document.querySelector('#edit-text').value='Je lis un nouveau texte.';ui.click('[data-act="edit-save"]');await until(()=>api.state.texts[0].text==='Je lis un nouveau texte.');await until(()=>ui.w.NabuLexa.source()._nabu.correction);
    assert.equal(Object.keys(ui.w.NabuLexa.source().status).length,0);assert.ok([...api.histories.values()].flat().some(t=>t.status.je===2&&t.notes.je==='private note'));assert.ok(ui.w.localStorage.getItem('nabu-lexa:account:account-a:source-recovery').includes('private note'));
  }finally{ui.close();}
});
test('unsupported guest snapshot cannot be overwritten by a new edit',async()=>{
  const raw='{"v":99,"texts":[{"id":"future","text":"DO NOT LOSE"}]}',api=backend([],{guest:true}),ui=await page(api,{local:{'nabu-lexa:guest-v1':raw}});try{
    ui.click('[data-act="add"]');ui.w.document.querySelector('#paste-text').value='new draft';ui.w.document.querySelector('#new-lang').value='English';ui.click('[data-act="use-text"]');assert.equal(ui.w.localStorage.getItem('nabu-lexa:guest-v1'),raw);assert.match(ui.w.document.querySelector('#nabu-bar').textContent,/snapshot is preserved/);
  }finally{ui.close();}
});
test('untrusted guest presentation fields cannot create forged elements or unsafe media links',async()=>{
  const text=document('en',0,{text:'read',size:'1"><a id="forged">x</a>',status:{read:'1"><b id="forged-status">x</b>'},audio:'javascript:alert(1)//youtube.com/watch?v=abcdefghijk'}),api=backend([],{guest:true}),ui=await page(api,{local:{'nabu-lexa:guest-v1':{v:3,view:text.id,texts:[text]}}});try{
    ui.click('#gear');assert.equal(ui.w.document.querySelector('#forged'),null);assert.equal(ui.w.document.querySelector('#forged-status'),null);assert.equal(ui.w.document.querySelector('a[href^="javascript:"]'),null);assert.equal(ui.w.document.querySelector('iframe'),null);assert.equal(ui.w.NabuLexa.source().added,0);
  }finally{ui.close();}
});
test('unavailable provider leaves source editing and manual organization usable without network generation',async()=>{
  const api=backend([document('ko')],{available:false}),ui=await page(api,{narrow:true});try{ui.click('#sheet .t');assert.equal(ui.w.document.querySelector('[data-nabu="term"]').disabled,true);ui.click('[data-act="status"][data-v="1"]');await ui.w.NabuLexa.flush();assert.equal(api.jobs.size,0);assert.ok(Object.values(api.state.texts[0].status).includes(1));assert.equal(ui.w.document.querySelector('#sheet').dir,'ltr');}finally{ui.close();}
});
test('legacy annotations remain visibly unverified with explicit help generation in a new output language',async()=>{
  const api=backend([document('en',0,{text:'read',gloss:{read:{v:10,m:'old English',p:[],d:[]}}})]),ui=await page(api);try{
    ui.click('#sheet .t');assert.match(ui.w.document.querySelector('#card').textContent,/explanation language have not been verified/);const output=ui.w.document.querySelector('#nabu-output');output.value='de';output.dispatchEvent(new ui.w.Event('change',{bubbles:true}));assert.match(ui.w.document.querySelector('[data-nabu="term"]').textContent,/German/);assert.equal(api.jobs.size,0);
    ui.click('[data-nabu="term"]');await until(()=>[...api.jobs.values()].some(j=>j.status==='completed'));await until(()=>ui.w.document.querySelector('#card').textContent.includes('help-0-de'));assert.equal(ui.w.NabuLexa.source().gloss.read.m,'old English');
  }finally{ui.close();}
});
test('a denied storage getter keeps the reader and account export controls available',async()=>{
  const api=backend([],{guest:true}),ui=await page(api,{beforeEval(w){Object.defineProperty(w,'localStorage',{configurable:true,get(){throw Error('Storage disabled');}});}});try{assert.ok(ui.w.NabuLexa);assert.ok(ui.w.document.querySelector('#main'));ui.click('[data-nabu="account"]');assert.ok(ui.w.document.querySelector('[data-nabu="export-local"]'));assert.deepEqual(ui.errors,[]);}finally{ui.close();}
});
test('currently displayed help is renewed before a practice handoff after a long idle period',async()=>{
  const api=backend([document('en',0,{text:'read',gloss:{read:{v:10,m:'help',d:[],p:[]}}})]),ui=await page(api);try{
    ui.click('#sheet .t');await until(()=>api.requests.some(x=>x.path==='/api/lexa/exposures'));await new Promise(r=>setTimeout(r,10));const before=api.requests.filter(x=>x.path==='/api/lexa/exposures').length;
    const now=ui.w.Date.now();ui.w.Date.now=()=>now+31*60*1000;ui.click('[data-nabu="practice"]');await until(()=>api.workspace.workspace.space==='practice');assert.ok(api.requests.filter(x=>x.path==='/api/lexa/exposures').length>before);
  }finally{ui.close();}
});
test('failed help receipts recover at the latest document revision without being moved to another source',async()=>{
  const api=backend([document('en',0,{text:'read',gloss:{read:{v:10,m:'help',d:[],p:[]}}})]);api.failExposure=true;const ui=await page(api);try{
    ui.click('#sheet .t');await until(()=>ui.w.document.querySelector('#nabu-source').textContent.includes('receipt unresolved'));ui.click('[data-act="status"][data-v="1"]');await ui.w.NabuLexa.flush();const revision=api.state.texts[0]._nabu.revision;api.failExposure=false;ui.click('[data-nabu="practice"]');await until(()=>api.workspace.workspace.space==='practice');const attempts=api.requests.filter(x=>x.path==='/api/lexa/exposures');assert.ok(attempts.at(-1).body.expectedRevision>=revision);assert.equal(attempts.at(-1).body.documentId,attempts[0].body.documentId);
  }finally{ui.close();}
});
test('account dialog traps keyboard focus and Escape restores the opener',async()=>{
  const ui=await page(backend());try{ui.click('[data-nabu="account"]');const close=ui.w.document.querySelector('[data-nabu="close"]');close.focus();close.dispatchEvent(new ui.w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));assert.equal(ui.w.document.activeElement.dataset.nabu,'logout');ui.w.document.activeElement.dispatchEvent(new ui.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,true);assert.equal(ui.w.document.activeElement.dataset.nabu,'account');}finally{ui.close();}
});
test('an interrupted generation receipt is recovered on reload without dispatching another job',async()=>{
  const api=backend(),first=await page(api);let saved;try{first.click('#sheet .t');first.click('[data-nabu="term"]');await until(()=>Object.keys(first.w.NabuLexa.source().gloss).length);saved=first.w.localStorage.getItem('nabu-lexa:account:account-a:last-job');}finally{first.close();}
  const count=api.jobs.size,runCount=api.requests.filter(x=>x.path.endsWith('/run')).length,second=await page(api,{local:{'nabu-lexa:account:account-a:last-job':saved}});try{assert.ok(second.w.document.querySelector('[data-nabu="job"]'));assert.equal(api.jobs.size,count);assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,runCount);}finally{second.close();}
});
test('accepted create with lost acknowledgement reuses exact UUID, opaque item IDs and payload',async()=>{
  const api=backend(),base=api.fetch;let lost=true;api.fetch=async(path,opts)=>{const result=await base(path,opts);if(path==='/api/lexa/jobs'&&lost){lost=false;throw Error('Lost acknowledgement');}return result;};const ui=await page(api);try{
    await assert.rejects(ui.w.NabuLexa.generate('term-cards',[{start:0,end:2}]),/Lost acknowledgement/);assert.equal(api.jobs.size,1);assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,0);
    await assert.rejects(ui.w.NabuLexa.generate('term-cards',[{start:3,end:12}]),/earlier generation request/);assert.equal(api.jobs.size,1);
    await ui.w.NabuLexa.generate('term-cards',[{start:0,end:2}]);const creates=api.requests.filter(x=>x.path==='/api/lexa/jobs');assert.equal(creates.length,2);assert.deepEqual(creates[0].body,creates[1].body);assert.equal(api.jobs.size,1);assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,1);assert.equal(Object.keys(ui.w.NabuLexa.source().gloss).length,1);
  }finally{ui.close();}
});
test('reload preserves unknown create receipt and requires explicit reconcile, queued run and exact result application',async()=>{
  const api=backend(),base=api.fetch;let lost=true;api.fetch=async(path,opts)=>{const result=await base(path,opts);if(path==='/api/lexa/jobs'&&lost){lost=false;throw Error('Lost acknowledgement');}return result;};const first=await page(api);const local={};
  try{await assert.rejects(first.w.NabuLexa.generate('term-cards',[{start:0,end:2}]));for(let i=0;i<first.w.localStorage.length;i++){const key=first.w.localStorage.key(i);local[key]=first.w.localStorage.getItem(key);}}finally{first.close();}
  const second=await page(api,{local});try{
    assert.equal(api.jobs.size,1);assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,0);second.click('[data-nabu="account"]');second.click('[data-nabu="reconcile-generation"]');await until(()=>second.w.document.querySelector('[data-nabu="resume-job"]'));assert.equal(api.jobs.size,1);assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,0);
    second.click('[data-nabu="resume-job"]');await until(()=>second.w.document.querySelector('[data-nabu="apply-job"]'));assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,1);second.click('[data-nabu="apply-job"]');await until(()=>Object.keys(second.w.NabuLexa.source().gloss).length===1);assert.match(second.w.document.querySelector('#card').textContent,/help-0-en/);
  }finally{second.close();}
});
test('account form matches credential rules, supports invitations and displays recovery only in the verified session',async()=>{
  const api=backend([],{guest:true}),base=api.fetch,authCalls=[],recovery='fixture-recovery-code';
  api.fetch=async(path,opts)=>{
    if(path!=='/api/login'&&path!=='/api/register')return base(path,opts);
    const body=JSON.parse(opts.body);authCalls.push({path,handle:body.handle,passwordLength:Array.from(body.password).length,invite:body.invite});
    if(path==='/api/login')return {ok:false,status:401,json:async()=>({detail:'The handle or password is incorrect.'})};
    if(body.invite!=='fixture-invitation')return {ok:false,status:403,json:async()=>({detail:'A valid beta invitation code is required.'})};
    api.session.user={id:'fixture-new-account',handle:body.handle};api.session.csrf='fixture-new-csrf';
    return {ok:true,status:201,json:async()=>({...api.session,recoveryCode:recovery})};
  };
  const ui=await page(api);try{
    ui.click('[data-nabu="account"]');const form=ui.w.document.querySelector('#nabu-auth'),handle=form.elements.handle,password=form.elements.password;
    const unicodeBoundary='🔐'.repeat(128);
    assert.equal(handle.minLength,3);assert.equal(handle.maxLength,24);assert.equal(password.minLength,1);assert.ok(password.maxLength>=unicodeBoundary.length,'The HTML UTF-16 limit must admit all 128 Unicode code points allowed by the server.');assert.match(form.textContent,/at least 12 characters/);
    handle.value='not-a-valid-handle';password.value='x'.repeat(12);ui.click('[data-nabu="register"]');assert.equal(authCalls.length,0);
    handle.value='valid_handle';password.value='x'.repeat(11);ui.click('[data-nabu="register"]');await until(()=>ui.w.document.querySelector('#nabu-dialog-message').textContent.includes('at least 12'));assert.equal(authCalls.length,0);assert.equal(password.value.length,11);
    password.value='x';form.dispatchEvent(new ui.w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>ui.w.document.querySelector('#nabu-dialog-message').textContent==='The handle or password is incorrect.');assert.equal(authCalls[0].passwordLength,1);assert.equal(authCalls[0].invite,undefined);
    password.value='x'.repeat(12);ui.click('[data-nabu="register"]');await until(()=>ui.w.document.querySelector('#nabu-dialog-message').textContent==='A valid beta invitation code is required.');assert.equal(authCalls[1].passwordLength,12);
    password.value='x'.repeat(129);ui.click('[data-nabu="register"]');await until(()=>ui.w.document.querySelector('#nabu-dialog-message').textContent.includes('up to 128'));assert.equal(authCalls.length,2,'Over-limit input must not reach the server.');
    password.value=unicodeBoundary;form.elements.invite.value='fixture-invitation';ui.click('[data-nabu="register"]');await until(()=>ui.w.document.querySelector('#nabu-recovery-code'));
    assert.equal(authCalls[2].passwordLength,128);assert.equal(authCalls[2].invite,'fixture-invitation');assert.equal(ui.w.document.querySelector('#nabu-recovery-code').textContent,recovery);assert.equal(ui.w.NabuLexa.client.session.user.id,'fixture-new-account');
    assert.equal(JSON.stringify(ui.w.NabuLexa.snapshot()).includes(recovery),false);assert.equal(JSON.stringify(ui.w.NabuLexa.client.session).includes(recovery),false);for(let i=0;i<ui.w.localStorage.length;i++)assert.equal(ui.w.localStorage.getItem(ui.w.localStorage.key(i)).includes(recovery),false);
    api.session.user={id:'fixture-other-account',handle:'other'};api.session.csrf='fixture-other-csrf';await ui.w.NabuLexa.client.refreshSession();assert.equal(ui.w.document.querySelector('#nabu-dialog').hidden,true);assert.equal(ui.w.document.body.textContent.includes(recovery),false);ui.click('[data-nabu="account"]');assert.equal(ui.w.document.body.textContent.includes(recovery),false);assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
});
test('account registration discards a late recovery response after the account epoch changes',async()=>{
  const api=backend([],{guest:true}),base=api.fetch;let release,started=false;
  api.fetch=async(path,opts)=>{if(path!=='/api/register')return base(path,opts);started=true;return {ok:true,status:201,json:()=>new Promise(resolve=>{release=resolve;})};};
  const ui=await page(api);try{
    ui.click('[data-nabu="account"]');const form=ui.w.document.querySelector('#nabu-auth');form.elements.handle.value='valid_handle';form.elements.password.value='x'.repeat(12);ui.click('[data-nabu="register"]');await until(()=>started&&release);
    api.session.user={id:'fixture-current-account',handle:'current'};api.session.csrf='fixture-current-csrf';await ui.w.NabuLexa.client.refreshSession();release({user:{id:'fixture-old-account',handle:'valid_handle'},csrf:'fixture-old-csrf',recoveryCode:'fixture-private-late-code'});await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(ui.w.NabuLexa.client.session.user.id,'fixture-current-account');assert.equal(ui.w.document.querySelector('#nabu-recovery-code'),null);assert.equal(ui.w.document.body.textContent.includes('fixture-private-late-code'),false);assert.deepEqual(ui.errors,[]);
  }finally{if(release)release({});ui.close();}
});
