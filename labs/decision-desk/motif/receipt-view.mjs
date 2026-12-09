export const element=(name,text)=>{const n=document.createElement(name);if(text!==undefined)n.textContent=text;return n;};
export function button(label,fn){const b=element('button',label);b.type='button';b.onclick=fn;return b;}
export function inspectDisplay(t,row,{locate,returnTo}){
 if(!row)return;
 const d=element('dialog');d.className='receipt-dialog';const title=element('h2','What reached the reader?');
 const close=button('Close',()=>d.close());const label=element('small',t.mode==='synthetic'?'Synthetic rehearsal · recorded display':'This chapter · recorded display');
 const quote=element('blockquote',row.clue);quote.lang=row.language;quote.dir='auto';
 const links=element('div');links.className='receipt-links';
 function go(p){if(!locate(p)){message.textContent='Original revision unavailable.';return;}d.close();returnTo(p);}
 links.append(button('Reopen selected words',()=>go(t.pin)));
 for(const c of row.context){const b=button(c.label+' · '+(c.pin.quote??c.pin.text),()=>go(c.pin));b.dir='auto';links.append(b);}
 const message=element('p');message.setAttribute('role','status');
 d.append(label,title,quote,element('p',row.origin==='source-candidates'?'The reader saw source candidates. The meaning is still theirs to judge.':'This is the clue captured after the reader rendered it.'),
  element('p','Learning evidence from this display: none.'),
  element('p','Controls shown · '+row.displayed.join(' · ')),links,message,close);
 document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
