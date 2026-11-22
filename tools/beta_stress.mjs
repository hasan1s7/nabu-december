#!/usr/bin/env node
/** Reproducible production-core/client acceptance. No people are simulated as
 * psychological models; names select authored adversarial review contracts.
 * Controlled clocks are not human retention observations or a scheduled run. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LANGUAGES,DAY} from '../public/nabu-core.js';
import {circuitCatalogue,circuitSnapshot} from '../public/nabu-circuit-core.js';
import {supportTask} from '../public/nabu-support-tasks.js';
import {fitFiniteJoint,finiteDecision,jointProductComparison} from '../public/nabu-decision-analysis.js';
import {createCircuitClient} from '../public/nabu-circuit-client.js';
import {createSupportFixture} from './support_cycle_fixtures.mjs';
import {PROGRAM,COUNCIL,LEVELS,CHECKPOINT_DAYS,EXPECTED_LANGUAGES,BETA_PROGRAM_VERSION,BETA_SEED} from './beta_program.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex');
const clone=x=>structuredClone(x);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-11,`${a} != ${b}`);
const BASE=Date.parse(PROGRAM.simulation.start);
export function calendarDay(day){
  if(!Number.isInteger(day)||day<1||day>60)throw Error('Day must be 1–60.');
  const date=new Date(BASE);date.setUTCDate(date.getUTCDate()+day-1);return date.getTime();
}
export function calendarYearsBefore(at,years){
  const date=new Date(at);const month=date.getUTCMonth();date.setUTCFullYear(date.getUTCFullYear()-years);
  // Leap-day anniversary policy: February 29 returns February 28 in a non-leap year.
  if(date.getUTCMonth()!==month)date.setUTCDate(0);
  return date.getTime();
}
export function keyedRandom(seed,...keys){let n=seed>>>0;for(const c of keys.join('|')){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}n^=n>>>16;return((n>>>0)+.5)/4294967296;}
export function verifyRegistry(registry=LANGUAGES.map(([code])=>code)){
  assert.deepEqual(registry,[...EXPECTED_LANGUAGES],'A registry change needs explicit beta fixtures and review.');
  const scenes=circuitCatalogue().scenes;
  for(const language of registry){
    const scene=scenes.find(s=>s.language===language);assert.ok(scene?.text&&scene?.phrase,`${language}: source fixture missing`);
    assert.ok(scene.reviewedTasks.filter(t=>t.direction==='reading').length>=2,`${language}: two authored reading contexts required`);
  }
  return registry;
}
function keep(scene,actor,mode,at,id){return{id,contentId:scene.contentId,version:scene.version,kind:'moment',at,
  moment:{schemaVersion:1,userId:actor.userId,action:'keep',mode,source:null}};}
export function makeHistory({language,level,councilId='verification',seed=BETA_SEED}){
  const scene=circuitCatalogue().scenes.find(s=>s.language===language);if(!scene)throw Error('Unknown language.');
  if(!LEVELS.some(x=>x.id===level))throw Error('Unknown evidence level.');
  const actor={userId:`synthetic-beta:${councilId}:${language}:${level}`,tenantId:null};
  const f=createSupportFixture({actor,at:BASE});
  const tasks=scene.reviewedTasks.filter(t=>t.direction==='reading').map(t=>supportTask(t.taskRef));
  const records=[];
  function respond({at,correct,assisted=false,missing=false,task=tasks[records.length%tasks.length]}){
    f.now=at;const attempt=f.begin(task.id,{readOnly:missing});
    if(assisted)f.open(attempt,task.supports.find(s=>s.role==='extra').id);
    if(missing){records.push({at:f.now,responseId:null,correct:null,assisted,taskId:task.id});return;}
    const event=f.respond(attempt,{choice:correct?task.correctChoice:(task.correctChoice+1)%task.options.length});
    records.push({at:event.at,responseId:event.id,correct,assisted,taskId:task.id});
  }
  if(level==='unknown')respond({at:calendarDay(2),assisted:true,missing:true});
  if(level==='beginner'){
    respond({at:calendarDay(1),correct:true,assisted:true});
    respond({at:calendarDay(2),correct:false});respond({at:calendarDay(3),correct:true,assisted:true});
  }
  if(level==='developing'){
    respond({at:calendarDay(1),correct:true});respond({at:calendarDay(2),correct:false});
    respond({at:calendarDay(3),correct:true,assisted:true});
  }
  if(level==='advanced'){
    for(let i=0;i<3;i++)respond({at:calendarDay(i+1),correct:true});
    respond({at:calendarDay(4),correct:false}); // a single slip must not diagnose a component deficit
  }
  if(level==='returning'){
    respond({at:calendarYearsBefore(BASE,2),correct:true});
    respond({at:calendarYearsBefore(BASE,2)+2*DAY,correct:true});
  }
  if(level==='heritage'){
    respond({at:calendarDay(1),correct:true});respond({at:calendarDay(3),correct:true});
  }
  const keepAt=level==='returning'?calendarYearsBefore(BASE,2)+3*DAY:calendarDay(4)+1000;
  const kept=keep(scene,actor,'practice',keepAt,`synthetic-keep-${councilId}-${language}-${level}`);
  const history={scene,actor,f,tasks,records,kept,level,seed,councilId,respond,latestDay:4};
  history.events=()=>[kept,...f.events];
  history.advance=day=>{
    if(day<=history.latestDay)throw Error('Synthetic history must advance monotonically.');
    // Authored observations appear at most once at each checkpoint. There is no
    // synthetic learning-effect model or hidden true skill fed to the policy.
    if(level!=='unknown'&&day>5&&!(level==='returning'&&day<28)){
      const r=keyedRandom(seed,councilId,language,level,day);
      const probability={beginner:.35,developing:.6,advanced:.9,returning:.6,heritage:.8}[level];
      respond({at:calendarDay(day)-60000,correct:r<probability,
        assisted:level==='beginner'||level==='developing'&&r>.7,missing:r>.94});
    }
    history.latestDay=day;return history;
  };
  return history;
}
export function snapshotHistory(h,day,extra={}){
  return circuitSnapshot({actor:h.actor,now:calendarDay(day)+10000,events:h.events(),language:h.scene.language,
    contentId:h.scene.contentId,context:{requested:true,goalMode:'practice',directions:['reading','listening','writing','speaking']},
    preferences:{allowAudio:true},...extra});
}
export function assertSnapshotContracts(s,h){
  assert.equal(s.card.source.language,h.scene.language);assert.equal(s.card.source.text,h.scene.text);
  assert.equal(s.card.kept,true);assert.equal(s.continuation.available,true);
  assert.equal(s.evidenceSummary.responses,h.records.filter(r=>r.responseId!==null&&r.at<=s.asOf).length);
  assert.equal(s.evidenceSummary.assistedResponses,h.records.filter(r=>r.responseId!==null&&r.assisted&&r.at<=s.asOf).length);
  assert.equal(s.evidenceSummary.knowledgeFromNonClicks,false);assert.equal(s.evidenceSummary.exposureIsMastery,false);
  assert.equal(s.belief.calibrated,false);assert.equal(s.decisionPolicy.learningGain,null);assert.equal(s.decisionPolicy.retentionGain,null);
  const selected=s.candidates.find(c=>c.id===s.selected.candidateId);assert.ok(selected?.eligible,'Chosen candidate must be currently eligible.');
  for(const c of s.candidates){
    assert.equal(c.learningGain,null);
    if(c.taskRef){assert.equal(supportTask(c.taskRef).language,h.scene.language);}
    if(c.eligible&&c.taskRef)assert.equal(c.requiredCapabilities.input,'written','Default text client must not receive inaccessible audio.');
  }
  // Generated histories never contain a listening/writing/speaking response.
  for(const d of ['listening','writing','speaking']){
    assert.equal(s.ladder[d].independentResponseCount,0);assert.equal(s.ladder[d].demonstratedContexts,0);
    assert.ok(s.belief.unknownDirections.includes(d));
  }
  if(h.level==='unknown'){
    assert.equal(s.belief.estimates.length,0);assert.equal(s.evidenceSummary.responses,0);
    assert.equal(s.ladder.reading.demonstratedContexts,0);assert.equal(s.ladder.reading.retention.status,'unmeasured');
  }
  for(const row of s.belief.estimates){assert.equal(row.generalizationClaim,null);assert.ok(row.eventIds.every(id=>h.records.some(r=>r.responseId===id)));}
}
function metric(s){return{action:s.selected.action,candidateId:s.selected.candidateId,policy:s.decisionPolicy.mode,
  reasonCodes:s.selected.reasonCodes,responses:s.evidenceSummary.responses,assistedResponses:s.evidenceSummary.assistedResponses,
  independentReading:s.ladder.reading.independentResponseCount,demonstratedReadingContexts:s.ladder.reading.demonstratedContexts,
  readingRetention:s.ladder.reading.retention.status,unknownDirections:s.belief.unknownDirections,
  forecastCount:s.decisionPolicy.forecasts.length,learningGain:s.decisionPolicy.learningGain};}
function finiteEvidenceAudit(){
  const prior=[.5,.5],one={eventId:'direct-1',outcome:1,successByState:[.8,.2],assistanceKnown:true,independent:true};
  const included=fitFiniteJoint({prior,observations:[one]});near(included.weights[0],.8);
  const excluded=[{...one,eventId:'silent',outcome:null},{...one,eventId:'unknown-help',assistanceKnown:false},
    {...one,eventId:'dependent-repeat',independent:false}];
  const fit=fitFiniteJoint({prior,observations:[one,one,...excluded]});assert.deepEqual(fit.weights,included.weights);
  assert.equal(fit.excluded.length,3);assert.equal(fit.includedEventIds.length,1);
  const noReliability=fitFiniteJoint({prior,observations:[{...one,reliability:0}]});assert.deepEqual(noReliability.weights,prior);
  // Two authored likelihood models encode a guess/slip difference; this is a
  // sensitivity test, not a guessed psychological parameter or a measured learner.
  const noisy=fitFiniteJoint({prior,observations:[{...one,successByState:[.65,.35]}]});near(noisy.weights[0],.65);
  assert.ok(noisy.weights[0]<included.weights[0]);
  assert.throws(()=>fitFiniteJoint({prior,observations:[one,{...one,outcome:0}]}),/Conflicting/);
  return{posteriorAfterDirect:.8,posteriorWithGuessesAndSlips:.65,excluded:['missing-outcome','unknown-assistance','dependent-repeat'],duplicateAddedCredit:0};
}
function informationAudit(){
  const diagnostic={id:'noisy',cost:.01,outcomes:[{id:'a',likelihoodByState:[.8,.2]},{id:'b',likelihoodByState:[.2,.8]}]};
  const noActionChange=finiteDecision({weights:[.5,.5],actions:[{id:'same',utilityByState:[.2,.2],cost:0}],diagnostic});
  assert.ok(noActionChange.diagnostic.informationGainBits>0);near(noActionChange.diagnostic.expectedValueOfSampleInformation,0);
  assert.equal(noActionChange.selected.kind,'terminal');
  const joint=jointProductComparison({weights:[.5,.5],states:[{root:.4,pattern:.9},{root:.9,pattern:.4}],dimensions:['root','pattern']});
  near(joint.exact,.36);near(joint.factorized,.4225);
  return{informationBits:noActionChange.diagnostic.informationGainBits,actionValue:0,exactJoint:.36,productOfMarginals:.4225,learningClaim:null};
}
export function reviewLens(council,h,day,base){
  const risk=council.risk;
  if(risk==='goal-choice'){
    const changed=snapshotHistory(h,day,{context:{requested:true,goalMode:'understand',directions:['reading']}});
    assert.equal(changed.selected.action,'explain');assert.ok(changed.candidates.filter(c=>c.taskRef).every(c=>!c.eligible));
    return{risk,action:changed.selected.action,practiceBlocked:true};
  }
  if(risk==='requested-help'){
    const args={preferences:{unsolicitedEnabled:false,maxPerSession:0,maxSecondsPerSession:0},burden:{deliveredCount:100,estimatedSeconds:500,lastDeliveredAt:calendarDay(day)}};
    const waiting=snapshotHistory(h,day,{...args,context:{requested:false,goalMode:'practice',busy:true,boundary:false}});
    assert.equal(waiting.selected.action,'continue');
    const requested=snapshotHistory(h,day,{...args,context:{requested:true,goalMode:'understand',busy:true,boundary:false}});
    assert.equal(requested.selected.action,'explain');
    return{risk,unsolicited:waiting.selected.action,requested:requested.selected.action};
  }
  if(risk==='idempotency'){
    const duplicated=snapshotHistory(h,day,{events:[...h.events(),...h.events()]});
    assert.deepEqual(duplicated.belief,base.belief);assert.deepEqual(duplicated.evidenceSummary,base.evidenceSummary);
    assert.deepEqual(duplicated.selected,base.selected);
    assert.throws(()=>snapshotHistory(h,day,{events:[...h.events(),{...h.kept,at:h.kept.at+1}]}),/identity conflict/);
    return{risk,extraEvidenceFromDuplicate:0,conflictingIdRejected:true};
  }
  if(risk==='scope-isolation'){
    const foreign=snapshotHistory(h,day,{actor:{userId:h.actor.userId+':other',tenantId:null}});
    assert.equal(foreign.card.kept,false);assert.equal(foreign.evidenceSummary.responses,0);assert.equal(foreign.belief.estimates.length,0);
    return{risk,foreignResponses:0,foreignSaveVisible:false};
  }
  if(risk==='capability-burden'){
    const listening=snapshotHistory(h,day,{context:{requested:true,goalMode:'practice',directions:['listening','speaking']}});
    assert.equal(listening.card.practice.available,false);assert.equal(listening.candidates.some(c=>c.taskRef&&c.eligible),false);
    const exhausted=snapshotHistory(h,day,{context:{requested:false,goalMode:'practice',directions:['reading'],boundary:true},
      preferences:{unsolicitedEnabled:true,maxPerSession:1,maxSecondsPerSession:10},burden:{deliveredCount:1,estimatedSeconds:10}});
    assert.equal(exhausted.selected.action,'continue');
    for(const seconds of [0,5]){
      const timed=snapshotHistory(h,day,{context:{requested:true,goalMode:'practice',directions:['reading'],timeBudgetSeconds:seconds}});
      assert.ok(timed.selected.estimatedSeconds<=seconds,`Requested ${timed.selected.action} exceeds ${seconds}s remaining.`);
      assert.ok(timed.candidates.filter(c=>c.taskRef&&c.eligible).every(c=>c.estimatedSeconds<=seconds));
    }
    return{risk,unsupportedDirectionsBlocked:true,exhaustedBurdenAction:exhausted.selected.action,explicitRemainingSecondsHonored:[0,5]};
  }
  if(['conditional-evidence','missing-evidence','dependent-evidence'].includes(risk))return{risk,...finiteEvidenceAudit()};
  if(['information-value','compression-distortion'].includes(risk))return{risk,...informationAudit()};
  if(['linguistic-scope','simple-fallback'].includes(risk)){
    const text='📖 '+h.scene.text+'\n'+h.scene.text;
    const selectedText=h.scene.phrase,offset=text.lastIndexOf(selectedText),id='moment:own:'+sha(h.actor.userId);
    const own=snapshotHistory(h,day,{contentId:id,source:{contentId:id,title:'Synthetic own-media fixture',language:h.scene.language,
      text,selectedText,offset,endOffset:offset+selectedText.length,variety:'explicitly-unreviewed',origin:'learner'},events:[]});
    assert.equal(own.card.source.text,text);assert.equal(own.card.source.offset,offset);
    assert.equal(own.card.source.variety,'explicitly-unreviewed');assert.equal(own.card.practice.available,false);
    assert.equal(own.candidates.some(c=>c.taskRef),false);assert.equal(own.belief.estimates.length,0);
    assert.throws(()=>snapshotHistory(h,day,{contentId:id,source:{...own.card.source,offset:offset-1,endOffset:offset+selectedText.length}}),/selection mismatch/);
    return{risk,originalUTF16RangePreserved:true,privateSourceRubricInvented:false};
  }
  if(risk==='long-return'){
    const future=new Date(calendarDay(day));future.setUTCFullYear(future.getUTCFullYear()+2);
    const old=clone(h.events());const returned=snapshotHistory(h,day,{now:future.getTime()});
    assert.deepEqual(h.events(),old);assert.equal(returned.card.kept,true);
    assert.equal(returned.evidenceSummary.responses,base.evidenceSummary.responses);
    for(const estimate of returned.belief.estimates){
      const was=base.belief.estimates.find(x=>x.key===estimate.key);assert.deepEqual(estimate.atObservation,was.atObservation);
    }
    assert.equal(returned.selected.assistancePlan,null,'Old difficulty is not a fresh diagnostic.');
    return{risk,calendarGapMilliseconds:future.getTime()-calendarDay(day),historicalRowsPreserved:returned.evidenceSummary.responses};
  }
  if(risk==='falsification'){
    assert.equal(base.belief.learningGain,null);assert.equal(base.decisionPolicy.learningGain,null);
    assert.equal(base.decisionPolicy.retentionGain,null);assert.equal(base.decisionPolicy.calibrated,false);
    assert.equal(base.belief.estimates.some(e=>e.generalizationClaim!==null),false);
    return{risk,causalLearningEstimate:null,calibrated:false};
  }
  throw Error(`Unimplemented lens: ${risk}`);
}
export async function transportFaults(language){
  const calls=[];let actor={userId:'synthetic-transport-A',tenantId:null},offline=true;
  const client=createCircuitClient({getActor:()=>actor,transport:async r=>{
    calls.push(clone(r.body));if(offline){offline=false;throw Error('Synthetic lost acknowledgement');}return{ok:true};}});
  const body={language,text:'Synthetic private draft '+language,title:'Fault fixture'};
  await assert.rejects(client.intake(body),/lost acknowledgement/);assert.equal(client.state().pending,1);
  await client.intake({...body});assert.deepEqual(calls[0],calls[1]);assert.equal(client.state().pending,0);client.dispose();
  let complete;const waiting=new Promise(resolve=>{complete=resolve;});let signal;
  const stale=createCircuitClient({getActor:()=>actor,transport:r=>{signal=r.signal;return waiting;}});
  const pending=stale.intake(body);actor={userId:'synthetic-transport-B',tenantId:null};stale.reset();
  assert.equal(signal.aborted,true);complete({source:{text:body.text}});
  await assert.rejects(pending,e=>e.code==='CIRCUIT_STALE');assert.equal(stale.state().pending,0);stale.dispose();
  const responses=[];let fail=true;
  const answer=createCircuitClient({getActor:()=>actor,transport:async r=>{responses.push(clone(r.body));if(fail){fail=false;throw Error('Synthetic answer acknowledgement lost');}return{ok:true};}});
  await assert.rejects(answer.answer({id:'synthetic-attempt',revision:1},{answer:'first response'}));
  await answer.answer({id:'synthetic-attempt',revision:1},{answer:'changed after reveal'});
  assert.deepEqual(responses[0],responses[1]);assert.equal(responses[1].response.answer,'first response');answer.dispose();
  return{language,status:'pass',checks:['same-command-id-on-retry','no-pending-after-ack','account-change-aborts','late-private-response-rejected','first-answer-frozen'],transport:'controlled-in-memory-faults',networkOrBackendTest:false};
}
export async function runBeta({mode='full',seed=BETA_SEED,council=COUNCIL,languages=verifyRegistry(),levels=LEVELS,includeDaily=mode==='full'}={}){
  if(!['quick','full'].includes(mode))throw Error('Unknown beta mode.');
  verifyRegistry();
  const days=mode==='full'?CHECKPOINT_DAYS:[5,60],cases=[],failures=[],actionCounts={},transport=[];
  const start=performance.now();let snapshotCount=0;
  for(const member of council)for(const language of languages)for(const {id:level} of levels){
    const id=[member.id,language,level].join('/'),h=makeHistory({language,level,councilId:member.id,seed}),checkpoints=[];
    try{
      for(const day of days){
        h.advance(day);const s=snapshotHistory(h,day);snapshotCount++;assertSnapshotContracts(s,h);
        const review=reviewLens(member,h,day,s);actionCounts[s.selected.action]=(actionCounts[s.selected.action]||0)+1;
        checkpoints.push({day,calendarDate:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(calendarDay(day))),...metric(s),review});
      }
      cases.push({id,lens:member.name,risk:member.risk,language,level,status:'pass',checkpoints,eventCount:h.events().length,
        eventDigest:sha(JSON.stringify(h.events())),mutatedHistoricalObservations:false});
    }catch(error){const failed={id,lens:member.name,risk:member.risk,language,level,status:'fail',error:String(error.message),checkpoints};cases.push(failed);failures.push(failed);}
  }
  const daily=[];
  if(includeDaily)for(const language of languages)for(const {id:level} of levels){
    const h=makeHistory({language,level,councilId:'daily-continuity',seed});const checks=[];
    try{
      for(let day=5;day<=60;day++){
        // Observation checkpoints remain sparse; the policy sees intervening days
        // with no new evidence, not automatically fabricated daily performance.
        if(CHECKPOINT_DAYS.includes(day))h.advance(day);
        const s=snapshotHistory(h,day);snapshotCount++;assertSnapshotContracts(s,h);
        checks.push({day,action:s.selected.action,responses:s.evidenceSummary.responses,readingRetention:s.ladder.reading.retention.status});
      }
      daily.push({language,level,status:'pass',days:checks});
    }catch(error){const row={language,level,status:'fail',error:String(error.message),days:checks};daily.push(row);failures.push({id:`daily/${language}/${level}`,...row});}
  }
  for(const language of languages){try{transport.push(await transportFaults(language));}catch(error){const f={id:`transport/${language}`,language,status:'fail',error:String(error.message)};transport.push(f);failures.push(f);}}
  const durationMs=performance.now()-start;
  return{summary:{schemaVersion:1,version:BETA_PROGRAM_VERSION,mode,seed,status:failures.length?'fail':'pass',
    classifications:{executed:'production JavaScript core and client adapter with authored events and controlled transport',syntheticPersonaReview:true,realParticipantCount:0,installedClientVerification:false,humanRetentionVerification:false,scheduledFutureRuns:false},
    coverage:{languages,councilLenses:council.length,levels:levels.map(x=>x.id),distinctRiskFamilies:[...new Set(council.map(x=>x.risk))].sort(),
      matrixHistories:cases.length,checkpointDays:days,matrixSnapshots:cases.reduce((n,c)=>n+c.checkpoints.length,0),
      dailyContinuityHistories:daily.length,dailyContinuitySnapshots:daily.reduce((n,c)=>n+c.days.length,0),primarySnapshotCount:snapshotCount,
      transportLanguageCases:transport.length,transportContracts:5,allRegistryLanguages:languages.length===LANGUAGES.length&&LANGUAGES.every(([x])=>languages.includes(x))},
    results:{failedCases:failures.length,passedMatrixHistories:cases.filter(x=>x.status==='pass').length,actionCounts,transport},
    timings:{elapsedMs:Math.round(durationMs),scope:'This process only; additional lens snapshots included in elapsed time, not primarySnapshotCount. Not a device/network/SLA benchmark.'},
    limits:PROGRAM.unresolvedAcceptance,assumptions:PROGRAM.simulation,
    failureDetails:failures.map(({id,language,level,risk,error})=>({id,language,level,risk,error}))},cases,daily};
}
async function main(){
  const args=process.argv.slice(2),option=(name,fallback)=>{const i=args.indexOf(name);return i===-1?fallback:args[i+1];};
  const mode=option('--mode','full'),output=resolve(option('--output','docs/beta-program')),seed=Number(option('--seed',String(BETA_SEED)));
  if(!Number.isSafeInteger(seed))throw Error('Seed must be an integer.');
  const result=await runBeta({mode,seed});await mkdir(output,{recursive:true});
  const rows=[...result.cases.map(row=>({kind:'matrix',...row})),...result.daily.map(row=>({kind:'daily',...row}))];
  const bytes=gzipSync(rows.map(row=>JSON.stringify(row)).join('\n')+'\n',{level:9,mtime:0});
  result.summary.artifacts={cases:{filename:'cases.jsonl.gz',sha256:sha(bytes),rows:rows.length}};
  const files=['public/nabu-core.js','public/nabu-circuit-core.js','public/nabu-circuit-client.js','public/nabu-support-cycle.js','public/nabu-support-model.js','public/nabu-support-tasks.js','public/nabu-decision-analysis.js','tools/support_cycle_fixtures.mjs','tools/beta_program.mjs','tools/beta_stress.mjs'];
  result.summary.sourceHashes=Object.fromEntries(await Promise.all(files.map(async p=>[p,sha(await readFile(new URL('../'+p,import.meta.url)))])));
  result.summary.runtime={node:process.version,platform:process.platform,architecture:process.arch};
  await writeFile(resolve(output,'PROGRAM.json'),JSON.stringify(PROGRAM,null,2)+'\n');
  await writeFile(resolve(output,'cases.jsonl.gz'),bytes);
  await writeFile(resolve(output,'RESULTS.json'),JSON.stringify(result.summary,null,2)+'\n');
  console.log(JSON.stringify({status:result.summary.status,output,coverage:result.summary.coverage,failedCases:result.summary.results.failedCases,elapsedMs:result.summary.timings.elapsedMs}));
  if(result.summary.status!=='pass')process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error);process.exitCode=1;});
