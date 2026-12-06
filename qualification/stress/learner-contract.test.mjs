// Run from the root of the checkout under test. All records below are authored fixtures.
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const moduleURL = name => pathToFileURL(resolve('public', name)).href;
const content = await import(moduleURL('nabu-content.js'));
const { emptyAssistance, projectEvidence } = await import(moduleURL('nabu-observations.js'));
const { learnerTask, resolveLearnerTask } = await import(moduleURL('nabu-learner-tasks.js'));
const { buildLearnerInput } = await import(moduleURL('nabu-learner-observations.js'));

const actor = { userId: 'synthetic-qualification', tenantId: null };
const now = 9000;
function response(task, n) {
  const at = 1000 + n * 100;
  const episodeId = 'qualification-episode-' + n;
  const occurrence = structuredClone(task.occurrence);
  return {
    id: 'qualification-event-' + n, kind: 'evidence', at,
    contentId: occurrence.contentId, version: occurrence.version, sessionId: episodeId,
    evidence: {
      schemaVersion: 1, episodeId, attemptId: 'qualification-attempt-' + n,
      actor, occurrence, retryOfEpisodeId: null, intentRef: null, organizationObjectiveRef: null,
      taskRef: { id: task.id, version: task.version }, inputModality: task.inputModality,
      outputModality: task.outputModality, observation: 'response', presentedAt: at - 10,
      response: task.options ? { choice: task.answer } : { answer: task.accepted[0] },
      assistance: { ...emptyAssistance(), ...task.requiredAssistance }, skipReason: null,
      assessment: null, rubricRef: task.rubricRef, scorerRef: task.scorerRef, analysisRef: task.analysisRef
    }
  };
}
const model = events => buildLearnerInput({ actor, events, now });

test('an empty history stays unassessed', () => {
  const empty = model([]);
  assert.equal(empty.observations.length, 0);
  assert.equal(empty.projection.competence, null);
  assert.deepEqual(empty.projection.targets, []);
});

test('saved occurrence and opened help do not earn a response or a mastery judgment', () => {
  const item = content.ITEMS[0];
  const common = { contentId: item.id, version: item.version, sessionId: 'qualification-session' };
  const saved = content.validateEvent({
    ...common, kind: 'saved', id: 'qualification-save-only', at: 1010, annotationId: item.annotations[0].id
  });
  const help = content.validateEvent({
    ...common, kind: 'help', id: 'qualification-help-only', at: 1011, help: 'hint', activityId: item.practice[0].id
  });
  const progress = content.progressFor(item, [saved, help]);
  assert.deepEqual(progress.saved.map(s => s.id), [saved.id]);
  assert.equal(progress.attempts.length, 0);
  const projected = model([saved, help]);
  assert.equal(projected.observations.length, 0);
  assert.equal(projected.projection.competence, null);
});

for (const [language, answer] of [['ar', 'مَكْتُوب'], ['es', 'escrito']]) {
  test(language + ' same correct form, with and without a prior in-check hint', () => {
    // Arabic root/pattern vs lexical Spanish irregular participle (not a claim about transfer).
    const task = learnerTask('learner:' + language + ':write:retrieval');
    const first = response(task, 2);
    assert.equal(first.evidence.response.answer, answer);
    assert.equal(task.score({ answer: language === 'ar' ? 'كاتب' : 'escribido' }).correct, false);
    const hint = structuredClone(first);
    hint.id = 'qualification-hint-event';
    hint.at -= 1;
    Object.assign(hint.evidence, { observation: 'hint', response: null, outputModality: 'none' });
    const direct = model([first]);
    const helped = model([first, hint]); // Out-of-order arrival; the hint was visible before responding.
    assert.equal(direct.summary.unaided, 1);
    assert.equal(helped.summary.unaided, 0);
    const row = helped.projection.ledger.find(r => r.eventId === first.id);
    assert.equal(row.assessment.correct, true);
    assert.equal(row.counted, false);
    assert.deepEqual(row.assistanceSourceIds, [hint.id]);
  });
}

test('recognition, recall and production keep distinct assessments for one target', () => {
  const base = learnerTask('learner:es:write:retrieval');
  const definitions = [
    ['visual-recognition', 'recognition'], ['retrieval', 'production'], ['contextual-production', 'production']
  ].map(([dimension, practiceMode]) => ({
    ...base, id: 'qualification:' + dimension, dimension, practiceMode, target: base.target
  }));
  Object.assign(definitions[0], {
    options: ['escrito', 'escribir'], answer: 0, outputModality: 'choice',
    cues: ['Two printed forms are visible.'], score: r => ({
      correct: r.choice === 0, label: 'Keyed choice', scope: 'Recognizes this participle among two choices.'
    })
  });
  Object.assign(definitions[2], {
    accepted: ['He escrito la carta.'], cues: ['Describe a completed letter in a sentence.'],
    score: r => ({ correct: r.answer === 'He escrito la carta.', label: 'Fixture key',
      scope: 'One authored sentence.' })
  });
  // The fixture resolver supplies the three task definitions. The real projector owns all counting.
  const events = definitions.map((definition, index) => response(definition, index + 1));
  events[1].evidence.response.answer = 'escribido';
  const projection = projectEvidence(events, {
    actor, now, resolveTask: ref => definitions.find(d => d.id === ref.id)
  });
  assert.equal(projection.targets.length, 3);
  for (const [index, task] of definitions.entries()) {
    const record = projection.targets.find(t => t.dimension === task.dimension);
    assert.deepEqual(record.sourceEventIds, [events[index].id]);
    assert.equal(record.directCounts.correct, index === 1 ? 0 : 1);
    assert.equal(record.directCounts.incorrect, index === 1 ? 1 : 0);
  }
});

test('reused annotation IDs in a new source version cannot move an old save or score', () => {
  const item = content.ITEMS[0];
  const saved = content.validateEvent({
    kind: 'saved', id: 'qualification-versioned-save', contentId: item.id,
    version: item.version, annotationId: item.annotations[0].id, at: 1000
  });
  const revised = structuredClone(item);
  revised.version += 1;
  const clue = revised.annotations[0];
  const segment = revised.segments.find(s => s.id === clue.segmentId);
  segment.text = clue.quote + ' ' + segment.text; // Same string now appears twice.
  assert.equal(content.progressFor(revised, [saved]).saved.length, 0);
  assert.deepEqual(content.progressFor(item, [saved]).saved.map(s => s.id), [saved.id]);

  const first = response(learnerTask('learner:ar:write:retrieval'), 1);
  assert.equal(model([first]).summary.unaided, 1);
  for (const field of ['version', 'segmentId', 'annotationId']) {
    const moved = structuredClone(first);
    moved.evidence.occurrence[field] = field === 'version' ? first.version + 1 : 'new-occurrence';
    moved.version = moved.evidence.occurrence.version;
    assert.equal(resolveLearnerTask(moved.evidence.taskRef, moved), null, field);
    assert.equal(model([moved]).observations.length, 0, field);
  }
});
