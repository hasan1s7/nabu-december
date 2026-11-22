'use strict';
const el = id => document.getElementById(id);
const roleNames = {surface:'Attested form',article:'Definite article',preposition:'Preposition',conjunction:'Connector',stem:'Lexical stem',subject:'Subject',number:'Number',future:'Future',agreement:'Subject agreement','subject-ending':'Agreement ending',beneficiary:'Beneficiary',possessor:'Possessor',object:'Object'};
let report, current = 0, sequence = 0;
function node(tag, text) { const e=document.createElement(tag); e.textContent=text; return e; }
function showPiece(index) {
  const c=report.tokens[current].candidates[Number(el('pick').value)], u=c.units[index];
  [...el('pieces').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  el('explain').textContent=(roleNames[u.role]||u.role)+' · '+u.label+' · Source range '+u.start+'–'+u.end+' (UTF-16)';
}
function showReading() {
  const c=report.tokens[current].candidates[Number(el('pick').value)];
  el('reading').textContent=(c.gloss?c.gloss+' · ':'')+c.pos+' · '+c.reading;
  const wrap=el('pieces'); wrap.replaceChildren();
  c.units.forEach((u,i)=>{
    const b=node('button',''), surface=node('b','');surface.lang='ar';surface.dir='rtl';
    let cursor=u.start;
    const radicals=u.role==='stem'&&c.rootAndPattern?.radicalSpans;
    for(const r of radicals||[]) {
      surface.append(document.createTextNode(report.text.slice(cursor,r.start)));
      const mark=node('span',report.text.slice(r.start,r.end));mark.className='radical';surface.append(mark);cursor=r.end;
    }
    surface.append(document.createTextNode(report.text.slice(cursor,u.end)));
    const caption=node('small',roleNames[u.role]||u.role);caption.dir='ltr';b.append(surface,caption);
    b.addEventListener('click',()=>showPiece(i));wrap.append(b);
  });
  const root=el('root');root.replaceChildren();root.hidden=!c.rootAndPattern;
  if(c.rootAndPattern){
    root.append('Lexical root ');
    const r=node('bdi',c.rootAndPattern.letters.join(' · '));r.lang='ar';r.dir='rtl';root.append(r);
    if(c.rootAndPattern.pattern){root.append('  ·  ');root.append(node('bdi',c.rootAndPattern.pattern));}
    if(!c.rootAndPattern.radicalSpans)root.append(' · The written stem does not expose every radical.');
  }
  el('source-note').textContent=c.origin==='pud-plural'?'This plural stem and lemma are attested in Arabic PUD. The outer clitics come from the grammar.':c.origin==='pud-observation'?'This spelling and lemma occurred together in Arabic PUD. The internal boundaries are unresolved.':c.origin==='pud-paradigm'?'A corpus lemma licenses this proposed verb pattern. The highlighted root is a pattern-based hypothesis.':c.origin==='pud-lexicon' ?'Lemma from Arabic PUD. Root and gloss are unassigned.':c.origin==='levantine-lab'?'Experimental Levantine rule. Speaker and spelling conventions need dialect review.':'Generated from the local grammar. Sentence context may support another reading.';
  showPiece(Math.max(0,c.units.findIndex(u=>u.role==='stem')));
}
function showWord(i) {
  current=i; const t=report.tokens[i], n=t.candidates.length;
  [...el('passage').querySelectorAll('button')].forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
  el('word').textContent=t.text;el('number').textContent=n+' possible '+(n===1?'reading':'readings');
  el('empty').hidden=Boolean(n);el('analysis').hidden=!n;
  if(!n){el('empty').textContent='Unresolved in this profile. The original spelling and word boundary are preserved.';return;}
  const select=el('pick');select.replaceChildren();t.candidates.forEach((c,j)=>{
    const option=node('option',c.lemma+' · '+(c.gloss||c.pos)+' · '+c.reading);option.value=String(j);select.append(option);
  });
  select.hidden=n===1;el('pick-label').hidden=n===1;showReading();
}
function showReport() {
  const passage=el('passage');passage.replaceChildren();let p=0;
  report.tokens.forEach((t,i)=>{
    passage.append(document.createTextNode(report.text.slice(p,t.start)));
    const b=node('button',report.text.slice(t.start,t.end));b.addEventListener('click',()=>showWord(i));passage.append(b);p=t.end;
  });
  passage.append(document.createTextNode(report.text.slice(p)));el('results').hidden=!report.tokens.length;
  if(report.tokens.length)showWord(0);
}
async function run() {
  const version=++sequence;el('status').textContent='Analyzing…';el('results').hidden=true;
  try{
    const resp=await fetch('/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:el('source').value,profile:el('profile').value})});
    const data=await resp.json();if(version!==sequence)return;
    if(!resp.ok)throw Error(data.error||'The preview could not analyze this passage.');
    report=data;showReport();el('status').textContent=data.tokens.length?'':'Enter a word to analyze.';
  }catch(err){if(version===sequence)el('status').textContent=err.message;}
}
el('input').addEventListener('submit',e=>{e.preventDefault();run();});
el('pick').addEventListener('change',showReading);el('profile').addEventListener('change',run);
el('source').addEventListener('input',()=>{sequence++;el('results').hidden=true;el('status').textContent='';});
el('examples').addEventListener('click',e=>{const b=e.target.closest('button');if(b){el('source').value=b.textContent;el('profile').value=b.dataset.profile;run();}});
run();
