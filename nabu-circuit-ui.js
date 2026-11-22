/** The same learner-facing card, reader and practice surface for web and Chrome.
 * Every learning decision and score comes from the account service. This module
 * owns transient presentation state, never a second model or a private outbox.
 */
import * as SourceIntake from './nabu-source-intake.js';
let instanceCount = 0;
const DIRECTIONS = ['reading', 'listening', 'writing', 'speaking'];
const TERMINAL = new Set(['delivered', 'cancelled', 'expired', 'shadowed']);
const TECHNICAL_BLOCKERS = new Set(['client-renderer-or-response-unavailable','client-playback-unavailable','authored-playback-asset-unavailable','speech-scoring-unavailable','audio-unavailable-or-disabled','direction-not-selected','time-budget-exceeded']);
const labels = {reading:'Reading',listening:'Listening',writing:'Writing',speaking:'Speaking'};
const reasonCopy = {
  'time-budget-exceeded':'This check needs more time than you have chosen. You can keep reading.',
  'unsolicited-disabled':'You have chosen uninterrupted reading.',
  'wait-for-boundary':'Nabu is waiting for a stopping point.',
  'learner-busy':'This is not a good moment to interrupt.',
  'minimum-gap':'You have had a suggestion recently. There is no rush.',
  'interruption-count-limit':'You have reached your suggestion limit for this session.',
  'interruption-time-limit':'You have used your chosen practice time for this session.',
  'goal-excludes-practice':'Your current goal is to keep reading.',
  'goal-excludes-interruptions':'Your current intention asks for uninterrupted reading.',
  'practice-not-enrolled':'You have not kept this passage for practice.',
  'independent-return-not-due':'A later visit will give you a more useful check.',
  'repair-before-unsolicited-retest':'An explanation may be more useful than another test right now.',
  'reviewed-help-unavailable':'There is no authored explanation for this passage yet.',
  'requested-action-unavailable':'That kind of check is not available for this passage yet.',
  'ladder-policy':'This check follows the evidence from your earlier attempts.',
  'same-source-or-reviewed-variation':'It uses this phrase or another authored context for it.',
  'conditional-model-task-choice':'Your previous answers help Nabu choose this check.',
};

export function mountCircuitExperience({root,client,initialSource=null,initialLanguage=null,
  onAccountRequest=null,onClose=null,onLookup=null,compact=false,showNavigation=true}={}) {
  if (!root?.ownerDocument || !client) throw new TypeError('A mounted element and Circuit client are required.');
  const document=root.ownerDocument, window=document.defaultView, prefix='circuit-'+(++instanceCount)+'-';
  const state={epoch:0,sourceEpoch:0,destroyed:false,space:'read',catalogue:null,preferences:null,
    preferenceRevision:0,saved:[],savedTotal:0,savedOffset:null,language:initialLanguage,
    current:null,snapshot:null,help:null,practice:null,proposal:null,busy:false,
    choice:null,answer:'',helpOpen:true,loaded:false,selection:null,readingPlace:null,
    workspace:null,workspaceRevision:0,workspaceLoaded:false,workspaceError:false,goal:null,intentContext:null,
    rehearsal:null,goalEditRef:undefined,analysis:null,analysisBusy:false,bridgeReturn:null,
    mediaPosition:null,mediaLoop:null,mediaKey:null,failedPlayback:new Set(),playbackBusy:false,
    intakeSegments:null,intakeOrigin:'pasted',intakeParsed:null,pendingExposures:new Map(),feedbackPending:null,
    practiceEpoch:0,pendingPracticeClosures:new Map(),pendingPracticeStarts:new Set(),answerPending:null};
  const nodes={};
  const listenerCleanup=[];
  let intakeReadSequence=0;
  let workspaceQueue=Promise.resolve(),practiceClosureQueue=Promise.resolve();
  let speech=null,playbackQueue=Promise.resolve(),exposureQueue=Promise.resolve(),placeTimer=null,mediaCleanup=null;
  function el(tag,text,cls) {
    const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);
    if(cls)n.className=cls;return n;
  }
  function icon(name) {
    const paths={book:'M3 5c4-1 6 0 9 2 3-2 5-3 9-2v14c-4-1-6 0-9 2-3-2-5-3-9-2zM12 7v14',
      bookmark:'M6 3h12v18l-6-4-6 4z',arrow:'M4 12h16m-6-6 6 6-6 6',
      check:'m5 12 4 4L19 6',spark:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
      close:'m6 6 12 12M18 6 6 18',settings:'M4 7h16M4 17h16M8 4v6M16 14v6',plus:'M12 4v16M4 12h16'};
    const n=document.createElementNS('http://www.w3.org/2000/svg','svg');
    n.setAttribute('viewBox','0 0 24 24');n.setAttribute('aria-hidden','true');
    const p=document.createElementNS(n.namespaceURI,'path');p.setAttribute('d',paths[name]||paths.spark);n.append(p);return n;
  }
  function button(text,action,cls='secondary',name=null) {
    const n=el('button',null,'ce-button ce-'+cls);n.type='button';
    if(name)n.append(icon(name));n.append(el('span',text));
    if(action)n.addEventListener('click',()=>{
      if(n.disabled)return;
      const token=state.epoch;n.disabled=true;
      void run(action).finally(()=>{if(alive(token)&&n.isConnected)n.disabled=false;});
    });return n;
  }
  function labelled(label,control) {
    if(!control.id)control.id=prefix+'field-'+(++instanceCount);
    const row=el('label',null,'ce-field');row.htmlFor=control.id;row.append(el('span',label),control);return row;
  }
  function textBlock(text,language,cls='') {const n=el('p',text,cls);n.dir='auto';if(language)n.lang=language;return n;}
  function focusContent(node) {if(node){if(!node.matches('button,input,textarea,select,a[href]'))node.tabIndex=-1;node.focus({preventScroll:true});}}
  function empty(title,copy,action=null) {
    const n=el('section',null,'ce-empty');n.append(icon('book'),el('h2',title),el('p',copy));if(action)n.append(action);return n;
  }
  function currentActor() {return client.state?.().actor||null;}
  function alive(token=state.epoch) {return !state.destroyed&&token===state.epoch;}
  function sourceAlive(token,sourceToken) {return alive(token)&&sourceToken===state.sourceEpoch;}
  function status(message='',error=false) {
    nodes.status.textContent=message;nodes.status.dataset.error=String(error);
    nodes.status.setAttribute('role',error?'alert':'status');
  }
  function knownError(error) {
    if(error?.name==='AbortError'||['NABU_CIRCUIT_STALE','CIRCUIT_STALE','CIRCUIT_STALE_ACCOUNT','CIRCUIT_CLOSED'].includes(error?.code))return '';
    if(error?.code==='CIRCUIT_CLOSE_PENDING')return 'Retry closing the previous check before starting another scored check. Your reading remains available.';
    return ({401:'Sign in to open your saved reading and practice.',403:'Your session or permission changed. Reconnect before continuing.',
      404:'This passage or exercise is no longer available.',409:'This item changed. Refresh it before trying again.',
      413:'This passage is too long. Choose a shorter selection.',422:'Check the selected text and your answer, then try again.',
      429:'Please wait a little before trying again.',503:'Connected practice is unavailable just now. Your saved records are still there.'})[error?.status]
      || 'Nabu could not confirm that action. Reconnect and try again; your existing records are still there.';
  }
  async function run(action) {
    if(state.destroyed)return;
    const token=state.epoch;
    try {return await action();}
    catch(error){if(alive(token)){const message=knownError(error);if(message)status(message,true);}}
  }
  function setBusy(value) {
    state.busy=value;root.setAttribute('aria-busy',String(value));if(nodes.openOwn)nodes.openOwn.disabled=value;
    const submit=nodes.practiceBody?.querySelector('.ce-answer-form button[type="submit"]');
    if(submit)submit.disabled=value||state.practice?.status!=='open'||state.playbackBusy||(state.practice?.task?.requiresPlayback&&!state.practice?.playbackRecorded);
  }
  function languageName(code) {return state.catalogue?.languages.find(x=>x.code===code)?.name||code||'';}
  function hasWorkspace() {return !!state.catalogue?.features?.workspace&&typeof client.workspace==='function'&&typeof client.setWorkspace==='function';}
  function hasGoal() {return !!state.catalogue?.features?.goal&&typeof client.goal==='function';}
  function hasDeadline() {return !!(state.catalogue?.features?.goal?.supportsDeadline||state.catalogue?.features?.goal?.schemaVersion>=2);}
  function hasAnalysis() {return !!state.catalogue?.features?.sourceAnalysis&&typeof client.analysis==='function';}
  function deadlineInput(at) {
    if(!Number.isFinite(at))return '';
    const d=new Date(at),pad=value=>String(value).padStart(2,'0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function deviceTimeZone() {try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{return 'UTC';}}
  function selectedIntentRef() {
    const intent=state.intentContext?.immediateIntent;
    return intent?{id:intent.id,revision:intent.revision}:null;
  }
  function safeSourceURL(value) {
    if(!value)return null;
    try {const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}
    catch{return null;}
  }
  function timeLabel(seconds) {return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
  function sourceRef(source=state.snapshot?.card.source) {return source?{contentId:source.contentId,version:source.version,language:source.language}:null;}
  function safeMediaURL(value) {
    const safe=safeSourceURL(value);if(!safe)return null;
    const url=new URL(safe);return url.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(url.hostname)?safe:null;
  }
  function hasMedia() {return !!(state.catalogue?.features?.sourceMedia||state.catalogue?.features?.sourceAnalysis);}
  async function loadTextFile(file) {
    if(!file)return;const token=state.epoch,readSequence=++intakeReadSequence;
    if(file.size>100000||!/\.(txt|srt|vtt)$/i.test(file.name)){status('Choose a UTF-8 text, SRT or VTT file under 100 KB. Your current draft is unchanged.',true);return;}
    if(nodes.text.value){status('Your draft is still here. Clear it before loading a different text file.',true);return;}
    try {
      const buffer=typeof file.arrayBuffer==='function'?await file.arrayBuffer():await new Promise((resolve,reject)=>{const reader=new window.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsArrayBuffer(file);});
      const parsed=SourceIntake.parseTextImport(SourceIntake.decodeTextUpload(buffer),file.name);
      if(!alive(token)||readSequence!==intakeReadSequence)return;
      if(nodes.text.value){status('Your new draft is still here. The file was not inserted over it.',true);return;}
      if(!parsed.text.trim()||parsed.text.length>20000||(parsed.segments?.length||0)>80)throw Error('Passage limit');
      nodes.text.value=parsed.text;nodes.title.value=Array.from(file.name.replace(/\.(txt|srt|vtt)$/i,'')).reduce((s,c)=>s.length+c.length<=100?s+c:s,'');state.intakeSegments=parsed.segments;state.intakeOrigin='uploaded';state.intakeParsed=parsed;
      status(parsed.segments?'Review the extracted subtitle text and provided timings, then open it. Nothing has been sent.':'Review the file text, choose its language, then open it. Nothing has been sent.');
    } catch(error) {if(alive(token)&&readSequence===intakeReadSequence)status(error?.message||'The file could not be read. Keep the original and try a UTF-8 TXT, SRT or VTT copy; your draft is unchanged.',true);}
  }
  function playbackKey(asset) {return asset?`${asset.kind}:${asset.id}:${asset.version}`:'';}
  function speechVoice(asset) {
    if(asset?.kind!=='speech-synthesis'||typeof window?.SpeechSynthesisUtterance!=='function'||!window?.speechSynthesis?.getVoices)return null;
    const wanted=String(asset.language||'').toLowerCase();
    const voices=window.speechSynthesis.getVoices();
    return voices.find(v=>v.lang?.toLowerCase()===wanted)||voices.find(v=>v.lang?.toLowerCase().split('-')[0]===wanted.split('-')[0])||null;
  }
  function clientCapabilities() {
    const assets=[];
    for(const scene of state.catalogue?.scenes||[])for(const task of scene.reviewedTasks||[]){
      const asset=task.playback;
      if(asset&&speechVoice(asset)&&!state.failedPlayback.has(playbackKey(asset)))assets.push({id:asset.id,version:asset.version,kind:asset.kind});
    }
    return {schemaVersion:1,renderers:['text',...(assets.length?['speech-synthesis']:[])],responseModes:['choice','text'],playableAssets:assets};
  }
  function stopSpeech() {
    const active=speech;speech=null;if(active)active.cancelled=true;
    if(active&&window?.speechSynthesis)window.speechSynthesis.cancel();
    state.playbackBusy=false;
  }
  function stopSourceMedia({record=true}={}) {
    if(mediaCleanup){mediaCleanup(record);mediaCleanup=null;}
    state.mediaKey=null;
  }
  function pauseSourcePlayback() {
    const media=nodes.article?.querySelector('.ce-media-player audio,.ce-media-player video');
    if(media?.dataset.loaded==='true'&&!media.paused){try{media.pause();}catch{}}
  }
  function sameSource(a,b) {
    return !!a&&!!b&&a.contentId===b.contentId&&a.version===b.version&&a.language===b.language;
  }
  function savedReadingPosition(source=state.snapshot?.card.source) {
    return sameSource(state.readingPlace?.sourceRef,sourceRef(source))?state.readingPlace.position:null;
  }
  function selectedPassage(source=state.snapshot?.card.source) {
    if(!source)return null;
    const position=savedReadingPosition(source),start=position?.selectionStart,end=position?.selectionEnd;
    // Locators use UTF-16 units, as do browser selections and the account API.
    // A handoff selects an occurrence without changing its original source,
    // authored task or assessment condition.
    const splitsPair=i=>i>0&&i<source.text.length&&/[\uD800-\uDBFF]/.test(source.text[i-1])&&/[\uDC00-\uDFFF]/.test(source.text[i]);
    if(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>start&&end<=source.text.length&&!splitsPair(start)&&!splitsPair(end))
      return {text:source.text.slice(start,end),start,end};
    const text=source.selectedText||source.phrase;
    if(!text)return null;
    const offset=Number.isInteger(source.offset)&&source.text.slice(source.offset,source.offset+text.length)===text?source.offset:source.text.indexOf(text);
    return {text,start:offset,end:offset<0?null:offset+text.length};
  }
  function currentPosition() {
    const source=state.snapshot?.card.source,position=savedReadingPosition(source);
    const max=Math.max(0,(document.documentElement?.scrollHeight||0)-(window?.innerHeight||0));
    return {selectionStart:position?.selectionStart??source?.offset??null,selectionEnd:position?.selectionEnd??source?.endOffset??null,
      seconds:Number.isFinite(state.mediaPosition)?Math.round(state.mediaPosition):source?.seconds??null,
      scrollFraction:state.space!=='read'?position?.scrollFraction??null:max>0?Math.max(0,Math.min(1,(window?.scrollY||0)/max)):null};
  }
  function restorePlace(position) {
    if(!position)return;
    state.readingPlace={sourceRef:sourceRef(),position:{...position}};
    paintArticle();paintCard();
    if(Number.isFinite(position.seconds))state.mediaPosition=position.seconds;
    if(state.space==='read'&&Number.isFinite(position.scrollFraction)){
      const max=Math.max(0,(document.documentElement?.scrollHeight||0)-(window?.innerHeight||0));
      if(max>0)window?.scrollTo?.({top:max*position.scrollFraction,behavior:'instant'});
    }
  }
  function paintExposureStatus() {
    if(nodes.retryExposure)nodes.retryExposure.hidden=state.pendingExposures.size===0;
  }
  function recordExposure(kind,detail={},source=state.snapshot?.card.source) {
    if(!source||!state.catalogue?.features?.sourceExposure||!client.exposure)return Promise.resolve();
    const token=state.epoch,body={requestId:globalThis.crypto.randomUUID(),sourceRef:sourceRef(source),kind,observedAt:Date.now(),...detail};
    state.pendingExposures.set(body.requestId,body);
    const send=async()=>{if(!alive(token))return;try{const result=await client.exposure(body);if(alive(token)){state.pendingExposures.delete(body.requestId);paintExposureStatus();}return result;}
      catch(error){if(alive(token)){paintExposureStatus();status('Your source is still open, but this support record could not be confirmed. Retry it before starting a scored check.',true);}throw error;}};
    const operation=exposureQueue.then(send,send);exposureQueue=operation.catch(()=>{});return operation;
  }
  async function confirmExposures() {
    await exposureQueue;
    if(state.pendingExposures.size)throw Object.assign(new Error('Support records pending'),{status:503});
  }
  async function retryExposures() {
    const token=state.epoch;await exposureQueue;if(!alive(token))return;
    for(const body of [...state.pendingExposures.values()]){await client.exposure(body);if(!alive(token))return;state.pendingExposures.delete(body.requestId);}
    paintExposureStatus();status('Your support records are confirmed. You can continue when you are ready.');
  }
  function paintPracticeClosures() {
    const pending=state.pendingPracticeClosures.size>0,failed=[...state.pendingPracticeClosures.values()].some(entry=>entry.failed);
    if(nodes.practiceClosureNotice){nodes.practiceClosureNotice.hidden=!pending;nodes.practiceClosureNotice.textContent=failed
      ?'Closing the previous check could not be confirmed. You can keep reading. Retry before starting another scored check.'
      :'Closing the previous check. You can keep reading while Nabu confirms it.';}
    if(nodes.retryPracticeClose)nodes.retryPracticeClose.hidden=!failed;
  }
  function sendPracticeClosure(entry,{reconcile=false}={}) {
    const token=entry.token;
    const send=async()=>{
      await entry.playback;
      if(!alive(token)||!state.pendingPracticeClosures.has(entry.attempt.id))return;
      let attempt=entry.attempt;
      try {
        if(reconcile&&client.getAttempt){
          const latest=await client.getAttempt(attempt.id);if(!alive(token))return;attempt=latest.attempt;
        }
        if(attempt.status==='open'){
          if(!client.cancelAttempt)throw Object.assign(new Error('Check closure unavailable'),{status:503});
          try {await client.cancelAttempt(attempt);}
          catch(error){
            // A support/playback/answer can finish while the learner leaves.
            // Re-read this exact attempt; never merge its result into another one.
            if(error?.status!==409||!client.getAttempt)throw error;
            const latest=await client.getAttempt(attempt.id);if(!alive(token))return;attempt=latest.attempt;
            if(attempt.status==='open')await client.cancelAttempt(attempt);
          }
        }
        if(!alive(token))return;state.pendingPracticeClosures.delete(entry.attempt.id);paintPracticeClosures();
      } catch(error){if(alive(token)){entry.failed=true;paintPracticeClosures();}throw error;}
    };
    const result=practiceClosureQueue.then(send,send);practiceClosureQueue=result.catch(()=>{});return result;
  }
  function queuePracticeClosure(attempt) {
    if(attempt?.status!=='open'||state.pendingPracticeClosures.has(attempt.id))return;
    const entry={attempt,token:state.epoch,playback:playbackQueue,failed:false};
    state.pendingPracticeClosures.set(attempt.id,entry);paintPracticeClosures();
    void sendPracticeClosure(entry).catch(()=>{});
  }
  function retirePractice({clearRehearsal=true}={}) {
    state.practiceEpoch++;stopSpeech();queuePracticeClosure(state.practice);
    state.practice=null;if(clearRehearsal)state.rehearsal=null;state.choice=null;state.answer='';state.answerPending=null;
    setBusy(false);paintPractice();
  }
  async function confirmPracticeClosures() {
    await Promise.allSettled([...state.pendingPracticeStarts]);
    await practiceClosureQueue;
    if(state.pendingPracticeClosures.size)throw Object.assign(new Error('Previous check closure pending'),{status:503,code:'CIRCUIT_CLOSE_PENDING'});
  }
  async function retryPracticeClosures() {
    const token=state.epoch;await practiceClosureQueue;if(!alive(token))return;
    for(const entry of [...state.pendingPracticeClosures.values()]){
      await sendPracticeClosure(entry,{reconcile:true});if(!alive(token))return;
    }
    paintPracticeClosures();status('The previous check is closed. You can choose another whenever you like.');
  }
  function applyWorkspace(result) {
    state.workspace=result.workspace;state.workspaceRevision=result.revision;state.workspaceLoaded=true;state.workspaceError=false;
    if(Object.hasOwn(result,'intentContext'))state.intentContext=result.intentContext;
    if(Object.hasOwn(result,'goal'))state.goal=result.goal;
    paintPurpose();
  }
  function queueWorkspaceWrite(save) {
    const result=workspaceQueue.then(save,save);workspaceQueue=result.catch(()=>{});return result;
  }
  function saveWorkspace(patch,{sourceToken=null}={}) {
    if(!hasWorkspace()||!state.workspaceLoaded)return Promise.resolve();
    const token=state.epoch;
    const save=async()=>{
      if(!alive(token)||sourceToken!==null&&sourceToken!==state.sourceEpoch)return;
      const body={expectedRevision:state.workspaceRevision,workspace:{...state.workspace,...patch,productMode:null,intentRef:selectedIntentRef()}};
      try {
        const result=await client.setWorkspace(body);
        if(alive(token))applyWorkspace(result);
      } catch(error) {
        if(alive(token)){state.workspaceError=true;paintPurpose();}
        throw error;
      }
    };
    return queueWorkspaceWrite(save);
  }
  async function saveCurrentPlace() {
    if(!state.current)return;
    const source=state.snapshot?.card.source;
    await saveWorkspace({space:state.space,sourceRef:{contentId:source.contentId,version:source.version,language:source.language},
      position:currentPosition()},{sourceToken:state.sourceEpoch});
  }
  function relativeDue(at) {
    if(at===null||at===undefined)return 'Open whenever you like';
    if(at<=Date.now())return 'Ready for another visit';
    return 'Return '+new Date(at).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
  }
  function requestContext({practice=false,requested=true,boundary=false}={}) {
    return {goalMode:practice?'practice':state.preferences?.goalMode||'understand',
      requested,boundary,busy:document.visibilityState==='hidden',...(state.catalogue?.features?.clientCapabilities?{clientCapabilities:clientCapabilities()}: {})};
  }
  function requestSource(context=requestContext()) {
    if(!state.current)throw new Error('Choose a source first.');
    return {language:state.current.language,contentId:state.current.contentId,context};
  }

  function buildShell() {
    root.replaceChildren();root.classList.add('circuit-experience');root.classList.toggle('ce-compact',compact);
    const header=el('header',null,'ce-header'),identity=el('div');
    identity.append(el('p','A LITTLE NOW. MORE NEXT TIME.','ce-eyebrow'));
    nodes.heading=el('h1','Stay with what moves you.');identity.append(nodes.heading);
    const tools=el('div',null,'ce-header-tools');
    const settings=button('Reading preferences',()=>{nodes.settings.open=!nodes.settings.open;nodes.settings.scrollIntoView?.({block:'nearest'});},'icon','settings');
    tools.append(settings);
    if(onClose)tools.append(button('Classic Nabu',()=>onClose(),'text'));
    header.append(identity,tools);root.append(header);
    nodes.nav=el('nav',null,'ce-tabs');nodes.nav.setAttribute('aria-label','Reading spaces');
    for(const [key,title,symbol] of [['read','Read','book'],['saved','Saved','bookmark'],['practice','Practice','spark']]) {
      const b=button(title,()=>setSpace(key),'tab',symbol);b.dataset.space=key;nodes.nav.append(b);
    }
    nodes.nav.hidden=!showNavigation;root.append(nodes.nav);
    nodes.status=el('p','','ce-status');nodes.status.setAttribute('aria-live','polite');nodes.status.setAttribute('aria-atomic','true');root.append(nodes.status);
    nodes.retryExposure=button('Retry recording support',()=>retryExposures(),'text');nodes.retryExposure.hidden=true;root.append(nodes.retryExposure);
    nodes.practiceClosureNotice=el('p','','ce-small');nodes.practiceClosureNotice.hidden=true;nodes.practiceClosureNotice.setAttribute('role','status');root.append(nodes.practiceClosureNotice);
    nodes.retryPracticeClose=button('Retry closing the previous check',()=>retryPracticeClosures(),'text');nodes.retryPracticeClose.hidden=true;root.append(nodes.retryPracticeClose);
    nodes.gate=el('section',null,'ce-gate');root.append(nodes.gate);
    nodes.workspace=el('div',null,'ce-workspace');root.append(nodes.workspace);
    buildSettings();buildPurpose();buildReader();buildSaved();buildPractice();buildFeedback();
    const footer=el('footer',null,'ce-footer');nodes.feedbackTrigger=button('Send feedback',()=>{
      if(!currentActor()){if(onAccountRequest)return onAccountRequest();status('Sign in before sending feedback.',true);return;}
      nodes.feedbackPanel.hidden=false;(state.feedbackPending?nodes.feedbackSend:nodes.feedbackMessage).focus();
    },'text');footer.append(el('span','Read at your pace. Keep what matters.'),nodes.feedbackTrigger);root.append(footer);
  }
  function buildSettings() {
    nodes.settings=el('details',null,'ce-preferences');nodes.settings.append(el('summary','Your reading rhythm'));
    const body=el('div',null,'ce-preferences-body');
    nodes.allow=el('input');nodes.allow.type='checkbox';
    body.append(labelled('Offer a small practice suggestion when I choose a stopping point',nodes.allow));
    body.append(el('p','Off means uninterrupted reading. You can always ask for help or start practice yourself.','ce-muted'));
    const grid=el('div',null,'ce-settings-grid');
    nodes.maxCount=el('input');nodes.maxCount.type='number';nodes.maxCount.min='0';nodes.maxCount.max='100';
    nodes.goal=el('select');for(const [value,text] of [['understand','Understand this piece'],['practice','Make room for practice'],['browse','Just browse']]){const o=el('option',text);o.value=value;nodes.goal.append(o);}
    grid.append(labelled('Your goal right now',nodes.goal),labelled('Suggestions per session',nodes.maxCount));body.append(grid);
    nodes.savePrefs=button('Save my preferences',savePreferences,'primary');body.append(nodes.savePrefs);
    body.append(el('p','Suggestions are limited by your saved time and spacing preferences. Estimated time is a planning limit, not a measure of your attention.','ce-small'));
    nodes.settings.append(body);nodes.workspace.append(nodes.settings);
  }
  function buildPurpose() {
    nodes.purpose=el('section',null,'ce-purpose');nodes.purpose.hidden=true;nodes.purpose.setAttribute('aria-label','Your purpose and place');
    const head=el('div',null,'ce-purpose-heading');nodes.purposeSummary=el('p','What would make this useful to you?');
    head.append(nodes.purposeSummary,button('Change my purpose',()=>{
      if(!nodes.purposeEditor.open)state.goalEditRef=selectedIntentRef();
      nodes.purposeEditor.open=!nodes.purposeEditor.open;if(nodes.purposeEditor.open)nodes.activity.focus();else state.goalEditRef=undefined;
    },'text'));
    nodes.purposeEditor=el('details',null,'ce-purpose-editor');nodes.purposeEditor.append(el('summary','Your purpose · optional'));
    nodes.purposeEditor.addEventListener('toggle',()=>{if(nodes.purposeEditor.open&&state.goalEditRef===undefined)state.goalEditRef=selectedIntentRef();else if(!nodes.purposeEditor.open)state.goalEditRef=undefined;});
    const form=el('form');nodes.activity=el('input');nodes.activity.maxLength=1200;nodes.activity.placeholder='Understand the chorus of this song';nodes.activity.dir='auto';
    nodes.destination=el('input');nodes.destination.maxLength=400;nodes.destination.placeholder='For example: enjoy a concert with a friend';nodes.destination.dir='auto';
    nodes.timeHorizon=el('input');nodes.timeHorizon.maxLength=120;nodes.timeHorizon.placeholder='For example: in two days';
    nodes.minutes=el('input');nodes.minutes.type='number';nodes.minutes.min='1';nodes.minutes.max='240';nodes.minutes.placeholder='Optional';
    nodes.meaningLanguage=el('select');nodes.goalDirection=el('select');nodes.goalDirection.multiple=true;nodes.goalDirection.size=4;
    for(const [value,label] of [['reading','Understand what I read'],['listening','Understand what I hear'],['speaking','Say it myself'],['writing','Write it myself']]){const option=el('option',label);option.value=value;nodes.goalDirection.append(option);}
    const row=el('div',null,'ce-purpose-grid');row.append(labelled('By when? (optional)',nodes.timeHorizon),labelled('Minutes for this visit (optional)',nodes.minutes),labelled('Meanings in',nodes.meaningLanguage),labelled('What would you like to practise?',nodes.goalDirection));
    nodes.deadline=el('input');nodes.deadline.type='datetime-local';nodes.deadlineConfirm=el('input');nodes.deadlineConfirm.type='checkbox';
    nodes.deadlineSection=el('div',null,'ce-deadline');nodes.deadlineSection.hidden=true;
    nodes.deadlineZone=el('p','Dates are shown in '+deviceTimeZone()+'.','ce-small');
    nodes.deadline.addEventListener('input',()=>{
      nodes.deadlineConfirm.checked=false;
      const value=new Date(nodes.deadline.value).getTime();
      nodes.deadlineZone.textContent=nodes.deadline.value?(Number.isFinite(value)&&deadlineInput(value)===nodes.deadline.value
        ?'Confirm '+new Date(value).toLocaleString(undefined,{timeZoneName:'short'})+' in '+deviceTimeZone()+'.'
        :'That local time is not valid in '+deviceTimeZone()+'. Choose another time.'):'Dates are shown in '+deviceTimeZone()+'.';
    });
    nodes.deadlineSection.append(labelled('A specific deadline (optional)',nodes.deadline),nodes.deadlineZone,
      labelled('Use this date and time for my goal',nodes.deadlineConfirm));
    nodes.purposeSave=button('Save my purpose',null,'primary');nodes.purposeSave.type='submit';
    form.append(labelled('What would you like to do with this?',nodes.activity),labelled('A bigger goal (optional)',nodes.destination),row,nodes.deadlineSection,
      el('p','A short sentence is enough. Your purpose can change; it does not tell Nabu what you already know. Available checks may not cover every way you want to practise yet.','ce-small'),
      el('p','Your meaning language applies to requested lookups. Existing exercises keep their own prompts and help.','ce-small'));
    const actions=el('div',null,'ce-purpose-actions');actions.append(nodes.purposeSave,button('Explore without a goal',()=>savePurpose(true),'text'));form.append(actions);
    nodes.goalConflict=el('div',null,'ce-goal-conflict');nodes.goalConflict.hidden=true;
    nodes.goalConflict.append(el('p','Your saved purpose changed while this form was open. Your edits are still here.','ce-small'),
      button('Discard edits and reload purpose',async()=>{
        const token=state.epoch,result=await client.workspace();if(!alive(token))return;
        nodes.purposeEditor.open=false;applyWorkspace(result);state.goalEditRef=selectedIntentRef();nodes.purposeEditor.open=true;nodes.goalConflict.hidden=true;nodes.activity.focus();status('Opened your latest saved purpose.');
      },'text'));
    form.append(nodes.goalConflict);
    form.addEventListener('submit',event=>{event.preventDefault();if(!nodes.purposeSave.disabled)void run(()=>savePurpose(false));});
    nodes.purposeEditor.append(form);nodes.placeNotice=el('p','','ce-small');nodes.placeNotice.setAttribute('aria-live','polite');
    nodes.retryPlace=button('Retry saving my place',async()=>{const result=await client.workspace();applyWorkspace(result);await saveCurrentPlace();status('Your place is saved.');},'text');nodes.retryPlace.hidden=true;
    nodes.goalReview=el('p','','ce-small ce-goal-review');nodes.goalReview.hidden=true;
    nodes.purpose.append(head,nodes.goalReview,nodes.purposeEditor,nodes.placeNotice,nodes.retryPlace);nodes.workspace.append(nodes.purpose);
  }
  function paintPurpose() {
    if(!nodes.purpose)return;
    nodes.purpose.hidden=!hasGoal()||!state.workspaceLoaded;
    nodes.deadlineSection.hidden=!hasDeadline();
    const goal=state.goal;
    nodes.purposeSummary.textContent=goal?.activity||'Explore at your own pace. A goal is optional.';
    nodes.goalReview.hidden=goal?.deadlineStatus!=='passed';
    nodes.goalReview.textContent=goal?.deadlineStatus==='passed'?'Your saved deadline has passed. Keep reading, or use Change my purpose to choose what matters now.':'';
    const detail=[goal?.destination?`Toward: ${goal.destination}`:null,goal?.timeHorizon?`By: ${goal.timeHorizon}`:null,
      state.workspace?.minutes?`${state.workspace.minutes} minutes planned for this visit`:null,
      Number.isFinite(goal?.deadlineAt)?'Deadline: '+new Date(goal.deadlineAt).toLocaleString():null].filter(Boolean).join(' · ');
    nodes.purposeSummary.title=detail;
    // Preserve a draft through background resume writes and unsuccessful saves.
    if(!nodes.purposeEditor.open){
      nodes.activity.value=goal?.activity||'';nodes.destination.value=goal?.destination||'';nodes.timeHorizon.value=goal?.timeHorizon||'';
      nodes.minutes.value=String(state.workspace?.minutes??goal?.minutes??'');
      nodes.meaningLanguage.value=state.workspace?.explanationLanguage||goal?.explanationLanguage||'en';
      const modalities=goal?.modalities?.filter(x=>DIRECTIONS.includes(x));
      for(const option of nodes.goalDirection.options)option.selected=(modalities?.length?modalities:['reading']).includes(option.value);
      nodes.deadline.value=deadlineInput(goal?.deadlineAt);nodes.deadlineConfirm.checked=Number.isFinite(goal?.deadlineAt);
      nodes.deadlineZone.textContent='Dates are shown in '+deviceTimeZone()+'.'+(goal?.deadlineTimeZone&&goal.deadlineTimeZone!==deviceTimeZone()?' Your saved deadline was confirmed in '+goal.deadlineTimeZone+'.':'');
    }
    nodes.placeNotice.textContent=state.workspaceError?'Your passage is open, but your latest place could not be confirmed. Try saving it again.':detail||'Your next visit can return to this passage.';
    nodes.retryPlace.hidden=!state.workspaceError;
  }
  async function savePurpose(clear=false) {
    if(!hasGoal()||!state.workspaceLoaded)return;
    const activity=nodes.activity.value.trim(),minutes=nodes.minutes.value.trim()?Number(nodes.minutes.value):null;
    if(!clear&&!activity){status('Write what you want to do, or choose Explore without a goal.',true);nodes.activity.focus();return;}
    if(minutes!==null&&(!Number.isInteger(minutes)||minutes<1||minutes>240)){status('Choose between 1 and 240 minutes, or leave it blank.',true);nodes.minutes.focus();return;}
    const modalities=[...nodes.goalDirection.selectedOptions].map(option=>option.value);
    if(!clear&&!modalities.length){status('Choose at least one way you would like to practise.',true);nodes.goalDirection.focus();return;}
    const deadlineAt=hasDeadline()&&nodes.deadlineConfirm.checked?new Date(nodes.deadline.value).getTime():null;
    if(!clear&&hasDeadline()&&nodes.deadlineConfirm.checked&&(!Number.isFinite(deadlineAt)||deadlineInput(deadlineAt)!==nodes.deadline.value)){
      status('Choose a valid local date and time before confirming the deadline.',true);nodes.deadline.focus();return;
    }
    const token=state.epoch,source=state.snapshot?.card.source;
    const goal=clear?null:{activity,destination:nodes.destination.value.trim()||null,timeHorizon:nodes.timeHorizon.value.trim()||null,
      language:source?.language||state.language,modalities,minutes,explanationLanguage:nodes.meaningLanguage.value||null,
      ...(hasDeadline()?{deadlineAt,deadlineTimeZone:deadlineAt===null?null:deviceTimeZone()}:{}),
      sourceRef:source?{contentId:source.contentId,version:source.version,language:source.language}:null};
    const expectedIntentRef=state.goalEditRef===undefined?selectedIntentRef():state.goalEditRef;
    nodes.purposeSave.disabled=true;
    try {
      // A prior navigation receipt must settle before a new goal is applied;
      // otherwise its older projection could overwrite the accepted goal.
      const result=await queueWorkspaceWrite(async()=>{
        if(!alive(token))return null;
        const result=await client.goal({expectedIntentRef,goal});if(!alive(token))return null;
        state.intentContext=result.intentContext;state.goal=result.goal;
        if(!clear)state.workspace={...state.workspace,minutes,explanationLanguage:goal.explanationLanguage};
        return result;
      });
      if(!alive(token)||!result)return;
      nodes.purposeEditor.open=false;state.goalEditRef=undefined;paintPurpose();
      let savedPlace=true;
      try {await saveWorkspace({intentRef:result.intent?{id:result.intent.id,revision:result.intent.revision}:null,
        minutes:clear?state.workspace?.minutes:minutes,explanationLanguage:clear?state.workspace?.explanationLanguage:goal.explanationLanguage});}
      catch{savedPlace=false;}
      if(!alive(token))return;nodes.goalConflict.hidden=true;paintPurpose();await refresh();
      status(savedPlace?(clear?'You can explore without a fixed goal.':'Your purpose is saved. You can change it whenever you like.'):'Your purpose is saved. Retry saving your latest place above.',!savedPlace);
    } catch(error){if(alive(token)&&error?.status===409)nodes.goalConflict.hidden=false;throw error;
    } finally {if(alive(token))nodes.purposeSave.disabled=false;}
  }
  function buildReader() {
    nodes.read=el('section',null,'ce-read-space');nodes.read.setAttribute('aria-label','Read');
    const controls=el('div',null,'ce-source-controls');
    nodes.language=el('select');nodes.language.addEventListener('change',()=>{state.language=nodes.language.value;fillSources();});
    nodes.source=el('select');controls.append(labelled('Language',nodes.language),labelled('A place to begin',nodes.source),button('Open passage',()=>openCatalogue(),'primary','arrow'));
    nodes.read.append(controls);
    nodes.intake=el('details',null,'ce-intake');nodes.intake.append(el('summary','Bring something of your own'));
    const form=el('form'),row=el('div',null,'ce-input-row');
    nodes.title=el('input');nodes.title.maxLength=100;nodes.title.placeholder='A song, a message, a passage';
    nodes.ownLanguage=el('select');nodes.ownLanguage.required=true;row.append(labelled('Title (optional)',nodes.title),labelled('Language of this text',nodes.ownLanguage));
    nodes.text=el('textarea');nodes.text.rows=5;nodes.text.maxLength=20000;nodes.text.dir='auto';nodes.text.placeholder='Paste a passage you want to understand…';
    nodes.text.addEventListener('input',()=>{intakeReadSequence++;state.intakeSegments=null;state.intakeOrigin=state.intakeParsed?.sourceImport?'uploaded':'pasted';});
    nodes.text.addEventListener('paste',event=>{
      if(nodes.text.value||!event.clipboardData)return;
      const text=event.clipboardData.getData('text/plain');try{SourceIntake.checkSourceText(text);}catch{return;}
      event.preventDefault();intakeReadSequence++;nodes.text.value=text;state.intakeParsed={text,segments:null,sourceImport:null};state.intakeSegments=null;state.intakeOrigin='pasted';
    });
    nodes.textFile=el('input');nodes.textFile.type='file';nodes.textFile.accept='.txt,.srt,.vtt,text/plain,text/vtt';
    nodes.textFile.addEventListener('change',()=>{const file=nodes.textFile.files?.[0];void run(()=>loadTextFile(file));nodes.textFile.value='';});
    nodes.textFileLabel=labelled('Or load a text or subtitle file',nodes.textFile);
    nodes.sourceURL=el('input');nodes.sourceURL.type='url';nodes.sourceURL.maxLength=2000;nodes.sourceURL.placeholder='https://…';
    nodes.sourceSeconds=el('input');nodes.sourceSeconds.type='number';nodes.sourceSeconds.min='0';nodes.sourceSeconds.max='86400';nodes.sourceSeconds.placeholder='For example: 42';
    const locator=el('details',null,'ce-source-locator');locator.append(el('summary','Keep a link or a moment in audio/video (optional)'));
    const locatorRow=el('div',null,'ce-input-row');locatorRow.append(labelled('Original link',nodes.sourceURL),labelled('Playback position in seconds',nodes.sourceSeconds));
    locator.append(locatorRow,el('p','The link and position are saved with your passage. Nabu does not fetch a transcript or start playback from this form.','ce-small'));
    nodes.mediaFields=el('details',null,'ce-source-media-fields');nodes.mediaFields.hidden=true;nodes.mediaFields.append(el('summary','Attach playable audio or video (optional)'));
    nodes.mediaURL=el('input');nodes.mediaURL.type='url';nodes.mediaURL.maxLength=2000;nodes.mediaURL.placeholder='https://…/recording.mp3';
    nodes.mediaKind=el('select');for(const [value,title] of [['audio','Audio file'],['video','Video file']]){const option=el('option',title);option.value=value;nodes.mediaKind.append(option);}
    nodes.variety=el('input');nodes.variety.maxLength=100;nodes.variety.placeholder='For example: Cantonese or Mexican Spanish';
    const mediaRow=el('div',null,'ce-input-row');mediaRow.append(labelled('Playable file link',nodes.mediaURL),labelled('Media type',nodes.mediaKind));
    nodes.mediaFields.append(mediaRow,labelled('Language variety (optional)',nodes.variety),el('p','Use a permitted HTTPS media file, not a video webpage. Nabu connects to that host only when you open the player. A transcript remains separate.','ce-small'));
    const send=button('Open my passage',null,'primary','arrow');send.type='submit';nodes.openOwn=send;
    form.append(row,labelled('Your passage',nodes.text),nodes.textFileLabel,locator,nodes.mediaFields,el('p','Highlight a short phrase before opening to keep its place in the full passage. Opening sends this text to your Nabu account. Your unsent draft stays in this tab.','ce-small'),send,
      button('Clear this draft',()=>{nodes.title.value='';nodes.text.value='';nodes.sourceURL.value='';nodes.sourceSeconds.value='';nodes.ownLanguage.value='';nodes.mediaURL.value='';nodes.variety.value='';state.intakeSegments=null;state.intakeParsed=null;intakeReadSequence++;state.intakeOrigin='pasted';status('The unsent draft is cleared. Your open passage is unchanged.');},'text'));
    form.addEventListener('submit',event=>{event.preventDefault();if(!state.busy)void run(()=>openOwn());else status('Your current passage is still opening. Try again in a moment.');});nodes.intake.append(form);nodes.read.append(nodes.intake);
    nodes.preparation=el('section',null,'ce-preparation');nodes.preparation.hidden=true;nodes.preparation.setAttribute('aria-label','Prepare for this source');nodes.read.append(nodes.preparation);
    const layout=el('div',null,'ce-reader-layout');nodes.article=el('article',null,'ce-passage');nodes.article.tabIndex=-1;
    nodes.article.dataset.contentId='';nodes.card=el('aside',null,'ce-context-card');nodes.card.setAttribute('aria-label','This moment');
    layout.append(nodes.article,nodes.card);nodes.read.append(layout);
    nodes.suggestion=el('section',null,'ce-suggestion');nodes.suggestion.hidden=true;nodes.read.append(nodes.suggestion);
    nodes.workspace.append(nodes.read);
  }
  function buildSaved() {
    nodes.saved=el('section',null,'ce-saved-space');nodes.saved.setAttribute('aria-label','Saved passages');
    const head=el('div',null,'ce-section-heading');head.append(el('div'));head.firstChild.append(el('p','A PLACE TO COME BACK TO','ce-eyebrow'),el('h2','The moments you kept.'));
    nodes.savedCount=el('span','','ce-count');head.append(nodes.savedCount);nodes.saved.append(head);
    nodes.savedList=el('div',null,'ce-saved-grid');nodes.saved.append(nodes.savedList);
    nodes.more=button('Load more saved passages',()=>loadSaved(true),'secondary');nodes.saved.append(nodes.more);nodes.workspace.append(nodes.saved);
  }
  function buildPractice() {
    nodes.practice=el('section',null,'ce-practice-space');nodes.practice.setAttribute('aria-label','Practice');
    nodes.practiceBody=el('div',null,'ce-practice-body');nodes.practice.append(nodes.practiceBody);nodes.workspace.append(nodes.practice);
  }
  function buildFeedback() {
    nodes.feedbackPanel=el('section',null,'ce-feedback');nodes.feedbackPanel.hidden=true;nodes.feedbackPanel.setAttribute('aria-label','Product feedback');
    nodes.feedbackPanel.append(el('p','HELP SHAPE NABU','ce-eyebrow'),el('h2','What could feel better?'));
    const form=el('form');nodes.feedbackCategory=el('select');
    for(const [value,label] of [['confusing','Something was confusing'],['bug','Something did not work'],['idea','An idea for Nabu']]){const option=el('option',label);option.value=value;nodes.feedbackCategory.append(option);}
    nodes.feedbackMessage=el('textarea');nodes.feedbackMessage.rows=4;nodes.feedbackMessage.maxLength=2000;nodes.feedbackMessage.dir='auto';nodes.feedbackMessage.required=true;
    nodes.feedbackContext=el('input');nodes.feedbackContext.type='checkbox';
    form.append(labelled('What kind of feedback?',nodes.feedbackCategory),labelled('Your note',nodes.feedbackMessage),
      el('p','Your note goes to this Nabu server for product feedback. Passages and answers are not attached.','ce-small'),labelled('Include the current space and language',nodes.feedbackContext));
    const actions=el('div',null,'ce-feedback-actions'),submit=button('Send my note',null,'primary');submit.type='submit';nodes.feedbackSend=submit;
    actions.append(submit,button('Close feedback',()=>{nodes.feedbackPanel.hidden=true;focusContent(nodes.feedbackTrigger);},'text'));form.append(actions);
    nodes.feedbackStatus=el('p','','ce-small');nodes.feedbackStatus.setAttribute('aria-live','polite');nodes.feedbackStatus.setAttribute('role','status');form.append(nodes.feedbackStatus);
    function lockNote() {const pending=!!state.feedbackPending;nodes.feedbackMessage.readOnly=pending;nodes.feedbackCategory.disabled=pending;nodes.feedbackContext.disabled=pending;}
    form.addEventListener('submit',event=>{event.preventDefault();void run(async()=>{
      if(submit.disabled)return;
      const message=nodes.feedbackMessage.value.trim();if(!message){nodes.feedbackMessage.focus();return;}
      const token=state.epoch,context={space:state.space},language=state.current?.language||state.language;if(language)context.language=language;
      // A server may have received a note even when its acknowledgement is lost.
      // Freeze this exact note and optional context until its receipt is known;
      // navigation or a malformed acknowledgement must not create a new report.
      if(!state.feedbackPending)state.feedbackPending={requestId:globalThis.crypto.randomUUID(),category:nodes.feedbackCategory.value,message,...(nodes.feedbackContext.checked?{context}:{})};
      submit.disabled=true;lockNote();nodes.feedbackPanel.setAttribute('aria-busy','true');nodes.feedbackStatus.setAttribute('role','status');nodes.feedbackStatus.textContent='Sending your note…';
      try {
        const result=await client.feedback(state.feedbackPending);
        if(!alive(token))return;
        if(typeof result?.id!=='string'||!result.id)throw new Error('Feedback acknowledgement unavailable.');
        const returnFocus=nodes.feedbackPanel.contains(document.activeElement);
        state.feedbackPending=null;nodes.feedbackMessage.value='';nodes.feedbackContext.checked=false;nodes.feedbackPanel.hidden=true;nodes.feedbackStatus.textContent='';
        status('Thank you. Your feedback was received. Reference: '+result.id+'.');if(returnFocus)focusContent(nodes.feedbackTrigger);
      } catch(error) {
        if(alive(token)){
          const rejected=error?.status>=400&&error.status<500&&error.status!==408;
          if(rejected)state.feedbackPending=null;
          nodes.feedbackStatus.setAttribute('role','alert');nodes.feedbackStatus.textContent=rejected
            ?'Your note was not accepted. It is still here; check it or reconnect before sending again.'
            :'Sending could not be confirmed. Your original note is kept in this tab. Use Send my note to retry the same report, or close feedback and continue reading.';
        }
        throw error;
      } finally {if(alive(token)){submit.disabled=false;lockNote();nodes.feedbackPanel.setAttribute('aria-busy','false');}}
    });});
    nodes.feedbackPanel.append(form);root.append(nodes.feedbackPanel);
  }
  function fillSources() {
    const chosen=nodes.source.value;nodes.source.replaceChildren();
    for(const source of state.catalogue?.scenes.filter(s=>s.language===state.language)||[]) {
      const option=el('option',source.title);option.value=source.contentId;nodes.source.append(option);
    }
    if([...nodes.source.options].some(o=>o.value===chosen))nodes.source.value=chosen;
    if(![nodes.title,nodes.text,nodes.sourceURL,nodes.sourceSeconds].some(node=>node.value.trim()))nodes.ownLanguage.value=state.language;
  }
  function paintCatalogue() {
    nodes.mediaFields.hidden=!hasMedia();nodes.textFileLabel.hidden=!hasMedia();
    for(const select of [nodes.language,nodes.ownLanguage,nodes.meaningLanguage]) {
      select.replaceChildren();if(select===nodes.ownLanguage){const o=el('option','Choose the language');o.value='';select.append(o);}
      for(const language of state.catalogue.languages){const o=el('option',language.name);o.value=language.code;select.append(o);}
    }
    if(!state.catalogue.languages.some(l=>l.code===state.language))state.language=state.catalogue.languages.find(l=>l.code==='es')?.code||state.catalogue.languages[0]?.code;
    nodes.language.value=state.language;nodes.ownLanguage.value=state.language;nodes.meaningLanguage.value='en';fillSources();
  }
  function paintPreferences() {
    nodes.allow.checked=state.preferences?.unsolicitedEnabled===true;
    nodes.maxCount.value=String(state.preferences?.maxPerSession??3);nodes.goal.value=state.preferences?.goalMode||'understand';
  }
  async function savePreferences() {
    const token=state.epoch;if(!state.preferences)return;
    const max=Number(nodes.maxCount.value);if(!Number.isInteger(max)||max<0||max>100){status('Choose a suggestion limit from 0 to 100.',true);return;}
    const result=await client.setPreferences({expectedRevision:state.preferenceRevision,
      preferences:{...state.preferences,unsolicitedEnabled:nodes.allow.checked,maxPerSession:max,goalMode:nodes.goal.value}});
    if(!alive(token))return;state.preferences=result.preferences;state.preferenceRevision=result.revision;paintPreferences();
    if(!state.preferences.unsolicitedEnabled)await dismissSuggestion();
    await refresh();status('Your reading preferences are saved.');
  }
  function paintArticle() {
    if(!state.snapshot)return;
    const source=state.snapshot.card.source,selected=selectedPassage(source),selectionKey=selected?`${selected.start}:${selected.end}`:'';
    if(nodes.article.dataset.contentId===source.contentId&&nodes.article.dataset.sourceVersion===String(source.version)&&nodes.article.dataset.selection===selectionKey)return;
    stopSourceMedia();nodes.article.replaceChildren();nodes.article.dataset.contentId=source.contentId;
    nodes.article.dataset.sourceVersion=String(source.version);nodes.article.dataset.selection=selectionKey;
    const top=el('div',null,'ce-passage-top');top.append(el('span',languageName(source.language),'ce-language-mark'),el('span',source.origin==='catalogue'?'Nabu original':'Your passage','ce-origin'));
    const title=el('h2',source.title,'ce-passage-title');title.dir='auto';
    const context=source.context&&source.context!==source.text?textBlock(source.context,null,'ce-passage-context'):null;
    const paragraph=el('p',null,'ce-reading-text');paragraph.lang=source.language;paragraph.dir='auto';
    const selectedPhrase=selected?.text;
    const phrase=selectedPhrase?.length<=600?selectedPhrase:null;
    const offset=phrase?selected.start:-1;
    if(phrase&&offset>=0) {
      paragraph.append(document.createTextNode(source.text.slice(0,offset)));
      const highlight=button(phrase,()=>{state.helpOpen=true;paintCard();if(compact)nodes.card.scrollIntoView?.({block:'nearest',behavior:window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?'instant':'smooth'});},'phrase');
      highlight.lang=source.language;highlight.dir='auto';highlight.setAttribute('aria-label','Open this phrase: '+phrase);paragraph.append(highlight,document.createTextNode(source.text.slice(offset+phrase.length)));
    } else paragraph.textContent=source.text;
    const foot=el('div',null,'ce-passage-bottom');foot.append(el('span','Highlight a phrase to open it in context.'));
    const openSelected=button('Open selected phrase',()=>openSelection(),'secondary','spark');openSelected.hidden=true;openSelected.dataset.openSelection='true';foot.append(openSelected);
    const pause=button('A good place to pause',()=>requestSuggestion(),'text','spark');pause.dataset.pause='true';foot.append(pause);
    nodes.article.append(top,title);if(context)nodes.article.append(context);
    const sourceURL=safeSourceURL(source.sourceUrl);
    if(sourceURL||Number.isInteger(source.seconds)){
      const locator=el('div',null,'ce-original-source');
      if(sourceURL){const link=el('a','Open original','ce-button ce-text');link.href=sourceURL;link.target='_blank';link.rel='noopener noreferrer';locator.append(link);}
      if(Number.isInteger(source.seconds))locator.append(el('span','Saved playback position '+timeLabel(source.seconds),'ce-small'));
      nodes.article.append(locator);
    }
    paintSourcePlayer(source,nodes.article);
    nodes.article.append(paragraph,foot);
    if(state.catalogue?.features?.sourceRevision&&source.origin!=='catalogue')paintCorrection(source,nodes.article);
    state.selection=null;
    for(const type of ['mouseup','keyup','touchend'])paragraph.addEventListener(type,rememberSelection);
  }
  function paintSourcePlayer(source,host) {
    const asset=source.media;if(!asset)return;
    const url=safeMediaURL(asset.url),parsed=url?new URL(url):null;
    const unavailable=!parsed?'This media reference cannot play inside Nabu. Use an HTTPS audio or video file link.'
      :parsed.protocol==='http:'&&window?.NabuNative?'This native app requires an HTTPS media file for playback. Your text, media reference and saved position remain available.'
      :parsed.protocol==='http:'&&parsed.hostname==='[::1]'?'This local IPv6 media link cannot play inside Nabu. Use an HTTPS media file link. Your text and saved position remain available.':null;
    if(unavailable){
      const section=el('section',null,'ce-media-player ce-media-unavailable');section.setAttribute('aria-label','Source playback');
      section.append(el('p','Playback unavailable for this link','ce-caption'),el('p',unavailable,'ce-notice'),textBlock('Saved media reference: '+String(asset.url||''),null,'ce-small'));
      host.append(section);return;
    }
    const token=state.epoch,sourceToken=state.sourceEpoch;let playing=false;
    const section=el('section',null,'ce-media-player');section.setAttribute('aria-label','Source playback');
    section.append(el('p',asset.kind==='video'?'Your video source':'Your audio source','ce-caption'));
    const media=el(asset.kind==='video'?'video':'audio');media.controls=true;media.preload='none';media.playsInline=true;media.hidden=true;media.setAttribute('aria-label','Play '+source.title);
    const note=el('p','Open the player to connect to the media host. Playback does not mark anything learned.','ce-small');
    const start=button('Open player',async()=>{
      if(!sourceAlive(token,sourceToken))return;
      if(!media.src){media.src=url;media.dataset.loaded='true';media.hidden=false;media.load();}
      try{await media.play();}catch{if(sourceAlive(token,sourceToken))note.textContent='Playback could not start. Try the player controls, check the file link, or open the original source.';}
    },'secondary','arrow');
    const controls=el('div',null,'ce-media-controls'),speed=el('select');
    for(const n of [0.5,0.75,1,1.25,1.5]){const option=el('option',n+'×');option.value=String(n);speed.append(option);}speed.value='1';speed.addEventListener('change',()=>{media.playbackRate=Number(speed.value);});
    const loopStart=el('input');loopStart.type='number';loopStart.min='0';loopStart.step='0.1';loopStart.value=String(source.seconds??0);
    const loopEnd=el('input');loopEnd.type='number';loopEnd.min='0';loopEnd.step='0.1';loopEnd.placeholder='Seconds';
    const loop=el('input');loop.type='checkbox';const seek=button('Go to saved position',()=>{
      if(!media.src){note.textContent='Open the player first. The saved position is preserved.';return;}
      const seconds=state.mediaPosition??source.seconds??0;if(Number.isFinite(media.duration)&&seconds<media.duration)media.currentTime=seconds;
      else note.textContent='The media duration is not available yet. Your saved position remains '+timeLabel(Math.round(seconds))+'.';
    },'text');
    controls.append(labelled('Playback speed',speed),labelled('Loop from (seconds)',loopStart),labelled('Loop to (seconds)',loopEnd),labelled('Loop this section',loop));
    const segments=(source.segments||[]).filter(s=>Number.isFinite(s.startSeconds)&&Number.isFinite(s.endSeconds));
    const segmentButtons=el('div',null,'ce-segment-buttons');
    for(const segment of segments.slice(0,30))segmentButtons.append(button(`${timeLabel(Math.floor(segment.startSeconds))} · ${source.text.slice(segment.start,segment.end).slice(0,60)}`,()=>{
      loopStart.value=String(segment.startSeconds);loopEnd.value=String(segment.endSeconds);state.mediaPosition=segment.startSeconds;
      if(media.src&&media.readyState>=1)media.currentTime=segment.startSeconds;
      note.textContent=(segment.timingStatus==='estimated'?'Estimated timing. ':'Provided timing. ')+'Open or play this section when you are ready.';
    },'text'));
    const handlers={
      loadedmetadata:()=>{if(!sourceAlive(token,sourceToken))return;const at=state.mediaPosition??source.seconds;if(Number.isFinite(at)&&Number.isFinite(media.duration)&&at<media.duration)media.currentTime=at;note.textContent='The source is ready. Replays are support, not proof of comprehension.';},
      timeupdate:()=>{if(!sourceAlive(token,sourceToken))return;state.mediaPosition=Number.isFinite(media.currentTime)?media.currentTime:state.mediaPosition;
        const a=Number(loopStart.value),b=Number(loopEnd.value);if(loop.checked&&Number.isFinite(a)&&Number.isFinite(b)&&b>a&&media.currentTime>=b&&!media.paused)media.currentTime=a;},
      pause:()=>{if(sourceAlive(token,sourceToken)){const wasPlaying=playing;playing=false;void run(async()=>{if(wasPlaying)await recordExposure('playback-ended',{mediaRef:{id:asset.id,version:asset.version},positionSeconds:Math.max(0,Number(media.currentTime)||0)},source);await saveCurrentPlace();});}},
      playing:()=>{if(sourceAlive(token,sourceToken)){playing=true;void run(()=>recordExposure('playback-started',{mediaRef:{id:asset.id,version:asset.version},positionSeconds:Math.max(0,Number(media.currentTime)||0)},source));}},
      ended:()=>{if(sourceAlive(token,sourceToken)){const wasPlaying=playing;playing=false;void run(async()=>{if(wasPlaying)await recordExposure('playback-ended',{mediaRef:{id:asset.id,version:asset.version},positionSeconds:Math.max(0,Number(media.currentTime)||0)},source);await saveCurrentPlace();});}},
      error:()=>{if(sourceAlive(token,sourceToken))note.textContent='This file could not play here. Your text and saved position remain available. Check the file link or open the original.';},
    };
    for(const [event,handler] of Object.entries(handlers))media.addEventListener(event,handler);
    mediaCleanup=record=>{for(const [event,handler] of Object.entries(handlers))media.removeEventListener(event,handler);
      if(record&&playing&&alive(token))void run(()=>recordExposure('playback-ended',{mediaRef:{id:asset.id,version:asset.version},positionSeconds:Math.max(0,Number(media.currentTime)||0)},source));playing=false;
      if(media.dataset.loaded==='true'){try{media.pause();}catch{}media.removeAttribute('src');}};
    state.mediaKey=playbackKey(asset);section.append(start,media,controls,seek,note);if(segments.length)section.append(segmentButtons);host.append(section);
  }
  function paintCorrection(source,host) {
    const details=el('details',null,'ce-source-correction');details.append(el('summary','Correct this transcript or its timing'));
    const form=el('form'),text=el('textarea');text.rows=6;text.maxLength=20000;text.value=source.text;text.dir='auto';text.lang=source.language;
    const reason=el('input');reason.maxLength=300;reason.placeholder='For example: corrected a misheard line';
    const timingRows=[],timing=el('details');timing.append(el('summary','Correct section timing'));
    for(const segment of source.segments||[]){const row=el('section',null,'ce-timing-row'),start=el('input'),end=el('input'),confidence=el('select');
      for(const control of [start,end]){control.type='number';control.min='0';control.step='0.1';}
      start.value=segment.startSeconds===null||segment.startSeconds===undefined?'':String(segment.startSeconds);end.value=segment.endSeconds===null||segment.endSeconds===undefined?'':String(segment.endSeconds);
      for(const [value,label] of [['none','No timing'],['provided','Checked against the recording'],['estimated','Approximate timing']]){const option=el('option',label);option.value=value;confidence.append(option);}confidence.value=segment.timingStatus||'none';
      row.append(textBlock(source.text.slice(segment.start,segment.end),source.language,'ce-small'),labelled('Starts at (seconds)',start),labelled('Ends at (seconds)',end),labelled('Timing confidence',confidence));timing.append(row);timingRows.push({segment,start,end,confidence});
    }
    timing.append(el('p',timingRows.length?'If you change the transcript, its old timing remains with the previous version. The corrected text starts with unconfirmed timing.':'Import a subtitle file to bring section timings with your transcript.','ce-small'));
    const submit=button('Save a corrected version',null,'secondary');submit.type='submit';
    const conflict=el('section',null,'ce-correction-conflict');conflict.hidden=true;
    form.append(labelled('Corrected transcript',text),labelled('What changed? (optional)',reason),timing,el('p','This creates a new version. Earlier saves and attempts keep the source they used.','ce-small'),submit,conflict);details.append(form);host.append(details);
    form.addEventListener('submit',event=>{event.preventDefault();void run(async()=>{
      if(submit.disabled||!text.value.trim())return;const token=state.epoch,sourceToken=state.sourceEpoch;
      const correctedText=text.value===SourceIntake.textareaText(source.text)?source.text:text.value;
      const segments=correctedText===source.text?timingRows.map(({segment,start,end,confidence})=>({id:segment.id,start:segment.start,end:segment.end,startSeconds:start.value===''?null:Number(start.value),endSeconds:end.value===''?null:Number(end.value),timingStatus:confidence.value})):[];
      submit.disabled=true;
      try{const result=await client.revise({sourceRef:sourceRef(source),text:correctedText,title:source.title,segments,reason:reason.value.trim()||'Learner correction'});
        if(!sourceAlive(token,sourceToken))return;await openSource(result.source);
        if(alive(token))status(result.revision?.anchor?.status==='needs-review'?'The corrected version is open. The earlier saved phrase remains with its original version; select a phrase here to attach a new occurrence.':'The corrected version is open. Earlier attempts and saves keep their original source.');
      }catch(error){
        if(sourceAlive(token,sourceToken)&&error?.status===409){
          const latest=await client.analysis({contentId:source.contentId,language:source.language,context:requestContext()});if(!sourceAlive(token,sourceToken))return;
          const successor=latest.revisionState?.successorRef;
          if(successor){conflict.replaceChildren(el('p','Another correction was saved first. Your edit is still here; it has not replaced the newer version.','ce-small'),button('Open newer version and discard this edit',()=>openSource(successor),'text'));conflict.hidden=false;status('Your correction could not be saved because a newer version exists. Review it before trying again.',true);return;}
        }
        throw error;
      }finally{if(alive(token)&&submit.isConnected)submit.disabled=false;}
    });});
  }
  function paintLadder() {
    const block=el('section',null,'ce-ladder');block.append(el('h3','Your different ways in.'));
    const list=el('ul');
    for(const direction of DIRECTIONS) {
      const row=state.snapshot?.ladder?.[direction],level=Math.min(2,Math.max(0,row?.demonstratedContexts||0));
      const item=el('li');item.append(el('span',labels[direction]));
      const trail=el('span',null,'ce-ladder-trail');trail.setAttribute('aria-hidden','true');
      for(let n=0;n<2;n++)trail.append(el('i','',n<level?'is-demonstrated':''));
      const description=level===0?(row?.independentResponseCount||row?.sameDay?.responses?'Still exploring':'Not checked'):level===1?'One context':'Two contexts';item.append(trail,el('span',description,'ce-ladder-label'));list.append(item);
    }
    block.append(list,el('p','Each direction needs its own evidence. A quiet moment does not tell us what you know.','ce-small'));
    const retention=state.snapshot?.ladder?.reading?.retention;
    const tempos=el('div',null,'ce-tempos'),today=el('div'),later=el('div');
    const count=state.snapshot?.ladder?.reading?.sameDay?.responses||0;
    today.append(el('span','Practice today · UTC'),el('strong',count?`${count} response${count===1?'':'s'}`:'At your pace'));
    later.append(el('span','Return later'),el('strong',retention?.status==='observed-after-delay'?'A later check recorded':retention?.status==='due'?'Ready to revisit':retention?.status==='not-yet-due'?'Let some time pass':'Still to explore'));
    tempos.append(today,later);block.append(tempos);return block;
  }
  function paintCard() {
    nodes.card.replaceChildren();nodes.card.hidden=!state.snapshot;
    if(!state.snapshot)return;
    const card=state.snapshot.card,source=card.source;
    const head=el('div',null,'ce-card-heading');head.append(el('p','IN THIS MOMENT','ce-eyebrow'),icon('bookmark'));nodes.card.append(head);
    const selection=selectedPassage(source)?.text;
    const phrase=el('h2',selection?.length<=600?selection:source.title,'ce-card-phrase');phrase.dir='auto';phrase.lang=source.language;nodes.card.append(phrase);
    nodes.card.append(el('p',source.variety||languageName(source.language),'ce-muted'));
    const help=el('div',null,'ce-help');
    if(state.help?.contentId===source.contentId&&state.help.lookup) {
      const result=state.help.lookup;
      help.append(el('span',result.label||result.provider||'Configured lookup','ce-caption'));
      if(result.text)help.append(textBlock(result.text,null,'ce-explanation'));
      if(Array.isArray(result.candidates))for(const candidate of result.candidates){const choice=el('section',null,'ce-lookup-candidate');choice.append(textBlock(candidate.meaning,null,'ce-explanation'));if(candidate.sense)choice.append(el('p',candidate.sense,'ce-small'));help.append(choice);}
      if(!result.text&&!result.candidates?.length){
        help.append(el('p',result.message||'A meaning is not available from your configured service. Your passage is still open; keep it, try a shorter phrase, or connect a translation service in Settings.','ce-muted'));
        help.append(button('Try the lookup again',()=>openHelp(),'secondary'),button('Keep this context',()=>keep('reference'),'text'));
      }
      help.append(el('p','Check the meaning against your passage. A lookup is help, not evidence that you remember it.','ce-small'));
    } else if(state.help?.contentId===source.contentId&&state.help.support) {
      help.append(el('span','In this context','ce-caption'),textBlock(state.help.support.text,null,'ce-explanation'));
      if(state.help.reason){help.append(el('p',state.help.reason,'ce-small ce-help-reason'));const retry=availableTaskChoices()[0];if(retry)help.append(button('Try the check',()=>beginPractice(retry.taskRef),'secondary','arrow'));}
      help.append(el('p','This explanation is help, not a test of what you remember.','ce-small'));
    } else if(card.help.available||onLookup) help.append(button('Help me understand',()=>openHelp(),'primary','spark'),el('p',card.help.available?'Open just enough help to keep reading.':'Look up using your configured service.','ce-small'));
    else help.append(el('p','Keep this passage with its context. An authored explanation or exercise is not available here yet.','ce-muted'));
    nodes.card.append(help);
    const saves=el('div',null,'ce-save-actions');
    const practice=button(card.mode==='practice'?'Kept for practice':'Keep for practice',()=>keep('practice'),card.mode==='practice'?'kept':'secondary','bookmark');
    const reference=button(card.mode==='reference'?'Kept as reference':'Reference only',()=>keep('reference'),'text');
    practice.disabled=card.mode==='practice';reference.disabled=card.mode==='reference';saves.append(practice,reference);nodes.card.append(saves);
    if(card.kept)nodes.card.append(el('p','Saved with its original context.','ce-saved-confirmation'));
    const start=button('Try a small check',()=>beginPractice(),'secondary','arrow');start.disabled=!card.practice.available;
    nodes.card.append(start,paintLadder());
    if(state.help?.reason&&card.practice.available){
      const choice=el('details',null,'ce-check-choice');choice.append(el('summary','Choose a check yourself'));
      for(const task of availableTaskChoices().slice(0,6))
        choice.append(button((labels[task.direction]||'Practice')+' · '+(task.action==='recognition'?'recognition':'recall'),()=>beginPractice(task.taskRef),'text'));
      nodes.card.append(choice);
    }
    if(!card.practice.available&&source.origin!=='catalogue')nodes.card.append(button('Practise on my own',()=>beginRehearsal(),'text'),el('p','Try recalling your phrase, then compare it with the source. This is unscored.','ce-small'));
    const pause=nodes.article.querySelector('[data-pause]');if(pause)pause.hidden=!state.preferences?.unsolicitedEnabled;
  }
  function applySnapshot(snapshot) {
    state.snapshot=snapshot;state.current={contentId:snapshot.card.source.contentId,language:snapshot.card.source.language};
    paintArticle();paintCard();paintPreparation();
  }
  function paintPreparation() {
    nodes.preparation.replaceChildren();nodes.preparation.hidden=!hasAnalysis()||!state.current;
    if(nodes.preparation.hidden)return;
    const row=el('div',null,'ce-preparation-heading');row.append(el('div'));
    row.firstChild.append(el('p','A WAY INTO THIS PIECE','ce-eyebrow'),el('h3','Make the next few lines easier.'));
    row.append(button(state.analysisBusy?'Looking at this piece…':state.analysis?'Refresh preparation':'Prepare this piece',()=>loadAnalysis(),'secondary','spark'));
    row.querySelector('button').disabled=state.analysisBusy;nodes.preparation.append(row);
    if(state.bridgeReturn){nodes.preparation.append(el('p','This short section belongs to the piece you chose. Your goal stays the same.','ce-small'),button('Return to the original passage',()=>returnFromBridge(),'text','arrow'));}
    if(!state.analysis){nodes.preparation.append(el('p','See its repeated phrases and manageable sections before choosing what to work on. Preparation is optional.','ce-small'));return;}
    const result=state.analysis,analysis=result.analysis||{},preparation=result.preparation||{};
    if(result.revisionState?.successorRef)nodes.preparation.append(el('p','A corrected version is available. This saved source still shows the version it originally used.','ce-small'),button('Open corrected version',()=>openSource(result.revisionState.successorRef),'text','arrow'));
    nodes.preparation.append(el('p',preparation.summary||'The source has been split into smaller sections. These are text features, not a measurement of your knowledge.','ce-preparation-summary'));
    const bridges=preparation.bridges||[];
    if(bridges.length){const list=el('div',null,'ce-bridge-list');
      for(const bridge of bridges.slice(0,6)){const card=el('article',null,'ce-bridge-option');card.append(el('h4',bridge.title||'A shorter section'),textBlock(bridge.text,state.current.language,'ce-bridge-excerpt'),el('p',bridge.reason||'Try a manageable part, then return to your chosen source.','ce-small'),button('Start with this section',()=>openBridge(bridge),'secondary','arrow'));list.append(card);}nodes.preparation.append(list);
    }
    const details=el('details',null,'ce-analysis-details');details.append(el('summary','What Nabu could identify'));
    const segmentCount=analysis.segments?.length;if(Number.isInteger(segmentCount))details.append(el('p',`${segmentCount} section${segmentCount===1?'':'s'} found in this source.`,'ce-small'));
    const repeats=Array.isArray(analysis.repetition)?analysis.repetition:analysis.repetition?.items;
    if(Array.isArray(repeats)&&repeats.length)details.append(el('p','Repeated forms: '+repeats.slice(0,8).map(x=>typeof x==='string'?x:x.form||x.text||x.token).filter(Boolean).join(' · '),'ce-small'));
    details.append(el('p','Repetition and section length are source features. Meaning, prerequisites and personal difficulty can remain uncertain.','ce-small'));
    for(const unknown of (analysis.unknowns||[]).slice(0,8))details.append(el('p',typeof unknown==='string'?unknown:unknown.message||unknown.kind||'Annotation uncertain','ce-small'));
    nodes.preparation.append(details);
  }
  async function loadAnalysis() {
    if(!state.current||!hasAnalysis()||state.analysisBusy)return;
    const token=state.epoch,sourceToken=state.sourceEpoch;state.analysisBusy=true;paintPreparation();
    try {const result=await client.analysis(requestSource());if(!sourceAlive(token,sourceToken))return;
      if(result.sourceRef?.contentId!==state.current.contentId||result.sourceRef?.version!==state.snapshot.card.source.version)throw Object.assign(new Error('Analysis revision mismatch'),{status:409});
      state.analysis=result;status('Preparation is ready. You can keep reading or choose a shorter section.');
    } finally {if(sourceAlive(token,sourceToken)){state.analysisBusy=false;paintPreparation();}}
  }
  async function openBridge(bridge) {
    if(!state.current||!client.bridge)return;const token=state.epoch,sourceToken=state.sourceEpoch;
    const destination={destinationRef:sourceRef(),position:currentPosition(),segmentId:bridge.segmentId};
    await saveCurrentPlace();if(!sourceAlive(token,sourceToken))return;
    const result=await client.bridge({sourceRef:destination.destinationRef,segmentId:bridge.segmentId,returnPosition:destination.position});if(!sourceAlive(token,sourceToken))return;
    const targetId=result.source?.contentId||result.contentId;
    await openSource(result.source||{contentId:targetId,language:state.current.language});
    if(!alive(token)||state.current?.contentId!==targetId)return;state.bridgeReturn={...result.bridge,...destination};paintPreparation();status('A shorter section is open. Return to your original passage whenever you like.');
  }
  async function returnFromBridge() {
    const target=state.bridgeReturn;if(!target?.destinationRef)return;
    await openSource(target.destinationRef);if(state.current?.contentId!==target.destinationRef.contentId)return;
    state.bridgeReturn=null;restorePlace(target.position);paintPreparation();await saveCurrentPlace();status('Back to the passage and goal you chose.');
  }
  async function openCatalogue() {
    const source=state.catalogue?.scenes.find(s=>s.contentId===nodes.source.value);if(source)await openSource(source);
  }
  async function openOwn() {
    if(!nodes.text.value.trim()){status('Add a few lines to begin.',true);nodes.text.focus();return;}
    if(!state.catalogue?.languages.some(language=>language.code===nodes.ownLanguage.value)){status('Choose the language of your passage before opening it.',true);nodes.ownLanguage.focus();return;}
    const sourceUrl=nodes.sourceURL.value.trim(),seconds=nodes.sourceSeconds.value.trim()?Number(nodes.sourceSeconds.value):null;
    if(sourceUrl&&!safeSourceURL(sourceUrl)){status('Use an http or https link without a username or password.',true);nodes.sourceURL.focus();return;}
    if(seconds!==null&&(!Number.isInteger(seconds)||seconds<0||seconds>86400)){status('Use a whole-number playback position from 0 to 86,400 seconds.',true);nodes.sourceSeconds.focus();return;}
    const mediaUrl=nodes.mediaURL.value.trim();
    if(hasMedia()&&mediaUrl&&!safeMediaURL(mediaUrl)){status('Use an HTTPS audio or video file link. Local development files may use localhost.',true);nodes.mediaURL.focus();return;}
    let draft;try{draft=SourceIntake.intakeDraft(state.intakeParsed,nodes.text.value);}catch(error){status(error.message,true);return;}
    const selection=nodes.text.selectionEnd>nodes.text.selectionStart?{selectionStart:SourceIntake.sourceOffsetFromTextarea(draft.text,nodes.text.selectionStart),selectionEnd:SourceIntake.sourceOffsetFromTextarea(draft.text,nodes.text.selectionEnd)}:{};
    await openSource({text:draft.text,title:nodes.title.value.trim()||'My passage',language:nodes.ownLanguage.value,origin:state.intakeOrigin,...selection,
      ...(draft.sourceImport?{sourceImport:draft.sourceImport}:{}),
      ...(draft.segments?{segments:draft.segments}:{}),
      ...(hasMedia()?{variety:nodes.variety.value.trim()||null,...(mediaUrl?{media:{kind:nodes.mediaKind.value,url:safeMediaURL(mediaUrl)}}:{})}:{}),
      ...(sourceUrl?{sourceUrl}:{}),...(seconds===null?{}:{seconds})});
  }
  function stageCapture({text='',title='',sourceUrl='',language=null}={}) {
    if(state.destroyed)return {staged:false,reason:'busy'};
    if(!currentActor())return {staged:false,reason:'sign-in-required'};
    if(state.busy||!state.loaded)return {staged:false,reason:'busy'};
    if(state.rehearsal||state.practice?.status==='open'||state.space==='practice'&&state.practice)
      return {staged:false,reason:'practice-active'};
    if([nodes.title,nodes.text,nodes.sourceURL,nodes.sourceSeconds,nodes.mediaURL,nodes.variety].some(node=>node.value.trim()))return {staged:false,reason:'draft-present'};
    if(typeof text!=='string'||typeof title!=='string'||typeof sourceUrl!=='string'||text.length>20000||title.length>100||sourceUrl.length>2000||
      !text.trim()&&!sourceUrl.trim()||sourceUrl.trim()&&!safeSourceURL(sourceUrl.trim()))return {staged:false,reason:'invalid-capture'};
    nodes.text.value=text;nodes.title.value=title;nodes.sourceURL.value=sourceUrl.trim();nodes.sourceSeconds.value='';
    state.intakeSegments=null;state.intakeParsed={text,segments:null,sourceImport:null};intakeReadSequence++;state.intakeOrigin='pasted';
    nodes.ownLanguage.value=state.catalogue.languages.some(item=>item.code===language)?language:'';
    showSpace('read');nodes.intake.open=true;nodes.intake.scrollIntoView?.({block:'nearest'});
    if(!text.trim()){status('The link is ready. Paste the passage or transcript you want to understand, then choose its language. Nothing has been sent.');nodes.text.focus();}
    else if(!nodes.ownLanguage.value){status('Review the shared passage and choose its language before opening it. Nothing has been sent.');nodes.ownLanguage.focus();}
    else{status('Review the shared passage, then open it when you are ready. Nothing has been sent.');nodes.text.focus();}
    return {staged:true};
  }
  async function openSource(source,{show=true,persist=true}={}) {
    retirePractice();
    const token=state.epoch,sourceToken=++state.sourceEpoch;setBusy(true);status('Opening your passage…');
    stopSpeech();stopSourceMedia();if(placeTimer){window.clearTimeout(placeTimer);placeTimer=null;}
    try {
      await dismissSuggestion();
      if(!sourceAlive(token,sourceToken))return;
      let snapshot;
      if(source.contentId) snapshot=await client.snapshot({contentId:source.contentId,language:source.language,context:requestContext()});
      else {
        const result=await client.intake({text:source.text,title:source.title||'My passage',language:source.language,origin:source.origin||'pasted',
          ...(source.selectionStart===undefined?{}:{selectionStart:source.selectionStart}),...(source.selectionEnd===undefined?{}:{selectionEnd:source.selectionEnd}),
          ...(source.sourceUrl?{sourceUrl:source.sourceUrl}:{}),...(Number.isInteger(source.seconds)?{seconds:source.seconds}:{}),
          ...(source.sourceImport?{sourceImport:source.sourceImport}:{}),
          ...(source.segments?{segments:source.segments}:{}),...(source.variety?{variety:source.variety}:{}),
          ...(hasMedia()?{...(source.media?{media:{kind:source.media.kind,url:source.media.url,...(source.media.mimeType?{mimeType:source.media.mimeType}:{})}}:{}),context:requestContext()}:{} )});
        snapshot=result.snapshot;
      }
      if(!sourceAlive(token,sourceToken))return;
      if(Number.isInteger(source.version)&&snapshot.card.source.version!==source.version)
        throw Object.assign(new Error('This source revision is no longer available.'),{status:409,code:'CIRCUIT_SOURCE_REVISION_CHANGED'});
      state.help=null;state.practice=null;state.rehearsal=null;state.choice=null;state.answer='';state.language=source.language;
      state.analysis=null;state.analysisBusy=false;state.bridgeReturn=snapshot.card.source.bridge||null;
      const savedPosition=sameSource(state.workspace?.sourceRef,sourceRef(snapshot.card.source))?state.workspace.position:null;
      state.readingPlace=savedPosition?{sourceRef:sourceRef(snapshot.card.source),position:{...savedPosition}}:null;
      state.mediaPosition=savedPosition?.seconds??snapshot.card.source.seconds??null;
      nodes.language.value=state.language;fillSources();if(source.contentId)nodes.source.value=source.contentId;
      applySnapshot(snapshot);if(show)showSpace('read');restorePlace(savedPosition);status('');
      if(persist)try{await saveCurrentPlace();}catch(error){if(sourceAlive(token,sourceToken))status('Your passage is open. Your latest place could not be confirmed; retry saving it above.',true);}
    } finally {if(sourceAlive(token,sourceToken))setBusy(false);}
  }
  async function refresh() {
    if(!state.current||!currentActor())return;
    const token=state.epoch,sourceToken=state.sourceEpoch;
    const snapshot=await client.snapshot(requestSource());
    if(sourceAlive(token,sourceToken))applySnapshot(snapshot);
  }
  async function keep(mode) {
    if(!state.current)return;const token=state.epoch,sourceToken=state.sourceEpoch;
    await client.keep({contentId:state.current.contentId,mode});if(!sourceAlive(token,sourceToken))return;
    await refresh();if(sourceAlive(token,sourceToken))status(mode==='practice'?'Kept for a future visit.':'Kept as a reference. Practice is your choice.');
  }
  function sourceTask() {
    return state.catalogue?.scenes.find(s=>s.contentId===state.current?.contentId)?.reviewedTasks.find(t=>t.direction==='reading')?.taskRef
      ||state.snapshot?.candidates.find(c=>c.taskRef&&c.action==='recognition')?.taskRef;
  }
  function availableTaskChoices() {return (state.snapshot?.candidates||[]).filter(c=>c.delivery?.kind==='practice'&&!c.reasons?.some(reason=>TECHNICAL_BLOCKERS.has(reason))).sort((a,b)=>(b.priority||0)-(a.priority||0));}
  async function openHelp({taskRef:requestedTask=null,supportId:requestedSupport=null}={}) {
    if(!state.current)return;const token=state.epoch,sourceToken=state.sourceEpoch;
    const plan=state.snapshot?.selected?.assistancePlan;
    const taskRef=requestedTask||(plan?.supportId?state.snapshot?.selected?.delivery?.taskRef:null)||sourceTask();
    if(!taskRef){
      if(!onLookup){status('An authored explanation is not available for this passage yet.');return;}
      const source=state.snapshot.card.source,selection=selectedPassage(source),text=selection?.text||source.text;
      if(text.length>2000){status('Highlight a shorter phrase to look it up with the surrounding context.');return;}
      let lookup;
      const lookupSource=selection?.start>=0?{...source,offset:selection.start,endOffset:selection.end,selectedText:selection.text}:source;
      try {lookup=await onLookup({text,context:source.text,language:source.language,source:lookupSource,targetLanguage:state.workspace?.explanationLanguage||state.goal?.explanationLanguage||null});}
      catch(error){
        if(!sourceAlive(token,sourceToken))return;
        if(error?.status===401||error?.status===403||/STALE|CLOSED/.test(error?.code||''))throw error;
        lookup={message:error?.code==='CIRCUIT_SAME_LANGUAGE_UNAVAILABLE'
          ?'Same-language explanations are not available from this lookup. Choose another meaning language in Your purpose, or keep reading.'
          :'A meaning could not be retrieved. Your passage is still open. Try a shorter phrase, keep the context, or connect a translation service in Settings.'};
      }
      if(!sourceAlive(token,sourceToken))return;
      if(lookup?.text||lookup?.candidates?.length){await recordExposure('lookup-opened',{},source);if(!sourceAlive(token,sourceToken))return;}
      state.help={contentId:source.contentId,lookup:lookup||{message:'Your configured service did not return a meaning.'}};paintCard();status('Your lookup is open.');return;
    }
    const begun=await client.start({...state.current,taskRef,readOnly:true,context:requestContext()});if(!sourceAlive(token,sourceToken))return;
    const chosenSupport=requestedSupport||plan?.supportId;
    const extra=(chosenSupport?begun.attempt.task.supports.find(s=>s.id===chosenSupport&&s.role==='extra'):null)
      ||begun.attempt.task.supports.find(s=>s.type==='translation'&&s.role==='extra')||begun.attempt.task.supports.find(s=>s.role==='extra');
    if(!extra){status('No additional explanation is available for this passage.');return;}
    const result=await client.reveal(begun.attempt,extra.id);if(!sourceAlive(token,sourceToken))return;
    state.help={contentId:state.current.contentId,attempt:result.attempt,support:result.support,
      reason:chosenSupport===extra.id?plan?.explanation||null:null};paintCard();status('Help is open. Take your time with the passage.');
  }
  function rememberSelection() {
    const selection=window?.getSelection?.(),paragraph=nodes.article.querySelector('.ce-reading-text');
    const control=nodes.article.querySelector('[data-open-selection]');
    if(!paragraph||!selection?.rangeCount||selection.isCollapsed){state.selection=null;if(control)control.hidden=true;return;}
    const range=selection.getRangeAt(0);
    if(!paragraph.contains(range.startContainer)||!paragraph.contains(range.endContainer)){state.selection=null;if(control)control.hidden=true;return;}
    const before=document.createRange();before.selectNodeContents(paragraph);before.setEnd(range.startContainer,range.startOffset);
    const start=before.toString().length,end=start+range.toString().length;
    if(end<=start||end-start>600||!range.toString().trim()){state.selection=null;if(control)control.hidden=true;return;}
    state.selection={contentId:state.current.contentId,start,end};if(control)control.hidden=false;
  }
  async function openSelection() {
    const selection=state.selection,source=state.snapshot?.card.source;
    if(!selection||selection.contentId!==source?.contentId)return;
    const scroll=window?.scrollY||0,token=state.epoch,sourceToken=state.sourceEpoch+1;
    await openSource({text:source.text,title:source.title,language:source.language,origin:'highlight',
      selectionStart:selection.start,selectionEnd:selection.end,sourceUrl:source.sourceUrl,seconds:Number.isFinite(state.mediaPosition)?Math.round(state.mediaPosition):source.seconds,
      media:source.media,segments:source.segments,variety:source.variety,sourceImport:source.sourceImport});
    if(sourceAlive(token,sourceToken)){window?.scrollTo?.({top:scroll,behavior:'instant'});await openHelp();}
  }
  function showSpace(space) {
    const previous=state.space;
    if(previous==='read'&&space!=='read'&&state.current){
      state.readingPlace={sourceRef:sourceRef(),position:currentPosition()};
      if(placeTimer){window.clearTimeout(placeTimer);placeTimer=null;}
    }
    if(space!=='read')pauseSourcePlayback();
    state.space=space;nodes.read.hidden=space!=='read';nodes.saved.hidden=space!=='saved';nodes.practice.hidden=space!=='practice';
    nodes.heading.textContent={read:'Stay with what moves you.',saved:'Keep the moment.',practice:'Make a little more your own.'}[space];
    for(const b of nodes.nav.querySelectorAll('[data-space]')){if(b.dataset.space===space)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
    root.dataset.space=space;
    if(previous!=='read'&&space==='read')restorePlace(savedReadingPosition());
  }
  async function setSpace(space) {
    if(!['read','saved','practice'].includes(space))throw new TypeError('Unknown reading space.');
    if(space!=='practice')retirePractice({clearRehearsal:false});
    showSpace(space);if(!state.loaded)return;
    return run(async()=>{if(space==='saved')await loadSaved();else if(space==='practice')paintPractice();if(state.current)await saveCurrentPlace();else await saveWorkspace({space});});
  }
  async function loadSaved(more=false) {
    const token=state.epoch;status('Opening your saved passages…');
    const result=await client.saved({offset:more?(state.savedOffset||0):0,limit:24});if(!alive(token))return;
    state.saved=more?[...state.saved,...result.items]:result.items;state.savedTotal=result.total??state.saved.length;state.savedOffset=result.nextOffset??null;
    paintSaved();status('');
  }
  function paintSaved() {
    nodes.savedList.replaceChildren();nodes.savedCount.textContent=`${state.savedTotal} kept`;nodes.more.hidden=state.savedOffset===null;
    if(!state.saved.length){nodes.savedList.append(empty('Something worth coming back to.','Keep a phrase while you read. Its context will be waiting here.',button('Find a passage',()=>setSpace('read'),'primary','arrow')));return;}
    for(const item of state.saved) {
      const tile=el('article',null,'ce-saved-card');tile.dataset.contentId=item.contentId;
      const top=el('div',null,'ce-saved-card-top');top.append(el('span',languageName(item.language),'ce-caption'),icon('bookmark'));
      tile.append(top,textBlock(item.phrase||item.source?.selectedText||item.text,item.language,'ce-saved-phrase'),textBlock(item.title,null,'ce-saved-title'));
      const note=item.mode==='reference'?'Kept as a reference':item.mode==='familiar'?'Practice paused':relativeDue(item.dueAt);tile.append(el('p',note,'ce-small'));
      const actions=el('div',null,'ce-saved-actions');actions.append(button('Read again',()=>openSource(item),'secondary','arrow'));
      if(item.practiceAvailable)actions.append(button('A small check',()=>openSavedPractice(item),'text'));
      else if(item.source?.origin!=='catalogue')actions.append(button('Practise on my own',()=>openSavedPractice(item,{rehearsal:true}),'text'));
      tile.append(actions);nodes.savedList.append(tile);
    }
  }
  async function openSavedPractice(item,{rehearsal=false}={}) {
    const token=state.epoch,sourceToken=state.sourceEpoch+1,practiceToken=state.practiceEpoch+1;
    await openSource(item);
    // The gesture belongs to this exact source open. A newer passage or a
    // deliberate exit must not inherit its request for a check or rehearsal.
    if(!sourceAlive(token,sourceToken)||practiceToken!==state.practiceEpoch||state.current?.contentId!==item.contentId)return;
    if(rehearsal)await beginRehearsal();else await beginPractice();
  }
  async function beginPractice(taskRef=null) {
    if(!state.current){showSpace('read');status('Choose a passage first, then try a small check.');return;}
    const token=state.epoch,sourceToken=state.sourceEpoch,practiceToken=++state.practiceEpoch;
    const current=()=>sourceAlive(token,sourceToken)&&practiceToken===state.practiceEpoch;
    stopSpeech();pauseSourcePlayback();setBusy(true);status('Finding a useful check…');
    try {
      await confirmPracticeClosures();if(!current())return;
      await confirmExposures();if(!current())return;
      if(!taskRef) {
        const snapshot=await client.snapshot(requestSource(requestContext({practice:true})));
        if(!current())return;
        applySnapshot(snapshot);
        if(snapshot.selected?.delivery?.kind==='contextual-help'||snapshot.selected?.delivery?.kind==='bridge'){
          showSpace('read');await deliverSelected(snapshot.selected);return;
        }
        taskRef=snapshot.selected.taskRef;
        if(!taskRef){showSpace('practice');state.practice=null;paintPractice();status('A matching exercise is not available right now. You can keep reading or ask for help.');return;}
      }
      const pendingStart=(async()=>{
        const result=await client.start({...state.current,taskRef,context:requestContext({practice:true})});
        if(!current()&&alive(token))queuePracticeClosure(result.attempt);return result;
      })();
      state.pendingPracticeStarts.add(pendingStart);
      let result;try{result=await pendingStart;}finally{state.pendingPracticeStarts.delete(pendingStart);}
      if(!current())return;
      state.practice={...result.attempt,result:result.attempt.result||null,decisionReceipt:result.decision||null,recommendationFollowed:result.recommendationFollowed===true};state.rehearsal=null;state.choice=null;state.answer='';state.answerPending=null;showSpace('practice');paintPractice();focusContent(nodes.practiceBody.querySelector('h2'));status('');await saveCurrentPlace();
    } finally {if(current())setBusy(false);}
  }
  function practiceHelpCopy(result) {
    if(result?.independent===true)return 'Answered without extra help in this attempt.';
    if(result?.assistance?.extra?.length)return 'Answered with help. Nabu keeps that context with your answer.';
    return 'Recorded as supported or dependent evidence. This does not establish an independent result.';
  }
  async function beginRehearsal() {
    if(!state.snapshot||!state.current)return;
    retirePractice();state.practice=null;state.rehearsal={contentId:state.current.contentId,draft:'',revealed:false,helpOpened:false};
    showSpace('practice');paintPractice();focusContent(nodes.practiceBody.querySelector('h2'));status('Unscored practice. Your draft stays in this view and is not saved.');
    await saveCurrentPlace();
  }
  function paintRehearsal(host) {
    const rehearsal=state.rehearsal,source=state.snapshot?.card.source;
    if(!source||rehearsal.contentId!==source.contentId){state.rehearsal=null;return;}
    const sheet=el('article',null,'ce-task-sheet ce-rehearsal');
    sheet.append(el('p','PRACTISE ON YOUR OWN','ce-eyebrow'),el('h2','What do you remember?'),el('p','From '+source.title,'ce-muted'),
      el('p','Try writing the phrase you kept, or what you think it means. Then compare it with the original.','ce-task-prompt'),
      el('p','Unscored practice: your draft stays in this view. It is not saved or used to estimate what you know.','ce-notice'));
    const draft=el('textarea');draft.rows=4;draft.maxLength=4000;draft.dir='auto';draft.lang=source.language;draft.value=rehearsal.draft;
    draft.addEventListener('input',()=>{if(state.rehearsal===rehearsal)rehearsal.draft=draft.value;});sheet.append(labelled('Your attempt',draft));
    const aids=el('div',null,'ce-task-aids');
    aids.append(button(rehearsal.revealed?'Hide the original':'Compare with the original',async()=>{const token=state.epoch;if(!rehearsal.revealed)await recordExposure('answer-reveal',{},source);if(alive(token)&&state.rehearsal===rehearsal){rehearsal.revealed=!rehearsal.revealed;paintPractice();}},'secondary'));
    if(onLookup||state.snapshot.card.help.available)aids.append(button('Help me understand',async()=>{await openHelp();if(state.rehearsal===rehearsal){rehearsal.helpOpened=true;paintPractice();}},'text'));
    sheet.append(aids);
    if(rehearsal.revealed){const original=el('section',null,'ce-opened-help');original.append(el('p','Your original passage','ce-caption'),textBlock(selectedPassage(source)?.text||source.text,source.language),el('p','Use this comparison for yourself. Nabu has not marked your attempt correct or incorrect.','ce-small'));sheet.append(original);}
    if(rehearsal.helpOpened&&state.help?.contentId===source.contentId){
      const help=el('section',null,'ce-opened-help');help.append(el('p','Help you opened','ce-caption'));
      if(state.help.support?.text)help.append(textBlock(state.help.support.text));
      const lookup=state.help.lookup;
      if(lookup?.text)help.append(textBlock(lookup.text));
      for(const candidate of lookup?.candidates||[])help.append(textBlock(candidate.meaning));
      if(lookup?.message)help.append(textBlock(lookup.message));
      sheet.append(help);
    }
    sheet.append(button('Back to my passage',()=>leavePractice(),'primary','arrow'));host.append(sheet);
  }
  function paintPractice() {
    const host=nodes.practiceBody;host.replaceChildren();const attempt=state.practice;
    if(state.rehearsal){paintRehearsal(host);return;}
    if(!attempt) {
      const intro=empty('One small check. A different moment.','Try a phrase from your reading, with help available whenever you need it.',button(state.current?'Try this passage':'Choose a passage',()=>state.current?beginPractice():setSpace('read'),'primary','spark'));
      if(state.snapshot){intro.append(el('p','From '+state.snapshot.card.source.title,'ce-small'));if(!state.snapshot.card.practice.available){intro.querySelector('button').disabled=true;intro.append(el('p','An authored exercise is not available for this passage yet.','ce-muted'));if(state.snapshot.card.source.origin!=='catalogue')intro.append(button('Practise on my own',()=>beginRehearsal(),'secondary'));}}
      host.append(intro);return;
    }
    const task=attempt.task,head=el('header',null,'ce-practice-heading');head.append(el('p','A LITTLE SPACE TO REMEMBER','ce-eyebrow'),el('h2',task.title||'A small check'));
    head.append(el('p','You can use help. We will remember that you did.','ce-muted'));host.append(head);
    if(attempt.recommendationFollowed&&attempt.decisionReceipt?.result?.selected?.reasonCodes?.includes('conditional-model-task-choice'))head.append(el('p',reasonCopy['conditional-model-task-choice'],'ce-small ce-model-reason'));
    const sheet=el('article',null,'ce-task-sheet');sheet.dataset.attemptId=attempt.id;
    sheet.append(el('span',languageName(task.language)+' · '+(task.taskType==='recognition'?'Recognition':'Recall'),'ce-caption'));
    if(task.source&&!task.sourceHidden)sheet.append(textBlock(task.source,task.language,'ce-task-source'));
    const prompt=el('h3',task.prompt,'ce-task-prompt');prompt.dir='auto';prompt.lang=task.language;sheet.append(prompt);
    if(task.requiresPlayback){
      const asset=task.playback,voice=speechVoice(asset);
      if(!asset||!voice||state.failedPlayback.has(playbackKey(asset))){
        sheet.append(el('p','This audio check cannot play on this device right now. Your passage and earlier answers are still available.','ce-notice'),
          button('Try an available check',()=>replaceUnavailablePractice(),'secondary','arrow'),button('Back to reading',()=>leavePractice(),'text'));host.append(sheet);return;
      }
      const playback=el('section',null,'ce-task-playback');
      playback.append(el('p','Device voice · '+voice.lang,'ce-caption'),el('p','This check uses the authored sentence read by a device voice. It does not assess understanding a different speaker.','ce-small'));
      const play=button(attempt.playbackRecorded?'Replay the sentence':state.playbackBusy?'Playing…':'Play the sentence',()=>playPracticeAudio(),'secondary','arrow');play.disabled=state.playbackBusy||attempt.status!=='open';playback.append(play);
      const notice=el('p',attempt.playbackRecorded?'Playback was recorded for this attempt. That does not establish attention or understanding.':'Play the sentence before submitting your answer.','ce-small');notice.setAttribute('aria-live','polite');playback.append(notice);
      if(state.playbackBusy)playback.append(button('Stop playback',()=>stopPracticeAudio(),'text'));
      sheet.append(playback);
    }
    const pendingAnswer=state.answerPending?.attemptId===attempt.id?state.answerPending:null;
    const form=el('form',null,'ce-answer-form');form.setAttribute('aria-label','Your answer');
    if(pendingAnswer)form.append(el('p','Your original answer is waiting for confirmation. Retry the same answer, or return to reading. Editing it now could disagree with a response the server has already received.','ce-notice'));
    if(Array.isArray(task.options)) {
      const choices=el('fieldset',null,'ce-choices');choices.append(el('legend','Choose the meaning that fits.','ce-sr-only'));
      task.options.forEach((text,index)=>{
        const label=el('label',null,'ce-choice');const input=el('input');input.type='radio';input.name=prefix+'answer';input.value=String(index);input.checked=(pendingAnswer?pendingAnswer.response.choice:state.choice)===index;input.disabled=attempt.status!=='open'||!!pendingAnswer;
        input.addEventListener('change',()=>{if(state.practice?.id===attempt.id&&!state.answerPending)state.choice=index;});const number=el('span',String(index+1),'ce-choice-number');number.setAttribute('aria-hidden','true');
        label.append(input,number,textBlock(text,task.language));choices.append(label);
      });form.append(choices);
    } else {
      const answer=el('textarea');answer.rows=2;answer.maxLength=300;answer.dir='auto';answer.lang=task.language;answer.value=pendingAnswer?pendingAnswer.response.answer:state.answer;answer.disabled=attempt.status!=='open'||!!pendingAnswer;answer.addEventListener('input',()=>{if(state.practice?.id===attempt.id&&!state.answerPending)state.answer=answer.value;});form.append(labelled('Your answer',answer));
    }
    const submit=button(pendingAnswer?'Retry my original answer':'Check my answer',null,'primary','arrow');submit.type='submit';submit.disabled=state.busy||attempt.status!=='open'||state.playbackBusy||(task.requiresPlayback&&!attempt.playbackRecorded);form.append(submit);
    form.addEventListener('submit',event=>{event.preventDefault();void run(()=>submitAnswer());});sheet.append(form);
    const aids=el('div',null,'ce-task-aids');
    for(const support of task.supports||[]) {
      if(support.role!=='extra')continue;
      const opened=(attempt.supports||[]).find(s=>s.id===support.id);
      if(opened?.text!==undefined){const box=el('section',null,'ce-opened-help');box.append(el('span',support.type==='translation'?'Translation':'Help','ce-caption'),textBlock(opened.text));aids.append(box);}
      else {const reveal=button(support.type==='translation'?'Show translation':'Show '+support.type,()=>revealPracticeSupport(support.id),'text');reveal.disabled=state.playbackBusy||!!pendingAnswer;aids.append(reveal);}
    }
    sheet.append(aids);
    if(attempt.result) {
      const result=attempt.result,score=result.scoring?.score,feedback=el('section',null,'ce-result');feedback.setAttribute('role','status');
      feedback.append(icon(score===1?'check':'book'),el('h3',score===1?'That fits this context.':score===0?'A useful place to look again.':'Your answer is recorded.'),el('p',practiceHelpCopy(result)),el('p','A later visit will tell us more about what stays with you.','ce-small'));
      const actions=el('div',null,'ce-result-actions');actions.append(button('Back to my passage',()=>leavePractice(),'primary','arrow'),button('Another small check',()=>beginPractice(),'text'));feedback.append(actions);sheet.append(feedback);
    } else sheet.append(button('Leave this check for later',()=>leavePractice(),'text'));
    host.append(sheet);
  }
  async function replaceUnavailablePractice() {
    const token=state.epoch,sourceToken=state.sourceEpoch,practiceToken=state.practiceEpoch+1;
    const attempt=state.practice;if(attempt?.task?.playback)state.failedPlayback.add(playbackKey(attempt.task.playback));
    await leavePractice();
    if(sourceAlive(token,sourceToken)&&practiceToken===state.practiceEpoch)await beginPractice();
  }
  function sendPlayback(active,event,positionMs=0) {
    const command=async()=>{
      if(active.cancelled||!sourceAlive(active.token,active.sourceToken)||state.practice?.id!==active.attemptId)return;
      const result=await client.playback(state.practice,{mediaRef:{id:active.asset.id,version:active.asset.version},kind:active.asset.kind,event,positionMs:Math.max(0,Math.round(positionMs))});
      if(!sourceAlive(active.token,active.sourceToken)||state.practice?.id!==active.attemptId)return;
      state.practice={...state.practice,...result.attempt};
      if(event!=='started'){state.playbackBusy=false;if(speech===active)speech=null;}
      paintPractice();
    };
    playbackQueue=playbackQueue.then(command,command).catch(error=>{
      if(sourceAlive(active.token,active.sourceToken)&&state.practice?.id===active.attemptId){state.playbackBusy=false;state.failedPlayback.add(playbackKey(active.asset));stopSpeech();paintPractice();status(knownError(error)||'Playback could not be recorded. Try another check.',true);}
    });return playbackQueue;
  }
  async function playPracticeAudio() {
    const attempt=state.practice,asset=attempt?.task?.playback,voice=speechVoice(asset);
    if(!attempt||attempt.status!=='open'||state.playbackBusy||!voice||state.failedPlayback.has(playbackKey(asset)))return;
    const utterance=new window.SpeechSynthesisUtterance(asset.text),active={token:state.epoch,sourceToken:state.sourceEpoch,attemptId:attempt.id,asset,utterance,cancelled:false,started:false};
    utterance.lang=asset.language;utterance.voice=voice;utterance.rate=1;speech=active;state.playbackBusy=true;paintPractice();
    utterance.onstart=()=>{if(active.cancelled)return;active.started=true;void sendPlayback(active,'started',0);};
    utterance.onend=event=>{if(active.cancelled)return;if(!active.started){state.failedPlayback.add(playbackKey(asset));state.playbackBusy=false;paintPractice();return;}
      void sendPlayback(active,'completed',Number.isFinite(event.elapsedTime)?event.elapsedTime*1000:0);};
    utterance.onerror=event=>{if(active.cancelled)return;state.failedPlayback.add(playbackKey(asset));void sendPlayback(active,'error',Number.isFinite(event.elapsedTime)?event.elapsedTime*1000:0);};
    try {window.speechSynthesis.speak(utterance);}catch{state.failedPlayback.add(playbackKey(asset));state.playbackBusy=false;speech=null;paintPractice();status('The device voice could not start. Try another available check.',true);}
  }
  async function stopPracticeAudio() {
    const active=speech;if(!active)return;
    // Suppress browser cancellation callbacks; record the actual user stop as an error, never a completion.
    active.utterance.onend=null;active.utterance.onerror=null;active.utterance.onstart=null;
    window.speechSynthesis.cancel();await sendPlayback(active,'error',0);state.playbackBusy=false;paintPractice();
  }
  async function revealPracticeSupport(supportId) {
    if(!state.practice)return;const token=state.epoch,attemptId=state.practice.id;
    const result=await client.reveal(state.practice,supportId);if(!alive(token)||state.practice?.id!==attemptId)return;
    const previous=state.practice.result;state.practice={...state.practice,...result.attempt,result:result.attempt.result||previous};paintPractice();status('Help is open. Your answer will retain the conditions in which you gave it.');
  }
  async function submitAnswer() {
    const attempt=state.practice;if(state.busy||!attempt||attempt.status!=='open')return;
    if(state.playbackBusy||attempt.task.requiresPlayback&&!attempt.playbackRecorded){status('Play the sentence before submitting this audio check.',true);return;}
    const response=state.answerPending?.attemptId===attempt.id?state.answerPending.response:
      Array.isArray(attempt.task.options)?state.choice===null?null:{choice:state.choice}:state.answer.trim()?{answer:state.answer}:null;
    if(!response){status('Choose or write an answer first.',true);return;}
    const token=state.epoch,attemptId=attempt.id;setBusy(true);
    const controls=[...nodes.practiceBody.querySelectorAll('button,input,textarea')];controls.forEach(n=>n.disabled=true);
    try {
      await confirmExposures();if(!alive(token)||state.practice?.id!==attemptId)return;
      if(!state.answerPending)state.answerPending={attemptId,response:structuredClone(response)};
      const result=await client.answer(attempt,response);if(!alive(token)||state.practice?.id!==attemptId)return;
      state.answerPending=null;state.practice={...state.practice,...result.attempt,result:result.result};if(result.snapshot)applySnapshot(result.snapshot);paintPractice();status('Your answer is recorded.');
      const feedback=nodes.practiceBody.querySelector('.ce-result');if(feedback){feedback.tabIndex=-1;feedback.focus({preventScroll:true});}
    } catch(error){
      if(alive(token)&&state.practice?.id===attemptId&&error?.status>=400&&error.status<500&&error.status!==408)state.answerPending=null;
      throw error;
    } finally {if(alive(token)&&state.practice?.id===attemptId){setBusy(false);if(state.practice.status==='open')paintPractice();}}
  }
  async function leavePractice() {
    retirePractice();showSpace('read');focusContent(nodes.article.querySelector('.ce-phrase,h2'));
    status('Back to your passage. Leaving a check is not a failed answer.');await saveCurrentPlace();
  }
  async function requestSuggestion() {
    if(!state.current)return;const token=state.epoch,sourceToken=state.sourceEpoch;
    if(!state.preferences?.unsolicitedEnabled){status('Uninterrupted reading is on. You can ask for a check whenever you want.');return;}
    await dismissSuggestion();if(!sourceAlive(token,sourceToken))return;
    const context=requestContext({requested:false,boundary:true});
    const prepared=await client.prepare({...requestSource(context),mode:'live'});
    if(!sourceAlive(token,sourceToken)){
      // A same-account source change can race preparation. Close that exact
      // unused proposal instead of leaving the next source blocked by it.
      if(alive(token)&&!TERMINAL.has(prepared.intervention.status))await client.cancel(prepared.intervention,'source-changed').catch(()=>{});
      return;
    }
    state.proposal=prepared;
    if(document.visibilityState==='hidden'){await dismissSuggestion();return;}
    const delivered=await client.deliver(prepared.intervention,context);if(!sourceAlive(token,sourceToken))return;
    state.proposal=delivered;
    if(delivered.intervention.status!=='delivered'){paintSuggestion();status('Keep your flow. There is no new practice suggestion right now.');return;}
    paintSuggestion();status('A small suggestion is available below your passage.');
  }
  function paintSuggestion() {
    nodes.suggestion.replaceChildren();const proposal=state.proposal;
    nodes.suggestion.hidden=proposal?.intervention.status!=='delivered';if(nodes.suggestion.hidden)return;
    const selected=proposal.decision.result.selected,kind=selected.delivery?.kind,content=el('div');content.append(el('p','ONLY IF THIS IS A GOOD MOMENT','ce-eyebrow'),el('h3',kind==='bridge'?'Start with a shorter section?':selected.taskRef?'A fresh context for this phrase?':'A little help before you continue?'),el('p',selected.assistancePlan?.explanation||'Your passage will stay right here. A small check can wait.'));
    const actions=el('div',null,'ce-suggestion-actions');actions.append(button(kind==='bridge'?'Open the section':selected.taskRef?'Try it':'Open the help',async()=>{await dismissSuggestion();await deliverSelected(selected);},'primary'),button('Later',()=>dismissSuggestion(),'text'));
    const why=el('details',null,'ce-why');why.append(el('summary','Why this suggestion?'));
    const reasons=[...new Set((selected.reasonCodes||[]).map(code=>reasonCopy[code]).filter(Boolean))];
    why.append(el('p',reasons.join(' ')||'You allowed suggestions and chose a stopping point. Nabu checked your current preferences and earlier responses before offering this.'));
    nodes.suggestion.append(icon('spark'),content,actions,why);
  }
  async function deliverSelected(selected) {
    const delivery=selected.delivery;
    if(delivery?.kind==='bridge'){
      await openBridge({segmentId:delivery.segmentId});return;
    }
    if(delivery?.kind==='contextual-help'||['explain','hint'].includes(selected.action)){
      await openHelp({taskRef:delivery?.taskRef||null,supportId:selected.assistancePlan?.supportId||null});return;
    }
    if(selected.taskRef){await beginPractice(selected.taskRef);return;}
    status('Keep reading at your own pace. A check can wait.');
  }
  async function dismissSuggestion() {
    const proposal=state.proposal,token=state.epoch;
    if(proposal&&!TERMINAL.has(proposal.intervention.status)){await client.cancel(proposal.intervention,'learner-deferred');if(!alive(token))return;}
    state.proposal=null;paintSuggestion();
  }
  function showGate(message) {
    nodes.workspace.hidden=true;nodes.gate.hidden=false;nodes.gate.replaceChildren(empty('Your reading, connected.',message,
      onAccountRequest?button('Sign in to Nabu',()=>onAccountRequest(),'primary','arrow'):button('Check connection',()=>initialize(),'secondary')));
  }
  function clearPrivateState() {
    stopSpeech();stopSourceMedia({record:false});if(placeTimer){window.clearTimeout(placeTimer);placeTimer=null;}
    state.epoch++;state.sourceEpoch++;state.practiceEpoch++;state.pendingPracticeClosures.clear();state.pendingPracticeStarts.clear();practiceClosureQueue=Promise.resolve();state.answerPending=null;paintPracticeClosures();state.loaded=false;state.catalogue=null;state.preferences=null;state.saved=[];state.savedTotal=0;state.current=null;state.snapshot=null;state.help=null;state.practice=null;state.proposal=null;state.choice=null;state.answer='';
    initialSource=null;state.selection=null;state.readingPlace=null;state.language=initialLanguage;state.preferenceRevision=0;state.savedOffset=null;
    state.workspace=null;state.workspaceRevision=0;state.workspaceLoaded=false;state.workspaceError=false;state.goal=null;state.intentContext=null;state.rehearsal=null;state.goalEditRef=undefined;workspaceQueue=Promise.resolve();playbackQueue=Promise.resolve();
    state.analysis=null;state.analysisBusy=false;state.bridgeReturn=null;state.mediaPosition=null;state.mediaLoop=null;state.failedPlayback.clear();state.intakeSegments=null;state.intakeParsed=null;intakeReadSequence++;state.intakeOrigin='pasted';state.pendingExposures.clear();exposureQueue=Promise.resolve();paintExposureStatus();
    nodes.title.value='';nodes.text.value='';nodes.sourceURL.value='';nodes.sourceSeconds.value='';nodes.source.replaceChildren();nodes.language.replaceChildren();nodes.ownLanguage.replaceChildren();nodes.savedCount.textContent='';nodes.maxCount.value='';nodes.allow.checked=false;nodes.goal.value='understand';
    nodes.activity.value='';nodes.destination.value='';nodes.timeHorizon.value='';nodes.minutes.value='';nodes.meaningLanguage.replaceChildren();nodes.purposeEditor.open=false;nodes.purposeSummary.textContent='';nodes.placeNotice.textContent='';nodes.purpose.hidden=true;nodes.retryPlace.hidden=true;nodes.goalConflict.hidden=true;
    nodes.deadline.value='';nodes.deadlineConfirm.checked=false;nodes.mediaURL.value='';nodes.variety.value='';nodes.textFile.value='';nodes.preparation.replaceChildren();nodes.preparation.hidden=true;
    state.feedbackPending=null;nodes.feedbackMessage.value='';nodes.feedbackMessage.readOnly=false;nodes.feedbackContext.checked=false;nodes.feedbackCategory.value='confusing';nodes.feedbackPanel.hidden=true;nodes.feedbackPanel.setAttribute('aria-busy','false');nodes.feedbackStatus.textContent='';
    // A response from the previous account must not leave a reused static
    // control disabled forever. All private result subtrees are cleared next.
    for(const control of root.querySelectorAll('button,input,textarea,select'))control.disabled=false;
    nodes.article.replaceChildren();nodes.article.dataset.contentId='';nodes.card.replaceChildren();nodes.savedList.replaceChildren();nodes.practiceBody.replaceChildren();nodes.suggestion.replaceChildren();nodes.suggestion.hidden=true;
    setBusy(false);status('');showGate('Sign in or reconnect to open this account’s reading and practice.');
  }
  async function initialize() {
    const token=state.epoch;
    if(!currentActor()){showGate('Your saved passages, help and practice belong to your account. Sign in to bring them together.');return;}
    setBusy(true);status('Opening your reading space…');
    try {
      const [catalogue,prefs]=await Promise.all([client.catalogue(),client.preferences()]);if(!alive(token))return;
      state.catalogue=catalogue;state.preferences=prefs.preferences;state.preferenceRevision=prefs.revision;state.loaded=true;
      paintCatalogue();paintPreferences();nodes.workspace.hidden=false;nodes.gate.hidden=true;showSpace(state.space);
      let resume=null,workspaceNotice='';
      if(hasWorkspace()){
        try {const result=await client.workspace();if(!alive(token))return;applyWorkspace(result);resume=result.workspace?.sourceRef;
          if(!initialSource&&result.workspace?.space)showSpace(result.workspace.space);
        } catch(error){if(!alive(token))return;workspaceNotice='Your saved place could not be opened. You can still choose a passage.';}
      }
      if(initialSource){const source=initialSource;initialSource=null;await openSource(source,{show:false});}
      else if(!state.current&&resume){
        try {await openSource(resume,{show:false,persist:false});}
        catch(error){if(!alive(token))return;workspaceNotice='Your previous passage is unavailable. Choose another passage or open Saved.';}
      }
      if(!state.current){const source=catalogue.scenes.find(s=>s.language===state.language);if(source)await openSource(source,{show:false,persist:!resume});}
      if(alive(token)&&state.space==='saved')await loadSaved();
      if(alive(token)&&state.space==='practice')paintPractice();
      if(alive(token)){paintPurpose();status(workspaceNotice,!!workspaceNotice);}
    } catch(error) {if(alive(token)){showGate(knownError(error)||'Reconnect to continue.');status(knownError(error),true);}}
    finally {if(alive(token))setBusy(false);}
  }
  buildShell();showSpace('read');
  const unsubscribe=client.subscribeReset?.(()=>{if(state.destroyed)return;clearPrivateState();void run(initialize);});if(unsubscribe)listenerCleanup.push(unsubscribe);
  const resetListener=()=>{if(state.destroyed)return;clearPrivateState();void run(initialize);};
  window?.addEventListener('nabu-account-change',resetListener);listenerCleanup.push(()=>window?.removeEventListener('nabu-account-change',resetListener));
  const voicesListener=()=>{if(state.destroyed)return;state.failedPlayback.clear();if(state.loaded&&state.current)void run(async()=>{await refresh();if(state.practice)paintPractice();});};
  window?.speechSynthesis?.addEventListener?.('voiceschanged',voicesListener);listenerCleanup.push(()=>window?.speechSynthesis?.removeEventListener?.('voiceschanged',voicesListener));
  const placeListener=()=>{
    if(state.destroyed||!state.loaded||state.busy||state.space!=='read'||!hasWorkspace()||!state.current)return;
    if(placeTimer)window.clearTimeout(placeTimer);
    placeTimer=window.setTimeout(()=>{placeTimer=null;void run(saveCurrentPlace);},700);
  };
  window?.addEventListener('scroll',placeListener,{passive:true});listenerCleanup.push(()=>window?.removeEventListener('scroll',placeListener));
  const ready=initialize();
  return {ready,openSource:source=>run(()=>openSource(source)),stageCapture,setSpace,refresh:()=>run(refresh),
    destroy(){if(state.destroyed)return;stopSpeech();stopSourceMedia({record:false});if(placeTimer)window.clearTimeout(placeTimer);state.destroyed=true;state.epoch++;state.sourceEpoch++;for(const off of listenerCleanup)off();root.replaceChildren();root.classList.remove('circuit-experience','ce-compact');root.removeAttribute('aria-busy');},
    state:()=>({space:state.space,contentId:state.current?.contentId||null,loaded:state.loaded,accountId:currentActor()?.userId||null})};
}
