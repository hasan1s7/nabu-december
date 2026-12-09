import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../../../public/nabu-core.js';
import {buildAlignmentGraph, makePin, prepareAlignment, resolveTap, restorePin, segmentsFor, toScalarOffset, uniquePiece} from './alignment.mjs';
import {resolveLanguage} from './alignment-packs/index.mjs';
import {createExerciseEvent, dueQueue} from './aligned-exercises.mjs';

test('every registered language has a backed inventory row and the four starter languages have all four moves', () => {
  for (const [id] of LANGUAGES) {
    const row = resolveLanguage(id);
    assert.equal(row?.registryId,id);
    assert.ok(row.documents.length, id + ' has an actual reader source');
    assert.ok(row.exercises.length,id + ' has an occurrence-linked, keyed activity');
    assert.equal(row.status,'playable',id);
    const targetIds = new Set(row.documents.flatMap(doc => doc.targets.map(t => t.id)));
    for (const exercise of row.exercises) {
      assert.ok(exercise.targetIds.every(t => targetIds.has(t)),exercise.id);
      assert.ok(exercise.answer.status === 'authored' || exercise.answer.status === 'draft',exercise.id);
    }
  }
  for (const id of ['fr','zh-CN','ru','ar']) {
    const moves = new Set(resolveLanguage(id).exercises.map(exercise => exercise.move));
    for (const move of ['reveal','contrast','fresh','use']) assert.ok(moves.has(move),id + ' ' + move);
  }
});

function specimen() {
  // Two visually identical targets; the contextual cue belongs only to the second.
  const lines = [
    {id:'source',kind:'source',lang:'ru',text:'📖 книги · нет книги'},
    {id:'translation',kind:'translation',lang:'en',text:'no book'},
  ];
  const form = {line:'source',start:14,end:19,quote:'книги',role:'meaning'};
  const relation = {id:'genitive',level:'morphology',targets:['ru/case'],explanations:{en:'A cue for genitive.'},
    pieces:[form,uniquePiece(lines,'translation','book'),uniquePiece(lines,'source','нет','cue')]};
  return {id:'ru/specimen',edition:1,lang:'ru',script:'Cyrl',register:'test fixture',dir:'ltr',title:'Repeated form',lines,
    targets:[{id:'ru/case',type:'form',family:'form/grammar',label:'case'}],relations:[relation]};
}

test('a reverse tap licenses one repeated occurrence, preserves cue roles and leaves an unaligned word untouched', () => {
  const input = specimen();
  assert.throws(() => uniquePiece(input.lines,'source','книги'), /exactly once/);
  const doc = prepareAlignment(input);
  const source = doc.lines[0].text;
  assert.equal(toScalarOffset(source,1),null);
  assert.equal(toScalarOffset(source,2),1);
  assert.deepEqual(resolveTap(doc,'source',2),[]);
  assert.deepEqual(resolveTap(doc,'translation',0),[]);
  const hit = resolveTap(doc,'translation',4);
  assert.deepEqual(hit.map(r => r.id),['genitive']);
  const parts = segmentsFor(doc,'source');
  assert.equal(parts.map(s => s.text).join(''),source);
  assert.deepEqual(parts.filter(s => s.hits.length).map(s => [s.text,s.hits[0].role]),[['нет','cue'],['книги','meaning']]);
  const g = buildAlignmentGraph([doc]);
  assert.equal(g.targetsFor(doc.id,hit[0].id)[0].id,'ru/case');
  assert.equal(g.relationsFor('ru/case')[0].relationId,'genitive');
  input.relations[0].pieces[0].end = input.relations[0].pieces[0].start;
  assert.throws(() => prepareAlignment(input),/invalid_span/); // no overt match is represented by omitting the port
});

test('return pins fail closed for old editions, changed surrounding source, and invalid scalar positions', () => {
  const input = specimen(), doc = prepareAlignment(input), pin = makePin(doc,'translation',4);
  assert.equal(restorePin(doc,structuredClone(pin)).status,'located');
  assert.equal(restorePin(prepareAlignment({...input,edition:2}),pin).status,'different_source_version');
  const edited = structuredClone(input);
  edited.lines[0].text += '!';
  assert.equal(restorePin(prepareAlignment(edited),pin).status,'source_changed');
  assert.equal(restorePin(doc,{...pin,edition:2}).status,'different_source_version');
  assert.equal(restorePin(doc,{...pin,scalar:Infinity}).status,'invalid_offset');
});

test('the same authored answer after a hint or revision cannot advance the target’s due date', () => {
  const row = resolveLanguage('fr');
  const doc = row.documents.find(d => d.id === 'fr/negation');
  const exercise = row.exercises.find(e => e.id === 'fr/negation/exercise/train');
  const anchor = makePin(doc,'source',doc.relations[0].pieces.find(p => p.line === 'source').start);
  const learnerId = 'contract-fixture';
  for (const assisted of [false,true]) {
    const events = [];
    function record(kind, fields) {
      const id = String(events.length + 1), at = events.length * 1000;
      const receipt = createExerciseEvent({kind,learnerId,anchor,id,at,...fields},events);
      events.push(receipt);
      return receipt;
    }
    const attemptId = record('show',{exercise}).id;
    if (assisted) record('hint',{attemptId,shown:{text:exercise.hint}});
    const answer = record('answer',{attemptId,response:exercise.answer.accepted[0]});
    assert.equal(answer.independent,!assisted);
    const before = dueQueue(events,learnerId);
    assert.equal(before[0].independentCount,assisted ? 0 : 1);
    const revision = record('revision',{attemptId,response:'Changed my answer'});
    assert.equal(revision.firstResponse,answer.response);
    assert.deepEqual(dueQueue(events,learnerId),before);
    assert.deepEqual(dueQueue(events,learnerId,Infinity,'replay'),[]);
  }
});
