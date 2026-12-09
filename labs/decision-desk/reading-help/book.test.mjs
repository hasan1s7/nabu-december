import test from 'node:test';
import assert from 'node:assert/strict';
import {dostoyevsky, lessons, linkFrom, outcome, validSharedNote} from './literature.mjs';
import {crossReader, noteFor, pageNumbers, sampleBook, words} from './book-model.mjs';

test('the form link and the literary comparison resolve to two distinct source words',()=>{
  for (const [page,term,expected] of [[0,'каморки','каморка'],[1,'каморка','шкаф']]) {
    const dest=linkFrom(page,term);
    assert.equal(dest.term,expected);
    assert.ok(words(dostoyevsky.pages[dest.page],'ru').some(w=>w.word.toLowerCase()===expected));
  }
  assert.equal(linkFrom(0,'шкаф'),null);
});
test('portable notes preserve exact edition and discard private learner evidence',()=>{
  const word=words(dostoyevsky.pages[0],'ru').find(w=>w.word==='каморки');
  const note={...word,work:dostoyevsky.id,page:0,format:'nabu.source-note/1',by:'P',text:'Watch the size of the room.',history:['private']};
  assert.equal(validSharedNote(dostoyevsky,0,word,note).history,undefined);
  assert.throws(()=>validSharedNote({...dostoyevsky,id:'revised'},0,word,note));
  assert.throws(()=>validSharedNote(dostoyevsky,0,{...word,start:word.start-1},note));
});
test('two taps on grève count one first-seen spelling but resolve different senses',()=>{
  const events=[1,2].map((page,i)=>({kind:'tap',id:String(i),at:i,page,term:'grève'}));
  const rows=pageNumbers(sampleBook,events);
  assert.deepEqual([rows[1].newTerms,rows[2].repeated],[1,1]);
  assert.match(noteFor(sampleBook,1,'grève'),/shore/);
  assert.match(noteFor(sampleBook,2,'grève'),/strike/);
});
test('missing and assisted answers stay unknown in the independent check denominator',()=>{
  const e={kind:'probe',probe:'bief-1',correct:true,helpAt:null};
  assert.deepEqual(crossReader([[e],[],[{...e,helpAt:10}],[{...e,correct:false}]]),{readers:4,correct:1,wrong:1,unknown:2});
});
test('goal checks retain the observed skill and open production needs a human reader',()=>{
  assert.equal(outcome(lessons.recognize,'His small room'),'correct');
  assert.equal(outcome(lessons.recall,' КАМОРКА '),'correct');
  assert.equal(outcome(lessons.recall,'шкаф'),'needs review');
  assert.equal(outcome(lessons.produce,'Она вышла из каморки.'),'awaiting review');
  assert.equal(outcome(lessons.produce,' '),null);
});
