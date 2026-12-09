import {canonical,revision,verify,languages} from '../chapter/edition.mjs';
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const validId=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
function bounded(s,n){return typeof s==='string'&&s.trim()&&s.length<=n;}
async function packetOf(data){
 const text=canonical(data.text),lang=data.lang;
 if(!validId(data.id)||!bounded(data.title,180)||!bounded(data.note,1500)||!languages.includes(data.noteLang))throw Error('Invalid note or title.');
 const rev=await revision(text,lang);
 const select=(p,max)=>{
  if(!verify(text,rev,p)||p.end-p.start>max)throw Error('The selected edition or quoted span does not match.');
  return {rev,start:p.start,end:p.end,unit:'utf16',quote:p.quote};
 };
 return {schema:'nabu.chapter-note/1',title:data.title.trim(),lang,rev,text,anchor:select(data.anchor,2048),
  support:data.support===null?null:select(data.support,90000),note:data.note.trim(),noteLang:data.noteLang};
}
async function readLimited(req){
 const reader=req.body?.getReader();if(!reader)throw Error('Empty body');let size=0;const chunks=[];
 for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>1200000){await reader.cancel();throw Error('Chapter too large.');}chunks.push(value);}
 return JSON.parse(await new Blob(chunks).text());
}
export async function chapters(req,env,email){
 const url=new URL(req.url),db=env.DB,people=[...new Set(env.NABU_FOUNDER_EMAILS.split(',').map(x=>x.trim().toLowerCase()))];
 if(people.length!==2||!people.includes(email))return json({error:'Founder pair unavailable.'},403);
 const recipient=people.find(x=>x!==email);
 if(!db)return json({error:'The shared shelf is unavailable. Your draft is still here.'},503);
 const path=url.pathname;
 if(path==='/api/chapters'&&req.method==='GET'){
  const cursor=url.searchParams.get('before');let time=Number.MAX_SAFE_INTEGER,id='';
  if(cursor){const parts=cursor.split('/');time=Number(parts[0]);id=parts[1];if(!Number.isSafeInteger(time)||!validId(id))return json({error:'Invalid cursor.'},400);}
  const result=await db.prepare('SELECT id,title,sender,recipient,created FROM chapter_notes WHERE (sender=? OR recipient=?) AND (created<? OR (created=? AND id<?)) ORDER BY created DESC,id DESC LIMIT 31').bind(email,email,time,time,id).all();
  const rows=result.results.slice(0,30),last=rows.at(-1);
  return json({me:email,partner:recipient,rows,next:result.results.length>30?last.created+'/'+last.id:null});
 }
 if(path==='/api/chapters'&&req.method==='POST'){
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||req.headers.get('x-nabu-action')!=='share'||req.headers.get('sec-fetch-site')==='cross-site')return json({error:'Use the share control in the reader.'},403);
  let data,packet;try{data=await readLimited(req);packet=await packetOf(data);}catch{return json({error:'Invalid chapter, note, or source pin. Reopen the intended occurrence.'},400);}
  const serialized=JSON.stringify(packet);
  await db.prepare('INSERT INTO chapter_notes(id,sender,recipient,title,packet,created) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(data.id,email,recipient,packet.title,serialized,Date.now()).run();
  const existing=await db.prepare('SELECT packet FROM chapter_notes WHERE id=? AND sender=? AND recipient=?').bind(data.id,email,recipient).first();
  if(existing?.packet!==serialized)return json({error:'This request ID already belongs to another share.'},409);
  return json({id:data.id,recipient,rev:packet.rev});
 }
 const key=path.slice('/api/chapters/'.length);
 if(path.startsWith('/api/chapters/')&&validId(key)&&req.method==='GET'){
  const row=await db.prepare('SELECT id,packet,sender,recipient,created FROM chapter_notes WHERE id=? AND (sender=? OR recipient=?)').bind(key,email,email).first();
  if(!row)return json({error:'This shared edition is unavailable.'},404);
  return json({...row,packet:JSON.parse(row.packet)});
 }
 return json({error:'Unknown chapter request.'},404);
}
