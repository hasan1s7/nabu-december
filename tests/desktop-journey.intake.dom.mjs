/** Visible token/span selection and intake transactions in a DOM emulator. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import {LANGUAGES} from '../public/nabu-core.js';
import {analyzeSourceText,scriptOf} from '../public/lexa-core.js';
import {backend,page,document,samples,until} from './lexa-fixture.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const modules=['10-core.js','20-state-and-library.js','30-views.js','40-claude.js','50-tutorial.js','60-system-language.js','70-events.js','80-nabu.js','82-accessibility.js'];
const bundle=buildSync({stdin:{contents:readFileSync(new URL('../lexa/src/00-imports.js',import.meta.url),'utf8')+modules.map(name=>readFileSync(new URL('../lexa/src/'+name,import.meta.url),'utf8')).join('\n'),resolveDir:root,sourcefile:'lexa-entry.js'},bundle:true,format:'iife',target:'es2022',write:false}).outputFiles[0].text;
const key='nabu-lexa:guest-v1',copy=x=>JSON.parse(JSON.stringify(x));
const empty={v:3,texts:[],view:'library',sys:'en',positions:{},unit:'term'};
const file=(ui,name,raw)=>{
  const input=ui.w.document.querySelector('#paste-file');
  Object.defineProperty(input,'files',{configurable:true,value:[{name,size:new TextEncoder().encode(raw).length}]});
  input.dispatchEvent(new ui.w.Event('change',{bubbles:true}));
};

test('over-limit new text is rejected before active or durable library mutation',async()=>{
  const ui=await page(backend([],{guest:true}),{bundle,local:{[key]:empty}});
  try{ui.click('[data-act="add"]');const d=ui.w.document;d.querySelector('#paste-text').value='x'.repeat(20001);d.querySelector('#new-lang').value='English';ui.click('[data-act="use-text"]');
    assert.equal(ui.w.NabuLexa.snapshot().texts.length,0);assert.equal(JSON.parse(ui.w.localStorage.getItem(key)).texts.length,0);assert.match(d.querySelector('#paste-err').textContent,/20,000/);
    assert.equal(d.querySelector('#paste-text').value.length,20001);assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
});
test('late file completion cannot replace a new draft or another intake form',async()=>{
  const readers=[],ui=await page(backend([],{guest:true}),{bundle,local:{[key]:empty},beforeEval:w=>{w.FileReader=class{readAsArrayBuffer(){readers.push(this);}};}});
  try{ui.click('[data-act="add"]');file(ui,'old.txt','Old file');let box=ui.w.document.querySelector('#paste-text');box.value='New draft';box.dispatchEvent(new ui.w.Event('input',{bubbles:true}));
    readers[0].result=new TextEncoder().encode('Old file').buffer;readers[0].onload();assert.equal(box.value,'New draft');
    box.value='';box.dispatchEvent(new ui.w.Event('input',{bubbles:true}));file(ui,'second.txt','Second file');ui.click('[data-act="library"]');ui.click('[data-act="add"]');
    readers[1].result=new TextEncoder().encode('Second file').buffer;readers[1].onload();assert.equal(ui.w.document.querySelector('#paste-text').value,'');assert.equal(ui.w.NabuLexa.snapshot().texts.length,0);
  }finally{ui.close();}
});
for(const extension of ['txt','srt','vtt'])test(`visible ${extension.toUpperCase()} intake retains exact original and declared Traditional Chinese variety`,async()=>{
  const readers=[],ui=await page(backend([],{guest:true}),{bundle,local:{[key]:empty},beforeEval:w=>{w.FileReader=class{readAsArrayBuffer(){readers.push(this);}};}});
  const payload='  我讀書，我讀書。 😀 e\u0301  ',raw=extension==='txt'?'\ufeff'+payload+'\r\n':(extension==='vtt'?'\ufeffWEBVTT\r\n\r\n':'\ufeff')+'1\r\n00:00:01,000 --> 00:00:02,000\r\n'+payload+'\r\n';
  try{ui.click('[data-act="add"]');file(ui,'original.'+extension,raw);readers[0].result=new TextEncoder().encode(raw).buffer;readers[0].onload();
    const d=ui.w.document;d.querySelector('#new-lang').value='Chinese';d.querySelector('#new-variety').value='Traditional script';d.querySelector('#paste-audio').value='https://example.invalid/source';ui.click('[data-act="use-text"]');
    const source=ui.w.NabuLexa.source();assert.ok(source);assert.equal(source.sourceImport.rawText,raw);assert.equal(source.language,'Chinese');assert.equal(source.variety,'Traditional script');assert.equal(source.audio,'https://example.invalid/source');assert.equal(source.text,extension==='txt'?raw:payload);
    assert.equal(JSON.parse(ui.w.localStorage.getItem(key)).texts[0].sourceImport.rawText,raw);assert.deepEqual(ui.errors,[]);
    ui.click('[data-act="more"]');ui.click('[data-act="edit-text"]');d.querySelector('#edit-text').value=source.text+' corrected';ui.click('[data-act="edit-save"]');
    await until(()=>ui.w.NabuLexa.source().sourceImport.textStatus==='edited');assert.equal(ui.w.NabuLexa.source().sourceImport.rawText,raw);assert.equal(ui.w.NabuLexa.source().segments,undefined);
    const archive=JSON.parse(ui.w.localStorage.getItem('nabu-lexa:guest-source-recovery'));assert.equal(archive.at(-1).document.sourceImport.rawText,raw);assert.equal(archive.at(-1).document.sourceImport.textStatus,'original');
  }finally{ui.close();}
});
test('paste capture preserves BOM and CRLF; unchanged edit does not create a false revision',async()=>{
  const ui=await page(backend([],{guest:true}),{bundle,local:{[key]:empty}}),raw='\ufeff  read\r\nread 😀  ';
  try{ui.click('[data-act="add"]');const d=ui.w.document,box=d.querySelector('#paste-text'),event=new ui.w.Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(event,'clipboardData',{value:{getData:()=>raw}});box.dispatchEvent(event);
    d.querySelector('#new-lang').value='English';ui.click('[data-act="use-text"]');assert.equal(ui.w.NabuLexa.source().text,raw);
    ui.click('[data-act="more"]');ui.click('[data-act="edit-text"]');ui.click('[data-act="edit-save"]');assert.equal(ui.w.NabuLexa.source().text,raw);assert.equal(ui.w.localStorage.getItem('nabu-lexa:guest-source-recovery'),null);
  }finally{ui.close();}
});
for(const [code,name] of LANGUAGES)test(`visible repeated tokens and cross-line spans preserve exact UTF-16 source ranges: ${code}`,async()=>{
  const word=analyzeSourceText(samples[code],scriptOf(name,samples[code]),name).terms[0].occurrences[0].text;
  const text='😀 '+word+' '+word+'\r\n'+word+' '+word+' e\u0301',doc=document(code,0,{text,variety:code==='zh-CN'?'Traditional script':null});
  const api=backend([],{guest:true}),ui=await page(api,{bundle,local:{[key]:{...empty,texts:[doc],view:doc.id}}});let durable;
  try{let tokens=[...ui.w.document.querySelectorAll('#sheet .t')];tokens[1].click();let range=copy(ui.w.NabuLexa.selection()),start=text.indexOf(word,text.indexOf(word)+word.length);
    assert.deepEqual(range,{start,end:start+word.length});assert.equal(text.slice(range.start,range.end),word);
    tokens[3].dispatchEvent(new ui.w.MouseEvent('click',{bubbles:true,shiftKey:true}));range=copy(ui.w.NabuLexa.selection());const end=text.lastIndexOf(word)+word.length;
    assert.deepEqual(range,{start,end});assert.equal(text.slice(range.start,range.end),word+'\r\n'+word+' '+word);
    durable=JSON.parse(ui.w.localStorage.getItem(key));assert.equal(durable.positions[doc.id].sourceAnchor.schemaVersion,1);assert.equal(durable.positions[doc.id].start,start);assert.equal(durable.positions[doc.id].end,end);assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
  const returned=await page(api,{bundle,local:{[key]:durable}});try{assert.deepEqual(copy(returned.w.NabuLexa.selection()),{start:durable.positions[doc.id].start,end:durable.positions[doc.id].end});assert.deepEqual(returned.errors,[]);}finally{returned.close();}
});
test('same-line repeated generated term help remains bound to the requested occurrence',async()=>{
  const api=backend([document('en',0,{text:'read read\r\nread read'})]),ui=await page(api,{bundle});
  try{ui.w.document.querySelectorAll('#sheet .t')[1].click();ui.click('[data-nabu="term"]');await until(()=>[...api.jobs.values()].some(j=>j.status==='completed'));
    await until(()=>ui.w.document.querySelector('#card').textContent.includes('help-5-en'));ui.w.document.querySelectorAll('#sheet .t')[0].click();assert.equal(ui.w.document.querySelector('#card').textContent.includes('help-5-en'),false);
    const request=api.requests.find(r=>r.path==='/api/lexa/jobs');assert.equal(request.body.items[0].start,5);assert.equal(request.body.items[0].end,9);
    ui.w.document.querySelectorAll('#sheet .t')[1].click();assert.ok(ui.w.document.querySelector('#card').textContent.includes('help-5-en'));assert.deepEqual(ui.errors,[]);
  }finally{ui.close();}
});
