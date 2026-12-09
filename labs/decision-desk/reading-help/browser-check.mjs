// Run inside the same-origin acceptance page. Writes use the reader's normal controls.
const frame=document.querySelector('iframe'), checks=[];
const doc=()=>frame.contentDocument, q=s=>doc().querySelector(s);
const wait=async(fn)=>{const end=Date.now()+5000;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+fn);};
const check=(v,msg)=>{if(!v)throw Error(msg);checks.push(msg);};
const act=t=>[...doc().querySelectorAll('aside button')].find(b=>b.textContent===t)?.click();
const tap=async(id,kind)=>{q('[data-span="'+id+'"]').click();await wait(()=>q('aside')?.dataset.kind===kind);};
try{
 await wait(()=>q('[data-span="wind-eases"]'));
 await tap('es-storm','card');check(q('aside').textContent.includes('hold out'),'Known occurrence uses its authored card');
 act('Keep reading');check(doc().activeElement.dataset.span==='es-storm','Close restores the storm occurrence');
 await tap('es-hold','card');check(q('aside').textContent.includes('door'),'Repeated spelling resolves the door sense');
 act('Keep reading');check(doc().activeElement.dataset.span==='es-hold','Return restores the second occurrence');
 await tap('wind-eases','source-note');const gloss=q('aside strong').textContent;
 check(q('aside details').open && q('aside').textContent.includes('stay in the shelter'),'No history shows the sentence-level consequence');
 check(!q('aside').textContent.includes('Earlier example'),'No history invents no personal example');
 act('Save this place');await wait(()=>q('#status').textContent.includes('Save failed'));
 check(!q('aside button:last-child').disabled && q('#count').textContent==='(0)','Uncommitted save stays retryable and uncounted');
 act('Save this place');await wait(()=>q('#count').textContent==='(1)');
 act('Keep reading');const previous=doc();frame.contentWindow.location.reload();
 await wait(()=>doc()!==previous && q('#count')?.textContent==='(1)'&&!q('aside'));
 q('#saved button').click();await wait(()=>q('aside')?.dataset.kind==='source-note');act('Keep reading');
 check(doc().activeElement.dataset.span==='wind-eases','Acknowledged save reopens the exact word after reload');
 q('#reader').value='returning';q('#reader').dispatchEvent(new Event('change'));
 await wait(()=>q('#count').textContent==='(0)' && !q('#reader').disabled);
 await tap('wind-eases','source-note');check(q('aside strong').textContent===gloss && !q('aside details').open,'Independent recognition keeps the same clue and folds the explanation');
 check(q('aside').textContent.includes('Earlier example') && q('aside').textContent.includes('It eased.'),'Earlier example links to the specific unaided response');
 check(!q('aside').textContent.match(/quiz|practice/i),'No exercise follows either no-card lookup');
 act('Keep reading');await tap('gust','failed');check(!q('aside').textContent.includes('Save this place'),'Provider failure offers retry and leaves no false save');
 act('Retry lookup');await wait(()=>q('aside')?.dataset.kind==='source-note');check(q('aside strong').textContent.includes('gust'),'Retry resolves the same occurrence');
 act('Keep reading');check(doc().activeElement.dataset.span==='gust','Failure and retry preserve the source');
 check(doc().documentElement.scrollWidth<=frame.clientWidth+1,'Phone-width reader fits the viewport');
 await fetch('/done',{method:'POST',body:JSON.stringify({passed:true,checks})});
}catch(e){await fetch('/done',{method:'POST',body:JSON.stringify({passed:false,checks,error:String(e)})});}
