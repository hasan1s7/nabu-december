import {chapters} from './chapter-api.mjs';
// Sites authenticates the visitor first. This second gate protects every preview asset.
const enc=new TextEncoder(),ttl=4*60*60;
const secure={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
function response(body,status,type='text/plain; charset=utf-8',headers={}){
 return new Response(body,{status,headers:{...secure,'Content-Type':type,...headers}});
}
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
async function keyFor(secret){return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function signed(env,id,expiry){const k=await keyFor(env.NABU_COOKIE_KEY);
 return hex(await crypto.subtle.sign('HMAC',k,enc.encode(JSON.stringify([id,expiry]))));}
async function valid(req,env,id,now){
 const m=(req.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-nabu-founder=(\d{1,12})\.([a-f0-9]{64})(?:;|$)/);
 if(!m||Number(m[1])<=now||Number(m[1])>now+ttl)return false;
 const k=await keyFor(env.NABU_COOKIE_KEY),sig=Uint8Array.from(m[2].match(/../g),x=>parseInt(x,16));
 return crypto.subtle.verify('HMAC',k,sig,enc.encode(JSON.stringify([id,Number(m[1])])));
}
const formLifetime=10*60;
// Bind the form to the Sites identity independently of proxy hostnames or referrer headers.
// Use a distinct signing domain so an unlock form can never serve as a session cookie.
function formMessage(id,expiry,nonce){return enc.encode(JSON.stringify(['unlock-form/v1',id,expiry,nonce]));}
async function createFormToken(env,id,now){
 const expiry=now+formLifetime,nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
 const signature=await crypto.subtle.sign('HMAC',await keyFor(env.NABU_COOKIE_KEY),formMessage(id,expiry,nonce));
 return [expiry,nonce,hex(signature)].join('.');
}
async function acceptsForm(token,env,id,now){
 const parts=/^(\d{1,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token??'');
 if(!parts)return false;
 const expiry=Number(parts[1]);
 if(expiry<=now||expiry>now+formLifetime)return false;
 const signature=Uint8Array.from(parts[3].match(/../g),pair=>parseInt(pair,16));
 return crypto.subtle.verify('HMAC',await keyFor(env.NABU_COOKIE_KEY),signature,formMessage(id,expiry,parts[2]));
}
const deskHome='/word-card/instructor.html?view=score';
function destination(path){
 if(path==='/word-card/instructor.html?view=control')return path;
 if(/^\/word-card\/instructor\.html\?view=score&scene=[a-z0-9-]{1,64}&help=[a-z]{2}$/.test(path))return path;
 if(path==='/chapter/index.html'||/^\/chapter\/index\.html\?share=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(path))return path;
 return deskHome;
}
async function loginForm(env,id,now,status,message,back=deskHome){
 const token=await createFormToken(env,id,now);
 return response(prompt(message,token,back),status,'text/html; charset=utf-8',{'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'self'"});
}
const prompt=(message,token,back)=>'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Nabu · Founder preview</title><style>body{background:#f5f4ed;color:#243c31;margin:12vh auto;padding:24px;max-width:30rem;font:1rem/1.6 system-ui}h1{font:2.6rem Georgia}label,input,button{display:block}input,button{font:inherit;padding:.55rem;margin:.5rem 0}button{background:#24563f;color:white;border:0;border-radius:.3rem}</style><main><p>Nabu / Decision Desk</p><h1>Founder preview</h1><form method="post" action="/unlock"><input type="hidden" name="form_token" value="'+token+'"><input type="hidden" name="return_to" value="'+back+'"><label>Shared password<input name="password" type="password" required maxlength="256" autocomplete="current-password"></label><button>Open control room</button></form><p role="status">'+message+'</p></main></html>';
export async function serve(req,env,assets,now=Math.floor(Date.now()/1000)){
 const url=new URL(req.url),id=req.headers.get('oai-authenticated-user-id'),email=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
 const back=destination(url.pathname+url.search);
 if(!env.NABU_COOKIE_KEY||!env.NABU_PREVIEW_PASSWORD||!env.NABU_FOUNDER_EMAILS)return response('Preview is unavailable.',503);
 if(!id||!email)return response('<a href="/signin-with-chatgpt?return_to='+encodeURIComponent(back)+'" target="_top">Sign in to the founder preview</a>',401,'text/html');
 if(!env.NABU_FOUNDER_EMAILS.toLowerCase().split(',').map(x=>x.trim()).includes(email))return response('Access restricted.',403);
 if(req.method==='POST'&&url.pathname==='/unlock'){
  if(req.headers.get('sec-fetch-site')==='cross-site')return response('Use the sign-in form on this site.',403);
  if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return response('Use the sign-in form.',415);
  const form=new URLSearchParams(await req.text());
  if(!await acceptsForm(form.get('form_token'),env,id,now))return loginForm(env,id,now,403,'This form has expired. Enter the shared password again.',destination(form.get('return_to')));
  const supplied=form.get('password')??'';
  const a=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(supplied)));
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(env.NABU_PREVIEW_PASSWORD)));
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
  if(diff)return loginForm(env,id,now,403,'Password did not match.',destination(form.get('return_to')));
  const expiry=now+ttl,signature=await signed(env,id,expiry);
  return response(null,303,'text/plain',{Location:destination(form.get('return_to')),'Set-Cookie':'__Host-nabu-founder='+expiry+'.'+signature+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+ttl});
 }
 if(url.pathname==='/api/chapters'||url.pathname.startsWith('/api/chapters/')){
  if(!await valid(req,env,id,now))return response(JSON.stringify({error:'Reopen the preview to sign in again.'}),401,'application/json');
  try{return await chapters(req,env,email);}catch{return response(JSON.stringify({error:'The shared shelf is unavailable. Please retry.'}),503,'application/json');}
 }
 if(!['GET','HEAD'].includes(req.method))return response(null,405);
 if(!await valid(req,env,id,now))return req.method==='HEAD'?response(null,200,'text/html; charset=utf-8'):loginForm(env,id,now,200,'',back);
 if(url.pathname==='/')return response(null,302,'text/plain',{Location:deskHome});
 if(!Object.hasOwn(assets,url.pathname))return response('Unknown preview asset.',404);
 const [mime,body,encoding]=assets[url.pathname];
 if(encoding!=='base64')return response(req.method==='HEAD'?null:body,200,mime);
 const bytes=Uint8Array.from(atob(body),char=>char.charCodeAt(0));
 const size=bytes.length;
 const headers={'Accept-Ranges':'bytes','Content-Length':String(size)};
 const range=req.headers.get('Range');
 if(!range || req.method==='HEAD')return response(req.method==='HEAD'?null:bytes,200,mime,headers);
 const match=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!match || (!match[1] && !match[2]))return response(null,416,mime,{'Content-Range':'bytes */'+size});
 const first=match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
 const last=match[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1;
 if(first>=size || last<first)return response(null,416,mime,{'Content-Range':'bytes */'+size});
 headers['Content-Length']=String(last-first+1);
 headers['Content-Range']='bytes '+first+'-'+last+'/'+size;
 return response(bytes.subarray(first,last+1),206,mime,headers);
}
