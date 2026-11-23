/** Portable, fixture-only fallback. Never synthesize grammar for unseen text. */
import registry from './contextual-grammar-fixtures.json' with {type:'json'};
import {languages, languageCode, validSpan} from './lexa-core.js';

const escapeHTML = value => String(value??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sourceSlice = (text,a,b) => text.slice(a,b);
const findAll = (s,part) => {const out=[];let i=-1;while((i=s.indexOf(part,i+1))>=0)out.push(i);return out;};
const known=new Set(languages.map(x=>x.code));
if(new Set(registry.entries.map(x=>x.language)).size!==known.size ||
   registry.entries.some(x=>!known.has(x.language)))throw Error('Contextual example coverage differs from the language registry.');

export function contextualProjection(source,range,variant='gloss-highlight',modality='reading'){
  if(!validSpan(source.text,range.start,range.end))throw Error('Select a current expression.');
  const code=languageCode(source.language);
  if(!known.has(code))throw Error('Unsupported source language.');
  if(!['gloss-only','gloss-highlight','gloss-highlight-rule'].includes(variant))throw Error('Invalid comparison condition.');
  const target={start:range.start,end:range.end,text:sourceSlice(source.text,range.start,range.end),offsetUnit:'utf16'};
  let match=null;
  for(const entry of registry.entries.filter(e=>e.language===code)){
    for(const base of findAll(source.text,entry.frame)){
      for(const inner of findAll(entry.frame,entry.target)){
        if(base+inner===range.start&&range.end===range.start+entry.target.length){match={entry,base};break;}
      }
      if(match)break;
    }
    if(match)break;
  }
  const capabilities={
    meaning:'curated-only',grammar:'curated-only',audio_alignment:'unavailable',evaluation:'fallback'
  };
  const result={schemaVersion:1,language:code,modality,variant,selection:target,targetSpans:[target],
    meaning:null,candidates:[],cues:[],explanation:null,translationAlignment:[],status:'fallback',
    capabilities:modality==='reading'?capabilities:{meaning:'fallback',grammar:'unavailable',audio_alignment:'unavailable',evaluation:'fallback'},
    provenance:{kind:'none',reviewStatus:'unavailable',id:null},audio:{status:'unavailable',reason:'No verified source cue.'},
    learningEvidenceCreated:false,masteryUpdated:false};
  if(!match||modality!=='reading')return result;
  const {entry,base}=match;
  result.status='curated-only';
  result.meaning=entry.meaning;
  result.candidates=entry.candidates;
  result.provenance={kind:'authored-fixture',reviewStatus:'draft-unreviewed',id:entry.id,constructionId:entry.constructionId};
  result.translationAlignment=[{sourceSpans:[target],meaning:entry.meaning,kind:'expression-level',wordByWord:false}];
  if(variant!=='gloss-only')result.cues=entry.cues.map(cue=>{
    let at=-1;
    if(['morphology','clitic','particle'].includes(cue.type)) {
      const within=entry.target.indexOf(cue.text);
      if(within>=0)at=range.start+within;
    }
    if(at<0)at=base+findAll(entry.frame,cue.text)[cue.nth??0];
    if(!Number.isSafeInteger(at)||at<0||sourceSlice(source.text,at,at+cue.text.length)!==cue.text)
      throw Error('The authored cue does not match the source.');
    return {start:at,end:at+cue.text.length,text:cue.text,type:cue.type,force:cue.force,supports:cue.why};
  });
  if(variant==='gloss-highlight-rule')result.explanation=entry.explanation;
  return result;
}

export function checkContextual(view,source,range){
  if(view?.schemaVersion!==1||view.learningEvidenceCreated!==false||view.masteryUpdated!==false||
    view.selection?.start!==range.start||view.selection?.end!==range.end||
    view.selection.text!==source.text.slice(range.start,range.end)||
    (view.binding&&(view.binding.documentId!==source._nabu?.documentId||
       view.binding.revision!==source._nabu?.revision||view.binding.sourceHash!==source._nabu?.sourceHash)))
    throw Error('This explanation belongs to another source revision.');
  for(const cue of view.cues??[]){
    if(!validSpan(source.text,cue.start,cue.end)||cue.text!==source.text.slice(cue.start,cue.end))
      throw Error('The evidence cue does not match the original text.');
  }
  return view;
}
export function contextualMarkup(view){
  const cues=(view.cues??[]).map(c=>'<li><mark dir="auto">'+escapeHTML(c.text)+'</mark> <small>'+
    escapeHTML(c.force==='requires'?'Required by construction':'Favors a reading')+'</small> · '+
    escapeHTML(c.supports)+'</li>').join('');
  return '<section class="nabu-contextual"><p class="nabu-structure-source" dir="auto">'+escapeHTML(view.selection.text)+'</p>'+
    '<p><strong>Here: '+escapeHTML(view.meaning??'Occurrence-specific meaning unavailable')+'</strong></p>'+
    (cues?'<ul aria-label="Relevant cues">'+cues+'</ul>':'')+
    (view.explanation?'<p>'+escapeHTML(view.explanation)+'</p>':'')+
    (view.candidates?.length>1?'<details><summary>Other possible readings</summary><ul>'+
      view.candidates.map(c=>'<li>'+escapeHTML(c.label)+' · '+escapeHTML(c.status)+
      (c.reason?' · '+escapeHTML(c.reason):'')+'</li>').join('')+'</ul></details>':'')+
    '<small>'+escapeHTML(view.provenance?.reviewStatus||'unavailable')+
    ' · '+escapeHTML(view.status)+' · no mastery update</small></section>';
}
