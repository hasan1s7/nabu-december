/**
 * Versioned linguistic claims over immutable source occurrences. This layer uses
 * the existing incidence kernel for indexing; a graph edge never updates a
 * learner. Authored analyses below are bounded, unreviewed research fixtures.
 */
import {LANGUAGES, isLanguage} from './nabu-core.js';
import {createIncidenceIndex} from './nabu-graph-kernel.js';

export const RESEARCH_GRAPH_VERSION = 'research-language-graph-v1';
export const RESEARCH_NODE_TYPES = Object.freeze([
  'source', 'source_revision', 'span', 'occurrence', 'orthographic_form',
  'tokenization_hypothesis', 'lemma', 'sense', 'root', 'pattern', 'affix',
  'morphological_feature', 'construction', 'syntactic_hypothesis',
  'semantic_relation', 'pronunciation', 'gloss', 'exercise', 'goal',
  'learner_ability', 'observation', 'intervention',
]);
export const RESEARCH_ITEM_FAMILIES = Object.freeze([
  'supported-interpretation', 'unassisted-recognition', 'contextual-retrieval',
  'varied-production', 'construction-substitution', 'cross-context-transfer',
  'delayed-check',
]);
const STATUS = new Set(['authored-unreviewed', 'reviewed', 'unknown', 'unscored', 'user-supplied']);
const MODALITIES = new Set(['recognition', 'recall', 'production']);
const EVIDENCE_TYPES = new Set(['learner_ability', 'observation', 'intervention']);
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const copy = o => structuredClone(o);
function freeze(o) { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; }
function plain(o) { return !!o && typeof o === 'object' && !Array.isArray(o) && [Object.prototype, null].includes(Object.getPrototypeOf(o)); }
function fields(o, allowed, name) {
  if (!plain(o) || Object.keys(o).some(k => FORBIDDEN.has(k) || !allowed.includes(k))) throw Error(`${name}: unknown field or non-plain object.`);
  return o;
}
function str(v, name, max=512, empty=false) {
  if (typeof v !== 'string' || (!empty && !v.trim()) || v.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v)) throw Error(`${name}: expected bounded text.`);
  for (let i=0; i<v.length; i++) {
    const c=v.charCodeAt(i);
    if (c>=0xd800 && c<=0xdbff) { const d=v.charCodeAt(++i); if (!(d>=0xdc00 && d<=0xdfff)) throw Error(`${name}: unpaired UTF-16 surrogate.`); }
    else if (c>=0xdc00 && c<=0xdfff) throw Error(`${name}: unpaired UTF-16 surrogate.`);
  }
  return v;
}
function number(v, name, lo, hi) { if (typeof v!=='number' || !Number.isFinite(v) || v<lo || v>hi) throw Error(`${name}: outside numeric bound.`); return v; }
function integer(v, name, lo, hi) { number(v,name,lo,hi); if (!Number.isSafeInteger(v)) throw Error(`${name}: expected integer.`); return v; }
function list(v, name, max=128) { if (!Array.isArray(v) || v.length>max) throw Error(`${name}: expected bounded array.`); return v; }
function distinct(v, name, max=128) { list(v,name,max); const out=v.map(x=>str(x,name)); if (new Set(out).size!==out.length) throw Error(`${name}: duplicates.`); return out; }
function json(v, depth=0, seen=new Set()) {
  if (depth>16) throw Error('Metadata nesting exceeds the work bound.');
  if (v===null || typeof v==='boolean' || typeof v==='string') return;
  if (typeof v==='number' && Number.isFinite(v)) return;
  if ((!Array.isArray(v) && !plain(v)) || seen.has(v)) throw Error('Only acyclic finite JSON is supported.');
  if (Object.keys(v).some(k=>FORBIDDEN.has(k))) throw Error('Unsafe metadata key.');
  seen.add(v); Object.values(v).forEach(x=>json(x,depth+1,seen)); seen.delete(v);
}
function canonical(v) { if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']'; if (plain(v)) return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'; return JSON.stringify(v); }
function boundedInput(v) { json(v); if (canonical(v).length>1_000_000) throw Error('Graph input exceeds the work bound.'); }
function provenance(v, fallback=null) {
  const p=v??fallback;
  fields(p,['source','version','method','status','annotator','license','note'],'Provenance');
  if (!STATUS.has(p.status)) throw Error('Provenance review status is required.');
  const out={source:str(p.source,'Provenance source',1000),version:str(p.version,'Provenance version',200),method:str(p.method,'Provenance method',200),status:p.status};
  for (const k of ['annotator','license','note']) if (own(p,k)) out[k]=str(p[k],`Provenance ${k}`,2000,true);
  return out;
}
function boundary(text, offset) { return offset===0 || offset===text.length || !(text.charCodeAt(offset)>=0xdc00 && text.charCodeAt(offset)<=0xdfff && text.charCodeAt(offset-1)>=0xd800 && text.charCodeAt(offset-1)<=0xdbff); }
function span(v, text, name='Span') {
  fields(v,['start','end'],name);
  const start=integer(v.start,name+' start',0,text.length),end=integer(v.end,name+' end',start+1,text.length);
  if (!boundary(text,start) || !boundary(text,end)) throw Error(name+': offsets split a UTF-16 surrogate pair.');
  return {start,end};
}
function sourceFor(raw) {
  fields(raw,['id','revision','language','text','kind','variety','segments','provenance','title'],'Source');
  if (typeof raw.revision!=='string' && !(Number.isSafeInteger(raw.revision)&&raw.revision>0)) throw Error('Source revision must be an explicit string or positive integer.');
  const id=str(raw.id,'Source ID',240),revision=str(String(raw.revision),'Source revision',160),language=raw.language,text=str(raw.text,'Source text',100_000);
  if (!isLanguage(language)) throw Error('Source language is outside the current registry.');
  const kind=raw.kind??'text'; if (!['text','article','message','poem','song','audio','video','transcript'].includes(kind)) throw Error('Unsupported source kind.');
  const p=provenance(raw.provenance,{source:id,version:revision,method:'supplied-source',status:'user-supplied',note:'Source rights, language variety and factual accuracy are not established by this annotation service.'});
  const segments=list(raw.segments??[],'Segments',256).map(s=>{
    fields(s,['id','start','end','startMs','endMs','timingStatus'],'Segment');
    const x={id:str(s.id,'Segment ID',240),...span({start:s.start,end:s.end},text,'Segment')};
    const hasStart=own(s,'startMs'),hasEnd=own(s,'endMs');
    if (hasStart!==hasEnd) throw Error('A segment needs both supplied time endpoints.');
    if (hasStart) { x.startMs=integer(s.startMs,'Segment time',0,86_400_000); x.endMs=integer(s.endMs,'Segment time',x.startMs+1,86_400_000); if (!['supplied','estimated'].includes(s.timingStatus)) throw Error('Timed segments require timingStatus.'); x.timingStatus=s.timingStatus; }
    else if (own(s,'timingStatus')) throw Error('Untimed segments cannot assert timing status.');
    return x;
  });
  if (new Set(segments.map(s=>s.id)).size!==segments.length) throw Error('Duplicate segment identity.');
  return {id,revision,language,text,kind,variety:raw.variety==null?null:str(raw.variety,'Variety',120),title:raw.title==null?null:str(raw.title,'Title',300),segments,provenance:p};
}
const fixtureProvenance = () => ({source:'nabu-authored-research-examples',version:'2026-11-20.1',method:'explicit-authored-fixture',status:'authored-unreviewed',annotator:'AI-assisted research draft',note:'Bounded examples; no independent language or assessment review. Probabilities are declared sensitivity assumptions, not calibrated parser outputs.'});
function node(id,type,label,language,p,confidence=null,extra={}) {
  return {id,type,label,text:label,language,version:1,provenance:copy(p),confidence,claimKind:EVIDENCE_TYPES.has(type)?'learner-record-reference':'linguistic-annotation',...extra};
}
const KEY_TEXT = Object.freeze({
  en:'I read and I write.', ar:'كاتب', 'zh-CN':'我读书，也写字。', fr:"Je comprends et j'aime",
  ru:'Я читаю и пишу.', es:'Leo y escribo.', de:'Ich lese und schreibe.', it:'Leggo e scrivo.',
  ja:'私は本を読み、字を書きます。', ko:'나는 책을 읽고 글을 쓴다.', pt:'Eu leio e escrevo.', tr:'Okurum ve yazarım.',
});
/** Registry-wide source fixtures, not a claim of equal linguistic assessment. */
export function researchExamples() {
  return LANGUAGES.map(([language])=>({id:'research-example-'+language,language,text:KEY_TEXT[language]??null,kind:'text',revision:'1',variety:language==='zh-CN'?'Mandarin (authored draft)':null,provenance:fixtureProvenance()}));
}
function loading(ids,modality) { return ids.map(nodeId=>({nodeId,modality,weight:1})); }
function makeItem(key,family,ids,modality,prompt,scoring,{seconds=25,source,providedNodeIds=[],prerequisites=[],dependenceGroup=null,contextKey='original',delayMs=0}={}) {
  return {
    id:source.id+'@'+source.revision+':'+key,version:1,language:source.language,sourceId:source.id,sourceRevision:source.revision,
    family,familyId:family,loadings:loading(ids,modality),likelihood:'conjunctive',guess:scoring.method==='choice'?1/scoring.choices.length:0,lapse:.05,difficulty:0,
    durationSeconds:seconds,prompt,scoring:{...scoring,rubricVersion:'research-authored-rubric-v1'},
    reviewStatus:scoring.method==='none'?'unscored':'authored-unreviewed',provenance:fixtureProvenance(),
    providedNodeIds,prerequisites,dependenceGroup:dependenceGroup??source.id+':'+family,contextKey,delayMs,
    claim:'Conditional task evidence under a provisional response model; never certification of every constituent.',
  };
}
function fixture(source) {
  const {language,text}=source,p=fixtureProvenance();
  if(language==='zh-CN'&&source.variety!==null&&!/^mandarin(?: \(authored draft\))?$/i.test(source.variety))return null;
  let specs,parts,alternatives=[],items=[];
  if (language==='fr' && text==="Je comprends et j'aime") {
    specs=[['fr:lemma:comprendre','lemma','comprendre'],['fr:lemma:aimer','lemma','aimer'],['fr:feature:subject-verb-agreement','morphological_feature','person–number subject–verb agreement'],['fr:construction:et-coordination','construction','coordination with et'],['fr:sense:comprehension-and-affection','sense','understanding and affection in this sentence']];
    parts=[['comprends',[specs[0][0],specs[2][0]]],["j'aime",[specs[1][0],specs[2][0]]],['et',[specs[3][0]]]];
    const ids=specs.map(s=>s[0]),choice={method:'choice',choices:[{id:'a',text:'Je comprends, et je ressens de l’affection.'},{id:'b',text:'Je ne comprends pas et je déteste.'}],expected:'a',assessedProperty:'contextual-interpretation'};
    items=[
      makeItem('supported','supported-interpretation',ids,'recognition','Use the supplied gloss “I understand and I love/like” to select the interpretation.',choice,{source,seconds:20,providedNodeIds:[ids[4]],dependenceGroup:'fr:interpretation'}),
      makeItem('recognition','unassisted-recognition',ids,'recognition','Select the interpretation of the source sentence without opening help.',choice,{source,seconds:20,dependenceGroup:'fr:interpretation'}),
      makeItem('retrieve','contextual-retrieval',ids.slice(0,3),'recall',"Complete: Je ___ et j'___. Write both verbs separated by a semicolon.",{method:'exact',expected:'comprends;aime',assessedProperty:'fixed-context-verbal-recall'},{source,seconds:30}),
      makeItem('substitute','construction-substitution',ids.slice(0,4),'production','Change the subject to nous: Je comprends et j’aime.',{method:'exact',expected:'Nous comprenons et nous aimons.',assessedProperty:'bounded-substitution'},{source,seconds:40,contextKey:'nous-variation'}),
      makeItem('vary','varied-production',[ids[0],ids[2]],'production','Write “we understand” using comprendre.',{method:'exact',expected:'Nous comprenons.',assessedProperty:'bounded-inflection'},{source,seconds:30,contextKey:'nous-variation',dependenceGroup:'fr:nous-variation'}),
      makeItem('transfer','cross-context-transfer',[ids[0],ids[3]],'recall','In “Tu comprends et tu réponds”, identify the understanding verb and joining word, separated by a semicolon.',{method:'exact',expected:'comprends;et',assessedProperty:'authored-context-transfer'},{source,seconds:35,contextKey:'new-sentence'}),
      makeItem('delay','delayed-check',ids.slice(0,3),'recall','Recall the two first-person verbs from the earlier sentence, separated by a semicolon.',{method:'exact',expected:'comprends;aime',assessedProperty:'delayed-fixed-context-recall'},{source,seconds:25,delayMs:86_400_000}),
    ];
  } else if (language==='ar' && text==='كاتب') {
    specs=[['ar:root:k-t-b','root','ك ت ب'],['ar:pattern:CaaCiC','pattern','فاعل (CāCiC)'],['ar:feature:singular-gender-marking','morphological_feature','singular gender marking'],['ar:sense:writer-context','sense','writer / person writing (context unresolved)'],['ar:sense:profession-context','sense','lexicalized writer / clerk profession (context unresolved)']];
    parts=[['كاتب',specs.slice(0,4).map(s=>s[0])]];
    alternatives=[{key:'active-participle',ids:specs.slice(0,4).map(s=>s[0]),probability:.5,note:'Active-participle interpretation; sentence context is absent.'},{key:'profession',ids:[specs[0][0],specs[2][0],specs[4][0]],probability:.5,note:'Lexicalized profession reading; pattern knowledge need not be the route used.'}];
    const ids=specs.slice(0,4).map(s=>s[0]);
    items=[
      makeItem('supported','supported-interpretation',ids,'recognition','Given the explanation “a person who writes”, select a matching description.',{method:'choice',choices:[{id:'a',text:'مَن يكتب'},{id:'b',text:'مَن يقرأ'}],expected:'a',assessedProperty:'supported-form-interpretation'},{source,seconds:20,providedNodeIds:[ids[3]],dependenceGroup:'ar:surface-response'}),
      makeItem('surface','unassisted-recognition',ids,'recognition','Choose the description associated with كاتب.',{method:'choice',choices:[{id:'a',text:'مَن يكتب'},{id:'b',text:'مَن يقرأ'}],expected:'a',assessedProperty:'bounded-form-interpretation'},{source,seconds:20,dependenceGroup:'ar:surface-response'}),
      makeItem('root-probe','unassisted-recognition',[ids[0]],'recognition','With the grammatical structure supplied, identify the semantic family associated with ك ت ب.',{method:'choice',choices:[{id:'writing',text:'كتابة'},{id:'reading',text:'قراءة'}],expected:'writing',assessedProperty:'root-diagnostic-under-supplied-structure'},{source,seconds:20,dependenceGroup:'ar:root-probe'}),
      makeItem('pattern-probe','unassisted-recognition',[ids[1]],'recognition','The lexical meaning is supplied. In this authored pattern comparison, فاعل denotes which role?',{method:'choice',choices:[{id:'agent',text:'الشخص الذي يفعل'},{id:'patient',text:'الشيء الذي وقع عليه الفعل'}],expected:'agent',assessedProperty:'pattern-diagnostic-under-supplied-root'},{source,seconds:20,dependenceGroup:'ar:pattern-probe'}),
      makeItem('retrieve','contextual-retrieval',[ids[0],ids[1]],'recall','Recall the given unvocalized form for a person who writes.',{method:'exact',expected:'كاتب',assessedProperty:'bounded-surface-recall'},{source,seconds:25}),
      makeItem('vary','varied-production',[ids[1],ids[2]],'production','Give the feminine singular of كاتب (unvocalized).',{method:'exact',expected:'كاتبة',assessedProperty:'bounded-inflection'},{source,seconds:30,contextKey:'feminine-variation'}),
      makeItem('substitute','construction-substitution',[ids[1]],'production','Use the supplied root ع ل م with the active-participle pattern فاعل; give the unvocalized form.',{method:'exact',expected:'عالم',assessedProperty:'authored-pattern-substitution'},{source,seconds:35,contextKey:'different-root'}),
      makeItem('transfer','cross-context-transfer',[ids[0]],'recognition','In the new form مكتوب, which supplied semantic family is shared with كاتب?',{method:'choice',choices:[{id:'writing',text:'كتابة'},{id:'reading',text:'قراءة'}],expected:'writing',assessedProperty:'authored-cross-form-recognition'},{source,seconds:25,contextKey:'passive-variation'}),
      makeItem('delay','delayed-check',[ids[0],ids[1]],'recall','Without looking up the earlier source, recall its unvocalized writer form.',{method:'exact',expected:'كاتب',assessedProperty:'delayed-surface-recall'},{source,seconds:25,delayMs:86_400_000}),
    ];
  } else if (language==='zh-CN' && text==='我读书，也写字。') {
    specs=[['zh:lemma:read','lemma','读'],['zh:lemma:write','lemma','写'],['zh:construction:also','construction','也: additive relation'],['zh:construction:verb-object','construction','verb before object in these two clauses']];
    parts=[['读书',[specs[0][0],specs[3][0]]],['写字',[specs[1][0],specs[3][0]]],['也',[specs[2][0]]]];
    const ids=specs.map(s=>s[0]),choice={method:'choice',choices:[{id:'both',text:'读书，也写字。'},{id:'only',text:'只读书，不写字。'}],expected:'both',assessedProperty:'authored-additive-interpretation'};
    items=[
      makeItem('supported','supported-interpretation',ids,'recognition','The supplied gloss says “I read and also write.” Choose the matching interpretation.',choice,{source,seconds:20,providedNodeIds:[ids[2]],dependenceGroup:'zh:interpretation'}),
      makeItem('recognition','unassisted-recognition',ids,'recognition','Choose the interpretation of 我读书，也写字。',choice,{source,seconds:20,dependenceGroup:'zh:interpretation'}),
      makeItem('retrieve','contextual-retrieval',ids.slice(0,2),'recall','Complete 我__书，也__字。 Give both verbs separated by a semicolon.',{method:'exact',expected:'读;写',assessedProperty:'bounded-contextual-verbal-recall'},{source,seconds:25}),
      makeItem('vary','varied-production',[ids[2],ids[3]],'production','Given 她 / 也 / 读 / 书, write the sentence “She also reads books.”',{method:'exact',expected:'她也读书。',assessedProperty:'bounded-word-order-production'},{source,seconds:35,contextKey:'new-subject'}),
      makeItem('substitute','construction-substitution',[ids[1],ids[3]],'production','Replace 我 with 他 in 我写字。',{method:'exact',expected:'他写字。',assessedProperty:'bounded-substitution'},{source,seconds:25,contextKey:'new-subject',dependenceGroup:'zh:new-subject'}),
      makeItem('transfer','cross-context-transfer',[ids[2]],'recognition','In 她也听音乐, which supplied interpretation does 也 add?',{method:'choice',choices:[{id:'also',text:'also'},{id:'never',text:'never'}],expected:'also',assessedProperty:'authored-context-transfer'},{source,seconds:25,contextKey:'music-sentence'}),
      makeItem('delay','delayed-check',ids.slice(0,2),'recall','Recall the two verbs from the earlier source, separated by a semicolon.',{method:'exact',expected:'读;写',assessedProperty:'delayed-contextual-recall'},{source,seconds:25,delayMs:86_400_000}),
    ];
  } else return null;
  return {nodes:specs.map(s=>node(...s,language,p,null)),parts,alternatives,items,provenance:p};
}

function validateNode(raw,language) {
  fields(raw,['id','type','label','text','language','version','provenance','confidence','claimKind','features'],'Node');
  const id=str(raw.id,'Node ID'),type=raw.type;
  if (!RESEARCH_NODE_TYPES.includes(type)) throw Error('Unknown typed graph entity.');
  if (raw.language!==language) throw Error('Cross-language claims require a separately authorized explicit alignment graph.');
  const label=str(raw.label,'Node label',['source','source_revision','span','occurrence'].includes(type)?100_000:4000),confidence=raw.confidence==null?null:number(raw.confidence,'Node confidence',0,1);
  if (raw.text!==undefined && raw.text!==label) throw Error('Node text must match its label.');
  const result=node(id,type,label,language,provenance(raw.provenance),confidence,{version:integer(raw.version,'Node version',1,1_000_000)});
  if (raw.claimKind!==undefined && raw.claimKind!==result.claimKind) throw Error('Linguistic claims and learner records must remain distinct.');
  if (raw.features!==undefined) { if (!plain(raw.features)) throw Error('Node features need a plain JSON object.'); result.features=copy(raw.features); }
  return result;
}
function analysisFor(raw,source,nodeIds) {
  fields(raw,['id','version','span','nodeIds','allOf','anyOf','confidence','probability','provenance','note'],'Analysis');
  const target=span(raw.span,source.text),ids=distinct(raw.nodeIds,'Analysis nodes',32);
  if (!ids.length || ids.some(id=>!nodeIds.has(id))) throw Error('Analysis references an absent node.');
  const allOf=distinct(raw.allOf??ids,'Conjunctive inputs',32),anyOf=list(raw.anyOf??[],'Alternative inputs',16).map(a=>distinct(a,'Alternative branch',32));
  if (anyOf.some(a=>!a.length) || [...allOf,...anyOf.flat()].some(id=>!ids.includes(id))) throw Error('Requirement alternatives must reference declared analysis nodes.');
  return {id:str(raw.id,'Analysis ID'),version:integer(raw.version,'Analysis version',1,1_000_000),span:target,nodeIds:ids,allOf,anyOf,confidence:raw.confidence==null?null:number(raw.confidence,'Analysis confidence',0,1),probability:raw.probability==null?null:number(raw.probability,'Analysis probability',0,1),provenance:provenance(raw.provenance),note:raw.note==null?null:str(raw.note,'Analysis note',2000,true)};
}
function mappingFor(raw,source) {
  fields(raw,['from','to','status','provenance'],'Revision mapping');
  fields(raw.from,['sourceId','revision','start','end','text'],'Historical span');
  const from={sourceId:str(raw.from.sourceId,'Historical source ID',240),revision:str(String(raw.from.revision??''),'Historical revision',160),start:integer(raw.from.start,'Historical span start',0,100_000),end:integer(raw.from.end,'Historical span end',1,100_000),text:str(raw.from.text,'Historical span text',100_000)};
  if (from.sourceId!==source.id || from.revision===source.revision || from.end<=from.start || from.text.length!==from.end-from.start) throw Error('Invalid historical span reference.');
  if (!['exact','changed','unresolved'].includes(raw.status)) throw Error('Mapping status is required.');
  let to=null;
  if (raw.to!==null) {
    fields(raw.to,['sourceId','revision','start','end','text'],'Mapped span');
    const range=span({start:raw.to.start,end:raw.to.end},source.text,'Mapped span');
    if (raw.to.sourceId!==source.id || String(raw.to.revision)!==source.revision || raw.to.text!==source.text.slice(range.start,range.end)) throw Error('Mapping target differs from current immutable source.');
    to={sourceId:source.id,revision:source.revision,...range,text:raw.to.text};
  }
  if ((raw.status==='unresolved')!==(to===null) || raw.status==='exact' && from.text!==to.text) throw Error('Revision mapping status contradicts the recorded text.');
  return {from,to,status:raw.status,provenance:provenance(raw.provenance)};
}
function addOccurrence(graph,range,analyses=[],label='source-fragment') {
  const source=graph.source,id=source.id+'@'+source.revision+':occ:'+range.start+'-'+range.end;
  const old=graph.occurrences.find(o=>o.id===id);
  if (old) { for (const a of analyses) if (!old.analysisIds.includes(a)) old.analysisIds.push(a); return old; }
  const text=source.text.slice(range.start,range.end),p={...source.provenance,method:'exact-UTF16-span'},nodeId=id+':node';
  const segment=source.segments.find(s=>s.start<=range.start&&s.end>=range.end);
  const occurrence={id,nodeId,sourceId:source.id,sourceRevision:source.revision,span:range,text,analysisIds:[...analyses],segmentId:segment?.id??null,time:segment?.startMs===undefined?null:{startMs:segment.startMs,endMs:segment.endMs,timingStatus:segment.timingStatus,scope:'containing-segment'},label};
  graph.nodes.push(node(nodeId,'occurrence',text,source.language,p,null));
  graph.occurrences.push(occurrence); return occurrence;
}
function addAnalysis(graph,analysis) {
  const occurrence=addOccurrence(graph,analysis.span,[analysis.id]);
  graph.analyses.push({...analysis,occurrenceId:occurrence.id});
  graph.factors.push({id:analysis.id+':factor',type:'linguistic-requirement',version:analysis.version,logic:analysis.anyOf.length?'all-and-alternatives':'all',inputs:analysis.allOf,alternatives:analysis.anyOf,outputs:[occurrence.nodeId],confidence:analysis.confidence,probability:analysis.probability,provenance:analysis.provenance,claimKind:'linguistic-annotation'});
}
/** Pure deterministic analysis. Arbitrary sources retain unresolved structure. */
export function analyzeSource(input) {
  fields(input,['source','annotations','revisionMappings'],'Source analysis request'); boundedInput(input);
  const source=sourceFor(input.source),id='research:'+source.id+'@'+source.revision,p=source.provenance;
  const graph={schemaVersion:1,id,version:RESEARCH_GRAPH_VERSION,source,nodes:[node(id+':source','source',source.title??source.id,source.language,p,null),node(id+':revision','source_revision',source.revision,source.language,p,null)],factors:[],occurrences:[],analyses:[],exercises:[],revisionMappings:[],issues:[],automaticEvidenceTransfer:false,productMode:null};
  addOccurrence(graph,{start:0,end:source.text.length},[],'whole-source');
  if (input.annotations!==undefined) {
    fields(input.annotations,['nodes','analyses','exercises'],'Annotations');
    const nodes=list(input.annotations.nodes,'Annotation nodes',256).map(n=>validateNode(n,source.language));
    if (new Set(nodes.map(n=>n.id)).size!==nodes.length || nodes.some(n=>graph.nodes.some(g=>g.id===n.id))) throw Error('Conflicting annotation node identity.');
    graph.nodes.push(...nodes); const ids=new Set(nodes.map(n=>n.id));
    const analyses=list(input.annotations.analyses,'Analyses',128).map(a=>analysisFor(a,source,ids));
    if (new Set(analyses.map(a=>a.id)).size!==analyses.length) throw Error('Duplicate analysis identity.');
    analyses.forEach(a=>addAnalysis(graph,a));
    graph.exercises=list(input.annotations.exercises??[],'Exercises',64).map(e=>validateResearchExercise(e,graph));
    graph.issues.push({code:'supplied-annotation-authority',message:'Review status is an annotation claim; the authenticated service must enforce who may approve assessment content.'});
  } else {
    const authored=fixture(source);
    if (authored) {
      graph.nodes.push(...authored.nodes);
      const total={start:0,end:source.text.length},ids=authored.nodes.map(n=>n.id);
      if (authored.alternatives.length) authored.alternatives.forEach(a=>addAnalysis(graph,{id:id+':analysis:'+a.key,version:1,span:total,nodeIds:a.ids,allOf:a.ids,anyOf:[],confidence:null,probability:a.probability,provenance:authored.provenance,note:a.note}));
      else addAnalysis(graph,{id:id+':analysis:whole',version:1,span:total,nodeIds:ids,allOf:ids,anyOf:[],confidence:null,probability:null,provenance:authored.provenance,note:'Authored compositional analysis; ordinary compound answers do not isolate every component.'});
      authored.parts.forEach(([part,nodeIds],i)=>{const start=source.text.indexOf(part);if(start===0&&part.length===source.text.length&&authored.alternatives.length)return;addAnalysis(graph,{id:id+':analysis:part:'+i,version:1,span:{start,end:start+part.length},nodeIds,allOf:nodeIds,anyOf:[],confidence:null,probability:null,provenance:authored.provenance,note:'Authored span-to-structure mapping.'});});
      graph.exercises=authored.items;
      graph.issues.push({code:'authored-unreviewed',message:'Exact-text research fixture. Qualified linguistic and assessment review remains required.'});
    } else {
      // Whitespace-delimited spans are explicitly orthographic guesses. For
      // unspaced text, code points are exposed as spans, never called words.
      const words=[...source.text.matchAll(/\S+/gu)],wordHypothesis=words.length>1&&words.slice(0,32).every(m=>m[0].length<=128);
      let ranges;
      if(wordHypothesis)ranges=words.slice(0,32).map(m=>({start:m.index,end:m.index+m[0].length}));
      else {ranges=[];let offset=0;for(const ch of source.text){const start=offset;offset+=ch.length;if(/\S/u.test(ch))ranges.push({start,end:offset});if(ranges.length===32)break;}}
      const wholeNode=id+':unresolved-context';
      graph.nodes.push(node(wholeNode,'sense','Unresolved meaning of this exact source',source.language,{...p,method:'unresolved-context-placeholder',status:'unknown'},null));
      for (const [i,range] of ranges.entries()) {
        const occurrence=addOccurrence(graph,range,[],'orthographic-candidate'),fid=id+':orthographic:'+i;
        graph.nodes.push(node(fid,'orthographic_form',occurrence.text,source.language,{...p,method:wordHypothesis?'whitespace-span-hypothesis':'code-point-span-hypothesis',status:'unknown'},null));
        graph.factors.push({id:fid+':realization',type:'orthographic-realization',version:1,logic:'association',inputs:[fid],alternatives:[],outputs:[occurrence.nodeId],confidence:null,probability:null,provenance:p,claimKind:'linguistic-annotation'});
      }
      const requirements=graph.nodes.filter(n=>n.type==='orthographic_form').slice(0,4).map(n=>n.id);
      const genericIds=[...requirements,wholeNode].slice(0,5),none={method:'none',assessedProperty:'unscored-source-rehearsal'};
      graph.exercises=[
        makeItem('contextual-support','supported-interpretation',genericIds,'recognition','Use your source and any requested help to explain this passage in your own words. No reviewed interpretation is available.',none,{source,seconds:30}),
        makeItem('contextual-rehearsal','contextual-retrieval',genericIds,'recall','Return to this exact passage, attempt a reconstruction, then compare it with the source. This rehearsal is unscored.',none,{source,seconds:35}),
      ].map(e=>({...e,provenance:{...p,method:'language-neutral-source-rehearsal',status:'unscored'}}));
      graph.issues.push({code:'unresolved-linguistic-analysis',message:'No reviewed analysis or rubric matches this source. Orthographic spans and rehearsal do not assert linguistic parsing or independent competence.'});
      if (ranges.length>=32) graph.issues.push({code:'bounded-orthographic-scope',message:'Only the first 32 orthographic candidates are represented; the full source remains intact.'});
    }
  }
  graph.revisionMappings=list(input.revisionMappings??[],'Revision mappings',256).map(m=>mappingFor(m,source));
  const keys=graph.revisionMappings.map(m=>[m.from.revision,m.from.start,m.from.end].join(':'));
  if (new Set(keys).size!==keys.length) throw Error('Conflicting historical span mapping.');
  // Reuse the mature incidence validator/index. Its association semantics are
  // topology only; conjunction and alternatives are retained separately below.
  graph.kernel=kernelProjection(graph);
  createIncidenceIndex(graph.kernel);
  graph.exercises=graph.exercises.map(e=>validateResearchExercise(e,graph));
  validateGraph(graph); return freeze(graph);
}

function kernelProjection(graph) {
  const sources=[{sourceId:graph.id+':provenance',lineageId:graph.source.id,locator:graph.source.id+'@'+graph.source.revision,kind:'research-source-reference'}];
  return {schemaVersion:1,id:graph.id,version:graph.version,nodes:graph.nodes.map(n=>({...n,provenanceRefs:[sources[0].sourceId]})),factors:graph.factors.map(f=>({...f,semantics:'association',status:f.provenance.status==='reviewed'?'verified':f.provenance.status==='authored-unreviewed'?'authored-unreviewed':'unknown',members:[...new Set([...f.inputs,...f.alternatives.flat()])].map(nodeId=>({nodeId,role:'required'})).concat(f.outputs.map(nodeId=>({nodeId,role:'occurrence'}))),provenanceRefs:[sources[0].sourceId],researchSemantics:f.logic})),sources};
}
export function validateGraph(graph) {
  fields(graph,['schemaVersion','id','version','source','nodes','factors','occurrences','analyses','exercises','revisionMappings','issues','automaticEvidenceTransfer','productMode','kernel'],'Research graph'); boundedInput(graph);
  if (graph.schemaVersion!==1 || graph.version!==RESEARCH_GRAPH_VERSION || graph.automaticEvidenceTransfer!==false || graph.productMode!==null) throw Error('Unsupported graph version or evidence semantics.');
  const source=sourceFor(graph.source),nodes=list(graph.nodes,'Nodes',1024),ids=new Set();
  nodes.forEach(n=>{validateNode(n,source.language);if(ids.has(n.id))throw Error('Duplicate graph node.');ids.add(n.id);});
  const factorIds=new Set();
  list(graph.factors,'Factors',512).forEach(f=>{
    fields(f,['id','type','version','logic','inputs','alternatives','outputs','confidence','probability','provenance','claimKind'],'Factor');
    str(f.id,'Factor ID');str(f.type,'Factor type');integer(f.version,'Factor version',1,1_000_000);if(factorIds.has(f.id)||ids.has(f.id))throw Error('Conflicting graph factor identity.');factorIds.add(f.id);
    if (!['all','all-and-alternatives','association'].includes(f.logic) || f.claimKind!=='linguistic-annotation') throw Error('Invalid factor semantics.');
    const refs=[...distinct(f.inputs,'Factor inputs',32),...list(f.alternatives,'Factor alternatives',16).flatMap(a=>distinct(a,'Factor branch',32)),...distinct(f.outputs,'Factor outputs',32)];
    if (!refs.length || refs.some(r=>!ids.has(r))) throw Error('Unknown incidence endpoint.');provenance(f.provenance);
    if(f.confidence!==null)number(f.confidence,'Factor confidence',0,1);if(f.probability!==null)number(f.probability,'Factor probability',0,1);
  });
  const occurrenceIds=new Set();
  list(graph.occurrences,'Occurrences',512).forEach(o=>{
    fields(o,['id','nodeId','sourceId','sourceRevision','span','text','analysisIds','segmentId','time','label'],'Occurrence');
    str(o.id,'Occurrence ID');if(occurrenceIds.has(o.id))throw Error('Duplicate occurrence.');occurrenceIds.add(o.id);
    const s=span(o.span,source.text);if(o.sourceId!==source.id||o.sourceRevision!==source.revision||o.text!==source.text.slice(s.start,s.end)||!ids.has(o.nodeId))throw Error('Occurrence differs from immutable source.');
  });
  const analyses=new Set();
  list(graph.analyses,'Analyses',128).forEach(a=>{const {occurrenceId,...raw}=a;analysisFor(raw,source,ids);if(!occurrenceIds.has(occurrenceId)||analyses.has(a.id))throw Error('Invalid analysis occurrence/identity.');analyses.add(a.id);});
  graph.occurrences.forEach(o=>{
    if(o.analysisIds.some(id=>!analyses.has(id)))throw Error('Occurrence refers to absent analysis.');
    const candidates=graph.analyses.filter(a=>a.occurrenceId===o.id),weighted=candidates.filter(a=>a.probability!==null);
    if(weighted.length&&(weighted.length!==candidates.length||Math.abs(weighted.reduce((s,a)=>s+a.probability,0)-1)>1e-8))throw Error('Alternative analysis probabilities must form one explicit distribution.');
  });
  const exerciseIds=new Set();list(graph.exercises,'Exercises',64).forEach(e=>{validateResearchExercise(e,graph);if(exerciseIds.has(e.id))throw Error('Duplicate exercise identity.');exerciseIds.add(e.id);});
  list(graph.revisionMappings,'Revision mappings',256).forEach(m=>mappingFor(m,source));
  if (canonical(graph.kernel)!==canonical(kernelProjection(graph))) throw Error('Kernel projection differs from typed graph.');
  return true;
}

/** Validate a source-bound item; approval is enforced by the durable service. */
export function validateResearchExercise(raw,graph) {
  fields(raw,['id','version','language','sourceId','sourceRevision','family','familyId','loadings','likelihood','guess','lapse','difficulty','durationSeconds','prompt','scoring','reviewStatus','provenance','providedNodeIds','prerequisites','dependenceGroup','contextKey','delayMs','claim'],'Exercise');
  const e=copy(raw),ids=new Set(graph.nodes.map(n=>n.id));
  str(e.id,'Exercise ID');integer(e.version,'Exercise version',1,1_000_000);
  if(e.language!==graph.source.language||e.sourceId!==graph.source.id||e.sourceRevision!==graph.source.revision)throw Error('Exercise source/language/revision mismatch.');
  if(!RESEARCH_ITEM_FAMILIES.includes(e.family))throw Error('Unsupported exercise family.');str(e.familyId,'Exercise family ID');
  list(e.loadings,'Loadings',8).forEach(l=>{fields(l,['nodeId','modality','weight'],'Loading');if(!ids.has(l.nodeId)||!MODALITIES.has(l.modality))throw Error('Unknown node or modality loading.');number(l.weight,'Loading weight',.01,10);});
  if(!e.loadings.length||new Set(e.loadings.map(l=>l.nodeId+':'+l.modality)).size!==e.loadings.length)throw Error('Empty or duplicated item loadings.');
  if(new Set(e.loadings.map(l=>l.modality)).size!==1)throw Error('This scorer supports one explicitly assessed modality per item.');
  const modality=e.loadings[0].modality;
  if(['supported-interpretation','unassisted-recognition'].includes(e.family)&&modality!=='recognition'||e.family==='contextual-retrieval'&&modality!=='recall'||['varied-production','construction-substitution'].includes(e.family)&&modality!=='production')throw Error('Exercise family/modality mismatch.');
  if(!['conjunctive','compensatory','structured'].includes(e.likelihood))throw Error('Unknown compound likelihood.');
  number(e.guess,'Guess',0,.95);number(e.lapse,'Lapse',0,.5);if(e.guess+e.lapse>=1)throw Error('Guess and lapse exhaust probability mass.');number(e.difficulty,'Difficulty',-8,8);
  integer(e.durationSeconds,'Duration',1,3600);str(e.prompt,'Prompt',4000);provenance(e.provenance);
  if(!['authored-unreviewed','reviewed','unscored'].includes(e.reviewStatus))throw Error('Invalid exercise review status.');
  fields(e.scoring,['method','choices','expected','assessedProperty','rubricVersion'],'Scoring');str(e.scoring.assessedProperty,'Assessed property');str(e.scoring.rubricVersion,'Rubric version');
  if(e.scoring.method==='choice'){
    list(e.scoring.choices,'Choices',12);if(e.scoring.choices.length<2)throw Error('Choice scoring requires alternatives.');
    e.scoring.choices.forEach(c=>{fields(c,['id','text'],'Choice');str(c.id,'Choice ID',100);str(c.text,'Choice text',2000);});
    const cids=e.scoring.choices.map(c=>c.id);if(new Set(cids).size!==cids.length||!cids.includes(e.scoring.expected))throw Error('Invalid choice rubric.');
  } else if(e.scoring.method==='exact'){str(e.scoring.expected,'Exact response',4000);if(own(e.scoring,'choices'))throw Error('Exact scoring has no choices.');}
  else if(e.scoring.method==='none'){if(own(e.scoring,'expected')||own(e.scoring,'choices')||e.reviewStatus!=='unscored')throw Error('Unscored exercises cannot contain a scoring key.');}
  else throw Error('Unknown response contract.');
  if(e.reviewStatus==='unscored'&&e.scoring.method!=='none')throw Error('Unscored exercise cannot issue a score.');
  const loaded=new Set(e.loadings.map(l=>l.nodeId));distinct(e.providedNodeIds,'Provided nodes',8).forEach(id=>{if(!loaded.has(id))throw Error('Assistance references an unloaded node.');});
  list(e.prerequisites,'Prerequisites',16).forEach(r=>{fields(r,['nodeId','modality','minimumMean','minimumEvidence'],'Prerequisite');if(!ids.has(r.nodeId)||!MODALITIES.has(r.modality))throw Error('Unknown prerequisite.');number(r.minimumMean,'Prerequisite mean',0,1);integer(r.minimumEvidence??1,'Minimum evidence',0,1000);});
  str(e.dependenceGroup,'Dependence group');str(e.contextKey,'Context key');integer(e.delayMs,'Delay',0,3650*86_400_000);str(e.claim,'Exercise claim',2000);
  return e;
}

export function resolveOccurrence(input) {
  fields(input,['graph','span','occurrenceId','sourceRevision'],'Occurrence request');const graph=input.graph;validateGraph(graph);
  const revision=input.sourceRevision==null?graph.source.revision:String(input.sourceRevision);
  if(revision!==graph.source.revision){
    if(input.occurrenceId!==undefined||!input.span)throw Error('Historical occurrence requires its original span.');
    fields(input.span,['start','end'],'Historical query span');integer(input.span.start,'Historical start',0,100_000);integer(input.span.end,'Historical end',input.span.start+1,100_000);
    const m=graph.revisionMappings.find(m=>m.from.revision===revision&&m.from.start===input.span.start&&m.from.end===input.span.end);
    if(!m)return freeze({status:'unresolved-revision',original:{sourceId:graph.source.id,revision,span:copy(input.span)},current:null,automaticEvidenceTransfer:false});
    return freeze({status:m.status==='exact'?'mapped-exact':m.status==='changed'?'mapped-changed-requires-review':'unresolved-revision',original:copy(m.from),current:m.to===null?null:resolveOccurrence({graph,span:{start:m.to.start,end:m.to.end}}),mapping:copy(m),automaticEvidenceTransfer:false});
  }
  if((input.span===undefined)===(input.occurrenceId===undefined))throw Error('Choose exactly one span or occurrence ID.');
  let occurrence;
  if(input.occurrenceId!==undefined){str(input.occurrenceId,'Occurrence ID');occurrence=graph.occurrences.find(o=>o.id===input.occurrenceId);if(!occurrence)throw Error('Unknown occurrence.');}
  else {const s=span(input.span,graph.source.text);occurrence=graph.occurrences.find(o=>o.span.start===s.start&&o.span.end===s.end)??{id:null,nodeId:null,sourceId:graph.source.id,sourceRevision:revision,span:s,text:graph.source.text.slice(s.start,s.end),analysisIds:[],segmentId:null,time:null,label:'unannotated-selection'};}
  const analyses=graph.analyses.filter(a=>occurrence.analysisIds.includes(a.id));
  return freeze({status:analyses.length?'recorded-analysis':'unresolved-analysis',occurrence:copy(occurrence),analyses:copy(analyses),automaticEvidenceTransfer:false});
}

export function getRequiredNodes(input) {
  fields(input,['graph','span','occurrenceId'],'Required-node request');
  const target=resolveOccurrence(input),graph=input.graph,analyses=target.analyses;
  const alternatives=analyses.map(a=>({analysisId:a.id,allOf:copy(a.allOf),anyOf:copy(a.anyOf),probability:a.probability,confidence:a.confidence,provenance:copy(a.provenance)}));
  const ids=[...new Set(analyses.flatMap(a=>a.nodeIds))];
  const common=alternatives.length?alternatives[0].allOf.filter(id=>alternatives.every(a=>a.allOf.includes(id))):[];
  return freeze({schemaVersion:1,graphId:graph.id,graphVersion:graph.version,sourceId:graph.source.id,sourceRevision:graph.source.revision,occurrence:target.occurrence,status:target.status,nodes:copy(graph.nodes.filter(n=>ids.includes(n.id))),requiredNodeIds:ids,unconditionalAllOf:common,alternativeAnalyses:alternatives,nonIdentifiability:ids.length>1?'A compound response need not identify the failing or successful constituent.':null,automaticEvidenceTransfer:false});
}

/** Exact adapter into the shared joint inference schema, no source/event copy. */
export function inferenceProjection(graph) {
  validateGraph(graph);
  const ids=[...new Set(graph.exercises.flatMap(e=>e.loadings.map(l=>l.nodeId)))];
  return freeze({nodes:ids.map(id=>({id,language:graph.source.language})),items:graph.exercises.map(e=>({id:e.id,version:e.version,loadings:copy(e.loadings),likelihood:e.likelihood,guess:e.guess,lapse:e.lapse,difficulty:e.difficulty,sourceId:e.sourceId,familyId:e.familyId}))});
}

/**
 * Provisional Lexa adapter: explicitly supplied column mappings are required.
 * It accepts no claim that Patrick's unavailable production schema was read.
 */
export function adaptLexaRows(input) {
  fields(input,['rows','mapping','source','provenance'],'Lexa adapter request');boundedInput(input);
  const source=sourceFor(input.source),p=provenance(input.provenance);
  fields(input.mapping,['id','prompt','nodeIds','modality','family','durationSeconds'],'Lexa mapping');
  const required=['id','prompt','nodeIds','modality','family','durationSeconds'];
  if(required.some(k=>!own(input.mapping,k)))throw Error('Every provisional Lexa column mapping is required.');
  Object.values(input.mapping).forEach(v=>{str(v,'Mapped column',100);if(FORBIDDEN.has(v))throw Error('Unsafe mapped column.');});
  const rows=list(input.rows,'Lexa rows',64).map(row=>{
    if(!plain(row))throw Error('Lexa rows must be plain records.');
    const val=k=>{const col=input.mapping[k];if(!own(row,col))throw Error('Missing mapped Lexa column.');return row[col];};
    const id=str(val('id'),'Lexa item ID'),prompt=str(val('prompt'),'Lexa prompt',4000),nodeIds=distinct(val('nodeIds'),'Lexa required nodes',8),modality=val('modality'),family=val('family'),durationSeconds=integer(val('durationSeconds'),'Lexa duration',1,3600);
    if(!MODALITIES.has(modality)||!RESEARCH_ITEM_FAMILIES.includes(family)||!nodeIds.length)throw Error('Invalid provisional Lexa item.');
    return {...makeItem('lexa:'+id,family,nodeIds,modality,prompt,{method:'none',assessedProperty:'unscored-external-material'},{source,seconds:durationSeconds}),provenance:p};
  });
  if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Duplicate Lexa row identity.');
  return freeze({adapterVersion:'lexa-explicit-mapping-v1',productionSchemaAvailable:false,status:'provisional-unscored-adapter',items:rows,source:{id:source.id,revision:source.revision},note:'Explicit column mapping only. Imported rows remain unscored until a separately authorized reviewed rubric is supplied.'});
}
