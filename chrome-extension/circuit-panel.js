import {createCircuitClient} from './circuit/nabu-circuit-client.js';
import {mountCircuitExperience} from './circuit/nabu-circuit-ui.js';
import {createExtensionCircuitTransport} from './circuit-transport.js';
import {capturedCircuitSource,LANGUAGES,storedDraft} from './common.js';

export async function installCircuitPanel({captureValues,say,chrome,document=globalThis.document}) {
  const $=id=>document.getElementById(id);
  let client, experience, mounting=null, mode='capture', disposed=false, lastIntent=null, languagePrompt=null;
  const bridge=createExtensionCircuitTransport({chrome,onReset:reason=>{
    client?.reset(reason);if(['connection-changed','connection-unavailable','authorization-lost'].includes(reason))languagePrompt?.cancel();
  }});
  client=createCircuitClient({transport:bridge.transport,getActor:bridge.getActor});
  function setMode(next) {
    if(next==='capture')languagePrompt?.cancel();
    mode=next;$('capture-view').hidden=next!=='capture';$('circuit-view').hidden=next!=='learning';
    $('panel-mode-capture').setAttribute('aria-pressed',String(next==='capture'));
    $('panel-mode-learning').setAttribute('aria-pressed',String(next==='learning'));
    document.body.classList.toggle('circuit-mode',next==='learning');
  }
  function chooseLanguage(draft){
    languagePrompt?.cancel();setMode('learning');
    return new Promise(resolve=>{
      const panel=document.createElement('section');panel.className='circuit-language-choice';
      const title=document.createElement('h2');title.textContent='What language is this passage?';
      const preview=document.createElement('p');preview.textContent=String(draft.text||'');preview.dir='auto';
      const label=document.createElement('label');label.textContent='Language of your selection';
      const select=document.createElement('select');
      for(const [code,name] of LANGUAGES){const option=document.createElement('option');option.value=code;option.textContent=name;select.append(option);}
      select.value=captureValues().sourceLang||'es';label.append(select);
      const note=document.createElement('p');note.className='help';note.textContent='The page did not declare a supported language. This selection has not been sent to Nabu yet.';
      const open=document.createElement('button');open.type='button';open.textContent='Open selected passage';
      const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='Cancel';
      const finish=value=>{panel.remove();languagePrompt=null;resolve(value);};
      open.addEventListener('click',()=>finish({...draft,sourceLang:select.value}));cancel.addEventListener('click',()=>finish(null));
      panel.append(title,preview,label,note,open,cancel);$('circuit-view').insertBefore(panel,$('circuit-extension-root'));
      languagePrompt={cancel:()=>finish(null)};select.focus();
    });
  }
  const options=()=>chrome.runtime.openOptionsPage();
  async function lookup({text,context,language,targetLanguage}){
    const owner=bridge.getActor(),generation=client.state().epoch;
    if(!owner)throw Error('Connect your Nabu account first.');
    if(!text?.trim()||text.length>2000)throw Error('Choose up to 2,000 characters for a lookup.');
    if(targetLanguage===language)throw Object.assign(Error('Same-language explanations are not available in this lookup yet. Choose another explanation language, or keep reading.'),{code:'CIRCUIT_SAME_LANGUAGE_UNAVAILABLE'});
    const draft=captureValues();
    const preferred=LANGUAGES.some(([code])=>code===targetLanguage)&&targetLanguage!==language?targetLanguage:draft.targetLang;
    const target=LANGUAGES.some(([code])=>code===preferred)&&preferred!==language?preferred:language==='en'?'es':'en';
    const at=Math.max(0,String(context||'').indexOf(text));
    const excerpt=String(context||'').slice(Math.max(0,at-400),Math.max(0,at-400)+1500);
    const result=await bridge.lookup({text,sourceLang:language,targetLang:target,context:excerpt,allowProvider:$('allow-provider').checked});
    if(owner.userId!==bridge.getActor()?.userId||generation!==client.state().epoch)throw Error('Your account changed. This explanation was discarded.');
    const name=LANGUAGES.find(([code])=>code===target)?.[1]||target;
    if(result.status==='choose-meaning')return {candidates:result.candidates,label:'Draft bank meanings · '+name,provider:result.provider};
    if(result.status==='translated')return {text:result.meaning,label:'Machine translation · '+name,provider:result.provider};
    throw Error(result.message||'No exact bank meaning is available. Open Capture to allow translation or enter a meaning.');
  }
  async function learning() {
    setMode('learning');
    if(experience)return experience;
    if(mounting)return mounting;
    mounting=(async()=>{
      try{await bridge.refresh();}catch(error){say(error.message);}
      if(disposed)return null;
      experience=mountCircuitExperience({root:$('circuit-extension-root'),client,compact:true,onLookup:lookup,onAccountRequest:options,onClose:()=>setMode('capture')});
      await experience.ready;
      return experience;
    })().finally(()=>{mounting=null;});
    return mounting;
  }
  async function useSelection(draft) {
    // This button, not selecting text or opening a tab, authorizes transmission.
    let selection=draft||captureValues();
    if(!LANGUAGES.some(([code])=>code===selection.sourceLang))selection=await chooseLanguage(selection);
    if(!selection||disposed)return;
    const source=capturedCircuitSource(selection);
    const view=await learning();
    if(view)await view.openSource(source);
  }
  function click(id,fn){$(id).addEventListener('click',async()=>{try{await fn();}catch(error){say(error.message);}});}
  click('panel-mode-capture',()=>setMode('capture'));
  click('panel-mode-learning',learning);
  click('read-selection',()=>useSelection());
  click('circuit-capture',()=>useSelection());
  click('circuit-connection',options);
  async function consumeSelectionIntent(){
    const {circuitSelection:intent,draft}=await chrome.storage.session.get(['circuitSelection','draft']);
    if(!intent||intent.id===lastIntent||disposed)return;
    const {connection}=await chrome.storage.local.get('connection');
    await chrome.storage.session.remove('circuitSelection');
    lastIntent=intent.id;
    if(intent.accountId!==(connection?.accountId||null)||intent.origin!==(connection?.origin||null))return;
    await useSelection(intent.source||storedDraft({draft},connection));
  }
  const requested=message=>{if(message.type==='circuit-selection-ready')void consumeSelectionIntent().catch(error=>say(error.message));};
  chrome.runtime.onMessage.addListener(requested);
  void consumeSelectionIntent().catch(error=>say(error.message));
  function dispose(){disposed=true;languagePrompt?.cancel();experience?.destroy();client.dispose();bridge.dispose();chrome.runtime.onMessage.removeListener?.(requested);}
  return {learning,setMode,get mode(){return mode;},dispose};
}
