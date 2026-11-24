/** Headless occurrence contracts. No DOM, UI wiring, learner writes or network calls. */
import fixtures from './contextual-grammar-fixtures.json' with {type:'json'};
import catalog from './contextual-constructions.json' with {type:'json'};
import {languages, languageCode, validSpan, sameSourceRef, sourceDigest} from './lexa-core.js';

const clone=value=>JSON.parse(JSON.stringify(value));
const known=new Set(languages.map(x=>x.code));
const modalities=['reading','listening'],variants=['gloss-only','gloss-highlight','gloss-highlight-rule'];
const word=c=>!!c&&/[\p{L}\p{M}\p{N}_]/u.test(c);
const before=(s,i)=>{if(i<=0)return '';const c=s.charCodeAt(i-1);return s.slice(c>=0xdc00&&c<=0xdfff?i-2:i-1,i);};
const after=(s,i)=>i>=s.length?'':String.fromCodePoint(s.codePointAt(i));
const boundaries=(s,a,b)=>!(word(before(s,a))&&word(after(s,a))||word(before(s,b))&&word(after(s,b)));
const stable=(value,depth=0)=>{
  if(depth>24)throw Error('Contextual response exceeds validation bounds.');
  if(value&&typeof value==='object')return Array.isArray(value)?value.map(v=>stable(v,depth+1)):
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k],depth+1)]));
  return value;
};
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const fail=message=>{throw Error(message);};
for(const covered of [new Set(catalog.rules.map(r=>r.language)),new Set(Object.keys(catalog.locales)),new Set(fixtures.entries.map(e=>e.language))]){
  if(covered.size!==known.size||[...covered].some(code=>!known.has(code)))fail('Contextual coverage differs from the language registry.');
}
const sourceSpan=(text,start,end)=>{if(!validSpan(text,start,end))fail('Invalid source span.');return {start,end,text:text.slice(start,end),offsetUnit:'utf16'};};

export function contextualTargets(text,range,targetSpans){
  const envelope=sourceSpan(text,range.start,range.end);
  const values=targetSpans??[{start:range.start,end:range.end}];
  if(!Array.isArray(values)||!values.length||values.length>16)fail('Invalid target spans.');
  let previous=-1;
  const targets=values.map(value=>{
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['start','end','text','offsetUnit'].includes(k)))fail('Invalid target spans.');
    const item=sourceSpan(text,value.start,value.end);
    if(item.start<previous||!item.text.trim()||('text' in value&&value.text!==item.text)||(value.offsetUnit??'utf16')!=='utf16')fail('Target spans must be exact, ordered and nonoverlapping.');
    previous=item.end;return item;
  });
  if(targets[0].start!==range.start||targets.at(-1).end!==range.end)fail('Target spans must match the selection envelope.');
  return {selection:{...envelope,discontinuous:targets.some((t,i)=>i>0&&t.start>targets[i-1].end)},targets};
}

export function contextualNormalization(text){
  if(typeof text!=='string'||text.length>20000||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text))fail('Invalid source text.');
  const groups=[];let current='';
  for(const char of text){
    if(current&&(/\p{M}/u.test(char)||(current+char).normalize('NFC')!==current.normalize('NFC')+char.normalize('NFC')))current+=char;
    else {if(current)groups.push(current);current=char;}
  }
  if(current)groups.push(current);
  const segments=[],output=[],forward=new Map([[0,0]]),backward=new Map([[0,0]]);
  let sourceAt=0,normalizedAt=0;
  for(const raw of groups){
    const normalized=raw.normalize('NFC'),sourceEnd=sourceAt+raw.length,normalizedEnd=normalizedAt+normalized.length;
    if(raw===normalized){let at=0;for(const char of raw){forward.set(sourceAt+at,normalizedAt+at);backward.set(normalizedAt+at,sourceAt+at);at+=char.length;}}
    forward.set(sourceAt,normalizedAt);forward.set(sourceEnd,normalizedEnd);
    backward.set(normalizedAt,sourceAt);backward.set(normalizedEnd,sourceEnd);
    const item={sourceStart:sourceAt,sourceEnd,normalizedStart:normalizedAt,normalizedEnd,kind:raw===normalized?'identity':'canonical'};
    if(item.kind==='identity'&&segments.at(-1)?.kind==='identity')Object.assign(segments.at(-1),{sourceEnd,normalizedEnd});else segments.push(item);
    output.push(normalized);sourceAt=sourceEnd;normalizedAt=normalizedEnd;
  }
  return {mapping:{form:'NFC',offsetUnit:'utf16',normalizedText:output.join(''),segments},forward,backward};
}

export function contextualCapabilities(code,modality='reading'){
  if(!known.has(code)||!modalities.includes(modality))fail('Unsupported contextual language or modality.');
  return modality==='reading'?{meaning:'construction-and-curated',grammar:'local-rules',audio_alignment:'conditional',evaluation:'instrumentation-only'}:
    {meaning:'conditional-transcript-help',grammar:'conditional-transcript-rules',audio_alignment:'conditional',evaluation:'instrumentation-only'};
}

function guard(rule,match,source){
  let features=clone(rule.features),concept=rule.concept;
  switch(rule.guard){
    case 'en-do':{
      const verb=match[3].toLowerCase(),aux=match[1].toLowerCase();
      if(['not','no','and','but','or','a','an','the'].includes(verb))return null;
      features.Tense=aux==='did'?'Past':'Pres';if(aux==='does')Object.assign(features,{Person:'3',Number:'Sing'});break;
    }
    case 'fr-negation':
      if(match[2].split(/\s+/u).some(w=>['que','mais','et','ou','si'].includes(w.toLowerCase())))return null;
      features.NegativeMarker=match[3].toLowerCase();break;
    case 'ru-net':if(['нет','да','не','это','но','и'].includes(match[2].toLowerCase()))return null;break;
    case 'de-dative':{
      const article=match[2].toLowerCase();
      if(['dem','einem'].includes(article))Object.assign(features,{Number:'Sing',Gender:['Masc','Neut']});
      else if(['der','einer'].includes(article))Object.assign(features,{Number:'Sing',Gender:'Fem'});
      else features.Number='Plur';break;
    }
    case 'es-existence':
      if(match[3].split(/\s+/u)[0].toLowerCase()==='que')return null;
      features.Tense={hay:'Pres','había':'Past',hubo:'Past','habrá':'Fut'}[match[2].toLowerCase()];break;
    case 'msa':if(['levant','leban','شامي','لبنان','egypt','مصري'].some(x=>(source.variety??'').toLowerCase().includes(x)))return null;break;
    case 'ko-allomorph':{
      const last=match[1].codePointAt(match[1].length-1)-0xac00;
      if(last<0||last>11171||(last%28!==0)!==(match[2]==='을'))return null;break;
    }
    case 'tr-harmony':{
      const base=match[1].toLocaleLowerCase('tr'),suffix=match[2],vowels=[...base].filter(c=>'aeıioöuü'.includes(c));
      if(!vowels.length)return null;const last=vowels.at(-1);
      if(['da','de','ta','te'].includes(suffix)){
        const expected=('çfhkpsşt'.includes(base.at(-1))?'t':'d')+('aıou'.includes(last)?'a':'e');
        if(suffix!==expected)return null;features={Case:'Loc'};concept='locative';
      }else{
        const vowel='aı'.includes(last)?'ı':'ei'.includes(last)?'i':'ou'.includes(last)?'u':'ü';
        if(suffix!==('aeıioöuü'.includes(base.at(-1))?'y':'')+vowel)return null;
        features={Case:'Acc'};concept='accusative';
      }break;
    }
  }
  return {features,concept};
}

function constructions(source,targets,output){
  const {mapping,forward,backward}=contextualNormalization(source.text),text=mapping.normalizedText;
  if(targets.some(t=>!forward.has(t.start)||!forward.has(t.end)))return {hypotheses:[],normalization:mapping,analysisStatus:'normalization-boundary-unavailable'};
  const requested=targets.map(t=>[forward.get(t.start),forward.get(t.end)]),locale=catalog.locales[output],found=[];
  for(const rule of catalog.rules.filter(r=>r.language===languageCode(source.language))){
    const pattern=new RegExp(rule.pattern,'dgu'+rule.flags);
    for(const match of text.matchAll(pattern)){
      if(rule.boundary!=='cjk'&&!boundaries(text,...match.indices[0]))continue;
      const guarded=guard(rule,match,source);if(!guarded)continue;
      const {features,concept}=guarded;
      let [scopeA,scopeB]=match.indices[0],[focusA,focusB]=match.indices[rule.focusGroup];
      if(rule.extendFocus&&requested.at(-1)[1]>scopeB){
        const tail=text.slice(scopeB,requested.at(-1)[1]),words=tail.trim().split(/\s+/u);
        if(words.length>5||!/[ \tA-Za-zÀ-ÖØ-öø-ÿĀ-ž]+/u.test(tail)||!/^[ \tA-Za-zÀ-ÖØ-öø-ÿĀ-ž]+$/u.test(tail)||words.some(w=>(rule.stopWords??[]).includes(w.toLowerCase())))continue;
        scopeB=focusB=requested.at(-1)[1];
      }
      if(rule.stopWords?.length){
        const stop=[...text.slice(focusA,focusB).matchAll(/\S+/gu)].find(m=>rule.stopWords.includes(m[0].toLowerCase()));
        if(stop)scopeB=focusB=text.slice(0,focusA+stop.index).trimEnd().length;
      }
      const cueRanges=rule.cueGroups.map(c=>match.indices[c.group]);
      if(!requested.every(([a,b])=>scopeA<=a&&a<b&&b<=scopeB))continue;
      if(!requested.some(([a,b])=>(a<focusB&&b>focusA)||cueRanges.some(pair=>pair[0]===a&&pair[1]===b)))continue;
      if(rule.boundary!=='cjk'&&requested.some(([a,b])=>!boundaries(text,a,b)&&!(a===focusA&&b===focusB)&&!cueRanges.some(pair=>pair[0]===a&&pair[1]===b)))continue;
      const original=(a,b)=>backward.has(a)&&backward.has(b)?sourceSpan(source.text,backward.get(a),backward.get(b)):null;
      const scope=original(scopeA,scopeB),focus=original(focusA,focusB);if(!scope||!focus)continue;
      const cues=rule.cueGroups.map((c,index)=>{
        const value=original(...cueRanges[index]);
        return value?{...value,id:rule.id+':cue-'+index,type:c.type,force:'supports',constructionForce:c.force,conditionalOn:rule.id,supports:locale.labels[concept],supportsLanguage:output,ruleId:rule.id}:null;
      });if(cues.some(c=>!c))continue;
      const choices=rule.alternatives??[{id:'reading',concept,features}];
      const candidates=choices.map(choice=>({id:rule.id+':'+choice.id,ruleId:rule.id,
        label:locale.labels[choice.concept],labelLanguage:output,features:clone(choice.features),
        status:choices.length>1?'unresolved':'supported',sourceSpans:clone(targets),scope,focusSpans:[focus],
        cueIds:cues.map(c=>c.id),confidence:null,conditional:true,verification:'surface-pattern-only',reviewStatus:'draft-unreviewed'}));
      const label=locale.labels[concept],explanation=locale.explanation.replace('{cues}',cues.map(c=>c.text).join(' · ')).replace('{label}',label);
      found.push({ruleId:rule.id,constructionId:rule.id,scope,focusSpans:[focus],candidates,cues,
        meaning:label,meaningKind:'construction',explanation:explanation+' '+locale.uncertainty,
        sourceUrls:rule.sourceUrls,reviewStatus:'draft-unreviewed'});
      if(found.length>32)return {hypotheses:[],normalization:mapping,analysisStatus:'analysis-capacity-exceeded'};
    }
  }
  return {hypotheses:found,normalization:mapping,analysisStatus:found.length?'supported':'unavailable'};
}

function fixtureFor(source,range){
  for(const entry of fixtures.entries.filter(e=>e.language===languageCode(source.language))){
    let base=-1;
    while((base=source.text.indexOf(entry.frame,base+1))>=0){
      if(!boundaries(source.text,base,base+entry.frame.length))continue;
      let inner=-1;
      while((inner=entry.frame.indexOf(entry.target,inner+1))>=0){
        if(base+inner===range.start&&range.end===range.start+entry.target.length)return {entry,base};
      }
    }
  }
  return null;
}
function fixtureCues(source,match,target,output){
  return match.entry.cues.map((cue,index)=>{
    let at=-1;
    if(['morphology','clitic','particle'].includes(cue.type)){const inner=target.text.indexOf(cue.text);if(inner>=0)at=target.start+inner;}
    if(at<0){let inner=-1;for(let n=0;n<=(cue.nth??0);n++){inner=match.entry.frame.indexOf(cue.text,inner+1);if(inner<0)fail('Authored cue is absent from its fixture.');}at=match.base+inner;}
    return {...sourceSpan(source.text,at,at+cue.text.length),id:match.entry.id+':cue-'+index,type:cue.type,force:cue.force,
      supports:output==='en'?cue.why:null,supportsLanguage:output==='en'?'en':null,ruleId:match.entry.constructionId};
  });
}

export function contextualProjection(source,range,variant='gloss-highlight',modality='reading',options={}){
  const code=languageCode(source?.language),output=languageCode(options.outputLanguage??source.explanationLanguage??source.outputLanguage??code);
  if(!known.has(code))fail('Unsupported source language.');
  if(!known.has(output))fail('Unsupported output language.');
  if(!variants.includes(variant))fail('Invalid comparison condition.');
  if(!modalities.includes(modality))fail('Invalid modality.');
  const {selection,targets}=contextualTargets(source.text,range,options.targetSpans??range.targetSpans);
  const {hypotheses,normalization,analysisStatus}=constructions(source,targets,output),locale=catalog.locales[output];
  const match=targets.length===1?fixtureFor(source,range):null;
  const value={schemaVersion:1,language:code,outputLanguage:output,outputStatus:'draft-localized',modality,variant,
    evidenceMode:modality==='listening'?'transcript':'source-text',selection,targetSpans:clone(targets),sourceSpans:clone(targets),
    sourceSnapshotHash:sourceDigest(source.text),meaning:null,meaningKind:null,lexicalMeaningStatus:'unavailable',
    candidates:[],cues:[],explanation:null,translationAlignment:[],status:'fallback',analysisStatus,hypotheses:[],
    capabilities:contextualCapabilities(code,modality),provenance:{kind:'none',reviewStatus:'unavailable',id:null,ruleVersion:catalog.version,ruleIds:[]},
    normalization,audio:{status:'unavailable',reason:'No authenticated source-media verification in the local helper.'},
    uncertainty:[locale.uncertainty],providerCalls:0,learningEvidenceCreated:false,masteryUpdated:false,savedAnnotationStatus:'server-binding-required',
    lexical:{status:'unavailable',senseSelection:'unresolved',entries:[],outputLanguage:output,providerCalls:0,reason:'server-local-dictionary-required'},
    morphology:{status:'unavailable',provider:null,candidates:[],providerCalls:0,reason:code==='ar'?'server-lexama-required':'construction-dependent'}};
  if(match){
    const {entry}=match;Object.assign(value,{status:'curated-only',analysisStatus:'authored-hypothesis'});
    value.provenance={kind:'authored-fixture',reviewStatus:'draft-unreviewed',id:entry.id,constructionId:entry.constructionId,ruleVersion:catalog.version,ruleIds:[entry.constructionId]};
    value.candidates=entry.candidates.map(c=>({...clone(c),sourceSpans:clone(targets),label:output==='en'?c.label:null,labelLanguage:output==='en'?'en':null,reason:output==='en'?(c.reason??null):null,reviewStatus:'draft-unreviewed',confidence:null}));
    value.cues=fixtureCues(source,match,targets[0],output);
    if(output==='en'){
      Object.assign(value,{meaning:entry.meaning,meaningKind:'authored-lexical',lexicalMeaningStatus:'curated-only',explanation:entry.explanation});
      value.translationAlignment=[{sourceSpans:clone(targets),meaning:entry.meaning,outputLanguage:output,kind:'expression-level',wordByWord:false}];
    }else Object.assign(value,{outputStatus:'partial-lexical-translation-unavailable',explanation:locale.fixtureOutputUnavailable});
  }
  if(hypotheses.length){
    value.hypotheses=clone(hypotheses);value.analysisStatus='local-construction-hypotheses';
    value.provenance.ruleIds=[...new Set([...value.provenance.ruleIds,...hypotheses.map(h=>h.ruleId)])];
    if(!match){
      Object.assign(value,{status:'supported-hypothesis',meaning:hypotheses[0].meaning,meaningKind:'construction',explanation:hypotheses[0].explanation});
      Object.assign(value.provenance,{kind:'local-construction-rules',reviewStatus:'draft-unreviewed',id:hypotheses[0].ruleId,constructionId:hypotheses[0].constructionId});
    }else if(output!=='en')Object.assign(value,{meaning:hypotheses[0].meaning,meaningKind:'construction',explanation:hypotheses[0].explanation+' '+locale.fixtureOutputUnavailable});
    if(!match||output!=='en'){value.candidates=hypotheses.flatMap(h=>clone(h.candidates));value.cues=hypotheses.flatMap(h=>clone(h.cues));}
  }
  if(value.status==='fallback')value.explanation=locale.unavailable;
  if(variant==='gloss-only'){
    value.cues=[];value.explanation=null;value.candidates=[];
    value.hypotheses=value.hypotheses.map(h=>({ruleId:h.ruleId,constructionId:h.constructionId,reviewStatus:h.reviewStatus}));
    value.morphology={status:'withheld-by-assistance-condition',candidates:[],providerCalls:0};
    value.lexical={status:'withheld-by-assistance-condition',entries:[],providerCalls:0};
  }else if(variant==='gloss-highlight'){
    value.explanation=null;for(const cue of value.cues){cue.supports=null;cue.supportsLanguage=null;}
    value.candidates=value.candidates.map(c=>Object.fromEntries(Object.entries(c).filter(([key])=>['id','status','sourceSpans','reviewStatus','confidence'].includes(key))));
    value.hypotheses=value.hypotheses.map(h=>({ruleId:h.ruleId,constructionId:h.constructionId,reviewStatus:h.reviewStatus}));
    value.morphology={status:'withheld-by-assistance-condition',candidates:[],providerCalls:0};
    value.lexical={status:'withheld-by-assistance-condition',entries:[],providerCalls:0};
  }
  return value;
}

export function checkContextual(view,source,range,options={}){
  const expectedModality=options.modality??'reading',expectedVariant=options.variant??'gloss-highlight';
  const output=languageCode(options.outputLanguage??source.explanationLanguage??source.outputLanguage??source.language);
  const {selection,targets}=contextualTargets(source.text,range,options.targetSpans??range.targetSpans);
  if(view?.schemaVersion!==1||view.learningEvidenceCreated!==false||view.masteryUpdated!==false||view.providerCalls!==0||
     !modalities.includes(view.modality)||view.modality!==expectedModality||!variants.includes(view.variant)||view.variant!==expectedVariant||
     view.language!==languageCode(source.language)||view.outputLanguage!==output||
     !same(view.selection,selection)||!same(view.targetSpans,targets)||!same(view.sourceSpans,targets)||
     view.sourceSnapshotHash!==sourceDigest(source.text))fail('This explanation has a different source, language, modality, variant or selection.');
  if(!same(view.normalization,contextualNormalization(source.text).mapping))fail('Invalid normalized-to-original source map.');
  const current=source._nabu,binding=view.binding;
  if(current){
    if(!binding||typeof current.documentId!=='string'||!current.documentId||!Number.isSafeInteger(current.revision)||current.revision<1||
       !/^[a-f0-9]{64}$/u.test(current.sourceHash??'')||!current.sourceRef||typeof current.sourceRef.contentId!=='string'||!current.sourceRef.contentId||
       !Number.isSafeInteger(current.sourceRef.version)||current.sourceRef.version<1||current.sourceRef.language!==view.language||
       binding.documentId!==current.documentId||binding.revision!==current.revision||binding.sourceHash!==current.sourceHash||
       !binding.sourceRef||!sameSourceRef(binding.sourceRef,current.sourceRef))fail('Missing or stale complete source revision binding.');
  }else if(binding)fail('A connected response cannot be applied to an unbound source.');
  if(!['fallback','curated-only','supported-hypothesis','analysis-candidates','unreviewed-annotation','provider-hypothesis'].includes(view.status)||
     !Array.isArray(view.cues)||!Array.isArray(view.candidates)||!Array.isArray(view.hypotheses)||!Array.isArray(view.translationAlignment)||
     view.provenance?.reviewStatus!==(view.status==='fallback'?'unavailable':'draft-unreviewed'))fail('Invalid contextual response schema.');
  if(!['draft-localized','partial-lexical-translation-unavailable','available-unreviewed'].includes(view.outputStatus)||
     !(view.meaning===null||typeof view.meaning==='string')||!(view.explanation===null||typeof view.explanation==='string')||
     ![null,'construction','authored-lexical','saved-annotation','provider-contextual'].includes(view.meaningKind)||
     !Array.isArray(view.provenance.ruleIds)||view.provenance.ruleIds.some(id=>typeof id!=='string'||!id)||
     !same(view.capabilities,contextualCapabilities(view.language,view.modality)))fail('Invalid contextual capability or output contract.');
  if(view.evidenceMode!==(view.modality==='listening'?'transcript':'source-text'))fail('Invalid evidence modality.');
  if(view.variant==='gloss-only'&&(view.cues.length||view.explanation!==null||view.candidates.length||view.morphology?.candidates?.length||view.morphology?.units?.length||view.lexical?.entries?.length||view.savedAnnotations)||
     view.variant==='gloss-highlight'&&(view.explanation!==null||view.cues.some(c=>c.supports!=null)||
       view.candidates.some(c=>Object.keys(c).some(k=>!['id','status','sourceSpans','reviewStatus','confidence'].includes(k)))||
       view.morphology?.candidates?.length||view.morphology?.units?.length||view.lexical?.entries?.length||view.savedAnnotations)||
     view.variant!=='gloss-highlight-rule'&&view.hypotheses.some(h=>Object.keys(h).some(k=>!['ruleId','constructionId','reviewStatus'].includes(k))))fail('Response exposes the wrong assistance condition.');
  const validateSpan=(item)=>{if(!validSpan(source.text,item?.start,item?.end)||item.text!==source.text.slice(item.start,item.end)||(item.offsetUnit??'utf16')!=='utf16')fail('The evidence span or cue does not match the original source.');};
  let nodes=0;
  const walk=(item,depth=0)=>{
    if(depth>20||++nodes>20000)fail('Contextual response exceeds validation bounds.');
    if(!item||typeof item!=='object')return;
    if(Array.isArray(item)){for(const child of item)walk(child,depth+1);return;}
    if('start' in item||'end' in item)validateSpan(item);
    for(const key of ['sourceSpans','targetSpans','focusSpans'])if(key in item){if(!Array.isArray(item[key])||!item[key].length||item[key].length>16)fail('Invalid evidence span collection.');for(const s of item[key])validateSpan(s);}
    if(item.label!=null&&item.labelLanguage!==view.outputLanguage)fail('Untranslated candidate label.');
    if(item.supports!=null&&item.supportsLanguage!==view.outputLanguage)fail('Untranslated cue explanation.');
    for(const [key,value] of Object.entries(item)){if(['__proto__','constructor','prototype'].includes(key))fail('Unsafe response property.');walk(value,depth+1);}
  };
  walk(view.cues);walk(view.candidates);walk(view.hypotheses);walk(view.translationAlignment);walk(view.morphology);walk(view.lexical);
  for(const cue of view.cues)if(!['requires','supports'].includes(cue.force)||typeof cue.type!=='string'||!cue.type)fail('Invalid cue force or type.');
  for(const candidate of view.candidates)if(typeof candidate.id!=='string'||!candidate.id||!['unresolved','supported','favored','disfavored'].includes(candidate.status))fail('Invalid candidate.');
  for(const alignment of view.translationAlignment)if(alignment.wordByWord!==false||alignment.kind!=='expression-level'||alignment.outputLanguage!==output)fail('Invalid translation alignment.');
  return view;
}
