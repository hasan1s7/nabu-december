// An observation envelope. Decisions and skill criteria belong to the existing word-card engine.
import {createIncidenceIndex} from '../kernel.mjs';
import {offerAt} from './engine.mjs';
import {historyFor} from './histories.mjs';
import {GRAPH_ROUTES, OCCURRENCES, PROMPTS, SOURCES, resolveOccurrence} from './content.mjs';
import {passage, anchor as lookupAnchor, prior} from '../reading-help/lookup.mjs';

export const schema='nabu.trace/1';
export const defaults=Object.freeze({goal:'friday',priorRecall:'present',help:'none',answer:'submit',weather:'known',bridge:'visible'});
export const inputs={
 goal:['friday','reading'],priorRecall:['present','absent'],help:['none','before'],answer:['submit','skip'],
 weather:['known','unknown'],bridge:['visible','hidden']
};
export function scenario(value={}){
 const config={...defaults,...value};
 for(const [k,v] of Object.entries(config))if(!inputs[k]?.includes(v))throw Error('Unknown scenario setting');
 return Object.freeze(config);
}
export function fork(base,key,value){return scenario({...base,[key]:value});}
export function seed(config){
 return historyFor('retrieval').filter(e=>config.priorRecall==='present'||e.promptId!=='es-recall');
}
export function policy(config,events,at){
 const r=offerAt({events:[...seed(config),...events],learnerId:'retrieval',goal:config.goal,occurrenceId:'es-storm',at});
 return {id:r.policy,action:r.action,prompt:r.promptId,reason:r.reason,evidence:[...r.evidenceIds],criteria:{...r.criteria}};
}
export function pinFor(id){
 const ref=id==='wind-eases'?{contentId:passage.id,version:passage.version,annotationId:id}:OCCURRENCES[id].ref;
 const hit=resolveOccurrence(ref,id==='wind-eases'?[passage]:SOURCES);
 if(hit.status!=='located')throw Error('Original source unavailable');
 const text=hit.source.segments.find(s=>s.id===hit.segmentId).text;
 return {ref:{...ref},segment:hit.segmentId,range:hit.scalar,units:'Unicode scalar',text};
}
export function verifyPin(pin,editions){
 const result=resolveOccurrence(pin.ref,editions??(pin.ref.annotationId==='wind-eases'?[passage]:SOURCES));
 if(result.status!=='located')return false;
 return result.segmentId===pin.segment && result.scalar.every((n,i)=>n===pin.range[i]) &&
  result.source.segments.find(s=>s.id===pin.segment)?.text===pin.text;
}
export function editedEdition(){
 const source=structuredClone(SOURCES.find(s=>s.id==='es/refugio'&&s.version===1));
 source.version=3;
 const segment=source.segments.find(s=>s.id==='storm');
 segment.text=segment.text.replace('la última manta','la gruesa manta');
 const ann=source.annotations.find(a=>a.id==='es-storm');
 ann.prefix=Array.from(segment.text).slice(0,ann.start).join('');
 return source;
}
// Index the author's existing edges in the same incidence kernel as the Vocabulary Map.
// Removing an edge creates another local graph version. The policy reads learner receipts.
const graphs=new Map();
function indexedGraph(setting){
 if(graphs.has(setting))return graphs.get(setting);
 const declarations=GRAPH_ROUTES.es;
 const labels=new Map(declarations.flatMap(e=>[[e.fromId,e.from],[e.toId,e.to]]));
 const factors=declarations.filter(e=>setting==='visible'||e.kind!=='exemplified_by').map(e=>({
  id:'route/'+e.kind,type:e.kind,semantics:'association',status:'authored-unreviewed',fixtureOnly:true,
  members:[{role:'from',nodeId:e.fromId},{role:'to',nodeId:e.toId}],provenanceRefs:['storm-route']
 }));
 const graph=createIncidenceIndex({schemaVersion:1,id:'word-card/es',version:'v1/'+setting,
  sources:[{sourceId:'storm-route',lineageId:'es/refugio',locator:'word-card/content.mjs#GRAPH_ROUTES.es',kind:'authored'}],
  nodes:[...labels].map(([id,text])=>({id,text,type:'linguistic',language:'es'})),factors});
 graphs.set(setting,graph);return graph;
}
export function neighborhood(pin,config){
 const id=pin.ref.annotationId;
 const query=indexedGraph(config.bridge).queryNeighborhood({seedIds:[id],relationTypes:GRAPH_ROUTES.es.map(e=>e.kind),
  maxDepth:id==='es-storm'?2:1,includeFixtures:true});
 const found=new Set(query.answers.flatMap(a=>a.witness.factorIds));
 return GRAPH_ROUTES.es.filter(e=>found.has('route/'+e.kind));
}
export function moveInfo(move,state){
 if(move==='Listen')return ['Proposed','Spoken · receptive. This fixture has no audio stimulus or listening prompt. Recognition through listening is unobserved.'];
 if(move==='Speak')return ['Proposed','Spoken · productive. Speaking needs a spoken prompt, a recorded attempt and a reviewed scoring rule.'];
 if(move==='Read')return ['Available','Written · receptive. The reader can request the paired who/when interpretation check. It records separate recognition evidence. This is a manual probe.'];
 const p=state.prompt&&PROMPTS[state.prompt];
 return p?[p.skill==='retrieve'?'Recall offered':'Production offered',p.question+' '+state.reason]:
 ['No writing offer',state.reason];
}
export function receipt(e){
 return {id:e.id,kind:e.kind,span:e.occurrenceId,prompt:e.promptId,at:e.at,shown:e.shownAt,help:e.helpAt,
  status:e.status,skill:e.prompt?.skill??null,priorExposures:e.priorExposures,
  source:e.anchor.ref,range:[e.anchor.start,e.anchor.end],segment:e.anchor.segmentId,
  responseClass:e.kind==='answer'?(e.response===PROMPTS[e.promptId]?.key?'authored-key':'withheld'):e.kind==='skip'?'unobserved':null,
  offered:e.offer?{action:e.offer.action,prompt:e.offer.promptId,evidence:e.offer.evidenceIds,at:e.offer.observedThrough}:null,
  origin:e.origin??null,offerId:e.offerReceiptId??null};
}
export const weatherLookup={anchor:lookupAnchor('wind-eases'),prior};
export function compare(left,right){
 const difference=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
 const pair=(i,which)=>({step:left[i].step,left:left[i][which],right:right[i][which]});
 let observation=null,decision=null,display=null;
 for(let i=0;i<left.length&&i<right.length;i++){
  if(left[i].step!==right[i].step)throw Error('Tape mismatch');
  if(!observation&&difference([left[i].writes,left[i].before.criteria,left[i].edges,left[i].lookupEvidence], [right[i].writes,right[i].before.criteria,right[i].edges,right[i].lookupEvidence]))observation=pair(i,'writes');
  if(!decision&&difference([left[i].after.action,left[i].after.prompt],[right[i].after.action,right[i].after.prompt]))decision=pair(i,'after');
  if(!display&&difference(left[i].display,right[i].display))display=pair(i,'display');
 }
 return {observation,decision,display};
}
export function envelope(build,config,rows){
 return {schema,mode:'synthetic-local',build,policy:'word-card/v1',fixture:'es/storm-control-v1',
   initial:scenario(config),clock:'fixed-step UTC milliseconds',events:rows.map(r=>({
     step:r.step,handler:r.handler,source:r.pin.ref,segment:r.pin.segment,range:r.pin.range,units:r.pin.units,
     executed:r.executed,writes:r.writes,before:r.before,after:r.after,display:r.display,edges:r.edges,lookupEvidence:r.lookupEvidence
   }))};
}

export function readRecipe(bundle,build){
 if(bundle?.schema!==schema||bundle.mode!=='synthetic-local'||bundle.build!==build||
   bundle.fixture!=='es/storm-control-v1'||bundle.policy!=='word-card/v1'||!Array.isArray(bundle.events)||
   bundle.events.length>13)throw Error('Trace requires its original build, schema and synthetic fixture.');
 return scenario(bundle.initial);
}
