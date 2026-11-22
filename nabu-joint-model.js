/**
 * Exact finite-state, hierarchical learner filter for bounded research scopes.
 * This is a new, opt-in interpretation of immutable evidence. Existing learner
 * and support models are deliberately unchanged. No probability is mastery.
 *
 * Conditional on a finite learner effect H, node × modality states are binary.
 * Compound observations connect states; disconnected components are summed
 * exactly, then mixed over H. Inputs are authored/calibrated assumptions, not
 * parameters identified automatically by a learner's response history.
 */
export const JOINT_MODEL_VERSION = 'nabu-joint-finite-v1';
export const JOINT_MODALITIES = Object.freeze(['recognition', 'recall', 'production']);
const DAY = 86400000;
const LIMITS = Object.freeze({nodes:32, items:128, observations:512, componentVariables:16, states:150000, work:24000000});
const PRIORS = Object.freeze({recognition:.5, recall:.35, production:.25});
const HALF_LIVES = Object.freeze({recognition:180, recall:120, production:90});
const sigmoid = x => 1 / (1 + Math.exp(-x));
const logit = p => Math.log(p / (1-p));
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const key = (n,m) => JSON.stringify([n,m]);
const sum = a => a.reduce((s,x)=>s+x,0);
const clone = x => structuredClone(x);
const stable = x => Array.isArray(x) ? '['+x.map(stable).join(',')+']' : x && typeof x==='object' ? '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}' : JSON.stringify(x);
function fingerprint(v) { let h=2166136261; for (const c of stable(v)) {h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return 'fnv1a32:'+((h>>>0).toString(16).padStart(8,'0')); }
function object(v,name,allowed) { if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw Error(name+' must be a plain object.');for(const k of Object.keys(v))if(!allowed.includes(k))throw Error(name+' has unsupported key '+k+'.');return v; }
function str(v,name,max=240) {if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u001f\ud800-\udfff]/u.test(v)||['__proto__','constructor','prototype'].includes(v))throw Error(name+' must be a safe bounded string.');return v;}
function number(v,name,lo,hi) {if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw Error(name+' is outside its supported range.');return v;}
function array(v,name,max) {if(!Array.isArray(v)||v.length>max)throw Error(name+' must be an array within its work bound.');return v;}
function bool(v,name) {if(typeof v!=='boolean')throw Error(name+' must be boolean.');return v;}
function explicitVersion(v,name) {if(typeof v==='string')return str(v,name,160);if(Number.isSafeInteger(v)&&v>0)return v;throw Error(name+' must be a positive integer or version string.');}
function modality(v) {if(!JOINT_MODALITIES.includes(v))throw Error('Unsupported ability modality.');return v;}
function probability(v,name) {return number(v,name,0,1);}
function normalized(weights) {const z=sum(weights);if(!(z>0)||!Number.isFinite(z))throw Error('The declared observation model gives this history zero probability.');return weights.map(w=>w/z);}
function quantileBinary(p,alpha) {return alpha<=1-p?0:1;}

function options(raw={}) {
 object(raw,'options',['hierarchyScale','hierarchyLevels','halfLifeDays','intervalLevel','missingness','historyMode']);
 const levels=array(raw.hierarchyLevels??[{value:-2,weight:.1},{value:-1,weight:.2},{value:0,weight:.4},{value:1,weight:.2},{value:2,weight:.1}],'hierarchyLevels',9).map(l=>{object(l,'hierarchy level',['value','weight']);return {value:number(l.value,'hierarchy value',-6,6),weight:number(l.weight,'hierarchy weight',0,1)};});
 if(!levels.length||new Set(levels.map(l=>l.value)).size!==levels.length)throw Error('Hierarchy levels must be nonempty and distinct.');
 const weights=normalized(levels.map(l=>l.weight));levels.forEach((l,i)=>l.weight=weights[i]);
 const h=raw.halfLifeDays??HALF_LIVES;object(h,'halfLifeDays',JOINT_MODALITIES);
 const halfLifeDays=Object.fromEntries(JOINT_MODALITIES.map(m=>[m,number(h[m]??HALF_LIVES[m],'half-life',1,36500)]));
 const missing=raw.missingness??{mode:'ignore'};object(missing,'missingness',['mode','intercept','abilitySlope']);
 if(!['ignore','mcar','mar','mnar-sensitivity'].includes(missing.mode))throw Error('Unsupported missingness mechanism.');
 const missingness={mode:missing.mode,intercept:number(missing.intercept??0,'response intercept',-12,12),abilitySlope:number(missing.abilitySlope??0,'response sensitivity',-8,8)};
 if(missingness.mode!=='mnar-sensitivity'&&missingness.abilitySlope!==0)throw Error('Ability-dependent observation probabilities must be explicitly labeled MNAR sensitivity.');
 if(raw.historyMode!==undefined&&!['filter','static'].includes(raw.historyMode))throw Error('Unsupported historyMode.');
 return {hierarchyScale:number(raw.hierarchyScale??.65,'hierarchyScale',0,3),hierarchyLevels:levels,halfLifeDays,intervalLevel:number(raw.intervalLevel??.9,'intervalLevel',.5,.99),missingness,historyMode:raw.historyMode??'filter'};
}

export function normalizeJointInputs(raw) {
 object(raw,'joint input',['nodes','items','observations','asOf','modelVersion','options','priorProvenance']);
 if(raw.modelVersion!==undefined&&raw.modelVersion!==JOINT_MODEL_VERSION)throw Error('Unknown historical model version; use its recorded result or original implementation.');
 const asOf=number(raw.asOf,'asOf',0,8.64e15),o=options(raw.options);
 const nodes=array(raw.nodes,'nodes',LIMITS.nodes).map(n=>{
  object(n,'node',['id','language','prior']);const p=n.prior??PRIORS;object(p,'node prior',JOINT_MODALITIES);
  return {id:str(n.id,'node ID'),language:n.language==null?null:str(n.language,'language',40),prior:Object.fromEntries(JOINT_MODALITIES.map(m=>[m,number(p[m]??PRIORS[m],'prior probability',.001,.999)]))};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(!nodes.length||new Set(nodes.map(n=>n.id)).size!==nodes.length)throw Error('Nodes must be nonempty and distinct.');
 const nodeMap=new Map(nodes.map(n=>[n.id,n]));
 const items=array(raw.items,'items',LIMITS.items).map(i=>{
  object(i,'item',['id','version','loadings','likelihood','guess','lapse','difficulty','sourceId','familyId','structuredWeight']);
  const loads=array(i.loadings,'item loadings',16).map(l=>{object(l,'loading',['nodeId','modality','weight']);if(!nodeMap.has(l.nodeId))throw Error('Loading references an unknown node.');return {nodeId:l.nodeId,modality:modality(l.modality),weight:number(l.weight??1,'loading weight',.001,10)};});
  if(!loads.length||new Set(loads.map(l=>key(l.nodeId,l.modality))).size!==loads.length)throw Error('Item loadings must be nonempty and distinct.');
  const likelihood=i.likelihood??'conjunctive';if(!['conjunctive','compensatory','structured'].includes(likelihood))throw Error('Unsupported compound likelihood.');
  const guess=number(i.guess??0,'guess',0,.95),lapse=number(i.lapse??.05,'lapse',0,.95);if(guess+lapse>=1)throw Error('Guess plus lapse must be less than one.');
  return {id:str(i.id,'item ID'),version:explicitVersion(i.version,'item version'),loadings:loads,likelihood,guess,lapse,difficulty:number(i.difficulty??0,'item difficulty',-6,6),structuredWeight:number(i.structuredWeight??.8,'structured mixture weight',0,1),sourceId:i.sourceId==null?null:str(i.sourceId,'source ID'),familyId:i.familyId==null?null:str(i.familyId,'family ID')};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(items.map(i=>i.id)).size!==items.length)throw Error('Duplicate item ID.');
 const itemMap=new Map(items.map(i=>[i.id,i])),seen=new Map(),excluded=[],observations=[];
 array(raw.observations,'observations',LIMITS.observations).forEach(r=>{
  object(r,'observation',['id','itemId','itemVersion','at','kind','correct','assistance','scorer','scorers','episodeId','sourceId','dependenceGroup','responsePropensity','contextId','retentionDelayMs','transferred','interpretationVersion']);
  const id=str(r.id,'observation ID'),at=number(r.at,'observation time',0,8.64e15),kind=r.kind??'response';
  if(!['response','lookup','exposure','skip','rehearsal','save'].includes(kind))throw Error('Unsupported observation kind.');
  const itemId=r.itemId==null?null:str(r.itemId,'observation item ID'),itemVersion=r.itemVersion==null?null:explicitVersion(r.itemVersion,'observation item version');
  if(kind==='response'&&(itemId===null||itemVersion===null))throw Error('Responses require an explicit item and version.');
  let correct=r.correct==null?null:r.correct;
  if(correct!==null&&![0,1,true,false].includes(correct))throw Error('Only binary observed scores or null are supported.');
  if(correct!==null)correct=Number(correct);
  if(kind!=='response'&&correct!==null)throw Error('An encounter, lookup, skip, save or rehearsal cannot carry a scored response.');
  const a=r.assistance??{known:false};object(a,'assistance',['known','strength','providedNodeIds']);
  const provided=array(a.providedNodeIds??[],'providedNodeIds',LIMITS.nodes).map(n=>str(n,'provided node ID'));
  if(new Set(provided).size!==provided.length||provided.some(n=>!nodeMap.has(n)))throw Error('Provided nodes must be distinct scoped nodes.');
  const assistance={known:bool(a.known??false,'assistance known'),strength:probability(a.strength??0,'assistance strength'),providedNodeIds:provided};
  if(!assistance.known&&(assistance.strength>0||provided.length))throw Error('Unknown assistance cannot assert known amounts.');
  if(r.scorer&&r.scorers)throw Error('Supply one scorer or one scorer list.');
  const scorers=array(r.scorers??(r.scorer?[{...r.scorer,score:correct}]:[]),'scorers',4).map((s,j)=>{
   object(s,'scorer',['id','version','score','sensitivity','specificity']);
   if(![0,1,true,false].includes(s.score))throw Error('A scorer needs a binary label.');
   return {id:str(s.id??'declared-scorer-'+j,'scorer ID'),version:explicitVersion(s.version??1,'scorer version'),score:Number(s.score),sensitivity:probability(s.sensitivity??1,'scorer sensitivity'),specificity:probability(s.specificity??1,'scorer specificity')};
  });
  if(new Set(scorers.map(s=>s.id)).size!==scorers.length)throw Error('A scorer cannot be counted twice for one response.');
  if(r.scorers?.length&&correct!==null)throw Error('With a rater panel, retain labels and set aggregate correct to null.');
  const row={id,itemId,itemVersion,at,kind,correct,assistance,scorers,episodeId:r.episodeId==null?null:str(r.episodeId,'episode ID'),sourceId:r.sourceId==null?null:str(r.sourceId,'source ID'),dependenceGroup:r.dependenceGroup==null?null:str(r.dependenceGroup,'dependence group'),responsePropensity:r.responsePropensity==null?null:number(r.responsePropensity,'observed-covariate propensity',.001,.999),contextId:r.contextId==null?null:str(r.contextId,'context ID'),retentionDelayMs:r.retentionDelayMs==null?null:number(r.retentionDelayMs,'retention delay',0,8.64e15),transferred:bool(r.transferred??false,'transferred'),interpretationVersion:r.interpretationVersion==null?null:explicitVersion(r.interpretationVersion,'interpretation version')};
  const previous=seen.get(id);if(previous){if(stable(row)!==stable(previous))throw Error('Conflicting contents for the same observation ID.');excluded.push({id,reason:'duplicate-event'});return;}seen.set(id,row);
  if(at>asOf){excluded.push({id,reason:'future-event'});return;}
  if(kind!=='response'){excluded.push({id,reason:'not-performance-evidence',kind});observations.push({...row,admitted:false});return;}
  const item=itemMap.get(itemId);
  if(!item){excluded.push({id,reason:'item-outside-scope'});observations.push({...row,admitted:false});return;}
  if(item.version!==itemVersion){excluded.push({id,reason:'item-version-mismatch'});observations.push({...row,admitted:false});return;}
  if(item.sourceId!==null&&row.sourceId!==null&&item.sourceId!==row.sourceId)throw Error('Observation source does not match its immutable item.');
  if(provided.some(n=>!item.loadings.some(l=>l.nodeId===n)))throw Error('Assistance names a node that is not in the item.');
  if(!assistance.known){excluded.push({id,reason:'unknown-assistance'});observations.push({...row,admitted:false});return;}
  const missing=correct===null&&!scorers.length;
  if(missing&&o.missingness.mode!=='mnar-sensitivity'){excluded.push({id,reason:'missing-outcome-no-score'});observations.push({...row,admitted:false});return;}
  observations.push({...row,admitted:true,missing});
 });
 observations.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 const groups=new Set();for(const r of observations){if(!r.admitted)continue;const item=itemMap.get(r.itemId);const group=r.dependenceGroup??(r.episodeId?stable([r.sourceId??item.sourceId,item.familyId??item.id,r.episodeId]):null);if(group!==null&&groups.has(group)){r.admitted=false;excluded.push({id:r.id,reason:'dependent-repeat',group});}else if(group!==null)groups.add(group);}
 const priorProvenance=raw.priorProvenance==null?'authored weak finite hyperprior; not population-calibrated':str(raw.priorProvenance,'prior provenance',1000);
 return {nodes,items,observations,excluded,asOf,options:o,priorProvenance,modelVersion:JOINT_MODEL_VERSION};
}

function compile(input) {
 const variables=input.nodes.flatMap(n=>JOINT_MODALITIES.map(m=>({nodeId:n.id,modality:m,prior:n.prior[m],key:key(n.id,m)}))),index=new Map(variables.map((v,i)=>[v.key,i]));
 const parent=variables.map((_,i)=>i);function find(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}function union(a,b){parent[find(b)]=find(a);}
 for(const item of input.items){item.variableIds=item.loadings.map(l=>index.get(key(l.nodeId,l.modality)));for(const v of item.variableIds)union(item.variableIds[0],v);}
 const byRoot=new Map();variables.forEach((v,i)=>{const root=find(i);if(!byRoot.has(root))byRoot.set(root,[]);byRoot.get(root).push(i);});
 const components=[...byRoot.values()].map(ids=>({ids,items:input.items.filter(i=>ids.includes(i.variableIds[0])),rows:[],states:2**ids.length}));
 const itemComponent=new Map();components.forEach((c,ci)=>{c.localIndex=new Map(c.ids.map((id,j)=>[id,j]));for(const item of c.items){item.localIds=item.variableIds.map(id=>c.localIndex.get(id));itemComponent.set(item.id,ci);}c.rows=input.observations.filter(r=>r.admitted&&itemComponent.get(r.itemId)===ci);});
 if(components.some(c=>c.ids.length>LIMITS.componentVariables))throw Error('Exact inference component exceeds 16 variables; select an explicit smaller diagnostic scope. No history was omitted.');
 const states=sum(components.map(c=>c.states)),work=sum(components.map(c=>{
  const loadings=Math.max(1,...c.items.map(i=>i.loadings.length));
  // Count temporal tensor transitions, likelihood loading work, prediction
  // work and all possible within-component covariance scans conservatively.
  return c.states*(c.ids.length+c.rows.length*(8+3*loadings+c.ids.length)+c.items.length*(3*loadings+2)+Math.min(192,c.ids.length*(c.ids.length-1)/2))*input.options.hierarchyLevels.length;
 }));
 if(states>LIMITS.states||work>LIMITS.work)throw Error('Exact inference work bound exceeded; select an explicit smaller scope. No approximate posterior or trimmed history was returned.');
 return {variables,index,components,itemComponent,work,states};
}

function idealProbability(item,state,assistance) {
 let conjunction=1,weighted=0,totalWeight=0;
 for(let j=0;j<item.loadings.length;j++){
  const l=item.loadings[j],known=(state>>item.localIds[j])&1;
  const supported=assistance?.providedNodeIds.includes(l.nodeId)?1:assistance?.strength??0;
  const value=known+(1-known)*supported;
  conjunction*=value;weighted+=value*l.weight;totalWeight+=l.weight;
 }
 const compensation=weighted/totalWeight;
 const q=item.likelihood==='conjunctive'?conjunction:item.likelihood==='compensatory'?compensation:item.structuredWeight*conjunction+(1-item.structuredWeight)*compensation;
 // A declared difficulty modifies response availability, with finite edge
 // probabilities. It does not mutate latent capability or invent assessment.
 const adjusted=item.difficulty===0?q:sigmoid(logit(clamp(q,.0001,.9999))-item.difficulty);
 return item.guess+(1-item.guess-item.lapse)*adjusted;
}

function rowLikelihood(item,row,state,o) {
 const p=idealProbability(item,state,row.assistance);
 const meanAbility=sum(item.localIds.map(i=>(state>>i)&1))/item.localIds.length;
 const responseProbability=o.missingness.mode==='mnar-sensitivity'?sigmoid(o.missingness.intercept+o.missingness.abilitySlope*(meanAbility-.5)):(row.responsePropensity??sigmoid(o.missingness.intercept));
 if(row.missing)return 1-responseProbability;
 let likelihood;
 if(row.scorers.length){
  let positive=1,negative=1;
  for(const s of row.scorers){positive*=s.score?s.sensitivity:1-s.sensitivity;negative*=s.score?1-s.specificity:s.specificity;}
  likelihood=p*positive+(1-p)*negative;
 }else likelihood=row.correct?p:1-p;
 return likelihood*(o.missingness.mode==='mnar-sensitivity'?responseProbability:1);
}

function advance(weights,c,conditionalPriors,elapsed,o,variables) {
 if(elapsed<=0||o.historyMode==='static')return;
 for(let j=0;j<c.ids.length;j++){
  const rate=1-Math.exp(-Math.LN2*elapsed/(DAY*o.halfLifeDays[variables[c.ids[j]].modality]));
  if(rate<1e-15)continue;
  const prior=conditionalPriors[j],bit=2**j;
  for(let s=0;s<c.states;s++){if(s&bit)continue;const t=s|bit,w0=weights[s],w1=weights[t];weights[s]=w0*(1-rate*prior)+w1*rate*(1-prior);weights[t]=w1*(1-rate*(1-prior))+w0*rate*prior;}
 }
}

function fitComponent(c,h,input,compiled) {
 const o=input.options,priors=c.ids.map(i=>sigmoid(logit(compiled.variables[i].prior)+o.hierarchyScale*h)),weights=new Float64Array(c.states);
 for(let s=0;s<c.states;s++){let p=1;for(let j=0;j<c.ids.length;j++)p*=(s>>j)&1?priors[j]:1-priors[j];weights[s]=p;}
 let time=c.rows[0]?.at??input.asOf,logEvidence=0;
 const items=new Map(c.items.map(i=>[i.id,i]));
 for(const row of c.rows){advance(weights,c,priors,row.at-time,o,compiled.variables);time=row.at;const item=items.get(row.itemId);let z=0;for(let s=0;s<c.states;s++){weights[s]*=rowLikelihood(item,row,s,o);z+=weights[s];}if(!(z>0))return {weights,logEvidence:-Infinity,means:c.ids.map(()=>0)};logEvidence+=Math.log(z);for(let s=0;s<c.states;s++)weights[s]/=z;}
 advance(weights,c,priors,input.asOf-time,o,compiled.variables);
 const means=c.ids.map((_,j)=>{let p=0;for(let s=0;s<c.states;s++)if((s>>j)&1)p+=weights[s];return p;});
 return {weights,logEvidence,means};
}

function evidenceFor(nodeId,m,input) {
 const items=new Map(input.items.map(i=>[i.id,i]));
 const records=input.observations.filter(r=>items.get(r.itemId)?.loadings.some(l=>l.nodeId===nodeId&&l.modality===m));
 const supported=records.filter(r=>r.kind==='response'&&r.assistance.known&&(r.assistance.strength>0||r.assistance.providedNodeIds.includes(nodeId))&&(r.correct!==null||r.scorers.length));
 const direct=records.filter(r=>r.admitted&&!r.missing&&r.assistance.strength===0&&!r.assistance.providedNodeIds.includes(nodeId));
 const unassisted=direct.filter(r=>r.assistance.providedNodeIds.length===0);
 const successes=unassisted.filter(r=>r.scorers.length?r.scorers.every(s=>s.score===1):r.correct===1);
 return {historicalResponses:records.filter(r=>r.kind==='response'&&(r.correct!==null||r.scorers.length)).length,admittedResponses:records.filter(r=>r.admitted&&!r.missing).length,supportedResponses:supported.length,directUnaidedComponentResponses:direct.length,unassistedResponses:unassisted.length,unassistedSuccesses:successes.length,isolatedUnaidedResponses:unassisted.filter(r=>items.get(r.itemId).loadings.length===1).length,jointUnaidedResponses:unassisted.filter(r=>items.get(r.itemId).loadings.length>1).length,transferChecks:unassisted.filter(r=>r.transferred).length,retentionChecks:unassisted.filter(r=>(r.retentionDelayMs??0)>=DAY).length,lastUnaidedAt:unassisted.at(-1)?.at??null,lastDirectAt:direct.at(-1)?.at??null,independentCertification:false};
}

/** Exact posterior under the stated finite model, not exact human knowledge. */
export function posteriorSnapshot(raw) {
 const input=normalizeJointInputs(raw),compiled=compile(input),levels=input.options.hierarchyLevels;
 const fits=levels.map(level=>compiled.components.map(c=>fitComponent(c,level.value,input,compiled)));
 const logWeights=levels.map((l,hi)=>Math.log(l.weight)+sum(fits[hi].map(f=>f.logEvidence))),peak=Math.max(...logWeights);
 if(!Number.isFinite(peak))throw Error('History has zero probability under every declared hierarchy state.');
 const hyperWeights=normalized(logWeights.map(w=>Math.exp(w-peak))),conditionalMeans=levels.map(()=>new Float64Array(compiled.variables.length));
 const locations=new Map();compiled.components.forEach((c,ci)=>c.ids.forEach((vi,li)=>{locations.set(vi,[ci,li]);for(let hi=0;hi<levels.length;hi++)conditionalMeans[hi][vi]=fits[hi][ci].means[li];}));
 const marginalMeans=compiled.variables.map((_,vi)=>sum(levels.map((_,hi)=>hyperWeights[hi]*conditionalMeans[hi][vi]))),nodeStates=Object.create(null);
 const marginals=compiled.variables.map((v,vi)=>{
  const p=clamp(marginalMeans[vi],0,1),alpha=(1-input.options.intervalLevel)/2,evidence=evidenceFor(v.nodeId,v.modality,input);
  const result={nodeId:v.nodeId,modality:v.modality,mean:p,variance:p*(1-p),credibleInterval:[quantileBinary(p,alpha),quantileBinary(p,1-alpha)],intervalTarget:'binary latent availability, not a continuous success-rate interval',evidence,inferenceStatus:evidence.directUnaidedComponentResponses?'direct-and-shared-evidence':input.observations.some(r=>r.admitted)?'shared-prior-inference-only':'prior-only'};
  if(!nodeStates[v.nodeId])nodeStates[v.nodeId]=Object.create(null);nodeStates[v.nodeId][v.modality]=result;return result;
 });
 const pairKeys=new Set(),pairs=[];function addPair(a,b){if(a===b)return;const ij=[Math.min(a,b),Math.max(a,b)],k=ij.join(':');if(!pairKeys.has(k)&&pairs.length<192){pairKeys.add(k);pairs.push(ij);}}
 for(const node of input.nodes){const ids=JOINT_MODALITIES.map(m=>compiled.index.get(key(node.id,m)));for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)addPair(ids[i],ids[j]);}
 for(const item of input.items)for(let i=0;i<item.variableIds.length;i++)for(let j=i+1;j<item.variableIds.length;j++)addPair(item.variableIds[i],item.variableIds[j]);
 const covariances=pairs.map(([a,b])=>{
  const [ca,ia]=locations.get(a),[cb,ib]=locations.get(b);let joint=0;
  for(let hi=0;hi<levels.length;hi++){let p=0;if(ca===cb){const weights=fits[hi][ca].weights;for(let s=0;s<weights.length;s++)if(((s>>ia)&1)&&((s>>ib)&1))p+=weights[s];}else p=conditionalMeans[hi][a]*conditionalMeans[hi][b];joint+=hyperWeights[hi]*p;}
  return {left:{nodeId:compiled.variables[a].nodeId,modality:compiled.variables[a].modality},right:{nodeId:compiled.variables[b].nodeId,modality:compiled.variables[b].modality},jointAvailability:joint,covariance:joint-marginalMeans[a]*marginalMeans[b]};
 });
 const predictions=input.items.map(item=>{
  const ci=compiled.itemComponent.get(item.id);let mean=0,second=0;
  for(let hi=0;hi<levels.length;hi++){const weights=fits[hi][ci].weights;for(let s=0;s<weights.length;s++){const p=idealProbability(item,s,null),w=hyperWeights[hi]*weights[s];mean+=w*p;second+=w*p*p;}}
  const independentIdeal=item.variableIds.reduce((p,vi)=>p*marginalMeans[vi],1);
  return {itemId:item.id,itemVersion:item.version,unaidedSuccessProbability:mean,epistemicVariance:Math.max(0,second-mean*mean),likelihood:item.likelihood,factorizedConjunction:item.guess+(1-item.guess-item.lapse)*independentIdeal};
 });
 const admitted=input.observations.filter(r=>r.admitted),warnings=[];
 const nonIdentifiability=[];
 for(const [a,b]of pairs){const va=compiled.variables[a],vb=compiled.variables[b];if(va.modality!==vb.modality)continue;const signature=vi=>admitted.map(r=>{const item=input.items.find(i=>i.id===r.itemId),j=item.variableIds.indexOf(vi);return j<0?null:[item.likelihood,item.loadings[j].weight,r.assistance.providedNodeIds.includes(compiled.variables[vi].nodeId)];});if(admitted.length&&stable(signature(a))===stable(signature(b))&&signature(a).some(x=>x!==null))nonIdentifiability.push({nodes:[va.nodeId,vb.nodeId],modality:va.modality,reason:'same-observed-loading-and-support-signature',safeDiagnostic:'Offer a voluntary single-component check with known support and a reviewed rubric.'});}
 if(nonIdentifiability.length)warnings.push('Compound responses do not identify which co-loaded component accounts for success or failure.');
 if(input.options.missingness.mode==='mnar-sensitivity')warnings.push('MNAR parameters are stipulated sensitivity assumptions; missingness is not a scored achievement.');
 if(admitted.some(r=>r.scorers.length>1))warnings.push('Panel labels share one latent response; rater errors are conditionally independent under the declared confusion matrices.');
 if(admitted.some(r=>r.sourceId===null))warnings.push('Some observations lack source identity; source dependence cannot be fully audited.');
 const directAncient=admitted.some(r=>input.asOf-r.at>365*DAY);if(directAncient)warnings.push('Historical achievements are preserved; present availability is recalibrated under authored half-lives.');
 return {schemaVersion:1,modelVersion:JOINT_MODEL_VERSION,asOf:input.asOf,inputFingerprint:fingerprint(raw),priorProvenance:input.priorProvenance,exactUnderDeclaredFiniteModel:true,calibratedOnHumans:false,independentCertification:false,marginals,nodeStates,predictions,covariances,hierarchy:{scale:input.options.hierarchyScale,levels:levels.map((l,i)=>({...l,posteriorWeight:hyperWeights[i]})),interpretation:'Finite shared learner effect; no unauthorized cross-learner data or automatic empirical population fit.'},nonIdentifiability,warnings,trace:{admittedObservationIds:admitted.map(r=>r.id),excluded:input.excluded,scorerDisagreements:admitted.filter(r=>r.scorers.length>1&&new Set(r.scorers.map(s=>s.score)).size>1).map(r=>r.id),components:compiled.components.map(c=>({variables:c.ids.map(i=>compiled.variables[i].key),states:c.states})),enumeratedStatesPerHierarchy:compiled.states,estimatedWork:compiled.work,limits:LIMITS,dynamics:{kind:input.options.historyMode==='static'?'none':'independent-reset-to-conditional-prior',halfLifeDays:input.options.halfLifeDays,learningTransitionApplied:false},missingness:input.options.missingness,originalObservationsModified:false},assumptions:['Binary latent capabilities and finite shared learner effects are model assumptions, not identified psychological stages.','Only explicit loading/support/scorer models share evidence. A shared-prior update is labeled separately from direct unaided evidence.','Declared dependence groups admit only their first eligible response; unspecified residual dependence remains a limitation.','Forgetting means reversion toward conditional prior availability; it is not a fitted retention curve.','Prediction and posterior uncertainty do not establish the causal benefit of any intervention.']};
}

/** An independently enumerable two-profile counterexample from the Nov19 paper. */
export function rootPatternIdentifiability({rootCorrect=0,rootIncorrect=0,patternCorrect=0,patternIncorrect=0,guess=.05,lapse=.05}={}) {
 for(const n of [rootCorrect,rootIncorrect,patternCorrect,patternIncorrect])if(!Number.isSafeInteger(n)||n<0||n>100)throw Error('Diagnostic counts must be bounded nonnegative integers.');
 probability(guess,'guess');probability(lapse,'lapse');if(guess+lapse>=1)throw Error('Guess plus lapse must be less than one.');
 const states=[{root:.4,pattern:.9},{root:.9,pattern:.4}],logWeights=states.map(s=>{const r=guess+(1-guess-lapse)*s.root,p=guess+(1-guess-lapse)*s.pattern;return Math.log(.5)+rootCorrect*Math.log(r)+rootIncorrect*Math.log1p(-r)+patternCorrect*Math.log(p)+patternIncorrect*Math.log1p(-p);}),peak=Math.max(...logWeights),posterior=normalized(logWeights.map(x=>Math.exp(x-peak)));
 const value=(s,a)=>.25*(1-s[a])*s[a==='root'?'pattern':'root']-.005;
 const actions=['root','pattern'].map(a=>({action:a,expectedNet:sum(states.map((s,i)=>posterior[i]*value(s,a)))}));
 return {states,ordinarySuccess:states.map(s=>s.root*s.pattern),posterior,actions,selected:actions.reduce((a,b)=>a.expectedNet>=b.expectedNet?a:b).action,perfectTypeInformationValue:.13,mixedPriorValue:.0675,initialRegret:.0625,assumptions:'Synthetic pure non-teaching probes; independently stipulated guessing/lapse and lesson effects.'};
}
