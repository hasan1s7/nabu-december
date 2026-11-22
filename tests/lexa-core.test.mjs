import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {LANGUAGES} from '../public/nabu-core.js';
import * as core from '../public/lexa-core.js';

const samples={en:'I read and I understand.',ar:'أقرأُ وأفهمُ النصَّ.', 'zh-CN':'我阅读，也理解这个故事。',fr:"Je comprends et j’aime ce texte.",ru:'Я читаю и понимаю этот текст.',es:'Leo y entiendo este texto.',de:'Ich lese und verstehe diesen Text.',it:'Leggo e capisco questo testo.',ja:'私はこの文章を読んで理解します。',ko:'저는 이 글을 읽고 이해합니다.',pt:'Leio e compreendo este texto.',tr:'İYİ bir metni okuyor ve anlıyorum.'};
test('recovered source exactly reconstructs the supplied page and external assets are current',()=>{
  const source=readFileSync(new URL('../lexa/reference/index.html',import.meta.url));
  assert.equal(createHash('sha256').update(source).digest('hex'),'e482b07f6ba3bcf2755a5d18b83a42333d95ab37193a1e7bd6b38960e66f3316');
  execFileSync('python',['tools/build_lexa.py','--check'],{cwd:new URL('..',import.meta.url)});
  const html=readFileSync(new URL('../public/lexa.html',import.meta.url),'utf8');
  assert.match(html,/<script defer src="\/lexa.js\?v=[a-f0-9]{12}"><\/script>/);assert.doesNotMatch(html,/<script>(?!<\/script>)/);
  assert.doesNotMatch(readFileSync(new URL('../public/lexa.js',import.meta.url),'utf8'),/claude\.use|sampleFn\(|claude-sonnet-5-5/);
});
test('declared language mapping follows the complete authoritative registry',()=>{
  assert.deepEqual(Object.keys(samples).sort(),LANGUAGES.map(x=>x[0]).sort());
  for(const [code,name] of LANGUAGES){assert.equal(core.languageCode(name),code);assert.equal(core.languageCode(code.toUpperCase()),code);}
  assert.equal(core.languageCode('Simplified Chinese'),'zh-CN');assert.equal(core.languageCode('Other'),null);assert.equal(core.languageCode('latin'),null);
});
for(const [code,name] of LANGUAGES)test(`exact source and usable occurrence flow: ${code}`,()=>{
  const raw='  '+samples[code]+'\r\n😀 '+samples[code]+'\n';
  const a=core.analyzeSourceText(raw,core.scriptOf(name,raw),name);assert.ok(a.terms.length>1);assert.ok(a.total>a.terms.length);
  const positions=a.terms.flatMap(t=>t.occurrences);assert.equal(new Set(positions.map(x=>x.id)).size,positions.length);
  for(const p of positions){assert.equal(raw.slice(p.start,p.end),p.text);assert.ok(core.validSpan(raw,p.start,p.end));}
  const first=a.terms[0],marks={status:{[first.key]:2}};const coverage=core.markCoverage(marks,a);
  assert.equal(coverage.known,first.count);assert.equal(coverage.assessmentEvidenceCreated,false);
});
test('repeated words, Arabic marks, Turkish case and decomposed accents retain occurrence identity',()=>{
  const raw='e\u0301lan 😀\r\n e\u0301lan';const a=core.analyzeSourceText(raw,'latin','French');
  assert.deepEqual(a.terms[0].occurrences.map(x=>[x.start,x.end]),[[0,5],[11,16]]);
  assert.equal(core.termKey('İYİ','latin','Turkish'),'iyi');assert.equal(core.termKey('كِتاب','ar','Arabic'),'كتاب');
  assert.equal(core.termKey('constructor','latin','English'),'term:constructor');assert.equal(core.validSpan('a😀b',1,2),false);
});
test('imports preserve exact banks, orphans and manual marks and reject unsupported/unsafe snapshots',()=>{
  const snapshot={v:3,texts:[{id:'a',text:'x\r\nx',gloss:{x:{v:10,m:'x'}},status:{orphan:2},gl:{de:{old:{v:10,m:'alt'}}},ll:{en:{}},qa:{same:[{q:'q',a:'a'}]}}],positions:{a:{start:0,end:1}}};
  assert.deepEqual(core.inspectSnapshot(snapshot),snapshot);assert.throws(()=>core.inspectSnapshot({...snapshot,v:4}));assert.throws(()=>core.inspectSnapshot('{"v":3,"texts":[],"__proto__":{}}'));
});
test('result IDs control binding even when provider order changes; missing or duplicate IDs abstain',()=>{
  const items=[{id:'a'},{id:'b'}];assert.deepEqual([...core.responseItems({items:[{id:'b',card:'second'},{id:'a',card:'first'}]},items,'card')],[['b','second'],['a','first']]);
  assert.throws(()=>core.responseItems({items:[{id:'a',card:'x'},{id:'a',card:'y'}]},items,'card'));assert.throws(()=>core.responseItems({items:[{id:'c',card:'x'},{id:'b',card:'y'}]},items,'card'));
});
test('source and output context fences reject unrelated results while manual mark revisions do not invalidate exact source',()=>{
  const T={id:'a',language:'French',text:'Je comprends',_nabu:{documentId:'doc',revision:1,sourceHash:'hash'}};
  const ctx=core.contextFor(T,'en',{start:0,end:2});assert.equal(core.contextCurrent(ctx,{...T,_nabu:{...T._nabu,revision:2}},'en'),true);
  assert.equal(core.contextCurrent(ctx,{...T,text:'Je lis'},'en'),false);assert.equal(core.contextCurrent(ctx,T,'de'),false);assert.equal(core.contextCurrent(ctx,{...T,id:'b'},'en'),false);
});
test('server canonical clears corrected caches without discarding edits queued after the sent snapshot',()=>{
  const sent={v:3,texts:[{id:'a',text:'new',status:{old:2},notes:{x:'old'}}]};const local=structuredClone(sent);local.texts[0].notes.x='later';
  const remote={v:3,texts:[{id:'a',text:'new',status:{},notes:{},_nabu:{revision:2}}]};const merged=core.mergeCanonical(local,sent,remote);
  assert.deepEqual(merged.texts[0].status,{});assert.equal(merged.texts[0].notes.x,'later');assert.equal(merged.texts[0]._nabu.revision,2);
});
test('source context includes immutable identity, declared variety and locator even with identical raw text',()=>{
  const T={id:'a',language:'Arabic',text:'نص',variety:'Modern Standard Arabic',audio:'https://example.org/one',_nabu:{documentId:'d',sourceHash:'same-text',sourceRef:{contentId:'first',version:1,language:'ar'}}};
  const ctx=core.contextFor(T,'en',{start:0,end:2});assert.equal(core.contextCurrent(ctx,{...T,variety:'Egyptian Arabic'},'en'),false);assert.equal(core.contextCurrent(ctx,{...T,audio:'https://example.org/two'},'en'),false);assert.equal(core.contextCurrent(ctx,{...T,_nabu:{...T._nabu,sourceRef:{...T._nabu.sourceRef,contentId:'second'}}},'en'),false);
});
test('source locators reject credentials, whitespace, malformed ports and executable schemes',()=>{
  for(const url of ['javascript:alert(1)//youtube.com/watch?v=abcdefghijk','https://user:secret@example.org/a','https://example.org:99999/a','https://exa mple.org','https://example.org/\nq'])assert.equal(core.safeSourceUrl(url),false,url);
  assert.equal(core.safeSourceUrl('https://example.org/a?q=x#part'),true);assert.equal(core.safeSourceUrl('http://localhost:8099/a'),true);
});
test('source bounds reject lone surrogates and oversized raw text without normalizing valid Unicode',()=>{
  assert.throws(()=>core.inspectSnapshot({v:3,texts:[{id:'a',text:'\ud800'}]}));assert.throws(()=>core.inspectSnapshot({v:3,texts:[{id:'a',text:'x'.repeat(20001)}]}));assert.equal(core.inspectSnapshot({v:3,texts:[{id:'a',text:'e\u0301 😀\r\n'}]}).texts[0].text,'e\u0301 😀\r\n');
});
