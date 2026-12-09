import {startTap,record,acknowledge} from '../motif/receipt.mjs';
import {inspectDisplay} from '../motif/receipt-view.mjs';
import {canonical,languages,pin,revision,verify} from './edition.mjs';
import {indexChapter,evidence} from './evidence.mjs';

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
const say=message=>{el('notice').textContent=message;};
const button=(label,action)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;};
function busy(value){document.querySelector('main').inert=value;el('shelf').disabled=value;}
async function run(action){
 if(document.querySelector('main').inert)return;
 busy(true);say('');
 try{await action();}catch(error){say(error.message||'Could not complete the action.');}
 finally{busy(false);}
}
async function api(path,options){
 const res=await fetch('/api/chapters'+path,{cache:'no-store',...options});
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Reopen the founder preview to sign in again.');
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'The shared shelf is unavailable.');
 return data;
}
function localUrl(id){const u=new URL(location.href);u.search='';if(id)u.searchParams.set('share',id);return u;}
async function shelf(append=false){
 const data=await api(append&&more?'?before='+encodeURIComponent(more):'');
 partner=data.partner;account=data.me;more=data.next;el('more').hidden=!more;
 if(!append)el('notes').replaceChildren();
 for(const row of data.rows){
  const label=row.title+' · '+(row.sender===account?'You shared this':'From '+row.sender);
  el('notes').append(button(label,()=>run(()=>openShared(row.id))));
 }
 if(!append&&!data.rows.length)el('notes').textContent='Your first shared note will appear here.';
}
function setReader(data,idx,shared){
 drafts=new Map();shown=[];
 for(const row of idx.rows){
  // One imported line can be an entire PDF page. Keep the visible DOM bounded.
  for(let i=0;i<Math.max(1,row.words.length);i+=100){
   const start=i?row.words[i].start:0,end=row.words[i+100]?.start??row.text.length;
   shown.push({...row,start:row.start+start,end:row.start+end,text:row.text.slice(start,end),
    words:row.words.slice(i,i+100).map(w=>({...w,start:w.start-start,end:w.end-start}))});
  }
 }
 chapter=data;index=idx;received=shared;anchor=null;page=0;pending=null;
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
 const row=rowFor(p);if(!row)throw Error('The original line is unavailable.');
 page=Math.floor(shown.findIndex(r=>r.start<=p.start&&p.start<r.end)/pageSize);draw(p);
 const target=el('passage').querySelector('[aria-current=true]')||el('passage').querySelector('[data-line="'+row.number+'"]');
 if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center'});}
}
async function openShared(id){
 const share=await api('/'+encodeURIComponent(id)),data=share.packet;
 const rev=await revision(data.text,data.lang);
 if(data.schema!=='nabu.chapter-note/1'||data.rev!==rev||!verify(data.text,rev,data.anchor)||(data.support&&!verify(data.text,rev,data.support)))throw Error('The original shared edition is unavailable.');
 setReader(data,indexChapter(data.text,rev,data.lang),share);
 history.replaceState(null,'',localUrl(id));jump(data.anchor);
}
function draw(mark=anchor||received?.packet.anchor){
 const out=document.createDocumentFragment();
 for(const r of shown.slice(page*pageSize,(page+1)*pageSize)){
  const p=document.createElement('p');p.dir='auto';p.lang=chapter.lang;p.tabIndex=-1;p.dataset.line=r.number;
  const n=document.createElement('small');n.textContent='Line '+r.number;n.dir='ltr';p.append(n);
  let from=0;
  for(const w of r.words){
   p.append(r.text.slice(from,w.start));
   const start=r.start+w.start,end=r.start+w.end;
   const b=button(w.word,()=>choose(pin(index.text,index.rev,start,end)));
   if(mark&&mark.start<end&&start<mark.end)b.setAttribute('aria-current','true');
   p.append(b);from=w.end;
  }
  p.append(r.text.slice(from));out.append(p);
 }
 el('passage').replaceChildren(out);el('prev').disabled=page===0;
 el('next').disabled=(page+1)*pageSize>=shown.length;
 el('page').textContent='Page '+(page+1)+' of '+Math.ceil(shown.length/pageSize);
}
let displayReceipt=null;
const build=await fetch('../word-card/control-build.json').then(r=>r.json()).then(r=>r.build).catch(()=>null);
function choose(p){
 if(anchor)drafts.set(anchor.start,{note:el('note').value,line:el('support').value,lang:el('note-language').value});
 const draft=drafts.get(p.start);
 el('note').value=draft?.note??'';el('note-language').value=draft?.lang??el('note-language').value;
 anchor=p;const result=evidence(index,p);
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
 el('audience').textContent=partner?'Share the entire chapter, marked words, supporting line and note with '+partner+'.':'Connect to the shared shelf to see the recipient.';
 el('share').disabled=!partner;draw();el('detail').scrollIntoView({block:'start'});
 if(!build){displayReceipt=null;el('inspect-tap').hidden=true;return;}
 const tap=startTap({pin:p,sourceLanguage:chapter.lang,helpLanguage:'en',goal:'read',mode:'private-tab',build});
 const retrieval=record(tap,'retrieve',{policy:result.trace.policy,status:result.status,candidates:result.candidates});
 const context=result.candidates.map(c=>({label:'Reopen line '+c.line+' · '+c.kind,pin:c.pin}));
 const visible=acknowledge(tap,retrieval,el('status'),{origin:'source-candidates',controls:[el('back')],context});
 displayReceipt={tap,visible};
}
el('import').onsubmit=event=>{event.preventDefault();run(async()=>{
 const text=canonical(el('text').value),lang=el('language').value,title=el('title').value.trim();
 if(!title)throw Error('Give the chapter a title.');
 const rev=await revision(text,lang);setReader({title,text,lang,rev},indexChapter(text,rev,lang),null);
 history.replaceState(null,'',localUrl());say('Select a word in the chapter.');
});};
el('file').onchange=()=>run(async()=>{
 const f=el('file').files[0];if(!f)return;
 try{
  let text;
  if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
   if(f.size>16*1024*1024)throw Error('Select a PDF smaller than 16 MB.');
   await import('./pdf-runtime.mjs');
   const pages=await globalThis.nabuExtractPdf(new Uint8Array(await f.arrayBuffer()));text=pages.join('\n');
   if(!text.trim())throw Error('No selectable text was found. Paste the chapter text instead.');
  }else{
   if(f.size>360000)throw Error('Select one chapter of up to 90,000 characters.');
   text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
  }
  el('text').value=canonical(text);if(!el('title').value.trim())el('title').value=f.name.replace(/\.[^.]*$/,'').slice(0,180);
  say('Chapter loaded locally. Check the text and choose its language.');
 }finally{el('file').value='';}
});
el('compose').onsubmit=event=>{event.preventDefault();run(async()=>{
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
el('shelf').onclick=()=>run(async()=>{
 await shelf();el('reading').hidden=true;el('home').hidden=false;history.replaceState(null,'',localUrl());window.scrollTo(0,0);
});
run(async()=>{
 const id=new URLSearchParams(location.search).get('share');
 await shelf();
 if(id)await openShared(id);
});
