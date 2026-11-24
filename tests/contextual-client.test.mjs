import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {LexaClient} from '../public/lexa-client.js';
import {createContextualClient} from '../public/contextual-client.js';
import {contextualProjection} from '../public/contextual-grammar.js';
import {sourceDigest} from '../public/lexa-core.js';
import {LANGUAGES} from '../public/nabu-core.js';
import fixtures from '../public/contextual-grammar-fixtures.json' with {type:'json'};

const copy=value=>structuredClone(value);
const id=value=>'00000000-0000-4000-8000-'+String(value).padStart(12,'0');
const ROOT='/api/lexa/contextual-grammar';
const seed=fixtures.entries.find(entry=>entry.id==='ru-net-gen');
const response=value=>({ok:true,status:200,json:async()=>copy(value)});
function memory(){const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key),data};}

function setup(entry=seed,{observeSelection=true}={}){
  const source={id:'reader-document',language:entry.language,text:entry.frame,status:{},
    _nabu:{documentId:id(1),revision:7,sourceHash:createHash('sha256').update(entry.frame).digest('hex'),
      sourceRef:{contentId:'context-fixture-'+entry.language,version:3,language:entry.language}}};
  const start=entry.frame.indexOf(entry.target),session={user:{id:'alice',handle:'alice'},csrf:'alice-csrf'};
  const s={source,serverSource:copy(source),selection:[{start,end:start+entry.target.length}],output:'en',
    session,requests:[],receipts:new Map(),memory:memory(),transform:value=>value,lose:null,assignedVariant:'gloss-only'};
  let requestNumber=0,receiptNumber=100,gate=null;
  s.defer=path=>{
    let enter,release;
    const reached=new Promise(resolve=>enter=resolve),waiting=new Promise(resolve=>release=resolve);
    gate={path,enter,waiting};return {reached,release};
  };
  s.fetcher=async(path,options={})=>{
    const body=options.body?JSON.parse(options.body):null;
    if(path!=='/api/session'){
      s.requests.push({path,body,headers:options.headers,signal:options.signal});
      assert.equal(options.headers['X-Nabu-Account'],session.user.id);
      assert.equal(options.headers['X-CSRF-Token'],session.csrf);
    }
    if(gate?.path===path){const current=gate;gate=null;current.enter();await current.waiting;}
    if(path==='/api/session')return response(session);
    let result=s.receipts.get(body.requestId);
    if(!result){
      if(path===ROOT+'/analyses'){
        const range={start:body.spans[0].start,end:body.spans.at(-1).end};
        const analysis=contextualProjection(s.serverSource,range,body.variant,body.modality,
          {outputLanguage:body.outputLanguage,targetSpans:body.spans});
        analysis.binding=copy(s.serverSource._nabu);
        result={schemaVersion:1,presentationId:id(++receiptNumber),analysis,learningEvidenceCreated:false,masteryUpdated:false};
      }else if(path===ROOT+'/events')result={recorded:true,learningEvidenceCreated:false,masteryUpdated:false};
      else if(path===ROOT+'/episodes')result={schemaVersion:1,learningEvidenceCreated:false,masteryUpdated:false,humanLearningValidated:false,
        episode:{id:id(++receiptNumber),language:s.serverSource.language,modality:'reading',constructionId:body.constructionId,
          outputLanguage:body.outputLanguage,assignedVariant:s.assignedVariant,assessmentMode:'unscored',binding:copy(s.serverSource._nabu),
          startedAt:1000,trainingCompletedAt:null,nextDayEligibleAt:null}};
      else if(path.endsWith('/complete')){
        const episodeId=path.split('/').at(-2),prior=[...s.receipts.values()].find(value=>value.episode?.id===episodeId);
        assert.ok(prior);result=copy(prior);result.episode.trainingCompletedAt=2000;result.episode.nextDayEligibleAt=86402000;
      }else throw Error('Unexpected endpoint '+path);
      s.receipts.set(body.requestId,copy(result));
    }
    if(s.lose===path){s.lose=null;throw Error('Connection lost after acceptance');}
    return response(s.transform(copy(result),path));
  };
  s.client=new LexaClient({fetcher:s.fetcher,storage:s.memory,uuid:()=>id(++requestNumber+1000)});
  s.client.setSession(copy(session));
  s.context=createContextualClient({client:s.client,getSource:()=>s.source,getOutputLanguage:()=>s.output,
    ...(observeSelection?{getSelection:()=>s.selection}:{})});
  s.pending=()=>JSON.parse(s.memory.getItem(s.client.key('commands'))||'{}');
  return s;
}

test('fetching help returns an immutable validated presentation and no display or learning event',async()=>{
  const s=setup(),original=copy(s.source);
  const view=await s.context.analyze(s.selection,'gloss-highlight-rule');
  assert.equal(view.analysis.sourceSnapshotHash,sourceDigest(original.text));
  assert.deepEqual(view.analysis.binding,original._nabu);
  assert.equal(view.analysis.outputLanguage,'en');assert.equal(view.analysis.modality,'reading');
  assert.equal(s.requests.length,1);assert.equal(s.requests[0].path,ROOT+'/analyses');
  assert.deepEqual(s.requests[0].body.spans,s.selection);
  assert.equal(s.requests[0].body.expectedRevision,7);
  assert.equal(view.analysis.learningEvidenceCreated,false);assert.equal(view.analysis.masteryUpdated,false);
  assert.deepEqual(s.source,original);assert.deepEqual(s.pending(),{});
  assert.throws(()=>{view.analysis.binding.revision=99;},TypeError);
});

test('only explicit actual display of a supplied nonempty part creates a bound event, once per part',async()=>{
  const s=setup(),view=await s.context.analyze(s.selection,'gloss-highlight-rule');
  const first=s.context.recordDisplayed(view,'cue-highlight'),duplicate=s.context.recordDisplayed(view,'cue-highlight');
  assert.equal(first,duplicate);await first;await s.context.recordDisplayed(view,'cue-highlight');
  await s.context.recordDisplayed(view,'gloss');await s.context.recordDisplayed(view,'explanation');
  const events=s.requests.filter(request=>request.path.endsWith('/events'));
  assert.equal(events.length,3);
  for(const {body} of events){
    assert.equal(body.presentationId,view.presentationId);assert.equal(body.variant,view.analysis.variant);
    assert.equal(body.modality,view.analysis.modality);assert.equal(body.sourceHash,s.source._nabu.sourceHash);
    assert.equal(body.start,s.selection[0].start);assert.equal(body.end,s.selection[0].end);
    for(const key of ['responseCorrect','isFreshItem','masteryUpdated','assistanceUsed'])assert.equal(Object.hasOwn(body,key),false);
  }
  assert.throws(()=>s.context.recordDisplayed({...view},'gloss'),error=>error.status===422);
  assert.throws(()=>s.context.recordDisplayed(view,'unaided-response'),error=>error.status===422);
  assert.throws(()=>s.context.recordDisplayed(view,'audio-replay'),error=>error.status===422);
});

test('empty or withheld assistance cannot be reported as displayed',async()=>{
  const s=setup(),view=await s.context.analyze(s.selection,'gloss-only');
  assert.throws(()=>s.context.recordDisplayed(view,'cue-highlight'),error=>error.status===422);
  assert.throws(()=>s.context.recordDisplayed(view,'explanation'),error=>error.status===422);
  assert.equal(s.requests.length,1);
  const plain=setup({language:'en',frame:'A quiet unknown phrase.',target:'unknown'});
  const fallback=await plain.context.analyze(plain.selection);
  assert.equal(fallback.analysis.meaning,null);
  assert.throws(()=>plain.context.recordDisplayed(fallback,'gloss'),error=>error.status===422);
});

for(const [code] of LANGUAGES){
  test('connected selection and explanation contract covers '+code,async()=>{
    const entry=fixtures.entries.find(value=>value.language===code);assert.ok(entry);
    const s=setup(entry),view=await s.context.analyze(s.selection,'gloss-highlight-rule');
    assert.equal(view.analysis.language,code);assert.equal(view.analysis.outputLanguage,'en');
    assert.equal(view.analysis.selection.text,entry.target);assert.equal(s.requests.length,1);
  });
}

test('UTF-16 disjoint spans are kept separately from their enclosing range',async()=>{
  const text='😀 Je ne vois pas le livre.',s=setup({language:'fr',frame:text,target:'ne'});
  s.selection=[{start:text.indexOf('ne'),end:text.indexOf('ne')+2},{start:text.indexOf('pas'),end:text.indexOf('pas')+3}];
  const view=await s.context.analyze(s.selection,'gloss-highlight-rule');
  assert.deepEqual(s.requests[0].body.spans,s.selection);assert.equal(view.analysis.selection.discontinuous,true);
  assert.deepEqual(view.analysis.targetSpans.map(({start,end})=>({start,end})),s.selection);
  await s.context.recordDisplayed(view,'cue-highlight');
  assert.equal(s.requests[1].body.start,s.selection[0].start);assert.equal(s.requests[1].body.end,s.selection[1].end);
  await assert.rejects(s.context.analyze([{start:1,end:2}]),error=>error.status===422);
});

test('lost analysis receipts retain the original UUID and request body through the real durable outbox',async()=>{
  const s=setup();s.lose=ROOT+'/analyses';
  await assert.rejects(s.context.analyze(s.selection),/Connection lost/);
  const saved=Object.values(s.pending());assert.equal(saved.length,1);
  const view=await s.context.analyze(s.selection);
  assert.deepEqual(s.requests[1].body,s.requests[0].body);assert.equal(view.presentationId,id(101));
  assert.deepEqual(s.pending(),{});assert.equal(s.requests.some(request=>request.path.endsWith('/events')),false);
});

test('lost display receipts retry the same event without counting another exposure',async()=>{
  const s=setup(),view=await s.context.analyze(s.selection);s.lose=ROOT+'/events';
  await assert.rejects(s.context.recordDisplayed(view,'cue-highlight'),/Connection lost/);
  const pending=Object.values(s.pending())[0];assert.ok(pending.requestId);
  await s.context.recordDisplayed(view,'cue-highlight');
  assert.deepEqual(s.requests[2].body,s.requests[1].body);assert.deepEqual(s.pending(),{});
  assert.equal([...s.receipts.values()].filter(value=>value.recorded).length,1);
});

for(const [name,change] of [
  ['text',s=>{s.source.text+=' changed';}],
  ['revision',s=>{s.source._nabu.revision++;}],
  ['source hash',s=>{s.source._nabu.sourceHash='b'.repeat(64);}],
  ['source reference',s=>{s.source._nabu.sourceRef.version++;}],
  ['document',s=>{s.source._nabu.documentId=id(99);}],
  ['source language',s=>{s.source.language='fr';}],
  ['output language',s=>{s.output='ar';}],
  ['selection',s=>{s.selection=[{start:0,end:1}];}],
  ['media metadata',s=>{s.source.media={url:'https://example.test/changed.mp3'};}],
  ['transcript metadata',s=>{s.source.segments=[{id:'changed'}];}]
]){
  test('late '+name+' change discards analysis and prevents old display writes',async()=>{
    const s=setup(),gate=s.defer(ROOT+'/analyses'),pending=s.context.analyze(s.selection);
    await gate.reached;change(s);gate.release();await assert.rejects(pending,error=>error.code==='LEXA_STALE');
    assert.equal(s.requests.length,1);
    const before=setup(),view=await before.context.analyze(before.selection);
    change(before);assert.throws(()=>before.context.recordDisplayed(view,'cue-highlight'),error=>error.code==='LEXA_STALE');
    assert.equal(before.requests.length,1);
  });
}

test('a changed source during session preflight stops dispatch',async()=>{
  const s=setup(),gate=s.defer('/api/session'),pending=s.context.analyze(s.selection);
  await gate.reached;s.source._nabu.revision++;gate.release();
  await assert.rejects(pending,error=>error.code==='LEXA_STALE');assert.equal(s.requests.length,0);
});

test('a newer selection supersedes a pending response even without a selection getter',async()=>{
  const s=setup(seed,{observeSelection:false}),gate=s.defer(ROOT+'/analyses'),old=s.context.analyze(s.selection);
  await gate.reached;const latest=await s.context.analyze([{start:0,end:1}]);
  gate.release();await assert.rejects(old,error=>error.code==='LEXA_STALE');
  assert.equal(latest.analysis.selection.start,0);assert.equal(latest.analysis.selection.end,1);
});

for(const action of ['invalidate','close']){
  test(action+' cancels late application and old presentation events',async()=>{
    const s=setup(),gate=s.defer(ROOT+'/analyses'),pending=s.context.analyze(s.selection);
    await gate.reached;s.context[action]();gate.release();await assert.rejects(pending,error=>error.code==='LEXA_STALE');
    if(action==='close')await assert.rejects(s.context.analyze(s.selection),error=>error.code==='LEXA_STALE');
    else assert.ok((await s.context.analyze(s.selection)).presentationId);
    const other=setup(),view=await other.context.analyze(other.selection);other.context[action]();
    assert.throws(()=>other.context.recordDisplayed(view,'cue-highlight'),error=>error.code==='LEXA_STALE');
  });
}

test('account switches and same-account credential rotation invalidate old handles',async()=>{
  for(const mode of ['account','csrf']){
    const s=setup(),view=await s.context.analyze(s.selection),gate=s.defer(ROOT+'/analyses');
    const pending=s.context.analyze(s.selection);await gate.reached;
    if(mode==='account')s.session.user={id:'bob',handle:'bob'};
    s.session.csrf='rotated';s.client.setSession(copy(s.session));gate.release();
    await assert.rejects(pending,error=>error.code==='LEXA_STALE');
    assert.throws(()=>s.context.recordDisplayed(view,'cue-highlight'),error=>error.code==='LEXA_STALE');
    assert.equal(s.memory.getItem('nabu-lexa:account:bob:commands'),null);
  }
});

for(const [name,mutate] of [
  ['binding',value=>{value.analysis.binding.revision++;}],
  ['missing binding',value=>{delete value.analysis.binding;}],
  ['source hash',value=>{value.analysis.sourceSnapshotHash='0'.repeat(64);}],
  ['selection',value=>{value.analysis.selection.text='invented';}],
  ['output',value=>{value.analysis.outputLanguage='ar';}],
  ['variant',value=>{value.analysis.variant='gloss-only';}],
  ['modality',value=>{value.analysis.modality='listening';}],
  ['mastery',value=>{value.masteryUpdated=true;}],
  ['presentation id',value=>{value.presentationId='not-a-server-identity';}]
]){
  test('invalid '+name+' receipt preserves its retry identity and cannot become a presentation',async()=>{
    const s=setup();s.transform=value=>{mutate(value);return value;};
    await assert.rejects(s.context.analyze(s.selection),error=>error.code==='CONTEXT_INVALID_RECEIPT'&&error.status===503);
    assert.equal(Object.keys(s.pending()).length,1);
    s.transform=value=>value;await s.context.analyze(s.selection);
    assert.deepEqual(s.requests[1].body,s.requests[0].body);assert.deepEqual(s.pending(),{});
  });
}

test('display receipts cannot claim mastery and remain retryable after invalid success',async()=>{
  const s=setup(),view=await s.context.analyze(s.selection);
  s.transform=(value,path)=>path.endsWith('/events')?{...value,masteryUpdated:true}:value;
  await assert.rejects(s.context.recordDisplayed(view,'cue-highlight'),error=>error.code==='CONTEXT_INVALID_RECEIPT');
  assert.equal(Object.keys(s.pending()).length,1);s.transform=value=>value;
  await s.context.recordDisplayed(view,'cue-highlight');assert.deepEqual(s.requests[1].body,s.requests[2].body);
});

test('incomplete binding, unsupported output and invalid spans never dispatch',async()=>{
  for(const mutate of [s=>{delete s.source._nabu;},s=>{delete s.source._nabu.sourceRef;},s=>{s.output='xx';},s=>{s.selection=[];}]){
    const s=setup();mutate(s);await assert.rejects(s.context.analyze(s.selection),error=>error.status===422);assert.equal(s.requests.length,0);
  }
});

test('episode helpers preserve source binding and accept only the server assigned study arm',async()=>{
  const s=setup(),view=await s.context.analyze(s.selection,'gloss-highlight-rule');
  const episode=await s.context.beginEpisode(view,seed.constructionId);
  assert.equal(episode.episode.assignedVariant,'gloss-only');assert.equal(episode.learningEvidenceCreated,false);
  assert.equal(await s.context.beginEpisode(view,seed.constructionId),episode);
  const completed=await s.context.completeEpisode(episode);
  assert.equal(completed.episode.id,episode.episode.id);assert.equal(completed.episode.assignedVariant,'gloss-only');
  assert.equal(completed.episode.nextDayEligibleAt-completed.episode.trainingCompletedAt,86400000);
  assert.equal(await s.context.completeEpisode(episode),completed);
  assert.equal(s.requests.length,3);assert.equal(s.requests.some(request=>request.path.endsWith('/events')),false);
  assert.deepEqual(s.requests[2].body.sourceRef,s.source._nabu.sourceRef);
  assert.throws(()=>s.context.beginEpisode(view,'invented-construction'),error=>error.status===422);
  assert.throws(()=>s.context.completeEpisode(copy(episode)),error=>error.status===422);
  s.source._nabu.revision++;
  assert.throws(()=>s.context.completeEpisode(episode),error=>error.code==='LEXA_STALE');
});

test('Python server projection passes the same connected client validator',async()=>{
  const s=setup();s.output='ar';
  const root=fileURLToPath(new URL('..',import.meta.url));
  const script="import json,sys\nfrom contextual_grammar import project_occurrence\ns=json.load(sys.stdin)\np=project_occurrence(s['source'],s['spans'][0]['start'],s['spans'][-1]['end'],target_spans=s['spans'],output_language=s['output'],variant='gloss-highlight-rule',binding=s['source']['_nabu'])\nprint(json.dumps(p))";
  const child=spawnSync('python',['-c',script],{cwd:root,encoding:'utf8',input:JSON.stringify({source:s.source,spans:s.selection,output:s.output})});
  assert.equal(child.status,0,child.stderr);const actual=JSON.parse(child.stdout);
  s.transform=(value,path)=>path.endsWith('/analyses')?{...value,analysis:actual}:value;
  const view=await s.context.analyze(s.selection,'gloss-highlight-rule');
  assert.equal(view.analysis.outputLanguage,'ar');assert.equal(view.analysis.selection.text,seed.target);
  await s.context.recordDisplayed(view,'cue-highlight');assert.equal(s.requests.length,2);
});
