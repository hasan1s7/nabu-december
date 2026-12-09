// Loopback-only browser acceptance for the packaged Worker. No test endpoint is packaged with the app.
// node chapter-browser.mjs /tmp/nabu-chapter-worker.mjs /path/to/browser
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
const {default:worker}=await import(pathToFileURL(resolve(process.argv[2])));
const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./drizzle/0000_chapter_notes.sql',import.meta.url),'utf8'));
const people=['founder-a@example.test','founder-b@example.test'];
const env={NABU_COOKIE_KEY:'browser-fixture-key',NABU_PREVIEW_PASSWORD:'browser-fixture-password',NABU_FOUNDER_EMAILS:people.join(','),
 DB:{prepare(sql){const stmt=db.prepare(sql);return {bind(...args){return {run:()=>stmt.run(...args),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})};}};}}};
const jar=[];
for(const email of people){
 const h={'oai-authenticated-user-id':email,'oai-authenticated-user-email':email};
 const page=await worker.fetch(new Request('https://localhost/',{headers:h}),env);
 const form_token=(await page.text()).match(/name="form_token" value="([^"]+)"/)[1];
 const unlocked=await worker.fetch(new Request('https://localhost/unlock',{method:'POST',headers:{...h,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({form_token,password:env.NABU_PREVIEW_PASSWORD})}),env);
 jar.push({...h,cookie:unlocked.headers.get('Set-Cookie').split(';')[0]});
}
function pdf(){
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 750] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 const stream='BT /F1 12 Tf 50 680 Td (La marque A-17.) Tj 0 -25 Td (A-17 : la rive.) Tj ET';
 objs.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 let out='%PDF-1.4\n';const offsets=[0];
 objs.forEach((s,i)=>{offsets.push(out.length);out+=(i+1)+' 0 obj\n'+s+'\nendobj\n';});
 const x=out.length;out+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
 return out+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF';
}
async function scenario(){
 const frame=document.querySelector('iframe'),doc=()=>frame.contentDocument,field=id=>doc()?.getElementById(id);
 const check=(v,msg)=>{if(!v)throw Error(msg);};
 async function until(fn,msg){for(let i=0;i<250;i++){if(fn())return;await new Promise(r=>setTimeout(r,40));}throw Error(msg+' / '+field('notice')?.textContent);}
 async function load(url){await new Promise(resolve=>{frame.onload=resolve;frame.src=url;});await until(()=>field('notes')?.textContent&&!doc().querySelector('main').inert,'shelf open');}
 try{
  await load('/chapter/index.html');
  const file=new frame.contentWindow.File([await (await fetch('/__pdf')).blob()],'Marque.pdf',{type:'application/pdf'});
  const dt=new frame.contentWindow.DataTransfer();dt.items.add(file);field('file').files=dt.files;field('file').dispatchEvent(new Event('change'));
  await until(()=>field('text').value.includes('la rive.'),'PDF extraction');
  check(field('text').value.trim().split(/\n+/).length===2,'PDF lines merged');
  field('language').value='fr';field('import').requestSubmit();
  await until(()=>field('passage')?.querySelector('button')&&!doc().querySelector('main').inert,'chapter render');
  [...field('passage').querySelectorAll('button')].find(b=>b.textContent==='marque').click();
  check(field('status').textContent==='One matching source line','PDF reference resolution');
  field('candidates').querySelector('button').click();field('note').value='العلامة عند النهر.';field('note-language').value='ar';field('compose').requestSubmit();
  await until(()=>!field('received').hidden&&!doc().querySelector('main').inert,'share receipt');
  const link=frame.contentWindow.location.pathname+frame.contentWindow.location.search;
  check(link.includes('?share='),'missing permalink');
  await fetch('/__switch',{method:'POST'});await load('/chapter/index.html');
  check(field('notes').textContent.includes('From founder-a@example.test'),'recipient shelf');
  field('notes').querySelector('button').click();
  await until(()=>!field('received').hidden&&!doc().querySelector('main').inert,'recipient open');
  check(field('observation').textContent==='العلامة عند النهر.','wrong note');
  check(field('observation').lang==='ar','wrong note language');
  field('to-support').click();check(field('passage').querySelector('[aria-current=true]').closest('p').dataset.line==='2','wrong support');
  await load(link);
  check(field('passage').querySelector('[aria-current=true]').textContent==='marque','wrong marked word after reload');
  await fetch('/__done',{method:'POST',body:JSON.stringify({ok:true,pdf:'two original lines',recipient:true,permalink:true})});
 }catch(e){await fetch('/__done',{method:'POST',body:JSON.stringify({ok:false,error:e.message})});}
}
let who=0,done;
const result=new Promise(r=>{done=r;});
const server=createServer(async(req,res)=>{
 try{
  const body=[];for await(const part of req)body.push(part);
  if(req.url==='/__run'){res.setHeader('content-type','text/html; charset=utf-8');return res.end('<meta charset=utf-8><iframe></iframe><script>('+scenario.toString()+')()</script>');}
  if(req.url==='/__switch'){who=1;return res.end();}
  if(req.url==='/__pdf'){res.setHeader('content-type','application/pdf');return res.end(pdf());}
  if(req.url==='/__done'){res.end();done(JSON.parse(Buffer.concat(body)));return;}
  const r=await worker.fetch(new Request('http://127.0.0.1'+req.url,{method:req.method,headers:{...req.headers,...jar[who]},body:body.length?Buffer.concat(body):undefined}),env);
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch(e){res.writeHead(500);res.end();done({ok:false,error:e.message});}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/__run',browser=spawn(process.argv[3],[url],{stdio:'ignore'});
const timeout=setTimeout(()=>done({ok:false,error:'browser timeout'}),60000);
try{const outcome=await result;console.log(JSON.stringify(outcome));if(!outcome.ok)process.exitCode=1;}
finally{clearTimeout(timeout);browser.kill();server.closeAllConnections();server.close();db.close();}
