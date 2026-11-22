/** DOM contract tests for the real inspector module. Transport is a test fixture;
 * catalogue and empty-history projections use the real shared circuit core.
 * This is not browser, cookie, layout, media or human-learning verification. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {LANGUAGES} from '../public/nabu-core.js';
import {circuitCatalogue,circuitSnapshot} from '../public/nabu-circuit-core.js';
const {JSDOM}=await import(process.env.NABU_TEST_JSDOM?pathToFileURL(process.env.NABU_TEST_JSDOM).href:'jsdom');
const html=await readFile(new URL('../public/circuit-lab.html',import.meta.url),'utf8');
const moduleURL=new URL('../public/circuit-lab.js',import.meta.url);
const A={id:'test-owner-a',handle:'owner_a'},B={id:'test-owner-b',handle:'owner_b'};
const now=Date.UTC(2026,10,19,12);
const defaults={unsolicitedEnabled:false,maxPerSession:3,maxSecondsPerSession:120,minGapMs:120000,allowAudio:false,directions:['reading'],goalMode:'understand'};
async function until(predicate,label='condition') {
  for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}
  assert.fail('Timed out waiting for '+label);
}
function response(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});}
async function setup({signedIn=false}={}) {
  const dom=new JSDOM(html,{url:'http://nabu.test/circuit-lab.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window, original={};
  const backend={user:signedIn?A:null,prefs:structuredClone(defaults),revision:0,calls:[],sources:new Map(),commands:new Map(),interventions:new Map(),
    deferSnapshot:null,loseIntakeAck:false,rejectLogin:false};
  const csrf=()=>backend.user?'csrf-'+backend.user.id:'';
  function snapshot(body) {
    return circuitSnapshot({actor:{userId:backend.user.id,tenantId:null},now,events:[],
      contentId:body.contentId,language:body.language,source:backend.sources.get(body.contentId),
      context:{...body.context,directions:backend.prefs.directions},preferences:backend.prefs});
  }
  async function transport(path,options={}) {
    const method=options.method||'GET',body=options.body===undefined?undefined:JSON.parse(options.body),headers=new Headers(options.headers);
    const call={path,method,body,headers,signal:options.signal};backend.calls.push(call);
    if(path==='/api/session')return response({user:backend.user,csrf:csrf()});
    if(path==='/api/login') {
      if(backend.rejectLogin)return response({detail:'secret-debug-information'},401);
      assert.equal(body.handle,A.handle);backend.user=A;return response({user:A,csrf:csrf()});
    }
    if(path==='/api/logout'){backend.user=null;return response({ok:true});}
    assert.ok(path.startsWith('/api/circuit/'),path);
    if(!backend.user)return response({},401);
    if(headers.get('x-nabu-account')!==backend.user.id)return response({},409);
    assert.equal(headers.get('x-csrf-token'),csrf());
    assert.equal(options.credentials,'same-origin');
    if(path==='/api/circuit/catalogue')return response(circuitCatalogue());
    if(path==='/api/circuit/preferences') {
      if(method==='PUT') {assert.equal(body.expectedRevision,backend.revision);backend.prefs=body.preferences;backend.revision++;}
      return response({preferences:backend.prefs,revision:backend.revision});
    }
    if(path==='/api/circuit/snapshot') {
      assert.ok(!('directions' in body.context),'directions are account preferences, not Context fields');
      const result=snapshot(body);
      if(backend.deferSnapshot){const hold=backend.deferSnapshot;backend.deferSnapshot=null;return await hold(call,response(result));}
      return response(result);
    }
    if(path==='/api/circuit/intake') {
      if(backend.commands.has(body.requestId))return response(backend.commands.get(body.requestId));
      const contentId='moment:own:'+randomUUID(),start=body.selectionStart??0,end=body.selectionEnd??body.text.length;
      const source={contentId,version:1,language:body.language,title:body.title,text:body.text,selectedText:body.text.slice(start,end),
        origin:'learner',captureOrigin:body.origin,pieceId:'test-piece',offset:start,endOffset:end,seconds:null};
      backend.sources.set(contentId,source);
      const projected=snapshot({contentId,language:body.language,context:{}});
      const result={contentId,source,card:projected.card,snapshot:projected};backend.commands.set(body.requestId,result);
      if(backend.loseIntakeAck){backend.loseIntakeAck=false;throw new TypeError('A simulated lost acknowledgement');}
      return response(result);
    }
    if(path==='/api/circuit/prepare') {
      const result=snapshot(body),id=randomUUID();
      const intervention={id,status:'prepared',revision:1,mode:body.mode,contentId:body.contentId,language:body.language,
        requested:body.context.requested,sessionId:body.sessionId};
      backend.interventions.set(id,{intervention,body});
      return response({intervention,decision:{id:randomUUID(),result}});
    }
    const action=path.match(/^\/api\/circuit\/interventions\/([^/]+)\/(evaluate|deliver|cancel)$/);
    if(action) {
      const saved=backend.interventions.get(action[1]);assert.ok(saved);
      assert.equal(body.expectedRevision,saved.intervention.revision);
      assert.equal(body.context.requested,saved.intervention.requested);
      const result=snapshot({...saved.body,context:body.context});
      const status=action[2]==='evaluate'?'prepared':action[2]==='cancel'?'cancelled':'shadowed';
      saved.intervention={...saved.intervention,status,revision:saved.intervention.revision+1};
      return response({intervention:saved.intervention,decision:{id:randomUUID(),result},learningEvidenceCreated:false});
    }
    if(/^\/api\/circuit\/decisions\/[^/]+\/replay$/.test(path))return response({matched:true,inputManifestValid:true});
    assert.fail('Unexpected test transport route '+method+' '+path);
  }
  for(const [key,value] of Object.entries({window:w,document:w.document,Node:w.Node,DOMException:w.DOMException,fetch:transport})) {
    original[key]=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  }
  await import(moduleURL.href+'?dom-case='+randomUUID());
  const $=id=>w.document.getElementById(id);
  const h={w,$,backend,
    async idle(){await until(()=>$('workspace').getAttribute('aria-busy')==='false','idle inspector');},
    click(id){assert.ok(!$(id).disabled,id+' must be enabled');$(id).click();},
    submit(id){$(id).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));},
    change(id,value){$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));},
    async login(){ $('handle').value=A.handle;$('password').value='test-only-password';h.submit('signin-form');await h.idle();},
    async inspect(){if(!$('source').value)h.change('source',[...$('source').options].find(o=>o.value)?.value);h.click('load-source');await h.idle();assert.equal($('snapshot-panel').hidden,false);},
    close(){w.close();for(const [key,descriptor] of Object.entries(original)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
  };
  await h.idle();return h;
}

test('anonymous gate, real login handlers and account-scoped headers',async()=>{
  const h=await setup();try{
    assert.equal(h.$('signin').hidden,false);assert.equal(h.$('workspace').hidden,true);
    await h.login();assert.equal(h.$('signin').hidden,true);assert.equal(h.$('workspace').hidden,false);
    assert.equal(h.$('password').value,'');assert.match(h.$('session-label').textContent,/owner_a/);
    assert.deepEqual([...h.$('language').options].map(o=>o.value),LANGUAGES.map(([code])=>code));
    await h.inspect();assert.match(h.$('belief').textContent,/No admitted response evidence/);
    const calls=h.backend.calls.filter(c=>c.path.startsWith('/api/circuit/'));
    assert.ok(calls.length>=3);for(const c of calls){assert.equal(c.headers.get('x-nabu-account'),A.id);assert.equal(c.headers.get('x-csrf-token'),'csrf-'+A.id);}
    for(const control of h.w.document.querySelectorAll('input,textarea,select'))assert.ok(control.labels.length,control.id);
  }finally{h.close();}
});

test('private markup and RTL selections render only as text with full context retained',async()=>{
  const h=await setup({signedIn:true});try{
    h.change('language','ar');h.$('source-title').value='<img src=x onerror="window.injected=1">';
    const text='سلام <script>window.injected=1</script> وباقي السياق';h.$('source-text').value=text;h.$('source-text').setSelectionRange(0,4);
    h.submit('intake-form');await h.idle();
    assert.equal(h.$('error').hidden,true,h.$('error').textContent);
    assert.match(h.$('common-card').textContent,/Selected: سلام/);assert.ok(h.$('common-card').textContent.includes(text));
    assert.equal(h.$('common-card').querySelector('img,script'),null);assert.equal(h.w.injected,undefined);
    const quote=h.$('common-card').querySelector('.source-quote');assert.equal(quote.dir,'auto');assert.equal(quote.lang,'ar');
    const request=h.backend.calls.find(c=>c.path==='/api/circuit/intake');assert.equal(request.body.selectionStart,0);assert.equal(request.body.selectionEnd,4);
    assert.match(h.$('common-card').textContent,/No versioned authored task/);
  }finally{h.close();}
});

test('account change clears private state, aborts pending work and discards a late response',async()=>{
  const h=await setup({signedIn:true});try{
    h.$('source-title').value='PRIVATE_A_SOURCE';h.$('source-text').value='Private account A text';h.submit('intake-form');await h.idle();
    assert.match(h.$('common-card').textContent,/PRIVATE_A_SOURCE/);
    let release,signal;
    h.backend.deferSnapshot=(call,data)=>{signal=call.signal;return new Promise(resolve=>{release=()=>resolve(data);});};
    h.click('refresh-snapshot');await until(()=>!!release,'held snapshot');
    h.backend.user=B;h.w.dispatchEvent(new h.w.Event('focus'));
    await until(()=>h.$('session-label').textContent.includes(B.handle),'new account');
    assert.equal(signal.aborted,true);assert.equal(h.$('snapshot-panel').hidden,true);
    assert.doesNotMatch(h.w.document.body.textContent,/PRIVATE_A_SOURCE|Private account A text/);
    release();await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(h.$('snapshot-panel').hidden,true);assert.doesNotMatch(h.w.document.body.textContent,/PRIVATE_A_SOURCE|Private account A text/);
    assert.equal(h.$('source-title').value,'');assert.equal(h.$('source-text').value,'');assert.equal(h.$('replay').disabled,true);
  }finally{h.close();}
});

test('lost intake acknowledgement retries the same command ID rather than creating a new save',async()=>{
  const h=await setup({signedIn:true});try{
    h.$('source-title').value='Retry source';h.$('source-text').value='A preserved source.';h.backend.loseIntakeAck=true;
    h.submit('intake-form');await h.idle();assert.equal(h.$('error').hidden,false);assert.equal(h.backend.sources.size,1);
    h.submit('intake-form');await h.idle();assert.equal(h.$('error').hidden,true,h.$('error').textContent);
    const requests=h.backend.calls.filter(c=>c.path==='/api/circuit/intake');assert.equal(requests.length,2);assert.equal(requests[0].body.requestId,requests[1].body.requestId);
    assert.equal(h.backend.sources.size,1);assert.equal(h.$('snapshot-panel').hidden,false);
  }finally{h.close();}
});

test('shadow lifecycle uses revisions, keeps original source reference and replays the receipt',async()=>{
  const h=await setup({signedIn:true});try{
    await h.inspect();const original=h.$('source').value;
    h.click('prepare');await h.idle();assert.match(h.$('intervention-label').textContent,/prepared/);assert.equal(h.$('requested').disabled,true);
    const prepare=h.backend.calls.find(c=>c.path==='/api/circuit/prepare');assert.equal(prepare.body.mode,'shadow');
    h.change('language','es');await h.inspect();assert.notEqual(h.$('source').value,original);
    assert.ok(h.$('intervention-label').textContent.includes(original));assert.equal(h.$('prepare').disabled,true);
    h.$('busy').checked=true;h.click('evaluate');await h.idle();assert.match(h.$('intervention-label').textContent,/revision 2/);
    const evaluate=h.backend.calls.find(c=>c.path.endsWith('/evaluate'));assert.equal(evaluate.body.expectedRevision,1);assert.equal(evaluate.body.context.busy,true);
    h.click('deliver');await h.idle();assert.match(h.$('intervention-label').textContent,/shadowed/);assert.equal(h.$('prepare').disabled,false);
    assert.match(h.$('lifecycle-result').textContent,/does not represent a response/);
    h.click('replay');await h.idle();assert.equal(h.$('replay-details').hidden,false);assert.match(h.$('status').textContent,/Replay matched/);
  }finally{h.close();}
});

test('server error details are not echoed into the login screen',async()=>{
  const h=await setup();try{
    h.backend.rejectLogin=true;await h.login();
    assert.equal(h.$('error').hidden,false);assert.doesNotMatch(h.w.document.body.textContent,/secret-debug-information/);
    assert.equal(h.$('password').value,'');assert.equal(h.$('workspace').hidden,true);
  }finally{h.close();}
});
