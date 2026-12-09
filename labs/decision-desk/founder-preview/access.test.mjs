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
  const form=(pw,origin=root)=>req('/unlock',{...who,origin,'content-type':'application/x-www-form-urlencoded'},{method:'POST',body:'password='+pw});
  assert.equal((await serve(form('bad'),env,assets)).status,403);
  assert.equal((await serve(form('test-only','https://elsewhere.example'),env,assets)).status,403);
  const unlocked=await serve(form('test-only'),env,assets,100);
  assert.equal(unlocked.status,303);
  const cookie=unlocked.headers.get('Set-Cookie').split(';')[0];
  assert.equal(await (await serve(req('/app.mjs',{...who,cookie}),env,assets,101)).text(),'private fixture');
  assert.match(await (await serve(req('/app.mjs',{...(who===owner?second:owner),cookie}),env,assets,101)).text(),/Shared password/);
  assert.match(await (await serve(req('/app.mjs',{...who,cookie}),env,assets,20000)).text(),/Shared password/);
 }
});
