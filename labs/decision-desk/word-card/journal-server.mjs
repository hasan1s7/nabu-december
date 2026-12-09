// Same-origin rehearsal host. The default listener is loopback-only. A shared
// listener requires TLS, or a trusted HTTPS proxy terminating on loopback.
import http from 'node:http';
import https from 'node:https';
import {createReadStream,openSync,closeSync,mkdirSync,readFileSync,realpathSync,statSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import {dirname,extname,join,relative,resolve,sep} from 'node:path';
import {parseArgs} from 'node:util';
import {openJournal,JournalError} from './account-journal.mjs';

const desk=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const card=join(desk,'word-card');
const manifest=JSON.parse(readFileSync(join(card,'control-build.json'),'utf8'));
const published=new Set([...Object.keys(manifest.assets),'control-build.json','instructor.mjs','../motif/audition.json',
  'journal-sync.mjs','simulator-media.mjs','Evidence.pdf','Nabu-Word-Card.zip'].map(name=>resolve(card,name)));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.mp3':'audio/mpeg','.wav':'audio/wav',
  '.webm':'audio/webm','.ogg':'audio/ogg','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.pdf':'application/pdf','.zip':'application/zip'};
const loopback=host=>['localhost','127.0.0.1','::1','[::1]'].includes(host);
const cookieName='nabu_aligned_session';
function cookie(token,secure,age) {
  return cookieName+'='+token+'; Path=/api/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
}
async function parseBody(req,limit) {
  if (req.headers['content-type']?.split(';')[0]!=='application/json') throw new JournalError(415,'JSON required.');
  let length=0;
  const chunks=[];
  for await (const chunk of req) {
    length+=chunk.length;
    if (length>limit) throw new JournalError(413,'Request exceeds journal limit.');
    chunks.push(chunk);
  }
  try {
    const b=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!b || typeof b!=='object' || Array.isArray(b)) throw Error();
    return b;
  } catch { throw new JournalError(400,'Send a JSON object.'); }
}
function asset(url,req,res) {
  let path;
  try {
    const name=decodeURIComponent(url.pathname);
    if(name.split('/').some(s=>s==='..'||s.startsWith('.'))) return false;
    path=realpathSync(join(desk,name==='/'?'word-card/index.html':name.endsWith('/')?name+'index.html':name));
    const rel=relative(desk,path);
    if(rel.startsWith('..'+sep)||rel==='..'||!published.has(path)||!types[extname(path)])return false;
    const stat=statSync(path);
    if(!stat.isFile())return false;
    const headers={'Content-Type':types[extname(path)],'Content-Length':stat.size,'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
    let start=0,end=stat.size-1,code=200;
    if (['.wav','.mp3','.ogg','.webm'].includes(extname(path))) {
      headers['Accept-Ranges']='bytes';
      if(req.headers.range) {
        const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!m || (!m[1]&&!m[2])) {res.writeHead(416,{'Content-Range':'bytes */'+stat.size}).end();return true;}
        start=m[1]?Number(m[1]):Math.max(0,stat.size-Number(m[2]));
        end=m[1]&&m[2]?Math.min(Number(m[2]),stat.size-1):stat.size-1;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end) {
          res.writeHead(416,{'Content-Range':'bytes */'+stat.size}).end();return true;
        }
        code=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+stat.size;headers['Content-Length']=end-start+1;
      }
    }
    res.writeHead(code,headers);
    if(req.method==='HEAD'||!stat.size)res.end();
    else createReadStream(path,{start,end}).on('error',()=>res.destroy()).pipe(res);
    return true;
  } catch { return false; }
}

export function createJournalServer({database=':memory:',origin,host='127.0.0.1',tls}={}) {
  const publicOrigin=origin?new URL(origin):null;
  if(publicOrigin && (publicOrigin.origin!==origin || publicOrigin.protocol!=='https:')) throw Error('Use a canonical HTTPS origin.');
  if(!loopback(host)&&(!tls||!publicOrigin)) throw Error('A shared listener requires --cert, --key and --origin https://HOST:PORT.');
  if(tls && !publicOrigin)throw Error('Set the HTTPS origin for this certificate.');
  if(database!==':memory:'){
    const parent=dirname(resolve(database));mkdirSync(parent,{recursive:true,mode:0o700});
    let dbPath;
    try { dbPath=realpathSync(database); } catch { dbPath=join(realpathSync(parent),relative(parent,resolve(database))); }
    if(dbPath===desk||dbPath.startsWith(desk+sep))throw Error('Keep the journal database outside served reader assets.');
    try { closeSync(openSync(database,'wx',0o600)); } catch(error) { if(error.code!=='EEXIST')throw error; }
  }
  const journal=openJournal(database);
  const serve=async(req,res)=>{
    const send=(status,data,extra={})=>{
      const bytes=Buffer.from(JSON.stringify(data));
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'private, no-store',
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra});res.end(bytes);
    };
    try {
      // Do not trust forwarded hosts. The explicitly configured origin is the
      // only public host accepted when a reverse proxy is used.
      const actualHost=req.headers.host;
      const localPort=req.socket.localPort;
      const acceptableHosts=publicOrigin?[publicOrigin.host]:[...['127.0.0.1','localhost','[::1]'].map(h=>h+':'+localPort)];
      if(!acceptableHosts.includes(actualHost))throw new JournalError(403,'Unknown reader host.');
      const origin=publicOrigin?.origin??'http://'+actualHost;
      if (req.url.length>8192) throw new JournalError(414,'Reader URL is too long.');
      const url=new URL(req.url,origin);
      if(url.origin!==origin)throw new JournalError(403,'Unknown reader origin.');
      if(!url.pathname.startsWith('/api/')){
        if(!['GET','HEAD'].includes(req.method))throw new JournalError(405,'Unsupported method.');
        if(url.pathname==='/'){ res.writeHead(302,{Location:'/word-card/'}).end();return; }
        if(asset(url,req,res))return;
        throw new JournalError(404,'Asset unavailable.');
      }
      const route=url.pathname;
      if(!route.startsWith('/api/aligned/') && !route.startsWith('/api/review/'))throw new JournalError(404,'Unknown reader endpoint.');
      const method=req.method,now=Date.now();
      const mutation=method==='POST'||method==='DELETE';
      if(!mutation && method!=='GET')throw new JournalError(405,'Unsupported journal method.');
      if(mutation && (req.headers.origin!==origin || req.headers['sec-fetch-site']==='cross-site'))
        throw new JournalError(403,'Use the journal from this reader origin.');
      const token=(req.headers.cookie??'').match(/(?:^|;\s*)nabu_aligned_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
      const learnerId=journal.session(token,now);
      if(route==='/api/aligned/session' && method==='GET')return send(200,{learnerId});
      const publicAction=['/api/aligned/session','/api/aligned/account'].includes(route)&&method==='POST';
      if(!learnerId&&!publicAction)throw new JournalError(401,'Connect your reader account.');
      const limit=route==='/api/review/voice'?3*1024*1024:route==='/api/aligned/events'?1_000_000:route.startsWith('/api/review/')?32768:512;
      const body=mutation?await parseBody(req,limit):null;
      const secure=Boolean(publicOrigin);
      if(publicAction){
        if(learnerId)throw new JournalError(409,'Disconnect the current reader account first.');
        const create=route.endsWith('/account');
        if(Object.keys(body).some(k=>create || k!=='pairingKey'))throw new JournalError(422,'Unknown account field.');
        const {token:sessionToken,...result}=create?journal.create(now):journal.login(body.pairingKey,now);
        return send(create?201:200,result,{'Set-Cookie':cookie(sessionToken,secure,30*86400)});
      }
      if(route==='/api/aligned/session' && method==='DELETE') {
        journal.logout(token);return send(200,{learnerId:null},{'Set-Cookie':cookie('',secure,0)});
      }
      if(route==='/api/aligned/events'&&method==='GET') {
        const after=url.searchParams.get('after')??'0';
        if(!/^\d+$/.test(after))throw new JournalError(400,'Invalid cursor.');
        return send(200,journal.read(learnerId,Number(after)));
      }
      if(route==='/api/aligned/events'&&method==='POST'){
        if(body.learnerId!==learnerId)throw new JournalError(409,'Reader changed. Reconnect the intended account.');
        if(Object.keys(body).some(k=>!['learnerId','actions'].includes(k)))throw new JournalError(422,'Unknown journal envelope.');
        return send(200,journal.write(learnerId,body.actions,now));
      }
      if(route.startsWith('/api/review/')){
        const {reviewRequest}=await import('./independent-review.mjs');
        return await reviewRequest({req,url,body,db:journal.db,learnerId,now,events:()=>journal.eventsFor(learnerId),
          eventsFor:journal.eventsFor,appendReview:journal.appendReview,send});
      }
      throw new JournalError(404,'Unknown journal endpoint.');
    } catch(error) {
      if(!res.headersSent) send(error.status??500,{error:error.status?error.message:'The journal service could not complete this request.'});
    }
  };
  const server=tls?https.createServer(tls,serve):http.createServer(serve);
  server.on('close',()=>journal.close());
  return server;
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const {values}=parseArgs({options:{port:{type:'string',default:'8765'},db:{type:'string'},host:{type:'string',default:'127.0.0.1'},
    origin:{type:'string'},cert:{type:'string'},key:{type:'string'}}});
  if(Boolean(values.cert)!==Boolean(values.key)) throw Error('Supply both --cert and --key for HTTPS.');
  const port=Number(values.port);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid listening port.');
  const tls=values.cert?{cert:readFileSync(values.cert),key:readFileSync(values.key)}:null;
  const database=values.db??join(homedir(),'.nabu-rehearsal','aligned-journal.sqlite');
  const server=createJournalServer({database,origin:values.origin,host:values.host,tls});
  server.listen(port,values.host,()=>{
    const origin=values.origin??'http://'+(values.host==='::1'?'[::1]':values.host)+':'+server.address().port;
    console.log('Open '+origin+'/word-card/ (Ctrl+C to stop)');
  });
}
