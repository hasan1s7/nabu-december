import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import {LANGUAGES} from '../public/nabu-core.js';
import {positionAnchor} from '../public/lexa-core.js';
import {backend,page,document,until} from './lexa-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const modules=['10-core.js','20-state-and-library.js','30-views.js','40-claude.js','50-tutorial.js','60-system-language.js','70-events.js','80-nabu.js'];
// Baseline mode exercises the unchanged shipped reader. Normal mode bundles
// current source in memory; it never rebuilds the shared generated asset.
const bundle=process.env.NABU_TEST_SHIPPED_LEXA==='1'?undefined:buildSync({stdin:{contents:readFileSync(new URL('../lexa/src/00-imports.js',import.meta.url),'utf8')+modules.map(name=>readFileSync(new URL('../lexa/src/'+name,import.meta.url),'utf8')).join('\n'),resolveDir:root,sourcefile:'lexa-entry.js'},bundle:true,format:'iife',target:'es2022',write:false}).outputFiles[0].text;
const localCopy=ui=>Object.fromEntries(Array.from({length:ui.w.localStorage.length},(_,i)=>{const key=ui.w.localStorage.key(i);return [key,ui.w.localStorage.getItem(key)];}));
const plain=value=>JSON.parse(JSON.stringify(value));

test('return with an older pending command commits the newer durable draft before reporting Saved',async()=>{
 const api=backend([document('en',0,{text:'read read'})]),base=api.fetch;let lost=true;
 api.fetch=async(path,options)=>{const result=await base(path,options);if(path==='/api/lexa/state'&&options?.method==='POST'&&lost){lost=false;throw Error('fixture: acknowledgement lost');}return result;};
 const first=await page(api,{bundle});let local,older,newer;
 try{
  older=first.w.NabuLexa.snapshot();older.texts[0].notes.read='older note';
  await assert.rejects(first.w.NabuLexa.client.saveSnapshot(older),/acknowledgement lost/);
  newer=plain(older);newer.texts[0].notes.read='newer note retained while offline';newer.texts[0].status.read=2;newer.positions={'text-0':{start:5,end:9,anchorStart:5,anchorEnd:9,kind:'term',unit:'term'}};
  await assert.rejects(first.w.NabuLexa.client.saveSnapshot(newer),/paused/);local=localCopy(first);
 }finally{first.close();}
 const second=await page(api,{bundle,local});try{
  assert.equal(second.w.NabuLexa.source().notes.read,newer.texts[0].notes.read);assert.equal(second.w.NabuLexa.client.paused,true);
  await second.w.NabuLexa.client.retry();
  assert.equal(api.state.texts[0].notes.read,newer.texts[0].notes.read,'The newer recovered draft must reach the server, not merely remain in the view.');
  assert.equal(api.state.texts[0].status.read,2);assert.deepEqual(api.state.positions,newer.positions);
  const saves=api.requests.filter(x=>x.path==='/api/lexa/state'&&x.method==='POST');assert.equal(saves.length,3);assert.deepEqual(saves[1].body,saves[0].body);assert.notEqual(saves[2].body.requestId,saves[1].body.requestId);
  assert.equal(second.w.NabuLexa.client.hasPending(),false);assert.match(second.w.document.querySelector('#nabu-bar').textContent,/Saved to this account/);
 }finally{second.close();}
});

test('stale generated context analysis cannot appear as help for the current source',async()=>{
 const doc=document('en',0,{text:'read read',lines:{'line:0:9:en':{v:10,m:'STALE_GENERATED_CONTEXT',s:'old source',i:'',_nabu:{sourceHash:'old-source',sourceRef:{contentId:'old-source',version:1,language:'en'},start:0,end:9,outputLanguage:'en'}}}});
 const ui=await page(backend([doc]),{bundle});try{ui.click('#sheet .ln');ui.click('#sheet .ln');assert.equal(ui.w.document.querySelector('#lineb').textContent.includes('STALE_GENERATED_CONTEXT'),false);assert.equal(ui.w.NabuLexa.source().lines['line:0:9:en'].m,'STALE_GENERATED_CONTEXT','Historical bytes stay available for export.');}finally{ui.close();}
});

test('an immediate return preserves the guest reading occurrence without waiting for a timer',async()=>{
 const guest={v:3,view:'text-0',sys:'en',texts:[document('en',0,{text:'read read'})]},api=backend([],{guest:true});
 const first=await page(api,{bundle,local:{'nabu-lexa:guest-v1':guest}});let local;
 try{first.w.document.querySelectorAll('#sheet .t')[1].click();local=localCopy(first);const durable=JSON.parse(local['nabu-lexa:guest-v1']);assert.equal(durable.positions?.['text-0']?.anchorStart,5);}finally{first.close();}
 const returned=await page(api,{bundle,local});try{assert.equal(returned.w.document.querySelector('#sheet .t.hit').dataset.n,'1');assert.equal(api.jobs.size,0);}finally{returned.close();}
});

test('a saved occurrence anchor cannot bind to changed text with the same document ID and offsets',async()=>{
 const original=document('en',0,{text:'read read'}),changed={...original,text:'xxxx read'},position={start:0,end:9,anchorStart:5,anchorEnd:9,kind:'term',unit:'line',sourceAnchor:positionAnchor(original)};
 const ui=await page(backend([],{guest:true}),{bundle,local:{'nabu-lexa:guest-v1':{v:3,view:'text-0',sys:'en',texts:[changed],positions:{'text-0':position}}}});
 try{assert.equal(ui.w.document.querySelector('#sheet .t.hit'),null);assert.match(ui.w.document.querySelector('#nabu-bar').textContent,/different source revision/);assert.deepEqual(plain(ui.w.NabuLexa.snapshot().positions['text-0']),position);}finally{ui.close();}
});

test('guest correction archives the original note, manual mark and reading occurrence together',async()=>{
 const original=document('en',0,{text:'read read',notes:{read:'original note'},status:{read:2}}),position={start:0,end:9,anchorStart:5,anchorEnd:9,kind:'term',unit:'line',sourceAnchor:positionAnchor(original)};
 const ui=await page(backend([],{guest:true}),{bundle,local:{'nabu-lexa:guest-v1':{v:3,view:'text-0',sys:'en',texts:[original],positions:{'text-0':position}}}});
 try{
  ui.click('[data-act="edit-text"]');ui.w.document.querySelector('#edit-text').value='A corrected source.';ui.click('[data-act="edit-save"]');await until(()=>ui.w.NabuLexa.source().text==='A corrected source.');
  const archived=JSON.parse(ui.w.localStorage.getItem('nabu-lexa:guest-source-recovery')).at(-1);assert.equal(archived.document.notes.read,'original note');assert.equal(archived.document.status.read,2);assert.deepEqual(archived.position,position);assert.equal(ui.w.NabuLexa.snapshot().positions['text-0'],undefined);
 }finally{ui.close();}
});

for(const action of ['keep','practice'])test(`${action} cannot move to a different source while the initial save is waiting`,async()=>{
 const api=backend([document('en',0),document('fr',1)]),base=api.fetch;let release,waiting=false;
 api.fetch=async(path,options)=>{if(path==='/api/lexa/state'&&options?.method==='POST'&&!waiting){waiting=true;await new Promise(resolve=>release=resolve);}return base(path,options);};
 const ui=await page(api,{bundle});try{
  ui.click('[data-nabu="'+action+'"]');await until(()=>release,'save waiting');ui.click('[data-act="library"]');ui.click('[data-open="text-1"]');release();
  await until(()=>!ui.w.NabuLexa.client.running);await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(api.requests.some(x=>x.path==='/api/circuit/keep'||(x.path==='/api/circuit/workspace'&&x.method==='PUT')),false,'The old action must not write against the newly opened source.');
  assert.equal(ui.w.NabuLexa.source().id,'text-1');assert.match(ui.w.document.querySelector('#nabu-bar').textContent,/source, selection or help language changed/);
 }finally{if(release)release();ui.close();}
});

test('a source change during excerpt intake prevents the following keep command and retains the uncertain command',async()=>{
 const api=backend([document('en',0),document('fr',1)]),base=api.fetch;let release;
 api.fetch=async(path,options)=>{const result=await base(path,options);if(path==='/api/circuit/intake')await new Promise(resolve=>release=resolve);return result;};
 const ui=await page(api,{bundle});try{
  ui.click('#sheet .t');await ui.w.NabuLexa.flush();ui.click('[data-nabu="keep"]');await until(()=>release,'excerpt receipt waiting');ui.click('[data-act="library"]');ui.click('[data-open="text-1"]');release();await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(api.requests.some(x=>x.path==='/api/circuit/keep'),false);assert.equal(ui.w.NabuLexa.source().id,'text-1');assert.equal(ui.w.document.querySelector('#nabu-bar').textContent.includes('Saved in Nabu as a reference'),false);
  const pending=JSON.parse(ui.w.localStorage.getItem('nabu-lexa:account:account-a:commands'));assert.equal(Object.values(pending).filter(x=>x.text===api.state.texts[0].text).length,1);
 }finally{if(release)release();ui.close();}
});

test('a late running poll cannot replace the confirmed cancelled generation state',async()=>{
 const api=backend(),base=api.fetch;let finish,releasePoll,pollSeen=false;
 api.delayRun=new Promise(resolve=>finish=resolve);
 api.fetch=async(path,options)=>{const result=await base(path,options);if(/^\/api\/lexa\/jobs\/[^/]+$/.test(path)&&!options?.method?.match(/POST/)&&!pollSeen){pollSeen=true;const old=await result.json();await new Promise(resolve=>releasePoll=resolve);return {ok:true,status:200,json:async()=>old};}return result;};
 const ui=await page(api,{bundle,beforeEval(w){const interval=w.setInterval;w.setInterval=(callback,delay)=>interval.call(w,callback,delay===1000?10:delay);}});
 let generation;
 try{
  generation=ui.w.NabuLexa.generate('term-cards',[{start:0,end:2}]).catch(error=>error);
  await until(()=>releasePoll,'old running poll captured');ui.click('[data-nabu="cancel"]');await until(()=>ui.w.document.querySelector('#nabu-bar').textContent.includes('Help: cancelled'));
  finish();await generation;releasePoll();await new Promise(resolve=>setTimeout(resolve,30));
  assert.match(ui.w.document.querySelector('#nabu-bar').textContent,/Help: cancelled/);assert.equal(ui.w.document.querySelector('[data-nabu="cancel"]'),null);assert.equal(Object.keys(ui.w.NabuLexa.source().gloss).length,0);
 }finally{finish();if(releasePoll)releasePoll();if(generation)await generation;ui.close();}
});

for(const [index,[code]] of LANGUAGES.entries())test(`requested help ${code}: exact source, separate explanation language and saved translation provenance`,async()=>{
 const output=LANGUAGES[(index+1)%LANGUAGES.length][0],api=backend([document(code)]),ui=await page(api,{bundle});let local;
 try{
  const select=ui.w.document.querySelector('#nabu-output');select.value=output;select.dispatchEvent(new ui.w.Event('change',{bubbles:true}));await ui.w.NabuLexa.flush();
  const text=ui.w.NabuLexa.source().text,end=text.indexOf('\n'),sig='line:0:'+end+':'+output;
  await ui.w.NabuLexa.generate('line-translations',[{start:0,end,sig}]);
  const saved=ui.w.NabuLexa.source().lt[sig];assert.equal(saved.text,'translated help');assert.equal(saved._nabu.sourceRef.language,code);assert.equal(saved._nabu.outputLanguage,output);assert.equal(saved._nabu.start,0);assert.equal(saved._nabu.end,end);assert.equal(saved._nabu.reviewStatus,'unreviewed');
  await ui.w.NabuLexa.generate('context-analysis',[{start:0,end,sig}]);assert.equal(ui.w.NabuLexa.source().lines[sig]._nabu.outputLanguage,output);
  await ui.w.NabuLexa.generate('question',[{start:0,end,sig}],'Explain this exact passage.');assert.equal(ui.w.NabuLexa.source().qa[sig][0]._nabu.sourceRef.language,code);
  const term=ui.w.document.querySelector('#sheet .t'),start=text.indexOf(term.textContent),stop=start+term.textContent.length;
  await ui.w.NabuLexa.generate('term-cards',[{start,end:stop}]);assert.equal(ui.w.NabuLexa.source().gloss['occ:'+start+':'+stop+':'+output]._nabu.sourceRef.language,code);
  assert.equal(ui.w.NabuLexa.snapshot().sys,'en');assert.equal(ui.w.NabuLexa.source().text,text);local=localCopy(ui);
 }finally{ui.close();}
 const returned=await page(api,{bundle,local});try{assert.equal(returned.w.NabuLexa.source()._nabu.sourceRef.language,code);assert.equal(returned.w.NabuLexa.snapshot().explanationLanguage,output);assert.equal(api.jobs.size,4);assert.deepEqual(returned.errors,[]);}finally{returned.close();}
});

test('legacy Scribe, questions and line translations remain visible with an unverified label',async()=>{
 const legacy='read read',doc=document('en',0,{text:legacy,ltr:true,lines:{[legacy]:{v:10,m:'legacy analysis',s:'',i:''}},qa:{[legacy]:[{q:'Legacy question',a:'legacy answer'}]},lt:{[legacy]:'legacy translation'}}),ui=await page(backend([doc]),{bundle});
 try{ui.click('#sheet .ln');ui.click('#sheet .ln');assert.match(ui.w.document.querySelector('#lineb').textContent,/legacy analysis/);assert.match(ui.w.document.querySelector('#lineb').textContent,/legacy answer/);assert.match(ui.w.document.querySelector('#lineb').textContent,/explanation language are unverified/);assert.match(ui.w.document.querySelector('#sheet').textContent,/legacy translation/);assert.match(ui.w.document.querySelector('#sheet').textContent,/explanation language are unverified/);}finally{ui.close();}
});

test('a malformed occurrence mapping cannot partially apply a completed translation batch',async()=>{
 const api=backend([document('en',0,{text:'read\nread'})]),ui=await page(api,{bundle});
 try{
  await assert.rejects(ui.w.NabuLexa.generate('line-translations',[{start:0,end:4,sig:'line:0:4:en'},{start:5,end:9,sig:'line:0:4:en'}]),/different occurrence/);
  assert.deepEqual(Object.keys(ui.w.NabuLexa.source().lt||{}),[]);assert.deepEqual(Object.keys(api.state.texts[0].lt||{}),[]);assert.equal([...api.jobs.values()][0].status,'completed');assert.ok(ui.w.localStorage.getItem('nabu-lexa:account:account-a:last-job'));
 }finally{ui.close();}
});

for(const terminal of ['failed','uncertain'])test(`a ${terminal} provider result stays inspectable without an automatic repeat`,async()=>{
 const api=backend(),base=api.fetch;
 api.fetch=async(path,options)=>{const response=await base(path,options);if(path.endsWith('/run')){const job=api.jobs.get(path.split('/').at(-2));job.status=terminal;job.revision++;job.result=null;return {ok:true,status:200,json:async()=>({job:plain(job)})};}return response;};
 const ui=await page(api,{bundle});try{
  await assert.rejects(ui.w.NabuLexa.generate('term-cards',[{start:0,end:2}]),new RegExp(terminal));assert.equal(api.jobs.size,1);assert.equal(Object.keys(ui.w.NabuLexa.source().gloss).length,0);
  ui.click('[data-nabu="job"]');await until(()=>ui.w.document.querySelector('#nabu-dialog').textContent.includes('Generated help is unreviewed'));
  if(terminal==='uncertain')await assert.rejects(ui.w.NabuLexa.generate('term-cards',[{start:0,end:2}]),/previous generation/);
  assert.equal(api.requests.filter(x=>x.path.endsWith('/run')).length,1);
 }finally{ui.close();}
});
