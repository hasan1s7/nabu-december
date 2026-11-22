import test from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGES} from '../public/nabu-core.js';
import {circuitCatalogue,circuitSnapshot} from '../public/nabu-circuit-core.js';
import {chooseAdaptiveAction} from '../public/nabu-decision-analysis.js';

const actor={userId:'synthetic-time-budget',tenantId:null},now=1800000000000;
function snapshot(language,changes={}){
  return circuitSnapshot({actor,now,events:[],language,
    contentId:circuitCatalogue().scenes.find(s=>s.language===language).contentId,
    context:{requested:true,goalMode:'practice',directions:['reading'],...changes}});
}

test('all policy candidates respect explicit zero/short/exact remaining time in every registry language',()=>{
  for(const [language] of LANGUAGES){
    const ordinary=snapshot(language);
    assert.ok(ordinary.selected.taskRef,language);
    for(const seconds of [0,1,5,14,15,29,30]){
      const result=snapshot(language,{timeBudgetSeconds:seconds});
      assert.ok(result.selected.estimatedSeconds<=seconds,language+':'+seconds);
      assert.ok(result.candidates.filter(c=>c.eligible).every(c=>c.estimatedSeconds<=seconds));
      assert.ok(result.candidates.filter(c=>c.estimatedSeconds>seconds).every(c=>c.reasons.includes('time-budget-exceeded')));
      if(seconds<15)assert.equal(result.card.practice.available,false);
    }
    assert.equal(snapshot(language,{timeBudgetSeconds:15}).selected.estimatedSeconds,15);
  }
});

test('explicit action cannot bypass a time ceiling; missing time and unsolicited allowance are distinct',()=>{
  const limited=snapshot('es',{timeBudgetSeconds:5,requestedAction:'recognition'});
  assert.equal(limited.selected.action,'continue');
  assert.ok(limited.selected.reasonCodes.includes('time-budget-exceeded'));
  const requestedHelp=snapshot('es',{goalMode:'understand',requestedAction:'explain',helpSecondsRemaining:0});
  assert.equal(requestedHelp.selected.action,'explain');
  assert.ok(snapshot('es',{timeBudgetSeconds:null}).selected.taskRef);
  for(const value of [-1,Infinity,NaN,'15',true,36001])
    assert.throws(()=>snapshot('es',{timeBudgetSeconds:value}),/Invalid timeBudgetSeconds/);
});

test('adaptive support applies both finite budgets rather than dropping the tighter one',()=>{
  const candidate={id:'help',action:'explain',eligible:true,estimatedSeconds:15,delivery:{kind:'contextual-help'}};
  const result=chooseAdaptiveAction({candidates:[candidate],rows:[],now,
    context:{requested:true,goalMode:'practice',helpSecondsRemaining:120,timeBudgetSeconds:5}});
  assert.equal(result.selectedCandidateId,null);
  assert.throws(()=>chooseAdaptiveAction({candidates:[],rows:[],now,
    context:{requested:true,goalMode:'practice',helpSecondsRemaining:120,timeBudgetSeconds:-1}}),/Invalid remaining/);
});
