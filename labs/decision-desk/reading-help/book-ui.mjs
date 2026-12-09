import {dostoyevsky,voltaire,lessons,outcome,linkFrom,validSharedNote} from './literature.mjs';
import {sampleBook,bookOwners,words,keyFor,noteFor,pageNumbers,crossReader} from './book-model.mjs';
const e=id=>document.getElementById(id);
const n=(tag,t)=>{const x=document.createElement(tag);if(t!==undefined)x.textContent=t;return x;};
const btn=(t,f)=>{const x=n('button',t);x.type='button';x.onclick=f;return x;};
const ns='nabu.book-reader.1/';
let owner='My reader',book=sampleBook,page=0,active=null,booted=false;
const prefix=()=>ns+encodeURIComponent(owner)+'/';
const bookKey=()=>prefix()+encodeURIComponent(book.id)+'/';
const message=t=>e('book-message').textContent=t;
function safe(f){try{return f();}catch{message('Browser storage is unavailable or full. This change was not saved.');return null;}}
function load(key,fallback){const s=localStorage.getItem(key);return s===null?fallback:JSON.parse(s);}
function set(key,data){localStorage.setItem(key,JSON.stringify(data));}
function all(pre){return Object.keys(localStorage).filter(k=>k.startsWith(pre)).map(k=>load(k,null)).filter(Boolean);}
function events(){return all(bookKey()+'event/');}
function append(kind,info){const ev={id:crypto.randomUUID(),at:Date.now(),kind,...info};set(bookKey()+'event/'+ev.id,ev);return ev;}
function cursor(){return load(bookKey()+'cursor',{page:0,span:null});}
function remember(span=null){set(bookKey()+'cursor',{page,span});set(prefix()+'last',book.id);}
function otherPlaces(term){const found=[];for(let p=0;p<book.pages.length;p++){if(p===page)continue;
 const hit=words(book.pages[p],book.language).find(w=>keyFor(w.word,book.language)===term);
 if(hit){found.push({page:p,...hit});if(found.length===2)break;}}return found;}
function go(p,span=null){page=p;safe(()=>remember(span));render(span);}
function options(list,selector,current){selector.replaceChildren(...list.map(([value,text])=>{const o=n('option',text);o.value=value;return o;}));selector.value=current;}
function shelf(){
 const cache=all(prefix()+'descriptor/'),existing=new Set(cache.map(b=>b.id));
 for(const k of Object.keys(localStorage).filter(k=>k.startsWith(prefix()+'volume/'))){
   const id=k.slice((prefix()+'volume/').length);if(existing.has(id))continue;
   const previous=load(k,null);if(previous){const descriptor={id:previous.id,title:previous.title};cache.push(descriptor);set(prefix()+'descriptor/'+id,descriptor);}
 }
 const books=[dostoyevsky,voltaire,sampleBook,...cache];
 options(books.map(b=>[b.id,b.author?b.author+' · '+b.title:b.title]),e('book-select'),book.id);
 options(bookOwners.map(x=>[x,x]),e('book-owner'),owner);
 const saves=events().filter(x=>x.kind==='save'), bySpan=new Map(saves.map(x=>[[x.page,x.start,x.end].join('/'),x]));
 e('book-saves').replaceChildren(...[...bySpan.values()].map(x=>{const li=n('li');li.append(btn(x.word+' · page '+(x.page+1),()=>{e('book-shelf').open=false;go(x.page,x);}));return li;}));
}
function metrics(){
 if(!e('book-numbers').open)return;
 const evs=events(), stats=pageNumbers(book,evs);e('book-stats').replaceChildren(...stats.map(r=>{const tr=n('tr');for(const v of [r.page,r.words,r.taps,r.newTerms,r.repeated,r.per100,r.saves])tr.append(n('td',v));return tr;}));
 e('book-totals').textContent=stats.reduce((s,r)=>s+r.newTerms,0)+' distinct spellings looked up across '+stats.filter(r=>r.taps).length+' pages with a lookup.';
 const region=e('book-recognition');region.replaceChildren();
 if(book.id===dostoyevsky.id){
  region.append(n('h2','Evidence for каморка'));
  for(const task of Object.values(lessons)){const answers=evs.filter(x=>x.kind==='lesson-answer'&&x.skill===task.skill);
   const r=answers.at(-1);region.append(n('p',task.skill+' · '+(r?r.status+' · '+r.response:'unobserved')));}
 }
 if(book.id!==sampleBook.id)return;
 const mine=evs.find(x=>x.kind==='probe'&&x.probe==='bief-1');
 region.append(n('h2','Recognition of bief'),n('p',mine?(mine.correct?'First answer correct on one new sentence.':'First answer missed on one new sentence.'):'No independent answer recorded.'));
 if(!mine){
  const launch=btn('Try one fresh sentence',()=>{
   const seen=load(bookKey()+'probe-shown',false);
   if(seen){message('This prompt has already been shown. It is no longer fresh.');return;}
   if(!safe(()=>{set(bookKey()+'probe-shown',true);return true;}))return;
   region.replaceChildren(n('p','« Entre les deux écluses, le bief resta calme. » What does bief name here?'));
   for(const [label,correct] of [['A stretch of canal',true],['A gravel shore',false],['A cargo strike',false]]){
    region.append(btn(label,()=>safe(()=>{if(events().some(x=>x.kind==='probe'&&x.probe==='bief-1'))return;
     append('probe',{probe:'bief-1',term:'bief',source:'fr/locks/v1',prompt:'What does bief name here?',response:label,correct,helpAt:null,skill:'recognition'});metrics();})));
   }
  });
  if(!load(bookKey()+'probe-shown',false))region.append(launch);else region.append(n('p','Prompt shown without a submitted first answer.'));
 }
 if(owner!=='My reader'){
  const rows=['Demo A','Demo B'].map(o=>all(ns+encodeURIComponent(o)+'/'+encodeURIComponent(sampleBook.id)+'/event/'));
  const c=crossReader(rows);region.append(n('p','Synthetic two-reader group · bief · '+c.correct+' independent correct, '+c.wrong+' independent missed, '+c.unknown+' unknown, out of '+c.readers+' readers. Personal readers and imported books are excluded.'));
 }
}
e('book-numbers').addEventListener('toggle',()=>{if(e('book-numbers').open)metrics();});
function showHelp(b,w){
 const top=window.scrollY, term=keyFor(w.word,book.language), pin={page,...w,term};
 const promptOpen=e('book-recognition').textContent.includes('What does bief name here?');if(promptOpen)metrics();
 if(!safe(()=>{append('tap',pin);remember(w);return true;}))return;
 active=b;e('book-page').querySelectorAll('[aria-current]').forEach(x=>x.removeAttribute('aria-current'));b.setAttribute('aria-current','location');
 const pane=e('book-help'),box=n('aside');box.lang='en';
 const note=book.clues?.[term]??noteFor(book,page,w.word), userKey=bookKey()+'note/'+page+'/'+w.start, personal=load(userKey,'');
 box.append(n('strong',w.word),n('p',personal||note||'No reviewed meaning for this occurrence.'));
 const contribution=load(userKey+'/contribution',null);
 if(contribution)box.append(n('p',contribution.by+' · '+contribution.text));
 if(!note){const d=n('details');d.append(n('summary','Other places in this book'));let searched=false;d.addEventListener('toggle',()=>{if(!d.open||searched)return;searched=true;const hits=otherPlaces(term);if(!hits.length)d.append(n('p','No other page contains this spelling.'));
 for(const hit of hits){const line=book.pages[hit.page],ex=line.slice(Math.max(0,hit.start-46),Math.min(line.length,hit.end+46));d.append(n('p','Page '+(hit.page+1)+' · …'+ex+'…'));}});box.append(d);}
 const controls=n('div');controls.className='controls';const back=btn('Keep reading',()=>{pane.replaceChildren();b.focus({preventScroll:true});window.scrollTo(0,top);});back.className='primary';
 controls.append(back,btn('Save place',()=>safe(()=>{if(!events().some(x=>x.kind==='save'&&x.page===page&&x.start===w.start))append('save',pin);shelf();metrics();message('Place saved at page '+(page+1)+'.');})));box.append(controls);
 if(book.id===dostoyevsky.id){
   const edge=linkFrom(page,term);
   if(edge)box.append(n('small',edge.relation),btn(edge.label,()=>{
     const next=words(book.pages[edge.page],book.language).find(x=>keyFor(x.word,book.language)===edge.term);
     if(next){append('bridge',{from:pin,to:{page:edge.page,...next},relation:edge.relation});go(edge.page,next);
       const target=e('book-page').querySelector('[data-offset="'+next.start+'"]');showHelp(target,next);}
   }));
   if(['каморки','каморка'].includes(term))lessonChoice(box);
 }
 const d=n('details');d.append(n('summary','Dictionary and personal note'));const link=n('a','Look up “'+w.word+'” on Wiktionary');link.href='https://en.wiktionary.org/wiki/'+encodeURIComponent(w.word);link.target='_blank';link.rel='noopener noreferrer';d.append(link);
 const input=n('textarea');input.value=personal;input.setAttribute('aria-label','Your meaning for this occurrence');d.append(input,btn('Save my note',()=>safe(()=>{set(userKey,input.value.trim());box.querySelector('p').textContent=input.value.trim()||note||'No reviewed meaning for this occurrence.';message('Note saved for this occurrence.');})));box.append(d);
 noteExchange(box,w,page,userKey);pane.replaceChildren(box);box.tabIndex=-1;box.focus({preventScroll:true});box.scrollIntoView({block:'nearest'});metrics();
}
function render(span=null){
 active=null;e('book-help').replaceChildren();e('book-title').textContent=book.title;
 const origin=e('book-origin');origin.replaceChildren();
 if(book.url){const link=n('a',book.author+' · '+book.reference);link.href=book.url;link.target='_blank';link.rel='noopener noreferrer';origin.append(link);}
 else origin.textContent=book.id===sampleBook.id?'Nabu · Authored French short story':'From your PDF · '+book.language;e('page-num').textContent='Page '+(page+1)+' of '+book.pages.length;
 e('prev-page').disabled=page===0;e('next-page').disabled=page===book.pages.length-1;
 const line=e('book-page'),text=book.pages[page];line.lang=book.language;line.replaceChildren();let end=0,target;
 for(const w of words(text,book.language)){line.append(text.slice(end,w.start));const b=btn(w.word,()=>showHelp(b,w));b.className='book-word';b.dataset.offset=w.start;
   line.append(b);end=w.end;if(span&&span.start===w.start&&span.end===w.end&&span.word===w.word)target=b;}
 line.append(text.slice(end));if(!text.trim())line.append('No extractable text on this page.');
 shelf();metrics();if(target){target.setAttribute('aria-current','location');target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}
}
function selectBook(id){book=[dostoyevsky,voltaire,sampleBook].find(b=>b.id===id)??load(prefix()+'volume/'+id,null);if(!book){book=sampleBook;message('The previous book is unavailable in this browser.');}
 const c=cursor();page=Math.min(book.pages.length-1,Math.max(0,c.page));set(prefix()+'last',book.id);render(c.span);}
function openBook(){document.body.classList.add('book-mode');e('book-pane').hidden=false;
 if(!booted){booted=true;safe(()=>{owner=load(ns+'owner','My reader');selectBook(load(prefix()+'last',dostoyevsky.id));});}
 safe(()=>set(ns+'active',true));}
document.getElementById('open-book').onclick=()=>{location.hash='book';openBook();};
e('back-storm').onclick=()=>{history.replaceState(null,'',location.pathname+location.search);document.body.classList.remove('book-mode');e('book-pane').hidden=true;safe(()=>set(ns+'active',false));};
e('prev-page').onclick=()=>go(page-1);e('next-page').onclick=()=>go(page+1);
e('book-select').onchange=ev=>safe(()=>selectBook(ev.target.value));
e('book-owner').onchange=ev=>safe(()=>{owner=ev.target.value;set(ns+'owner',owner);message('');selectBook(load(prefix()+'last',dostoyevsky.id));});
e('book-sample').onclick=()=>safe(()=>selectBook(sampleBook.id));
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&active&&e('book-help').querySelector('.primary'))e('book-help').querySelector('.primary').click();});
e('book-upload').onchange=async ev=>{
 const f=ev.target.files[0], initiatingOwner=owner,language=e('book-lang').value;if(!f)return;
 e('book-upload').disabled=true;try{
  if(f.size>30*1024*1024)throw Error('Choose a PDF under 30 MB.');message('Reading the PDF on this device…');
  const bytes=new Uint8Array(await f.arrayBuffer()), digest=await crypto.subtle.digest('SHA-256',bytes);
  const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')+'/'+language;
  const pages=await globalThis.nabuExtractPdf(bytes);if(owner!==initiatingOwner)return;
  if(!pages.some(t=>t.trim()))throw Error('This PDF has no text layer. Open a text PDF or an OCR copy.');
  const imported={id,title:f.name.replace(/\.pdf$/i,''),language,pages};set(prefix()+'volume/'+id,imported);selectBook(id);message('Book ready. '+pages.length+' pages.');e('book-shelf').open=false;
 }catch(err){if(owner===initiatingOwner)message(err.name==='QuotaExceededError'?'Browser storage is full. The book was not added.':String(err.message||'Could not open PDF.'));}
 finally{e('book-upload').disabled=false;ev.target.value='';}
};
if(location.hash==='#book'||(!location.hash&&document.documentElement.dataset.entry==='book'&&safe(()=>load(ns+'active',true)))||safe(()=>load(ns+'active',false)))openBook();
