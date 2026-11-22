import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {puzzleCatalog,composePieces,sourcePuzzle,movePiece,puzzleMarkup} from '../public/lexama-composition.js';
import {LANGUAGES} from '../public/nabu-core.js';
const languages=LANGUAGES.map(([code,name])=>({code,name}));

test('catalog covers all registered languages and browser/server outputs agree',()=>{
 assert.deepEqual(puzzleCatalog.packs.map(p=>p.language).sort(),languages.map(l=>l.code).sort());
 const cases=puzzleCatalog.packs.flatMap(p=>p.recipes.flatMap(r=>[r.order,[...r.order].reverse(),[],r.order.slice(0,-1)].map(ids=>({pack:p.id,ids}))));
 const py=spawnSync('python3',['-c',"import json,sys;from lexama.composition import compose,catalog;x=json.load(sys.stdin);print(json.dumps([compose(c['pack'],c['ids'],catalog()[0]['version']) for c in x]))"],{cwd:new URL('../',import.meta.url),input:JSON.stringify(cases),encoding:'utf8'});
 assert.equal(py.status,0,py.stderr);
 const results=JSON.parse(py.stdout);
 cases.forEach((c,i)=>assert.deepEqual(composePieces(puzzleCatalog.packs.find(p=>p.id===c.pack),c.ids),results[i]));
});
for(const pack of puzzleCatalog.packs)test(pack.language+' exact outputs and valid spans',()=>{
 for(const recipe of pack.recipes){
  assert.equal(composePieces(pack,recipe.order).recipe.output,recipe.output);
  for(const link of recipe.links)for(const [a,b] of link.spans)assert.ok(recipe.output.slice(a,b));
 }
 assert.throws(()=>composePieces(pack,['not-a-piece']));
 assert.throws(()=>composePieces(pack,[pack.pieces[0].id,pack.pieces[0].id]));
});
test('source reconstruction retains emoji, combining marks, gaps, and exact offsets',()=>{
 const text='prefix 😀 e\u0301 — كلمة suffix',start=7,end=text.length-7;
 const view={scope:{start,end,text:text.slice(start,end)},units:[{start:7,end:9,text:'😀',label:'symbol'},{start:10,end:12,text:'e\u0301',label:'word'},{start:15,end:19,text:'كلمة',label:'word'}]};
 const pack=sourcePuzzle(view,{text,language:'Arabic'}),recipe=pack.recipes[0];
 assert.equal(pack.pieces.map(p=>p.text).join(''),view.scope.text);
 assert.equal(composePieces(pack,recipe.order).status,'source-match');
 assert.equal(recipe.output,view.scope.text);
 assert.throws(()=>sourcePuzzle({...view,units:[{...view.units[0],start:8},...view.units.slice(1)]},{text,language:'Arabic'}));
 assert.throws(()=>sourcePuzzle({...view,scope:{...view.scope,text:'changed'}},{text,language:'Arabic'}));
});
test('reordering is immutable and markup escapes source strings',()=>{
 const ids=['a','b','c'];assert.deepEqual(movePiece(ids,2,0),['c','a','b']);assert.deepEqual(ids,['a','b','c']);assert.throws(()=>movePiece(ids,0,3));
 const text='<img> &';const pack=sourcePuzzle({scope:{start:0,end:text.length,text},units:[{start:0,end:5,text:'<img>',label:'<b>label</b>'},{start:6,end:7,text:'&',label:'symbol'}]},{text,language:'English'});
 const html=puzzleMarkup({pack,ids:pack.recipes[0].order,active:null,exampleIndex:0},languages);
 assert.doesNotMatch(html,/<img>|<b>label/);assert.match(html,/&lt;img&gt;/);
});
