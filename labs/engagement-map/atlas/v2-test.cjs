'use strict';
const assert=require('node:assert/strict');
const {recommend,compare,explain,bank}=require('./v2-engine.js');
const now=Date.parse('2026-12-11T00:05:00Z'), day=86400000;
const occurrence={id:'r2',language:'ru',termId:'книга',senseId:'book',formId:'nom.pl'};
const base={now,occurrence,goal:'produce',focus:'form',intent:'practice',budgetSeconds:120};
function observation(id,fields={}) {
  return {...occurrence,id,occurrenceId:'old-'+id,actionId:'chooseForm',outcome:'accepted',at:now-day,channel:'reading',...fields};
}
function action(fields) { return recommend({...base,...fields}).action.id; }
const first=observation('one');
assert.equal(action({history:[]}), 'chooseForm');
assert.equal(action({history:[first]}),'supply');
assert.deepEqual(explain({...base,history:[first]}).decisiveEvidenceIds,['one']);
for(const patch of [{senseId:'reserve'},{language:'en'},{termId:'book'},{formId:'gen.sg'},
  {outcome:'hint'},{outcome:'unresolved'},{at:now+1},{assisted:true},{channel:'speaking'}]) {
  assert.equal(action({history:[observation('x',patch)]}), 'chooseForm');
}
const hinted=observation('hint',{at:now-10*60000,occurrenceId:'shared',outcome:'hint'});
const immediate=observation('ok',{at:now,occurrenceId:'shared'});
assert.equal(recommend({...base,history:[hinted,immediate]}).state.form.weight,0);
assert.equal(action({history:[observation('stale',{at:now-210*day})]}),'chooseForm');
assert.equal(action({intent:'consume'}),'continue');
assert.equal(action({intent:'lookup'}),'meaning');
assert.equal(action({budgetSeconds:0}),'continue');
assert.equal(action({history:[observation('skip',{occurrenceId:'r2',at:now,outcome:'skipped'})]}),'continue');
assert.equal(action({objective:'fastest'}),'speak');
assert.equal(action({objective:'fastest',availableChannels:['writing']}),'write');
const other=observation('retrieve',{actionId:'supply',outcome:'accepted',channel:'writing'});
assert.equal(action({history:[first,other]}),'speak');
const weighted=recommend({...base,history:[first,first,observation('again',{occurrenceId:'old-one',at:now-day+1})]});
assert.deepEqual(weighted.state.form.evidenceIds,['one']);
for(const focus of ['form','listening','meaning']) for(const goal of ['understand','produce','retrieve'])
for(const budgetSeconds of [0,5,14,35,55,100]) for(const objective of ['balanced','fastest','information']){
  const c=compare({...base,focus,goal,budgetSeconds,objective,history:[first]});
  assert.deepEqual(c.history.feasibleIds,c.fixed.feasibleIds);
  for(const result of [c.history,c.fixed]){
    assert(result.action.seconds<=budgetSeconds);
    assert(result.feasibleIds.includes(result.action.id));
    assert(result.ranked.every(r=>Number.isFinite(r.score)));
    assert(!result.ranked.some(r=>r.informationBits<0));
  }
}
assert.deepEqual(bank.map(x=>x.rung),bank.map(x=>x.rung).sort((a,b)=>a-b));
console.log('V2 engine passed evidence isolation, first response, hint, lookup, skip, decay, 162 paired constraint checks and counterfactual attribution.');
