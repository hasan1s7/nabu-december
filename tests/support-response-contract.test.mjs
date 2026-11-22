import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES } from '../public/nabu-core.js';
import * as S from '../public/nabu-support-cycle.js';
import * as T from '../public/nabu-support-tasks.js';
import { fitSupportModel } from '../public/nabu-support-model.js';
import { createSupportFixture } from '../tools/support_cycle_fixtures.mjs';

const oldScore = (task, score) => ({
  outcome:score ? 'correct' : 'incorrect', score,
  reliability:task.scoringReliability, reason:'Recorded by the historical authored rule.',
  ruleVersion:'support-authored-score-v1',
});
const recognitionFor = language => {
  const task=T.SUPPORT_TASKS.find(t=>t.language===language && t.responseModality==='choice'
    && t.momentStage==='first' && !t.reviewedCorrection && t.options?.length);
  assert(task,'Every registered language requires an explicit recognition fixture: '+language);
  return task;
};

for (const [language] of LANGUAGES) {
  test(language+': impossible historical choices abstain without rewriting the event',()=>{
    const task=recognitionFor(language);
    for (const choice of [task.options.length,99]) {
      const f=createSupportFixture(),attempt=f.begin(task.id);
      const event=f.respond(attempt,{choice});
      // Model an already persisted valid-envelope record from the old scorer.
      event.cycle.scoring=oldScore(task,0);
      const before=structuredClone(f.events),projection=f.project(),row=projection.rows[0];
      assert.equal(row.scoring.outcome,'abstain');
      assert.equal(row.scoring.score,null);
      assert.equal(row.scoring.reliability,0);
      assert.equal(row.admitted,false);
      assert.equal(projection.jointObservations,0);
      assert.equal(fitSupportModel(projection,{now:f.now}).estimates.length,0);
      assert.deepEqual(f.events,before);
      assert.deepEqual(row.historicalScoring,event.cycle.scoring);
      assert.equal(row.scoringProvenance.recordedRuleVersion,'support-authored-score-v1');
      assert.equal(row.scoringProvenance.appliedRuleVersion,'support-authored-score-v2');
      assert.equal(row.scoringProvenance.classification,'rule-version-rescoring');
      assert.equal(row.scoringProvenance.ruleChanged,true);
      assert.equal(row.scoringProvenance.outcomeChanged,true);
    }
  });
}

test('every registered language retains evidence from an actual offered wrong answer',()=>{
  for (const [language] of LANGUAGES) {
    const task=recognitionFor(language),analysis=T.supportAnalysis(task.analysisRef);
    const correct=analysis.hypotheses[0].answers[task.id].choice;
    const f=createSupportFixture(),event=f.respond(f.begin(task.id),{choice:(correct+1)%task.options.length});
    event.cycle.scoring=oldScore(task,0);
    const before=structuredClone(event),p=f.project(),row=p.rows[0];
    assert.equal(row.scoring.outcome,'incorrect',language);
    assert.equal(row.scoring.score,0,language);
    assert.equal(row.admitted,true,language);
    assert.equal(row.independent,true,language);
    assert.equal(p.jointObservations,1,language);
    assert.equal(fitSupportModel(p,{now:f.now}).estimates.length,1,language);
    assert.equal(row.scoringProvenance.ruleChanged,true);
    assert.equal(row.scoringProvenance.outcomeChanged,false);
    assert.deepEqual(event,before);
  }
});

test('choice scorers reject wrong response type and malformed/outside-menu values across the registry',()=>{
  for (const [language] of LANGUAGES) {
    const task=recognitionFor(language),analysis=T.supportAnalysis(task.analysisRef);
    for (const response of [undefined,null,{},[],{choice:-1},{choice:0.5},{choice:'0'},
      {choice:true},{choice:99},{choice:0,answer:'extra'},{answer:task.options[0]}]) {
      const result=S.scoreSupportResponse(task,analysis,response);
      assert.equal(result.outcome,'abstain',language+': '+JSON.stringify(response));
      assert.equal(result.score,null);
      assert.equal(result.reliability,0);
      assert.equal(result.ruleVersion,'support-authored-score-v2');
    }
  }
});

test('recorded response modality must match the resolved task, including text versus speech',()=>{
  const task=T.supportTask('support:fr:meaning'),analysis=T.supportAnalysis(task.analysisRef);
  const answer=analysis.hypotheses[0].answers[task.id].full[0];
  const f=createSupportFixture(),event=f.respond(f.begin(task.id),{answer});
  event.cycle.responseModality='speech';event.cycle.scoring=oldScore(task,1);
  const before=structuredClone(f.events),p=f.project(),row=p.rows[0];
  assert.equal(row.admitted,false);
  assert.equal(row.scoring.outcome,'abstain');
  assert(row.exclusionReasons.includes('response-modality-mismatch'));
  assert.equal(fitSupportModel(p,{now:f.now}).estimates.length,0);
  assert.deepEqual(f.events,before);
  assert.equal(row.historicalScoring.score,1);
  assert.equal(row.scoringProvenance.outcomeChanged,true);
});

test('all authored text scorers abstain on choice or missing text rather than inventing an error',()=>{
  const tasks=T.SUPPORT_TASKS.filter(t=>t.responseModality==='text');
  assert(tasks.length);
  for (const task of tasks) {
    const analysis=T.supportAnalysis(task.analysisRef);
    for (const response of [{choice:0},{answer:''},{answer:'   '},{answer:7},{answer:'x',choice:0}]) {
      const result=S.scoreSupportResponse(task,analysis,response);
      assert.equal(result.score,null,task.id);
      assert.equal(result.reliability,0,task.id);
    }
  }
});

test('an unavailable choice menu or invalid answer-key index cannot score a learner in any language',()=>{
  for (const [language] of LANGUAGES) {
    const task=recognitionFor(language),analysis=T.supportAnalysis(task.analysisRef);
    for (const options of [undefined,[],null]) {
      assert.equal(S.scoreSupportResponse({...task,options},analysis,{choice:0}).score,null,language);
    }
    for (const key of [-1,task.options.length,'0',null]) {
      const invalid=structuredClone(analysis);
      for (const h of invalid.hypotheses) h.answers[task.id].choice=key;
      const result=S.scoreSupportResponse(task,invalid,{choice:0});
      assert.equal(result.outcome,'abstain',language);
      assert.equal(result.reliability,0,language);
    }
  }
});

test('a schema-valid answer in the wrong response modality is excluded across the registry',()=>{
  for (const [language] of LANGUAGES) {
    const task=recognitionFor(language),f=createSupportFixture();
    const event=f.respond(f.begin(task.id),{choice:0});
    event.cycle.response={answer:task.options[0]};
    event.cycle.responseModality='text';
    const before=structuredClone(f.events),p=f.project();
    assert.equal(p.jointObservations,0,language);
    assert.equal(fitSupportModel(p,{now:f.now}).estimates.length,0,language);
    assert(p.rows[0].exclusionReasons.includes('response-modality-mismatch'),language);
    assert.deepEqual(f.events,before);
  }
});

test('scoring provenance distinguishes current-rule replay from analysis and combined rescoring',()=>{
  const current=createSupportFixture(),task=recognitionFor('en');
  current.respond(current.begin(task.id),{choice:T.supportAnalysis(task.analysisRef).hypotheses[0].answers[task.id].choice});
  const replay=current.project();
  assert.equal(replay.scorerVersion,S.SUPPORT_SCORER_VERSION);
  assert.equal(replay.rows[0].scoring.outcome,'correct');
  assert.equal(replay.rows[0].scoringProvenance.classification,'same-rule-replay');
  assert.equal(replay.rows[0].scoringProvenance.outcomeChanged,false);
  for (const historicalRule of [S.SUPPORT_SCORER_VERSION,'support-authored-score-v1']) {
    const f=createSupportFixture(),attempt=f.begin('support:fr:uncertain');
    const corrected=T.supportAnalysis({...attempt.task.analysisRef,version:2});
    const event=f.respond(attempt,{answer:corrected.hypotheses[0].answers[attempt.task.id].full[0]});
    event.cycle.scoring.ruleVersion=historicalRule;
    const original=structuredClone(event);
    assert.equal(original.cycle.scoring.outcome,'abstain');
    f.correct(attempt);
    const row=f.project().rows[0];
    assert.equal(row.scoring.outcome,'correct');
    assert.equal(row.scoringProvenance.analysisChanged,true);
    assert.equal(row.scoringProvenance.outcomeChanged,true);
    assert.equal(row.scoringProvenance.classification,historicalRule===S.SUPPORT_SCORER_VERSION
      ? 'analysis-rescoring' : 'rule-and-analysis-rescoring');
    assert.deepEqual(event,original);
    assert.deepEqual(row.historicalScoring,original.cycle.scoring);
  }
});
