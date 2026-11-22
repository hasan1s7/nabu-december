/** Actual shared learner UI + command adapter. HTTP is a deterministic fixture;
 * authored tasks, scoring, assistance, model projection and Moments are real.
 * This does not certify browser layout, installed Chrome, or learning gains. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {LANGUAGES} from '../public/nabu-core.js';
import {mountCircuitExperience} from '../public/nabu-circuit-ui.js';
import {createCircuitClient} from '../public/nabu-circuit-client.js';
import {circuitCatalogue,circuitSnapshot,circuitTask,circuitSupport,circuitMoments} from '../public/nabu-circuit-core.js';
import {supportTask} from '../public/nabu-support-tasks.js';
import {createSupportFixture} from '../tools/support_cycle_fixtures.mjs';

const A='circuit-user-a-0001',B='circuit-user-b-0002';
const defaults={unsolicitedEnabled:false,maxPerSession:3,maxSecondsPerSession:90,minGapMs:120000,allowAudio:true,
  directions:['reading','listening','writing','speaking'],goalMode:'understand'};
const clone=value=>structuredClone(value);
const httpError=(status,message='private server detail')=>Object.assign(new Error(message),{status});
async function until(predicate,label='condition') {
  for(let i=0;i<300;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,4));}
  assert.fail('Timed out: '+label);
}
function fixture({onLookup=null,signedIn=true,dayOne=false}={}) {
  const dom=new JSDOM('<main id="host"></main>',{url:'http://nabu.test/learn',pretendToBeVisual:true});
  const window=dom.window,document=window.document,root=document.getElementById('host');window.scrollTo=()=>{};
  const f=createSupportFixture({actor:{userId:A,tenantId:null},at:Date.UTC(2026,10,19,12)});
  const b={actor:signedIn?{userId:A,tenantId:null}:null,prefs:clone(defaults),revision:0,sources:new Map(),moments:[],attempts:new Map(),calls:[],
    deferSnapshot:null,deferIntake:null,failReveal:false,deferPrepare:null,deferStart:null,deferCancel:null,failCancel:false,pending:new Map(),reveals:[],feedbackFailure:false,deferFeedback:null,feedback:[],
    workspaces:new Map(),workspaceFailure:false,deferWorkspace:null};
  const catalogue=circuitCatalogue();
  if(dayOne)catalogue.features={workspace:{schemaVersion:1,method:'PUT'},goal:{schemaVersion:1,method:'POST'}};
  function workspaceFor(actor){
    if(!b.workspaces.has(actor.userId))b.workspaces.set(actor.userId,{revision:0,goal:null,intentContext:{immediateIntent:null},
      workspace:{space:'read',productMode:null,sourceRef:null,position:{selectionStart:null,selectionEnd:null,seconds:null,scrollFraction:null},intentRef:null,explanationLanguage:null,minutes:null}});
    return b.workspaces.get(actor.userId);
  }
  function sourceFor(contentId){return catalogue.scenes.find(s=>s.contentId===contentId)||b.sources.get(contentId);}
  function snapshot(body,actor=b.actor) {
    const source=b.sources.get(body.contentId);if(source&&source.owner!==actor.userId)throw httpError(404);
    return circuitSnapshot({actor,events:[...b.moments,...f.events],now:f.now+1,source,
      contentId:body.contentId,language:body.language,context:{...body.context,directions:b.prefs.directions},preferences:b.prefs});
  }
  function output(attempt){return {id:attempt.id,revision:attempt.revision,status:attempt.status,readOnly:attempt.readOnly,
    task:clone(attempt.task),supports:clone(attempt.supports),result:clone(attempt.result)};}
  async function transport(call) {
    b.calls.push(clone({...call,signal:undefined}));const {path,method,body,actor}=call;
    if(!b.actor||actor.userId!==b.actor.userId)throw httpError(401);
    if(path==='/catalogue')return catalogue;
    if(path==='/workspace'){
      const value=workspaceFor(actor);
      if(method==='PUT'){
        if(b.workspaceFailure)throw httpError(503);
        assert.equal(body.expectedRevision,value.revision);value.workspace=clone(body.workspace);value.revision++;
        if(b.deferWorkspace){const deferred=b.deferWorkspace;b.deferWorkspace=null;return deferred(clone(value));}
      }
      return clone(value);
    }
    if(path==='/goal'){
      const value=workspaceFor(actor),old=value.intentContext.immediateIntent;
      if(JSON.stringify(body.expectedIntentRef)!==JSON.stringify(old?{id:old.id,revision:old.revision}:null))throw httpError(409);
      const intent=body.goal?{id:old?.id||randomUUID(),revision:(old?.revision||0)+1,immediateActivity:body.goal.activity}:null;
      value.intentContext={immediateIntent:intent};value.goal=clone(body.goal);
      return {intent,intentContext:clone(value.intentContext),goal:clone(body.goal),learningEvidenceCreated:false};
    }
    if(path==='/feedback'){
      if(b.feedbackFailure)throw httpError(503,'PRIVATE FEEDBACK FAILURE');
      b.feedback.push(clone(body));const result={id:randomUUID(),receivedAt:Date.now(),status:'received'};
      if(b.deferFeedback){const deferred=b.deferFeedback;b.deferFeedback=null;return deferred(result);}return result;
    }
    if(path==='/preferences'){
      if(method==='PUT'){assert.equal(body.expectedRevision,b.revision);b.prefs=clone(body.preferences);b.revision++;}
      return {preferences:clone(b.prefs),revision:b.revision};
    }
    if(path==='/snapshot'){
      const value=snapshot(body,actor);
      if(b.modelReason)value.selected.reasonCodes=[...value.selected.reasonCodes,'conditional-model-task-choice'];
      if(b.deferSnapshot){const deferred=b.deferSnapshot;b.deferSnapshot=null;return deferred(value);}
      return value;
    }
    if(path==='/intake'){
      const start=body.selectionStart??0,end=body.selectionEnd??body.text.length;
      const hash=createHash('sha256').update(JSON.stringify([body.language,body.text,start,end])).digest('hex');
      const source={contentId:'moment:own:'+hash,language:body.language,text:body.text,title:body.title,selectedText:body.text.slice(start,end),
        offset:start,endOffset:end,pieceId:hash,version:1,origin:'learner',owner:actor.userId,seconds:body.seconds??null,sourceUrl:body.sourceUrl||null};
      b.sources.set(source.contentId,source);const projected=snapshot({contentId:source.contentId,language:source.language,context:{}},actor);
      const result={contentId:source.contentId,source,card:projected.card,snapshot:projected};
      if(b.deferIntake){const deferred=b.deferIntake;b.deferIntake=null;return deferred(result);}return result;
    }
    if(path==='/keep'){
      const source=b.sources.get(body.contentId),at=++f.now;
      b.moments.push({id:body.requestId,kind:'moment',contentId:body.contentId,version:1,at,
        moment:{schemaVersion:1,userId:actor.userId,action:'keep',mode:body.mode,source:source?{
          pieceId:source.pieceId,origin:'learner',title:source.title,text:source.selectedText,language:source.language,offset:source.offset,seconds:source.seconds}:null}});
      return {contentId:body.contentId,accepted:[body.requestId],mode:body.mode};
    }
    if(path.startsWith('/saved')){
      const moments=circuitMoments({actor,events:b.moments,now:f.now+1}).moments;
      const items=moments.map(m=>{const source=sourceFor(m.id);return {contentId:m.id,language:source.language,title:source.title,text:source.phrase||source.selectedText||source.text,
        phrase:source.phrase||source.selectedText,source,mode:m.mode,dueAt:m.dueAt,practiceAvailable:!!source.reviewedTasks};});
      return {items,total:items.length,nextOffset:null};
    }
    if(path==='/practice/start'){
      const c=f.begin(body.taskRef.id,{readOnly:body.readOnly===true}),attempt={id:randomUUID(),revision:1,status:'open',readOnly:body.readOnly===true,
        c,body:clone(body),task:circuitTask({taskRef:body.taskRef}),supports:[],result:null};b.attempts.set(attempt.id,attempt);
      const chosen=snapshot({...body,context:{goalMode:'practice',requested:true}},actor);
      if(b.modelReason)chosen.selected.reasonCodes=[...chosen.selected.reasonCodes,'conditional-model-task-choice'];
      const value={attempt:output(attempt),...(b.omitDecision?{}:{decision:{id:randomUUID(),result:chosen},recommendationFollowed:b.recommendationFollowed!==false})};
      if(b.deferStart){const deferred=b.deferStart;b.deferStart=null;return deferred(value);}return value;
    }
    const attemptRead=path.match(/^\/practice\/([^/]+)$/);
    if(method==='GET'&&attemptRead){const attempt=b.attempts.get(attemptRead[1]);if(!attempt)throw httpError(404);return {attempt:output(attempt)};}
    const action=path.match(/^\/practice\/([^/]+)\/(support|answer|cancel)$/);
    if(action){
      const attempt=b.attempts.get(action[1]);assert.ok(attempt);assert.equal(body.expectedRevision,attempt.revision);
      if(action[2]==='support'){
        if(b.failReveal)throw httpError(503,'SECRET SUPPORT TEXT');
        f.open(attempt.c,body.supportId);const support=circuitSupport({taskRef:attempt.task.taskRef,supportId:body.supportId}).support;
        attempt.supports.push(support);attempt.revision++;b.reveals.push(support);return {attempt:output(attempt),support};
      }
      if(action[2]==='cancel'){if(b.failCancel)throw httpError(503);attempt.status='cancelled';attempt.revision++;const value={attempt:output(attempt)};
        if(b.deferCancel){const deferred=b.deferCancel;b.deferCancel=null;return deferred(value);}return value;}
      assert.equal(attempt.readOnly,false);const event=f.respond(attempt.c,body.response);const row=f.project().rows.find(r=>r.eventId===event.id);
      attempt.status='answered';attempt.revision++;attempt.result={scoring:row.scoring,independent:row.independent,assistance:row.condition,learningClaim:null};
      return {attempt:output(attempt),result:attempt.result,snapshot:snapshot(attempt.body,actor)};
    }
    if(path==='/prepare'){
      const intervention={id:randomUUID(),revision:1,status:'prepared',requested:false,mode:'live'},decision={id:randomUUID(),result:snapshot(body,actor)};
      b.pending.set(intervention.id,{intervention,decision,body});const value={intervention:clone(intervention),decision};
      if(b.deferPrepare){const deferred=b.deferPrepare;b.deferPrepare=null;return deferred(value);}return value;
    }
    const lifecycle=path.match(/^\/interventions\/([^/]+)\/(deliver|cancel)$/);
    if(lifecycle){const saved=b.pending.get(lifecycle[1]);assert.ok(saved);saved.intervention.revision++;
      const result=snapshot(saved.body,actor);saved.intervention.status=lifecycle[2]==='cancel'?'cancelled':result.selected.action==='continue'?'cancelled':'delivered';
      return {intervention:clone(saved.intervention),decision:{id:randomUUID(),result}};}
    throw Error('Unexpected fixture call '+method+' '+path);
  }
  const client=createCircuitClient({transport,getActor:()=>b.actor});
  const app=mountCircuitExperience({root,client,onLookup,onAccountRequest:()=>{b.signInRequested=true;}});
  const findButton=(text,scope=root)=>[...scope.querySelectorAll('button')].find(n=>n.textContent.trim()===text);
  async function click(text,scope=root){const button=findButton(text,scope);assert.ok(button,'button '+text);assert.equal(button.disabled,false,'enabled '+text);button.click();await new Promise(resolve=>setTimeout(resolve,0));}
  return {window,document,root,b,f,client,app,findButton,click,transport,
    async ready(){await app.ready;},
    async openLanguage(language){const source=catalogue.scenes.find(s=>s.language===language);await app.openSource(source);return source;},
    async begin(){await click('Try a small check');await until(()=>root.querySelector('.ce-answer-form'),'practice form');},
    async correct(){const attempt=[...b.attempts.values()].findLast(a=>!a.readOnly&&a.status==='open');const i=attempt.c.task.correctChoice;
      const radio=root.querySelector(`.ce-answer-form input[value="${i}"]`);radio.checked=true;radio.dispatchEvent(new window.Event('change',{bubbles:true}));
      root.querySelector('.ce-answer-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await until(()=>root.querySelector('.ce-result'),'answer result');return attempt;},
    close(){app.destroy();client.dispose();window.close();}};
}

test('all registered languages have source, authored help, explicit Keep, real check and return paths',async()=>{
  const h=fixture();try{
    await h.ready();assert.deepEqual([...h.root.querySelector('.ce-source-controls select').options].map(o=>o.value),LANGUAGES.map(([code])=>code));
    for(const [language] of LANGUAGES){
      const source=await h.openLanguage(language),paragraph=h.root.querySelector('.ce-reading-text'),article=h.root.querySelector('.ce-passage');
      assert.equal(paragraph.lang,language);assert.equal(paragraph.textContent,source.text);
      await h.click('Help me understand');await until(()=>h.root.querySelector('.ce-explanation'),'authored help');
      assert.equal(h.root.querySelector('.ce-passage'),article,'help preserves reader node');
      await h.click('Keep for practice');await until(()=>h.findButton('Kept for practice'),'saved confirmation');assert.equal(h.root.querySelector('.ce-passage'),article);
      await h.begin();assert.equal(h.root.querySelector('.ce-read-space').hidden,true,'answer-bearing reader is hidden during practice');
      const attempt=await h.correct();assert.equal(attempt.task.language,language);assert.equal(attempt.result.scoring.score,1);
      await h.click('Back to my passage');await until(()=>!h.root.querySelector('.ce-read-space').hidden,'return to passage');
      assert.equal(h.root.querySelector('.ce-passage'),article,'practice return preserves source node');
      await h.app.setSpace('saved');const tile=h.root.querySelector(`[data-content-id="${source.contentId}"].ce-saved-card`);assert.ok(tile);
      await h.click('Read again',tile);await until(()=>h.app.state().contentId===source.contentId&&h.app.state().space==='read','saved source return');
      assert.equal(h.root.querySelector('.ce-reading-text').lang,language);
    }
    assert.equal(h.window.localStorage.length,0,'no private browser outbox introduced');
  }finally{h.close();}
});

test('Arabic Lens highlights use UTF-16 offsets and full context; private markup is inert',async()=>{
  const lookups=[];const h=fixture({onLookup:async value=>{lookups.push(value);return {text:'I do not understand',label:'Configured service · machine translation'};}});
  try{
    await h.ready();const text='🙂 ما بفهم <script>window.pwned=1</script> بس رح حاول';
    await h.app.openSource({language:'ar',text,title:'<img src=x onerror=alert(1)>',origin:'pasted'});
    const paragraph=h.root.querySelector('.ce-reading-text');assert.equal(paragraph.textContent,text);assert.equal(paragraph.querySelector('script,img'),null);
    const textNode=paragraph.querySelector('.ce-phrase span').firstChild;const range=h.document.createRange();range.setStart(textNode,3);range.setEnd(textNode,10);
    const selection=h.window.getSelection();selection.removeAllRanges();selection.addRange(range);paragraph.dispatchEvent(new h.window.MouseEvent('mouseup',{bubbles:true}));
    await h.click('Open selected phrase');await until(()=>lookups.length===1&&h.root.querySelector('.ce-explanation'),'selected lookup');
    const capture=h.b.calls.filter(c=>c.path==='/intake').at(-1).body;
    assert.equal(capture.text,text);assert.equal(capture.selectionStart,3);assert.equal(capture.selectionEnd,10);assert.equal(lookups[0].text,'ما بفهم');assert.equal(lookups[0].context,text);
    assert.equal(h.root.querySelector('.ce-card-phrase').textContent,'ما بفهم');assert.equal(h.root.querySelector('.ce-reading-text').dir,'auto');
    assert.match(h.root.textContent,/machine translation/);assert.equal(h.root.querySelector('script,img'),null);assert.equal(h.window.pwned,undefined);
    assert.equal(h.findButton('Try a small check').disabled,true,'lookup does not fabricate an exercise');
  }finally{h.close();}
});

test('failed help reveal stays hidden and actual response conditions drive feedback',async()=>{
  const h=fixture();try{
    await h.ready();await h.begin();h.b.failReveal=true;await h.click('Show translation');
    await until(()=>h.root.querySelector('.ce-status').dataset.error==='true','support failure');
    assert.equal(h.root.querySelector('.ce-opened-help'),null);assert.ok(!h.root.textContent.includes('SECRET SUPPORT TEXT'));
    h.b.failReveal=false;await h.click('Show translation');await until(()=>h.root.querySelector('.ce-opened-help'),'support reveal');
    const attempt=await h.correct();assert.equal(attempt.result.independent,false);assert.ok(attempt.result.assistance.extra.length);
    assert.match(h.root.querySelector('.ce-result').textContent,/Answered with help/);
    const rows=[...h.root.querySelectorAll('.ce-ladder li')];assert.match(rows[0].textContent,/Still exploring/);
    for(const row of rows.slice(1))assert.match(row.textContent,/Not checked/,'assisted success does not advance another modality');
  }finally{h.close();}
});

test('a long private passage stays readable until a short phrase is selected',async()=>{
  const h=fixture();try{
    await h.ready();const text='Una línea de contexto. '.repeat(120);
    await h.app.openSource({language:'es',text,title:'A longer passage'});
    assert.equal(h.root.querySelector('.ce-reading-text').textContent,text);
    assert.equal(h.root.querySelector('.ce-reading-text button'),null,'the full passage is not one enormous phrase control');
    assert.equal(h.root.querySelector('.ce-card-phrase').textContent,'A longer passage');
    assert.equal(h.findButton('Try a small check').disabled,true);
  }finally{h.close();}
});

test('help opened after an answer does not rewrite the recorded independence',async()=>{
  const h=fixture();try{
    await h.ready();await h.begin();const attempt=await h.correct();assert.equal(attempt.result.independent,true);
    const original=clone(attempt.result);await h.click('Show translation');await until(()=>h.root.querySelector('.ce-opened-help'),'post-answer support');
    assert.deepEqual(attempt.result,original);assert.match(h.root.querySelector('.ce-result').textContent,/without extra help/);
    const rows=[...h.root.querySelectorAll('.ce-ladder li')];assert.match(rows[0].textContent,/One context/);for(const row of rows.slice(1))assert.match(row.textContent,/Not checked/);
  }finally{h.close();}
});

test('account reset clears private drafts and discards an old in-flight source',async()=>{
  const h=fixture();try{
    await h.ready();let release;h.b.deferSnapshot=value=>new Promise(resolve=>{release=()=>resolve(value);});
    const opening=h.app.openSource({contentId:'moment:dream',language:'es'});
    await until(()=>!!release,'deferred source');h.root.querySelector('.ce-intake textarea').value='PRIVATE DRAFT FOR A';
    h.b.actor={userId:B,tenantId:null};h.client.reset('account-changed');release();await opening;
    await until(()=>h.app.state().accountId===B&&h.app.state().loaded,'new account');
    assert.equal(h.root.querySelector('.ce-intake textarea').value,'');assert.ok(!h.root.textContent.includes('PRIVATE DRAFT FOR A'));
    assert.equal(h.b.moments.length,0);assert.equal(h.window.localStorage.length,0);
  }finally{h.close();}
});

test('a source switch cancels a late prepared suggestion instead of surfacing it elsewhere',async()=>{
  const h=fixture();try{
    await h.ready();h.b.prefs.unsolicitedEnabled=true;h.b.prefs.goalMode='practice';
    // Save preferences through the actual UI, then explicitly enroll this source.
    h.root.querySelector('.ce-preferences input[type=checkbox]').checked=true;h.root.querySelector('.ce-preferences select').value='practice';
    await h.click('Save my preferences');await until(()=>h.b.revision===1,'preference update');
    await h.click('Keep for practice');await until(()=>h.findButton('Kept for practice'),'practice keep');
    let release;h.b.deferPrepare=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('A good place to pause');await until(()=>!!release,'late preparation');
    await h.openLanguage('ar');release();await until(()=>[...h.b.pending.values()][0]?.intervention.status==='cancelled','stale proposal cancelled');
    assert.equal(h.root.querySelector('.ce-suggestion').hidden,true);assert.equal(h.root.querySelector('.ce-reading-text').lang,'ar');
  }finally{h.close();}
});

test('anonymous surface requests authentication without inventing data or storing drafts',async()=>{
  const h=fixture({signedIn:false});try{
    await h.ready();assert.equal(h.root.querySelector('.ce-workspace').hidden,true);assert.equal(h.b.calls.length,0);
    await h.click('Sign in to Nabu');assert.equal(h.b.signInRequested,true);assert.equal(h.window.localStorage.length,0);
  }finally{h.close();}
});

test('feedback excludes private passages, retains a failed note, and clears on account changes',async()=>{
  const h=fixture();try{
    await h.ready();await h.app.openSource({language:'es',text:'PRIVATE PASSAGE NEVER ATTACHED',title:'Private source'});
    await h.click('Send feedback');const panel=h.root.querySelector('.ce-feedback'),note=panel.querySelector('textarea'),check=panel.querySelector('input[type=checkbox]');
    assert.equal(check.checked,false);note.value='The card was difficult to find.';h.b.feedbackFailure=true;
    panel.querySelector('form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>!h.findButton('Send my note').disabled,'failed feedback returned');
    assert.equal(note.value,'The card was difficult to find.');assert.ok(!h.root.textContent.includes('PRIVATE FEEDBACK FAILURE'));
    h.b.feedbackFailure=false;panel.querySelector('form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.b.feedback.length===1&&panel.hidden,'feedback acknowledged');
    assert.equal(note.value,'');assert.equal(h.b.feedback[0].context,undefined);assert.ok(!JSON.stringify(h.b.feedback[0]).includes('PRIVATE PASSAGE'));
    await h.click('Send feedback');note.value='Another private note';check.checked=true;
    let release;h.b.deferFeedback=result=>new Promise(resolve=>{release=()=>resolve(result);});
    panel.querySelector('form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));await until(()=>!!release,'pending feedback');
    assert.deepEqual(h.b.feedback[1].context,{space:'read',language:'es'});
    h.b.actor={userId:B,tenantId:null};h.client.reset();release();await until(()=>h.app.state().loaded,'new feedback owner');
    assert.equal(note.value,'');assert.equal(check.checked,false);assert.equal(panel.hidden,true);assert.equal(h.findButton('Send my note').disabled,false);
  }finally{h.close();}
});

test('feedback pins an uncertain receipt and its original context while the learner continues reading',async()=>{
  const h=fixture();try{
    await h.ready();await h.openLanguage('ar');await h.click('Send feedback');
    const panel=h.root.querySelector('.ce-feedback'),note=panel.querySelector('textarea'),category=panel.querySelector('select'),context=panel.querySelector('input[type=checkbox]');
    note.value='The original source was difficult to reopen.';context.checked=true;
    let release;h.b.deferFeedback=result=>new Promise((resolve,reject)=>{release=()=>reject(Error('lost acknowledgement after server write'));});
    await h.click('Send my note');await until(()=>!!release,'in-flight feedback');
    assert.equal(note.readOnly,true,'an in-flight note cannot be edited then silently cleared');assert.equal(category.disabled,true);assert.equal(context.disabled,true);
    release();await until(()=>!h.findButton('Send my note').disabled,'retry available');
    assert.equal(note.readOnly,true,'the unconfirmed payload remains immutable until its receipt arrives');
    assert.match(panel.textContent,/not.*confirmed|could not.*confirm/i);
    await h.click('Close feedback');assert.equal(h.document.activeElement,h.findButton('Send feedback'));
    await h.openLanguage('es');await h.click('Send feedback');await h.click('Send my note');
    await until(()=>panel.hidden&&h.b.feedback.length===2,'original receipt retried');
    assert.deepEqual(h.b.feedback[1],h.b.feedback[0],'same request ID and original Arabic context after navigation');
    assert.equal(note.value,'');assert.equal(note.readOnly,false);assert.equal(category.disabled,false);assert.equal(context.disabled,false);
    assert.match(h.root.querySelector('.ce-status').textContent,/Reference:/);
    assert.equal(h.document.activeElement,h.findButton('Send feedback'));
  }finally{h.close();}
});

test('a late selected-phrase intake cannot open unsolicited help on a newer same-language source',async()=>{
  const lookups=[];const h=fixture({onLookup:async value=>{lookups.push(value);return {text:'A meaning'};}});try{
    await h.ready();await h.app.openSource({language:'es',text:'La frase inicial conserva el contexto.',title:'First private source'});
    const paragraph=h.root.querySelector('.ce-reading-text'),textNode=paragraph.querySelector('.ce-phrase span').firstChild,range=h.document.createRange();
    range.setStart(textNode,3);range.setEnd(textNode,8);const selection=h.window.getSelection();selection.removeAllRanges();selection.addRange(range);paragraph.dispatchEvent(new h.window.MouseEvent('mouseup',{bubbles:true}));
    let release;h.b.deferIntake=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('Open selected phrase');await until(()=>!!release,'selected phrase request in flight');
    const newest=await h.openLanguage('es');release();await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(h.app.state().contentId,newest.contentId);assert.equal(lookups.length,0);
    assert.equal(h.b.calls.filter(call=>call.path==='/practice/start').length,0,'stale request must not reveal a newer source without being asked');
    assert.equal(h.root.querySelector('.ce-explanation'),null);
  }finally{h.close();}
});

test('practice and return place keyboard focus in the newly visible content for every registry language',async()=>{
  const h=fixture();try{
    await h.ready();for(const [language] of LANGUAGES){
      await h.openLanguage(language);await h.begin();
      assert.equal(h.document.activeElement,h.root.querySelector('.ce-practice-heading h2'),'practice heading '+language);
      await h.click('Leave this check for later');await until(()=>!h.root.querySelector('.ce-read-space').hidden,'return '+language);
      assert.ok(h.root.querySelector('.ce-passage').contains(h.document.activeElement),'visible original focus '+language);
    }
    assert.equal(h.f.events.filter(event=>event.cycle?.observation==='response').length,0,'focus/navigation creates no answer');
  }finally{h.close();}
});

test('a passed goal deadline offers optional review while preserving ordinary reading',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();const saved=h.b.workspaces.get(A);saved.goal={activity:'Enjoy the original poem',deadlineAt:Date.UTC(2024,10,19),deadlineTimeZone:'America/New_York',deadlineStatus:'passed'};
    h.client.reset();await until(()=>h.app.state().loaded&&h.root.querySelector('.ce-goal-review')&&!h.root.querySelector('.ce-goal-review').hidden,'passed deadline notice');
    assert.match(h.root.querySelector('.ce-goal-review').textContent,/passed/);assert.match(h.root.querySelector('.ce-goal-review').textContent,/keep reading/i);
    assert.equal(h.root.querySelector('.ce-purpose-heading p').textContent,'Enjoy the original poem');assert.equal(h.root.querySelector('.ce-read-space').hidden,false);
    await h.click('Change my purpose');assert.equal(h.document.activeElement,h.root.querySelector('.ce-purpose-editor input'));
    assert.equal(h.b.calls.filter(call=>call.path==='/goal'||call.path==='/practice/start').length,0,'viewing an old deadline cannot rewrite the goal or force a test');
  }finally{h.close();}
});

test('Day One purpose uses existing intent references and stays separate from evidence',async()=>{
  const h=fixture({dayOne:true});
  const field=label=>[...h.root.querySelectorAll('.ce-purpose label')].find(n=>n.firstChild.textContent===label)?.querySelector('input,select');
  try{
    await h.ready();await h.openLanguage('zh-CN');await h.click('Change my purpose');
    field('What would you like to do with this?').value='Understand this Chinese chorus';
    field('A bigger goal (optional)').value='Enjoy the concert with my friend';
    field('By when? (optional)').value='In two days';
    field('Minutes for this visit (optional)').value='12';field('Meanings in').value='ar';
    field('What would you like to practise?').value='listening';
    h.root.querySelector('.ce-purpose form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.root.querySelector('.ce-status').textContent.startsWith('Your purpose is saved'),'goal saved');
    const body=h.b.calls.find(c=>c.path==='/goal').body;
    assert.equal(body.goal.language,'zh-CN');assert.equal(body.goal.timeHorizon,'In two days');
    assert.equal(body.goal.minutes,12);assert.equal(body.goal.explanationLanguage,'ar');assert.deepEqual(body.goal.modalities,['listening']);
    assert.equal(body.expectedIntentRef,null);assert.equal(h.b.moments.length,0);assert.equal(h.f.events.length,0);
    const workspace=h.b.workspaces.get(A);assert.equal(workspace.workspace.intentRef.id,workspace.intentContext.immediateIntent.id);
    assert.equal(workspace.workspace.explanationLanguage,'ar');assert.equal(workspace.workspace.minutes,12);
    assert.match(h.root.querySelector('.ce-purpose-heading').textContent,/Understand this Chinese chorus/);
    await h.click('Change my purpose');await h.click('Explore without a goal');
    await until(()=>h.root.querySelector('.ce-status').textContent.includes('without a fixed goal'),'goal cleared');
    assert.equal(workspace.workspace.intentRef,null);assert.equal(workspace.goal,null);assert.equal(h.f.events.length,0);
  }finally{h.close();}
});

test('Day One restores an account private passage and locator after a fresh client mount',async()=>{
  const h=fixture({dayOne:true});let restored,client;
  try{
    await h.ready();await h.app.openSource({language:'zh-CN',text:'月亮在窗边。我们一起走。',title:'My song',selectionStart:6,selectionEnd:12,sourceUrl:'https://example.test/song',seconds:42});
    await h.click('Keep for practice');await until(()=>h.findButton('Kept for practice'),'private keep');
    assert.equal(h.root.querySelector('.ce-original-source a').href,'https://example.test/song');
    assert.match(h.root.querySelector('.ce-original-source').textContent,/0:42/);
    const expected=h.app.state().contentId;
    h.app.destroy();h.client.dispose();
    client=createCircuitClient({getActor:()=>h.b.actor,transport:h.transport});
    restored=mountCircuitExperience({root:h.root,client});await restored.ready;
    assert.equal(restored.state().contentId,expected);assert.match(h.root.querySelector('.ce-reading-text').textContent,/月亮/);
    assert.equal(h.root.querySelector('.ce-original-source a').rel,'noopener noreferrer');
    assert.equal(h.root.querySelector('.ce-card-phrase').textContent,'我们一起走。');
    assert.equal(h.window.localStorage.length,0);
  }finally{restored?.destroy();client?.dispose();h.close();}
});

test('unreviewed passages have honest unscored rehearsal and source return in every registered language',async()=>{
  const h=fixture({dayOne:true});
  try{
    await h.ready();
    for(const [language] of LANGUAGES){
      const original=circuitCatalogue().scenes.find(s=>s.language===language);
      await h.app.openSource({language,text:original.text,title:'My '+language+' passage'});
      const paragraph=h.root.querySelector('.ce-reading-text'),content=h.app.state().contentId;
      await h.click('Practise on my own',h.root.querySelector('.ce-context-card'));
      const rehearsal=h.root.querySelector('.ce-rehearsal');assert.ok(rehearsal);assert.equal(h.root.querySelector('.ce-read-space').hidden,true);
      assert.match(rehearsal.textContent,/Unscored practice/);assert.equal(rehearsal.querySelector('.ce-opened-help'),null);
      const draft=rehearsal.querySelector('textarea');draft.value='My own attempt';draft.dispatchEvent(new h.window.Event('input',{bubbles:true}));
      await h.click('Compare with the original');assert.equal(h.root.querySelector('.ce-rehearsal textarea').value,'My own attempt');
      assert.equal(h.root.querySelector('.ce-rehearsal .ce-opened-help p[lang]').textContent,original.text);
      await h.click('Back to my passage');assert.equal(h.app.state().contentId,content);assert.equal(h.root.querySelector('.ce-reading-text'),paragraph);
      assert.equal(h.root.querySelector('.ce-read-space').hidden,false);
    }
    assert.equal(h.b.calls.filter(c=>c.path.startsWith('/practice/')).length,0,'unscored rehearsal creates no scored attempt');
    assert.equal(h.f.events.length,0);assert.equal(h.b.moments.length,0);
  }finally{h.close();}
});

test('failed resume persistence is visible and recoverable; account changes clear goal and rehearsal drafts',async()=>{
  const h=fixture({dayOne:true});
  try{
    await h.ready();h.b.workspaceFailure=true;
    await h.app.openSource({language:'es',text:'Este texto privado sigue abierto.',title:'Private A'});
    assert.match(h.root.querySelector('.ce-reading-text').textContent,/privado/);
    assert.match(h.root.querySelector('.ce-purpose').textContent,/could not be confirmed/);
    h.b.workspaceFailure=false;await h.click('Retry saving my place');await until(()=>h.findButton('Retry saving my place').hidden,'retry saved');
    await h.click('Change my purpose');h.root.querySelector('.ce-purpose input').value='PRIVATE GOAL DRAFT';
    h.root.querySelector('.ce-source-locator input[type=url]').value='https://private.test/secret';
    await h.click('Practise on my own',h.root.querySelector('.ce-context-card'));
    const draft=h.root.querySelector('.ce-rehearsal textarea');draft.value='PRIVATE ANSWER DRAFT';draft.dispatchEvent(new h.window.Event('input',{bubbles:true}));
    h.b.actor={userId:B,tenantId:null};h.client.reset();await until(()=>h.app.state().loaded&&h.root.querySelector('.ce-reading-text'),'new account surface');
    assert.ok(!h.root.textContent.includes('Private A'));assert.ok(!h.root.textContent.includes('PRIVATE ANSWER DRAFT'));
    assert.equal(h.root.querySelector('.ce-purpose input').value,'');assert.equal(h.root.querySelector('.ce-source-locator input[type=url]').value,'');
    assert.equal(h.root.querySelector('.ce-rehearsal'),null);assert.equal(h.b.workspaces.get(B).workspace.intentRef,null);
  }finally{h.close();}
});

test('source links are inert unless http(s), and lookup failures keep useful recovery actions',async()=>{
  const seen=[];const h=fixture({dayOne:true,onLookup:async value=>{seen.push(value);throw Error('SECRET PROVIDER ERROR');}});
  try{
    await h.ready();await h.click('Change my purpose');
    h.root.querySelector('.ce-purpose input').value='Read my own passage';
    h.root.querySelectorAll('.ce-purpose select')[0].value='fr';
    h.root.querySelector('.ce-purpose form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.root.querySelector('.ce-status').textContent.startsWith('Your purpose is saved'),'meaning language saved');
    await h.app.openSource({language:'es',text:'Una frase personal.',title:'Own phrase',sourceUrl:'javascript:alert(1)'});
    assert.equal(h.root.querySelector('.ce-original-source a'),null);
    await h.click('Help me understand');await until(()=>h.findButton('Try the lookup again'),'recovery choices');
    assert.match(h.root.querySelector('.ce-help').textContent,/try a shorter phrase|Try a shorter phrase/);
    assert.ok(!h.root.textContent.includes('SECRET PROVIDER ERROR'));assert.equal(seen[0].targetLanguage,'fr');
    await h.click('Keep this context');await until(()=>h.findButton('Kept as reference'),'reference kept');
    assert.equal(h.findButton('Try a small check').disabled,true);
  }finally{h.close();}
});

test('requested practice exposes an ordinary-language model reason only when supplied by the decision',async()=>{
  const h=fixture();try{
    await h.ready();h.b.modelReason=true;await h.begin();
    assert.equal(h.root.querySelector('.ce-model-reason').textContent,'Your previous answers help Nabu choose this check.');
    assert.ok(!h.root.querySelector('.ce-model-reason').textContent.includes('mastery'));
    await h.click('Show translation');assert.ok(h.root.querySelector('.ce-model-reason'),'start receipt survives assistance response');
    await h.correct();assert.ok(h.root.querySelector('.ce-model-reason'),'start receipt survives answer response');
  }finally{h.close();}
});

test('an explicit different start or older server does not inherit model reasoning from the snapshot',async()=>{
  const h=fixture();try{
    await h.ready();h.b.modelReason=true;h.b.recommendationFollowed=false;await h.begin();
    assert.equal(h.root.querySelector('.ce-model-reason'),null);
    await h.click('Leave this check for later');h.b.recommendationFollowed=true;h.b.omitDecision=true;await h.begin();
    assert.equal(h.root.querySelector('.ce-model-reason'),null);
  }finally{h.close();}
});

test('a purpose draft retains its opening revision and offers explicit recovery after another edit',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();await h.click('Change my purpose');h.root.querySelector('.ce-purpose input').value='My first purpose';
    h.root.querySelector('.ce-purpose form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>h.root.querySelector('.ce-status').textContent.startsWith('Your purpose is saved'),'initial purpose');
    await h.click('Change my purpose');h.root.querySelector('.ce-purpose input').value='My unsaved local draft';
    const record=h.b.workspaces.get(A);record.intentContext.immediateIntent.revision++;record.intentContext.immediateIntent.immediateActivity='Changed elsewhere';record.goal.activity='Changed elsewhere';
    await h.openLanguage('ar'); // A source save brings back the newer context while the editor stays open.
    h.root.querySelector('.ce-purpose form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>!h.root.querySelector('.ce-goal-conflict').hidden,'conflicting goal edit');
    assert.equal(h.root.querySelector('.ce-purpose input').value,'My unsaved local draft');assert.equal(record.goal.activity,'Changed elsewhere');
    assert.equal(h.b.calls.filter(c=>c.path==='/goal').at(-1).body.expectedIntentRef.revision,1);
    await h.click('Discard edits and reload purpose');await until(()=>h.root.querySelector('.ce-purpose input').value==='Changed elsewhere','latest goal reloaded');
    assert.equal(h.root.querySelector('.ce-goal-conflict').hidden,true);
  }finally{h.close();}
});

test('a delayed navigation receipt settles before a new purpose can replace the goal',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();let release;
    h.b.deferWorkspace=value=>new Promise(resolve=>{release=()=>resolve(value);});
    const opening=h.app.openSource({language:'zh-CN',text:'我们一起走。',title:'Our song'});
    await until(()=>!!release,'pending place receipt');await h.click('Change my purpose');
    h.root.querySelector('.ce-purpose input').value='My newly chosen purpose';h.root.querySelector('.ce-purpose input[type=number]').value='17';
    h.root.querySelector('.ce-purpose form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await new Promise(resolve=>setTimeout(resolve,15));assert.equal(h.b.calls.filter(c=>c.path==='/goal').length,0,'goal waits for older navigation receipt');
    release();await opening;await until(()=>h.root.querySelector('.ce-status').textContent.startsWith('Your purpose is saved'),'queued purpose saved');
    const record=h.b.workspaces.get(A);assert.equal(record.goal.activity,'My newly chosen purpose');assert.equal(record.workspace.minutes,17);
    assert.equal(record.workspace.intentRef.id,record.intentContext.immediateIntent.id);
    assert.match(h.root.querySelector('.ce-purpose-heading').textContent,/My newly chosen purpose/);
  }finally{h.close();}
});

test('an account change cancels a queued goal behind a slow workspace write',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();let release;
    h.b.deferWorkspace=value=>new Promise(resolve=>{release=()=>resolve(value);});
    const opening=h.app.openSource({language:'ar',text:'نص خاص',title:'Account A source'});
    await until(()=>!!release,'pending A write');await h.click('Change my purpose');h.root.querySelector('.ce-purpose input').value='Account A unsent goal';
    h.root.querySelector('.ce-purpose form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    h.b.actor={userId:B,tenantId:null};h.client.reset();release();await opening;
    await until(()=>h.app.state().loaded&&h.root.querySelector('.ce-reading-text'),'new account source');
    assert.equal(h.b.calls.filter(c=>c.path==='/goal').length,0,'old queued goal never reaches either account');
    assert.equal(h.b.workspaces.get(B).goal,null);assert.equal(h.root.querySelector('.ce-purpose input').value,'');
    assert.ok(!h.root.textContent.includes('Account A source'));
  }finally{h.close();}
});

test('a recorded source revision mismatch is not silently rendered or saved as the old source',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();const before=h.app.state().contentId,paragraph=h.root.querySelector('.ce-reading-text');
    await h.app.openSource({contentId:'moment:camille',language:'fr',version:999});
    assert.equal(h.app.state().contentId,before);assert.equal(h.root.querySelector('.ce-reading-text'),paragraph);
    assert.equal(h.b.workspaces.get(A).workspace.sourceRef.contentId,before);
    assert.equal(h.root.querySelector('.ce-status').dataset.error,'true');
  }finally{h.close();}
});

test('a client without Day One methods retains the existing source flow even with newer server capabilities',async()=>{
  const h=fixture({dayOne:true});let oldApp;
  try{
    await h.ready();h.app.destroy();const before=h.b.calls.length,oldClient={...h.client};
    delete oldClient.workspace;delete oldClient.setWorkspace;delete oldClient.goal;
    oldApp=mountCircuitExperience({root:h.root,client:oldClient});await oldApp.ready;
    assert.equal(h.root.querySelector('.ce-purpose').hidden,true);assert.ok(h.root.querySelector('.ce-reading-text'));
    await oldApp.setSpace('saved');
    assert.equal(h.b.calls.slice(before).filter(c=>c.path==='/workspace'||c.path==='/goal').length,0);
  }finally{oldApp?.destroy();h.close();}
});

test('shared capture stages an inert review draft in every registered language without opening or saving it',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();const contentId=h.app.state().contentId,paragraph=h.root.querySelector('.ce-reading-text'),calls=h.b.calls.length;
    for(const [language] of LANGUAGES){
      const text=circuitCatalogue().scenes.find(s=>s.language===language).text;
      assert.deepEqual(h.app.stageCapture({text,title:'A shared passage',language}),{staged:true});
      assert.equal(h.root.querySelector('.ce-intake textarea').value,text);
      assert.equal(h.root.querySelector('.ce-intake select').value,language);
      assert.equal(h.root.querySelector('.ce-intake').open,true);
      assert.equal(h.app.state().contentId,contentId);assert.equal(h.root.querySelector('.ce-reading-text'),paragraph);
      assert.deepEqual(h.app.stageCapture({text:'Do not replace this draft'}),{staged:false,reason:'draft-present'});
      assert.equal(h.root.querySelector('.ce-intake textarea').value,text);
      await h.click('Clear this draft');
    }
    assert.equal(h.b.calls.length,calls,'staging and clearing make no network requests');
    assert.equal(h.window.localStorage.length,0);
  }finally{h.close();}
});

test('shared capture requires an explicit unknown language and never fetches a link-only share',async()=>{
  const h=fixture({dayOne:true});try{
    await h.ready();const calls=h.b.calls.length;
    assert.deepEqual(h.app.stageCapture({text:'<img src=x onerror=alert(1)>',language:null}),{staged:true});
    assert.equal(h.root.querySelector('.ce-intake select').value,'');assert.equal(h.root.querySelector('.ce-intake img'),null);
    h.root.querySelector('.ce-intake form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>/Choose the language/.test(h.root.querySelector('.ce-status').textContent),'language request');
    assert.equal(h.b.calls.length,calls);
    await h.openLanguage('ar');assert.equal(h.root.querySelector('.ce-intake select').value,'','changing the reading language cannot silently label a shared draft');
    await h.click('Clear this draft');const afterOpen=h.b.calls.length;
    assert.deepEqual(h.app.stageCapture({text:'',sourceUrl:'https://example.test/song'}),{staged:true});
    assert.equal(h.root.querySelector('.ce-source-locator input[type=url]').value,'https://example.test/song');
    assert.match(h.root.querySelector('.ce-status').textContent,/Paste the passage or transcript/);
    assert.equal(h.b.calls.length,afterOpen);await h.click('Clear this draft');
    assert.deepEqual(h.app.stageCapture({text:'text',sourceUrl:'javascript:alert(1)'}),{staged:false,reason:'invalid-capture'});
    assert.deepEqual(h.app.stageCapture({text:'a'.repeat(20001)}),{staged:false,reason:'invalid-capture'});
    assert.equal(h.root.querySelector('.ce-intake textarea').value,'');
  }finally{h.close();}
});

test('shared capture respects busy, sign-in and active-practice boundaries and clears on account change',async()=>{
  const h=fixture({dayOne:true});let guest;
  try{
    assert.deepEqual(h.app.stageCapture({text:'private shared draft'}),{staged:false,reason:'busy'});
    await h.ready();await h.begin();const task=h.root.querySelector('.ce-task-sheet');
    assert.deepEqual(h.app.stageCapture({text:'private shared draft'}),{staged:false,reason:'practice-active'});assert.equal(h.root.querySelector('.ce-task-sheet'),task);
    await h.click('Leave this check for later');assert.deepEqual(h.app.stageCapture({text:'PRIVATE SHARED DRAFT'}),{staged:true});
    h.b.actor={userId:B,tenantId:null};h.client.reset();await until(()=>h.app.state().loaded&&h.root.querySelector('.ce-reading-text'),'new account');
    assert.equal(h.root.querySelector('.ce-intake textarea').value,'');
    guest=fixture({signedIn:false});await guest.ready();assert.deepEqual(guest.app.stageCapture({text:'private shared draft'}),{staged:false,reason:'sign-in-required'});
    assert.equal(guest.root.querySelector('.ce-intake textarea').value,'');
  }finally{guest?.close();h.close();}
});


test('navigation retires the open check before the source or saved material can be reused across every language',async()=>{
  const h=fixture();try{
    await h.ready();
    for(const [language] of LANGUAGES){
      await h.openLanguage(language);await h.begin();
      const attempt=[...h.b.attempts.values()].findLast(a=>!a.readOnly&&a.status==='open');
      await h.app.setSpace('read');await until(()=>attempt.status==='cancelled','navigation closes '+language);
      await h.app.setSpace('practice');
      assert.equal(h.root.querySelector('.ce-answer-form'),null,'the exposed-source attempt cannot resume '+language);
      assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0,'navigation never creates an answer '+language);
      await h.app.setSpace('read');await h.begin();
      const second=[...h.b.attempts.values()].findLast(a=>!a.readOnly&&a.status==='open');
      await h.app.setSpace('saved');await until(()=>second.status==='cancelled','saved navigation closes '+language);
    }
  }finally{h.close();}
});

test('late check cancellation cannot restore an older attempt or change the newly selected space',async()=>{
  const h=fixture();try{
    await h.ready();await h.begin();
    const old=[...h.b.attempts.values()].findLast(a=>!a.readOnly&&a.status==='open');
    let release;h.b.deferCancel=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('Leave this check for later');await until(()=>!!release,'delayed cancel');
    const current=await h.openLanguage('ar');await h.app.setSpace('practice');release();
    await until(()=>!h.findButton('Retry closing the previous check')||h.findButton('Retry closing the previous check').hidden,'closure completed');
    await new Promise(resolve=>setTimeout(resolve,20));
    assert.equal(h.app.state().contentId,current.contentId);assert.equal(h.app.state().space,'practice');
    assert.equal(h.root.querySelector(`[data-attempt-id="${old.id}"]`),null,'old attempt cannot reappear');
    assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0);
  }finally{h.close();}
});

test('failed check closure allows reading and provides a retry before another scored check',async()=>{
  const h=fixture();try{
    await h.ready();await h.begin();h.b.failCancel=true;
    await h.click('Leave this check for later');
    await until(()=>h.app.state().space==='read','reading stays available during outage');
    await until(()=>h.findButton('Retry closing the previous check')&&!h.findButton('Retry closing the previous check').hidden,'closure retry');
    const starts=h.b.calls.filter(c=>c.path==='/practice/start'&&!c.body.readOnly).length;
    await h.click('Try a small check');await new Promise(resolve=>setTimeout(resolve,15));
    assert.equal(h.b.calls.filter(c=>c.path==='/practice/start'&&!c.body.readOnly).length,starts,'no overlapping scored check');
    h.b.failCancel=false;await h.click('Retry closing the previous check');
    await until(()=>h.findButton('Retry closing the previous check').hidden,'closed after retry');
    await h.begin();assert.ok(h.root.querySelector('.ce-answer-form'));
    assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0);
  }finally{h.close();}
});

test('leaving while practice starts cancels the late attempt without reopening practice',async()=>{
  const h=fixture();try{
    await h.ready();let release;h.b.deferStart=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('Try a small check');await until(()=>!!release,'pending practice start');
    await h.app.setSpace('saved');release();
    await until(()=>[...h.b.attempts.values()].find(a=>!a.readOnly)?.status==='cancelled','late attempt retired');
    assert.equal(h.app.state().space,'saved');assert.equal(h.root.querySelector('.ce-answer-form'),null);
    assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0);
  }finally{h.close();}
});


test('a second start waits for the retired in-flight attempt instead of reusing a check being cancelled',async()=>{
  const h=fixture();try{
    await h.ready();let release;h.b.deferStart=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('Try a small check');await until(()=>!!release,'first start');
    await h.app.setSpace('read');
    // The original initiating button is still awaiting its request; a separate
    // visible Practice entry can nevertheless request the same task.
    await h.app.setSpace('practice');await h.click('Try this passage');
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(h.b.calls.filter(c=>c.path==='/practice/start').length,1,'wait for unknown attempt identity');
    release();await until(()=>h.root.querySelector('.ce-answer-form'),'fresh check');
    const attempts=[...h.b.attempts.values()];assert.equal(attempts.length,2);
    assert.equal(attempts[0].status,'cancelled');assert.equal(attempts[1].status,'open');
    assert.equal(h.root.querySelector('.ce-task-sheet').dataset.attemptId,attempts[1].id);
  }finally{h.close();}
});

test('a lost cancellation receipt is reconciled without another cancellation or learner response',async()=>{
  const h=fixture();try{
    await h.ready();await h.begin();h.b.deferCancel=async()=>{throw httpError(503);};
    await h.click('Leave this check for later');await until(()=>!h.findButton('Retry closing the previous check').hidden,'uncertain closure');
    const original=h.b.calls.filter(c=>c.path.endsWith('/cancel'));assert.equal(original.length,1);
    await h.click('Retry closing the previous check');await until(()=>h.findButton('Retry closing the previous check').hidden,'reconciled terminal status');
    assert.equal(h.b.calls.filter(c=>c.path.endsWith('/cancel')).length,1);
    assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0);await h.begin();
  }finally{h.close();}
});

test('an account reset discards pending check closures and their late acknowledgement',async()=>{
  const h=fixture();try{
    await h.ready();await h.begin();let release;h.b.deferCancel=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('Leave this check for later');await until(()=>!!release,'pending private closure');
    h.b.actor={userId:B,tenantId:null};h.client.reset('account-changed');release();
    await until(()=>h.app.state().loaded&&h.app.state().accountId===B,'new owner');
    assert.equal(h.findButton('Retry closing the previous check').hidden,true);
    await h.begin();assert.equal(h.root.querySelector('.ce-status').dataset.error,'false');
  }finally{h.close();}
});

test('ordinary navigation preserves an unscored rehearsal draft in every language',async()=>{
  const h=fixture();try{
    await h.ready();
    for(const [language] of LANGUAGES){
      const source=circuitCatalogue().scenes.find(s=>s.language===language);
      await h.app.openSource({language,text:source.text,title:source.title});await h.click('Practise on my own');
      const textarea=h.root.querySelector('.ce-rehearsal textarea');textarea.value=source.text;textarea.dispatchEvent(new h.window.Event('input',{bubbles:true}));
      await h.app.setSpace('read');await h.app.setSpace('saved');await h.app.setSpace('practice');
      assert.equal(h.root.querySelector('.ce-rehearsal textarea').value,source.text,'unsent draft '+language);
    }
    assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0);
  }finally{h.close();}
});

test('a late saved-item open cannot start an unsolicited check on a newer passage',async()=>{
  const h=fixture();try{
    await h.ready();const first=await h.openLanguage('es');await h.click('Keep for practice');await until(()=>h.findButton('Kept for practice'),'first saved');
    const newer=await h.openLanguage('ar');await h.click('Keep for practice');await until(()=>h.findButton('Kept for practice'),'newer saved');await h.app.setSpace('saved');
    const tile=h.root.querySelector(`.ce-saved-card[data-content-id="${first.contentId}"]`);
    let release;h.b.deferSnapshot=value=>new Promise(resolve=>{release=()=>resolve(value);});
    await h.click('A small check',tile);await until(()=>!!release,'old saved source loading');
    await h.app.openSource(newer);release();await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(h.app.state().contentId,newer.contentId);assert.equal(h.app.state().space,'read');
    assert.equal(h.b.calls.filter(c=>c.path==='/practice/start').length,0);
  }finally{h.close();}
});

test('a resumed reader selection remains exact through optional unscored practice in every registry language',async()=>{
  const h=fixture({dayOne:true}),lookups=[];let resumed,client;
  const selections={
    en:'A quiet café.',ar:'قَلْبٌ هادئٌ', 'zh-CN':'繁體漢字与简体字',fr:'Un été à Noël.',ru:'Ещё один тёплый день.',
    es:'El pingüino soñó.',de:'Grüße aus Köln.',it:'Perché è così?',ja:'明日は学校へ行く。',ko:'한글을 함께 읽어요.',
    pt:'A ação começa amanhã.',tr:'İstanbul, ılık ışık.'
  };
  try{
    await h.ready();h.app.destroy();h.client.dispose();
    for(const [language] of LANGUAGES){
      const selected=selections[language];assert.ok(selected,'fixture for '+language);
      const text='🙂 '+selected+'\n'+selected,body={language,text,title:'Exact '+language+' source'};
      const result=await h.transport({method:'POST',path:'/intake',body,actor:h.b.actor});
      const source=result.source,start=text.lastIndexOf(selected),end=start+selected.length;
      h.b.workspaces.get(A).workspace={...h.b.workspaces.get(A).workspace,space:'practice',productMode:null,
        sourceRef:{contentId:source.contentId,version:source.version,language},
        position:{selectionStart:start,selectionEnd:end,seconds:null,scrollFraction:null}};
      client=createCircuitClient({getActor:()=>h.b.actor,transport:h.transport});
      resumed=mountCircuitExperience({root:h.root,client,onLookup:async value=>{lookups.push(value);return {message:'Provider unavailable in this test. Keep reading or configure a provider.'};}});await resumed.ready;
      assert.equal(resumed.state().space,'practice');assert.equal(resumed.state().contentId,source.contentId);
      await h.click('Practise on my own',h.root.querySelector('.ce-practice-space'));
      await h.click('Compare with the original');
      const original=h.root.querySelector('.ce-rehearsal .ce-opened-help p[lang]');
      assert.equal(original.textContent,selected,'exact imported selection '+language);
      assert.equal(original.lang,language);assert.equal(original.dir,'auto');
      await h.click('Help me understand',h.root.querySelector('.ce-rehearsal'));
      assert.equal(lookups.at(-1).text,selected);assert.equal(lookups.at(-1).context,text);
      assert.equal(lookups.at(-1).source.offset,start);assert.equal(lookups.at(-1).source.endOffset,end);
      assert.match(h.root.querySelector('.ce-rehearsal').textContent,/Provider unavailable/);
      await h.click('Back to my passage');
      const paragraph=h.root.querySelector('.ce-reading-text');
      assert.equal(paragraph.textContent,text,'full original remains byte-for-byte '+language);
      assert.equal(paragraph.querySelector('.ce-phrase').textContent,selected,'reader highlight '+language);
      assert.equal(paragraph.querySelector('.ce-phrase').previousSibling.textContent.length,start,'exact repeated occurrence '+language);
      const workspace=h.b.workspaces.get(A).workspace;
      assert.deepEqual(workspace.sourceRef,{contentId:source.contentId,version:source.version,language});
      assert.deepEqual(workspace.position,{selectionStart:start,selectionEnd:end,seconds:null,scrollFraction:null});
      assert.equal(workspace.productMode,null);
      resumed.destroy();client.dispose();resumed=null;client=null;
    }
    assert.equal(h.b.calls.filter(c=>c.path.startsWith('/practice/')).length,0,'imported material never borrows a rubric');
    assert.equal(h.f.events.length,0,'rehearsal and return create no response or assessment');
  }finally{resumed?.destroy();client?.dispose();h.close();}
});

test('optional practice preserves the reader scroll position when the shorter practice view changes the viewport',async()=>{
  const h=fixture({dayOne:true});let scrollY=0;
  try{
    await h.ready();await h.openLanguage('tr');
    Object.defineProperty(h.document.documentElement,'scrollHeight',{configurable:true,get:()=>h.root.querySelector('.ce-read-space').hidden?900:2000});
    Object.defineProperty(h.window,'innerHeight',{configurable:true,value:600});
    Object.defineProperty(h.window,'scrollY',{configurable:true,get:()=>scrollY});
    h.window.scrollTo=({top})=>{scrollY=top;};scrollY=700;
    const source=h.app.state().contentId,paragraph=h.root.querySelector('.ce-reading-text');
    await h.begin();scrollY=0; // A real shorter pane may clamp the document scroll.
    await h.click('Leave this check for later');
    await until(()=>[...h.b.attempts.values()].some(a=>a.status==='cancelled'),'cancelled without response');
    assert.equal(h.app.state().contentId,source);assert.equal(h.root.querySelector('.ce-reading-text'),paragraph);
    assert.equal(scrollY,700,'reader scroll restored after showing the same source');
    assert.equal(h.b.workspaces.get(A).workspace.position.scrollFraction,.5);
    assert.equal(h.b.workspaces.get(A).workspace.productMode,null);
    assert.equal(h.f.events.filter(e=>e.cycle?.observation==='response').length,0);
  }finally{h.close();}
});
