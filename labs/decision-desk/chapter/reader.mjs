import {startTap,record,acknowledge} from '../motif/receipt.mjs';
import {inspectDisplay} from '../motif/receipt-view.mjs';
import {canonical,languages,pin,revision,verify} from './edition.mjs';
import {indexChapter,evidence} from './evidence.mjs';
import {normalizeCapture,restoreCapture} from './app-capture.mjs';
import {exampleCapture} from './capture-examples.mjs';

const el=id=>document.getElementById(id);
const display=new Intl.DisplayNames(['en'],{type:'language'});
for(const id of ['language','note-language']){
 for(const lang of languages)el(id).add(new Option(display.of(lang),lang));
}
el('language').value='es';
el('note-language').value='en';
let partner='',account='',chapter,index,anchor,received,page=0,more=null,pending=null;
const pageSize=8;
let shown=[],drafts=new Map();
let draftCapture=null,unlabeledPacket=null,activeCapture=null,visiblePin=null,focusAfterLoad=null,shelfRequest=0;
const say=message=>{el('notice').textContent=message;};
const button=(label,action)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;};
function busy(value){
 document.querySelector('main').inert=value;el('shelf').disabled=value;
 if(!value&&focusAfterLoad){const target=focusAfterLoad;focusAfterLoad=null;if(target.isConnected)target.focus({preventScroll:true});}
}
async function run(action){
 if(document.querySelector('main').inert)return;
 busy(true);say('');
 try{await action();}catch(error){say(error.message||'Could not complete the action.');}
 finally{busy(false);}
}
async function api(path,options){
 const res=await fetch('/api/chapters'+path,{cache:'no-store',...options});
 if(!res.headers.get('content-type')?.includes('application/json'))throw Object.assign(Error('Reopen the founder preview to sign in again.'),{status:res.status});
 const data=await res.json();
 if(!res.ok)throw Object.assign(Error(data.error||'The shared shelf is unavailable.'),{status:res.status});
 return data;
}
function localUrl(id){const u=new URL(location.href);u.search='';if(id)u.searchParams.set('share',id);return u;}
async function shelf(append=false){
 const request=++shelfRequest;
 let data;
 try{data=await api(append&&more?'?before='+encodeURIComponent(more):'');}
 catch(error){
  if(request!==shelfRequest)return;
  partner='';setAudience();
  if(error.status===401||error.status===403){account='';more=null;el('notes').replaceChildren();el('more').hidden=true;}
  el('shelf-status').textContent='The shared shelf is unavailable. You can still open a local passage.';return;
 }
 if(request!==shelfRequest)return;
 el('shelf-status').textContent='';
 partner=data.partner;account=data.me;setAudience();more=data.next;el('more').hidden=!more;
 if(!append)el('notes').replaceChildren();
 for(const row of data.rows){
  const label=row.title+' · '+(row.sender===account?'You shared this':'From '+row.sender);
  el('notes').append(button(label,()=>run(()=>openShared(row.id))));
 }
 if(!append&&!data.rows.length)el('notes').textContent='Your first shared note will appear here.';
}
function setAudience(){
 el('audience').textContent=partner
  ? 'Share the entire text, title, marked words, supporting line and note with '+partner+'.'
  : 'Connect to the shared shelf to see the recipient.';
 el('share').disabled=!partner;
}
const originLabel={text:'Text copy',web:'Web excerpt',document:'Document excerpt',message:'Message excerpt',caption:'Caption excerpt'};
function timeLabel(ms){
 const whole=Math.floor(ms/1000),mins=Math.floor(whole/60);
 const fraction=ms%1000?'.'+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'';
 return mins+':'+String(whole%60).padStart(2,'0')+fraction;
}
function showCapture(capture){
 activeCapture=capture;const section=el('capture-panel'),link=el('source-page');
 section.hidden=!capture;link.hidden=true;link.removeAttribute('href');el('captured-words').hidden=true;
 if(!capture)return;
 const {origin,selectionStatus}=capture;
 el('capture-origin').textContent=originLabel[origin.kind]??'Imported excerpt';
 const labels=[];
 if(origin.page!=null)labels.push('Page '+origin.page);
 if(origin.startMs!=null)labels.push(timeLabel(origin.startMs)+(origin.endMs!=null?'–'+timeLabel(origin.endMs):''));
 el('capture-location').textContent=labels.join(' · ');
 el('capture-status').textContent=({
  pinned:'Your selected words are marked in this copy.',
  ambiguous:'The selected words occur more than once. Tap the occurrence you want.',
  'not-found':'The supplied selection does not match this copy. Tap a word to start.',
  none:'Tap a word in this copy to read it in context.'
 })[selectionStatus]??'The original selection could not be located in this copy.';
 el('captured-words').hidden=!capture.pin;
 if(origin.url){
  link.href=origin.url;link.textContent='Open supplied page · '+new URL(origin.url).hostname;link.hidden=false;
 }
}
function setReader(data,idx,shared,capture=null){
 drafts=new Map();shown=[];
 for(const row of idx.rows){
  // One imported line can be an entire PDF page. Keep the visible DOM bounded.
  for(let i=0;i<Math.max(1,row.words.length);i+=100){
   const start=i?row.words[i].start:0,end=row.words[i+100]?.start??row.text.length;
   shown.push({...row,start:row.start+start,end:row.start+end,text:row.text.slice(start,end),
    words:row.words.slice(i,i+100).map(w=>({...w,start:w.start-start,end:w.end-start}))});
  }
 }
 chapter=data;index=idx;received=shared;anchor=null;page=0;pending=null;visiblePin=capture?.pin??shared?.packet.anchor??null;showCapture(capture);
 el('home').hidden=true;el('reading').hidden=false;el('detail').hidden=true;
 el('book-title').textContent=data.title;el('book-title').lang=data.lang;
 el('edition').textContent=display.of(data.lang)+' · Edition '+idx.rev.slice(0,12);
 el('received').hidden=!shared;el('note').value='';el('support').value='';
 if(shared){
  el('credit').textContent='Shared by '+shared.sender;
  el('observation').textContent=data.note;el('observation').lang=data.noteLang;
  el('to-support').hidden=!data.support;
 }
 draw();
}
function rowFor(p){return index.rows.find(r=>r.start<=p.start&&p.start<r.end);}
function jump(p){
 if(!verify(index.text,index.rev,p))throw Error('The original line is unavailable.');
 // A selection may start on a newline or run through several wrapped rows.
 let first=shown.findIndex(r=>r.end>p.start&&r.start<p.end);
 if(first<0)first=shown.findIndex(r=>r.start<=p.start&&p.start<=r.end);
 if(first<0)throw Error('The original line is unavailable.');
 page=Math.floor(first/pageSize);visiblePin=p;draw();
 const target=el('passage').querySelector('[aria-current=true]')||
  el('passage').querySelector('mark[data-capture]')?.closest('p')||
  el('passage').querySelector('[data-line="'+shown[first].number+'"]');
 if(target){
  if(document.querySelector('main').inert)focusAfterLoad=target;else target.focus({preventScroll:true});
  target.scrollIntoView({block:'center'});
 }
}
async function openShared(id){
 const share=await api('/'+encodeURIComponent(id)),data=share.packet;
 const rev=await revision(data.text,data.lang);
 if(data.schema!=='nabu.chapter-note/1'||data.rev!==rev||!verify(data.text,rev,data.anchor)||(data.support&&!verify(data.text,rev,data.support)))throw Error('The original shared edition is unavailable.');
 setReader(data,indexChapter(data.text,rev,data.lang),share);
 history.replaceState(null,'',localUrl(id));jump(data.anchor);
}
function markedText(node,value,start,mark){
 if(!mark||mark.end<=start||mark.start>=start+value.length){node.append(value);return;}
 const lo=Math.max(0,mark.start-start),hi=Math.min(value.length,mark.end-start);
 const highlighted=document.createElement('mark');highlighted.dataset.capture='';highlighted.textContent=value.slice(lo,hi);
 node.append(value.slice(0,lo),highlighted,value.slice(hi));
}
function draw(mark=visiblePin){
 const out=document.createDocumentFragment();
 for(const r of shown.slice(page*pageSize,(page+1)*pageSize)){
  const p=document.createElement('p');p.dir='auto';p.lang=chapter.lang;p.tabIndex=-1;p.dataset.line=r.number;
  const n=document.createElement('small');n.textContent='Line '+r.number;n.dir='ltr';p.append(n);
  let from=0;
  for(const w of r.words){
   markedText(p,r.text.slice(from,w.start),r.start+from,mark);
   const start=r.start+w.start,end=r.start+w.end;
   const b=button('',()=>choose(pin(index.text,index.rev,start,end)));markedText(b,w.word,start,mark);
   if(mark&&mark.start<end&&start<mark.end)b.setAttribute('aria-current','true');
   p.append(b);from=w.end;
  }
  markedText(p,r.text.slice(from),r.start+from,mark);out.append(p);
 }
 el('passage').replaceChildren(out);el('prev').disabled=page===0;
 el('next').disabled=(page+1)*pageSize>=shown.length;
 el('page').textContent='Page '+(page+1)+' of '+Math.ceil(shown.length/pageSize);
}
let displayReceipt=null;
let build=null;
fetch('../word-card/control-build.json').then(r=>r.json()).then(data=>{build=data.build;}).catch(()=>{});
function choose(p){
 if(anchor)drafts.set(anchor.start,{note:el('note').value,line:el('support').value,lang:el('note-language').value});
 const draft=drafts.get(p.start);
 el('note').value=draft?.note??'';el('note-language').value=draft?.lang??el('note-language').value;
 anchor=p;visiblePin=p;const result=evidence(index,p);
 el('detail').hidden=false;el('selection').textContent=p.quote;el('selection').lang=chapter.lang;
 el('local-line').textContent=rowFor(p).text;el('local-line').lang=chapter.lang;
 el('status').textContent=result.status;el('candidates').replaceChildren();el('support').value=draft?.line??'';
 for(const c of result.candidates){
  const b=button('Line '+c.line+' · '+c.kind+' · '+c.pin.quote,()=>{
   el('support').value=c.line;say('Line '+c.line+' selected as support.');
  });b.dir='auto';el('candidates').append(b);
 }
 if(!result.candidates.length)el('candidates').textContent='No other source line was found.';
 el('trace').textContent=(result.trace.reasons.join(' / ')||'No explicit reference on the selected line.')+
  ' · Searched '+result.trace.sourceLines+' lines in this edition. A matching line is a candidate for you to judge.';
 el('support').max=index.rows.length;
 setAudience();draw();el('detail').scrollIntoView({block:'start'});
 el('inspect-tap').hidden=!build;if(!build){displayReceipt=null;return;}
 const tap=startTap({pin:p,sourceLanguage:chapter.lang,helpLanguage:'en',goal:'read',mode:'private-tab',build});
 const retrieval=record(tap,'retrieve',{policy:result.trace.policy,status:result.status,candidates:result.candidates});
 const context=result.candidates.map(c=>({label:'Reopen line '+c.line+' · '+c.kind,pin:c.pin}));
 const visible=acknowledge(tap,retrieval,el('status'),{origin:'source-candidates',controls:[el('back')],context});
 displayReceipt={tap,visible};
}
function textPacket(text,lang,title,kind='text'){
 return {schema:'nabu.app-capture/1',kind,text,lang,title:title||'Untitled excerpt'};
}
function detachDraft(){
 if(!draftCapture)return;
 unlabeledPacket=null;draftCapture=null;el('import-status').textContent='This edited copy will open as a new text excerpt.';
}
el('text').addEventListener('input',detachDraft);
el('language').addEventListener('change',()=>{
 if(unlabeledPacket)el('import-status').textContent='Language selected. Check the excerpt, then start reading.';
 else detachDraft();
});
async function importCapture(packet,description){
 const fallback=el('language').value||'es',capture=await normalizeCapture(packet,fallback);
 draftCapture=capture;unlabeledPacket=packet.lang==null?packet:null;
 el('text').value=capture.text;el('title').value=capture.title;el('language').value=unlabeledPacket?'':capture.lang;
 el('import-status').textContent=description+(unlabeledPacket?' Choose the passage language before reading.':' Check the text and language, then start reading.');
}
for(const kind of ['web','message']){
 el('example-'+kind).onclick=()=>run(()=>importCapture(exampleCapture(kind,el('language').value||'es'),
  kind==='web'?'Example page includes the preceding line and the marked word.':'Example message includes only the reply.'));
}
el('import').onsubmit=event=>{event.preventDefault();run(async()=>{
 const text=canonical(el('text').value),lang=el('language').value,title=el('title').value.trim();
 let capture=draftCapture;
 if(unlabeledPacket&&capture?.text===text)capture=await normalizeCapture({...unlabeledPacket,lang},lang);
 if(!capture||capture.text!==text||capture.lang!==lang)capture=await normalizeCapture(textPacket(text,lang,title),lang);
 const data={title:title||capture.title,text:capture.text,lang:capture.lang,rev:capture.rev};
 setReader(data,indexChapter(data.text,data.rev,data.lang),null,capture);
 history.replaceState(null,'',localUrl());if(capture.pin)jump(capture.pin);
});};
el('file').onchange=()=>run(async()=>{
 const f=el('file').files[0];if(!f)return;
 try{
  const lang=el('language').value,name=f.name.replace(/\.[^.]*$/,'').slice(0,180);
  let packet;
  if(/\.json$/i.test(f.name)||f.type==='application/json'){
   if(f.size>1200000)throw Error('Select one Nabu excerpt file smaller than 1.2 MB.');
   try{packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()));}
   catch{throw Error('This file could not be read as a Nabu selection. Paste the passage text instead.');}
  }else if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
   if(f.size>16*1024*1024)throw Error('Select a PDF smaller than 16 MB.');
   await import('./pdf-runtime.mjs');
   const pages=await globalThis.nabuExtractPdf(new Uint8Array(await f.arrayBuffer())),text=pages.join('\n');
   if(!text.trim())throw Error('No selectable text was found. Paste the chapter text instead.');
   packet=textPacket(text,lang||undefined,name,'document');
  }else{
   if(f.size>360000)throw Error('Select one chapter of up to 90,000 characters.');
   let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());}
   catch{throw Error('Choose a UTF-8 text file or paste the passage.');}
   packet=textPacket(text,lang||undefined,name);
  }
  await importCapture(packet,'Loaded in this tab.');
 }finally{el('file').value='';}
});
el('captured-words').onclick=()=>run(async()=>{
 if(!activeCapture)return;
 const restored=await restoreCapture(activeCapture,{text:chapter.text,lang:chapter.lang});
 if(restored.status!=='located')throw Error('The original selection is unavailable in this edition.');
 el('detail').hidden=true;jump(restored.pin);
});
el('compose').onsubmit=event=>{event.preventDefault();run(async()=>{
 if(!partner)throw Error('Connect to the shared shelf to see the recipient before sharing.');
 const line=el('support').value, support=line?index.rows[Number(line)-1]?.pin:null;
 if(line&&!support)throw Error('Choose a nonempty supporting line.');
 if(!el('note').value.trim())throw Error('Write an observation to share.');
 const packet={title:chapter.title,text:index.text,lang:chapter.lang,anchor,support:support??null,note:el('note').value.trim(),noteLang:el('note-language').value};
 const key=JSON.stringify(packet);
 if(pending?.key!==key)pending={key,id:crypto.randomUUID()};
 const result=await api('',{method:'POST',headers:{'Content-Type':'application/json','X-Nabu-Action':'share'},body:JSON.stringify({...packet,id:pending.id})});
 history.replaceState(null,'',localUrl(result.id));
 await openShared(result.id);say('Shared with '+result.recipient+'. This link reopens the marked words.');
});};
function closeDetail(){el('detail').hidden=true;if(anchor)jump(anchor);}
el('back').onclick=closeDetail;
el('inspect-tap').onclick=()=>{
 if(!displayReceipt)return;
 inspectDisplay(displayReceipt.tap,displayReceipt.visible,{locate:p=>verify(index.text,index.rev,p),
  returnTo:p=>{el('detail').hidden=true;jump(p);}});
};
el('prev').onclick=()=>{page--;el('detail').hidden=true;draw();};
el('next').onclick=()=>{page++;el('detail').hidden=true;draw();};
el('to-anchor').onclick=()=>jump(received.packet.anchor);
el('to-support').onclick=()=>jump(received.packet.support);
el('more').onclick=()=>run(()=>shelf(true));
el('shelf').onclick=()=>{
 el('reading').hidden=true;el('home').hidden=false;history.replaceState(null,'',localUrl());window.scrollTo(0,0);
 shelf();
};
const sharedId=new URLSearchParams(location.search).get('share');
shelf();
if(sharedId)run(()=>openShared(sharedId));
