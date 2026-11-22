import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {LANGUAGES as REGISTRY} from '../public/nabu-core.js';
import {capturedCircuitSource,allowsCircuitRequest,requestServer} from '../chrome-extension/common.js';

const source=await readFile(new URL('../chrome-extension/background.js',import.meta.url),'utf8');
const selectionFunction=source.slice(source.indexOf('function selectedExcerpt(){'),source.indexOf('async function captureTab('));
const samples={en:'word',es:'palabra',fr:'cafe\u0301',ar:'كَلِمة', 'zh-CN':'词语',ru:'слово',de:'Wort',it:'parola',ja:'言葉',ko:'단어',pt:'palavra',tr:'sözcük'};

function extract({language='en',word='word',prefix='',editable=false}={}) {
 const dom=new JSDOM('<!doctype html><html><head><title>Selection fixture</title></head><body><p id="p"></p></body></html>',{url:'https://example.org/article'});
 const doc=dom.window.document;doc.documentElement.lang=language;
 const p=doc.getElementById('p');p.append(doc.createTextNode(prefix+word+' first. '));
 const selected=doc.createElement(editable?'textarea':'span');selected.textContent=word;p.append(selected,doc.createTextNode(' last.'));
 const range=doc.createRange();range.selectNodeContents(selected);
 dom.window.getSelection().addRange(range);
 const value=vm.runInNewContext(selectionFunction+';selectedExcerpt()', {window:dom.window,document:doc,location:dom.window.location,URL});
 return {value,close:()=>dom.window.close(),text:p.textContent};
}

test('every registry language retains the actual repeated occurrence, combining marks and Unicode context',()=>{
 assert.deepEqual(new Set(Object.keys(samples)),new Set(REGISTRY.map(x=>x[0])));
 for(const [language] of REGISTRY){
  const h=extract({language,word:samples[language],prefix:'🚆 '});
  try{
   assert.equal(h.value.text,samples[language]);assert.equal(h.value.contextSelectionStart,h.text.lastIndexOf(samples[language]));
   const captured=capturedCircuitSource({...h.value,sourceLang:language});
   assert.equal(captured.selectionStart,h.text.lastIndexOf(samples[language]));
   assert.equal(captured.text.slice(captured.selectionStart,captured.selectionEnd),samples[language]);
  }finally{h.close();}
 }
});

test('bounded context never drops a selected phrase at a surrogate boundary and overlong selection keeps its full text',()=>{
 for(const [word,prefix] of [['word','🚆'.repeat(900)],['a'.repeat(1499),'🚆'.repeat(900)],['ب'.repeat(1800),'intro ']]){
  const h=extract({word,prefix});try{
   assert.ok(h.value.context.length<=1500);assert.equal(h.value.text,word);
   const captured=capturedCircuitSource({...h.value,sourceLang:'en'});
   assert.equal(captured.text.slice(captured.selectionStart,captured.selectionEnd),word);
   if(h.value.context)assert.doesNotThrow(()=>encodeURIComponent(h.value.context));
  }finally{h.close();}
 }
});

test('ambiguous hand-edited context retains selection alone, while invalid explicit offsets fail clearly',()=>{
 const captured=capturedCircuitSource({text:'word',context:'word then word',sourceLang:'en'});
 assert.equal(captured.text,'word');assert.equal(captured.selectionStart,0);
 assert.throws(()=>capturedCircuitSource({text:'word',context:'word then word',sourceLang:'en',contextSelectionStart:2,contextSelectionEnd:6}),/no longer matches/);
 const exact=capturedCircuitSource({text:'word',context:'word then word',sourceLang:'en',contextSelectionStart:10,contextSelectionEnd:14});
 assert.equal(exact.selectionStart,10);
});

test('editable fields stay excluded from explicit DOM capture',()=>{
 const h=extract({editable:true});try{assert.match(h.value.error,/editable/);}finally{h.close();}
});

test('extension transport admits actual workspace, goal and source operations without becoming a generic proxy',async t=>{
 const old=globalThis.fetch;t.after(()=>globalThis.fetch=old);const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({ok:true});};
 const config={origin:'https://nabu.example',accountId:'11111111-1111-4111-8111-111111111111',token:'nabu_ext_'+'a'.repeat(43)};
 const routes=[['circuit/workspace','GET'],['circuit/workspace?tenantId=team-abc','GET'],['circuit/workspace','PUT'],['circuit/goal','POST'],
  ['circuit/sources/analysis','POST'],['circuit/sources/revise','POST'],['circuit/sources/bridge','POST'],['circuit/sources/exposure','POST']];
 for(const [path,method] of routes){assert.equal(allowsCircuitRequest(path,method),true);await requestServer(config,path,{method,...(method==='GET'?{}:{body:{requestId:'test-command-0001'}})});}
 assert.equal(calls.length,routes.length);assert.ok(calls.every(x=>x.options.headers['X-Nabu-Account']===config.accountId&&x.options.redirect==='error'));
 for(const [path,method] of [['circuit/workspace','POST'],['circuit/goal','GET'],['circuit/sources/analysis','GET'],['circuit/sources/download','POST'],
  ['circuit/workspace?tenantId=a&tenantId=b','GET'],['circuit/workspace?url=https://evil.example','GET'],['circuit/sources/bridge?url=https://evil.example','POST']])assert.equal(allowsCircuitRequest(path,method),false,path);
});

test('extension media CSP permits explicit secure playback without expanding page capture permissions',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../chrome-extension/manifest.json',import.meta.url),'utf8'));
 const csp=manifest.content_security_policy.extension_pages;
 assert.match(csp,/media-src 'self' blob: https: http:\/\/127\.0\.0\.1:\* http:\/\/localhost:\*;/);
 assert.match(csp,/script-src 'self';/);assert.ok(!manifest.content_scripts);
 assert.deepEqual(manifest.permissions,['activeTab','scripting','storage','sidePanel','contextMenus']);
});
