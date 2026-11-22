/** Shared UI + actual authenticated ASGI/SQLite/model. All histories below are
 * explicitly synthetic software fixtures, never human learning observations. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {DAY} from '../public/nabu-core.js';
import {createCircuitClient} from '../public/nabu-circuit-client.js';
import {mountCircuitExperience} from '../public/nabu-circuit-ui.js';
import {createSupportFixture} from '../tools/support_cycle_fixtures.mjs';
import {supportTask} from '../public/nabu-support-tasks.js';

const root=fileURLToPath(new URL('../',import.meta.url));
async function until(predicate,label) {
  const deadline=Date.now()+20000;
  while(Date.now()<deadline){if(predicate())return;await new Promise(r=>setTimeout(r,10));}
  throw Error('Timed out: '+label);
}
async function backendFixture() {
  const python=process.env.NABU_TEST_PYTHON||(existsSync(root+'.venv/bin/python')?root+'.venv/bin/python':'python3');
  const child=spawn(python,['-u','tools/circuit_ui_fixture.py'],{cwd:root,stdio:['pipe','pipe','pipe']});
  const pending=new Map();let serial=0,resolveReady,rejectReady,stderr='';
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const exited=new Promise(resolve=>child.once('exit',resolve));
  child.stderr.on('data',c=>{stderr=(stderr+c).slice(-2000);});
  const lines=createInterface({input:child.stdout});
  lines.on('line',line=>{
    const value=JSON.parse(line);if(value.type==='ready'){resolveReady(value);return;}
    const item=pending.get(value.id);if(!item)return;pending.delete(value.id);
    if(value.fixtureError)item.reject(Error(value.fixtureError));else item.resolve(value);
  });
  child.once('error',rejectReady);
  child.once('exit',code=>{const error=Error('Fixture exited '+code+': '+stderr);rejectReady(error);for(const p of pending.values())p.reject(error);pending.clear();});
  const initial=await ready;
  const request=body=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,...body})+'\n');});
  async function api(path,method='GET',body) {
    const reply=await request({path,method,body,headers:{'X-CSRF-Token':initial.session.csrf,'X-Nabu-Account':initial.session.user.id}});
    const value=JSON.parse(reply.text);
    if(reply.status>=400)throw Object.assign(Error(JSON.stringify(value)),{status:reply.status});
    return value;
  }
  return {initial,api,async close(){await until(()=>pending.size===0,'outstanding fixture calls');await request({op:'close'});child.stdin.end();await exited;lines.close();}};
}

test('written model-selected check is delivered by the actual UI and backend with a recorded comparator', {timeout:60000}, async()=>{
  const backend=await backendFixture();let ui,client,dom;
  try {
    const actor={userId:backend.initial.session.user.id,tenantId:null};
    const f=createSupportFixture({actor,at:Date.now()-17*DAY});
    // Separate days/episodes exercise existing admission and forgetting rules.
    // This awkward history is a counterexample fixture, not a learner profile.
    for(const [kind,count] of [['first',10],['write',6]])for(let i=0;i<count;i++){
      f.now+=DAY+1;const t=supportTask('moment-task:camille:'+kind),attempt=f.begin(t.id);
      f.respond(attempt,kind==='write'?{answer:t.rubric.full[0]}:{choice:0});
    }
    for(let offset=0;offset<f.events.length;offset+=50){
      const ingested=await backend.api('/api/content-progress','POST',{events:f.events.slice(offset,offset+50)});
      assert.ok(ingested);
    }
    const prefs=await backend.api('/api/circuit/preferences');
    await backend.api('/api/circuit/preferences','PUT',{expectedRevision:prefs.revision,
      preferences:{...prefs.preferences,goalMode:'practice',directions:['reading','writing'],allowAudio:false}});
    const observed=[];
    client=createCircuitClient({getActor:()=>actor,transport:async call=>{
      const result=await backend.api('/api/circuit'+call.path,call.method,call.body);
      observed.push({path:call.path,result});return result;
    }});
    dom=new JSDOM('<main id="reader"></main>',{url:'http://testserver/learn',pretendToBeVisual:true});
    dom.window.scrollTo=()=>{};
    ui=mountCircuitExperience({root:dom.window.document.getElementById('reader'),client,
      initialSource:{contentId:'moment:camille',language:'fr'}});
    await ui.ready;
    const button=[...dom.window.document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Try a small check');
    assert.ok(button);button.click();
    await until(()=>dom.window.document.querySelector('.ce-task-sheet'),'real response task');
    const decision=observed.filter(r=>r.path==='/snapshot').at(-1).result;
    assert.equal(decision.decisionPolicy.mode,'conditional-model',JSON.stringify({selected:decision.selected,policy:decision.decisionPolicy}));
    assert.equal(decision.decisionPolicy.simpleComparator.candidateId,'task:moment-task:camille:first@1');
    assert.equal(decision.selected.taskRef.id,'moment-task:camille:write',JSON.stringify({selected:decision.selected,policy:decision.decisionPolicy}));
    const started=observed.find(r=>r.path==='/practice/start').result;
    assert.equal(started.attempt.task.taskRef.id,decision.selected.taskRef.id);
    assert.equal(started.recommendationFollowed,true);
    assert.equal(started.attempt.decisionId,started.decision.id);
    assert.equal(started.decision.stage,'practice-start');
    assert.equal(started.decision.result.decisionPolicy.simpleComparator.candidateId,decision.decisionPolicy.simpleComparator.candidateId);
    assert.equal((await backend.api('/api/circuit/decisions/'+started.decision.id+'/replay','POST',{})).matched,true);
    assert.ok(dom.window.document.querySelector('.ce-task-sheet textarea'),'The selected writing task must expose its real answer field.');
    assert.match(dom.window.document.querySelector('.ce-practice-heading').textContent,/previous answers help Nabu choose this check/i);
    assert.equal(dom.window.document.querySelector('.ce-read-space').hidden,true);
    const stored=await backend.api('/api/content-progress');
    assert.equal(stored.events.filter(e=>e.cycle?.observation==='response').length,16,'Opening the new task must not fabricate a response.');
  } finally {ui?.destroy();client?.dispose();dom?.window.close();await backend.close();}
});
