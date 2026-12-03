/* DOM interaction harness. It runs the shipped scripts. It does not validate browser layout. */
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv.slice(2).find(arg => arg !== '--registry') || new URL('./Nabu-Decision-Desk.html',import.meta.url),'utf8');
function boot(random=.7,hash=''){
 let active=null;
 class Node{
  constructor(tag='div'){this.tag=tag;this.values=[];this._text='';this.attrs={};this.dataset={};this.style={};this.hidden=false;this.disabled=false;this.value='';this.currentTime=0;this.classList={toggle:()=>{}};this.isConnected=true;}
  get children(){return this.values.filter(v=>v.tag!=='#text');}
  get textContent(){return this._text+this.values.map(v=>v.textContent).join('');}
  set textContent(v){this._text=String(v);this.values=[];}
  append(...v){this.values.push(...v);} replaceChildren(...v){this._text='';this.values=v;}
  setAttribute(k,v){this.attrs[k]=v;} addEventListener(k,f){this['on'+k]=f;}
  querySelectorAll(q){return this.values.flatMap(x=>[...(x.tag===q||(q[0]==='.'&&(x.className||'').split(' ').includes(q.slice(1)))?[x]:[]),...x.querySelectorAll(q)]);}
  querySelector(q){return this.querySelectorAll(q)[0]||null;}
  focus(){active=this;}pause(){}getBoundingClientRect(){return {width:414,height:270};}
  getContext(){return {scale(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};}
  remove(){this.isConnected=false;}click(){if(!this.disabled&&this.onclick)this.onclick({target:this});}
 }
 const ids={};for(const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g))ids[m[2]]=new Node(m[1]);
 for(const m of html.matchAll(/<script id="([^"]+)" type="application\/json">([\s\S]*?)<\/script>/g))ids[m[1]].textContent=m[2];
 ids.shade.hidden=true;ids.cover.append(new Node('h1'));const shell=new Node(),body=new Node('body');
 const document={hidden:false,get activeElement(){return active;},getElementById:k=>ids[k],createElement:k=>new Node(k),createTextNode:t=>{const n=new Node('#text');n.textContent=t;return n;},querySelector:()=>shell,addEventListener(){},body};
 const win={location:{hash,reload(){}},devicePixelRatio:1};win.window=win;
 const m=Object.create(Math);m.random=()=>random;
 const ctx=vm.createContext({window:win,document,performance:{now:()=>10000},Math:m,URL:{createObjectURL:()=>'/local',revokeObjectURL(){}},structuredClone,requestAnimationFrame:f=>f(),setTimeout:()=>0,Blob,confirm:()=>true,console});
 for(const block of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(block[1],ctx);
 const buttons=where=>ids[where].querySelectorAll('button');
 const button=(where,text)=>{const v=buttons(where).find(b=>b.textContent===text);assert(v,where+' missing button '+text+'; '+buttons(where).map(b=>b.textContent).join(' / '));return v;};
 const click=(where,text)=>{const b=button(where,text);assert(!b.disabled,'Disabled '+text);b.click();};
 const select=(node,value)=>{node.value=value;node.onchange({target:node});};
 return {ids,click,select,button,buttons};
}
let n=0;
function test(name,fn){fn();n++;console.log('PASS '+name);}
test('Lens help, save and selected-node evidence',()=>{
 const x=boot();x.click('sourceTools','Open Lens');x.click('lens','Save this moment');x.click('lens','Back to the note');x.click('responses','نورا');assert.match(x.ids.outcome.textContent,/with help/);x.click('tabs','Word map');assert.match(x.ids.map.textContent,/supported 1\/1/);
 x.click('map','المفتاح');assert.doesNotMatch(x.ids.map.textContent,/supported 1\/1/);
});
test('Edit the world or retell it; edited packets keep their status',()=>{
 const x=boot();x.click('tabs','Word map');x.click('map','Edit the scene');x.click('map','Swap the people');assert.match(x.ids.map.textContent,/Nora gave Maya/);x.click('map','Retell the handoff');assert.match(x.ids.map.textContent,/Maya received the key from Nora/);x.click('map','Back to the note');
});
test('The deliberately incomplete message rewards asking and records the supported repair',()=>{
 const x=boot();x.click('responses','نورا');x.click('responses','Another note');x.click('responses','مايا');x.click('responses','Another note');
 assert.match(x.ids.source.textContent,/وحدة/);x.click('responses','Ask the sender');assert.match(x.ids.responses.textContent,/Sender’s reply/);
 x.click('responses','نورا');x.click('tabs','Word map');x.click('map','مين؟');assert.match(x.ids.map.textContent,/first response 1\/1/);
});
test('Free name recall with covered/source-separated context',()=>{
 const x=boot();x.select(x.ids.target,'en');x.click('responses','Nora');x.click('desk-extra','Try without choices');const source=x.ids.source.textContent;const target=source.includes('received')?source.split(' ')[0]:source.match(/gave (\S+) /)?.[1];x.click('responses','Cover the message');const input=x.ids.responses.querySelector('input');assert(target);input.value=target;x.click('responses','Check');assert.match(x.ids.outcome.textContent,/That’s who received it/);assert.match(x.ids.outcome.textContent,/recall/);
});
test('Unknown names await review; no spelling-as-error shortcut',()=>{
 const x=boot();x.click('responses','نورا');x.click('desk-extra','Try without choices');x.click('responses','Cover the message');x.ids.responses.querySelector('input').value='The other person, as stated';x.click('responses','Check');assert.match(x.ids.outcome.textContent,/needs review/);
});
test('Reader choice is separate from UI/meaning language',()=>{
 const x=boot();x.select(x.ids.target,'ja');x.select(x.ids.uiLang,'es');assert.match(x.ids.source.textContent,/鍵/);assert.match(x.ids.question.textContent,/recibió/);x.click('sourceTools','Abrir la lupa');assert.match(x.ids.lens.textContent,/llave/);
});
test('Switch seats isolates the secret; target-language confirmation precedes a partner report',()=>{
 const x=boot();x.click('tabs','Switch seats');x.click('pair','Draw a private scene');x.click('pair','Hide the scene & pass the device');assert.doesNotMatch(x.ids.pair.textContent,/مايا/);x.click('pair','I’m the listener');assert(x.button('pair','نورا').disabled);const ck=x.ids.pair.querySelector('input');ck.checked=true;ck.onchange();x.click('pair','نورا');assert.match(x.ids.pair.textContent,/partner report/);
});
test('English synthetic audio gates first listening response and restores the anchor',()=>{
 const x=boot();x.ids.settings.click();x.click('modalbody','Try an English audio note');const choices=x.ids.responses.querySelectorAll('button');assert(choices[0].disabled);x.ids.player.onplay();x.ids.player.currentTime=1.3;x.ids.player.ontimeupdate();x.click('sourceTools','Open Lens');x.click('lens','Back to the note');assert.equal(x.ids.player.currentTime,1.3);x.ids.player.onended();assert(!x.ids.responses.querySelectorAll('button')[0].disabled);
});
test('Selective reconfirmation, stale receipt, ambiguity, bilingual institutional source',()=>{
 const x=boot(.8,'#decisions'),choose=(i,v)=>x.select(x.ids.decisions.querySelectorAll('select')[i],v);
 choose(0,'tr');assert.match(x.ids.decisions.textContent,/seminer/);choose(1,'a');choose(2,'limited');x.click('decisions','Commit read-back');x.click('decisions','Issue source v2');assert.match(x.ids.decisions.textContent,/Superseded/);assert.match(x.ids.decisions.textContent,/Scope carried from v1/);
 choose(1,'b');x.click('decisions','Commit read-back');x.click('decisions','Issue source v3');choose(1,'ask');x.click('decisions','Commit read-back');assert.match(x.ids.decisions.textContent,/Missing assignment recognized/);
});
test('Wording-only amendment carries both fields and still requires human confirmation',()=>{
 const x=boot(.1,'#decisions');const choose=(i,v)=>x.select(x.ids.decisions.querySelectorAll('select')[i],v);
 choose(1,'a');choose(2,'limited');x.click('decisions','Commit read-back');x.click('decisions','Issue source v2');assert.match(x.ids.decisions.textContent,/Interpretation carried from v1/);x.click('decisions','Confirm unchanged interpretation');assert.match(x.ids.decisions.textContent,/Matches with support/);
});
test('Opt-in journal and withdrawal; no judgement for skipping',()=>{
 const x=boot();x.ids.privacy.click();let ck=x.ids.modalbody.querySelector('input');ck.checked=true;ck.onchange();x.ids.dismiss.click();x.click('desk-extra','Return without answering');assert.match(x.ids.responses.textContent,/without answering/);x.ids.privacy.click();assert(!x.buttons('modalbody').find(b=>b.textContent.startsWith('Download event log')).disabled);ck=x.ids.modalbody.querySelector('input');ck.checked=false;ck.onchange();assert(x.button('modalbody','Download event log (0)').disabled);
});
test('Product catalogue excerpt returns to its precise source words, preserves first response and keeps new comprehension separate',()=>{
 const x=boot();x.ids.settings.click();x.click('modalbody','Open Nabu reader excerpt');x.click('modalbody','Ask which café the sender means.');x.click('modalbody','Read Layla’s reply');x.click('modalbody','قريب من المحطة');assert.match(x.ids.modalbody.textContent,/near the station/);x.click('modalbody','Return to the source words');x.click('modalbody','Use its position opposite the landmark.');assert.match(x.ids.modalbody.textContent,/That follows from the message/);x.click('modalbody','Return to the desk');x.ids.settings.click();x.click('modalbody','Open Nabu reader excerpt');assert(!x.buttons('modalbody').some(b=>b.textContent==='Use its position opposite the landmark.'));
});
console.log(n+' interaction sequences verified in DOM harness.');

if (process.argv.includes('--registry')) {
  const {LANGUAGES} = await import('../../public/nabu-core.js');
  const {scene, sentence} = await import('./core.mjs');
  const readData = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
  const packs = new Map(readData('./packs.json').map(pack => [pack.id, pack]));
  const menus = readData('./ui.json');
  const varieties = {ar: 'ar-LB', 'zh-CN': 'zh-Hans', pt: 'pt-BR'};

  for (const [language] of LANGUAGES) {
    const variety = varieties[language] || language;
    const pack = packs.get(variety);
    assert.ok(pack, 'A registered language needs a Decision Desk pack: ' + language);
    const labels = menus[variety];
    assert.ok(labels, 'Missing controls for ' + variety);
    const learner = boot();
    learner.select(learner.ids.target, variety);
    learner.select(learner.ids.uiLang, variety);
    const firstScene = scene('give', 0);
    const source = sentence(pack, firstScene);
    assert.equal(learner.ids.source.textContent, source);
    assert.equal(learner.ids.question.textContent, labels.who);

    learner.click('sourceTools', labels.lens);
    assert.ok(learner.ids.lens.textContent.includes(source));
    learner.click('lens', labels.save);
    assert.ok(learner.button('lens', labels.saved));
    learner.click('lens', labels.back);
    assert.equal(learner.ids.source.textContent, source);
    learner.click('responses', pack.actors[firstScene.r].base);
    assert.ok(learner.ids.outcome.textContent.includes(labels.right));

    learner.click('responses', labels.map);
    assert.equal(learner.ids.map.querySelectorAll('.mapnode').length, 6);
    learner.click('map', labels.back);
    assert.equal(learner.ids.source.textContent, source);
    learner.click('responses', labels.next);
    const freshSources = [scene('give', 1), scene('receive', 0), scene('receive', 1)]
      .map(item => sentence(pack, item));
    assert.ok(freshSources.includes(learner.ids.source.textContent), 'Unexpected next practice source for ' + variety);
    console.log('PASS registry ' + language + ' → ' + variety + ' · read, Lens, save, answer, map, return and practice');
  }
  console.log(LANGUAGES.length + ' registered-language flows verified against public/nabu-core.js.');
}
