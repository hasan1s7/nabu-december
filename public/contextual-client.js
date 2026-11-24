/**
 * Headless connected reading help. Nothing imports this into the reader.
 *
 * Call recordDisplayed only after the named, nonempty part was actually shown.
 * During an open assessment the server conservatively records delivered help;
 * an analysis request still makes no claim that a display or attention occurred.
 * Supplying getSelection lets guards observe selection changes without another
 * analyze call. Otherwise the host must call invalidate when selection changes.
 * close permanently discards late results; it cannot undo an accepted command.
 * LexaClient owns authentication, cancellation on account changes, and its
 * durable command outbox. Retrying a failed method reuses that exact command.
 */
import {contextFor,contextCurrent,sourceDigest,languageCode,sameSourceRef} from './lexa-core.js';
import {contextualTargets,checkContextual} from './contextual-grammar.js';

const ROOT='/api/lexa/contextual-grammar';
const VARIANTS=['gloss-only','gloss-highlight','gloss-highlight-rule'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const clone=value=>JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const error=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=message=>error(message,422,'CONTEXT_INVALID_INPUT');
const stale=()=>error('The account, source, selection or explanation language changed. Request help again.',409,'LEXA_STALE');
const receiptError=()=>error('The contextual receipt could not be verified. Retry the same command.',503,'CONTEXT_INVALID_RECEIPT');
const nonempty=value=>typeof value==='string'&&!!value.trim();

function spansFor(source,spans){
  if(!Array.isArray(spans)||!spans.length||spans.length>8)throw invalid('Select one to eight ordered source spans.');
  const range={start:spans[0]?.start,end:spans.at(-1)?.end};
  try{return {range,spans:contextualTargets(source.text,range,spans).targets.map(({start,end})=>({start,end}))};}
  catch{throw invalid('The selection must match exact, nonempty source spans.');}
}

function bindingFor(source){
  const meta=source?._nabu,ref=meta?.sourceRef;
  if(!UUID.test(meta?.documentId??'')||!Number.isSafeInteger(meta?.revision)||meta.revision<1||
     !/^[a-f0-9]{64}$/u.test(meta?.sourceHash??'')||!nonempty(ref?.contentId)||
     !Number.isSafeInteger(ref?.version)||ref.version<1||ref.language!==languageCode(source.language))
    throw invalid('Save this source to the connected account before requesting contextual help.');
  return {documentId:meta.documentId,expectedRevision:meta.revision,sourceHash:meta.sourceHash,
    sourceRef:{contentId:ref.contentId,version:ref.version,language:ref.language}};
}

export function createContextualClient({client,getSource,getOutputLanguage,getSelection}={}){
  if(typeof client?.command!=='function'||typeof getSource!=='function'||typeof getOutputLanguage!=='function'||
     (getSelection!==undefined&&typeof getSelection!=='function'))throw TypeError('A LexaClient and source/language getters are required.');
  let generation=0,closed=false;
  const presentations=new WeakMap(),episodes=new WeakMap();

  function guard(snapshot){
    let current,output;
    try{current=getSource();output=getOutputLanguage();}catch{throw stale();}
    if(closed||snapshot.generation!==generation||client.epoch!==snapshot.epoch||
       client.session?.user?.id!==snapshot.accountId||client.session?.csrf!==snapshot.csrf||
       !contextCurrent(snapshot.context,current,output)||current?._nabu?.revision!==snapshot.context.revision||
       sourceDigest(current.text)!==snapshot.sourceDigest)throw stale();
    if(getSelection){
      let selected;try{selected=spansFor(current,getSelection()).spans;}catch{throw stale();}
      if(JSON.stringify(selected)!==JSON.stringify(snapshot.spans))throw stale();
    }
  }

  function capture(spans,variant){
    if(closed)throw stale();
    const sequence=++generation;
    if(!VARIANTS.includes(variant))throw invalid('Choose a supported assistance condition.');
    if(!client.session?.user?.id||!client.session?.csrf)throw error('Sign in to request connected help.',401,'CONTEXT_AUTH_REQUIRED');
    const current=getSource(),output=getOutputLanguage();
    if(!current||typeof current.text!=='string'||!languageCode(current.language)||!languageCode(output))
      throw invalid('Choose a supported source and explanation language.');
    const source=clone(current),selection=spansFor(source,spans),bound=bindingFor(source);
    const snapshot={source,...selection,bound,variant,outputLanguage:languageCode(output),
      context:contextFor(source,output,selection.range),sourceDigest:sourceDigest(source.text),
      epoch:client.epoch,accountId:client.session.user.id,csrf:client.session.csrf,generation:sequence};
    guard(snapshot);return snapshot;
  }

  function verifiedPresentation(value,snapshot){
    try{
      if(value?.schemaVersion!==1||!UUID.test(value.presentationId??'')||
         value.learningEvidenceCreated!==false||value.masteryUpdated!==false)throw receiptError();
      checkContextual(value.analysis,snapshot.source,snapshot.range,{outputLanguage:snapshot.outputLanguage,
        modality:'reading',variant:snapshot.variant,targetSpans:snapshot.spans});
      return freeze(clone(value));
    }catch{throw receiptError();}
  }

  function held(map,value){
    const record=value&&typeof value==='object'?map.get(value):null;
    if(!record)throw invalid('Use the unchanged server receipt returned by this client.');
    guard(record.snapshot);return record;
  }

  function noLearningReceipt(value){
    if(value?.recorded!==true||value.learningEvidenceCreated!==false||value.masteryUpdated!==false)throw receiptError();
    return freeze(clone(value));
  }

  function verifiedEpisode(value,snapshot,constructionId,prior=null){
    const episode=value?.episode,binding=episode?.binding;
    if(value?.schemaVersion!==1||value.learningEvidenceCreated!==false||value.masteryUpdated!==false||
       value.humanLearningValidated!==false||!UUID.test(episode?.id??'')||
       episode.language!==languageCode(snapshot.source.language)||episode.outputLanguage!==snapshot.outputLanguage||
       episode.modality!=='reading'||episode.constructionId!==constructionId||
       !VARIANTS.includes(episode.assignedVariant)||!['unscored','reviewed'].includes(episode.assessmentMode)||
       binding?.documentId!==snapshot.bound.documentId||binding?.revision!==snapshot.bound.expectedRevision||
       binding?.sourceHash!==snapshot.bound.sourceHash||!sameSourceRef(binding?.sourceRef,snapshot.bound.sourceRef)||
       (prior&&(episode.id!==prior.id||episode.assignedVariant!==prior.assignedVariant||episode.assessmentMode!==prior.assessmentMode)))
      throw receiptError();
    return freeze(clone(value));
  }

  async function analyze(spans,variant='gloss-highlight'){
    const snapshot=capture(spans,variant);
    const body={...snapshot.bound,spans:snapshot.spans,outputLanguage:snapshot.outputLanguage,modality:'reading',variant};
    const result=await client.command(ROOT+'/analyses',body,'POST',value=>verifiedPresentation(value,snapshot),()=>guard(snapshot));
    guard(snapshot);
    presentations.set(result,{snapshot,displayed:new Map(),pending:new Map(),enrollments:new Map()});
    return result;
  }

  function recordDisplayed(presentation,kind){
    const record=held(presentations,presentation),view=presentation.analysis;
    const available={gloss:nonempty(view.meaning)||nonempty(view.constructionMeaning),
      'cue-highlight':view.cues.length>0,explanation:nonempty(view.explanation)};
    if(!Object.hasOwn(available,kind)||!available[kind])throw invalid('This presentation contains no such displayable assistance.');
    if(record.displayed.has(kind))return Promise.resolve(record.displayed.get(kind));
    if(record.pending.has(kind))return record.pending.get(kind);
    const {snapshot}=record;
    const body={...snapshot.bound,start:view.selection.start,end:view.selection.end,kind,
      modality:view.modality,variant:view.variant,presentationId:presentation.presentationId};
    const pending=client.command(ROOT+'/events',body,'POST',noLearningReceipt,()=>guard(snapshot)).then(result=>{
      guard(snapshot);record.displayed.set(kind,result);return result;
    }).finally(()=>record.pending.delete(kind));
    record.pending.set(kind,pending);return pending;
  }

  // A fetched presentation supplies a verified source occurrence, not an
  // assigned study arm. The server chooses the episode's assignedVariant.
  function beginEpisode(presentation,constructionId){
    const record=held(presentations,presentation),{snapshot}=record,view=presentation.analysis;
    const supported=new Set([view.provenance?.constructionId,...view.hypotheses.map(item=>item.constructionId)]);
    if(!nonempty(constructionId)||constructionId.length>160||!supported.has(constructionId))
      throw invalid('Choose a construction supported by this occurrence.');
    if(record.enrollments.has(constructionId))return record.enrollments.get(constructionId);
    const body={...snapshot.bound,spans:snapshot.spans,outputLanguage:snapshot.outputLanguage,
      modality:view.modality,variant:view.variant,constructionId};
    const pending=client.command(ROOT+'/episodes',body,'POST',value=>verifiedEpisode(value,snapshot,constructionId),()=>guard(snapshot))
      .then(result=>{guard(snapshot);episodes.set(result,{snapshot,constructionId,pending:null,completed:null});return result;})
      .catch(cause=>{record.enrollments.delete(constructionId);throw cause;});
    record.enrollments.set(constructionId,pending);return pending;
  }

  function completeEpisode(enrollment){
    const record=held(episodes,enrollment),{snapshot,constructionId}=record;
    if(record.completed)return Promise.resolve(record.completed);
    if(record.pending)return record.pending;
    record.pending=client.command(ROOT+'/episodes/'+enrollment.episode.id+'/complete',snapshot.bound,'POST',
      value=>verifiedEpisode(value,snapshot,constructionId,enrollment.episode),()=>guard(snapshot)).then(result=>{
      guard(snapshot);record.completed=result;episodes.set(result,record);return result;
    }).finally(()=>{record.pending=null;});
    return record.pending;
  }

  return Object.freeze({analyze,recordDisplayed,beginEpisode,completeEpisode,
    invalidate(){generation++;},close(){closed=true;generation++;}});
}
