#!/usr/bin/env node
/** Actual-code, paired planning comparison. No real learners or learned causal
 * gains. The three declared scoring worlds are sensitivity analyses of the
 * same selected bundles, never additional evidence or production actions. */
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {performance} from 'node:perf_hooks';
import {analyzeSource,inferenceProjection,researchExamples} from '../public/nabu-research-graph.js';
import {runResearchOperation} from '../public/nabu-research-core.js';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const VERSION='research-planning-comparison-v1';
export const POLICIES=['v1','v2','myopic'];
export const WORLDS=['aligned','goal_shift','wrong_effects'];
export const DEFAULTS={seeds:[20261120,20261121,20261122,20261123,20261124],learners:20,languages:['fr','ar','zh-CN'],budgets:[20,50,80]};
const AS_OF=1800000000000;
const MODALITIES=['recognition','recall','production'];
const EFFECTS={'supported-interpretation':.12,'unassisted-recognition':.20,'contextual-retrieval':.30,'varied-production':.40,'construction-substitution':.35,'cross-context-transfer':.25,'delayed-check':.30};
const sha=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function assert(ok,message){if(!ok)throw Error(message);}
function rng(seed){let state=seed>>>0;return ()=>{state+=0x6D2B79F5;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
function graphFor(language){const source=researchExamples().find(s=>s.language===language);assert(source,'Unknown fixture language.');return analyzeSource({source});}

/** Synthetic histories come from heterogeneous continuous task probabilities,
 * deliberately not asserted to equal the binary finite model's latent state. */
export function makeCase({seed,learner,language}) {
  const graph=graphFor(language),projection=inferenceProjection(graph),random=rng(seed+learner*997+language.charCodeAt(0)*137);
  const nodes=projection.nodes.map(n=>n.id),focus=learner%nodes.length,shift=(focus+1)%nodes.length;
  const shared=.15+.7*random(),abilities={},goal={nodeWeights:{},frequencyWeights:{},utilityWeights:{}};
  const profile=learner%4;
  for(let ni=0;ni<nodes.length;ni++){
    const node=nodes[ni];
    for(let mi=0;mi<3;mi++){
      const specialization=profile===1?(ni===focus?.25:-.05):profile===2?(mi===2?.25:-.10):profile===3?(ni%2?.2:-.2):0;
      abilities[node+'|'+MODALITIES[mi]]=clamp(shared+(random()-.5)*.35-mi*.12+specialization,.04,.96);
    }
    goal.nodeWeights[node]=ni===focus?9:.15;
    goal.frequencyWeights[node]=1+Math.floor(random()*6);
    goal.utilityWeights[node]=.6+.8*random();
  }
  const records=[],eligibleHistory=graph.exercises.filter(i=>i.delayMs===0);
  const length=4+learner%5;
  for(let j=0;j<length;j++){
    const item=eligibleHistory[Math.floor(random()*eligibleHistory.length)];
    const supported=item.family==='supported-interpretation';
    const strength=supported?.5:0,provided=supported?item.providedNodeIds:[];
    const ideal=item.loadings.reduce((p,l)=>{const ability=abilities[l.nodeId+'|'+l.modality],a=provided.includes(l.nodeId)?1:strength;return p*(ability+(1-ability)*a);},1);
    const probability=item.guess+(1-item.guess-item.lapse)*ideal;
    const draw=random(),missing=random()<.1,known=random()>.1;
    records.push({observation:{id:`planning:${seed}:${learner}:${language}:${j}`,itemId:item.id,itemVersion:item.version,sourceId:item.sourceId,
      at:AS_OF-(length-j)*60000,kind:'response',correct:missing?null:Number(draw<probability),
      assistance:known?{known:true,strength,providedNodeIds:provided}:{known:false},episodeId:`synthetic-episode-${j}`},
      provenance:{synthetic:true,kind:'planning-evaluation'}});
  }
  return {seed,learner,language,graph,records,goal,hidden:{abilities,nodes,focusNode:nodes[focus],shiftFocusNode:nodes[shift],
    effectMultiplier:[.7,1,1.3,1.6][profile],timePrice:[.0015,.002,.003,.004][profile],profile},
    historyHash:sha(records),goalHash:sha(goal)};
}

export function enumerateBundles(candidates,budget,maxItems=3){
  assert(Number.isSafeInteger(budget)&&budget>=0&&budget<=7200,'Invalid exact budget.');
  const eligible=candidates.filter(c=>c.eligible).sort((a,b)=>a.id.localeCompare(b.id));
  assert(eligible.length<=8,'Exhaustive reference is restricted to eight eligible items.');
  const out=[];
  for(let mask=0;mask<(1<<eligible.length);mask++){
    const selected=eligible.filter((_,i)=>mask&(1<<i));
    if(selected.length>maxItems)continue;
    const seconds=selected.reduce((n,c)=>n+c.item.durationSeconds,0);
    if(seconds>budget||new Set(selected.map(c=>c.item.dependenceGroup)).size!==selected.length)continue;
    out.push({ids:selected.map(c=>c.id),seconds,items:selected.map(c=>c.item)});
  }
  return out;
}

function surrogateValue(ids,candidates){
  const selected=new Set(ids),seen=new Map();let value=0;
  // This reproduces the declared objective using returned contribution values;
  // it does not duplicate the actual bounded-search selection algorithm.
  for(const c of candidates.filter(c=>selected.has(c.id)).sort((a,b)=>a.id.localeCompare(b.id)))for(const x of c.estimate.contributions){
    const key=x.nodeId+'|'+x.modality,count=seen.get(key)??0;
    value+=x.value*.35**count;seen.set(key,count+1);
  }
  return value;
}

/** Declared scalar utility: weighted unmet node-modality coverage delivered by
 * an item-effect budget divided over its loaded slots, with diminishing repeat
 * return .45. This is an authored evaluator, not an identified teaching law. */
export function assumedUtility(items,scenario,world='aligned'){
  assert(WORLDS.includes(world),'Unknown scoring world.');
  const h=scenario.hidden,focus=world==='goal_shift'?h.shiftFocusNode:h.focusNode;
  const seen=new Map();let benefit=0,seconds=0;
  for(const item of [...items].sort((a,b)=>a.id.localeCompare(b.id))){
    seconds+=item.durationSeconds;
    const slots=item.loadings.reduce((n,l)=>n+l.weight,0);
    let effect=EFFECTS[item.family]*h.effectMultiplier;
    if(world==='wrong_effects')effect*=item.loadings[0].modality==='recognition'?.08:1.8;
    for(const l of item.loadings){
      const key=l.nodeId+'|'+l.modality,previous=seen.get(key)??0;
      const weight=l.nodeId===focus?9:.15,need=1-h.abilities[key];
      benefit+=weight*need*effect*(l.weight/slots)*.45**previous;
      seen.set(key,previous+1);
    }
  }
  const timeCost=seconds*h.timePrice,burdenCost=items.length*.015;
  return {utility:benefit-timeCost-burdenCost,assumedBenefit:benefit,timeCost,burdenCost,seconds,
    uniqueNodeModalities:seen.size,uniqueNodes:new Set(items.flatMap(i=>i.loadings.map(l=>l.nodeId))).size};
}

export function evaluateCase(scenario,budget){
  const rows=[];let commonCandidateHash,commonPosteriorHash;
  for(const policy of POLICIES){
    const input={op:'research',operation:'plan',graph:scenario.graph,records:scenario.records,asOf:AS_OF,
      context:{requested:true,requestedAction:'practice',timeBudgetSeconds:budget},permissions:{},burden:{},policy,
      goal:scenario.goal,allowUnreviewed:true};
    const output=runResearchOperation(input);
    assert(output.valid,'Actual core rejected the synthetic planning case.');
    const plan=output.result,candidates=plan.proposal.candidates;
    const candidateHash=sha(candidates.map(c=>({id:c.id,item:c.item,eligible:c.eligible,reasons:c.reasons}))),posteriorHash=sha(plan.posterior);
    if(commonCandidateHash){assert(candidateHash===commonCandidateHash,'Policies did not share candidates/eligibility.');assert(posteriorHash===commonPosteriorHash,'Policies did not share their posterior.');}
    commonCandidateHash=candidateHash;commonPosteriorHash=posteriorHash;
    const ids=plan.selected.itemIds,items=ids.map(id=>scenario.graph.exercises.find(i=>i.id===id));
    assert(items.every(Boolean),'Selected item is outside the graph.');
    const seconds=items.reduce((n,i)=>n+i.durationSeconds,0);
    assert(seconds===plan.selected.estimatedSeconds&&seconds<=budget,'Matched time ceiling violated.');
    assert(ids.length<=(policy==='myopic'?1:3),'Policy item cap violated.');
    assert(new Set(items.map(i=>i.dependenceGroup)).size===items.length,'Dependent items were reused.');
    assert(plan.learningEvidenceCreated===false,'Planning created learner evidence.');
    const commonBundles=enumerateBundles(candidates,budget,3),ownBundles=policy==='myopic'?enumerateBundles(candidates,budget,1):commonBundles;
    const scoring={};
    for(const world of WORLDS){
      const measured=assumedUtility(items,scenario,world);
      const best=(bundles)=>bundles.map(b=>({...b,...assumedUtility(b.items,scenario,world)})).sort((a,b)=>b.utility-a.utility||a.seconds-b.seconds||a.ids.join('|').localeCompare(b.ids.join('|')))[0];
      const common=best(commonBundles),own=best(ownBundles);
      assert(common.utility+1e-10>=measured.utility,'Oracle does not contain selected bundle.');
      scoring[world]={...measured,commonOracleUtility:common.utility,commonOracleItemIds:common.ids,
        ownItemCapOracleUtility:own.utility,regretVsCommonOracle:Math.max(0,common.utility-measured.utility),
        regretVsOwnItemCapOracle:Math.max(0,own.utility-measured.utility),continueUtility:0};
    }
    const exactSurrogate=Math.max(...ownBundles.map(b=>surrogateValue(b.ids,candidates)));
    const selectedSurrogate=surrogateValue(ids,candidates),gap=Math.max(0,exactSurrogate-selectedSurrogate);
    rows.push({seed:scenario.seed,learner:scenario.learner,language:scenario.language,budgetSeconds:budget,policy,
      policyUsed:plan.policy,ladderPolicyUsed:plan.proposal.policyUsed,selectedItemIds:ids,selectedSeconds:seconds,
      eligibleItemIds:candidates.filter(c=>c.eligible).map(c=>c.id),historyHash:scenario.historyHash,goalHash:scenario.goalHash,
      candidateHash,posteriorHash,goal:scenario.goal,hiddenEvaluationParameters:scenario.hidden,
      declaredSurrogateValue:selectedSurrogate,exactSurrogateValue:exactSurrogate,surrogateOptimalityGap:gap,
      exhaustiveFeasibleBundles:commonBundles.length,scoring,sourceRevision:scenario.graph.source.revision,
      graphVersion:scenario.graph.version,modelVersion:plan.modelVersion,policyVersion:plan.policyVersion,
      assessmentStatus:'authored-unreviewed-synthetic-fixtures',humanEvidence:false,learningEvidenceCreated:false});
  }
  return rows;
}

export function seedInterval(values){
  const n=values.length,mean=values.reduce((a,b)=>a+b,0)/n;
  const sd=n>1?Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/(n-1)):0;
  const critical=({2:12.706,3:4.303,4:3.182,5:2.776,6:2.571,7:2.447,8:2.365,9:2.306,10:2.262})[n]??1.96;
  const half=n>1?critical*sd/Math.sqrt(n):0;
  return {mean,low:mean-half,high:mean+half,seeds:n,interval:'95% t interval across independent simulation seeds; not population inference'};
}
function average(rows,get){return rows.reduce((sum,r)=>sum+get(r),0)/rows.length;}
function bySeed(rows,get){return [...new Set(rows.map(r=>r.seed))].map(seed=>average(rows.filter(r=>r.seed===seed),get));}
export function summarize(rows){
  const result=[],paired=[];
  for(const world of WORLDS)for(const policy of POLICIES){
    const part=rows.filter(r=>r.policy===policy);
    result.push({world,policy,utility:seedInterval(bySeed(part,r=>r.scoring[world].utility)),
      regret:seedInterval(bySeed(part,r=>r.scoring[world].regretVsCommonOracle)),
      ownItemCapRegret:seedInterval(bySeed(part,r=>r.scoring[world].regretVsOwnItemCapOracle)),
      seconds:seedInterval(bySeed(part,r=>r.selectedSeconds)),uniqueNodeModalities:seedInterval(bySeed(part,r=>r.scoring[world].uniqueNodeModalities)),
      fractionNegativeUtility:seedInterval(bySeed(part,r=>Number(r.scoring[world].utility<0)))});
  }
  for(const world of WORLDS)for(const [a,b]of [['v2','v1'],['myopic','v1'],['v2','myopic']]){
    const seeds=[...new Set(rows.map(r=>r.seed))];
    const differences=seeds.map(seed=>{const part=rows.filter(r=>r.seed===seed);return average(part.filter(r=>r.policy===a),r=>r.scoring[world].utility)-average(part.filter(r=>r.policy===b),r=>r.scoring[world].utility);});
    paired.push({world,contrast:a+' minus '+b,utilityDifference:seedInterval(differences)});
  }
  return {policies:result,paired};
}

export function runEvaluation(options={}){
  const {seeds,learners,languages,budgets}={...DEFAULTS,...options};
  assert(Array.isArray(seeds)&&seeds.length>=1&&seeds.length<=10&&new Set(seeds).size===seeds.length&&seeds.every(Number.isSafeInteger),'Invalid seed set.');
  assert(Number.isSafeInteger(learners)&&learners>=1&&learners<=20,'Learner count must be 1–20.');
  assert(Array.isArray(languages)&&languages.length>=1&&languages.length<=3&&new Set(languages).size===languages.length&&languages.every(l=>DEFAULTS.languages.includes(l)),'Invalid language subset.');
  assert(Array.isArray(budgets)&&budgets.length>=1&&budgets.length<=4&&new Set(budgets).size===budgets.length&&budgets.every(b=>Number.isSafeInteger(b)&&b>=0&&b<=180),'Invalid budgets.');
  const rows=[],histories=[];
  for(const seed of seeds)for(let learner=0;learner<learners;learner++)for(const language of languages){
    const scenario=makeCase({seed,learner,language});
    histories.push({seed,learner,language,records:scenario.records,historyHash:scenario.historyHash,goal:scenario.goal,hidden:scenario.hidden});
    for(const budget of budgets)rows.push(...evaluateCase(scenario,budget));
  }
  return {version:VERSION,config:{seeds,learners,languages,budgets},rows,histories,summary:summarize(rows)};
}

function sourceHashes(){
  const paths=readdirSync(join(ROOT,'public')).filter(p=>p.startsWith('nabu-')&&p.endsWith('.js')).map(p=>'public/'+p);
  paths.push('tools/evaluate_research_planning.mjs');
  return Object.fromEntries(paths.sort().map(p=>[p,sha(readFileSync(join(ROOT,p)))]));
}
function format(interval){return `${interval.mean.toFixed(5)} [${interval.low.toFixed(5)}, ${interval.high.toFixed(5)}]`;}
function markdown(result){
  const lines=['# Actual-code matched-budget planning comparison','',
    'Synthetic authored utilities only. No learner outcomes, causal effects or optimal-teaching claims.','',
    '| Scoring world | Policy | Utility, 95% seed interval | Regret vs common exact oracle | Seconds |','|---|---|---:|---:|---:|'];
  for(const r of result.summary.policies)lines.push(`| ${r.world} | ${r.policy} | ${format(r.utility)} | ${format(r.regret)} | ${r.seconds.mean.toFixed(2)} |`);
  lines.push('','## Paired differences','','| World | Contrast | Utility difference, 95% seed interval |','|---|---|---:|');
  for(const r of result.summary.paired)lines.push(`| ${r.world} | ${r.contrast} | ${format(r.utilityDifference)} |`);
  lines.push('',`${result.rows.length} actual planning calls; ${result.histories.length} fictional histories; same candidates, posteriors and time ceilings in each comparison.`,
    '',`Maximum gap from exact maximization of each returned ranking surrogate on these small menus: ${Math.max(...result.rows.map(r=>r.surrogateOptimalityGap)).toFixed(12)}. This does not prove optimality for larger menus or unknown causal rewards.`,
    '','The oracle knows the stipulated hidden probabilities, effect coefficients and true goal; planners do not. It is a conditional reference, not an achievable real-world teacher.',
    '','The original 14,400-case matched-time policy simulation and original common-opportunity stopping loss are separate experiments and are not pooled into these rows.');
  return lines.join('\n')+'\n';
}

function main(){
  const args=process.argv.slice(2);let output;
  for(let i=0;i<args.length;i++)if(args[i]==='--output'&&args[i+1])output=resolve(args[++i]);else throw Error('Usage: node tools/evaluate_research_planning.mjs --output NEW_DIRECTORY');
  assert(output,'--output is required.');
  assert(!existsSync(output)||readdirSync(output).length===0,'Output must be new or empty.');
  const before=sourceHashes(),start=performance.now();
  const result=runEvaluation();
  const elapsedMs=performance.now()-start,after=sourceHashes();
  assert(JSON.stringify(before)===JSON.stringify(after),'Source changed during the experiment; rerun frozen code.');
  mkdirSync(output,{recursive:true});
  const raw=result.rows.map(r=>JSON.stringify(r)).join('\n')+'\n',history=result.histories.map(h=>JSON.stringify(h)).join('\n')+'\n';
  writeFileSync(join(output,'cases.jsonl.gz'),gzipSync(raw,{level:9}));
  writeFileSync(join(output,'histories.jsonl.gz'),gzipSync(history,{level:9}));
  const report={schemaVersion:1,version:VERSION,config:result.config,caseCount:result.rows.length,fictionalHistories:result.histories.length,
    scoringWorldEvaluations:result.rows.length*WORLDS.length,summary:result.summary,
    invariants:{allBudgetsRespected:true,matchedCandidates:true,matchedPosterior:true,noDependentGroupReuse:true,noEvidenceCreated:true,
      allGraphItemsUnchanged:true,maximumEligibleItems:Math.max(...result.rows.map(r=>r.eligibleItemIds.length)),
      maximumSurrogateOptimalityGap:Math.max(...result.rows.map(r=>r.surrogateOptimalityGap))},
    sourceHashes:before,sourceUnchangedDuringRun:true,casesUncompressedSha256:sha(raw),historiesUncompressedSha256:sha(history),
    elapsedMs,environment:{node:process.version,platform:process.platform},
    utilityDefinition:{units:'authored weighted unmet-coverage units',familyEffects:EFFECTS,repeatMultiplier:.45,
      loadedSlotNormalization:'item effect divided across loading weights',goalWeights:{focus:9,other:.15},
      learnerEffectMultipliers:[.7,1,1.3,1.6],learnerTimePricePerSecond:[.0015,.002,.003,.004],perItemBurden:.015,
      wrongEffects:{recognitionMultiplier:.08,otherMultiplier:1.8},goalShift:'next node becomes evaluator focus; submitted goal unchanged'},
    scope:'Actual current core/ladder planning on identical synthetic histories and budgets. Not causal learning, natural language review or validation of a teaching law.',
    limitations:['Authored graph, task rubric, continuous capability generator, goals and utility effects are unvalidated.',
      'Histories are generated once; no selected action is applied to create later evidence. This isolates bundle choice, not a sequential learning policy.',
      'Goal-shift world is a scoring sensitivity counterfactual. The actual delivery service rechecks changed goals; this is not a stale-goal authorization test.',
      'The common exact oracle permits up to three items; myopic intentionally limits itself to one. Own-item-cap regret is separately reported.',
      'All permitted synthetic responses are marked draft fixtures. No account data or production evidence is mutated.',
      'The retained complete graph has up to nine items; delayed items are ineligible because all history occurs within minutes. Exhaustive menus therefore have at most eight items.',
      'Five-seed intervals describe this generator. Learners, languages, budgets and policies inside one seed are paired, not independent population samples.']};
  writeFileSync(join(output,'results.json'),JSON.stringify(report,null,2)+'\n');
  writeFileSync(join(output,'REPORT.md'),markdown(result));
  const fields=['seed','learner','language','budgetSeconds','policy','world','selectedSeconds','utility','commonOracleUtility','regretVsCommonOracle','regretVsOwnItemCapOracle','uniqueNodeModalities','surrogateOptimalityGap'];
  const csv=[fields.join(',')];
  for(const r of result.rows)for(const world of WORLDS){const flat={...r,world,...r.scoring[world]};csv.push(fields.map(k=>flat[k]).join(','));}
  writeFileSync(join(output,'metrics.csv'),csv.join('\n')+'\n');
  console.log(JSON.stringify({output,cases:report.caseCount,histories:report.fictionalHistories,elapsedMs,maxSurrogateGap:report.invariants.maximumSurrogateOptimalityGap,allInvariantsPassed:true}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
