import test from 'node:test';
import assert from 'node:assert/strict';
import {startTap,record,acknowledge,route,outcome,hintFork} from './receipt.mjs';
const options=[{id:'p1'},{id:'p2'}],seen=new Set(['p1']);
const attempt={choice:'now',key:'now',shownAt:10,answeredAt:20,helpAt:null};
test('unchanged answer forks only on pre-answer help and changes the actual next task',()=>{
 const [a,b]=hintFork(attempt,'practice',options,seen);
 assert.equal(a.result,'independent-recognition');assert.equal(a.next.prompt.id,'p2');
 assert.equal(b.result,'assisted-match');assert.equal(b.next.prompt,undefined);
 assert.equal(route('practice',options,seen,{outcome:b.result},'tap').prompt.id,'p2');
 assert.equal(outcome({...attempt,helpAt:21}),a.result);
});
test('skip, pleasure goal and exhausted menu can produce genuine ties',()=>{
 for(const [input,goal,s] of [[{...attempt,choice:null},'practice',seen],[attempt,'read',seen],[attempt,'practice',new Set(['p1','p2'])]]){
  const [a,b]=hintFork(input,goal,options,s);assert.equal(a.next.action,b.next.action);assert.equal(a.next.prompt,undefined);
 }
});
test('normal action links to the actual visible render and retains native pin units',()=>{
 const pin={rev:'r1',unit:'utf16',start:2,end:6,quote:'quai'};
 const tap=startTap({pin,sourceLanguage:'fr',helpLanguage:'ar',goal:'read',build:'b1',mode:'private-tab'});
 const retrieval=record(tap,'retrieve',{policy:'chapter-evidence/1'});
 const display={isConnected:true,closest:()=>null,textContent:'source clue',lang:'fr'};
 assert.equal(acknowledge(tap,retrieval,{...display,isConnected:false},{}),null);
 assert.equal(acknowledge(tap,retrieval,{...display,closest:()=>({})},{}),null);
 const recorded=acknowledge(tap,retrieval,display,{origin:'source-candidates',controls:[display]});
 assert.equal(recorded.parent,retrieval.id);assert.equal(recorded.clue,display.textContent);assert.deepEqual(recorded.evidenceWrites,[]);
 assert.deepEqual(recorded.pin,pin);assert.deepEqual(recorded.displayed,['source clue']);
});

test('authored word pieces rebuild the marked form, and printed recall retains written accents',async()=>{
 const {lenses,matchesForm}=await import('./move-map.mjs');
 const {packs}=await import('./scenes.mjs');
 for(const [lang,lens] of Object.entries(lenses))assert.equal(lens.parts.map(piece=>piece[0]).join(''),packs[lang].form);
 assert.ok(matchesForm(' estará ',packs.es.form,'es'));
 assert.ok(matchesForm('estara\u0301',packs.es.form,'es'));
 assert.equal(matchesForm('estara',packs.es.form,'es'),false);
});
