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
const prompt=message=>'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Nabu · Founder preview</title><style>body{background:#f5f4ed;color:#243c31;margin:12vh auto;padding:24px;max-width:30rem;font:1rem/1.6 system-ui}h1{font:2.6rem Georgia}label,input,button{display:block}input,button{font:inherit;padding:.55rem;margin:.5rem 0}button{background:#24563f;color:white;border:0;border-radius:.3rem}</style><main><p>Nabu / Decision Desk</p><h1>Founder preview</h1><form method="post" action="/unlock"><label>Shared password<input name="password" type="password" required maxlength="256" autocomplete="current-password"></label><button>Open control room</button></form><p role="status">'+message+'</p></main></html>';
export async function serve(req,env,assets,now=Math.floor(Date.now()/1000)){
 const url=new URL(req.url),id=req.headers.get('oai-authenticated-user-id'),email=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
 if(!env.NABU_COOKIE_KEY||!env.NABU_PREVIEW_PASSWORD||!env.NABU_FOUNDER_EMAILS)return response('Preview is unavailable.',503);
 if(!id||!email)return response('<a href="/signin-with-chatgpt?return_to=/" target="_top">Sign in to the founder preview</a>',401,'text/html');
 if(!env.NABU_FOUNDER_EMAILS.toLowerCase().split(',').map(x=>x.trim()).includes(email))return response('Access restricted.',403);
 if(req.method==='POST'&&url.pathname==='/unlock'){
  if(req.headers.get('origin')!==url.origin)return response('Origin mismatch.',403);
  if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return response('Use the sign-in form.',415);
  const supplied=new URLSearchParams(await req.text()).get('password')??'';
  const a=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(supplied)));
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(env.NABU_PREVIEW_PASSWORD)));
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
  if(diff)return response(prompt('Password did not match.'),403,'text/html; charset=utf-8');
  const expiry=now+ttl,signature=await signed(env,id,expiry);
  return response(null,303,'text/plain',{Location:'/word-card/instructor.html?view=control','Set-Cookie':'__Host-nabu-founder='+expiry+'.'+signature+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+ttl});
 }
 if(!['GET','HEAD'].includes(req.method))return response(null,405);
 if(!await valid(req,env,id,now))return response(req.method==='HEAD'?null:prompt(''),200,'text/html; charset=utf-8');
 if(url.pathname==='/')return response(null,302,'text/plain',{Location:'/word-card/instructor.html?view=control'});
 if(!Object.hasOwn(assets,url.pathname))return response('Unknown preview asset.',404);
 const [mime,body]=assets[url.pathname];return response(req.method==='HEAD'?null:body,200,mime);
}
