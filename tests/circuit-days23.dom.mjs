/** Real Circuit UI, HTTP validation, SQLite and policy integration. Media/browser
 * events are controlled software fixtures, not installed-device or human results. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {LANGUAGES,DAY} from '../public/nabu-core.js';
import {createCircuitClient} from '../public/nabu-circuit-client.js';
import {mountCircuitExperience} from '../public/nabu-circuit-ui.js';
import {createSupportFixture} from '../tools/support_cycle_fixtures.mjs';
import {supportTask} from '../public/nabu-support-tasks.js';

const repo=fileURLToPath(new URL('../',import.meta.url));
async function until(predicate,label='condition'){
  const end=Date.now()+18000;
  while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}
  throw Error('Timed out: '+label);
}
async function fixture({voices=[],afterResponse=null}={}){
  const python=process.env.NABU_TEST_PYTHON||(existsSync(repo+'.venv/bin/python')?repo+'.venv/bin/python':'python3');
  const child=spawn(python,['-u','tools/circuit_ui_fixture.py'],{cwd:repo,stdio:['pipe','pipe','pipe']});
  const pending=new Map();let serial=0,initial,readyResolve,readyReject,stderr='';
  const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;}),exited=new Promise(resolve=>child.once('exit',resolve));
  child.stderr.on('data',data=>{stderr=(stderr+data).slice(-3000);});
  const lines=createInterface({input:child.stdout});
  lines.on('line',line=>{const value=JSON.parse(line);if(value.type==='ready'){initial=value;readyResolve(value);return;}const item=pending.get(value.id);if(!item)return;pending.delete(value.id);value.fixtureError?item.reject(Error(value.fixtureError)):item.resolve(value);});
  child.once('error',readyReject);child.once('exit',code=>{const error=Error('Backend exited '+code+': '+stderr);readyReject(error);for(const value of pending.values())value.reject(error);pending.clear();});
  await ready;
  const request=body=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,...body})+'\n');});
  const api=async(path,method='GET',body)=>{const reply=await request({path,method,body,headers:{'X-CSRF-Token':initial.session.csrf,'X-Nabu-Account':initial.session.user.id}});const value=JSON.parse(reply.text);if(reply.status>=400)throw Object.assign(Error(JSON.stringify(value)),{status:reply.status});return value;};
  const calls=[];let dom,client,app,utterance;
  function mount(initialSource=null){
    dom=new JSDOM('<main id="reader"></main>',{url:'http://testserver/learn',pretendToBeVisual:true});dom.window.scrollTo=()=>{};
    dom.window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
    dom.window.speechSynthesis={getVoices:()=>voices,speak:value=>{utterance=value;},cancel:()=>{},addEventListener:()=>{},removeEventListener:()=>{}};
    client=createCircuitClient({getActor:()=>({userId:initial.session.user.id,tenantId:null}),transport:async call=>{try{const result=await api('/api/circuit'+call.path,call.method,call.body);calls.push({path:call.path,body:structuredClone(call.body),result});if(afterResponse)await afterResponse(call,result);return result;}catch(error){calls.push({path:call.path,error:{status:error.status,message:error.message}});throw error;}}});
    app=mountCircuitExperience({root:dom.window.document.getElementById('reader'),client,initialSource});
    return app.ready;
  }
  const button=(text,scope=dom.window.document)=>[...scope.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
  const click=async(text,scope)=>{const b=button(text,scope);assert.ok(b,'button '+text);assert.equal(b.disabled,false,'enabled '+text);b.click();await new Promise(r=>setTimeout(r,0));};
  const field=text=>[...dom.window.document.querySelectorAll('label')].find(l=>l.firstElementChild?.textContent===text)?.querySelector('input,textarea,select');
  return {api,calls,mount,click,button,field,get actor(){return {userId:initial.session.user.id,tenantId:null};},get app(){return app;},get dom(){return dom;},get utterance(){return utterance;},
    async remount(source){app?.destroy();client?.dispose();dom?.window.close();await mount(source);},
    async close(){app?.destroy();client?.dispose();dom?.window.close();await until(()=>pending.size===0,'pending API calls');await request({op:'close'});child.stdin.end();await exited;lines.close();}};
}

test('default settings yield an executable check; multi-modality purpose has an absolute confirmed deadline', {timeout:60000},async()=>{
  const f=await fixture();try{
    await f.mount({contentId:'moment:camille',language:'fr'});
    const defaults=await f.api('/api/circuit/preferences');assert.equal(defaults.preferences.allowAudio,true);
    await f.click('Try a small check');await until(()=>f.dom.window.document.querySelector('.ce-answer-form'),'executable default check');
    const start=f.calls.find(x=>x.path==='/practice/start');assert.equal(start.result.attempt.task.requiresPlayback,false);assert.deepEqual(start.body.context.clientCapabilities.playableAssets,[]);
    await f.click('Leave this check for later');await until(()=>!f.dom.window.document.querySelector('.ce-read-space').hidden,'return');
    await f.click('Change my purpose');f.field('What would you like to do with this?').value='Understand this recording and practise saying it';
    const modalities=f.field('What would you like to practise?');for(const option of modalities.options)option.selected=['reading','listening','speaking'].includes(option.value);
    f.field('By when? (optional)').value='In two days';f.field('A specific deadline (optional)').value='2026-11-23T18:30';f.field('Use this date and time for my goal').checked=true;
    await f.click('Save my purpose');await until(()=>f.calls.some(x=>x.path==='/goal'),'goal acknowledged');
    const goal=(await f.api('/api/circuit/workspace')).goal;assert.deepEqual(goal.modalities,['reading','listening','speaking']);assert.equal(goal.deadlineAt,new Date('2026-11-23T18:30').getTime());assert.equal(goal.timeHorizon,'In two days');assert.ok(goal.deadlineTimeZone);
    await f.remount();assert.equal(f.field('A specific deadline (optional)').value,'2026-11-23T18:30');assert.deepEqual([...f.field('What would you like to practise?').selectedOptions].map(x=>x.value),goal.modalities);
    assert.equal((await f.api('/api/circuit/workspace')).goal.deadlineAt,goal.deadlineAt,'reload must not slide a relative deadline');
  }finally{await f.close();}
});

test('every registered language has actual source analysis, a shorter bridge, immutable correction and unscored return', {timeout:120000},async()=>{
  const f=await fixture();try{
    await f.mount();const catalogue=await f.api('/api/circuit/catalogue');
    for(const [code] of LANGUAGES){
      const language={code};
      const scene=catalogue.scenes.find(s=>s.language===language.code);assert.ok(scene,'authored source for '+language.code);
      const original=await f.api('/api/circuit/snapshot','POST',{sessionId:'days23-registry-session',contentId:scene.contentId,language:language.code,context:{requested:true}});
      const line=original.card.source.text,text=line+'\n'+line;
      await f.app.openSource({language:language.code,title:'Synthetic '+language.code,text,origin:'pasted',selectionStart:0,selectionEnd:Math.min(line.length,150)});
      const sourceId=f.app.state().contentId;assert.ok(sourceId.startsWith('moment:own:'));
      await f.click('Keep for practice');await until(()=>f.button('Kept for practice'),'saved '+language.code);
      await f.click('Prepare this piece');await until(()=>f.dom.window.document.querySelector('.ce-bridge-option'),'preparation '+language.code);
      await f.click('Start with this section');await until(()=>f.app.state().contentId!==sourceId,'opened bridge '+language.code);
      const bridgeId=f.app.state().contentId;assert.ok(f.button('Return to the original passage'));
      await f.remount();assert.equal(f.app.state().contentId,bridgeId);assert.ok(f.button('Return to the original passage'),'bridge return must survive mount');
      await f.click('Return to the original passage');await until(()=>f.app.state().contentId===sourceId,'original source '+language.code);
      await f.click('Practise on my own');await until(()=>f.dom.window.document.querySelector('.ce-rehearsal'),'unscored activity');
      await f.click('Compare with the original');await until(()=>f.dom.window.document.querySelector('.ce-rehearsal .ce-opened-help'),'recorded reveal');assert.ok(f.dom.window.document.querySelector('.ce-rehearsal').textContent.includes(line.slice(0,10)));
      await f.click('Back to my passage');await until(()=>!f.dom.window.document.querySelector('.ce-read-space').hidden,'source return');
      const corrected=f.field('Corrected transcript');assert.ok(corrected);corrected.value=text+'\n'+line;
      const correction=f.dom.window.document.querySelector('.ce-source-correction');await f.click('Save a corrected version',correction);await until(()=>f.app.state().contentId!==sourceId,'corrected revision');
      const old=await f.api('/api/circuit/snapshot','POST',{sessionId:'days23-registry-session',contentId:sourceId,language:language.code,context:{requested:true}});assert.equal(old.card.source.text,text,'original text unchanged');
      assert.equal(f.dom.window.document.querySelector('.ce-reading-text').lang,language.code);
    }
    const history=await f.api('/api/content-progress');assert.equal(history.events.filter(e=>e.cycle?.observation==='response').length,0,'inspection, saving and private rehearsal do not create success');
  }finally{await f.close();}
});

test('account manual marks and exact reader handoffs remain unscored through optional practice in all registry languages',{timeout:120000},async()=>{
  const f=await fixture();
  const samples={en:'A quiet cafe\u0301.',ar:'قَلْبٌ هادئٌ', 'zh-CN':'繁體漢字与简体字',fr:'Un été à Noël.',ru:'Ещё один тёплый день.',
    es:'El pingüino soñó.',de:'Grüße aus Köln.',it:'Perché è così?',ja:'明日は学校へ行く。',ko:'한글을 함께 읽어요.',pt:'A ação começa amanhã.',tr:'İstanbul, ılık ışık.'};
  try{
    assert.deepEqual(Object.keys(samples).sort(),LANGUAGES.map(([code])=>code).sort());
    await f.mount();const catalogue=await f.api('/api/circuit/catalogue');let revision=0;const documents=[];
    for(const [language] of LANGUAGES){
      const selected=samples[language],text='🙂 '+selected+'\r\n'+selected,start=text.lastIndexOf(selected),end=start+selected.length;
      const doc={id:globalThis.crypto.randomUUID(),title:'Synthetic '+language+' source',language,text,
        status:{[selected]:2},notes:{[selected]:'Synthetic private note'},gloss:{[selected]:{m:'Unreviewed annotation'}}};
      if(language==='zh-CN')doc.variety='Learner-declared mixed Traditional and Simplified script; spoken variety not supplied';
      documents.push(doc);
      const saved=await f.api('/api/lexa/state','POST',{requestId:globalThis.crypto.randomUUID(),expectedRevision:revision,state:{v:3,texts:documents}});
      revision=saved.revision;const stored=saved.state.texts.at(-1),ref=stored._nabu.sourceRef;
      assert.ok(ref,'registered source '+language);assert.equal(stored.text,text);assert.deepEqual(stored.status,doc.status);
      const workspace=await f.api('/api/circuit/workspace');
      await f.api('/api/circuit/workspace','PUT',{requestId:globalThis.crypto.randomUUID(),expectedRevision:workspace.revision,
        workspace:{...workspace.workspace,space:'practice',productMode:null,sourceRef:ref,position:{selectionStart:start,selectionEnd:end}}});
      await f.remount();assert.equal(f.app.state().contentId,ref.contentId);assert.equal(f.app.state().space,'practice');
      const snapshot=await f.api('/api/circuit/snapshot','POST',{sessionId:'desktop-practice-boundary',contentId:ref.contentId,language,context:{requested:true}});
      assert.equal(snapshot.card.practice.available,false,'manual Known never supplies a reviewed rubric '+language);
      if(doc.variety)assert.equal(snapshot.card.source.variety,doc.variety,'declared script/variety is retained without inference');
      const borrowed=catalogue.scenes.find(s=>s.language===language).reviewedTasks[0].taskRef;
      await assert.rejects(f.api('/api/circuit/practice/start','POST',{requestId:globalThis.crypto.randomUUID(),sessionId:'desktop-practice-boundary',contentId:ref.contentId,language,taskRef:borrowed}),error=>error.status===422);
      await f.click('Practise on my own',f.dom.window.document.querySelector('.ce-practice-space'));
      await until(()=>f.dom.window.document.querySelector('.ce-rehearsal'),'unscored rehearsal '+language);
      if(language==='ar'){
        const corrected=await f.api('/api/circuit/sources/revise','POST',{requestId:globalThis.crypto.randomUUID(),sourceRef:ref,
          text:'تصحيح جديد.\n'+text,reason:'Synthetic correction from another surface during rehearsal'});
        assert.notEqual(corrected.contentId,ref.contentId,'a correction has its own immutable source identity');
      }
      await f.click('Compare with the original');
      await until(()=>f.dom.window.document.querySelector('.ce-rehearsal .ce-opened-help'),'recorded reveal '+language);
      const original=f.dom.window.document.querySelector('.ce-rehearsal .ce-opened-help p[lang]');
      assert.equal(original.textContent,selected);assert.equal(original.lang,language);assert.equal(original.dir,'auto');
      await f.click('Back to my passage');
      await until(()=>f.calls.some(c=>c.path==='/workspace'&&c.body?.workspace.sourceRef?.contentId===ref.contentId&&c.body.workspace.space==='read'),'saved return '+language);
      assert.equal(f.dom.window.document.querySelector('.ce-reading-text').textContent,text,'return follows the chosen source, including after a concurrent correction');
      const returned=await f.api('/api/circuit/workspace');assert.deepEqual(returned.workspace.sourceRef,ref);
      assert.equal(returned.workspace.position.selectionStart,start);assert.equal(returned.workspace.position.selectionEnd,end);assert.equal(returned.workspace.productMode,null);
    }
    const state=await f.api('/api/lexa/state');assert.equal(state.state.texts.length,LANGUAGES.length);
    for(let i=0;i<documents.length;i++)for(const key of ['text','status','notes','gloss'])assert.deepEqual(state.state.texts[i][key],documents[i][key]);
    const history=await f.api('/api/content-progress');assert.equal(history.events.length,0,'manual marks, notes and unscored reveals are not responses');
    const exported=await f.api('/api/circuit/export');assert.equal(exported.exposures.length,LANGUAGES.length);
    assert.ok(exported.exposures.every(exposure=>JSON.parse(exposure.payload).kind==='answer-reveal'));
  }finally{await f.close();}
});

test('a nonexistent daylight-saving wall time cannot silently become a different deadline', {timeout:60000},async()=>{
  const prior=process.env.TZ;process.env.TZ='America/New_York';const f=await fixture();
  try{
    await f.mount();await f.click('Change my purpose');f.field('What would you like to do with this?').value='Understand this passage by the chosen time';
    const deadline=f.field('A specific deadline (optional)'),confirm=f.field('Use this date and time for my goal');deadline.value='2027-03-14T02:30';deadline.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));confirm.checked=true;
    await f.click('Save my purpose');assert.equal(f.calls.filter(x=>x.path==='/goal').length,0);assert.match(f.dom.window.document.querySelector('.ce-status').textContent,/valid local date and time/);
    deadline.value='2027-03-14T03:30';deadline.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));assert.equal(confirm.checked,false,'changing a deadline requires a new confirmation');confirm.checked=true;
    await f.click('Save my purpose');await until(()=>f.calls.some(x=>x.path==='/goal'),'valid deadline');
    const goal=(await f.api('/api/circuit/workspace')).goal;assert.equal(goal.deadlineTimeZone,'America/New_York');assert.equal(new Date(goal.deadlineAt).toISOString(),'2027-03-14T07:30:00.000Z');
  }finally{await f.close();if(prior===undefined)delete process.env.TZ;else process.env.TZ=prior;}
});

test('concurrent correction preserves the unsent edit and offers the exact newer revision', {timeout:60000},async()=>{
  const f=await fixture();try{
    await f.mount();await f.app.openSource({language:'en',title:'Synthetic correction conflict',text:'First original line.\nSecond original line.',origin:'pasted'});
    const original=f.calls.filter(x=>x.path==='/intake').at(-1).result.source;
    f.field('Corrected transcript').value='My unsent revision of the first line.\nSecond original line.';
    const remote=await f.api('/api/circuit/sources/revise','POST',{requestId:globalThis.crypto.randomUUID(),sourceRef:{contentId:original.contentId,version:original.version,language:'en'},text:'A newer correction from another surface.\nSecond original line.',reason:'Synthetic concurrent correction'});
    await f.click('Save a corrected version');await until(()=>f.button('Open newer version and discard this edit'),'explicit conflict recovery');
    assert.match(f.field('Corrected transcript').value,/My unsent revision/);assert.equal(f.app.state().contentId,original.contentId,'conflict must not silently replace the current source');
    await f.click('Open newer version and discard this edit');await until(()=>f.app.state().contentId===remote.contentId,'exact newer source');assert.match(f.dom.window.document.querySelector('.ce-reading-text').textContent,/newer correction from another surface/);
    const old=await f.api('/api/circuit/snapshot','POST',{sessionId:'days23-correction-session',language:'en',contentId:original.contentId,context:{requested:true}});assert.equal(old.card.source.text,original.text);
  }finally{await f.close();}
});

test('auditory assessment records actual start/end events and never unlocks an answer merely on a play click', {timeout:60000},async()=>{
  const f=await fixture({voices:[{lang:'fr-FR',name:'Software fixture voice',localService:true}]});try{
    const prefs=await f.api('/api/circuit/preferences');await f.api('/api/circuit/preferences','PUT',{expectedRevision:prefs.revision,preferences:{...prefs.preferences,directions:['listening'],allowAudio:true,goalMode:'practice'}});
    await f.mount({contentId:'moment:camille',language:'fr'});await f.click('Try a small check');await until(()=>f.button('Play the sentence'),'audio check');
    assert.equal(f.button('Check my answer').disabled,true);await f.click('Play the sentence');assert.ok(f.utterance);assert.equal(f.calls.filter(x=>x.path.endsWith('/playback')).length,0);
    f.utterance.onstart();await until(()=>f.calls.some(x=>x.body?.event==='started'),'start recorded');assert.equal(f.button('Check my answer').disabled,true);
    f.utterance.onend({elapsedTime:2.4});await until(()=>f.button('Check my answer')&&!f.button('Check my answer').disabled,'completion confirmed');
    const recorded=f.calls.filter(x=>x.path.endsWith('/playback'));assert.deepEqual(recorded.map(x=>x.body.event),['started','completed']);assert.equal(recorded.at(-1).result.attempt.playbackRecorded,true);
    const history=await f.api('/api/content-progress');assert.equal(history.events.filter(e=>e.cycle?.observation==='response').length,0,'playback does not invent a response');
    await f.click('Replay the sentence');f.utterance.onstart();await until(()=>f.calls.filter(x=>x.body?.event==='started').length===2,'replay start');f.utterance.onerror({elapsedTime:0.2});
    await until(()=>f.button('Try an available check'),'playback failure recovery');assert.equal(f.calls.filter(x=>x.body?.event==='completed').length,1,'error cannot fabricate completion');
  }finally{await f.close();}
});

test('support-dependent evidence changes help actually delivered by the real UI', {timeout:60000},async()=>{
  const f=await fixture();try{
    const history=createSupportFixture({actor:f.actor,at:Date.now()-3*DAY});
    const task=supportTask('moment-task:camille:first');
    // Distinct software episodes: a failed unaided response, then successful help.
    const a=history.begin(task.id);history.respond(a,{choice:(task.correctChoice+1)%task.options.length});
    history.now+=DAY;const b=history.begin(task.id);history.open(b,'translation');history.respond(b,{choice:task.correctChoice});
    await f.api('/api/content-progress','POST',{events:history.events});
    await f.mount({contentId:'moment:camille',language:'fr'});await f.click('Try a small check');
    await until(()=>f.dom.window.document.querySelector('.ce-help .ce-explanation'),'delivered adaptive support');
    const decision=f.calls.filter(x=>x.path==='/snapshot').at(-1).result;assert.equal(decision.selected.delivery.kind,'contextual-help');assert.ok(decision.selected.assistancePlan?.supportId);
    const reveal=f.calls.find(x=>x.path.endsWith('/support'));assert.equal(reveal.body.supportId,decision.selected.assistancePlan.supportId);
    assert.ok(f.dom.window.document.querySelector('.ce-help-reason'));assert.equal(f.dom.window.document.querySelector('.ce-read-space').hidden,false);
    assert.ok(f.dom.window.document.querySelector('.ce-check-choice'),'learner can still choose an available check');
    await f.click('Try the check');await until(()=>f.dom.window.document.querySelector('.ce-answer-form'),'explicit retry after help');
    const begun=f.calls.filter(x=>x.path==='/practice/start').at(-1).result;assert.equal(begun.recommendationFollowed,false,'explicit retry does not rewrite the model recommendation');
    const input=f.dom.window.document.querySelector('.ce-answer-form input[value="'+supportTask(begun.attempt.task.taskRef.id).correctChoice+'"]');assert.ok(input);input.checked=true;input.dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));
    await until(()=>!f.button('Check my answer').disabled,'confirmed practice start');await f.click('Check my answer');await until(()=>f.dom.window.document.querySelector('.ce-result')||f.calls.some(x=>x.path.endsWith('/answer')&&x.error),'scored response after repair');
    assert.ok(f.dom.window.document.querySelector('.ce-result'),JSON.stringify({status:f.dom.window.document.querySelector('.ce-status').textContent,errors:f.calls.filter(x=>x.error)}));
    await f.click('Back to my passage');await until(()=>!f.dom.window.document.querySelector('.ce-read-space').hidden,'return after explicit check');
    assert.equal(f.app.state().contentId,'moment:camille');
  }finally{await f.close();}
});

test('subtitle import preserves supplied timings; the media player connects only after a user gesture and records exposure', {timeout:60000},async()=>{
  const f=await fixture();try{
    await f.mount();const w=f.dom.window;
    let loads=0;w.HTMLMediaElement.prototype.load=function(){loads++;Object.defineProperty(this,'duration',{configurable:true,value:120});Object.defineProperty(this,'readyState',{configurable:true,value:1});this.dispatchEvent(new w.Event('loadedmetadata'));};
    w.HTMLMediaElement.prototype.play=function(){Object.defineProperty(this,'paused',{configurable:true,value:false});this.dispatchEvent(new w.Event('playing'));return Promise.resolve();};
    w.HTMLMediaElement.prototype.pause=function(){Object.defineProperty(this,'paused',{configurable:true,value:true});this.dispatchEvent(new w.Event('pause'));};
    const text='\ufeff1\r\n00:00:02,250 --> 00:00:04,500\r\nالبيت\r\nقريب.\r\n\r\n2\r\n00:00:08,000 --> 00:00:10,000\r\nالبيت بعيد.\r\n';
    const file=new w.File([text],'original-subtitles.srt',{type:'text/plain'}),picker=f.field('Or load a text or subtitle file');Object.defineProperty(picker,'files',{configurable:true,value:[file]});picker.dispatchEvent(new w.Event('change',{bubbles:true}));
    await until(()=>f.field('Your passage').value==='البيت\nقريب.\nالبيت بعيد.','reviewable subtitles');
    f.field('Language of this text').value='ar';f.field('Playable file link').value='https://media.example.test/original.mp3';f.field('Playback position in seconds').value='7';
    await f.click('Open my passage');await until(()=>f.dom.window.document.querySelector('.ce-media-player'),'owned source player');
    const intake=f.calls.filter(x=>x.path==='/intake').at(-1);assert.equal(intake.body.origin,'uploaded');assert.equal(intake.body.segments[0].startSeconds,2.25);assert.equal(intake.body.segments[1].start,13);
    assert.equal(intake.body.sourceImport.rawText,text);assert.equal(intake.result.snapshot.card.source.sourceImport.rawText,text);
    const audio=f.dom.window.document.querySelector('.ce-media-player audio');assert.equal(audio.hasAttribute('src'),false);assert.equal(loads,0,'opening the source does not contact the media host');
    await f.click('Open player');await until(()=>f.calls.some(x=>x.path==='/sources/exposure'&&x.body.kind==='playback-started'),'source exposure receipt');assert.equal(loads,1);assert.equal(audio.currentTime,7);
    f.field('Playback speed').value='0.75';f.field('Playback speed').dispatchEvent(new w.Event('change'));assert.equal(audio.playbackRate,0.75);
    f.field('Loop from (seconds)').value='2.25';f.field('Loop to (seconds)').value='4.5';f.field('Loop this section').checked=true;audio.currentTime=4.6;audio.dispatchEvent(new w.Event('timeupdate'));assert.equal(audio.currentTime,2.25);
    f.field('Loop this section').checked=false;audio.currentTime=9;audio.dispatchEvent(new w.Event('timeupdate'));audio.pause();
    await until(()=>f.calls.filter(x=>x.path==='/workspace').some(x=>x.body?.workspace.position.seconds===9),'saved actual player position');
    const sourceId=f.app.state().contentId;await f.remount();assert.equal(f.app.state().contentId,sourceId);assert.equal((await f.api('/api/circuit/workspace')).workspace.position.seconds,9);
    const reader=f.dom.window.document.querySelector('.ce-reading-text'),raw=reader.textContent,start=raw.lastIndexOf('البيت'),end=start+'البيت'.length;
    const walker=f.dom.window.document.createTreeWalker(reader,f.dom.window.NodeFilter.SHOW_TEXT),range=f.dom.window.document.createRange();let node,offset=0;
    while((node=walker.nextNode())){if(start>=offset&&start<offset+node.textContent.length)range.setStart(node,start-offset);if(end>offset&&end<=offset+node.textContent.length){range.setEnd(node,end-offset);break;}offset+=node.textContent.length;}
    const selection=f.dom.window.getSelection();selection.removeAllRanges();selection.addRange(range);reader.dispatchEvent(new f.dom.window.MouseEvent('mouseup',{bubbles:true}));
    const priorIntakes=f.calls.filter(x=>x.path==='/intake').length;await f.click('Open selected phrase');await until(()=>f.calls.filter(x=>x.path==='/intake').length>priorIntakes,'highlighted subtitle intake');
    const highlighted=f.calls.filter(x=>x.path==='/intake').at(-1);assert.equal(highlighted.body.selectionStart,start);assert.equal(highlighted.body.selectionEnd,end);
    assert.equal(highlighted.body.sourceImport.rawText,text);assert.equal(highlighted.result.snapshot.card.source.sourceImport.rawText,text);assert.deepEqual(highlighted.result.snapshot.card.source.segments,intake.result.snapshot.card.source.segments);
    assert.equal(highlighted.result.snapshot.card.source.text.slice(start,end),'البيت');
    await until(()=>f.button('Save a corrected version')&&!f.button('Save a corrected version').disabled,'correction ready');
    assert.equal(f.field('Corrected transcript').value,raw.replace(/\r\n/g,'\n'),'the unchanged browser textarea normalizes CRLF');
    f.field('Starts at (seconds)').value='3';f.field('Ends at (seconds)').value='4';
    await f.click('Save a corrected version');await until(()=>f.calls.some(x=>x.path==='/sources/revise'&&x.result),'timing-only source correction');
    const retiming=f.calls.find(x=>x.path==='/sources/revise'&&x.result);assert.equal(retiming.body.text,raw);assert.equal(retiming.result.source.text,raw);
    assert.equal(retiming.result.source.sourceImport.rawText,text);assert.equal(retiming.result.source.sourceImport.textStatus,'original');assert.equal(retiming.result.source.sourceImport.timingStatus,'edited');assert.equal(retiming.result.source.segments[0].startSeconds,3);
    assert.equal(retiming.result.source.offset,start);assert.equal(retiming.result.source.endOffset,end);
    const events=await f.api('/api/content-progress');assert.equal(events.events.filter(e=>e.cycle?.observation==='response').length,0,'source playback never invents an assessed response');
  }finally{await f.close();}
});

test('feedback acknowledgement loss retries one real backend report per registered language without attaching source text', {timeout:90000},async()=>{
  const first=new Set(),f=await fixture({afterResponse(call){
    if(call.path==='/feedback'&&!first.has(call.body.requestId)){first.add(call.body.requestId);throw Error('Synthetic acknowledgement loss after committed feedback');}
  }});
  try{
    await f.mount();const catalogue=await f.api('/api/circuit/catalogue');
    for(const [code] of LANGUAGES){
      const source=catalogue.scenes.find(scene=>scene.language===code);assert.ok(source);
      await f.app.openSource({language:code,text:source.text+' PRIVATE_SOURCE_NOT_A_FEEDBACK_ATTACHMENT',title:'Synthetic '+code});
      await f.click('Send feedback');f.field('Your note').value='Synthetic usability report for '+code;f.field('Include the current space and language').checked=true;
      await f.click('Send my note');await until(()=>/Sending could not be confirmed/.test(f.dom.window.document.querySelector('.ce-feedback').textContent)&&!f.button('Send my note').disabled,'uncertain receipt '+code);
      assert.equal(f.field('Your note').readOnly,true);await f.click('Close feedback');await f.app.setSpace('saved');await f.click('Send feedback');await f.click('Send my note');
      await until(()=>f.dom.window.document.querySelector('.ce-feedback').hidden,'real retried receipt '+code);
      const pair=f.calls.filter(call=>call.path==='/feedback'&&call.body?.context?.language===code);assert.equal(pair.length,2);assert.deepEqual(pair[0].body,pair[1].body);assert.equal(pair[0].result.id,pair[1].result.id);assert.equal(pair[1].body.context.space,'read');
      assert.match(f.dom.window.document.querySelector('.ce-status').textContent,new RegExp(pair[0].result.id));
    }
    const reports=await f.api('/api/circuit/feedback');assert.equal(reports.total,LANGUAGES.length);assert.equal(reports.items.length,LANGUAGES.length);
    assert.deepEqual(new Set(reports.items.map(row=>row.context.language)),new Set(LANGUAGES.map(([code])=>code)));
    assert.equal(JSON.stringify(reports).includes('PRIVATE_SOURCE_NOT_A_FEEDBACK_ATTACHMENT'),false);
    assert.equal((await f.api('/api/content-progress')).events.filter(event=>event.cycle?.observation==='response').length,0);
  }finally{await f.close();}
});

test('uncertain answer receipts freeze the original choice and retry exactly one backend answer across all languages',{timeout:120000},async()=>{
  const lost=new Set();
  const f=await fixture({afterResponse:async(call)=>{
    if(call.path.endsWith('/answer')&&!lost.has(call.body.requestId)){lost.add(call.body.requestId);throw Error('Synthetic acknowledgement loss after committed answer');}
  }});
  try{
    await f.mount();const catalogue=await f.api('/api/circuit/catalogue');
    for(const [code] of LANGUAGES){
      await f.app.openSource(catalogue.scenes.find(s=>s.language===code));await f.click('Try a small check');
      await until(()=>f.dom.window.document.querySelector('.ce-answer-form'),'answer form '+code);
      const started=f.calls.filter(x=>x.path==='/practice/start'&&x.result&&!x.body.readOnly).at(-1).result.attempt;
      const task=supportTask(started.task.taskRef.id),choice=task.correctChoice;
      assert.ok(Number.isInteger(choice),'authored recognition '+code);
      const radio=f.dom.window.document.querySelector(`.ce-answer-form input[value="${choice}"]`);radio.checked=true;radio.dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));
      await until(()=>!f.button('Check my answer').disabled,'answer ready '+code);await f.click('Check my answer');
      await until(()=>f.dom.window.document.querySelector('.ce-status').dataset.error==='true','lost answer acknowledgement '+code);
      assert.ok([...f.dom.window.document.querySelectorAll('.ce-answer-form input,.ce-answer-form textarea')].every(n=>n.disabled),'uncertain answer stays locked '+code);
      assert.match(f.dom.window.document.querySelector('.ce-answer-form').textContent,/original answer/i);
      await f.click('Retry my original answer');await until(()=>f.dom.window.document.querySelector('.ce-result'),'confirmed original answer '+code);
      const calls=f.calls.filter(x=>x.path===`/practice/${started.id}/answer`&&x.body);
      assert.equal(calls.length,2);assert.deepEqual(calls[0].body,calls[1].body,'same answer and identity '+code);
      assert.deepEqual(calls[0].body.response,{choice});
      assert.equal(calls[0].result.result.eventId,calls[1].result.result.eventId,'single observation '+code);
      assert.equal(calls[1].result.result.scoring.score,1);
      const current=await f.api('/api/circuit/practice/'+started.id);assert.equal(current.attempt.status,'answered');
    }
  }finally{await f.close();}
});

test('native and IPv6 HTTP media preserve source and reference across every registered language',{timeout:120000},async()=>{
  const f=await fixture();try{
    await f.mount();const catalogue=await f.api('/api/circuit/catalogue');
    for(const [language] of LANGUAGES){
      const text=catalogue.scenes.find(scene=>scene.language===language).text;
      for(const [native,url,blocked] of [[false,'https://media.example.test/song.mp3',false],[false,'http://localhost:8000/song.mp3',false],[false,'http://[::1]:8000/song.mp3',true],[true,'http://127.0.0.1:8000/song.mp3',true],[true,'https://media.example.test/song.mp3',false]]){
        if(native)f.dom.window.NabuNative={apiOrigin:'https://nabu.example.test'};else delete f.dom.window.NabuNative;
        await f.app.openSource({text,title:'Media boundary fixture',language,seconds:12,media:{kind:'audio',url}});
        const document=f.dom.window.document,player=document.querySelector('.ce-media-player');assert.ok(player);
        assert.equal(document.querySelector('.ce-reading-text').textContent,text);
        assert.match(document.querySelector('.ce-original-source').textContent,/0:12/);
        if(blocked){assert.ok(player.classList.contains('ce-media-unavailable'));assert.equal(player.querySelector('audio,video'),null);assert.ok(player.textContent.includes(url));assert.match(player.textContent,/HTTPS/);}
        else {assert.ok(player.querySelector('audio'));assert.equal(player.querySelector('audio').getAttribute('src'),null,'never connect before explicit Open player');}
        const snapshot=await f.api('/api/circuit/snapshot','POST',{sessionId:'playback-boundary',contentId:f.app.state().contentId,language,context:{requested:true}});
        assert.equal(snapshot.card.source.media.url,url,'original reference is not rewritten');
      }
    }
  }finally{await f.close();}
});

test('actual cancellation acknowledgement loss keeps reading available and reconciles the exact closed attempt',{timeout:60000},async()=>{
  let dropped=false;
  const f=await fixture({afterResponse:async(call)=>{if(call.path.endsWith('/cancel')&&!dropped){dropped=true;throw Error('Synthetic cancellation acknowledgement loss');}}});
  try{
    await f.mount({contentId:'moment:camille',language:'fr'});await f.click('Try a small check');
    await until(()=>f.dom.window.document.querySelector('.ce-answer-form'),'check');
    const attempt=f.calls.filter(c=>c.path==='/practice/start'&&c.result).at(-1).result.attempt;
    await f.app.setSpace('read');await until(()=>!f.button('Retry closing the previous check').hidden,'closure retry');
    assert.equal(f.dom.window.document.querySelector('.ce-read-space').hidden,false);
    assert.equal((await f.api('/api/circuit/practice/'+attempt.id)).attempt.status,'cancelled');
    await f.click('Retry closing the previous check');await until(()=>f.button('Retry closing the previous check').hidden,'reconciled actual closure');
    assert.equal(f.calls.filter(c=>c.path===`/practice/${attempt.id}/cancel`&&c.body).length,1,'reconcile, do not re-cancel');
    await f.app.setSpace('practice');assert.equal(f.dom.window.document.querySelector('.ce-answer-form'),null,'old attempt never resumes');
  }finally{await f.close();}
});

test('leaving during a committed answer reconciles that result without inventing a cancellation or reopening practice',{timeout:60000},async()=>{
  let release;
  const f=await fixture({afterResponse:async call=>{if(call.path.endsWith('/answer'))await new Promise(resolve=>{release=resolve;});}});
  try{
    await f.mount({contentId:'moment:camille',language:'fr'});await f.click('Try a small check');
    await until(()=>f.dom.window.document.querySelector('.ce-answer-form'),'check');
    await f.click('Show translation');await until(()=>f.dom.window.document.querySelector('.ce-opened-help'),'revealed assistance');
    const attempt=f.calls.filter(c=>c.path==='/practice/start'&&c.result).at(-1).result.attempt;
    const choice=supportTask(attempt.task.taskRef.id).correctChoice,radio=f.dom.window.document.querySelector(`.ce-answer-form input[value="${choice}"]`);
    radio.checked=true;radio.dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));
    await f.click('Check my answer');await until(()=>release,'committed answer awaiting receipt');
    await f.app.setSpace('read');await until(()=>f.calls.some(c=>c.path===`/practice/${attempt.id}`&&c.result?.attempt.status==='answered'),'terminal result reconciled');
    release();release=null;
    await until(()=>f.button('Retry closing the previous check').hidden,'closure settled');
    const current=(await f.api('/api/circuit/practice/'+attempt.id)).attempt;
    assert.equal(current.status,'answered');assert.equal(current.result.scoring.score,1);
    assert.equal(current.result.independent,false);assert.ok(current.result.assistance.extra.includes('translation'));
    assert.equal(f.app.state().space,'read');assert.equal(f.app.state().contentId,'moment:camille');
    assert.equal(f.dom.window.document.querySelector('.ce-result'),null,'late receipt cannot reopen a retired check');
    const responses=(await f.api('/api/content-progress')).events.filter(e=>e.cycle?.observation==='response');
    assert.equal(responses.length,1);assert.equal(responses[0].id,current.result.eventId);
  }finally{release?.();await f.close();}
});

test('abrupt client disposal leaves an unanswered attempt unscored and never resumes it as an answer',{timeout:60000},async()=>{
  const f=await fixture();try{
    await f.mount({contentId:'moment:camille',language:'fr'});await f.click('Try a small check');
    await until(()=>f.dom.window.document.querySelector('.ce-answer-form'),'check');
    const attempt=f.calls.filter(c=>c.path==='/practice/start'&&c.result).at(-1).result.attempt;
    await f.remount();
    assert.equal(f.app.state().contentId,'moment:camille');assert.equal(f.dom.window.document.querySelector('.ce-answer-form'),null);
    const unresolved=(await f.api('/api/circuit/practice/'+attempt.id)).attempt;
    assert.equal(unresolved.status,'open');assert.equal(unresolved.result,null);
    assert.equal((await f.api('/api/content-progress')).events.filter(e=>e.cycle?.observation==='response').length,0);
    await f.app.setSpace('read');assert.equal(f.dom.window.document.querySelector('.ce-reading-text').lang,'fr');
    assert.equal(f.calls.filter(c=>c.path===`/practice/${attempt.id}/answer`).length,0);
  }finally{await f.close();}
});
