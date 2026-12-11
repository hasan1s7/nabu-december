import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('./routes.html',import.meta.url),'utf8');
let elements=new Map();
function elem(id){if(!elements.has(id))elements.set(id,{id,value:id==='budget'?'15':id==='prior'?'50':'',hidden:false,disabled:false,innerHTML:'',setAttribute(){},addEventListener(){},scrollIntoView(){},querySelector(){return elem('diagram-svg')}});return elements.get(id)}
const doc={getElementById:elem,querySelectorAll(){return []}};
const js=html.split('<script>')[1].split('</script>')[0];
const sandbox=vm.createContext({document:doc,console});vm.runInContext(js,sandbox);
const run=code=>vm.runInContext(code,sandbox);
assert.equal(run('choose().time'),8);
assert.equal(run('choose().path.length'),2);
assert.equal(run('mode="rich";choose().time'),15);
assert(run('choose().info')>0);
for(let p of [.05,.5,.95]){for(let b of [4,8,15,25]){run('prior='+p+';document.getElementById("budget").value='+b); const choose=run('choose()');if(choose){assert(choose.time<=b);assert(choose.info>=0&&choose.info<=run('H(prior)')+1e-9);}}}
assert(run('posterior(.5,edges[9],true).value')>.5);assert(run('posterior(.5,edges[9],false).value')<.5);
assert.equal(run('destination="meaning";current="start";choose().time'),2);
assert.equal(run('current="goal";choose()'),null);
run('destination="goal";current="start";spent=0;prior=.5;mode="fast";render();document.getElementById("next").onclick()');
const first=run('route[0].id');elem('observation').onclick({target:{dataset:{result:'yes'}}});assert.notEqual(run('current'),'start');assert(run('spent')>0);assert(run('prior')>.5);
run('talk("why is the richest route different?")');assert(elem('answer').innerHTML.includes('Golovin'));
run('talk("how can ran be reversible?")');assert(elem('answer').innerHTML.includes('OntoLex'));
run('talk("why did you choose this route?")');assert(elem('answer').innerHTML.includes('current route'));
run('talk("unrelated banana")');assert(elem('answer').innerHTML.includes('no sourced answer'));
for(let i=0;i<6;i++){run('showStation('+i+')');assert(elem('station').innerHTML.includes('svg'))}
console.log('Route, posterior, time and entropy bounds, alternate destination, response, six diagrams, research Q&A checks passed.');
