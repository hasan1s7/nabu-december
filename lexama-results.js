const r=await fetch('lexama-results.json',{cache:'no-store'}).then(x=>{if(!x.ok)throw Error('Results unavailable');return x.json()});
const $=s=>document.querySelector(s),esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const passed=r.suites.reduce((n,s)=>n+s.passed,0),total=r.suites.reduce((n,s)=>n+s.tests,0);
$('#metrics').innerHTML=[[`${passed}/${total}`,'Engineering tests','Executed, not linguistic validation'],[r.languages.length,'Languages with data','Matches the live Nabu registry'],[(r.senses/1e6).toFixed(2)+'M','Sense records','Real downloaded source evidence'],[r.timing.p95Ms.toFixed(2)+' ms','Warm lookup · p95','Local Python; excludes HTTP']].map(([n,l,note])=>`<div class="metric"><label>${esc(l)}</label><strong>${esc(n)}</strong><small>${esc(note)}</small></div>`).join('');
$('#languages').innerHTML='<table><thead><tr><th>Language</th><th>Entries</th><th>Senses</th><th>Test word</th><th>Matched</th></tr></thead><tbody>'+r.languages.map(l=>`<tr><td>${esc(l.name)}</td><td>${l.entries.toLocaleString('en-US')}</td><td>${l.senses.toLocaleString('en-US')}</td><td dir="auto">${esc(l.example)}</td><td class="pass">${l.exampleSenses} senses</td></tr>`).join('')+'</tbody></table>';
$('#suites').innerHTML=r.suites.map(s=>`<div class="row"><span>${esc(s.name)}</span><span class="pass">${s.passed} / ${s.tests} passed</span></div>`).join('');
$('#timing').textContent=r.timing.scope;
$('#gates').innerHTML=r.researchGates.map(g=>`<div class="gate">${esc(g.name)}<small>${esc(g.status)}</small></div>`).join('');
$('#date').textContent='Recorded '+new Date(r.createdAt).toISOString().slice(0,16).replace('T',' ')+' UTC · CC BY-SA 4.0 data';
