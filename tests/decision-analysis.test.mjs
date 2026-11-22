import test from 'node:test';
import assert from 'node:assert/strict';
import {fitFiniteJoint,finiteDecision,jointProductComparison,chooseAdaptiveAction} from '../public/nabu-decision-analysis.js';
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-12,`${x} != ${y}`);
const states=[{root:.4,pattern:.9},{root:.9,pattern:.4}];
const actions=states.map((_,i)=>({id:i?'pattern':'root',utilityByState:states.map(s=>.25*(1-s[i?'pattern':'root'])*s[i?'root':'pattern']),cost:.005}));
test('joint root/pattern arithmetic preserves conditional dependence and action regret',()=>{
 const prediction=jointProductComparison({weights:[.5,.5],states,dimensions:['root','pattern']});
 close(prediction.exact,.36);close(prediction.factorized,.4225);
 const merged=finiteDecision({weights:[.5,.5],actions});close(merged.terminal.value,.0675);
 const informed=finiteDecision({weights:[1,0],actions});close(informed.terminal.value,.130);close(informed.terminal.value-merged.terminal.value,.0625);
});
test('noisy and inconclusive diagnostics have actual posterior action value, separate from information',()=>{
 const diagnostic={id:'probe',cost:.01,outcomes:[{id:'root-gap',likelihoodByState:[.72,.18]},{id:'pattern-gap',likelihoodByState:[.18,.72]},{id:'inconclusive',likelihoodByState:[.1,.1]}]};
 const result=finiteDecision({weights:[.5,.5],actions,diagnostic});
 close(result.diagnostic.branches[0].posterior[0],.8);close(result.diagnostic.branches[2].posterior[0],.5);
 close(result.diagnostic.expectedValueOfSampleInformation,.03375);assert.equal(result.selected.kind,'diagnostic');
 const costly=finiteDecision({weights:[.5,.5],actions,diagnostic:{...diagnostic,cost:.04}});assert.equal(costly.selected.kind,'terminal');
 const noActionChange=finiteDecision({weights:[.5,.5],actions:[{id:'same',utilityByState:[.2,.2],cost:0}],diagnostic});
 close(noActionChange.diagnostic.expectedValueOfSampleInformation,0);assert.ok(noActionChange.diagnostic.informationGainBits>0);assert.equal(noActionChange.selected.kind,'terminal');
});
test('exact updates exclude silence, unknown help, dependent responses and idempotent duplicate events',()=>{
 const row={eventId:'r',outcome:1,successByState:[.8,.2],independent:true,assistanceKnown:true};
 const fit=fitFiniteJoint({prior:[.5,.5],observations:[row,row,{...row,eventId:'m',outcome:null},{...row,eventId:'a',assistanceKnown:false},{...row,eventId:'d',independent:false}]});
 close(fit.weights[0],.8);assert.deepEqual(fit.includedEventIds,['r']);assert.equal(fit.excluded.length,3);
 assert.throws(()=>fitFiniteJoint({prior:[.5,.5],observations:[row,{...row,outcome:0}]}),/Conflicting/);
 const uncertain=fitFiniteJoint({prior:[.5,.5],observations:[{...row,reliability:0}]});close(uncertain.weights[0],.5);
});
function row(id,at,score,input='written',extra=[],overrides={}){
 const contextId=overrides.contextId||'passage:first',targetIds=overrides.targetIds||['concept:A'];
 const taskRef={id:`task:${contextId}:${input}`,version:1},mediaRef={id:'source:passage',version:1};
 const task={...taskRef,targetIds,language:'fr',type:'recognition',inputModality:input,responseModality:'choice',
  mediaRef,source:'Je ne lui en ai pas parlé.',sourceContext:'Je ne lui en ai pas parlé.',
  prompt:'Did the speaker talk about it?',options:['Yes','No'],correctChoice:1,scoring:'binary',
  condition:{level:'construction',scopeId:'scope:A',itemId:contextId,contextId,speakerId:input==='written'?'written':'speaker:A',variety:'fr-FR'},
  supports:[...(input==='written'?[{id:'source',type:'transcript',visibility:'visible',role:'task',text:'Je ne lui en ai pas parlé.'}]:[]),
   {id:'choices',type:'options',visibility:'visible',role:'task',text:'Yes / No'},
   {id:'translation',type:'translation',visibility:'hidden',role:'extra',text:'I did not talk to them about it.'},
   {id:'transcript',type:'transcript',visibility:'hidden',role:'extra',text:'Je ne lui en ai pas parlé.'}]};
 return {eventId:id,at,admitted:true,independent:extra.length===0,targetIds,mediaRef,taskRef,task,
  appliedAnalysisRef:{id:`analysis:${taskRef.id}`,version:1},scoring:{score},
  condition:{extra,extraSupports:task.supports.filter(s=>s.role==='extra'&&extra.includes(s.type)).map(s=>({id:s.id,type:s.type}))},
  supportSnapshot:task.supports.map(s=>({...s,availableAt:at-1,openedAt:extra.includes(s.type)&&s.role==='extra'?at-1:null,usedAt:null}))};
}
function candidatesFor(failure,bridgeRows=[failure]){
 return [{id:'explain',action:'explain',eligible:true,estimatedSeconds:15,delivery:{kind:'contextual-help',taskRef:failure.taskRef,
  evidenceContext:{targetIds:failure.targetIds,language:failure.task.language,mediaRef:failure.mediaRef,condition:failure.task.condition},
  supports:failure.task.supports.map(({id,type,role,visibility})=>({id,type,role,visibility}))}},
 {id:'bridge:x',action:'bridge',eligible:true,estimatedSeconds:20,delivery:{kind:'bridge',evidenceContext:{targetIds:failure.targetIds,
  language:failure.task.language,variety:failure.task.condition.variety,taskRefs:bridgeRows.map(r=>r.taskRef)}}},
 {id:'quiz',action:'recall',eligible:true,estimatedSeconds:30,delivery:{kind:'practice'}}];
}
test('genuinely matched audio/written conditions change delivered help without diagnosis or mastery',()=>{
 const rows=[row('written',1,1),row('audio',2,0,'auditory')],candidates=candidatesFor(rows[1]);
 const result=chooseAdaptiveAction({candidates,rows,context:{requested:true,goalMode:'practice'},now:3});
 assert.equal(result.selectedCandidateId,'explain');assert.equal(result.assistancePlan.supportId,'transcript');assert.equal(result.learningGain,null);
 assert.equal(result.reasonCodes[0],'audio-written-contrast-repair');
 assert.deepEqual(result.evidenceEventIds,['audio','written']);assert.equal(result.assistancePlan.inferredCause,null);
 assert.match(result.assistancePlan.explanation,/matched written check/);assert.match(result.assistancePlan.explanation,/do not establish why/);
});
test('written target A success is not a written-version success for listening target B',()=>{
 const rows=[row('written-A',1,1),row('audio-B',2,0,'auditory',[],{targetIds:['concept:B']})];
 const result=chooseAdaptiveAction({candidates:candidatesFor(rows[1]),rows,context:{requested:true,goalMode:'practice'},now:3});
 assert.equal(result.selectedCandidateId,'explain');assert.equal(result.reasonCodes[0],'help-after-unaided-difficulty');
 assert.deepEqual(result.evidenceEventIds,['audio-B']);assert.doesNotMatch(result.assistancePlan.explanation,/written version|matched written/);
 assert.equal(result.assistancePlan.supportId,'transcript');
});
test('language, variety, context, source version and task-demand mismatches cannot create a modality contrast',()=>{
 const mutations=[
  r=>{r.task.language='es';},r=>{r.task.condition.variety='fr-CA';},r=>{r.task.condition.contextId='other';},
  r=>{r.mediaRef.version=2;},r=>{r.task.source='A different sentence.';},r=>{r.task.prompt='A different question?';},
  r=>{r.task.options=['No','Yes'];},r=>{r.task.supports.find(s=>s.id==='choices').text='Different visible cues';},
  r=>{delete r.targetIds;},r=>{delete r.task.condition.variety;},r=>{delete r.supportSnapshot;}
 ];
 for(const mutate of mutations){
  const written=row('written',1,1),audio=row('audio',2,0,'auditory');mutate(written);
  const result=chooseAdaptiveAction({candidates:candidatesFor(audio),rows:[written,audio],context:{requested:true,goalMode:'practice'},now:3});
  assert.equal(result.reasonCodes[0],'help-after-unaided-difficulty');assert.deepEqual(result.evidenceEventIds,['audio']);
 }
});
test('same-task recorded-help contrast is observational and selects the matching real extra support',()=>{
 const rows=[row('helped',1,1,'written',['translation']),row('unaided',2,0)],candidates=candidatesFor(rows[1]);
 const result=chooseAdaptiveAction({candidates,rows,context:{requested:true,goalMode:'practice'},now:3});
 assert.equal(result.reasonCodes[0],'support-dependent-success-repair');assert.equal(result.assistancePlan.supportId,'translation');
 assert.deepEqual(result.evidenceEventIds,['unaided','helped']);assert.match(result.assistancePlan.explanation,/with recorded help/);
 assert.doesNotMatch(result.assistancePlan.explanation,/Help supported|caused an earlier/);assert.equal(result.assistancePlan.inferredCause,null);
});
test('unmatched, unknown or undeliverable assistance cannot establish a support contrast',()=>{
 const mutations=[
  r=>{r.targetIds=['concept:B'];r.task.targetIds=['concept:B'];},r=>{r.task.condition.contextId='other';},
  r=>{r.task.condition.variety='fr-CA';},r=>{r.task.language='es';},r=>{r.taskRef.version=2;},
  r=>{r.appliedAnalysisRef.version=2;},r=>{r.task.sourceContext='A different source context';},
  r=>{r.condition.extraSupports=[];},r=>{r.supportSnapshot.find(s=>s.id==='translation').openedAt=null;}
 ];
 for(const mutate of mutations){
  const helped=row('helped',1,1,'written',['translation']),unaided=row('unaided',2,0);mutate(helped);
  const result=chooseAdaptiveAction({candidates:candidatesFor(unaided),rows:[helped,unaided],context:{requested:true,goalMode:'practice'},now:3});
  assert.equal(result.reasonCodes[0],'help-after-unaided-difficulty');assert.deepEqual(result.evidenceEventIds,['unaided']);
 }
 const helped=row('helped',1,1,'written',['translation']),unaided=row('unaided',2,0),candidates=candidatesFor(unaided);
 candidates[0].delivery.supports=candidates[0].delivery.supports.filter(s=>s.type!=='translation');
 const result=chooseAdaptiveAction({candidates,rows:[helped,unaided],context:{requested:true,goalMode:'practice'},now:3});
 assert.equal(result.reasonCodes[0],'help-after-unaided-difficulty');assert.equal(result.assistancePlan.supportId,'transcript');
});
test('a repair cannot send target B to unrelated target A help or pretend task cues are extra support',()=>{
 const first=row('first',1,0),second=row('second',2,0,'written',[],{targetIds:['concept:B']});
 const result=chooseAdaptiveAction({candidates:candidatesFor(first),rows:[second],context:{requested:true,goalMode:'practice'},now:3});
 assert.equal(result.selectedCandidateId,null);assert.equal(result.reasonCodes[0],'no-executable-repair');
 const cuesOnly=candidatesFor(second);cuesOnly[0].delivery.supports=cuesOnly[0].delivery.supports.filter(s=>s.role==='task');
 assert.equal(chooseAdaptiveAction({candidates:cuesOnly,rows:[second],context:{requested:true,goalMode:'practice'},now:3}).selectedCandidateId,null);
});
test('explicit goal/request, capabilities, time, and newest success constrain adaptation',()=>{
 const rows=[row('miss',1,0)],candidates=candidatesFor(rows[0]),base={candidates,rows,context:{requested:true,goalMode:'practice'},now:4};
 assert.equal(chooseAdaptiveAction({...base,context:{...base.context,goalMode:'understand'}}).selectedCandidateId,null);
 assert.equal(chooseAdaptiveAction({...base,context:{...base.context,requestedAction:'recall'}}).selectedCandidateId,null);
 assert.equal(chooseAdaptiveAction({...base,candidates:candidates.map(c=>({...c,eligible:false}))}).selectedCandidateId,null);
 assert.equal(chooseAdaptiveAction({...base,context:{...base.context,timeBudgetSeconds:5}}).selectedCandidateId,null);
 assert.equal(chooseAdaptiveAction({...base,rows:[...base.rows,row('success',2,1)]}).selectedCandidateId,null);
});
test('short bridge is chosen at a boundary after multiple-context difficulty, not on one miss',()=>{
 const rows=[row('a',1,0,'written',[],{contextId:'a'}),row('b',2,0,'written',[],{contextId:'b'}),row('c',3,.5,'written',[],{contextId:'c'})];
 const candidates=candidatesFor(rows[2],rows);
 const result=chooseAdaptiveAction({candidates,rows,context:{requested:true,goalMode:'practice',boundary:true},now:4});
 assert.equal(result.selectedCandidateId,'bridge:x');assert.equal(result.assistancePlan.kind,'bridge');
 const unrelated=structuredClone(rows);unrelated[0].targetIds=['concept:B'];
 assert.equal(chooseAdaptiveAction({candidates,rows:unrelated,context:{requested:true,goalMode:'practice',boundary:true},now:4}).selectedCandidateId,'explain');
});
test('old difficulty does not become a current diagnosis and another modality cannot erase a selected gap',()=>{
 const old=row('old',1,0),candidates=candidatesFor(old);
 const stale=chooseAdaptiveAction({candidates,rows:[old],context:{requested:true,goalMode:'practice'},now:8*86400000});
 assert.equal(stale.selectedCandidateId,null);assert.equal(stale.reasonCodes[0],'old-difficulty-needs-fresh-evidence');
 const rows=[row('audio',1,0,'auditory'),row('read',2,1)];
 const current=chooseAdaptiveAction({candidates:candidatesFor(rows[0]),rows,context:{requested:true,goalMode:'practice',directions:['listening']},now:3});
 assert.equal(current.selectedCandidateId,'explain');assert.equal(current.assistancePlan.direction,'listening');
 assert.equal(current.reasonCodes[0],'help-after-unaided-difficulty');assert.deepEqual(current.evidenceEventIds,['audio']);
});
test('malformed likelihoods and unbounded inputs fail explicitly',()=>{
 assert.throws(()=>finiteDecision({weights:[.5,.5],actions,diagnostic:{id:'bad',outcomes:[{id:'only',likelihoodByState:[.9,.9]}]}}),/sum to one/);
 assert.throws(()=>fitFiniteJoint({prior:[0,0]}),/zero probability/);
 assert.throws(()=>chooseAdaptiveAction({candidates:[],rows:[],now:Infinity}),/finite/);
});
