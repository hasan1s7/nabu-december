/* Run node v2-benchmark.cjs beside v2-engine.js to regenerate v2-benchmark.html. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const engine = require('./v2-engine.js');
const N = 800, SEED = 20261211, DAY = 86400000;
const START = Date.UTC(2026, 11, 10, 15);
const CASE = {language:'ru', termId:'ru:книга', senseId:'book', formId:'nom.pl'};
const profiles = [
  {name:'New to this reading', skills:[.25,.17,.12]},
  {name:'Recognizes in context', skills:[.78,.32,.22]},
  {name:'Retrieves on a cue', skills:[.78,.72,.32]},
  {name:'Produces independently', skills:[.89,.82,.77]}
];
const worlds = [
  {id:'aligned',name:'History carries over',note:'Earlier responses reflect present ability. Practice transfers to a fresh sentence.'},
  {id:'weak',name:'Transfer is weak',note:'Transfer from an exercise to a new sentence is one quarter of the first world. Ordinary reading retains its value.'},
  {id:'stale',name:'History is misleading',note:'Earlier responses come from a learner with the opposite profile. Live responses still reflect actual ability.'},
  {id:'null',name:'Actions are equivalent',note:'Every learner gains the same amount per minute across all exercises and reading. The paired outcome difference should be zero.'}
];
const occasions = [
  {intent:'consume',goal:'understand',friction:.8},
  {intent:'lookup',goal:'understand',friction:.2},
  {intent:'practice',goal:'retrieve',friction:.25},
  {intent:'produce',goal:'produce',friction:.1}
];
const skillsByAction = {
  continue:[0,0,0], meaning:[.10,.02,0], distinguish:[.12,.035,.01],
  listen:[.09,.05,.01], chooseForm:[.10,.07,.025], supply:[.05,.14,.06],
  write:[.025,.07,.15], speak:[.025,.065,.16]
};
const measured = {distinguish:0,listen:0,chooseForm:0,supply:1,write:2,speak:2};
const actions = engine.bank;
assert.equal(new Set(actions.map(a=>a.id)).size,8);
assert(actions.every(a=>skillsByAction[a.id]));
const safe = t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function random(person, slot, draw) {
  let h=SEED ^ Math.imul(person+1,0x9e3779b9) ^ Math.imul(slot+17,0x85ebca6b) ^ Math.imul(draw+1,0xc2b2ae35);
  h=Math.imul(h ^ h>>>16,0x85ebca6b);
  h=Math.imul(h ^ h>>>13,0xc2b2ae35);
  return ((h ^ h>>>16)>>>0)/4294967296;
}
function bound(p){ return Math.max(.03,Math.min(.97,p)); }
function ability(person,profile) {
  return profiles[profile].skills.map((p,i)=>bound(p+.16*(random(person,-3,i)-.5)));
}
function event(id,occurrence,at,action,outcome){
  return {...occurrence,id,occurrenceId:occurrence.id,at,actionId:action.id,channel:action.channel,outcome};
}
function historyFor(person, world) {
  const profile=person%4;
  const past=ability(person,world==='stale'?3-profile:profile);
  return ['continue','chooseForm','meaning','supply','write','supply'].map((id,i)=>{
    const a=actions.find(item=>item.id===id);
    const occasion={...CASE,id:'earlier-'+i,formId:i===3?'gen.sg':'nom.pl'};
    const label=id==='continue'?'seen':id==='meaning'?'hint':random(person,-2,i)<past[measured[id]]?'accepted':'missed';
    return event('history-'+i,occasion,START-(8-i)*DAY,a,label);
  });
}
function trial(person,world,policy) {
  const profile=person%4, skill=ability(person,profile), history=historyFor(person,world);
  let interrupts=0, seconds=0, reading=0;
  const route=[];
  for(let i=0;i<occasions.length;i++){
    const context=occasions[i], now=START+i*60000, occurrence={...CASE,id:'session-'+i};
    const rec=engine.recommend({occurrence,history,now,goal:context.goal,budgetSeconds:55,friction:context.friction,policy,intent:context.intent,objective:'balanced',focus:'form'});
    const a=rec.action, cost=a.seconds;
    assert(cost<=55 && cost>=0);
    route.push(a.id);
    if(a.id!=='continue')interrupts++;
    seconds+=cost; reading+=60-cost;
    const label=a.id==='continue'?'seen':a.id==='meaning'?'hint':random(person,i,0)<skill[measured[a.id]]?'accepted':'missed';
    history.push(event('session-event-'+i,occurrence,now,a,label));
    for(let k=0;k<3;k++){
      // Independent, explicit transition assumptions; the policy never sees these skills.
      const readingGain=(60-cost)/60*[.065,.014,.005][k];
      const exerciseGain=skillsByAction[a.id][k]*(world==='weak'?.25:1)*(label==='missed'?.65:1);
      const gain=world==='null'?[.05,.025,.015][k]:readingGain+exerciseGain;
      skill[k]+=(1-skill[k])*gain;
    }
  }
  assert.equal(reading+seconds,240);
  const baseline=ability(person,profile);
  const delayed=skill.map((v,i)=>baseline[i]+.64*(v-baseline[i]));
  const checks=[.88*delayed[0]+.12*delayed[1],delayed[1],.85*delayed[2]+.15*delayed[1]].map((p,i)=>Number(random(person,24,i)<p));
  return {checks,interrupts,seconds,route};
}
function run(world) {
  const sums={fixed:[0,0,0,0,0],history:[0,0,0,0,0]}, profileGroups=profiles.map(()=>[0,0,0,0]);
  let changed=0, differentPeople=0;
  for(let person=0;person<N;person++){
    const fixed=trial(person,world,'fixed'), history=trial(person,world,'history');
    for(const [policy,x] of Object.entries({fixed,history})){
      [...x.checks,x.interrupts,x.seconds].forEach((v,i)=>sums[policy][i]+=v);
    }
    const count=history.route.filter((a,i)=>a!==fixed.route[i]).length;
    changed+=count;differentPeople+=Number(count>0);
    const g=profileGroups[person%4];
    g[0]+=history.checks[0]-fixed.checks[0];g[1]+=history.checks[1]-fixed.checks[1];g[2]+=history.checks[2]-fixed.checks[2];g[3]+=count;
  }
  if(world==='null')assert.deepEqual(sums.fixed.slice(0,3),sums.history.slice(0,3));
  return {sums,changed,differentPeople,profileGroups};
}
const data=worlds.map(w=>({...w,...run(w.id)}));
const fmt=(n,d=1)=>n.toFixed(d);
const diff=(h,f)=>{const d=100*(h-f)/N;return (d>0?'+':'')+fmt(d)+' pp'};
const cols=['Fresh comprehension','Hidden-word retrieval','Use in a new message','Practice stops','Exercise time'];
function rows(world) {
  return ['fixed','history'].map(policy=>{
    const values=world.sums[policy].map((total,i)=>i<3?fmt(total*100/N)+'%':i===3?fmt(total/N,2):fmt(total/N,0)+' s');
    return '<tr><th scope="row">'+(policy==='fixed'?'Fixed ladder':'History-aware')+'</th>'+values.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
  }).join('');
}
// Find one concrete counterfactual where removing a response changes this decision.
function counterexample() {
  for (let i=0;i<N;i++) {
    const history=historyFor(i,'aligned');
    const input={occurrence:{...CASE,id:'fresh-contrast'},history,now:START,intent:'practice',
      goal:'retrieve',focus:'form',policy:'history',budgetSeconds:55,friction:.25};
    const result=engine.explain(input);
    const id=result.decisiveEvidenceIds[0];
    if (!id) continue;
    const response=history.find(row=>row.id===id);
    const without=engine.recommend({...input,history:history.filter(row=>row.id!==id)});
    return 'For synthetic learner '+(i+1)+', the selector chose “'+result.action.title+'.” Removing the earlier '+response.outcome+' response to “'+actions.find(a=>a.id===response.actionId).title+'” changed that decision to “'+without.action.title+'.” The budget, source and remaining history were identical.';
  }
  return 'No single earlier response changed this decision in the comparison.';
}
const trace=counterexample();
const card=(world,i)=>`<article id="world-${i}"><p class="label">World ${i+1} of 4</p><h2>${safe(world.name)}</h2><p>${safe(world.note)}</p><div class="scroll" tabindex="0" aria-label="Simulated outcomes per learner"><table><caption>48-hour checks and average use of four minutes</caption><thead><tr><th>Route</th>${cols.map(c=>'<th>'+c+'</th>').join('')}</tr></thead><tbody>${rows(world)}</tbody></table></div><p class="result">Changing the selector changed ${world.changed.toLocaleString('en-US')} of ${(N*4).toLocaleString('en-US')} decisions. The difference in simulated fresh comprehension was <strong>${diff(world.sums.history[0],world.sums.fixed[0])}</strong>.</p><details><summary>Which learners took different routes?</summary><table><thead><tr><th>Starting profile</th><th>Decisions changed</th><th>Extra correct comprehension checks</th></tr></thead><tbody>${profiles.map((p,j)=>'<tr><th scope="row">'+p.name+'</th><td>'+world.profileGroups[j][3]+' / '+N+'</td><td>'+world.profileGroups[j][0]+' / '+N/4+'</td></tr>').join('')}</tbody></table></details></article>`;
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#112921"><title>Nabu · Test the route</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f4e9;color:#163a31;font:16px/1.55 system-ui,sans-serif}main,nav{max-width:900px;margin:auto;padding:0 20px}nav{display:flex;align-items:center;justify-content:space-between;padding-block:14px;gap:15px}a{color:inherit;text-underline-offset:.2em}header{background:#112923;color:#e6f0e5;padding:30px 0 38px;border-bottom:4px solid #d7bc7c}h1,h2,h3{font:normal clamp(34px,5vw,54px)/1.05 Georgia,serif;margin:9px 0 16px}h2{font-size:clamp(27px,4vw,37px)}h3{font-size:24px}.label{font:650 11px/1.5 ui-monospace,monospace;letter-spacing:.13em;text-transform:uppercase;color:#786036}header .label{color:#e0cb95}header p{max-width:65ch;margin-block:6px}article,section{margin:22px 0;padding:clamp(14px,3vw,27px);border:1px solid #c6d2c6;background:#fbfcf6;border-radius:12px}p{max-width:74ch}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}caption{text-align:left;color:#41675b;margin:0 0 5px}td,th{padding:8px;text-align:left;border-bottom:1px solid #d5dfd1}thead th{font-size:11px;color:#46665a}tr th:first-child{min-width:95px}summary{cursor:pointer;font-weight:600}button{font:inherit;color:#f8fbf4;background:#1d5142;border:0;padding:10px 16px;border-radius:7px;cursor:pointer}button:disabled{opacity:.45}button:focus-visible,a:focus-visible,summary:focus-visible,.scroll:focus-visible{outline:3px solid #b48744;outline-offset:3px}.steps{display:flex;gap:12px;align-items:center;justify-content:space-between;margin:-10px 0 28px}.result{border-left:3px solid #9ca977;padding-left:12px}.small{font-size:13px;color:#4c6a60}[hidden]{display:none}footer{margin:20px 0 70px}@media(max-width:550px){main,nav{padding-inline:12px}.scroll table{min-width:560px}td,th{padding:6px 4px}details table{font-size:11px}}</style><nav><strong>Nabu.</strong><a href="./v2.html">Return to the word</a></nav><header><main><p class="label">Simulator · synthetic learners</p><h1>Does remembering the learner help?</h1><p>Two copies of each learner encounter the plural reading of <span lang="ru">книги</span>. Each has four minutes. One follows the fixed ladder. The other can use earlier encounters to choose the next action.</p></main></header><main><div id="worlds">${data.map(card).join('')}</div><div class="steps" hidden id="controls"><button id="prev">Back</button><span id="page" aria-live="polite"></span><button id="next">Next world</button></div>
<section><h2>Which encounter mattered?</h2><p>${safe(trace)}</p></section><section><h2>Read the replay</h2><p>Each world contains the same 800 synthetic learners, 200 per profile. Each pair gets the same six earlier events, four source opportunities, eight candidate actions, starting abilities and random draws. One earlier response concerns the genitive singular reading of the same spelling. The current target is nominative plural. Every opportunity lasts 60 seconds. An exercise can take up to 55 seconds and the learner spends the balance reading.</p><p>Both routes call the V2 selector. A practice stop counts any action other than continuing, including a requested lookup. The distinct outcome generator gives reading, retrieval and production different gains, then retains 64% of the session gain at 48 hours. It samples the three fresh checks separately, with shared random draws between policies. All gains, retention and latent abilities are assumptions. The response rates are simulated.</p><details><summary>Reproduce the comparison</summary><p>Save the <a href="./v2-engine.js">engine</a> and <a href="./v2-benchmark.cjs">replay script</a> together. Run <code>node v2-benchmark.cjs</code> to regenerate this page and print the counts. Seed <code>20261211</code>. The script enforces equal time and checks that paired responses agree in the null world.</p></details></section>
<section><p class="label">Human pilot</p><h2>Give the final word to a fresh passage.</h2><p>Randomize consenting learners within a baseline comprehension band to the fixed or history-aware route. Keep the same assignment, exercise bank and four-minute practice window. An instructor prepares the new passage and scoring key before assignment and scores responses blind to route.</p><p>Use unaided comprehension of a new passage at 48 hours as the primary outcome. Record hidden-word retrieval, production in a new message, practice stops, requested help and missed follow-ups separately. Analyse by assigned route, account for repeated responses from each person, and report uncertainty and follow-up completion by arm. Replicate in a second language with a new scoring key.</p><p class="small">This release contains a reproducible single-term replay. A human effect estimate requires pilot observations.</p></section><footer><a href="./v2.html">Continue the V2 journey</a> · <a href="./v2-research.html">Read the research</a></footer></main>
<script>const pages=[...document.querySelectorAll('#worlds article')];let current=0;const controls=document.getElementById('controls'),prev=document.getElementById('prev'),next=document.getElementById('next');function show(){pages.forEach((p,i)=>{p.hidden=i!==current});prev.disabled=current===0;next.disabled=current===pages.length-1;document.getElementById('page').textContent=(current+1)+' of '+pages.length}prev.onclick=()=>{current--;show()};next.onclick=()=>{current++;show()};controls.hidden=false;show();</script></html>`;
fs.writeFileSync(path.join(__dirname,'v2-benchmark.html'),html);
console.log(JSON.stringify(data.map(w=>({world:w.id,pairedLearners:N,decisionsChanged:w.changed,...w.sums})),null,2));
