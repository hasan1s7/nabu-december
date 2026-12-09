import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createJournalServer} from './journal-server.mjs';
import {openJournal} from './account-journal.mjs';
import {makePin} from './alignment.mjs';
import {documents,exercises} from './alignment-packs/index.mjs';
import {createReviewedRecordingEvent,dueQueue} from './aligned-exercises.mjs';

test('two account sessions share a persisted verified stream; retries and conflicting actions stay atomic',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'nabu-account-')), database=join(dir,'journal.sqlite');
  let server,origin;
  async function start(){
    server=createJournalServer({database});server.listen(0,'127.0.0.1');await once(server,'listening');
    origin='http://127.0.0.1:'+server.address().port;
  }
  async function stop(){const closed=once(server,'close');server.close();await closed;}
  async function call(method,path,body,token){
    const response=await fetch(origin+'/api/aligned/'+path,{method,
      headers:{origin,'content-type':'application/json',...(token&&{cookie:token})},
      ...(body!==undefined&&{body:JSON.stringify(body)})});
    return {status:response.status,token:response.headers.get('set-cookie')?.split(';')[0],data:await response.json()};
  }
  try {
    await start();
    const deviceA=await call('POST','account',{});
    assert.equal(deviceA.status,201);
    const {learnerId,pairingKey}=deviceA.data;
    const deviceB=await call('POST','session',{pairingKey});
    assert.equal(deviceB.data.learnerId,learnerId);
    assert.notEqual(deviceB.token,deviceA.token);
    const outsider=await call('POST','account',{});
    const send=(actions,device=deviceA)=>call('POST','events',{learnerId,actions},device.token);
    const source=documents.find(d=>d.id==='fr/negation');
    const pin={...makePin(source,'source',source.lines[0].text.indexOf('ne ')),contextId:source.id};
    const exercise=exercises.find(e=>e.id==='fr/negation/exercise/train');
    const at=Date.now()-100;
    const show={id:'show-a',at,kind:'show',exerciseId:exercise.id,stimulusVersion:exercise.stimulusVersion,anchor:pin,shown:{stimulus:exercise.stimulus}};
    const answer={id:'answer-a',at:at+1,kind:'answer',attemptId:show.id,anchor:pin,response:exercise.answer.accepted[0]};
    assert.equal((await send([show,answer])).status,200);
    assert.equal((await send([show,answer],deviceB)).data.events.length,2);
    assert.equal((await send([{...answer,response:'different'}])).status,409);
    assert.equal((await send([{...answer,id:'second-first'}])).status,409);
    assert.equal((await send([{id:'extra',kind:'save',at,anchor:pin},{...show,id:'bad',shown:{options:['forged']}}])).status,422);
    assert.equal((await send([{...show,id:'stale',anchor:{...pin,edition:400}}])).status,422);
    assert.equal((await send([{...answer,id:'replay',stream:'replay'}])).status,422);
    assert.equal((await send([{...answer,id:'review',kind:'review'}])).status,403);
    assert.equal((await send([show],outsider)).status,409);
    const rows=(await call('GET','events?after=0',undefined,deviceB.token)).data;
    assert.deepEqual(rows.events.map(e=>e.id),['show-a','answer-a']);
    assert.equal(dueQueue(rows.events,learnerId)[0].dueAt,at+1+2*86400000);
    assert.equal((await call('GET','events?after='+rows.cursor,undefined,deviceB.token)).data.events.length,0);
    assert.equal((await call('GET','events',undefined,outsider.token)).data.events.length,0);
    assert.equal((await call('GET','events')).status,401);
    for(const name of ['word-card/account-journal.mjs','word-card/%69ndependent-review.mjs','decision-desk-private/review-holdouts.mjs','word-card/%2e%2e/%2e%2e/decision-desk-private/review-holdouts.mjs']) {
      assert.equal((await fetch(origin+'/'+name)).status,404);
    }
    assert.equal((await fetch(origin+'/word-card/index.html')).status,200);
    assert.equal((await fetch(origin+'/api/aligned/account',{method:'POST',headers:{origin:'https://unrelated.invalid','Content-Type':'application/json'},body:'{}'})).status,403);
    await stop();await start();
    const restarted=(await call('GET','events',undefined,deviceB.token)).data;
    assert.deepEqual(restarted.events,rows.events);
    assert.equal((await call('DELETE','session',{},deviceA.token)).status,200);
    assert.equal((await call('GET','session',undefined,deviceA.token)).data.learnerId,null);
    assert.equal((await call('GET','session',undefined,deviceB.token)).data.learnerId,learnerId);
  } finally {if(server?.listening)await stop();await rm(dir,{recursive:true,force:true});}
});

test('verified speaking credit conceals the reviewer account in new and historical learner receipts',()=>{
  const journal=openJournal(':memory:');
  try {
    const now=Date.now();
    const {learnerId}=journal.create(now), reviewerId=journal.create(now).learnerId;
    const exercise=exercises.find(e=>e.id==='voice/fr/pool');
    const doc=documents.find(d=>d.id==='fr/negation');
    const anchor={...makePin(doc,'source',doc.lines[0].text.indexOf('ne ')),contextId:doc.id};
    const sha256='e'.repeat(64);
    const show={id:'speak',kind:'show',at:now-1000,exerciseId:exercise.id,stimulusVersion:exercise.stimulusVersion,anchor};
    const answer={id:'spoken',kind:'answer',at:now-100,attemptId:show.id,anchor,response:'sha256:'+sha256,
      shown:{recording:{sha256,mimeType:'audio/wav',bytes:100,durationMs:500}}};
    journal.write(learnerId,[show,answer],now);
    const {id:rubricId,version:rubricVersion}=exercise.answer.rubric;
    const receipt=createReviewedRecordingEvent({learnerId,reviewerId,attemptId:show.id,answerId:answer.id,
      rubricId,rubricVersion,verdict:'match',sha256,at:now},journal.eventsFor(learnerId));
    journal.appendReview(learnerId,receipt);
    const stored=journal.db.prepare('SELECT event FROM aligned_events WHERE owner=? AND id=?').get(learnerId,receipt.id);
    assert.ok(!stored.event.includes(reviewerId));
    for (const historical of [false,true]) {
      if (historical) journal.db.prepare('UPDATE aligned_events SET event=? WHERE owner=? AND id=?')
        .run(JSON.stringify(receipt),learnerId,receipt.id);
      const records=journal.read(learnerId,0).events;
      assert.equal(records.at(-1).id,receipt.id);
      assert.ok(!JSON.stringify(records).includes(reviewerId));
      assert.ok(!JSON.stringify(journal.eventsFor(learnerId)).includes(reviewerId));
      assert.equal(dueQueue(records,learnerId,now)[0].independentCount,1);
    }
  } finally { journal.close(); }
});
