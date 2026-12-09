const frame=document.querySelector('iframe'), checks=[];
const win=()=>frame.contentWindow,doc=()=>frame.contentDocument,q=s=>doc().querySelector(s);
let stage='';
const wait=async f=>{for(let i=0;i<350;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error(stage+': '+f+' · '+q('#book-message')?.textContent);};
function check(ok,label){if(!ok)throw Error(label);checks.push(label);}
function click(root,label){const b=[...root.querySelectorAll('button')].find(x=>x.textContent===label);if(!b)throw Error('Missing '+label);b.click();}
const word=t=>click(q('#book-page'),t);
function select(id,value){const s=q(id);s.value=value;s.dispatchEvent(new Event('change'));}
function tinyPDF(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 const stream='BT /F1 16 Tf 20 230 Td (Un bateau au port.) Tj ET';objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 let data='%PDF-1.4\n';const offsets=[0];
 objects.forEach((o,i)=>{offsets.push(data.length);data+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const start=data.length;return data+'xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>('0000000000'+o).slice(-10)+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
}
try{
 stage='open';await wait(()=>typeof q('#open-book')?.onclick==='function');q('#open-book').click();await wait(()=>q('#book-page button'));
 check(q('#book-title').textContent==='Преступление и наказание','Dostoyevsky opens with the sourced Russian excerpt');
 word('каморки');click(q('#book-help'),'Save place');
 const pane=q('#book-help');pane.querySelector('textarea').value='He left the tiny room.';click(pane,'Save my note');
 pane.querySelector('input').value='Demo contributor';click(pane,'Prepare my saved note');const payload=pane.querySelectorAll('textarea')[1].value;
 check(JSON.parse(payload).by==='Demo contributor'&&!payload.includes('recognition'),'Explicit note export contains credit and a pin, without the learning record');
 select('#book-owner','Demo B');word('каморки');q('#book-help').querySelectorAll('textarea')[1].value=payload;click(q('#book-help'),'Add pasted note');
 check(q('#book-help').textContent.includes('Demo contributor · He left the tiny room.'),'Second reader imports the credited note at the same source span');
 click(q('#book-help'),'Find каморка in the next excerpt');check(q('#book-help strong').textContent==='Каморка','Inflection bridge lands on the nominative in the next excerpt');
 q('#book-help').querySelectorAll('textarea')[1].value=payload;click(q('#book-help'),'Add pasted note');check(q('#book-help').textContent.includes('does not match'),'Different occurrence rejects a note for the previous span');
 click(q('#book-help'),'See what he compares the room to');check(q('#book-help strong').textContent==='шкаф','Comparison bridge lands on the cupboard in the same sentence');
 word('Каморка');const goals=q('#book-help select');goals.value='produce';click(q('#book-help'),'Start lesson');
 q('dialog textarea').value='Она вышла из каморки.';click(q('dialog'),'Record first answer');check(q('dialog').textContent.includes('human reader'),'Original production is held for human review');
 click(q('dialog'),'Back to the passage');q('#book-numbers').open=true;await wait(()=>q('#book-recognition').textContent.includes('awaiting review'));
 check(q('#book-recognition').textContent.includes('recall · unobserved'),'Production did not grant recall credit');
 select('#book-select','voltaire/candide-1/v1');word('mœurs');check(q('#book-origin').textContent.includes('Voltaire')&&q('#book-help').textContent.includes('disposition'),'Voltaire retains attribution and its own contextual note');
 stage='PDF';const file=new File([tinyPDF()],'Private-book.pdf',{type:'application/pdf'}),dt=new DataTransfer();dt.items.add(file);q('#book-upload').files=dt.files;q('#book-upload').dispatchEvent(new Event('change'));
 await wait(()=>q('#book-title').textContent==='Private-book');word('bateau');click(q('#book-help'),'Save place');const old=doc();win().location.reload();await wait(()=>doc()!==old&&q('#book-title')?.textContent==='Private-book');
 check(q('#book-page [aria-current]')?.textContent==='bateau' && q('#book-saves').textContent.includes('bateau'),'Imported text PDF restores the exact saved word after reload');
 select('#book-owner','Demo A');check(!q('#book-select').textContent.includes('Private-book'),'Imported book is absent from the other rehearsal profile');
 await fetch('/done',{method:'POST',body:JSON.stringify({passed:true,checks})});
}catch(err){await fetch('/done',{method:'POST',body:JSON.stringify({passed:false,checks,error:String(err)})});}
