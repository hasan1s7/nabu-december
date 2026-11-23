/* Nabu integration for the mechanically recovered Lexa two-panel reader.
   Cards and manual marks stay annotations. No learner outcomes are synthesized. */
var nabuStandalone=location.protocol==='file:'||document.documentElement.hasAttribute('data-standalone');
var nabuLastMark=null;
var scribeScope='selection',nabuPresented=new Map(),nabuLegacyLines=new WeakMap();
var nabuGuestKey='nabu-lexa:guest-v1',nabuStatus='Guest · saved in this browser',nabuCaps=null;
var nabuGuestBlocked=null,nabuConnectSequence=0,nabuHistoricalVisible=[],nabuPendingGeneration=null;
var nabuAuthSequence=0,nabuAuthBusy=false,nabuStructure=null,nabuStructureSequence=0;
var nabuContextSequence=0,nabuContextHighlight=[],nabuContextActive=null;
var nabuJob=null,nabuExposure=new Map(),nabuExposureError='',nabuConnected=false,nabuPositionTimer=null,nabuRestoreFocus=null,nabuSelectionKind='line';
var nabuOriginalRender=render,nabuOriginalCard=renderCard,nabuOriginalLine=renderLine,nabuOriginalText=renderText,nabuOriginalLayout=renderLayout,nabuOriginalSubj=subj,nabuOriginalSelect=select;
var nabuClone=function(v){return JSON.parse(JSON.stringify(v));};
LANGUAGES=N.languages.map(function(l){return l.name;}).concat('Other');
scriptOf=N.scriptOf;
okUrl=N.safeSourceUrl;
keyOf=function(s,script){return N.termKey(s,script,cur()&&cur().language);};
analyze=function(text,script,language){return N.analyzeSourceText(text,script,language||(cur()&&cur().language));};
detectLang=function(text){return /\p{L}/u.test(text)?'latin':null;};
languageOf=function(){return 'Other';};
var nabuClient=new LexaClient({
  onAccountChanged:function(next,prior){
    nabuConnected=false;nabuCaps=null;nabuExposure.clear();nabuPresented.clear();nabuLastMark=null;scribeScope='selection';nabuExposureError='';nabuJob=null;nabuHistoricalVisible=[];nabuPendingGeneration=null;nabuStructure=null;nabuPuzzle=null;
    var dialog=$('#nabu-dialog');if(dialog){dialog.hidden=true;dialog.innerHTML='';}nabuRestoreFocus=null;clearTimeout(nabuPositionTimer);
    if(prior.user||next.user){state=nabuNormalize(N.emptyState());peek=null;study=null;span=null;layoutOpen='';drop='';confirmAct='';A=null;sel=null;selLine=null;tlines=[];editing=false;busy=null;lineBusy=false;chatBusy=false;blobs={};nabuStatus=next.user?'Loading this account…':'Signed out';render();}
  },
  onStatus:function(message){nabuStatus=message==='saved'?'Saved to this account':message==='saving'?'Saving…':message;nabuBar();},
  onCanonical:function(result,sent){
    var before=cur(),oldText=before&&before.text,oldId=before&&before.id;
    state=nabuNormalize(N.mergeCanonical(state,sent,result.state));
    var changed=state.texts.some(function(t){return t._nabu&&t._nabu.correction;});
    if(changed&&cur()&&cur().id===oldId&&cur().text===oldText){render();}
    nabuBar();
  }
});

function nabuNormalize(value){
  var s=N.inspectSnapshot(value);s.sys=s.sys==='de'?'de':'en';
  if(new Set(s.texts.map(function(t){return t.id;})).size!==s.texts.length)throw Error('This snapshot has duplicate legacy text IDs. Use an explicit import to preserve and distinguish them.');
  if(!N.languageCode(s.explanationLanguage))s.explanationLanguage=s.sys;
  s.flip=s.flip==null?!!(s.slots&&s.slots.L==='text'):!!s.flip;
  s.slots={L:'card',C:'text'};
  function strings(value){return Array.isArray(value)?value.filter(x=>typeof x==='string'):[];}
  s.cats=Array.isArray(s.cats)?strings(s.cats):['Text type'];
  s.lfl={langs:strings(s.lfl?.langs),tags:strings(s.lfl?.tags||(s.tagFilter?[s.tagFilter]:[]))};
  var studySides={sound:'front',tr:'back',meaning:'back',tag:'back',forms:'back',line:'back',ltr:'back'};
  for(var part of Object.keys(studySides))if(['front','back','off'].includes(s.slay?.sides?.[part]))studySides[part]=s.slay.sides[part];
  s.slay={v:15,sides:studySides};
  s.hid=s.hid||{L:false,R:false};s.unit=['term','line','verse'].includes(s.unit)?s.unit:'line';s.model=s.model||'server';s.sort=s.sort||'opened';s.lsort=s.lsort||'freq';
  ['layouts','lineLay','tagc','positions'].forEach(function(k){s[k]=Object.assign(Object.create(null),s[k]&&typeof s[k]==='object'&&!Array.isArray(s[k])?s[k]:{});});
  s.texts.forEach(function(t){
    ['gloss','status','notes','lines'].forEach(function(k){t[k]=Object.assign(Object.create(null),t[k]&&typeof t[k]==='object'&&!Array.isArray(t[k])?t[k]:{});});
    t.also=strings(t.also);t.title=t.title||'Untitled text';t.sub=t.sub||'';t.tags=Array.isArray(t.tags)?t.tags.filter(function(x){return typeof x==='string';}):[];t.language=t.language||'Other';t.lang=N.languageCode(t.language)?N.scriptOf(t.language,t.text):(['ar','zh','latin'].includes(t.lang)?t.lang:'latin');t.order=t.order||'read';t.size=typeof t.size==='number'&&Number.isFinite(t.size)?Math.max(14,Math.min(56,t.size)):baseSize(t);
    var key=nabuLanguageKey(t);if(!s.layouts[key]||typeof s.layouts[key]!=='object'||Array.isArray(s.layouts[key]))s.layouts[key]=defLayout(t.lang);fixLayout(s.layouts[key],s);
  });
  fixTags(s);
  if(s.view!=='library'&&s.view!=='add'&&!s.texts.some(function(t){return t.id===s.view;}))s.view='library';
  return s;
}
function nabuGuest(){
  var raw=localStorage.getItem(nabuGuestKey),legacy=localStorage.getItem('clickable-reader-v0');
  if(raw||legacy){try{var normalized=nabuNormalize(raw||legacy);nabuGuestBlocked=null;return normalized;}catch(e){nabuGuestBlocked={key:raw?nabuGuestKey:'clickable-reader-v0',raw:raw||legacy};throw e;}}
  return nabuNormalize({v:3,view:'library',sys:'en',seed8:1,seed8b:1,seed9:1,texts:DEFAULTS.map(blank)});
}
load=function(){try{state=nabuGuest();}catch(e){state=nabuNormalize(N.emptyState());storageOk=false;nabuStatus=e.message;}};
save=function(){
  try{
    if(nabuClient.session.user){if(!nabuConnected)throw Error('Wait for this account to finish loading.');nabuClient.saveSnapshot(state).catch(nabuError);}
    else{if(nabuGuestBlocked)throw Error('An unreadable or unsupported guest snapshot is preserved. Export it or archive it in Account & data before saving new work.');localStorage.setItem(nabuGuestKey,JSON.stringify(N.inspectSnapshot(state)));nabuStatus='Guest · saved in this browser';storageOk=true;}
  }catch(e){nabuError(e);}
  nabuBar();
};
function nabuError(error){if(error.code==='LEXA_STALE')return;nabuStatus=error.message||'The action could not be completed.';storageOk=error.code!=='LEXA_STORAGE';nabuBar();}
async function nabuFlush(){
  clearTimeout(nabuPositionTimer);
  if(!nabuClient.session.user||!nabuConnected)throw Error('Sign in and wait for your account to load.');
  await nabuClient.saveSnapshot(state);
}
async function nabuConnect(){
  if(nabuStandalone)return;
  var sequence=++nabuConnectSequence;
  try{
    var session=await nabuClient.refreshSession(),epoch=nabuClient.epoch;
    if(sequence!==nabuConnectSequence)return;
    if(!session.user){state=nabuGuest();nabuConnected=false;nabuStatus='Guest · saved in this browser';render();return;}
    var result=await nabuClient.load();if(epoch!==nabuClient.epoch||sequence!==nabuConnectSequence)return;
    var capabilities=await nabuClient.request('/api/lexa/capabilities');if(epoch!==nabuClient.epoch||sequence!==nabuConnectSequence)return;state=nabuNormalize(result.state);nabuCaps=capabilities;
    nabuConnected=true;
    for(var [logical,body] of Object.entries(nabuClient.read(nabuClient.key('commands'))||{})){
      if(logical.startsWith('POST /api/lexa/exposures ')&&body.sourceHash&&body.sourceContentId){
        var ownerDoc=state.texts.find(t=>t._nabu?.documentId===body.documentId);
        nabuExposure.set('recovered:'+body.requestId,{failed:true,body,sourceHash:body.sourceHash,sourceRef:{contentId:body.sourceContentId,version:body.sourceVersion,language:ownerDoc?._nabu?.sourceRef?.language}});
        nabuExposureError='A help display needs reconciliation.';
      }
    }
    var pending=nabuClient.read(nabuClient.key('pending-state')),draft=nabuClient.read(nabuClient.key('draft'));
    if(pending){state=nabuNormalize(draft||pending.state);nabuClient.paused=true;nabuStatus='A previous save needs reconciliation. Export local edits, then retry or reload.';}
    else nabuStatus='Saved to this account';
    if(nabuClient.read(nabuClient.key('pending-import')))nabuStatus='An import needs reconciliation. Retry it in Account & data; the original is preserved.';
    sampleState=nabuCaps.provider&&nabuCaps.provider.available?'ready':'none';
    nabuPendingGeneration=nabuClient.read(nabuClient.key('pending-generation'));if(nabuPendingGeneration)nabuStatus='An unacknowledged generation request is preserved. Reconcile it in Account & data.';
    var last=nabuClient.read(nabuClient.key('last-job'));if(last&&last.id){try{var recovered=await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(last.id));if(epoch!==nabuClient.epoch||sequence!==nabuConnectSequence)return;nabuAcceptJob(recovered.job,epoch,last.id);}catch(e){if(e.code==='LEXA_STALE')return;}}
    render();
  }catch(e){nabuError(e);}
}
function nabuOutput(){return N.languageCode(state.explanationLanguage)||state.sys;}
setSys=function(value){if(!['en','de'].includes(value)||value===state.sys)return false;state.sys=value;save();return true;};
function nabuLanguageKey(T){return ['constructor','prototype','__proto__'].includes(T.language)?'language:'+T.language:T.language;}
layoutOf=function(T){var key=nabuLanguageKey(T);if(!state.layouts[key])state.layouts[key]=defLayout(T.lang);return fixLayout(state.layouts[key]);};
lineLayOf=function(T){var key=nabuLanguageKey(T);if(!state.lineLay[key])state.lineLay[key]={chips:true,m:true,s:true,i:true,help:true};return state.lineLay[key];};
function nabuMark(T,key){var value=T.status[key];return Number.isInteger(value)&&value>=0&&value<=2?value:0;}
var nabuOriginalYtId=ytId;ytId=function(url){try{var parsed=new URL(url);return ['http:','https:'].includes(parsed.protocol)&&['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(parsed.hostname)?nabuOriginalYtId(url):'';}catch(e){return '';}};
function nabuBar(){
  var bar=$('#nabu-bar');if(!bar)return;
  var user=nabuClient.session.user,T=cur(),provider=nabuCaps&&nabuCaps.provider;
  bar.innerHTML='<span class="nabu-status" role="status" aria-live="polite">'+esc((user?user.handle+' · ':'')+nabuStatus)+'</span>'+
    (nabuStandalone?'<button class="btn sm" data-nabu="export-local">Export browser data</button>':'<button class="btn sm" data-nabu="account">'+(user?'Account & data':'Sign in / data')+'</button><a class="btn sm" href="/learn" data-nabu="learn">Nabu Read / Saved / Practice</a>')+
    '<button class="btn sm" data-nabu="puzzle-open">Build with pieces</button>'+
    (!T&&state.view==='library'?'<button class="btn sm" data-nabu="examples">Try a reading example</button>':'')+
    (T&&A?'<label>Help language <select id="nabu-output" aria-label="Explanation language">'+N.languages.map(function(l){return '<option value="'+l.code+'"'+(nabuOutput()===l.code?' selected':'')+'>'+esc(l.name)+'</option>';}).join('')+'</select></label>'+(nabuStandalone?'':'<button class="btn sm" data-nabu="keep">Save source</button><button class="btn sm" data-nabu="practice">Optional practice</button><button class="btn sm" data-nabu="history">Source history</button>'):'')+
    (nabuJob?'<span>'+esc('Help: '+nabuJob.status)+'</span><button class="btn sm" data-nabu="job">Inspect generation</button>'+(['queued','running'].includes(nabuJob.status)?'<button class="btn sm" data-nabu="cancel">Cancel generation</button>':''):'');
  var meta=$('#nabu-source');if(meta){meta.textContent=T?(T._nabu&&T._nabu.correction?'Source corrected. Previous annotations and marks are preserved in source history. ':!N.languageCode(T.language)?'Choose a declared source language to use connected help. ':'')+(A?'Study and Known mark this form throughout this text. ':'')+(provider&&provider.available?'Generated help is unreviewed.':user?'Provider unavailable; reading, notes and manual organization remain available.':(nabuStandalone?'Offline reader · browser-local data':'Guest texts are not uploaded when you sign in.'))+(nabuExposureError?' Help receipt unresolved; optional practice is paused.':''):'';}
}
function nabuSelectedRange(){
  if(!sel)return null;var line=tlines[sel.li];return line&&line.segs.find(function(x){return x.w&&x.n===sel.n;})||null;
}
function nabuRange(){
  if(!A||!cur())return null;
  var S=subj();return S?{start:S.start,end:S.end}:nabuSelectionKind==='text'?{start:0,end:cur().text.length}:nabuSelectedRange();
}
function nabuCacheKey(start,end,language){return 'occ:'+start+':'+end+':'+(language||nabuOutput());}
function nabuAnnotationMatches(T,value,range){
  var meta=value&&value._nabu,source=T&&T._nabu;
  return !!(meta&&source&&meta.sourceRef&&source.sourceRef&&range&&N.validSpan(T.text,range.start,range.end)&&meta.sourceHash===source.sourceHash&&N.sameSourceRef(meta.sourceRef,source.sourceRef)&&meta.start===range.start&&meta.end===range.end&&meta.outputLanguage===nabuOutput()&&(!meta.documentId||meta.documentId===source.documentId));
}
function nabuAnnotationLabel(value){
  if(value?._example)return 'Authored reading · unreviewed · English';
  var meta=value&&value._nabu,language=meta&&N.languages.find(function(l){return l.code===meta.outputLanguage;});
  return meta?'Generated help · unreviewed'+(language?' · '+language.name:''):'Imported or manually supplied help; source context and explanation language are unverified.';
}
function nabuLegacyLineKey(T,line){return line.segs.filter(function(x){return x.w;}).map(function(x){return keyOf(x.s,T.lang);}).join(' ');}
function nabuLegacySubjectKey(T,S){
  if(S.kind==='text'||!S.ix.length)return 'X|all';
  if(S.kind==='span')return 'S|'+S.words.map(function(w){return w.key;}).join(' ');
  if(S.kind==='verse')return 'V|'+S.ix.map(function(i){return nabuLegacyLineKey(T,tlines[i]);}).join('|');
  if(S.kind==='term')return 'T|'+(sel&&sel.key)+'|'+nabuLegacyLineKey(T,tlines[S.ix[0]]);
  return nabuLegacyLineKey(T,tlines[S.ix[0]]);
}
function nabuUniqueLine(T,line){
  if(!line||!A)return false;var counts=nabuLegacyLines.get(A);
  if(!counts){counts=new Map();for(var candidate of tlines){var k=nabuLegacyLineKey(T,candidate);counts.set(k,(counts.get(k)||0)+1);}nabuLegacyLines.set(A,counts);}
  return counts.get(nabuLegacyLineKey(T,line))===1;
}
function nabuUniqueSubject(T,S){
  if(S.kind==='text')return true;
  if(!S.ix.length||!S.ix.every(i=>nabuUniqueLine(T,tlines[i])))return false;
  if(S.kind==='term')return (A.byKey.get(sel?.key)?.count||0)===1;
  return S.kind!=='span'||T.text.indexOf(S.text)===T.text.lastIndexOf(S.text);
}
function nabuAnalysis(T,S){
  if(!S)return null;var value=T.lines[S.sig];
  if(!value&&nabuUniqueSubject(T,S)){var legacy=nabuLegacySubjectKey(T,S);value=T.lines[legacy];}
  return value&&value.v===CARDV&&(!value._nabu||nabuAnnotationMatches(T,value,S))?value:null;
}
function nabuQuestions(T,S){
  if(!S||!T.qa)return [];var values=T.qa[S.sig]||(nabuUniqueSubject(T,S)&&T.qa[nabuLegacySubjectKey(T,S)])||[];
  return Array.isArray(values)?values.filter(function(value){return value&&typeof value.q==='string'&&typeof value.a==='string'&&(!value._nabu||nabuAnnotationMatches(T,value,S));}):[];
}
function nabuLineHelp(T,line){
  var sig=lineSig(line,T),legacy=nabuLegacyLineKey(T,line),value=T.lt&&(T.lt[sig]||(nabuUniqueLine(T,line)&&T.lt[legacy]));
  if(typeof value==='string')return {text:value};
  if(value&&typeof value.text==='string'&&(!value._nabu||nabuAnnotationMatches(T,value,line)))return value;
  var analysis=T.lines[sig]||(nabuUniqueLine(T,line)&&T.lines[legacy]);
  return analysis&&analysis.v===CARDV&&(!analysis._nabu||nabuAnnotationMatches(T,analysis,line))?{text:analysis.m,_nabu:analysis._nabu}:null;
}
function nabuNote(T,key){
  var r=nabuSelectedRange();if(!r)return '';
  return T.notes['note:'+r.start+':'+r.end]??(A.byKey.get(key)?.count===1?T.notes[key]:'')??'';
}
function nabuLinks(T,r){
  var sheet=$('#sheet');if(!sheet)return;
  for(var el of sheet.querySelectorAll('.nabu-partner')){el.classList.remove('nabu-partner');el.removeAttribute('aria-description');}
  if(!T||!r||!exampleFor(T,r))return;
  var view=offlineStructure(T,r),selected=view.units.find(u=>u.start===r.start&&u.end===r.end);
  if(!selected)return;
  var linked=new Set(view.alignment.filter(a=>a.unitIds.includes(selected.id)).flatMap(a=>a.unitIds));
  for(var unit of view.units)if(linked.has(unit.id)&&unit!==selected){
    for(var el of sheet.querySelectorAll('.t[data-start]'))if(+el.dataset.start>=unit.start&&+el.dataset.end<=unit.end){el.classList.add('nabu-partner');el.setAttribute('aria-description','Linked to the selected expression');}
  }
}
function nabuCard(T,key,range){
  var t=A&&A.byKey.get(key),r=range||(t&&t.occurrences&&t.occurrences[0]);
  if(r){var exact=T.gloss[nabuCacheKey(r.start,r.end)];if(nabuAnnotationMatches(T,exact,r))return {...(exact.lexicalId?.startsWith('lexical:')?T.lexicalFacts?.[exact.lexicalId]:{}),...exact};}
  if(r){var authored=exampleCard(T,r,nabuOutput());if(authored)return authored;}
  var legacy=T.gloss[key];
  return legacy&&!legacy._nabu&&t&&t.count===1?legacy:null;
}
lineSig=function(l){return 'line:'+l.start+':'+l.end+':'+nabuOutput();};
subj=function(){
  var S=nabuOriginalSubj();if(!S)return null;S.legacySig=S.sig;var T=cur(),start,end;
  if(S.kind==='term'){var r=nabuSelectedRange();if(!r)return null;start=r.start;end=r.end;}
  else if(S.kind==='span'){
    var xs=tlines.flatMap(function(l){return l.segs;}).filter(function(x){return x.w&&x.n>=span.a&&x.n<=span.b;});if(!xs.length)return null;start=xs[0].start;end=xs[xs.length-1].end;
  }else{start=tlines[S.ix[0]].start;end=tlines[S.ix[S.ix.length-1]].end;}
  if(!N.validSpan(T.text,start,end))return null;S.start=start;S.end=end;S.text=T.text.slice(start,end);S.sig=S.kind+':'+start+':'+end+':'+nabuOutput();return S;
};
needsCard=function(t){var g=nabuCard(cur(),t.key);return !g||(!g._nabu&&!g._example);};
render=function(){nabuOriginalRender();nabuRestorePosition();nabuBar();applySys();};
renderCard=function(){
  nabuOriginalCard();var T=cur(),r=nabuSelectedRange(),g=T&&sel&&nabuCard(T,sel.key,r),el=$('#card');nabuLinks(T,subj()?.kind==='term'?r:null);if(!el||!sel||subj()?.kind!=='term'){nabuPresent('dictionary',[]);return;}
  var matched=r&&exampleFor(T,r);
  if(matched?.entry.alternatives?.length)el.insertAdjacentHTML('beforeend','<p class="nabu-ambiguity">Who spoke? Both “I spoke” and “you spoke” remain possible here.</p>');
  if(r)el.insertAdjacentHTML('beforeend','<button class="btn wide" data-nabu="contextual">Meaning here · contextual cues</button><button class="btn wide" data-nabu="structure">Lexama · See the pieces</button>');
  if(!nabuStandalone)el.insertAdjacentHTML('beforeend','<button class="btn wide" data-nabu="term"'+(sampleState==='ready'?'':' disabled')+'>'+(g&&g._nabu?'Regenerate':'Generate')+' this term card in '+esc(N.languages.find(function(x){return x.code===nabuOutput();}).name)+'</button>');
  if(g){var why=g._example?exampleFor(T,r)?.entry.reason:g._nabu?.context?'The explanation used source offsets '+g._nabu.context.start+'–'+g._nabu.context.end+'.':'This card belongs to the selected occurrence.';
    el.insertAdjacentHTML('beforeend','<details class="nabu-why"><summary>Why this answer?</summary><p>'+esc(why)+'</p></details><p class="nabu-annotation">'+(g._example?'Authored reading · unreviewed · English':g._nabu?'Unreviewed annotation for this occurrence. Stored metadata is not assessment evidence.':'Imported or manually supplied annotation; occurrence context and explanation language have not been verified.')+'</p>');}
  if(nabuLastMark?.id===T.id&&nabuLastMark.form===sel.key&&nabuLastMark.text===T.text)el.insertAdjacentHTML('beforeend','<button class="txtbtn" data-nabu="undo-mark">Undo last mark</button>');
  nabuPresent('dictionary',nabuKeyHelp(r,g));
};
function nabuKeyHelp(range,card){
  if(!range||!card)return [];
  var shown=[['meaning','.kc-tr'],['reading','.c-read'],['grammar','.kc-tag'],['ambiguity','.nabu-ambiguity']]
    .filter(([,selector])=>$('#card '+selector)?.textContent.trim()).map(([name])=>name);
  return shown.length?[{range,value:card,part:'key-card:'+shown.join('+')}]:[];
}
renderLine=function(){
  nabuOriginalLine();var T=cur(),S=T&&A&&scribeSubj(),parts=[];
  if(S&&layoutOpen==='scribe'&&$('#lineb')){
    var content=S.kind==='term'?nabuCard(T,sel.key,S):subjRes(T,S);
    if(content)parts.push({range:S,value:content,part:'full-card'});
    for(var answer of nabuQuestions(T,S))parts.push({range:S,value:answer,part:'answer'});
  }
  nabuPresent('scribe',parts);
};
var nabuRows=new Set(),nabuRowObserver=null;
function nabuTextSupport(renew=false){
  var T=cur(),translations=[],readings=[];
  if(T&&A)for(var row of nabuRows){
    if(!row.isConnected)continue;
    var line=tlines[+row.dataset.lineRow];
    if(!line)continue;
    if(T.ltr&&row.querySelector('.ltr')){var value=nabuLineHelp(T,line);if(value?.text)translations.push({range:line,value,part:'line'});}
    for(var ruby of row.querySelectorAll('.t rt')){
      var term=ruby.closest('.t'),r={start:+term.dataset.start,end:+term.dataset.end},key=keyOf(T.text.slice(r.start,r.end),T.lang);
      readings.push({range:r,value:nabuCard(T,key,r),part:'reading'});
    }
  }
  nabuPresent('translation',translations,renew);nabuPresent('transliteration',readings,renew);
}
renderText=function(){
  nabuOriginalText();nabuRowObserver?.disconnect();nabuRowObserver=null;nabuRows.clear();
  var rows=nabuConnected&&$('#sheet')?[...$('#sheet').querySelectorAll('[data-line-row]:has(.ltr,rt)')]:[];
  if(!rows.length||!window.IntersectionObserver){rows.forEach(row=>nabuRows.add(row));nabuTextSupport();return;}
  var observer=new IntersectionObserver(entries=>{
    if(observer!==nabuRowObserver)return;
    for(var entry of entries){if(entry.isIntersecting)nabuRows.add(entry.target);else nabuRows.delete(entry.target);}
    nabuTextSupport();
  });
  nabuRowObserver=observer;rows.forEach(row=>observer.observe(row));
};
renderLayout=function(){
  nabuOriginalLayout();var modal=$('#modal'),T=cur(),studyParts=[],tableParts=[];
  if(modal&&!modal.hidden){
    modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-label',layoutOpen==='study'?'Manual study and organization':layoutOpen==='scribe'?'Full card and Scribe':'Reader layout or annotation table');
    if(layoutOpen==='study'&&study?.mode&&study.i<study.q.length){
      var key=study.q[study.i],r=studyRange(T,key),card=r&&nabuCard(T,key,r);
      for(var side of ['front','back']){
        if(side==='back'&&!study.show)continue;
        var settings=state.slay.sides;
        if(r&&card&&['meaning','tr','forms','tag'].some(k=>settings[k]===side&&({meaning:card.m,tr:card.r,forms:card.d?.length||card.root,tag:card.pos})[k]))studyParts.push({range:r,value:card,part:side});
        if(r&&settings.ltr===side){var line=tlines.find(l=>l.start<=r.start&&r.end<=l.end),translated=line&&nabuLineHelp(T,line);if(translated?.text)studyParts.push({range:line,value:translated,part:side+'-translation'});}
      }
    }
    if(layoutOpen==='table'&&A){
      for(var row of modal.querySelectorAll('tr.jump[data-i]')){
        var t=A.terms[+row.dataset.i],r=t?.occurrences[0],card=r&&nabuCard(T,t.key,r);
        if(card&&[...row.querySelectorAll('td.r')].some(cell=>[card.m,card.r,card.l,card.f,card.pos].some(v=>v&&cell.textContent===v)))tableParts.push({range:r,value:card,part:'term-row'});
      }
      for(var row of modal.querySelectorAll('tr[data-line]')){var line=tlines[+row.dataset.line],value=line&&nabuLineHelp(T,line);if(value?.text&&row.textContent.includes(value.text))tableParts.push({range:line,value,part:'line-row'});}
    }
  }
  nabuPresent('study',studyParts);nabuPresent('table',tableParts);
  if(layoutOpen!=='scribe')nabuPresent('scribe',[]);
};
select=function(key,n,li,tap){if(!sel||sel.n!==n||sel.li!==li)scribeScope='selection';nabuSelectionKind='term';nabuOriginalSelect(key,n,li,tap);nabuRememberPosition();};
var nabuOpenLine=openLine,nabuSetSpan=setSpan;
openLine=function(i,unit,tap){if(selLine!==i||state.unit!==unit)scribeScope='selection';nabuSelectionKind='line';nabuOpenLine(i,unit,tap);nabuRememberPosition();};
setSpan=function(a,b){scribeScope='selection';nabuSelectionKind='span';nabuSetSpan(a,b);nabuRememberPosition();};
var nabuPickText=pickText;
pickText=function(){scribeScope='selection';nabuSelectionKind='text';nabuPickText();nabuRememberPosition();};
function nabuRememberPosition(){
  var T=cur(),r=nabuSelectionKind==='text'?textSubj():nabuRange(),anchor=nabuSelectionKind==='term'?nabuSelectedRange():null;if(!T||!r)return;state.positions[T.id]={start:r.start,end:r.end,unit:state.unit,kind:nabuSelectionKind,span:!!span,sourceAnchor:N.positionAnchor(T),...(anchor?{anchorStart:anchor.start,anchorEnd:anchor.end}:{})};
  // Persist the occurrence before navigation/close, including the guest path.
  // Account writes use the same durable, serialized queue as notes and marks.
  clearTimeout(nabuPositionTimer);save();
}
function nabuRestorePosition(){
  var T=cur(),p=T&&state.positions[T.id];if(!A||!p||!N.validSpan(T.text,p.start,p.end))return;nabuSelectionKind=p.kind||'line';
  if(p.sourceAnchor&&!N.positionAnchorCurrent(p.sourceAnchor,T)){nabuStatus='The saved reading position belongs to a different source revision. Select a current passage; the old position remains in your export.';return;}
  if(!p.sourceAnchor)nabuStatus='Returned to a legacy reading position. Select a passage to bind it to this source.';
  if(p.kind==='text'){sel=null;selLine=null;span=null;markHits();renderCard();return;}
  if(p.kind==='line'&&!p.span){var i=tlines.findIndex(l=>l.start===p.start);if(i>=0){sel=null;selLine=i;state.unit=p.unit;markHits();renderCard();renderLine();return;}}
  for(var li=0;li<tlines.length;li++){var x=tlines[li].segs.find(function(v){return v.w&&v.start===(p.anchorStart??p.start);});if(x){sel={key:keyOf(x.s,T.lang),n:x.n,li:li,show:false};selLine=li;state.unit=p.unit||state.unit;if(p.span){var all=tlines.flatMap(function(l){return l.segs;}).filter(function(v){return v.w&&v.start>=p.start&&v.end<=p.end;});if(all.length)span={a:all[0].n,b:all[all.length-1].n};}markHits();renderCard();renderLine();return;}}
}
async function nabuBeforeCorrection(T){
  try{
    var epoch=nabuClient.epoch,id=T.id,raw=T.text;
    if(nabuClient.session.user){await nabuFlush();T=cur();if(epoch!==nabuClient.epoch||!T||T.id!==id||T.text!==raw)return false;}
    var archive=nabuClient.session.user?nabuClient.key('source-recovery'):'nabu-lexa:guest-source-recovery';var rows=JSON.parse(localStorage.getItem(archive)||'[]');rows.push({at:Date.now(),document:nabuClone(T),position:state.positions[T.id]?nabuClone(state.positions[T.id]):null});localStorage.setItem(archive,JSON.stringify(rows));
    ['gloss','status','lines','notes','lt','qa','gl','ll','tl','lexicalFacts'].forEach(function(k){if(T[k])T[k]={};});
    delete state.positions[T.id];return true;
  }catch(e){nabuError(Error('The previous source could not be archived. Export your work before correcting it.'));return false;}
}
function nabuArtifact(value,part){
  if(value?._example)return 'authored:'+value._example+':v1';
  if(value?._nabu)return value._nabu.jobId+':'+value._nabu.requestItemId;
  if(value?.artifactId)return 'authored:'+value.artifactId+':v'+value.catalogVersion;
  return value?'local:'+N.sourceDigest(value):'local:'+part;
}
function nabuPresent(view,parts,renew=false){
  if(!nabuConnected)return;
  var T=cur(),prior=nabuPresented.get(view)||new Map(),next=new Map();
  for(var {range,value,part} of parts){
    if(!range||!T?._nabu)continue;
    var artifact=nabuArtifact(value,part),key=[T._nabu.documentId,T._nabu.sourceHash,T._nabu.sourceRef?.contentId,range.start,range.end,artifact,part].join('|');
    var presentation=prior.get(key)||crypto.randomUUID();next.set(key,presentation);
    if(!prior.has(key)||renew)nabuRecordExposure(range,T,false,view,part,artifact,presentation);
  }
  nabuPresented.set(view,next);
}
function nabuRecordExposure(range,document,force,view='history',part='archive',artifact='local:history',presentation=''){
  var T=document||cur();if(!nabuConnected||!T||!T._nabu||!T._nabu.sourceRef||!N.validSpan(T.text,range.start,range.end))return;
  var sourceRef=nabuClone(T._nabu.sourceRef),sourceHash=T._nabu.sourceHash,binding={sourceRef:sourceRef,sourceHash:sourceHash};
  var key=JSON.stringify([T._nabu.documentId,sourceHash,sourceRef.contentId,sourceRef.version,sourceRef.language,range.start,range.end,view,part,artifact,presentation]),existing=nabuExposure.get(key);if(existing&&(!existing.complete||(!force&&Date.now()-existing.at<60000)))return;
  var epoch=nabuClient.epoch,body={documentId:T._nabu.documentId,expectedRevision:T._nabu.revision,kind:'support-viewed',start:range.start,end:range.end,view,part,artifactId:artifact,requestId:crypto.randomUUID(),sourceContentId:sourceRef.contentId,sourceVersion:sourceRef.version,sourceHash};
  var pending=nabuClient.command('/api/lexa/exposures',body).then(function(){if(epoch===nabuClient.epoch){nabuExposure.set(key,{...binding,complete:true,at:Date.now()});if([...nabuExposure.values()].every(function(x){return x.complete;}))nabuExposureError='';nabuBar();}}).catch(function(e){if(epoch===nabuClient.epoch){nabuExposure.set(key,{...binding,failed:true,body:body});nabuExposureError=e.message;nabuBar();}});
  nabuExposure.set(key,{...binding,pending:pending,body:body});
}
async function nabuFinishExposures(guard){
  var epoch=nabuClient.epoch;function current(){if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed.'),{code:'LEXA_STALE'});if(guard)guard();}
  await Promise.all([...nabuExposure.values()].filter(function(x){return x.pending;}).map(function(x){return x.pending;}));
  current();
  for(var entry of [...nabuExposure.entries()])if(entry[1].failed){
    current();var body=entry[1].body;
    if(entry[1].historical){await nabuClient.command('/api/circuit/sources/exposure',body,'POST',null,current);}
    else{
      // A variety, file provenance or media correction changes the immutable
      // source reference even when its visible text hash stays identical.
      var original=entry[1],exposureCurrent=function(){current();var T=state.texts.find(function(t){return t._nabu&&t._nabu.documentId===body.documentId&&t._nabu.sourceHash===original.sourceHash&&N.sameSourceRef(t._nabu.sourceRef,original.sourceRef);});if(!T)throw Error('The original source changed and its help receipt remains unresolved. Optional practice is paused; reading, history and export remain available. Viewing history does not resolve this receipt.');return T;};
      var T=exposureCurrent();
      try{await nabuClient.command('/api/lexa/exposures',body,'POST',null,exposureCurrent);}
      catch(e){
        if(e.status!==409||T._nabu.revision===body.expectedRevision)throw e;
        body={...body,expectedRevision:T._nabu.revision,requestId:crypto.randomUUID()};entry[1].body=body;
        await nabuClient.command('/api/lexa/exposures',body,'POST',null,exposureCurrent);
      }
    }
    current();nabuExposure.set(entry[0],{sourceRef:entry[1].sourceRef,sourceHash:entry[1].sourceHash,complete:true,at:Date.now()});
  }
  nabuExposureError='';
}
function nabuRecordHistorical(ref,force){
  if(!ref||!nabuConnected)return;var key='historical:'+ref.contentId+':'+ref.version,prior=nabuExposure.get(key);if(prior&&(!prior.complete||(!force&&Date.now()-prior.at<60000)))return;
  var epoch=nabuClient.epoch,body={sourceRef:ref,kind:'lookup-opened'},pending=nabuClient.command('/api/circuit/sources/exposure',body).then(function(){if(epoch===nabuClient.epoch)nabuExposure.set(key,{complete:true,at:Date.now()});}).catch(function(e){if(epoch===nabuClient.epoch){nabuExposure.set(key,{failed:true,historical:true,body:body});nabuExposureError=e.message;nabuBar();}});nabuExposure.set(key,{pending:pending,body:body,historical:true});
}
function nabuDisplayedSupport(){
  var T=cur(),r=nabuSelectedRange();if(!T||!A)return;
  if(r&&subj()?.kind==='term'&&$('#card')){var g=nabuCard(T,sel.key,r);if(g)nabuPresent('dictionary',nabuKeyHelp(r,g),true);}
  if(layoutOpen==='scribe')renderLine();
  nabuTextSupport(true);
  nabuHistoricalVisible.forEach(function(ref){nabuRecordHistorical(ref,true);});
}
function nabuAssertProvider(T){
  if(!nabuCaps||!nabuCaps.provider||!nabuCaps.provider.available)throw Error('A permitted provider is not configured. Open Build & connection to inspect setup, or continue reading and taking notes. Existing annotations remain available.');
  if(!N.languageCode(T.language)||!T._nabu||!T._nabu.sourceRef)throw Error('Choose a declared source language and save this text before generating help.');
}
function nabuAcceptJob(job,epoch,id){
  if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed. The old result was discarded.'),{code:'LEXA_STALE'});
  if(id&&nabuJob&&nabuJob.id!==id)throw Object.assign(Error('A different generation is now selected. Inspect its receipt.'),{code:'LEXA_STALE'});
  if(!job||typeof job.id!=='string'||!job.id||!Number.isSafeInteger(job.revision)||job.revision<1||!['queued','running','completed','failed','cancelled','uncertain'].includes(job.status)||(id&&job.id!==id))throw Error('The generation receipt could not be verified. Inspect the preserved request before retrying.');
  // A GET that started before cancellation/completion can arrive afterward.
  // It must not move a confirmed terminal state back to running.
  if(nabuJob&&nabuJob.id===job.id&&nabuJob.revision>job.revision)return nabuJob;
  nabuJob=job;return job;
}
async function nabuRunJob(body){
  var epoch=nabuClient.epoch,receipt=await nabuClient.command('/api/lexa/jobs',body);nabuAcceptJob(receipt.job,epoch);nabuBar();
  var id=nabuJob.id,key=nabuClient.key('last-job');nabuClient.persist(key,{...nabuPendingGeneration,id:id,documentId:body.documentId});nabuClient.storage.removeItem(nabuClient.key('pending-generation'));nabuPendingGeneration=null;
  if(nabuJob.status==='completed'){if(!nabuJob.applicableToCurrentSource)throw Error('The recovered result belongs to an earlier source. Inspect its receipt.');return nabuJob;}
  if(nabuJob.status!=='queued')throw Error('The existing generation is '+nabuJob.status+'. Inspect its receipt; it was not dispatched again.');
  var poll=setInterval(async function(){try{var r=await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(id));if(epoch===nabuClient.epoch&&nabuJob&&nabuJob.id===id){nabuAcceptJob(r.job,epoch,id);nabuBar();}}catch(e){}},1000);
  var runBody={expectedRevision:nabuJob.revision};try{
    var done=await nabuClient.command('/api/lexa/jobs/'+encodeURIComponent(id)+'/run',runBody);
    nabuAcceptJob(done.job,epoch,id);
  }catch(e){
    if(epoch!==nabuClient.epoch)throw e;
    try{nabuAcceptJob((await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(id))).job,epoch,id);}catch(ignore){}
    if(!nabuJob||nabuJob.status!=='completed')throw e;nabuClient.reconcileReceipt('/api/lexa/jobs/'+encodeURIComponent(id)+'/run',runBody);
  }finally{clearInterval(poll);if(epoch===nabuClient.epoch)nabuBar();}
  if(nabuJob.status!=='completed')throw Error('Generation is '+nabuJob.status+'. Inspect its receipt before requesting new work.');
  if(!nabuJob.applicableToCurrentSource)throw Error('This result belongs to an earlier source revision. It remains in generation history.');
  return nabuJob;
}
function nabuApplyAnnotations(job,body,targets,T){
  if(!T||!T._nabu||!T._nabu.sourceRef||job.status!=='completed'||!job.applicableToCurrentSource||job.documentId!==T._nabu.documentId||job.sourceHash!==T._nabu.sourceHash||!N.sameSourceRef(job.sourceRef,T._nabu.sourceRef)||job.outputLanguage!==body.outputLanguage||job.task!==body.task)throw Error('The completed result does not match this exact source and output language.');
  if(JSON.stringify(job.items)!==JSON.stringify(body.items))throw Error('The generation receipt does not match the original item identities.');
  var field={'term-cards':'card','context-analysis':'analysis','line-translations':'translation',question:'answer'}[body.task],mapped=N.responseItems(job.result,body.items,field);
  // Validate every mapping before changing any annotation; a bad last item
  // cannot leave a partially applied batch in a later autosave.
  body.items.forEach(function(item,i){
    var target=targets[i],suffix=':'+item.start+':'+item.end+':'+body.outputLanguage,value=mapped.get(item.id);
    if(!target||target.start!==item.start||target.end!==item.end||!N.validSpan(T.text,item.start,item.end))throw Error('The original occurrence mapping is unavailable.');
    if(body.task!=='term-cards'&&(typeof target.sig!=='string'||!target.sig.endsWith(suffix)||!['term','line','verse','span','text'].includes(target.sig.slice(0,-suffix.length))||(body.task==='line-translations'&&target.sig!=='line'+suffix)))throw Error('The result cannot be attached to a different occurrence or help language.');
    if((body.task==='term-cards'||body.task==='context-analysis')?(!value||typeof value!=='object'||Array.isArray(value)||value.v!==CARDV||typeof value.m!=='string'):(typeof value!=='string'||!value))throw Error('The generated annotation has an invalid format. Its receipt is preserved.');
  });
  body.items.forEach(function(item,i){
    var value=mapped.get(item.id),meta={jobId:job.id,requestItemId:item.id,documentId:job.documentId,sourceHash:job.sourceHash,sourceRef:nabuClone(job.sourceRef),sourceRevision:job.sourceRef.version,start:item.start,end:item.end,outputLanguage:job.outputLanguage,reviewStatus:'unreviewed',context:job.result?.context||null,contextScope:body.contextScope||null};
    if(body.task==='term-cards'){
      var {l,d,...occurrence}=value, lexicalId='lexical:'+N.sourceDigest([T.language,T.variety||null,body.outputLanguage,l||'',d||[]]);
      T.lexicalFacts??={};T.lexicalFacts[lexicalId]={l:l||'',d:d||[]};
      T.gloss[nabuCacheKey(item.start,item.end,body.outputLanguage)]={...occurrence,lexicalId,_nabu:meta};
    }
    else if(body.task==='context-analysis')T.lines[targets[i].sig]={...value,_nabu:meta};
    else if(body.task==='line-translations'){T.lt=T.lt||{};T.lt[targets[i].sig]={text:value,_nabu:meta};}
    else{T.qa=T.qa||{};var qa=T.qa[targets[i].sig]||[];if(!qa.some(function(x){return x._nabu&&x._nabu.jobId===job.id&&x._nabu.requestItemId===item.id;}))qa.push({q:body.question,a:value,_nabu:meta});T.qa[targets[i].sig]=qa;}
  });
}
async function nabuGenerate(task,targets,question,contextScope){
  contextScope=contextScope||(targets.length>1?'nearby':task==='term-cards'?'line':'selection');
  if(busy||lineBusy||chatBusy)throw Error('Wait for or cancel the current generation first.');
  if(nabuJob&&['queued','running','uncertain'].includes(nabuJob.status))throw Error('Inspect or cancel the previous generation before authorizing a new request.');
  var T=cur(),initial={id:T&&T.id,text:T&&T.text,language:T&&T.language,output:nabuOutput()},epoch=nabuClient.epoch;
  if(!T||!targets.length)return;await nabuFlush();T=cur();
  if(epoch!==nabuClient.epoch||!T||T.id!==initial.id||T.text!==initial.text||T.language!==initial.language||nabuOutput()!==initial.output)throw Error('The source or help language changed. Select the passage again.');
  nabuAssertProvider(T);var ctx=N.contextFor(T,nabuOutput(),targets[0]),max=nabuCaps.provider.limits.taskItems[task];
  if(targets.length>max)throw Error('Choose at most '+max+' items for this request.');
  targets.forEach(function(r){if(!N.validSpan(T.text,r.start,r.end))throw Error('The source selection is stale.');});
  if(Math.max(...targets.map(function(x){return x.end;}))-Math.min(...targets.map(function(x){return x.start;}))>nabuCaps.provider.limits.maxContextUtf16)throw Error('Choose a shorter nearby passage for this request.');
  var pending=nabuClient.read(nabuClient.key('pending-generation')),items,body;
  if(pending){
    body=pending.body;if(!body||body.documentId!==T._nabu.documentId||pending.sourceHash!==T._nabu.sourceHash||!N.sameSourceRef(pending.sourceRef,T._nabu.sourceRef)||body.task!==task||(body.contextScope&&body.contextScope!==contextScope)||body.outputLanguage!==nabuOutput()||body.question!==question||JSON.stringify(body.items.map(function(x){return [x.start,x.end];}))!==JSON.stringify(targets.map(function(x){return [x.start,x.end];})))throw Error('An earlier generation request needs reconciliation in Account & data before starting different work.');
    items=body.items;nabuPendingGeneration=pending;
  }else{
    items=targets.map(function(r){return {id:'i-'+crypto.randomUUID(),start:r.start,end:r.end};});body={requestId:crypto.randomUUID(),documentId:T._nabu.documentId,expectedRevision:T._nabu.revision,task:task,contextScope:contextScope,outputLanguage:nabuOutput(),items:items};if(question)body.question=question;
    nabuPendingGeneration={body:body,sourceHash:T._nabu.sourceHash,sourceRef:nabuClone(T._nabu.sourceRef),targets:targets.map(function(r){return {start:r.start,end:r.end,...(r.sig?{sig:r.sig}:{})};})};nabuClient.persist(nabuClient.key('pending-generation'),nabuPendingGeneration);
  }
  if(task==='term-cards')busy={done:0,total:items.length};else if(task==='question')chatBusy=true;else lineBusy=true;renderProg();renderLine();nabuBar();
  try{
    var job=await nabuRunJob(body);
    if(epoch!==nabuClient.epoch||!N.contextCurrent(ctx,cur(),nabuOutput()))throw Error('The result belongs to a previous view or revision. Inspect it in generation history.');
    T=cur();nabuApplyAnnotations(job,body,targets,T);
    await nabuClient.saveSnapshot(state);if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed.'),{code:'LEXA_STALE'});nabuStatus='Generated annotation saved · unreviewed';
  }catch(e){if(epoch===nabuClient.epoch&&[404,409,413,422,429].includes(e.status)&&nabuPendingGeneration){nabuClient.storage.removeItem(nabuClient.key('pending-generation'));nabuPendingGeneration=null;}throw e;
  }finally{if(epoch===nabuClient.epoch){busy=null;lineBusy=false;chatBusy=false;if(cur()&&cur().id===initial.id){refresh();}nabuBar();}}
}
prepare=function(explicit){if(!explicit||!A)return;var r=nabuSelectedRange();if(r)return nabuGenerate('term-cards',[r]).catch(nabuError);var terms=A.terms.filter(needsCard).map(function(t){return t.occurrences[0];}).sort(function(a,b){return a.start-b.start;});if(terms.length){var start=terms[0].start;terms=terms.filter(function(t){return t.end-start<=7000;}).slice(0,15);return nabuGenerate('term-cards',terms).catch(nabuError);}};
explain=function(){throw Error('Generation requires the explicit Nabu action.');};
askJson=function(){throw Error('Direct browser provider calls are disabled.');};
askSubj=function(){var S=scribeSubj();if(S)return nabuGenerate('context-analysis',[S]).catch(nabuError);};
askChat=function(q){var S=scribeSubj(),id=cur()&&cur().id,epoch=nabuClient.epoch;if(S&&String(q).trim())return nabuGenerate('question',[S],String(q).trim(),scribeScope).catch(function(e){if(epoch===nabuClient.epoch&&cur()&&cur().id===id&&$('#ask-in'))$('#ask-in').value=q;nabuError(e);});};
prepareLt=function(explicit){if(!explicit||!A)return;var first=tlines.find(function(l){return !lineTr(cur(),l);});if(!first)return;var rows=tlines.filter(function(l){return !lineTr(cur(),l)&&l.end-first.start<=7000;}).slice(0,25).map(function(l){return {start:l.start,end:l.end,sig:lineSig(l)};});return nabuGenerate('line-translations',rows).catch(nabuError);};
async function nabuInspectJob(){
  if(!nabuJob)throw Error('There is no selected generation receipt.');
  var epoch=nabuClient.epoch,id=nabuJob.id,fresh=await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(id));fresh.job=nabuAcceptJob(fresh.job,epoch,id);
  var saved=nabuClient.read(nabuClient.key('last-job')),document=state.texts.find(function(t){return t._nabu&&t._nabu.documentId===nabuJob.documentId&&t._nabu.sourceHash===nabuJob.sourceHash&&N.sameSourceRef(t._nabu.sourceRef,nabuJob.sourceRef);});
  var notice={queued:'This request is queued. The provider has not been dispatched.',running:'The provider is running. Cancel stops local application of the result; upstream work may still complete.',completed:nabuJob.applicableToCurrentSource?'The completed result is available for its exact source and help language.':'This completed result belongs to an earlier source. It remains in history.',failed:'This request failed. Inspect the reason before authorizing a new request.',cancelled:'This request was cancelled locally. Existing work is preserved; upstream execution may already have occurred.',uncertain:'The provider outcome is uncertain. Inspect this receipt before authorizing new work; retry does not dispatch it again.'}[nabuJob.status];
  nabuDialog('Generation receipt','<p>'+esc(notice)+'</p><p>Generated help is unreviewed. An uncertain request may already have incurred provider cost.</p><pre>'+esc(JSON.stringify(fresh,null,2))+'</pre>'+
    (nabuJob.status==='queued'?'<button class="btn primary" data-nabu="resume-job">Run this queued request</button>':'')+
    (nabuJob.status==='completed'&&document&&saved&&saved.id===nabuJob.id&&saved.body&&saved.targets?'<button class="btn primary" data-nabu="apply-job">Apply this exact completed result</button>':'')+
    (!['queued','running'].includes(nabuJob.status)?'<button class="btn" data-nabu="dismiss-job">Keep this receipt and allow a new request</button>':''));
  if(document&&nabuJob.result)nabuJob.items.forEach(function(item){nabuRecordExposure(item,document);});
}
async function nabuReconcileGeneration(){
  var pending=nabuClient.read(nabuClient.key('pending-generation')),epoch=nabuClient.epoch;if(!pending||!pending.body)throw Error('There is no preserved generation request to reconcile.');
  try{var receipt=await nabuClient.command('/api/lexa/jobs',pending.body);nabuAcceptJob(receipt.job,epoch);nabuClient.persist(nabuClient.key('last-job'),{...pending,id:nabuJob.id,documentId:pending.body.documentId});nabuClient.storage.removeItem(nabuClient.key('pending-generation'));nabuPendingGeneration=null;await nabuInspectJob();nabuBar();}
  catch(e){if(epoch===nabuClient.epoch&&[404,409,413,422,429].includes(e.status)){nabuClient.persist(nabuClient.key('rejected-generation'),pending);nabuClient.storage.removeItem(nabuClient.key('pending-generation'));nabuPendingGeneration=null;}throw e;}
}
async function nabuResumeJob(){
  if(!nabuJob)throw Error('There is no selected generation receipt.');
  var epoch=nabuClient.epoch,id=nabuJob.id,fresh=nabuAcceptJob((await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(id))).job,epoch,id);
  if(fresh.status!=='queued')return nabuInspectJob();
  var result=await nabuClient.command('/api/lexa/jobs/'+encodeURIComponent(fresh.id)+'/run',{expectedRevision:fresh.revision});nabuAcceptJob(result.job,epoch,id);await nabuInspectJob();nabuBar();
}
async function nabuApplyRecovered(){
  var epoch=nabuClient.epoch,id=nabuJob&&nabuJob.id;await nabuFlush();if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed.'),{code:'LEXA_STALE'});var saved=nabuClient.read(nabuClient.key('last-job'));if(!saved||saved.id!==id||!nabuJob||id!==nabuJob.id||!saved.body||!saved.targets)throw Error('The original request mapping is unavailable.');
  var job=(await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(saved.id))).job,T=state.texts.find(function(t){return t._nabu&&t._nabu.documentId===job.documentId;});if(!T)throw Error('This source is no longer present.');
  nabuApplyAnnotations(job,saved.body,saved.targets,T);state.view=T.id;state.explanationLanguage=job.outputLanguage;var first=job.items[0];state.positions[T.id]={start:first.start,end:first.end,anchorStart:first.start,anchorEnd:first.end,unit:'term',kind:'term',sourceAnchor:N.positionAnchor(T)};await nabuClient.saveSnapshot(state);if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed.'),{code:'LEXA_STALE'});nabuClose();render();
}

function nabuLogContext(kind,context,flags={}){
  if(!nabuConnected||!context||!context.source?._nabu?.sourceRef)return;
  var T=context.source,meta=T._nabu,epoch=nabuClient.epoch;
  var body={requestId:crypto.randomUUID(),documentId:meta.documentId,expectedRevision:meta.revision,
    sourceHash:meta.sourceHash,start:context.range.start,end:context.range.end,
    kind,modality:'reading',variant:context.variant,constructionId:context.constructionId||undefined,
    assistanceUsed:true,...flags};
  // Separate private event ledger; neither answers nor mastery are inferred.
  nabuClient.command('/api/lexa/contextual-grammar/events',body).catch(function(e){
    if(epoch===nabuClient.epoch){nabuExposureError=e.message;nabuBar();}
  });
}
async function nabuShowContextual(variant='gloss-highlight'){
  var seq=++nabuContextSequence,T=cur(),r=nabuRange()||nabuSelectedRange();
  if(!T||!r)throw Error('Select an expression first.');
  var ctx=N.contextFor(T,nabuOutput(),r),epoch=nabuClient.epoch;
  function current(){var now=nabuRange();return seq===nabuContextSequence&&epoch===nabuClient.epoch&&now&&
    now.start===r.start&&now.end===r.end&&N.contextCurrent(ctx,cur(),nabuOutput());}
  if(nabuConnected&&N.languageCode(T.language)){
    if(!T._nabu)await nabuFlush();else if(nabuClient.hasPending())await nabuClient.retry();
    T=cur();if(seq!==nabuContextSequence||epoch!==nabuClient.epoch||T.text!==ctx.sourceText||T.language!==ctx.language)throw Error('The source changed. Select the current expression again.');
    ctx=N.contextFor(T,nabuOutput(),r);
  }
  var view;
  if(nabuConnected&&T._nabu?.sourceRef){
    var meta=T._nabu,query=new URLSearchParams({start:r.start,end:r.end,
      revision:meta.revision,sourceHash:meta.sourceHash,modality:'reading',variant:variant});
    view=await nabuClient.request('/api/lexa/documents/'+encodeURIComponent(meta.documentId)+'/contextual-grammar?'+query);
  }else view=contextualProjection(T,r,variant);
  if(!current())return;
  checkContextual(view,cur(),r);
  nabuContextActive={source:nabuClone(T),range:{start:r.start,end:r.end},variant,
    constructionId:view.provenance?.constructionId,openedAt:Date.now()};
  nabuLogContext('gloss',nabuContextActive);
  if((view.cues||[]).length)nabuLogContext('cue-highlight',nabuContextActive);
  if(view.explanation)nabuLogContext('explanation',nabuContextActive);
  nabuContextHighlight=[r,...(view.cues||[])];
  document.querySelectorAll('#sheet .t[data-start]').forEach(function(el){
    var a=+el.dataset.start,b=+el.dataset.end;
    el.classList.toggle('nabu-cue-hit',nabuContextHighlight.some(x=>a<x.end&&b>x.start));
  });
  nabuDialog('Meaning here',contextualMarkup(view)+
    (variant!=='gloss-highlight-rule'?'<button class="btn" data-nabu="contextual-rule">Show one explanation</button>':''));
  if(nabuConnected)nabuPresent('structure',[{range:r,value:view,part:'contextual:'+variant}]);
}
async function nabuShowStructure(choice=null,profile=null){
  var sequence=++nabuStructureSequence;
  var T=cur(),r=nabuRange()||nabuSelectedRange();
  if(!T||!r)throw Error('Select an expression first.');
  var ctx=N.contextFor(T,nabuOutput(),r),epoch=nabuClient.epoch;
  function sameSelection(){var now=nabuRange();return sequence===nabuStructureSequence&&now&&now.start===r.start&&now.end===r.end&&epoch===nabuClient.epoch&&N.contextCurrent(ctx,cur(),nabuOutput());}
  if(nabuConnected&&N.languageCode(T.language)){
    if(!T._nabu)await nabuFlush();else if(nabuClient.hasPending())await nabuClient.retry();
    T=cur();
    if(!ctx.documentId&&T?._nabu){ctx.documentId=T._nabu.documentId;ctx.sourceHash=T._nabu.sourceHash;ctx.sourceRef=T._nabu.sourceRef;}
  }
  if(!sameSelection())throw Error('The source changed. Select the current expression again.');
  if(!nabuConnected||!T._nabu?.sourceRef){var local=offlineStructure(T,r);nabuStructure={view:local,context:ctx,epoch:epoch};nabuDialog('Lexama · See the pieces',structureMarkup(local));return;}
  var meta=T._nabu,query=new URLSearchParams({start:r.start,end:r.end,revision:meta.revision,sourceHash:meta.sourceHash});
  if(choice!==null)query.set('choice',choice);
  if(profile)query.set('profile',profile);
  var view=await nabuClient.request('/api/lexa/documents/'+encodeURIComponent(meta.documentId)+'/structure?'+query);
  if(!sameSelection())return;
  checkStructure(view,cur(),r);nabuStructure={view:view,context:ctx,epoch:epoch};
  nabuDialog('Lexama · See the pieces',structureMarkup(view));
  // Displayed explanation is assistance, never a scored learning outcome.
  var pressed=$('#nabu-dialog [aria-pressed="true"]')?.dataset.unit||view.units[0].id;
  nabuPresent('structure',[{range:r,value:view,part:pressed}]);
}
function nabuStructureUnit(id){
  if(!nabuStructure||nabuStructure.epoch!==nabuClient.epoch||!N.contextCurrent(nabuStructure.context,cur(),nabuOutput()))throw Error('Select the current expression again.');
  var panel=$('#nabu-dialog .nabu-structure');if(!panel)return;
  panel.outerHTML=structureMarkup(nabuStructure.view,id);
  nabuPresent('structure',[{range:nabuStructure.view.selection,value:nabuStructure.view,part:id}]);
  Array.from(document.querySelectorAll('#nabu-dialog [data-unit]')).find(function(el){return el.dataset.unit===id;})?.focus();
}
function nabuDialog(title,content){
  nabuRestoreFocus=document.activeElement&&document.activeElement!==document.body?document.activeElement:$('[data-nabu="account"]');var dialog=$('#nabu-dialog');dialog.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="nabu-dialog-title"><h2 id="nabu-dialog-title">'+esc(title)+'</h2>'+content+'<div class="row"><button class="btn" data-nabu="close">Close</button></div><div id="nabu-dialog-message" role="status" aria-live="polite"></div></section>';dialog.hidden=false;var first=dialog.querySelector('input,button,select,a[href]');if(first)first.focus();
}
function nabuClose(){if(nabuContextActive){nabuLogContext('resume',nabuContextActive,{latencyMs:Math.min(86400000,Date.now()-nabuContextActive.openedAt)});nabuContextActive=null;}nabuContextHighlight=[];document.querySelectorAll('#sheet .nabu-cue-hit').forEach(function(x){x.classList.remove('nabu-cue-hit');});nabuPuzzle=null;++nabuStructureSequence;nabuPresented.delete('structure');nabuHistoricalVisible.forEach(function(ref){nabuRecordHistorical(ref,true);});nabuHistoricalVisible=[];var d=$('#nabu-dialog');d.hidden=true;d.innerHTML='';var target=nabuRestoreFocus&&nabuRestoreFocus.isConnected?nabuRestoreFocus:$('[data-nabu="account"]');if(target)target.focus();}
function nabuAccount(){
  var user=nabuClient.session.user;
  nabuDialog('Nabu account and Lexa data',(user?'<p>Signed in as <b>'+esc(user.handle)+'</b>. Guest texts are kept separately.</p><button class="btn" data-nabu="logout">Sign out</button><button class="btn" data-nabu="rotate-recovery">Replace recovery code</button>':'<form id="nabu-auth"><label>Handle<input name="handle" autocomplete="username" autocapitalize="none" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" aria-describedby="nabu-handle-help" required></label><p class="small" id="nabu-handle-help">Use 3–24 letters (A–Z), numbers or underscores.</p><label>Password<input name="password" type="password" autocomplete="current-password" minlength="1" maxlength="256" aria-describedby="nabu-password-help" required></label><p class="small" id="nabu-password-help">New accounts require at least 12 characters, up to 128. To sign in, use your existing password.</p><label>Invitation code, if required for a new account<input name="invite" autocomplete="off" maxlength="128" aria-describedby="nabu-invite-help"></label><p class="small" id="nabu-invite-help">Enter the code provided by this server’s operator. An invitation is not needed to sign in to an existing account.</p><div class="row"><button class="btn primary" type="submit">Sign in</button><button class="btn" type="button" data-nabu="register">Create account</button><button class="btn" type="button" data-nabu="recover-account">Forgot password?</button></div></form>')+
    '<p>Export preserves notes, manual marks, cached annotations and settings. Import is explicit. An imported annotation never creates assessment evidence.</p><div class="row"><button class="btn" data-nabu="export-local">Export current browser draft</button>'+(user?'<button class="btn" data-nabu="export-server">Export account and history</button><button class="btn" data-nabu="guest-import">Preview guest import</button>':'')+'</div><label>Import a Lexa JSON export<input id="nabu-import-file" type="file" accept="application/json,.json"></label>'+
    (user?'<div class="row"><button class="btn" data-nabu="retry-import">Review pending import</button><button class="btn" data-nabu="retry">Retry pending save</button><button class="btn" data-nabu="reload">Archive local draft and reload account</button></div>'+(nabuPendingGeneration?'<button class="btn" data-nabu="reconcile-generation">Reconcile the preserved generation request</button><p>This retrieves or records the original queued request. It does not dispatch the provider.</p>':'')+'<p>Reload preserves a browser recovery copy. It never forces a conflicting overwrite.</p>':'<p>For a draft saved on another origin, export JSON there and choose that file here. This page cannot read another origin’s browser storage.</p>'+(nabuGuestBlocked?'<p>The unreadable original is retained in the browser export.</p><button class="btn" data-nabu="reset-guest">Archive unsupported snapshot and start empty</button>':'')));
}
function nabuRecovery(rotate){
  nabuDialog(rotate?'Replace recovery code':'Recover your account','<p>'+(rotate?'Your old code stops working immediately. Your password stays the same.':'Use the one-use recovery code you saved for this server. Resetting the password signs out previous sessions. Older accounts without a saved code cannot use self-service recovery.')+'</p><form id="'+(rotate?'nabu-rotate-recovery':'nabu-recover')+'">'+(rotate?'':'<label>Handle<input name="handle" autocomplete="username" pattern="[A-Za-z0-9_]{3,24}" required></label><label>Recovery code<input name="code" autocomplete="off" minlength="20" maxlength="128" required></label>')+'<label>'+(rotate?'Current password':'New password')+'<input name="password" type="password" autocomplete="'+(rotate?'current-password':'new-password')+'" minlength="'+(rotate?1:12)+'" maxlength="256" required></label><p>Keep the replacement code private. It is shown once and is not included in exports.</p><button class="btn primary" type="submit">'+(rotate?'Create replacement code':'Reset password')+'</button></form>');
}
async function nabuRecover(rotate){
  var form=$('#'+(rotate?'nabu-rotate-recovery':'nabu-recover'));if(nabuAuthBusy||!form||!form.reportValidity())return;
  var expected=nabuClone(nabuClient.session),epoch=nabuClient.epoch,sequence=++nabuAuthSequence;
  var body=rotate?{password:form.elements.password.value}:nabuClient.accountInput({handle:form.elements.handle.value,code:form.elements.code.value,password:form.elements.password.value},'recover');
  if(rotate&&!expected.user)throw Error('Sign in before replacing a recovery code.');
  var button=form.querySelector('button');button.disabled=true;nabuAuthBusy=true;form.elements.password.value='';if(form.elements.code)form.elements.code.value='';
  try{
    var response=await fetch(rotate?'/api/account/recovery':'/api/recover',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(rotate?{'X-CSRF-Token':expected.csrf,'X-Nabu-Account':expected.user.id}:{})},body:JSON.stringify(body)}),result=null;
    try{result=await response.json();}catch(e){}
    if(epoch!==nabuClient.epoch||sequence!==nabuAuthSequence)throw Object.assign(Error('The account changed. The recovery result was discarded.'),{code:'LEXA_STALE'});
    if(!response.ok){var detail=result&&result.detail,safe=response.status>=400&&response.status<500&&typeof detail==='string'&&detail.length<=400&&!/[\x00-\x1f\x7f]/.test(detail);throw Error(safe?detail:'Recovery could not be confirmed. Check your account access before retrying.');}
    if(!result||typeof result.recoveryCode!=='string'||result.recoveryCode.length<20||result.recoveryCode.length>128)throw Error('The recovery response could not be verified. Check your account access before retrying.');
    var session=await nabuClient.refreshSession(),verified=nabuClient.epoch;
    if(sequence!==nabuAuthSequence||(rotate?(session.user?.id!==expected.user.id||session.csrf!==expected.csrf):!!session.user))throw Object.assign(Error('The account changed. The replacement code was not displayed.'),{code:'LEXA_STALE'});
    await nabuConnect();if(verified!==nabuClient.epoch||sequence!==nabuAuthSequence)return;
    nabuDialog('Save your replacement recovery code','<p>'+(rotate?'Your previous recovery code is now invalid.':'Your password was changed and previous sessions were signed out. Sign in using the new password.')+'</p><p><code id="nabu-recovery-code">'+esc(result.recoveryCode)+'</code></p><p>Save this one-use code somewhere private. It is not stored in Lexa’s browser data or exports.</p>');
  }finally{nabuAuthBusy=false;if(button.isConnected)button.disabled=false;}
}
function nabuDownload(value,name){var blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);}
function nabuLocalExport(){
  var archive=nabuClient.session.user?nabuClient.key('source-recovery'):'nabu-lexa:guest-source-recovery';
  var read=function(key){try{return localStorage.getItem(key);}catch(e){return null;}};
  var pending={};if(nabuClient.session.user)['pending-state','draft','commands','pending-import','rejected-import','pending-generation','recovery'].forEach(function(suffix){pending[suffix]=read(nabuClient.key(suffix));});
  return {schemaVersion:1,state:nabuClone(state),pendingAccountWork:pending,rawLocalSourceRecovery:read(archive),rawGuestImportArchives:!nabuClient.session.user?read('nabu-lexa:guest-import-archives'):null,originalLegacySnapshot:!nabuClient.session.user?read('clickable-reader-v0'):null,rawGuestSnapshot:!nabuClient.session.user?read(nabuGuestKey):null};
}
function nabuImportGuest(checked){
  if(nabuGuestBlocked)throw Error('Archive or export the unsupported guest snapshot before importing. The original is unchanged.');
  var archiveKey='nabu-lexa:guest-import-archives',archives=JSON.parse(localStorage.getItem(archiveKey)||'[]');
  if(!Array.isArray(archives))throw Error('The guest import archive is unreadable. Export it before retrying.');
  var encoded=JSON.stringify(checked),record=archives.find(function(a){return a.id&&Array.isArray(a.mapping)&&JSON.stringify(a.snapshot)===encoded;}),candidate=nabuClone(state);
  var receipts=Array.isArray(candidate.guestImportReceipts)?candidate.guestImportReceipts.slice():[];
  if(record&&receipts.includes(record.id)){nabuStatus='This exact guest snapshot was already imported.';return;}
  if(!record){record={id:crypto.randomUUID(),at:Date.now(),snapshot:nabuClone(checked),mapping:checked.texts.map(function(t,i){return {index:i,legacyId:t.id,clientId:'import-'+crypto.randomUUID()};})};archives.push(record);}
  var used=new Set(candidate.texts.map(function(t){return t.id;}));
  record.mapping.forEach(function(m){if(used.has(m.clientId))throw Error('This import identity already exists. Export and reconcile the guest data before retrying.');used.add(m.clientId);var copy=nabuClone(checked.texts[m.index]);copy.id=m.clientId;delete copy._nabu;candidate.texts.push(copy);});
  Object.keys(checked).forEach(function(k){if(!['v','texts','_nabu','positions','guestImportReceipts'].includes(k)&&!Object.prototype.hasOwnProperty.call(candidate,k))candidate[k]=nabuClone(checked[k]);});
  if(checked.positions&&typeof checked.positions==='object'&&!Array.isArray(checked.positions)){
    candidate.positions=candidate.positions||{};
    record.mapping.forEach(function(m){if(record.mapping.filter(function(x){return x.legacyId===m.legacyId;}).length===1&&Object.prototype.hasOwnProperty.call(checked.positions,m.legacyId))candidate.positions[m.clientId]=nabuClone(checked.positions[m.legacyId]);});
  }
  candidate.guestImportReceipts=receipts.concat(record.id);candidate=nabuNormalize(candidate);
  // Archive first; one atomic localStorage write commits both texts and receipt.
  // A quota failure leaves the active state and previous durable snapshot intact.
  localStorage.setItem(archiveKey,JSON.stringify(archives));localStorage.setItem(nabuGuestKey,JSON.stringify(candidate));
  state=candidate;storageOk=true;nabuStatus='Guest import saved in this browser; original archived.';
}
async function nabuPreview(snapshot){
  var checked=N.inspectSnapshot(snapshot),epoch=nabuClient.epoch,result=nabuClient.session.user?await nabuClient.request('/api/lexa/import/preview',{method:'POST',body:{snapshot:checked}}):{counts:{texts:checked.texts.length},issues:[]};
  if(epoch!==nabuClient.epoch)return;
  nabuDialog('Review this import','<p>'+checked.texts.length+' texts. Existing texts and exact original import data will be preserved. Manual marks remain manual.</p><pre>'+esc(JSON.stringify(result,null,2))+'</pre><button class="btn primary" id="nabu-confirm-import">Import these texts</button>');
  $('#nabu-confirm-import').onclick=async function(){var button=this;if(button.disabled)return;button.disabled=true;try{
    if(epoch!==nabuClient.epoch)throw Error('Your account changed. Preview again.');
    if(nabuClient.session.user){if(!nabuClient.read(nabuClient.key('pending-import')))await nabuFlush();var receipt=await nabuClient.importSnapshot(checked);if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed.'),{code:'LEXA_STALE'});state=nabuNormalize(receipt.state);nabuStatus='Import saved to this account; original archived.';}
    else nabuImportGuest(checked);
    nabuClose();render();
  }catch(e){nabuDialogError(e);}finally{if(button.isConnected)button.disabled=false;}};
}
function nabuDialogError(e){if(e.code==='LEXA_STALE')return;nabuError(e);var target=$('#nabu-dialog-message');if(target)target.textContent=e.message;}
async function nabuAuth(register){
  var form=$('#nabu-auth');if(nabuAuthBusy||!form||!form.reportValidity())return;
  var body=nabuClient.accountInput({handle:form.elements.handle.value,password:form.elements.password.value,invite:form.elements.invite.value},register?'register':'login');
  var epoch=nabuClient.epoch,sequence=++nabuAuthSequence,buttons=Array.from(form.querySelectorAll('button'));nabuAuthBusy=true;buttons.forEach(function(button){button.disabled=true;});form.elements.password.value='';
  try{
    var response=await fetch(register?'/api/register':'/api/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),result=null;
    try{result=await response.json();}catch(e){}
    if(epoch!==nabuClient.epoch||sequence!==nabuAuthSequence)throw Object.assign(Error('Your account changed. The earlier sign-in result was discarded.'),{code:'LEXA_STALE'});
    if(!response.ok){var detail=result&&result.detail,safe=response.status>=400&&response.status<500&&typeof detail==='string'&&detail.length<=400&&!/[\x00-\x1f\x7f]/.test(detail);throw Error(safe?detail:(register?'Account creation could not be confirmed. Check the details or try signing in.':'Sign-in failed. Check the account details and try again.'));}
    if(!result||!result.user||typeof result.user.id!=='string'||typeof result.csrf!=='string'||!result.csrf)throw Error('The account response could not be verified. Try signing in to check the account.');
    var session=await nabuClient.refreshSession();
    if(sequence!==nabuAuthSequence||session.user?.id!==result.user.id||session.csrf!==result.csrf)throw Object.assign(Error('Your account changed. The recovery code was not displayed.'),{code:'LEXA_STALE'});
    var verifiedEpoch=nabuClient.epoch;nabuClose();await nabuConnect();
    if(register&&typeof result.recoveryCode==='string'&&result.recoveryCode.length>0&&result.recoveryCode.length<=256&&verifiedEpoch===nabuClient.epoch&&sequence===nabuAuthSequence&&nabuClient.session.user?.id===result.user.id&&nabuClient.session.csrf===result.csrf){
      nabuDialog('Save your recovery code','<p>Your account was created. Save this recovery code somewhere private so you can recover access if you forget your password.</p><p><code id="nabu-recovery-code">'+esc(result.recoveryCode)+'</code></p><p>This code is shown once here. It is not saved in Lexa’s browser data or exports.</p>');
    }
  }finally{nabuAuthBusy=false;if(form.isConnected)buttons.forEach(function(button){button.disabled=false;});}
}
async function nabuCircuit(practice){
  var T=cur(),epoch=nabuClient.epoch,output=nabuOutput();if(!T)throw Error('Open the source you want to save or practise.');
  function range(){var current=cur();return current&&((!practice&&nabuSelectionKind==='term'?nabuSelectedRange():nabuRange())||{start:0,end:current.text.length});}
  var r=range(),ctx=N.contextFor(T,output,r),hadAuthority=!!T._nabu;
  function unchanged(){
    if(epoch!==nabuClient.epoch)throw Object.assign(Error('Your account changed. The original action was stopped.'),{code:'LEXA_STALE'});
    var selected=range();if(!N.contextCurrent(ctx,cur(),nabuOutput())||!selected||selected.start!==r.start||selected.end!==r.end)throw Error('The source, selection or help language changed. The original work is preserved; choose the action again for this view.');
  }
  await nabuFlush();T=cur();
  if(!hadAuthority&&T&&T._nabu){ctx.documentId=T._nabu.documentId;ctx.sourceHash=T._nabu.sourceHash;ctx.sourceRef=T._nabu.sourceRef;}
  unchanged();if(!T._nabu||!T._nabu.sourceRef)throw Error('Choose a registered source language and save this text first.');
  if(!N.validSpan(T.text,r.start,r.end))throw Error('Select a passage first.');
  if(practice){nabuDisplayedSupport();await nabuFinishExposures(unchanged);}unchanged();
  var ref=nabuClone(T._nabu.sourceRef);
  var command=function(path,body,method){unchanged();return nabuClient.command(path,body,method||'POST',null,unchanged);};
  if(!practice){
    if(r.end-r.start>600)throw Error('Choose a shorter excerpt (up to 600 text units) to save in Nabu. The full text stays in Lexa.');
    var contentId=ref.contentId;
    if(r.start!==0||r.end!==T.text.length){var title=Array.from(T.title||'My Lexa source').reduce(function(s,c){return s.length+c.length<=100?s+c:s;},'');var intake={parentSourceRef:ref,language:ref.language,text:T.text,title:title,origin:'highlight',selectionStart:r.start,selectionEnd:r.end};if(typeof T.variety==='string'&&T.variety.trim()&&T.variety.length<=100)intake.variety=T.variety;if(okUrl(T.sourceUrl||T.audio))intake.sourceUrl=T.sourceUrl||T.audio;if(T.sourceImport)intake.sourceImport=nabuClone(T.sourceImport);if(T.segments)intake.segments=nabuClone(T.segments);if(T.media)intake.media=Object.fromEntries(['kind','url','mimeType'].filter(function(key){return T.media[key]!=null;}).map(function(key){return [key,T.media[key]];}));var created=await command('/api/circuit/intake',intake);contentId=created.contentId||created.source.contentId;}
    await command('/api/circuit/keep',{contentId:contentId,mode:'reference'});unchanged();nabuStatus='Saved in Nabu as a reference · original position retained';nabuBar();return;
  }
  var current=await nabuClient.request('/api/circuit/workspace',{guard:unchanged});unchanged();
  await command('/api/circuit/workspace',{expectedRevision:current.revision,workspace:{...current.workspace,space:'practice',productMode:null,sourceRef:ref,position:{selectionStart:r.start,selectionEnd:r.end},explanationLanguage:output}},'PUT');
  unchanged();
  window.location.assign('/learn');
}

document.querySelector('.top').insertAdjacentHTML('afterend','<div class="nabu-bar" id="nabu-bar"></div><div class="nabu-source" id="nabu-source"></div>');
document.body.insertAdjacentHTML('beforeend','<div class="nabu-dialog" id="nabu-dialog" hidden></div>');
document.addEventListener('click',async function(ev){
  var control=ev.target.closest('[data-nabu]');if(!control)return;var action=control.dataset.nabu;if(action==='learn')ev.preventDefault();
  try{
    if(action==='examples'){
      var menu=examples.filter(e=>e.id!=='en-bank-finance').map(e=>'<button class="btn example-choice" data-nabu="open-example" data-example="'+esc(e.id)+'"><span>'+esc(e.title)+'</span><small>'+esc(N.languages.find(l=>l.code===e.language)?.name||e.language)+'</small></button>').join('');
      nabuDialog('Reading examples','<div class="nabu-examples">'+menu+'</div>');
    }else if(action==='open-example'){
      var entry=examples.find(e=>e.id===control.dataset.example);if(!entry)return;
      var raw=entry.id==='en-bank-shore'?'I waited on the river bank until the bank opened.':entry.frame,language=N.languages.find(l=>l.code===entry.language).name;
      var demo=state.texts.find(t=>t.councilExample===entry.id&&t.text===raw&&t.language===language);
      if(!demo){demo=blank({id:'example-'+crypto.randomUUID(),language:language,lang:N.scriptOf(language,raw),text:raw,title:entry.title});demo.councilExample=entry.id;state.texts.push(demo);}
      var openingEpoch=nabuClient.epoch;state.view=demo.id;editing=false;nabuClose();save();render();
      if(nabuConnected){await nabuFlush();if(openingEpoch!==nabuClient.epoch||cur()?.id!==demo.id||cur().text!==raw)return;}
      var at=raw.indexOf(entry.id==='en-look-up'?'up':entry.focus[0]),focusToken=tlines.flatMap((l,i)=>l.segs.map(x=>({x,i}))).find(v=>v.x.w&&v.x.start<=at&&at<v.x.end);
      if(focusToken)select(keyOf(focusToken.x.s,demo.lang),focusToken.x.n,focusToken.i);
    }else if(action==='undo-mark'){
      var T=cur(),last=nabuLastMark;if(last&&T?.id===last.id&&T.text===last.text&&T.status[last.form]===last.next){
        if(last.had)T.status[last.form]=last.prior;else delete T.status[last.form];nabuLastMark=null;save();refresh();
      }
    }else if(action==='account')nabuAccount();
    else if(action==='close')nabuClose();
    else if(action==='register')await nabuAuth(true);
    else if(action==='recover-account')nabuRecovery(false);
    else if(action==='rotate-recovery')nabuRecovery(true);
    else if(action==='retry-import'){var pendingImport=nabuClient.read(nabuClient.key('pending-import'));if(!pendingImport)throw Error('There is no unresolved import.');await nabuPreview(pendingImport.snapshot);}
    else if(action==='logout'){nabuClient.persist(nabuClient.key('draft'),N.inspectSnapshot(state));var response=await fetch('/api/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':nabuClient.session.csrf,'X-Nabu-Account':nabuClient.session.user.id},body:'{}'});if(!response.ok)throw Error('Sign-out was not accepted. Your local draft is preserved.');nabuClose();await nabuConnect();}
    else if(action==='export-local')nabuDownload(nabuLocalExport(),'Nabu-Lexa-browser-export.json');
    else if(action==='export-server')nabuDownload(await nabuClient.request('/api/lexa/export'),'Nabu-Lexa-account-export.json');
    else if(action==='guest-import')await nabuPreview(nabuGuest());
    else if(action==='reset-guest'&&!nabuClient.session.user&&nabuGuestBlocked){localStorage.setItem('nabu-lexa:guest-recovery:'+crypto.randomUUID(),JSON.stringify(nabuGuestBlocked));nabuGuestBlocked=null;state=nabuNormalize(N.emptyState());save();nabuClose();render();}
    else if(action==='retry'){await nabuClient.retry();nabuClose();render();}
    else if(action==='reload'){var result=await nabuClient.discardAndReload();state=nabuNormalize(result.state);nabuClose();render();}
    else if(action==='keep')await nabuCircuit(false);
    else if(action==='practice')await nabuCircuit(true);
    else if(action==='learn'){if(nabuClient.session.user){await nabuFlush();nabuDisplayedSupport();await nabuFinishExposures();}window.location.assign('/learn');}
    else if(action==='contextual')await nabuShowContextual();
    else if(action==='contextual-rule')await nabuShowContextual('gloss-highlight-rule');
    else if(action==='structure')await nabuShowStructure();
    else if(action==='structure-unit')nabuStructureUnit(control.dataset.unit);
    else if(action==='lexama-choice')await nabuShowStructure(Number(control.dataset.choice),nabuStructure?.view.lexama?.profile);
    else if(action==='lexama-profile')await nabuShowStructure(null,control.dataset.profile);
    else if(action==='passage-help'){var current=scribeSubj();if(current)await nabuGenerate('context-analysis',[current],undefined,scribeScope==='topic'?'selection':scribeScope);}
    else if(action==='term'){var r=nabuSelectedRange();if(r)await nabuGenerate('term-cards',[r]);}
    else if(action==='translate')await prepareLt(true);
    else if(action==='cancel'){if(!nabuJob)throw Error('There is no selected generation to cancel.');var jobEpoch=nabuClient.epoch,jobId=nabuJob.id,job=nabuAcceptJob((await nabuClient.request('/api/lexa/jobs/'+encodeURIComponent(jobId))).job,jobEpoch,jobId);nabuAcceptJob((await nabuClient.command('/api/lexa/jobs/'+encodeURIComponent(job.id)+'/cancel',{expectedRevision:job.revision})).job,jobEpoch,jobId);nabuBar();}
    else if(action==='job')await nabuInspectJob();
    else if(action==='reconcile-generation')await nabuReconcileGeneration();
    else if(action==='resume-job')await nabuResumeJob();
    else if(action==='apply-job')await nabuApplyRecovered();
    else if(action==='dismiss-job'){nabuClient.persist(nabuClient.key('last-job'),null);nabuJob=null;nabuClose();nabuBar();}
    else if(action==='history'){var T=cur(),history=T._nabu?await nabuClient.request('/api/lexa/documents/'+encodeURIComponent(T._nabu.documentId)+'/history'):{document:T,rawLocalSourceRecovery:nabuLocalExport().rawLocalSourceRecovery};nabuDialog('Source and annotation history','<p>Previous source revisions, cached help and manual marks are historical records. They are not assessment outcomes.</p><pre>'+esc(JSON.stringify(history,null,2))+'</pre>');if(T.text&&Object.keys(T.gloss||{}).length)nabuRecordExposure({start:0,end:T.text.length},T,true);nabuHistoricalVisible=[];[history.current,...(history.history||[])].filter(Boolean).forEach(function(row){try{var ref=typeof row.source_ref==='string'?JSON.parse(row.source_ref):row.source_ref,payload=typeof row.payload==='string'?JSON.parse(row.payload):row.payload,doc=payload&&(payload.document||payload);if(ref&&doc&&['gloss','lines','lt','qa','gl','ll','tl','notes'].some(function(k){return doc[k]&&Object.keys(doc[k]).length;})){nabuHistoricalVisible.push(ref);nabuRecordHistorical(ref,true);}}catch(e){}});}
  }catch(e){nabuDialogError(e);}
});
document.addEventListener('toggle',function(ev){
  var el=ev.target;if(!el.open||!nabuConnected||!A)return;
  var T=cur(),r=nabuSelectedRange();
  if(r&&el.classList.contains('nabu-why')){
    var card=nabuCard(T,sel.key,r);nabuRecordExposure(r,T,false,'dictionary','reason',nabuArtifact(card,'reason'),crypto.randomUUID());
  }else if(el.closest('.nabu-structure-detail')&&nabuStructure?.view.mnemonic){
    var view=nabuStructure.view;nabuRecordExposure(view.selection,T,false,'structure','memory-aid',nabuArtifact(view,'memory-aid'),crypto.randomUUID());
  }
},true);
document.addEventListener('submit',function(ev){if(ev.target.id==='nabu-auth'){ev.preventDefault();nabuAuth(false).catch(nabuDialogError);}else if(ev.target.id==='nabu-recover'||ev.target.id==='nabu-rotate-recovery'){ev.preventDefault();nabuRecover(ev.target.id==='nabu-rotate-recovery').catch(nabuDialogError);}});
document.addEventListener('change',async function(ev){try{
  if(ev.target.id==='nabu-scribe-scope'){scribeScope=ev.target.value;}
  else if(ev.target.id==='nabu-output'){state.explanationLanguage=ev.target.value;save();if(A)refresh();nabuBar();}
  else if(ev.target.id==='nabu-import-file'&&ev.target.files[0]){var file=ev.target.files[0];if(file.size>N.MAX_STATE_BYTES)throw Error('The import exceeds 4 MiB.');await nabuPreview(await file.text());}
}catch(e){nabuDialogError(e);}});
document.addEventListener('keydown',function(ev){
  var d=$('#nabu-dialog');if(d.hidden)return;
  if(ev.key==='Escape'){ev.preventDefault();ev.stopImmediatePropagation();nabuClose();}
  else if(ev.key==='Tab'){var controls=[...d.querySelectorAll('input,button,select,a[href]')].filter(function(x){return !x.disabled;});if(!controls.length)return;var first=controls[0],last=controls[controls.length-1];if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus();}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus();}}
},true);
var nabuOriginalDrops=renderDrops;
renderDrops=function(){nabuOriginalDrops();var more=$('#more');if(more&&!more.hidden&&cur()&&A)more.insertAdjacentHTML('beforeend','<button class="btn" data-nabu="translate"'+(sampleState==='ready'?'':' disabled')+'>Generate missing line translations</button><p class="nabu-manual">System language changes the interface. Help language is selected above. Device speech uses available browser voices; it is not source audio alignment or a pronunciation assessment.</p>');};
function nabuResumeConnection(){if(nabuStandalone)return;var previous=nabuClient.epoch;nabuClient.refreshSession().then(function(){if(previous!==nabuClient.epoch||!nabuConnected)nabuConnect();else nabuBar();}).catch(function(e){if(e.code==='LEXA_STALE')return;nabuStatus='Reconnecting · your reading position is preserved';nabuBar();});}
window.addEventListener('focus',nabuResumeConnection);
window.addEventListener('online',nabuResumeConnection);
window.addEventListener('offline',function(){if(!nabuStandalone){nabuStatus='Reconnecting · your reading position is preserved';nabuBar();}});
window.addEventListener('storage',function(ev){if(ev.key&&ev.key.startsWith('nabu-lexa:account:'))nabuResumeConnection();});
window.addEventListener('beforeunload',function(ev){if(nabuClient.session.user&&(nabuClient.running||nabuClient.paused||nabuClient.desired)){ev.preventDefault();ev.returnValue='';}});
load();sampleState='none';render();
window.NabuLexa={ready:nabuConnect(),snapshot:function(){return nabuClone(state);},source:function(){return cur()&&nabuClone(cur());},selection:function(){var r=nabuRange();return r&&{start:r.start,end:r.end};},flush:nabuFlush,previewImport:nabuPreview,generate:nabuGenerate,client:nabuClient};
