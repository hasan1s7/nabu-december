import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {backend,page,document,until} from './lexa-fixture.mjs';
import {LANGUAGES} from '../public/nabu-core.js';
import {checkStructure,structureMarkup} from '../public/lexa-structure-view.js';

const words={en:'book',ar:'كتاب','zh-CN':'学生',fr:'livre',ru:'книга',es:'libro',de:'Buch',it:'libro',ja:'猫',ko:'학교',pt:'livro',tr:'kitap'};
function project(item,params){
  const result=spawnSync('python3',['-c',"import json,sys;from lexa_structure import project_structure;x=json.load(sys.stdin);print(json.dumps(project_structure(x['doc'],x['start'],x['end'],choice=x['choice'])))"],{cwd:new URL('../',import.meta.url),input:JSON.stringify({doc:item,start:Number(params.get('start')),end:Number(params.get('end')),choice:params.has('choice')?Number(params.get('choice')):null}),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);return {...JSON.parse(result.stdout),binding:item._nabu};
}
test('dictionary test inventory covers the live language registry',()=>assert.deepEqual(Object.keys(words).sort(),LANGUAGES.map(x=>x[0]).sort()));
for(const [language] of LANGUAGES)test(`${language}: actual dictionary evidence in the existing reader`,async()=>{
  const api=backend([document(language,0,{text:words[language]})]);const original=api.fetch;
  api.fetch=async(path,opts)=>path.includes('/structure?')?{ok:true,status:200,json:async()=>project(api.state.texts[0],new URL(path,'http://nabu.test').searchParams)}:original(path,opts);
  const ui=await page(api);
  try{
    ui.click('#sheet .t');ui.click('[data-nabu="structure"]');await until(()=>ui.w.document.querySelector('.lexama-meta'));
    if(!ui.w.document.querySelector('.lexama-senses')&&ui.w.document.querySelector('[data-nabu="lexama-choice"]'))ui.click('[data-nabu="lexama-choice"]');
    await until(()=>ui.w.document.querySelector('.lexama-senses'));
    assert.match(ui.w.document.querySelector('.lexama-senses').textContent,/Wiktionary contributors/);
    assert.match(ui.w.document.querySelector('.lexama-senses a').href,/^https:\/\/en.wiktionary.org\/wiki\//);
    if(language!=='ar')assert.equal(ui.w.document.querySelector('.lexama-profiles'),null);
    assert.equal(ui.w.NabuLexa.source().text,words[language]);
    assert.equal(api.jobs.size,0);assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
});
test('external source URLs and dictionary definitions cannot inject markup',()=>{
  const item=document('en',0,{text:'book'});item._nabu={documentId:'a',revision:1,sourceHash:'b'};
  const view=project(item,new URLSearchParams({start:0,end:4}));checkStructure(view,item,{start:0,end:4});
  view.lexama.senses[0].sourceUrl='javascript:alert(1)';
  view.lexama.senses[0].definition='<img src=x onerror=alert(1)>';
  const html=structureMarkup(view);assert.doesNotMatch(html,/<img|javascript:/);
});
