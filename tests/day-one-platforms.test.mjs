import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTransport,nativeAPIPath} from '../mobile/transport.mjs';
import {mobileAssetPaths,copyMobileAssets,verifyMobileAssets} from '../tools/mobile_assets.mjs';
import {parseDoctorOptions,inspectMobile} from '../tools/mobile_doctor.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

test('Native queries retain account-scoped continuation and encoded source data without rewriting',async()=>{
 let sent;const transport=createTransport('https://nabu.example',async request=>{sent=request;return {status:200,data:{items:[]},headers:{}};});
 await transport('/api/circuit/sources?cursor=source_12&language=zh-CN&title=%E6%98%8E%E5%A4%A9',
  {headers:{'X-Nabu-Account':'learner-a','X-CSRF-Token':'csrf'}});
 assert.equal(sent.url,'https://nabu.example/api/circuit/sources?cursor=source_12&language=zh-CN&title=%E6%98%8E%E5%A4%A9');
 assert.equal(sent.headers['x-nabu-account'],'learner-a');assert.equal(sent.headers.Origin,'https://nabu.example');
 assert.equal(sent.disableRedirects,true);
});

test('Native query support does not admit path traversal, control injection, duplicate keys or malformed escapes',()=>{
 for(const value of ['/api/../session','/api/%2e%2e/session','/api/circuit?cursor=%','/api/circuit?cursor=%00',
  '/api/circuit?cursor=%0d%0a','/api/circuit?cursor=x#fragment','/api/circuit?cursor=a&cursor=b',
  '/api/circuit?=a','/api/circuit?cursor=a?b','/api/circuit?cursor=a=b','/api/circuit?cursor=a&&x=b',
  '/api/circuit?cursor=a\\b','//evil.example/api/session'])assert.throws(()=>nativeAPIPath(value),/Invalid/);
});

test('Native packaging includes current examples, clipart and future public language media and catches stale files',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'nabu-assets-'));
 try{
  fs.cpSync(path.join(root,'public'),path.join(temp,'public'),{recursive:true});
  const extra=path.join(temp,'public','language-media','zh-CN');fs.mkdirSync(extra,{recursive:true});
  fs.writeFileSync(path.join(extra,'example.ogg'),'authored audio fixture');
  const assets=copyMobileAssets(temp);
  for(const name of ['moment-media/bend.webp','moment-media/doorway.webp','clipart/book.svg','language-media/zh-CN/example.ogg'])assert.ok(assets[name],name);
  assert.equal(Object.keys(assets).length,mobileAssetPaths(temp).length);
  assert.equal(verifyMobileAssets(temp).ok,true);
  fs.writeFileSync(path.join(temp,'mobile/www/moment-media/bend.webp'),'stale');
  fs.rmSync(path.join(temp,'mobile/www/clipart/book.svg'));
  const result=verifyMobileAssets(temp);assert.equal(result.ok,false);
  assert.deepEqual(result.changed,['moment-media/bend.webp']);assert.deepEqual(result.missing,['clipart/book.svg']);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('Android doctor never makes Xcode a prerequisite and does require a Java compiler',()=>{
 const commands=[];
 const result=inspectMobile({root,platform:'android',offline:true,host:'linux',env:{},resolve:()=>true,
  run:(name)=>{commands.push(name);return {status:name==='java'?0:1};}});
 assert.deepEqual(commands,['java','javac']);
 assert.equal(result.checks.some(c=>c.id==='xcode'||c.id==='macos'||c.id==='ios-project'),false);
 assert.equal(result.checks.find(c=>c.id==='javac').ok,false);
 assert.equal(result.ready,false);
});

test('iOS doctor requires supported Xcode and does not require Android tooling',()=>{
 const commands=[];const result=inspectMobile({root,platform:'ios',offline:true,host:'darwin',env:{},resolve:()=>true,
  run:(name)=>{commands.push(name);return {status:0,stdout:'Xcode 25.0\n'};}});
 assert.deepEqual(commands,['xcodebuild']);assert.equal(result.checks.find(c=>c.id==='xcode').ok,false);
 assert.equal(result.checks.some(c=>c.id==='android-sdk'||c.id==='javac'),false);
});

test('Doctor recognizes installed native platform packages without JavaScript entry points',()=>{
 const result=inspectMobile({root,platform:'all',offline:true,env:{},host:'linux',run:()=>({status:1})});
 assert.equal(result.checks.find(c=>c.id==='package:@capacitor/android').ok,true);
 assert.equal(result.checks.find(c=>c.id==='package:@capacitor/ios').ok,true);
});

test('Doctor refuses ambiguous target flags and marks missing account configuration unless offline is explicit',()=>{
 assert.deepEqual(parseDoctorOptions(['--platform','android','--offline','--json']),{platform:'android',offline:true,json:true});
 for(const args of [['--platform'],['--platform','windows'],['--unknown']])assert.throws(()=>parseDoctorOptions(args));
 const base={root,platform:'android',host:'linux',env:{},resolve:()=>true,run:()=>({status:1})};
 assert.equal(inspectMobile(base).checks.find(c=>c.id==='backend').ok,false);
 assert.equal(inspectMobile({...base,offline:true}).checks.find(c=>c.id==='backend').ok,true);
});
