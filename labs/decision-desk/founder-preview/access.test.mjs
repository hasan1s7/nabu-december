import test from 'node:test';
import assert from 'node:assert/strict';
import {serve} from './access.mjs';
const env={NABU_COOKIE_KEY:'unit-test-key-only',NABU_PREVIEW_PASSWORD:'test-only',NABU_FOUNDER_EMAILS:'a@example.test,b@example.test'};
const assets={'/app.mjs':['text/javascript','private fixture']},root='https://test.example';
function req(path,headers={},other={}){return new Request(root+path,{...other,headers});}
const owner={'oai-authenticated-user-id':'A','oai-authenticated-user-email':'a@example.test'};
const second={'oai-authenticated-user-id':'B','oai-authenticated-user-email':'b@example.test'};
test('authentication gates every source asset before and after unlock',async()=>{
 assert.equal((await serve(req('/app.mjs'),env,assets)).status,401);
 assert.equal((await serve(req('/app.mjs',{...owner,'oai-authenticated-user-email':'stranger@example.test'}),env,assets)).status,403);
 assert.match(await (await serve(req('/app.mjs',owner),env,assets)).text(),/Shared password/);
 for(const who of [owner,second]){
  const token=await tokenFor(who);
  const form=(pw,origin=root)=>post(who,token,{origin},pw);
  assert.equal((await serve(form('bad'),env,assets,100)).status,403);
  const unlocked=await serve(form('test-only'),env,assets,100);
  assert.equal(unlocked.status,303);
  const cookie=unlocked.headers.get('Set-Cookie').split(';')[0];
  assert.equal(await (await serve(req('/app.mjs',{...who,cookie}),env,assets,101)).text(),'private fixture');
  assert.match(await (await serve(req('/app.mjs',{...(who===owner?second:owner),cookie}),env,assets,101)).text(),/Shared password/);
  assert.match(await (await serve(req('/app.mjs',{...who,cookie}),env,assets,20000)).text(),/Shared password/);
 }
});

async function tokenFor(who,now=100){
 const page=await (await serve(req('/',who),env,assets,now)).text();
 return page.match(/name="form_token" value="([^"]+)"/)[1];
}
function post(who,token,headers={},password='test-only'){
 return new Request('https://internal.test/unlock',{method:'POST',
  headers:{...who,'content-type':'application/x-www-form-urlencoded',...headers},
  body:new URLSearchParams({password,form_token:token})});
}
test('actual form allows a public origin, opaque origin or missing origin through an internal routing host',async()=>{
 for(const headers of [{origin:'https://public.test'},{origin:'null'},{}]){
  const form=await tokenFor(owner);
  assert.equal((await serve(post(owner,form,headers),env,assets,101)).status,303);
 }
});
test('only a fresh signed form issued to this founder unlocks the preview',async()=>{
 const token=await tokenFor(owner);
 for(const [who,value,now,headers] of [[second,token,101,{}],[owner,'',101,{}],[owner,token,701,{}],
  [owner,token.replace(/.$/,(x)=>x==='1'?'0':'1'),101,{}],[owner,token,101,{'sec-fetch-site':'cross-site'}]]){
  const result=await serve(post(who,value,headers),env,assets,now);
  assert.equal(result.status,403);assert.equal(result.headers.get('set-cookie'),null);
 }
});

test('the example link preserves the exact scene and explanation language through unlock',async()=>{
 const path='/word-card/instructor.html?view=score&scene=ar-hillside&help=es';
 const html=await (await serve(req(path,owner),env,assets,100)).text();
 assert.ok(html.includes('name="return_to" value="'+path+'"'));
 const token=html.match(/name="form_token" value="([^"]+)"/)[1];
 const response=await serve(req('/unlock',{...owner,'content-type':'application/x-www-form-urlencoded'},
  {method:'POST',body:new URLSearchParams({password:'test-only',form_token:token,return_to:path})}),env,assets,101);
 assert.equal(response.status,303);assert.equal(response.headers.get('location'),path);
});

test('signed-in preview serves encoded media with byte ranges', async () => {
  const media = {'/clip.mp3':['audio/mpeg', btoa('ABCD'), 'base64']};
  const token = await tokenFor(owner);
  const grant = await serve(post(owner, token, {}), env, media, 100);
  const headers = {...owner, cookie:grant.headers.get('set-cookie').split(';')[0]};
  const play = (more, method='GET') => serve(req('/clip.mp3', {...headers, ...more}, {method}), env, media, 101);
  assert.equal(await (await play({})).text(), 'ABCD');
  const probe = await play({Range:'bytes=0-1'});
  assert.equal(probe.status, 206);
  assert.equal(probe.headers.get('Content-Range'), 'bytes 0-1/4');
  assert.equal(await probe.text(), 'AB');
  assert.equal(await (await play({Range:'bytes=-1'})).text(), 'D');
  assert.equal((await play({Range:'bytes=4-'})).status, 416);
  assert.equal((await play({}, 'HEAD')).headers.get('Content-Length'), '4');
});
