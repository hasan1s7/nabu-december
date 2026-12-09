// Exercise the shipped selector and journal on scripted behavior. All events use
// the replay stream and an explicit clock. This program has no storage adapter.
import assert from 'node:assert/strict';
import {LANGUAGES} from '../../../public/nabu-core.js';
import {alignmentGraph, resolveLanguage} from './alignment-packs/index.mjs';
import {makePin, restorePin} from './alignment.mjs';
import {createExerciseEvent, dueQueue, selectExercises} from './aligned-exercises.mjs';

const day = 86_400_000;
const initialTime = Date.UTC(2026,11,9,10);
const behaviors = ['first-match','first-miss','hint-then-match','miss-then-revise','skip'];
const counts = {trajectories:0, presentations:0, firstAnswers:0, assistedFirstAnswers:0, revisions:0,
  skips:0, newContextReviews:0, learnerStreamEntries:0};
const byLanguage = [];

for (const [code] of LANGUAGES) {
  const pack = resolveLanguage(code);
  const doc = pack.documents.find(d => d.id.startsWith('keyroom/'));
  assert.ok(doc,'Key Room source for ' + code);
  const relation = doc.relations.find(r => r.id === 'recipient');
  const piece = relation.pieces.find(p => p.line === 'source' && p.role === 'meaning');
  const pin = makePin(doc,piece.line,piece.start);
  assert.ok(pin);
  const anchor = {...pin,contextId:doc.id,relationId:relation.id};
  const targetIds = alignmentGraph.targetsFor(doc.id,relation.id,doc.edition).map(node => node.id);
  const languageResult = {language:code,scenarios:0,dueChecks:0};
  for (const behavior of behaviors) {
    const learnerId = 'simulation/' + code + '/' + behavior;
    let clock = initialTime;
    const events = [];
    const common = {learnerId,stream:'replay',anchor};
    function record(kind,fields = {}) {
      const e = createExerciseEvent({...common,...fields,kind,at:clock++,id:learnerId+'/'+events.length},events);
      events.push(e);
      return e;
    }
    function select(goal) {
      return selectExercises({exercises:pack.exercises,sourceLanguage:doc.lang,contextId:doc.id,
        edition:doc.edition,learnerId,stream:'replay',targetIds,skill:'recognition',
        modality:'reading',goal,events,now:clock});
    }
    record('view',{shown:{stimulus:doc.lines.find(line => line.kind === 'source').text}});
    const first = select('reading').next;
    assert.ok(first && first.format === 'choice');
    const start = record('show',{exercise:first});
    counts.presentations++;
    const answer = first.answer.accepted[0];
    const miss = first.options.find(choice => !first.answer.accepted.includes(choice));
    assert.ok(miss);
    let expectedDue = start.at;
    let expectedCount = 0;
    if (behavior === 'skip') {
      record('skip',{attemptId:start.id});
      counts.skips++;
    } else {
      const helped = behavior === 'hint-then-match';
      const correct = helped || behavior === 'first-match';
      if (helped) record('hint',{attemptId:start.id,shown:{text:'Resolve the recipient before choosing.'}});
      const firstAnswer = record('answer',{attemptId:start.id,response:correct ? answer : miss});
      counts.firstAnswers++;
      assert.equal(firstAnswer.independent,!helped);
      if (helped) counts.assistedFirstAnswers++;
      else {
        expectedDue = firstAnswer.at + (correct ? 2 : 1) * day;
        expectedCount = 1;
      }
      if (behavior === 'miss-then-revise') {
        const revision = record('revision',{attemptId:start.id,response:answer});
        assert.equal(revision.firstAnswerId,firstAnswer.id);
        assert.equal(revision.independent,false);
        counts.revisions++;
      }
    }
    const [due] = dueQueue(events,learnerId,clock,'replay');
    assert.equal(due.dueAt,expectedDue);
    assert.equal(due.independentCount,expectedCount);
    if (due.dueAt > clock) {
      clock = due.dueAt - 1;
      assert.equal(select('review').next,null);
    }
    clock = Math.max(clock,expectedDue);
    const review = select('review').next;
    assert.ok(review,'Review was available at the due boundary for ' + code);
    assert.notEqual(review.contextId,first.contextId);
    assert.equal(review.responseLanguage,first.responseLanguage);
    assert.ok(review.supports.some(d => d.targetId === due.targetId && d.skill === due.skill && d.modality === due.modality));
    const repeat = record('show',{exercise:review});
    const checked = record('answer',{attemptId:repeat.id,response:review.answer.accepted[0]});
    assert.equal(checked.independent,true);
    assert.equal(restorePin(doc,pin).status,'located');
    const real = dueQueue(events,learnerId,clock,'learner');
    assert.deepEqual(real,[]);
    counts.presentations++;
    counts.firstAnswers++;
    counts.newContextReviews++;
    counts.learnerStreamEntries += real.length;
    counts.trajectories++;
    languageResult.scenarios++;
    languageResult.dueChecks++;
  }
  byLanguage.push(languageResult);
}
console.log(JSON.stringify({source:'deterministic behavior replay',clock:'injected UTC',...counts,byLanguage},null,2));
