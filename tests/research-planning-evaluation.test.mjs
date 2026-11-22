import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateCase,makeCase,enumerateBundles,assumedUtility,runEvaluation,POLICIES,WORLDS} from '../tools/evaluate_research_planning.mjs';

test('actual policies share evidence, candidates and exact time budget across all three graphs',()=>{
  for(const language of ['fr','ar','zh-CN'])for(const budget of [20,50,80]){
    const rows=evaluateCase(makeCase({seed:41,learner:3,language}),budget);
    assert.deepEqual(rows.map(r=>r.policy),POLICIES);
    assert.equal(new Set(rows.map(r=>r.historyHash)).size,1);
    assert.equal(new Set(rows.map(r=>r.posteriorHash)).size,1);
    assert.equal(new Set(rows.map(r=>r.candidateHash)).size,1);
    assert.ok(rows.every(r=>r.selectedSeconds<=budget&&r.learningEvidenceCreated===false));
    assert.ok(rows.find(r=>r.policy==='myopic').selectedItemIds.length<=1);
    for(const row of rows)for(const world of WORLDS)assert.ok(row.scoring[world].regretVsCommonOracle>=0);
  }
});

test('explicit zero budget delivers the empty bundle for every actual policy',()=>{
  for(const language of ['fr','ar','zh-CN']){
    const rows=evaluateCase(makeCase({seed:42,learner:1,language}),0);
    for(const r of rows){assert.deepEqual(r.selectedItemIds,[]);assert.equal(r.selectedSeconds,0);for(const s of Object.values(r.scoring))assert.equal(s.utility,0);}
  }
});

test('exact reference includes no intervention and excludes budget/dependence violations',()=>{
  const candidates=[{id:'a',eligible:true,item:{durationSeconds:20,dependenceGroup:'same'}},
    {id:'b',eligible:true,item:{durationSeconds:20,dependenceGroup:'same'}},
    {id:'c',eligible:true,item:{durationSeconds:15,dependenceGroup:'other'}},
    {id:'d',eligible:false,item:{durationSeconds:1,dependenceGroup:'denied'}}];
  const bundles=enumerateBundles(candidates,35);
  assert.ok(bundles.some(b=>b.ids.length===0));
  assert.ok(bundles.some(b=>b.ids.join(',')==='a,c'));
  assert.ok(!bundles.some(b=>b.ids.includes('a')&&b.ids.includes('b')));
  assert.ok(bundles.every(b=>b.seconds<=35&&!b.ids.includes('d')));
  assert.throws(()=>enumerateBundles(Array.from({length:9},(_,i)=>({id:String(i),eligible:true,item:{durationSeconds:1,dependenceGroup:String(i)}})),50),/eight/);
});

test('goal and effect sensitivities alter evaluation without altering selected bundles or histories',()=>{
  const scenario=makeCase({seed:11,learner:0,language:'ar'}),before=JSON.stringify(scenario);
  const rows=evaluateCase(scenario,50);
  assert.equal(JSON.stringify(scenario),before);
  assert.ok(rows.some(r=>r.scoring.aligned.utility!==r.scoring.goal_shift.utility));
  assert.ok(rows.some(r=>r.scoring.aligned.utility!==r.scoring.wrong_effects.utility));
  assert.equal(assumedUtility([],scenario).utility,0);
});

test('fixed seeds reproduce complete paired rows and exhaustive surrogate diagnostics',()=>{
  const options={seeds:[81,82],learners:2,languages:['fr','ar'],budgets:[20,50]};
  const a=runEvaluation(options),b=runEvaluation(options);
  assert.deepEqual(a,b);
  assert.equal(a.rows.length,48);
  assert.ok(a.rows.every(r=>r.surrogateOptimalityGap<1e-9));
  assert.ok(a.summary.paired.every(p=>p.utilityDifference.seeds===2));
  assert.throws(()=>runEvaluation({...options,budgets:[null]}),/budgets/);
  assert.throws(()=>runEvaluation({...options,learners:21}),/Learner/);
});
