/** Actual generated app + real ASGI/SQLite/evaluator over JSON-lines stdio.
 * jsdom and the IDB fixture replace browser platform boundaries only. Circuit
 * HTTP responses, authorization, evidence, persistence and scoring are real.
 * This does not certify layout, accessibility, Chrome, or disk-backed IDB.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {JSDOM,VirtualConsole} from 'jsdom';
import {installIDBFixture} from './idb-fixture.js';
import {newCard} from '../public/nabu-core.js';
import {supportTask} from '../public/nabu-support-tasks.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate,label,details=()=>'',timeout=30000) {
  const deadline=Date.now()+timeout;
  while(Date.now()<deadline){if(predicate())return;await pause(10);}
  throw Error('Timed out: '+label+'\n'+details());
}

async function bridge() {
  const python=process.env.NABU_TEST_PYTHON || (existsSync(root+'.venv/bin/python')?root+'.venv/bin/python':'python3');
  const child=spawn(python,['-u','tools/circuit_ui_fixture.py'],{cwd:root,stdio:['pipe','pipe','pipe']});
  const pending=new Map();let serial=0,readyResolve,readyReject,stderr='',closing=false;
  const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});
  child.stderr.on('data',chunk=>{stderr+=chunk.toString();});
  const lines=createInterface({input:child.stdout});
  lines.on('line',line=>{
    let value;try{value=JSON.parse(line);}catch{readyReject(Error('Invalid fixture response.'));return;}
    if(value.type==='ready'){readyResolve(value);return;}
    const command=pending.get(value.id);if(!command)return;
    pending.delete(value.id);command.clean?.();
    if(value.fixtureError)command.reject(Error(value.fixtureError));else command.resolve(value);
  });
  child.on('error',error=>{readyReject(error);for(const command of pending.values())command.reject(error);});
  child.on('exit',code=>{const error=Error('ASGI fixture closed ('+code+'): '+stderr.slice(-800));readyReject(error);for(const command of pending.values())command.reject(error);pending.clear();});
  const initial=await ready;
  function request(payload,signal) {
    if(closing&&payload.op!=='close')return Promise.reject(new DOMException('Fixture closed','AbortError'));
    if(signal?.aborted)return Promise.reject(new DOMException('Aborted','AbortError'));
    const id=++serial;
    return new Promise((resolve,reject)=>{
      const abort=()=>{pending.delete(id);reject(new DOMException('Aborted','AbortError'));};
      signal?.addEventListener('abort',abort,{once:true});
      pending.set(id,{resolve,reject,clean:()=>signal?.removeEventListener('abort',abort)});
      child.stdin.write(JSON.stringify({id,...payload})+'\n');
    });
  }
  return {initial,request,async close(){
    if(child.exitCode!==null)return;
    closing=true;
    await request({op:'close'});child.stdin.end();
    await new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});
    lines.close();
  }};
}

async function boot() {
  const backend=await bridge(),failures=[],calls=[],v=new VirtualConsole();
  v.on('jsdomError',error=>{if(error.message!=='Could not parse CSS stylesheet')failures.push(error.message);});
  v.on('error',(...args)=>failures.push(args.join(' ')));
  const old=newCard({front:'preserve',back:'conservar',sourceLang:'en',targetLang:'es',note:'Private earlier guest note',learningMode:'learning'},1000);
  let started=false;
  const dom=new JSDOM(html,{url:backend.initial.origin+'/learn',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:v,
    beforeParse(w){
      const originalInterval=w.setInterval.bind(w);
      w.setInterval=(fn,delay,...args)=>{if(delay===15000)started=true;return originalInterval(fn,delay,...args);};
      w.structuredClone=structuredClone;w.Response=Response;w.TextEncoder=TextEncoder;w.AbortController=AbortController;
      Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
      w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
      w.scrollTo=()=>{};w.scrollBy=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
      w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
      w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
      w.fetch=async (input,options={})=>{
        const url=new URL(typeof input==='string'?input:input.url||input.href,w.location.href);
        assert.equal(url.origin,backend.initial.origin,'This fixture must never contact an external service.');
        const method=options.method||'GET',headers=Object.fromEntries(new Headers(options.headers||{}));
        const request={path:url.pathname+url.search,method,headers,body:options.body};
        const response=await backend.request(request,options.signal);
        calls.push({...request,status:response.status,response:response.text});
        return new Response([204,205,304].includes(response.status)?null:response.text,{status:response.status,headers:response.headers});
      };
      installIDBFixture(w,{cards:[old]});
    }});
  const w=dom.window,$=selector=>w.document.querySelector(selector);
  const diagnostic=()=>JSON.stringify({failures,status:$('.ce-status')?.textContent,main:$('#main')?.textContent.slice(0,1000),recent:calls.slice(-6).map(c=>({path:c.path,status:c.status}))});
  const button=(text,scope=w.document)=>[...scope.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  const click=(text,scope)=>{const b=button(text,scope);assert.ok(b,'Button: '+text);assert.equal(b.disabled,false,'Enabled button: '+text);b.click();};
  try {await until(()=>started&&$('.ce-source-controls select')?.options.length===12,'authenticated generated reader',diagnostic);}
  catch(error){w.close();await backend.close();throw error;}
  async function data(path) {const response=await backend.request({path});assert.equal(response.status,200,response.text);return JSON.parse(response.text);}
  return {w,$,backend,calls,old,failures,diagnostic,button,click,data,dom,
    async openSpanish(){
      const selectors=$('.ce-source-controls').querySelectorAll('select');selectors[0].value='es';selectors[0].dispatchEvent(new w.Event('change',{bubbles:true}));
      const scenes=(await data('/api/circuit/catalogue')).scenes;const source=scenes.find(s=>s.language==='es');
      selectors[1].value=source.contentId;click('Open passage');
      await until(()=>$('.ce-passage')?.dataset.contentId===source.contentId&&!$('#circuit-experience')?.getAttribute('aria-busy')?.includes('true'),'source opened',diagnostic);
      return source;
    },
    async close(){w.close();await backend.close();},
  };
}

test('generated reader uses actual auth and backend for Keep, Saved, return and supported practice', {timeout:60000}, async()=>{
  const h=await boot();
  try {
    assert.equal(h.$('#connection').textContent.includes('synthetic_ui_1'),true);
    assert.deepEqual([...h.w.document.querySelectorAll('#navigation [data-action="circuit-go"]')].map(n=>n.dataset.space),['read','saved','practice']);
    const source=await h.openSpanish(),paragraph=h.$('.ce-reading-text');
    h.click('Keep for practice');
    await until(()=>h.button('Kept for practice')?.disabled,'confirmed server save',h.diagnostic);
    assert.equal(h.$('.ce-reading-text'),paragraph,'Saving must preserve the live passage node.');
    h.$('#navigation [data-space="saved"]').click();
    await until(()=>h.$('.ce-saved-space:not([hidden]) .ce-saved-card'),'saved source list',h.diagnostic);
    h.click('Read again',h.$('.ce-saved-space'));
    await until(()=>!h.$('.ce-read-space').hidden&&h.$('.ce-passage').dataset.contentId===source.contentId,'return to original source',h.diagnostic);
    assert.equal(h.$('.ce-reading-text'),paragraph);
    h.click('Try a small check');
    await until(()=>h.$('.ce-task-sheet input[type="radio"]'),'real presented exercise',h.diagnostic);
    const start=JSON.parse(h.calls.filter(c=>c.path==='/api/circuit/practice/start').at(-1).response).attempt;
    assert.equal(h.$('.ce-read-space').hidden,true,'Original passage and help must be hidden during the check.');
    h.click('Show translation',h.$('.ce-task-sheet'));
    await until(()=>h.$('.ce-opened-help'),'actual assistance reveal',h.diagnostic);
    const choice=supportTask(start.task.taskRef).correctChoice;
    const radio=h.$('.ce-task-sheet input[value="'+choice+'"]');radio.checked=true;radio.dispatchEvent(new h.w.Event('change',{bubbles:true}));
    h.$('.ce-answer-form').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.$('.ce-result'),'server-scored result',h.diagnostic);
    assert.match(h.$('.ce-result').textContent,/support|help|assistance/i);
    const response=JSON.parse(h.calls.filter(c=>c.path.endsWith('/answer')).at(-1).response);
    assert.equal(response.result.scoring.outcome,'correct');assert.equal(response.result.independent,false);
    const events=(await h.data('/api/content-progress')).events;
    const observed=events.filter(e=>e.cycle?.observation==='response');assert.equal(observed.length,1);
    assert.notEqual(observed[0].cycle.supportSnapshot.find(s=>s.id==='translation').openedAt,null);
    h.click('Back to my passage');
    await until(()=>!h.$('.ce-read-space').hidden,'reading restored',h.diagnostic);
    assert.equal(h.$('.ce-reading-text'),paragraph);
    const local=h.w.__idbFixture.snapshot();assert.deepEqual(local.cards.find(c=>c.id===h.old.id),h.old);assert.equal(local.logs.length,0);
    assert.deepEqual(h.failures,[]);
  } finally {await h.close();}
});

test('actual cookie account switch clears the generated reader before another private action', {timeout:60000}, async()=>{
  const h=await boot();
  try {
    const source=await h.openSpanish();
    assert.equal(h.$('.ce-passage').dataset.contentId,source.contentId);
    await h.backend.request({op:'switch-account'});
    h.click('Keep for practice');
    await until(()=>!h.$('.ce-reading-text')&&/sign in|session changed/i.test(h.$('#main').textContent),'account isolation gate',h.diagnostic);
    assert.equal((await h.data('/api/circuit/saved')).items.length,0,'The previous source must not be saved into the newly signed-in account.');
    assert.deepEqual(h.w.__idbFixture.snapshot().cards.find(c=>c.id===h.old.id),h.old);
    assert.equal(h.calls.filter(c=>c.path==='/api/circuit/keep'&&c.status===200).length,0);
  } finally {await h.close();}
});

test('Day One generated app connects a private Chinese passage, real goal, resume and unscored rehearsal', {timeout:90000}, async()=>{
  const h=await boot();
  try{
    await until(()=>h.$('.ce-purpose')&&!h.$('.ce-purpose').hidden&&h.$('#circuit-experience').getAttribute('aria-busy')==='false','workspace-enabled purpose form',h.diagnostic);
    h.$('.ce-intake').open=true;
    const intake=h.$('.ce-intake form'),text=intake.querySelector('textarea');
    intake.querySelector('input').value='An original Chinese song fragment';intake.querySelector('select').value='zh-CN';
    text.value='月亮在窗边。我们一起走。';text.selectionStart=6;text.selectionEnd=12;
    intake.querySelector('input[type=url]').value='https://example.test/our-original-song';intake.querySelector('input[type=number]').value='42';
    intake.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.$('.ce-reading-text')?.textContent.includes('月亮')&&h.$('#circuit-experience').getAttribute('aria-busy')==='false','private Chinese source and workspace saved',h.diagnostic);
    const paragraph=h.$('.ce-reading-text'),contentId=h.$('.ce-passage').dataset.contentId;
    assert.equal(h.$('.ce-card-phrase').textContent,'我们一起走。');assert.match(h.$('.ce-original-source').textContent,/0:42/);
    h.click('Change my purpose');
    const field=label=>[...h.w.document.querySelectorAll('.ce-purpose label')].find(n=>n.firstChild.textContent===label).querySelector('input,select');
    field('What would you like to do with this?').value='Understand this chorus in two days';field('A bigger goal (optional)').value='Enjoy the song with a friend';
    field('By when? (optional)').value='In two days';field('Minutes for this visit (optional)').value='12';field('Meanings in').value='en';
    h.$('.ce-purpose form').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.$('.ce-status').textContent.startsWith('Your purpose is saved'),'existing intent goal saved',h.diagnostic);
    const stored=await h.data('/api/circuit/workspace');
    assert.equal(stored.workspace.sourceRef.contentId,contentId);assert.equal(stored.workspace.position.seconds,42);
    assert.equal(stored.goal.timeHorizon,'In two days');assert.equal(stored.goal.minutes,12);
    assert.equal(stored.workspace.intentRef.id,stored.intentContext.immediateIntent.id);
    assert.equal(stored.workspace.explanationLanguage,'en');assert.equal(stored.workspace.productMode,null);
    h.click('Keep for practice');await until(()=>h.button('Kept for practice')?.disabled,'private source kept',h.diagnostic);
    assert.equal((await h.data('/api/circuit/saved')).items.find(x=>x.contentId===contentId).practiceAvailable,false);
    h.click('Practise on my own',h.$('.ce-context-card'));await until(()=>h.$('.ce-rehearsal'),'unscored rehearsal shown',h.diagnostic);
    assert.equal(h.$('.ce-read-space').hidden,true);const draft=h.$('.ce-rehearsal textarea');draft.value='我们一起走';draft.dispatchEvent(new h.w.Event('input',{bubbles:true}));
    h.click('Compare with the original');await until(()=>h.$('.ce-rehearsal .ce-opened-help'),'original revealed for own comparison',h.diagnostic);
    assert.match(h.$('.ce-rehearsal').textContent,/not saved or used to estimate/);
    h.click('Back to my passage');await until(()=>!h.$('.ce-read-space').hidden,'return from unscored rehearsal',h.diagnostic);
    assert.equal(h.$('.ce-reading-text'),paragraph);
    const events=(await h.data('/api/content-progress')).events;
    assert.equal(events.filter(e=>e.cycle?.observation==='response').length,0);
    assert.equal(h.calls.filter(c=>c.path==='/api/circuit/practice/start').length,0);
    assert.deepEqual(h.w.__idbFixture.snapshot().cards.find(c=>c.id===h.old.id),h.old);assert.deepEqual(h.failures,[]);
  }finally{await h.close();}
});
