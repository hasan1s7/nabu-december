import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {LANGUAGES} from '../public/nabu-core.js';
import {parseTextImport,decodeTextUpload,intakeDraft,textareaText,sourceOffsetFromTextarea,validateSourceImport} from '../public/nabu-source-intake.js';
import {analyzeSourceText,scriptOf,positionAnchor,positionAnchorCurrent,contextFor,contextCurrent,mergeCanonical,termKey} from '../public/lexa-core.js';
import {samples} from './lexa-fixture.mjs';

const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(canonical):Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]))):x;
const cases=[];
for(const [code] of LANGUAGES){
  const payload='  '+(code==='zh-CN'?'我讀書，我讀書。':samples[code])+' 😀 e\u0301  ';
  for(const format of ['txt','srt','vtt'])cases.push({code,fileName:code+'.'+format,raw:format==='txt'?'\ufeff'+payload+'\r\n':(format==='vtt'?'\ufeffWEBVTT\r\n\r\n':'\ufeff')+'1\r\n00:00:01.000 --> 00:00:02.500\r\n'+payload+'\r\n\r\n2\r\n00:00:03.000 --> 00:00:04.000\r\n'+payload+'\r\n'});
}
test('all registry languages have exact TXT/SRT/VTT originals and Python/browser parser parity',()=>{
  assert.deepEqual(new Set(cases.map(c=>c.code)),new Set(LANGUAGES.map(([code])=>code)));
  const extras=[{fileName:'bom.srt',raw:'\ufeff00:00.000 --> 00:01.000\nOnly cue'},{fileName:'long.vtt',raw:'WEBVTT '+'x'.repeat(25000)+'\n\n00:00.000 --> 00:01.000\nword'}],input=[...cases,...extras];
  const server=spawnSync(process.env.NABU_TEST_PYTHON||'python3',['-c','import json,sys\nfrom lexa_contracts import parse_text_import\nprint(json.dumps([parse_text_import(x["raw"],x["fileName"]) for x in json.load(sys.stdin)],ensure_ascii=False))'],{input:JSON.stringify(input),encoding:'utf8',maxBuffer:2*1024*1024});
  assert.equal(server.status,0,server.stderr);const expected=JSON.parse(server.stdout);
  input.forEach((c,i)=>{
    const parsed=parseTextImport(c.raw,c.fileName);assert.deepEqual(parsed,expected[i]);assert.equal(parsed.sourceImport.rawText,c.raw);
    assert.equal(decodeTextUpload(new TextEncoder().encode(c.raw)),c.raw);
    for(const cue of parsed.sourceImport.cues)assert.equal(c.raw.slice(cue.sourceStart,cue.sourceEnd),parsed.text.slice(cue.start,cue.end));
    validateSourceImport(parsed.text,parsed.sourceImport,parsed.segments);
    assert.deepEqual(intakeDraft(parsed,textareaText(parsed.text)),parsed);
  });
});
test('invalid bytes, unsupported formats, malformed headers and over-limit cues never become truncated passages',()=>{
  assert.throws(()=>decodeTextUpload(new Uint8Array([0xc0,0xaf])),/UTF-8/);
  assert.throws(()=>parseTextImport('x'.repeat(20001),'large.txt'),/20,000/);
  assert.throws(()=>parseTextImport('WEBVTT\n00:00.000 --> 00:01.000\nFirst\n\n00:02.000 --> 00:03.000\nSecond','bad.vtt'),/blank line/);
  assert.throws(()=>parseTextImport('00:99:00,000 --> 01:40:00,000\nWrong','bad.srt'),/timestamps/);
  assert.throws(()=>parseTextImport('words','file.pdf'),/formats/);
  assert.throws(()=>parseTextImport('words\ud800','file.txt'),/UTF-8/);
  assert.throws(()=>parseTextImport('\ufeff','empty-bom.txt'),/paste/);
  assert.throws(()=>parseTextImport(Array.from({length:81},(_,i)=>`${i}\n00:00.000 --> 00:01.000\nword`).join('\n\n'),'many.srt'),/80 cues/);
});
test('textarea normalization maps exact CRLF positions; edited drafts retain originals without active old timing',()=>{
  const parsed=parseTextImport('\ufeff  first\r\n😀 second\rthird','text.txt'),shown=textareaText(parsed.text),at=shown.indexOf('second');
  const exact=sourceOffsetFromTextarea(parsed.text,at);assert.equal(parsed.text.slice(exact,exact+6),'second');
  const timed=parseTextImport('00:00.000 --> 00:01.000\nold','one.srt'),edited=intakeDraft(timed,'corrected');
  assert.equal(edited.sourceImport.rawText,timed.sourceImport.rawText);assert.equal(edited.sourceImport.textStatus,'edited');assert.equal(edited.segments,null);
  validateSourceImport(edited.text,edited.sourceImport,edited.segments);
  const retimed={...timed.sourceImport,timingStatus:'edited'},segments=timed.segments.map(s=>({...s,startSeconds:3,endSeconds:4}));
  validateSourceImport(timed.text,retimed,segments);
  assert.throws(()=>validateSourceImport(timed.text,retimed,segments.map(s=>({...s,end:s.end-1}))),/ranges/);
});
for(const [code,name] of LANGUAGES)test(`exact occurrences and source-bound position context: ${code}`,()=>{
  const source={id:'document',language:name,text:'😀 '+samples[code]+'\r\n'+samples[code],variety:code==='zh-CN'?'Traditional script':'Learner declaration'};
  const analysis=analyzeSourceText(source.text,scriptOf(name,source.text),name);
  for(const term of analysis.terms)for(const occurrence of term.occurrences)assert.equal(source.text.slice(occurrence.start,occurrence.end),occurrence.text);
  assert.ok(analysis.terms.some(t=>t.occurrences.length>=2));
  const anchor=positionAnchor(source);assert.equal(positionAnchorCurrent(anchor,clone(source)),true);
  const context={text:source.text,language:source.language,variety:source.variety,sourceUrl:null,sourceImport:null,segments:null,media:null};
  assert.equal(anchor.contextHash,createHash('sha256').update(JSON.stringify(canonical(context))).digest('hex'));
  assert.equal(positionAnchorCurrent(anchor,{...source,text:source.text+' '}),false);
  assert.equal(positionAnchorCurrent(anchor,{...source,variety:source.variety+' changed'}),false);
  assert.equal(positionAnchorCurrent(anchor,{...source,sourceImport:parseTextImport('Original','source.txt').sourceImport}),false);
  const ctx=contextFor(source,'en',{start:3,end:5});assert.equal(contextCurrent(ctx,clone(source),'en'),true);assert.equal(contextCurrent(ctx,{...source,media:{kind:'audio',url:'https://example.invalid/audio'}},'en'),false);
});
test('Turkish case grouping preserves distinct dotted/dotless letters and every raw occurrence',()=>{
  assert.equal(termKey('I','latin','Turkish'),'ı');assert.equal(termKey('İ','latin','Turkish'),'i');
  const analysis=analyzeSourceText('I İ ı i','latin','Turkish');assert.deepEqual([...analysis.byKey.keys()].sort(),['i','ı']);
  assert.deepEqual(analysis.byKey.get('ı').occurrences.map(x=>x.text),['I','ı']);assert.deepEqual(analysis.byKey.get('i').occurrences.map(x=>x.text),['İ','i']);
});
test('position receipt cannot erase a newer local selection and source correction clears an unchanged old one',()=>{
  const doc={id:'one',language:'English',text:'read read'},old={start:0,end:4},sent={v:3,texts:[doc],positions:{one:old}};
  const remote={...clone(sent),positions:{},texts:[{...doc,_nabu:{correction:{historicalDataPreserved:true,activePositionReset:true}}}]};
  assert.deepEqual(mergeCanonical(clone(sent),sent,remote).positions,{});
  const newer={...clone(sent),positions:{one:{start:5,end:9,sourceAnchor:positionAnchor(doc)}}};
  assert.deepEqual(mergeCanonical(newer,sent,remote).positions,newer.positions);
  const server={...doc,_nabu:{documentId:'server-document',sourceHash:'hash',sourceRef:{contentId:'source',version:1,language:'en'}}},anchor=positionAnchor(server);
  assert.equal(positionAnchorCurrent(anchor,{...server,_nabu:{...server._nabu,sourceRef:{...server._nabu.sourceRef,version:2}}}),false);
});
