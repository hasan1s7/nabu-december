import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {serve} from './access.mjs';
import {canonical,revision,pin,verify} from '../chapter/edition.mjs';
import {indexChapter,evidence} from '../chapter/evidence.mjs';

const text=canonical('Sur le quai, voir A‑17.\r\nLa pluie tombe.\r\nB-17 · Une barque.\r\nA-17 · La hauteur de l’eau.');
const lang='fr',rev=await revision(text,lang),q=text.indexOf('quai'),anchor=pin(text,rev,q,q+4);
const index=indexChapter(text,rev,lang),result=evidence(index,anchor);
test('fresh chapter finds a distant matching identifier and excludes the near miss',()=>{
 assert.equal(result.status,'One matching source line');assert.deepEqual(result.candidates.map(r=>r.line),[4]);
 assert.equal(result.candidates[0].pin.quote,'A-17 · La hauteur de l’eau.');
});
test('two matching entries preserve ambiguity, repeated spelling supplies context only',async()=>{
 const s=text+'\nA-17 · Une mesure antérieure.',r=await revision(s,lang);
 assert.equal(evidence(indexChapter(s,r,lang),pin(s,r,q,q+4)).status,'Several possible source lines');
 const v='La grève longe la mer.\nLa grève arrête les trains.',vr=await revision(v,lang);
 const g=evidence(indexChapter(v,vr,lang),pin(v,vr,3,8));
 assert.equal(g.status,'Meaning unresolved');assert.equal(g.candidates[0].kind,'same spelling elsewhere');
});
test('footnotes and ordinary bracket labels stay distinct',async()=>{
 const s='Voir [^a].\n[a]: Premier\n[^a]: Second',r=await revision(s,'fr');
 assert.deepEqual(evidence(indexChapter(s,r,'fr'),pin(s,r,0,4)).candidates.map(x=>x.line),[3]);
});
test('Arabic occurrence, UTF-16 boundary and edition identity survive direction changes',async()=>{
 const s='📚 أعار سامر الكتاب [٣].\n[٣]: أخذته هدى.',r=await revision(s,'ar'),i=s.indexOf('الكتاب');
 assert.throws(()=>pin(s,r,1,2));const p=pin(s,r,i,i+6);
 assert.equal(evidence(indexChapter(s,r,'ar'),p).candidates[0].line,2);
 assert.notEqual(await revision(s,'fr'),r);assert.equal(verify(s,await revision(s+' ', 'ar'),p),false);
});
const members=['a@example.test','b@example.test'],base='https://preview.test';
function setup(){
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./drizzle/0000_chapter_notes.sql',import.meta.url),'utf8'));
 const DB={prepare(sql){const stmt=db.prepare(sql);return {bind(...args){return {first:()=>stmt.get(...args),run:()=>stmt.run(...args),all:()=>({results:stmt.all(...args)})};}};}};
 const env={DB,NABU_FOUNDER_EMAILS:members.join(','),NABU_COOKIE_KEY:'local-test-only',NABU_PREVIEW_PASSWORD:'local-test-only'};
 async function session(email){
  const headers={'oai-authenticated-user-id':email,'oai-authenticated-user-email':email};
  const call=(path,options={})=>serve(new Request(base+path,{...options,headers:{...headers,...options.headers}}),env,{},100);
  const page=await (await call('/chapter/index.html')).text(),m=page.match(/name="form_token" value="([^"]+)"/);
  if(m){const r=await call('/unlock',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({form_token:m[1],password:env.NABU_PREVIEW_PASSWORD,return_to:'/chapter/index.html'})});
   assert.equal(r.headers.get('Location'),'/chapter/index.html');headers.cookie=r.headers.get('Set-Cookie').split(';')[0];}
  return call;
 }
 return {session,env,db};
}
const make=()=>({id:crypto.randomUUID(),lang,text,title:'Le quai',note:'العلامة تحدد الموضع.',noteLang:'ar',anchor,support:result.candidates[0].pin});
const post=(data,headers={})=>({method:'POST',headers:{'content-type':'application/json','x-nabu-action':'share',...headers},body:JSON.stringify(data)});
test('two independent sessions reopen an immutable, attributed share in either direction',async()=>{
 const {session,db}=setup();const a=await session(members[0]),b=await session(members[1]),other=await session('c@example.test');
 const p=make(),path='/api/chapters';
 assert.equal((await (await b(path)).json()).rows.length,0);
 const writes=await Promise.all([a(path,post(p)),a(path,post(p))]);assert.deepEqual(writes.map(r=>r.status),[200,200]);
 assert.equal(db.prepare('select count(*) as n from chapter_notes').get().n,1);
 const refreshed=await session(members[1]),saved=await (await refreshed(path+'/'+p.id)).json();
 assert.equal(saved.sender,members[0]);assert.equal(saved.recipient,members[1]);assert.equal(saved.packet.anchor.quote,'quai');
 assert.equal(saved.packet.support.quote,result.candidates[0].pin.quote);assert.equal(saved.packet.note,p.note);
 assert.deepEqual((await (await b(path)).json()).rows.map(r=>r.id),[p.id]);
 assert.equal((await other(path+'/'+p.id)).status,403);
 assert.equal((await a(path,post({...p,note:'different'}))).status,409);
 assert.equal((await b(path,post(p))).status,409);
 const reply={...p,id:crypto.randomUUID(),note:'Je vois la marque.',noteLang:'fr'};
 assert.equal((await b(path,post(reply))).status,200);assert.equal((await (await a(path+'/'+reply.id)).json()).sender,members[1]);
 db.close();
});
test('unapproved writes, stale source with identical offsets, and invalid support leave shelf empty',async()=>{
 const {session,db}=setup(),a=await session(members[0]),p=make(),path='/api/chapters';
 for(const [options,status] of [[post({...p,text:text.replace('pluie','brume')}),400],[post({...p,support:{...p.support,quote:'Other'}}),400],
  [post(p,{'x-nabu-action':''}),403],[post(p,{'sec-fetch-site':'cross-site'}),403],[post({...p,note:' '}),400],[post({...p,text:'a'.repeat(90001)}),400]]){
  assert.equal((await a(path,options)).status,status);
 }
 assert.equal((await a(path+'/'+p.id)).status,404);assert.equal((await (await a(path)).json()).rows.length,0);db.close();
});
test('source deep link survives unlock and missing storage fails closed',async()=>{
 const {env,db}=setup(),me={'oai-authenticated-user-id':'A','oai-authenticated-user-email':members[0]};
 const target='/chapter/index.html?share='+crypto.randomUUID(),r=await serve(new Request(base+target,{headers:me}),env,{},100);
 const html=await r.text();assert.ok(html.includes('name="return_to" value="'+target+'"'));
 const form_token=html.match(/name="form_token" value="([^"]+)"/)[1];
 for(const [href,dest] of [[target,target],['https://elsewhere.invalid','/word-card/instructor.html?view=score']]){
  const unlocked=await serve(new Request(base+'/unlock',{method:'POST',headers:{...me,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({return_to:href,form_token,password:env.NABU_PREVIEW_PASSWORD})}),env,{},100);
  assert.equal(unlocked.headers.get('Location'),dest);
  const cookie=unlocked.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await serve(new Request(base+'/api/chapters',{headers:{...me,cookie}}),{...env,DB:null},{},101)).status,503);
 }
 assert.equal((await serve(new Request(base+'/api/chapters',{headers:me}),env,{},100)).status,401);db.close();
});

test('an explicit chapter share keeps app locator and account hints out of the saved note',async()=>{
 const {session,db}=setup(),author=await session(members[0]),recipient=await session(members[1]),packet=make();
 const sent={...packet,origin:{url:'https://example.test/thread/private-id',page:7},nativeAccount:'device-fixture',anchor:{...packet.anchor,sourceApp:'sender-fixture'}};
 assert.equal((await author('/api/chapters',post(sent))).status,200);
 const saved=await (await recipient('/api/chapters/'+packet.id)).json();
 assert.equal(saved.packet.text,packet.text);assert.equal(saved.packet.anchor.quote,packet.anchor.quote);
 assert.doesNotMatch(JSON.stringify(saved.packet),/private-id|device-fixture|sender-fixture/);
 db.close();
});
