const frame=document.querySelector('#app'),checks=[];
const q=s=>frame.contentDocument?.querySelector(s);
const wait=async fn=>{for(let n=0;n<650;n++){if(fn())return;await new Promise(r=>setTimeout(r,12));}throw Error('Timed out: '+fn+' / '+q('#status')?.textContent);};
function check(value,label){if(!value)throw Error(label);checks.push(label);}
const text=id=>q(id)?.textContent??'';
function select(id,value){q(id).value=value;q(id).dispatchEvent(new Event('change'));}
const click=s=>q(s).click();
const row=i=>click('#steps button:nth-child('+i+')');
async function fork(key,value){
 select('#setting',key);select('#value',value);click('#compare');await wait(()=>!q('main[aria-busy]'));
}
try{
 frame.src='/word-card/instructor.html?view=control';await wait(()=>text('#status')==='Replay ready.');
 check(q('#steps').children.length===13,'Thirteen real frontend steps recorded');
 check(text('#inspect').includes('Offer form recall')&&text('#inspect').includes('Try recalling the form'),'Card links recorded recommendation to the displayed control');
 row(3);check(text('#inspect').includes('Nothing changed.')&&text('#inspect').includes('Wrote save'),'Saving changes the journal only');
 row(6);check(text('#inspect').includes('Offer form recall → Keep reading'),'Unaided response releases the retrieval offer');
 row(9);check(text('#inspect').includes('Reader requested this probe.'),'Manual probe is distinguished from card offer');
 row(10);check(text('#inspect').includes('es-who')&&text('#inspect').includes('es-when'),'Fresh paired check records two distinct responses');
 row(12);check(text('#inspect').includes('Try using it in a new sentence'),'Subsequent card shows production button without awarding production');
 row(13);check(text('#inspect').includes('prior-weather-01')&&text('#inspect').includes('Reviewed sentence note'),'No-card fallback retains an independent recognition record');
 click('#edit');await fork('help','before');
 check(text('#delta').includes('Submit or skip recall · Keep reading → Offer form recall'),'First different policy decision occurs on answer after a hint');
 check(text('#inspect').includes('assisted match'),'Inspector shows assisted answer');
 await fork('answer','skip');check(text('#inspect').includes('unobserved')&&text('#inspect').includes('Wrote skip'),'Skip records no observed answer');
 await fork('weather','unknown');row(13);check(text('#inspect').includes('Recognition unknown')&&text('#inspect').includes('explanation expanded'),'Missing recognition changes the no-card fallback display');
 await fork('bridge','hidden');check(text('#delta').includes('Same next task throughout'),'Hiding a display edge leaves policy tied');
 row(2);const edit=[...q('#inspect').querySelectorAll('button')].find(b=>b.textContent.startsWith('Test edited'));edit.click();
 check(text('#inspect').includes('original unavailable'),'Fixed-offset source edit does not substitute for archived revision');
 await fork('goal','reading');check(text('#delta').includes('Open passage · Offer form recall → Keep reading'),'Goal-only fork changes the initial policy');
 await fork('priorRecall','absent');check(text('#delta').includes('Open passage · Offer form recall → Keep reading'),'Removing one prior miss changes the policy');
 await fork('help','before');q('#name').value='Hint rehearsal';click('#save-scenario');check(text('#library').includes('Hint rehearsal'),'Explicit scenario save succeeds');
 const d=text('#delta');click('#restore');await wait(()=>!q('main[aria-busy]'));check(text('#delta')===d,'Named scenario reproduces the same divergence');
 const child=frame.contentWindow;let fileURL=null;
 const origCreate=child.URL.createObjectURL,origClick=child.HTMLAnchorElement.prototype.click;
 child.URL.createObjectURL=blob=>{fileURL=blob;return origCreate.call(child.URL,blob);};
 child.HTMLAnchorElement.prototype.click=function(){};
 click('#export');child.URL.createObjectURL=origCreate;child.HTMLAnchorElement.prototype.click=origClick;
 const raw=await fileURL.text(),bundle=JSON.parse(raw);
 check(!raw.includes('aguantaremos hasta')&&!raw.includes('authored-key":')&&bundle.schema==='nabu.trace/1'&&bundle.events.length===13&&!raw.includes('"response":'),'Export contains source pins and answer classes without raw text');
 async function importBundle(obj){const dt=new child.DataTransfer();dt.items.add(new child.File([JSON.stringify(obj)],'fixture.json',{type:'application/json'}));
 const inp=q('#trace-file');inp.files=dt.files;inp.dispatchEvent(new Event('change'));await wait(()=>!q('main[aria-busy]'));}
 await importBundle(bundle);check(text('#status')==='Export verified event for event.','Export reproduces every event on the pinned build');
 await importBundle({...bundle,build:'different'});check(text('#status').includes('original build'),'Different build cannot silently replay a trace');
 click('#drive');await wait(()=>text('#next')==='Tap aguantaremos');q('#runner').contentDocument.querySelector('#word-es-storm').click();await wait(()=>text('#next')==='Save this occurrence');
 check(q('#runner').contentDocument.querySelector('#card[open]')&&text('#inspect').includes('Wrote open'),'Interactive reader click is traced');
 check(!Object.keys(localStorage).some(k=>k.startsWith('nabu.word-card.replay.v1/')),'Founder session did not persist reader history');
 frame.src='/word-card/instructor.html?view=score';await wait(()=>q('#excerpt button')&&q('#bench table'));
 const word=q('#excerpt button');word.click();check(text('#clue').includes('probably there now'),'Motif opens the contextual Spanish clue');
 const findButton=(selector,label)=>[...q(selector).querySelectorAll('button')].find(b=>b.textContent===label);
 findButton('#clue','Keep reading').click();check(frame.contentDocument.activeElement===word,'Closing motif clue returns to the exact marked word');
 select('#scene','el-indice');select('#help','ar');select('#intent','practice');click('#excerpt button');
 check(text('#clue').includes('سيكون هناك لاحقًا')&&text('#trace').includes('other entry'),'Spanish to Arabic uses the guarded remote citation');
 findButton('#clue','Try a fresh line').click();check(text('#clue').includes('Tendrá el móvil apagado.'),'Fresh contrast changes the wording');
 findButton('#clue','Skip').click();check(text('#trace').includes('unobserved'),'Skipping writes no recognition result');
 select('#source','ar');select('#scene','ar-hillside');select('#help','es');click('#excerpt button');check(text('#clue').includes('un manantial'),'RTL Arabic passage resolves a Spanish clue');
 q('#gloss').value='un manantial';click('#find');check(q('#matches [data-work="ar-hillside"]')&&!q('#matches [data-work="ar-consultation"]'),'Reverse gloss navigation returns attested readings only');
 frame.src='/word-card/instructor.html?view=score&scene=el-timbre&help=en';await wait(()=>q('#all-moves button')&&q('#scene')?.value==='el-timbre'&&q('#help')?.value==='en');
 check(q('#all-moves').querySelectorAll('tbody tr').length===3&&q('#all-moves').querySelectorAll('button').length===12,'Every skill and modality is visible together');
 check(!q('#founders').open&&!q('#settings-panel').open,'Example opens without setup or founder analysis');
 click('#excerpt button');check(q('.word-lens')?.textContent.includes('Estar')&&q('.word-lens')?.textContent.includes('á'),'Form breakdown supplies authored component labels');
 click('[data-cell="recall/Write"]');let exercise=q('dialog[open]');
 check(exercise&&!exercise.textContent.includes('Estará'),'Written recall covers the original form');
 exercise.querySelector('input').value='estará';exercise.querySelector('form').requestSubmit();
 check(exercise.textContent.includes('You remembered the word'),'Cued writing checks the form from the line just read');
 exercise.close();
 click('[data-cell="use/Write"]');exercise=q('dialog[open]');exercise.querySelector('textarea').value='Pablo estará en casa.';exercise.querySelector('form').requestSubmit();
 check(exercise.textContent.includes('has not been graded'),'Original writing stays an ungraded draft');
 exercise.close();click('[data-cell="use/Write"]');check(q('dialog textarea').value==='Pablo estará en casa.','The local draft reopens for the same example');q('dialog').close();
 frame.src='/word-card/instructor.html?view=score&scene=ar-hillside&help=es';await wait(()=>q('#excerpt button')&&q('#source')?.value==='ar');
 check(q('#help').value==='es'&&q('#scene').value==='ar-hillside','An example link restores the selected passage and help language');
 click('#excerpt button');check(q('.word-lens').textContent.includes('al-ʿayn'),'Arabic lens includes a reading of the script');
 await finish(true);
}catch(e){await finish(false,String(e));}
async function finish(passed,error){await fetch('/__result',{method:'POST',body:JSON.stringify({passed,error,count:checks.length,checks})});}
