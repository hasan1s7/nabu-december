import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {reviewRequest} from './independent-review.mjs';
import {createExerciseEvent,dueQueue} from './aligned-exercises.mjs';
import {exercises,documents} from './alignment-packs/index.mjs';
import {holdouts,delayMs} from '../../decision-desk-private/review-holdouts.mjs';

const reviewer='account:synthetic-reviewer', learner='account:synthetic-reader';
function fixture(){
  const db=new DatabaseSync(':memory:');const streams=new Map();let now=1000;
  function eventsFor(id){if(!streams.has(id))streams.set(id,[]);return streams.get(id);}
  function request(owner,path,body) {
    let result;
    reviewRequest({req:{method:body?'POST':'GET'},url:new URL('http://localhost/api/review/'+path),
      body:body?{expectedAccount:owner,...body}:null,learnerId:owner,now,db,
      events:()=>eventsFor(owner),eventsFor,appendReview:(id,e)=>eventsFor(id).push(e),
      send:(status,body)=>{result={status,body};}});
    return result;
  }
  return {db,eventsFor,request,at(t){now=t;}};
}
test('two-stage blind review is role-gated, pins an edition and records immutable decisions',()=>{
  const f=fixture(),old=process.env.NABU_REVIEWERS;process.env.NABU_REVIEWERS=reviewer;
  try {
    const state=f.request(reviewer,'state?exercise='+encodeURIComponent(exercises[1].id)).body;
    const subject=state.requestedItem || state.items[0].id;
    assert.equal(f.request(learner,'item/open',{subject}).status,403);
    assert.equal(f.request(reviewer,'item/open',{subject,expectedAccount:learner}).status,409);
    for(const handle of [subject,state.items.find(s=>s.label.includes('Alignment')).id]){
      const task=f.request(reviewer,'item/open',{subject:handle}).body;
      assert.equal(task.keyed,undefined);assert.equal(task.item.id,undefined);assert.equal(task.item.accepted,undefined);
      assert.equal(f.request(reviewer,'item/compare',{id:task.id,verdict:'accept',comparison:'fixture'}).status,409);
      const independent={id:task.id,independent:true,response:'simulated blind interpretation',disposition:'unresolved',rationale:'simulation fixture'};
      assert.equal(f.request(reviewer,'item/submit',{...independent,independent:false}).status,400);
      const receipt=f.request(reviewer,'item/submit',independent);assert.equal(receipt.status,200);assert.ok(receipt.body.keyed);
      assert.equal(f.request(reviewer,'item/submit',independent).status,409);
      assert.equal(f.request(reviewer,'item/compare',{id:task.id,verdict:'revise',comparison:'fixture only'}).status,200);
      assert.equal(f.request(reviewer,'item/compare',{id:task.id,verdict:'accept',comparison:'overwrite'}).status,409);
    }
    assert.equal(f.request(reviewer,'state').body.myAssessments.length,2);
  } finally {if(old==null)delete process.env.NABU_REVIEWERS;else process.env.NABU_REVIEWERS=old;f.db.close();}
});
test('held-out reading measures one first answer after the 48-hour server gate; withdrawal cannot recycle an exposed item',()=>{
  const f=fixture();
  try{
    for(const [language,h] of Object.entries(holdouts)){
      assert.ok(!exercises.some(e=>e.stimulus===h.stimulus || e.audio?.transcript===h.stimulus));
      assert.ok(!documents.some(d=>d.lines.some(l=>l.text===h.stimulus)));
      const owner=learner+language;f.at(1000);
      assert.equal(f.request(owner,'trial/enroll',{language,consent:true}).status,409);
      const e=exercises.find(e=>e.targetIds.includes(h.target)&&e.format==='choice');
      assert.ok(e);f.eventsFor(owner).push({kind:'show',exercise:e,id:'presentation',at:250},{kind:'answer',id:'first',attemptId:'presentation',at:800});
      assert.equal(f.request(owner,'trial/enroll',{language,consent:false}).status,400);
      const ticket=f.request(owner,'trial/enroll',{language,consent:true}).body;
      assert.equal(ticket.stimulus,undefined);assert.equal(ticket.due,1000+delayMs);
      assert.equal(f.request(learner,'trial/open',{id:ticket.id}).status,404);
      f.at(ticket.due-1);assert.equal(f.request(owner,'trial/open',{id:ticket.id}).status,409);
      f.at(ticket.due);const item=f.request(owner,'trial/open',{id:ticket.id}).body;
      assert.equal(item.stimulus,h.stimulus);assert.equal(item.answer,undefined);
      if(language==='ar')f.request(owner,'trial/open',{id:ticket.id});
      const result=f.request(owner,'trial/submit',{id:ticket.id,answer:item.options[h.answer],assistance:language==='ru'?'used':'none',priorExposure:'unseen'});
      assert.equal(result.status,200);assert.equal(result.body.correct,true);
      assert.equal(result.body.countsAsUnaided,!['ru','ar'].includes(language));
      if(language==='fr'){
        assert.equal(result.body.eligibleForRetentionComparison,true);
        f.eventsFor(owner).push({kind:'show',exercise:e,id:'offline',at:ticket.due-200},
          {kind:'answer',attemptId:'offline',id:'offline-answer',at:ticket.due-100});
        const afterSync=()=>f.request(owner,'state').body.trials[0].outcome;
        assert.equal(afterSync().eligibleForRetentionComparison,false);
        assert.equal(afterSync().extraPracticeAnswers,1);assert.equal(afterSync().countsAsUnaided,true);
        f.eventsFor(owner).push({kind:'help',at:ticket.due+1});
        assert.equal(afterSync().countsAsUnaided,true);
        f.eventsFor(owner).push({kind:'hint',at:ticket.due});
        assert.equal(afterSync().countsAsUnaided,false);
        assert.equal(afterSync().firstAnswer,result.body.firstAnswer);
      }
      assert.equal(f.request(owner,'trial/submit',{id:ticket.id,answer:'I’m not sure',assistance:'none',priorExposure:'unseen'}).status,409);
      assert.equal(f.request(owner,'trial/withdraw',{id:ticket.id}).status,200);
      assert.equal(f.request(owner,'trial/enroll',{language,consent:true}).status,409);
    }
  }finally{f.db.close();}
});
test('voice review verifies consent, original audio, distinct reviewer, first answer, and immutable rubric before scheduling',()=>{
  const f=fixture(),old=process.env.NABU_REVIEWERS;process.env.NABU_REVIEWERS=[learner,reviewer].join(',');
  try{
    const target='fr/ne-pas/negation',d={targetId:target,skill:'production',modality:'speaking'};
    const ex={id:'simulated-speech',move:'use',sourceLanguage:'fr',promptLanguage:'en',responseLanguage:'fr',contextId:'voice-sim',
      format:'recording',stimulus:'A practice situation.',prompt:'Say one sentence.',targetIds:[target],demands:[d],supports:[d],
      answer:{status:'authored',accepted:[],method:'human-rubric',rubric:{id:'sim-rubric',version:1,criteria:['Convey the intended negation.']}},ambiguity:'Fixture for verifying the review contract.'};
    const rows=f.eventsFor(learner),anchor={sourceId:'doc',edition:1,occurrenceId:'id',sourceLanguage:'fr'};
    const show=createExerciseEvent({kind:'show',learnerId:learner,anchor,exercise:ex,at:1000},rows);rows.push(show);
    // A synthetic PCM waveform for service transport. The judgments here are test fixtures.
    const bytes=Buffer.alloc(44+8000);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
    bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);
    bytes.writeUInt32LE(16000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(8000,40);
    const sha256=createHash('sha256').update(bytes).digest('hex');
    const first=createExerciseEvent({kind:'answer',response:'sha256:'+sha256,learnerId:learner,anchor,at:2000,attemptId:show.id,
      shown:{recording:{sha256,mimeType:'audio/wav',bytes:bytes.length,durationMs:500}}},rows);rows.push(first);f.at(2200);
    const packet={answerId:first.id,attemptId:show.id,exerciseId:ex.id,mime:'audio/wav',data:bytes.toString('base64'),consent:true};
    assert.equal(f.request(learner,'voice',{...packet,consent:false}).status,400);
    assert.equal(f.request(learner,'voice',{...packet,answerId:'revision'}).status,409);
    const stored=f.request(learner,'voice',packet);assert.equal(stored.status,200);
    const id=stored.body.id;assert.equal(f.request(learner,'voice/open',{id}).status,404);
    assert.equal(f.request(reviewer,'voice/submit',{id,verdict:'match',rationale:'simulation fixture',independent:true}).status,409);
    const opened=f.request(reviewer,'voice/open',{id}).body;assert.equal(opened.data,packet.data);assert.equal(opened.owner,undefined);
    f.at(2500);const judged=f.request(reviewer,'voice/submit',{id,verdict:'match',rationale:'simulation fixture',independent:true});
    assert.equal(judged.status,200);
    assert.equal(f.request(reviewer,'voice/submit',{id,verdict:'mismatch',rationale:'overwrite',independent:true}).status,409);
    assert.equal(dueQueue(rows,learner,3000)[0].independentCount,1);
    assert.equal(f.request(learner,'voice/withdraw',{id}).status,200);
    assert.equal(f.request(reviewer,'voice/open',{id}).status,404);
  }finally{if(old==null)delete process.env.NABU_REVIEWERS;else process.env.NABU_REVIEWERS=old;f.db.close();}
});
