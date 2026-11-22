import {validSpan, sameSourceRef} from './lexa-core.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function lexamaMarkup(view){
  const model=view.lexama;
  if(!model)return '';
  return '<div class="lexama-meta"><span class="lexama-badge">LEXAMA 0.3</span><span>Local analysis · no provider calls</span></div>'+
    (view.language==='ar'?'<div class="lexama-profiles" aria-label="Arabic analysis profile">'+[['msa','Standard Arabic'],['levantine','Levantine · experimental']].map(([code,label])=>
      '<button class="btn" data-nabu="lexama-profile" data-profile="'+code+'" aria-pressed="'+(model.profile===code)+'">'+label+'</button>').join('')+'</div>':'')+
    '<p class="lexama-caption">'+(model.dictionaryOnly?'Dictionary lookup · '+model.senses.length+' sense candidate':model.candidates.length+' compatible reading')+(model.candidates.length===1?'':'s')+(model.candidates.length>1?' · choose one to inspect':'')+'</p>'+
    '<div class="lexama-candidates '+(model.candidates.length===1?'lexama-single':'')+'">'+model.candidates.map(c=>'<button data-nabu="lexama-choice" data-choice="'+c.index+'" aria-pressed="'+(model.choice===c.index)+'"><b dir="auto">'+esc(c.lemma)+'</b><span>'+esc(c.label)+'</span>'+(c.contextScore?'<small>'+c.contextScore+' context clue'+(c.contextScore===1?'':'s')+' · provisional</small>':'')+'</button>').join('')+'</div>';
}

function evidenceLink(url,label){
  try{const parsed=new URL(url);if(parsed.protocol==='https:'&&['en.wiktionary.org','creativecommons.org'].includes(parsed.hostname))return '<a href="'+esc(parsed.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';}catch{}
  return '';
}
function sensesMarkup(view){
  const model=view.lexama;
  if(!model)return '';
  if(!model.dictionaryOnly&&!model.candidates.length)return '<p class="lexama-caption">No analysis in this profile for this selection. The original source is preserved.</p>';
  if(!model.dictionaryOnly&&model.choice===null)return '<p class="lexama-caption">Multiple analyses remain open. Selecting one explores a possibility.</p>';
  if(!model.senses.length)return '<p class="lexama-caption">No dictionary match for this selection or analysis. No meaning has been invented.</p>';
  const card=s=>'<article><strong>'+esc(s.gloss||s.id)+'</strong>'+(s.definition!==s.gloss?'<p>'+esc(s.definition)+'</p>':'')+
    '<p class="lexama-caption"><span dir="auto">'+esc((s.canonicalForms??[s.lemma]).join(' · '))+'</span> · '+esc(s.pos)+' · '+esc(s.variety)+(s.language==='ar'?' · variety unspecified':s.language==='zh'?' · inspect source for Chinese variety':'')+(s.tags?.length?' · '+esc(s.tags.join(', ')):'')+'</p>'+
    (s.contextMatches.length?'<p class="lexama-clues">Context clues: <span dir="auto">'+esc(s.contextMatches.join(' · '))+'</span></p>':'')+
    '<details><summary>Source & evidence</summary>'+s.examples.map(e=>'<blockquote dir="auto">'+esc(e.text)+'</blockquote><small>'+esc(e.kind)+' · '+esc(e.reference)+'</small>').join('')+
    (s.via?.length?'<p>Source spelling link: '+s.via.map(v=>evidenceLink(v.sourceUrl,v.from+' → '+v.target)).join(' · ')+'</p>':'')+'<p>'+esc(s.source.title)+' · '+esc(s.source.license)+'</p><p>'+[evidenceLink(s.sourceUrl,'Dictionary entry'),evidenceLink(s.historyUrl,'Contributors'),evidenceLink(s.source.licenseUrl,'License')].filter(Boolean).join(' · ')+'</p><p>Review: '+esc(s.reviewStatus)+'</p><small>Sense ID: '+esc(s.id)+'<br>Snapshot: '+esc(s.source.version)+'</small></details></article>';
  return '<section class="lexama-senses"><h3>Meaning & evidence</h3><p class="lexama-caption">English glosses · possible meanings, not a selected interpretation</p>'+model.senses.slice(0,8).map(card).join('')+
    (model.senses.length>8?'<details><summary>Show '+(model.senses.length-8)+' more senses</summary>'+model.senses.slice(8).map(card).join('')+'</details>':'')+
    '<small>Dictionary evidence is separate from morphological analysis and learner knowledge. Doha Dictionary is not connected.</small></section>';
}

function rootMarkup(view){
  const root=view.rootAndPattern;
  if(!view.lexama||!root)return '';
  const scope=view.scope??view.selection;
  let at=scope.start, parts='';
  for(const span of root.radicalSpans??[]){
    parts+=esc(scope.text.slice(at-scope.start,span.start-scope.start))+'<mark>'+esc(span.text)+'</mark>';
    at=span.end;
  }
  parts+=esc(scope.text.slice(at-scope.start));
  return '<div class="lexama-root"><div><small>Root & pattern · candidate</small><p dir="rtl">'+esc(root.root.join(' · '))+' <span>'+esc(root.pattern||'')+'</span></p></div><div dir="rtl" aria-label="Root letters in the original word">'+parts+'</div></div>';
}

export function checkStructure(value,source,range){
  const fail=()=>{throw Error('This structure view does not match the selected source. Select the expression again.');};
  const binding=value?.binding, expected=source._nabu, scope=value?.scope??value?.selection;
  if(value?.schemaVersion!==1||!binding||!expected||binding.documentId!==expected.documentId||
     binding.revision!==expected.revision||binding.sourceHash!==expected.sourceHash||
     (binding.sourceRef&&!sameSourceRef(binding.sourceRef,expected.sourceRef))||
     value.selection?.start!==range.start||value.selection?.end!==range.end||
     value.selection.text!==source.text.slice(range.start,range.end)||!scope||
     !validSpan(source.text,scope.start,scope.end)||scope.start>range.start||scope.end<range.end||
     scope.text!==source.text.slice(scope.start,scope.end)||!Array.isArray(value.units)||
     !value.units.length||value.units.length>32||value.learningEvidenceCreated!==false)fail();
  let cursor=scope.start;const ids=new Set();
  for(const unit of value.units){
    if(!unit||typeof unit.id!=='string'||ids.has(unit.id)||unit.start<cursor||
       !validSpan(source.text,unit.start,unit.end)||unit.end>scope.end||
       unit.text!==source.text.slice(unit.start,unit.end))fail();
    ids.add(unit.id);cursor=unit.end;
  }
  if((value.alignment??[]).some(a=>!Array.isArray(a.unitIds)||a.unitIds.some(id=>!ids.has(id))))fail();
  if(value.lexama){
    const model=value.lexama;
    if((value.language==='ar'&&!['msa','levantine'].includes(model.profile))||(value.language!=='ar'&&model.profile!==null)||!Array.isArray(model.candidates)||model.candidates.length>32||
      (model.choice!==null&&(!Number.isInteger(model.choice)||model.choice<0||model.choice>=model.candidates.length))||
      model.candidates.some((c,i)=>c.index!==i||typeof c.id!=='string')||!Array.isArray(model.senses))fail();
    let radicalCursor=scope.start;
    for(const span of value.rootAndPattern?.radicalSpans??[]){
      if(!validSpan(source.text,span.start,span.end)||span.start<radicalCursor||span.end>scope.end||span.text!==source.text.slice(span.start,span.end))fail();
      radicalCursor=span.end;
    }
  }
  return value;
}

export function structureMarkup(view,active){
  const selected=view.units.find(u=>u.id===active)||
    view.units.find(u=>u.start===view.selection.start&&u.end===view.selection.end)||view.units[0];
  const root=view.rootAndPattern, scope=view.scope??view.selection;
  const alternatives=(view.alternatives??[]).filter(a=>a.unit===selected.id);
  const wider=scope.start!==view.selection.start||scope.end!==view.selection.end;
  return '<div class="nabu-structure">'+lexamaMarkup(view)+'<p class="nabu-structure-source" dir="auto">'+esc(view.selection.text)+'</p>'+rootMarkup(view)+
    (wider?'<p class="nabu-scope"><b>Read together</b> <span dir="auto">'+esc(scope.text)+'</span><br>'+esc(scope.reason)+'</p>':'')+
    '<div class="nabu-structure-pieces" dir="'+(view.language==='ar'?'rtl':'auto')+'" role="group" aria-label="Pieces of the selected expression">'+view.units.map(u=>
      '<button class="nabu-piece" data-nabu="structure-unit" data-unit="'+esc(u.id)+'" aria-pressed="'+(selected.id===u.id)+'"><strong dir="auto">'+esc(u.text)+'</strong><span dir="auto">'+esc(u.label)+'</span></button>').join('')+'</div>'+
    '<div class="nabu-structure-detail" aria-live="polite"><h3>'+esc(selected.label)+'</h3><p>'+esc(selected.detail)+'</p>'+
    (root&&selected.id==='stem'?'<p>Root <b dir="rtl">'+esc(root.root.join(' · '))+'</b> · Candidate pattern <b dir="rtl">'+esc(root.pattern)+'</b></p><p>The root and pattern work together inside the stem.</p>'+
      (view.mnemonic?'<details><summary>Memory aid</summary><p>'+esc(view.mnemonic)+'</p></details>':''):'')+
    (alternatives.length?'<ul>'+alternatives.map(a=>'<li><strong>'+esc(a.reading)+'</strong> · '+esc(a.condition)+'</li>').join('')+'</ul>':'')+'</div>'+
    (view.alignment?.length?'<div class="nabu-alignment" aria-label="One possible English alignment">'+view.alignment.map(a=>'<span class="'+(a.unitIds.includes(selected.id)?'active':'')+'" lang="'+esc(a.language)+'">'+esc(a.text)+'</span>').join('')+'</div>':'')+
    (view.interpretation?'<p>'+esc(view.interpretation)+'</p>':'')+
    (view.units.length>1?'<button class="btn" data-nabu="puzzle-source">Reassemble these pieces</button>':'')+sensesMarkup(view)+'<p class="nabu-structure-boundary">'+esc((view.uncertainty??[]).join(' '))+'</p><small>'+esc(view.lexama?'Lexama · '+view.status+' · English · no mastery update':view.status==='authored-hypothesis'?'Authored hypothesis · English · awaiting linguistic review':'Exact source selection')+'</small></div>';
}
