import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES,DAY} from '../public/nabu-core.js';
import {COUNCIL,LEVELS,CHECKPOINT_DAYS,PROGRAM} from '../tools/beta_program.mjs';
import {verifyRegistry,calendarDay,calendarYearsBefore,makeHistory,snapshotHistory,assertSnapshotContracts,reviewLens,runBeta,transportFaults,keyedRandom} from '../tools/beta_stress.mjs';

test('beta coverage fails closed on a new registered language and preserves actual registry order',()=>{
  assert.deepEqual(verifyRegistry(),LANGUAGES.map(([x])=>x));
  assert.throws(()=>verifyRegistry([...LANGUAGES.map(([x])=>x),'unsupported-new-language']),/registry change/);
  assert.equal(COUNCIL.length,new Set(COUNCIL.map(x=>x.id)).size);
  assert.equal(COUNCIL.length,26);
  assert.equal(PROGRAM.levelsAreValidatedProficiencyBands,false);
  assert.equal(PROGRAM.simulation.syntheticResultsAreHumanRetention,false);
});

test('calendar beta spans Nov23 through Jan17 and two-year absence includes the leap day',()=>{
  const local=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
  assert.equal(local(calendarDay(5)),'2026-11-23');assert.equal(local(calendarDay(60)),'2027-01-17');
  const end=Date.parse('2028-11-23T17:00:00Z');assert.equal(end-calendarYearsBefore(end,2),731*DAY);
  assert.equal(new Date(calendarYearsBefore(Date.parse('2028-02-29T17:00:00Z'),1)).toISOString(),'2027-02-28T17:00:00.000Z');
  assert.throws(()=>calendarDay(0));assert.throws(()=>calendarDay(61));
});

test('six histories differ in actual observations and never manufacture unobserved modality success',()=>{
  for(const [language] of LANGUAGES){
    const signatures=[];
    for(const {id:level} of LEVELS){
      const h=makeHistory({language,level});h.advance(5);const s=snapshotHistory(h,5);assertSnapshotContracts(s,h);
      signatures.push(JSON.stringify(h.records.map(r=>[r.at,r.correct,r.assisted])));
      if(level==='returning')assert.ok(h.records.every(r=>calendarDay(5)-r.at>700*DAY));
    }
    assert.equal(new Set(signatures).size,LEVELS.length,language);
  }
});

test('beta invariant oracle detects source, evidence and modality regressions',()=>{
  const h=makeHistory({language:'ar',level:'beginner'});h.advance(5);const s=snapshotHistory(h,5);
  for(const mutate of [
    x=>{x.card.source.language='fr';},x=>{x.card.source.text='lost source';},
    x=>{x.evidenceSummary.responses++;},x=>{x.evidenceSummary.assistedResponses=0;},
    x=>{x.ladder.speaking.demonstratedContexts=1;},x=>{x.decisionPolicy.learningGain=.5;},
    x=>{x.candidates.find(c=>c.id===x.selected.candidateId).eligible=false;},
  ]){const bad=structuredClone(s);mutate(bad);assert.throws(()=>assertSnapshotContracts(bad,h));}
});

test('explicit zero/five-second remaining budgets cannot select a fifteen-second authored check',()=>{
  const lens=COUNCIL.find(x=>x.risk==='capability-burden');
  for(const [language] of LANGUAGES){
    const h=makeHistory({language,level:'developing'});h.advance(5);reviewLens(lens,h,5,snapshotHistory(h,5));
  }
});

test('recent recorded source exposure changes delayed-return interpretation in every language',()=>{
  for(const [language] of LANGUAGES){
    const h=makeHistory({language,level:'unknown'});const t=h.tasks[0];
    h.respond({at:calendarDay(3),correct:true,task:t});const first=h.records.at(-1).at;
    h.respond({at:first+DAY+30000,correct:true,task:t});h.advance(5);
    const exposure={id:'synthetic-source-exposure',at:first+DAY-60000};
    const clean=snapshotHistory(h,5),exposed=snapshotHistory(h,5,{sourceExposures:[exposure]});
    assert.equal(clean.ladder.reading.retention.delayedIndependentCorrect,1);
    assert.equal(exposed.ladder.reading.retention.delayedIndependentCorrect,0);
    assert.equal(exposed.ladder.reading.retention.outsidePractice,'unobserved');
    assert.equal(exposed.evidenceSummary.responses,2);
  }
});

test('same seed produces the same audit trajectories and a full daily run includes every calendar day',async()=>{
  const options={mode:'full',council:COUNCIL.filter(x=>['patrick','shannon','diaconis'].includes(x.id)),languages:['fr'],levels:LEVELS.filter(x=>['unknown','returning'].includes(x.id))};
  const a=await runBeta(options),b=await runBeta(options);
  assert.equal(a.summary.status,'pass');assert.deepEqual(a.cases,b.cases);assert.deepEqual(a.daily,b.daily);
  assert.deepEqual(a.summary.coverage.checkpointDays,CHECKPOINT_DAYS);
  assert.ok(a.daily.every(row=>row.days.length===56));
  assert.deepEqual(a.daily[0].days.map(x=>x.day),Array.from({length:56},(_,i)=>i+5));
  assert.notEqual(keyedRandom(1,'case'),keyedRandom(2,'case'));
});

test('actual client adapter rejects stale private responses and preserves retry/first-answer identity',async()=>{
  const result=await transportFaults('ja');assert.equal(result.status,'pass');assert.equal(result.checks.length,5);
  assert.equal(result.networkOrBackendTest,false);
});
