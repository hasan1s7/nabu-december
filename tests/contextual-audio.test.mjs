import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {checkListeningView,fetchReplayBytes,createListeningController} from '../public/contextual-audio.js';

const clone=x=>structuredClone(x), hash=x=>createHash('sha256').update(x).digest('hex');
const binding={documentId:'doc-1',revision:1,sourceHash:'a'.repeat(64),sourceRef:{contentId:'own:1',version:1,language:'en'}};
const token='t'.repeat(32), bytes=new Uint8Array([1,2,3,4]);
function view() {
  return {schemaVersion:1,sessionId:'session-1',revision:1,modality:'listening',variant:'gloss-highlight',
    status:'open',binding:clone(binding),phase:'audio-first',captions:null,playback:null,playbackCount:0,
    assistance:{captionsUsed:false,replayUsed:false,assistanceUsed:false},learningEvidenceCreated:false,masteryUpdated:false,
    audio:{schemaVersion:1,status:'provided-cue',granularity:'subtitle-cue',startSeconds:2,endSeconds:4,
      binding:clone(binding),media:{kind:'audio',url:'https://example.invalid/audio.wav',mimeType:'audio/wav'},
      mediaIdentity:'b'.repeat(64),transcriptIdentity:'c'.repeat(64),timingIdentity:'d'.repeat(64),clipIdentity:'e'.repeat(64),
      alignmentVerified:false,mediaContentHash:null,requiresMediaIntegrity:false,review:null,cueCount:1,
      availability:'client-must-load',note:'Replay covers complete subtitle cues; word-level alignment is not inferred.',
      verificationNote:'Supplied timing is not proof of transcript/audio correspondence.',learningEvidenceCreated:false,masteryUpdated:false}};
}
function requestView() {
  const value=view();value.revision=2;value.playback={token,kind:'initial',expiresAt:Date.now()+120000,clipIdentity:value.audio.clipIdentity};return value;
}
function startedView() {const value=view();value.revision=3;value.playbackCount=1;return value;}
const fetchBytes=async()=>new Response(bytes);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};

test('audio-first contracts bind the source and reject transcript leakage',()=>{
  assert.equal(checkListeningView(view(),binding).phase,'audio-first');
  assert.throws(()=>checkListeningView(view(),{...binding,revision:2}),/another source/);
  for(const [where,key] of [['root','selection'],['root','meaning'],['audio','targetSpans'],['audio','cueIds']]){
    const value=view();(where==='root'?value:value.audio)[key]='hidden answer';
    assert.throws(()=>checkListeningView(value,binding),/Hidden source/);
  }
  const leaked=view();leaked.captions=[{text:'hidden answer',start:0,end:13}];
  assert.throws(()=>checkListeningView(leaked,binding),/absent/);
  const forged=view();forged.audio.media.url='https://name:secret@example.invalid/audio';
  assert.throws(()=>checkListeningView(forged,binding),/without credentials/);
});

test('only an explicit caption phase can contain text, with assistance marked',()=>{
  const value=view();value.phase='captions-open';value.captions=[{id:'cue-1',text:'Example',start:0,end:7}];
  assert.throws(()=>checkListeningView(value,binding),/assistance receipt/);
  value.assistance.captionsUsed=true;value.assistance.assistanceUsed=true;
  assert.equal(checkListeningView(value,binding).captions[0].text,'Example');
});

test('media fetching omits credentials and verifies the actual bytes',async()=>{
  let options;
  const audio=view().audio;audio.status='reviewed-cue';audio.alignmentVerified=true;
  audio.requiresMediaIntegrity=true;audio.mediaContentHash=hash(bytes);
  const result=await fetchReplayBytes(audio,{fetcher:async(url,opts)=>{options=opts;return new Response(bytes);}});
  assert.deepEqual(result.bytes,bytes);assert.equal(result.mediaContentHash,hash(bytes));
  assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.redirect,'error');
  await assert.rejects(fetchReplayBytes({...audio,mediaContentHash:'0'.repeat(64)},{fetcher:fetchBytes}),/differs from the reviewed/);
});

test('a bounded streaming fetch aborts excess bytes and refuses empty media',async()=>{
  let cancelled=false;
  const response={ok:true,headers:new Headers(),body:{getReader:()=>({read:async()=>({done:false,value:bytes}),cancel:async()=>{cancelled=true;}})}};
  await assert.rejects(fetchReplayBytes(view().audio,{fetcher:async()=>response,maxBytes:3}),/byte limit/);
  assert.equal(cancelled,true);
  await assert.rejects(fetchReplayBytes(view().audio,{fetcher:async()=>new Response(new Uint8Array())}),/empty/);
  await assert.rejects(fetchReplayBytes(view().audio,{fetcher:async()=>new Response(bytes,{headers:{'Content-Length':'999'}}),maxBytes:4}),/byte limit/);
});

test('playback receipt is sent only after the playback adapter reports actual start',async()=>{
  const playing=deferred(),entered=deferred(),commands=[];
  const controller=createListeningController({expectedBinding:binding,accountKey:'alice',fetcher:fetchBytes,
    sendAction:async command=>{commands.push(command);return command.action==='play'?requestView():startedView();},
    playBytes:async clip=>{assert.deepEqual(clip.bytes,bytes);assert.equal(clip.startSeconds,2);entered.resolve();await playing.promise;}});
  controller.accept(view());const work=controller.play();await entered.promise;
  assert.deepEqual(commands.map(x=>x.action),['play']);assert.equal(controller.getState().playbackCount,0);
  playing.resolve();await work;
  assert.deepEqual(commands.map(x=>x.action),['play','playback-started']);
  assert.equal(commands[1].playbackToken,token);assert.equal(commands[1].mediaContentHash,hash(bytes));
  assert.ok(commands.every(x=>typeof x.requestId==='string'));assert.equal(controller.getState().playbackCount,1);
  assert.equal(commands[0].expectedSessionRevision,1);assert.equal(commands[1].expectedSessionRevision,2);
  assert.equal(commands[1].documentId,binding.documentId);assert.equal(commands[1].sourceHash,binding.sourceHash);
  assert.equal(commands[1].expectedRevision,binding.revision);assert.deepEqual(commands[1].sourceRef,binding.sourceRef);
});

test('load failure records failure and never reports replay or hearing',async()=>{
  const commands=[];let played=false;
  const failure=view();failure.revision=3;
  const controller=createListeningController({expectedBinding:binding,fetcher:async()=>{throw Error('offline');},
    sendAction:async command=>{commands.push(command);return command.action==='play'?requestView():failure;},
    playBytes:async()=>{played=true;}});
  controller.accept(view());await assert.rejects(controller.play(),/offline/);
  assert.equal(played,false);assert.deepEqual(commands.map(x=>x.action),['play','playback-failed']);
  assert.equal(controller.getState().playbackCount,0);
});

test('an account/source change cancels late load without sending under the new account',async()=>{
  const load=deferred(),entered=deferred(),commands=[];let played=false,stops=0;
  const controller=createListeningController({expectedBinding:binding,accountKey:'alice',
    fetcher:async()=>{entered.resolve();return await load.promise;},
    sendAction:async command=>{commands.push(command);return requestView();},
    playBytes:async()=>{played=true;},stop:()=>{stops++;}});
  controller.accept(view());const work=controller.play();await entered.promise;
  controller.invalidate({...binding,revision:2},'bob');load.resolve(new Response(bytes));
  await assert.rejects(work,/cancelled|changed/);assert.equal(played,false);assert.equal(controller.getState(),null);
  assert.deepEqual(commands.map(x=>x.action),['play']);assert.ok(stops>=2);
});

test('closing prevents late audio start and does not emit a resume observation',async()=>{
  const load=deferred(),entered=deferred(),commands=[];let played=false;
  const closed=view();closed.revision=4;closed.status='closed';closed.phase='closed';
  const failed=view();failed.revision=3;
  const controller=createListeningController({expectedBinding:binding,
    fetcher:async()=>{entered.resolve();return await load.promise;},
    sendAction:async command=>{commands.push(command);return command.action==='close'?closed:command.action==='playback-failed'?failed:requestView();},
    playBytes:async()=>{played=true;}});
  controller.accept(view());const work=controller.play();await entered.promise;
  const stopped=assert.rejects(work,/cancelled/),closing=controller.action('close');load.resolve(new Response(bytes));
  await closing;await stopped;assert.equal(played,false);
  assert.equal(controller.getState().phase,'closed');assert.deepEqual(commands.map(x=>x.action),['play','playback-failed','close']);
});

test('late revisions and retroactive assistance removal are rejected',()=>{
  const controller=createListeningController({expectedBinding:binding,sendAction:async()=>{},playBytes:async()=>{}});
  const shown=view();shown.revision=3;shown.assistance={captionsUsed:true,replayUsed:false,assistanceUsed:true};
  controller.accept(shown);
  assert.throws(()=>controller.accept(view()),/late listening/);
  const retroactive=view();retroactive.revision=4;
  assert.throws(()=>controller.accept(retroactive),/late listening/);
});

test('a lost receipt is retried with its exact idempotency ID, never rewritten as playback failure',async()=>{
  const commands=[];let first=true;
  const controller=createListeningController({expectedBinding:binding,fetcher:fetchBytes,playBytes:async()=>{},
    sendAction:async command=>{commands.push(command);if(command.action==='play')return requestView();
      if(first){first=false;throw Error('response lost');}return startedView();}});
  controller.accept(view());await assert.rejects(controller.play(),/response lost/);
  const receipt=controller.getPendingConfirmation();assert.equal(receipt.action,'playback-started');
  assert.deepEqual(commands.map(x=>x.action),['play','playback-started']);
  await assert.rejects(controller.play(),/Reconcile/);
  await controller.retryConfirmation();assert.deepEqual(commands[1],commands[2]);
  assert.equal(controller.getPendingConfirmation(),null);assert.equal(controller.getState().playbackCount,1);
});

test('an expired/superseded client response cannot replace a different listening session',()=>{
  const controller=createListeningController({expectedBinding:binding,sendAction:async()=>{},playBytes:async()=>{}});
  controller.accept(view());const other=view();other.sessionId='session-2';other.revision=4;
  assert.throws(()=>controller.accept(other),/late listening/);
});

test('fresh assessment media and training request authority are separately bound',async()=>{
  const training={documentId:'training-document',revision:4,sourceHash:'f'.repeat(64),
    sourceRef:{contentId:'own:training',version:2,language:'en'}};
  const tagged=value=>({...value,requestBinding:clone(training),attemptId:'assessment-1',episodeId:'episode-1'});
  assert.throws(()=>checkListeningView(tagged(view()),binding),error=>error.code==='STALE_LISTENING_AUTHORITY');
  assert.equal(checkListeningView(tagged(view()),binding,training).binding.documentId,binding.documentId);
  assert.throws(()=>checkListeningView(view(),binding,training),error=>error.code==='STALE_LISTENING_AUTHORITY');
  const commands=[];
  const controller=createListeningController({expectedBinding:binding,expectedRequestBinding:training,
    accountKey:'alice',fetcher:fetchBytes,playBytes:async()=>{},
    sendAction:async command=>{commands.push(command);return tagged(command.action==='play'?requestView():startedView());}});
  controller.accept(tagged(view()));await controller.play();
  assert.equal(commands.length,2);
  for(const command of commands){
    assert.equal(command.documentId,training.documentId);assert.equal(command.expectedRevision,training.revision);
    assert.equal(command.sourceHash,training.sourceHash);assert.deepEqual(command.sourceRef,training.sourceRef);
  }
  assert.equal(controller.getState().audio.binding.documentId,binding.documentId);
  const changed=tagged(startedView());changed.revision=4;changed.requestBinding.revision++;
  assert.throws(()=>controller.accept(changed),error=>error.code==='STALE_LISTENING_AUTHORITY');
  controller.invalidate(binding,'alice',changed.requestBinding);assert.equal(controller.accept(changed).revision,4);
});

test('switching request authority cancels an in-flight fresh-media load',async()=>{
  const training={...clone(binding),documentId:'training-document'},loading=deferred(),entered=deferred(),commands=[];
  const tagged=value=>({...value,requestBinding:clone(training)});
  const controller=createListeningController({expectedBinding:binding,expectedRequestBinding:training,accountKey:'alice',
    fetcher:async()=>{entered.resolve();return loading.promise;},playBytes:async()=>assert.fail('stale media must not play'),
    sendAction:async command=>{commands.push(command);return tagged(requestView());}});
  controller.accept(tagged(view()));const playing=controller.play();await entered.promise;
  controller.invalidate(binding,'alice',{...training,revision:2});loading.resolve(new Response(bytes));
  await assert.rejects(playing,/cancelled|changed/);assert.equal(commands.length,1);
  assert.equal(commands[0].documentId,training.documentId);assert.equal(controller.getState(),null);
});

test('reload reconciliation preserves uncertainty and exact retry identity without claiming playback',async()=>{
  const commands=[];let lost=true;
  const uncertain=view();uncertain.revision=3;uncertain.assistance.playbackUnconfirmed=true;uncertain.assistance.assistanceUsed=true;
  const closed=clone(uncertain);closed.revision=4;closed.status='closed';closed.phase='closed';
  const controller=createListeningController({expectedBinding:binding,playBytes:async()=>assert.fail('reconciliation must not play media'),
    sendAction:async command=>{commands.push(command);if(command.action==='close')return closed;
      if(lost){lost=false;throw Error('lost reconciliation');}return uncertain;}});
  controller.accept(requestView());
  await assert.rejects(controller.play(),/Reconcile/);await assert.rejects(controller.action('close'),/Reconcile/);
  assert.equal(commands.length,0);assert.equal(controller.getState().playback.token,token);
  await assert.rejects(controller.reconcilePending(),/lost reconciliation/);
  assert.equal(controller.getPendingReconciliation().action,'playback-unconfirmed');
  await controller.retryConfirmation();assert.deepEqual(commands[0],commands[1]);
  assert.equal(controller.getState().playbackCount,0);assert.equal(controller.getState().assistance.playbackUnconfirmed,true);
  assert.equal(controller.getPendingReconciliation(),null);
  const erased=view();erased.revision=4;
  assert.throws(()=>controller.accept(erased),/late listening/);
  await controller.action('close');assert.equal(controller.getState().assistance.assistanceUsed,true);
});

test('reconcilePending retries a known actual-start acknowledgment instead of relabeling it',async()=>{
  const commands=[];let lost=true;
  const controller=createListeningController({expectedBinding:binding,fetcher:fetchBytes,playBytes:async()=>{},
    sendAction:async command=>{commands.push(command);if(command.action==='play')return requestView();
      if(lost){lost=false;throw Error('lost start');}return startedView();}});
  controller.accept(view());await assert.rejects(controller.play(),/lost start/);
  await controller.reconcilePending();
  assert.deepEqual(commands.map(command=>command.action),['play','playback-started','playback-started']);
  assert.deepEqual(commands[1],commands[2]);assert.equal(controller.getState().playbackCount,1);
});

test('a lost genuine failure receipt retains its identity and cannot strand the session',async()=>{
  const commands=[];let lost=true;
  const failed=view();failed.revision=3;
  const controller=createListeningController({expectedBinding:binding,fetcher:async()=>{throw Error('load failed');},
    playBytes:async()=>assert.fail('failed load cannot start playback'),
    sendAction:async command=>{commands.push(command);if(command.action==='play')return requestView();
      if(lost){lost=false;throw Error('failure receipt lost');}return failed;}});
  controller.accept(view());await assert.rejects(controller.play(),/load failed/);
  assert.equal(controller.getPendingReconciliation().action,'playback-failed');
  await controller.reconcilePending();
  assert.deepEqual(commands.map(command=>command.action),['play','playback-failed','playback-failed']);
  assert.deepEqual(commands[1],commands[2]);assert.equal(controller.getState().playback,null);
  assert.equal(controller.getState().assistance.assistanceUsed,false);
  assert.equal(controller.getPendingReconciliation(),null);
});
