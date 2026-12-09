import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {readFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {passage,profiles,performLookup} from './lookup.mjs';

const root = new URL('./',import.meta.url);
const assets = new Map([['/',['Nabu-Reading-Help.html','text/html']],['/ui.mjs',['ui.mjs','text/javascript']]]);
export function createApp(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, reader TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (reader TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(reader,id));
    CREATE TABLE IF NOT EXISTS saved (reader TEXT, source TEXT, rev INTEGER, span TEXT, body TEXT NOT NULL,
      PRIMARY KEY (reader,source,rev,span));`);
  const getAttempts = reader => db.prepare('SELECT body FROM attempts WHERE reader=? ORDER BY rowid').all(reader).map(r=>JSON.parse(r.body));
  const getSaved = reader => db.prepare('SELECT body FROM saved WHERE reader=? ORDER BY rowid').all(reader).map(r=>JSON.parse(r.body));
  const server=http.createServer(async (req,res) => {
    const url=new URL(req.url,'http://localhost');
    function send(code,obj,extra={}) {res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store',...extra});res.end(JSON.stringify(obj));}
    const asset=assets.get(url.pathname);
    if (req.method==='GET' && asset) {res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8'});const bytes=readFileSync(new URL(asset[0],root),'utf8');res.end(url.pathname==='/'?bytes.replace('data-entry="book"','data-entry="storm" data-sqlite'):bytes);return;}
    if (!url.pathname.startsWith('/api/')) return send(404,{error:'Unavailable'});
    try {
      let body={};
      if(req.method==='POST'){
        if(req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(403,{error:'Wrong origin'});
        if(!req.headers['content-type']?.startsWith('application/json')) return send(415,{error:'JSON required'});
        let data='';for await(const part of req){data+=part;if(data.length>4000)return send(413,{error:'Request too large'});}
        try{body=JSON.parse(data);}catch{return send(400,{error:'Invalid JSON'});}
      }
      if(req.method==='POST' && url.pathname==='/api/session'){
        if (!Object.hasOwn(profiles,body.reader)) return send(400,{error:'Unknown rehearsal reader'});
        const token=randomUUID();db.prepare('INSERT INTO sessions VALUES(?,?)').run(token,body.reader);
        return send(200,{reader:body.reader},{'Set-Cookie':'nabu_rehearsal='+token+'; HttpOnly; SameSite=Strict; Path=/'});
      }
      const token=(req.headers.cookie||'').match(/(?:^|;\s*)nabu_rehearsal=([\w-]+)/)?.[1];
      const reader=token && db.prepare('SELECT reader FROM sessions WHERE token=?').get(token)?.reader;
      if(!reader)return send(401,{error:'Choose a synthetic reader'});
      if(req.method==='GET' && url.pathname==='/api/state')return send(200,{reader,passage,profiles,saved:getSaved(reader),attempts:getAttempts(reader).map(a=>a.receipt)});
      if(body.expectedReader!==reader)return send(409,{error:'Reader changed. Reload before saving.'});
      if(req.method==='POST' && url.pathname==='/api/lookup'){
        if(typeof body.id!=='string'||!body.id.length||body.id.length>100||!body.ref) return send(400,{error:'Invalid lookup'});
        const older=db.prepare('SELECT body FROM attempts WHERE reader=? AND id=?').get(reader,body.id);
        if(older){const a=JSON.parse(older.body);if(['source','revision','span'].some(k=>a.result.anchor[k]!==body.ref[k]))return send(409,{error:'Lookup identity conflict'});return send(200,a);}
        // No await between reading prior attempts and committing this receipt.
        let a;try{a=performLookup({reader,ref:body.ref,previousAttempts:getAttempts(reader).map(a=>a.receipt),requestId:body.id,at:new Date().toISOString()});}
        catch{return send(404,{error:'Original occurrence unavailable'});}
        db.prepare('INSERT INTO attempts VALUES(?,?,?)').run(reader,body.id,JSON.stringify(a));return send(200,a);
      }
      if(req.method==='POST' && url.pathname==='/api/save'){
        const row=db.prepare('SELECT body FROM attempts WHERE reader=? AND id=?').get(reader,body.id??'');
        if(!row)return send(404,{error:'Lookup unavailable for this reader'});
        const a=JSON.parse(row.body);if(a.result.status==='failed')return send(409,{error:'Retry lookup before saving help'});
        const ref=a.result.anchor;
        db.prepare('INSERT OR IGNORE INTO saved VALUES(?,?,?,?,?)').run(reader,ref.source,ref.revision,ref.span,JSON.stringify(ref));
        return send(200,{saved:ref});
      }
      return send(404,{error:'Unavailable'});
    }catch{return send(500,{error:'Could not finish. Your place is here.'});}
  });
  server.on('close',()=>db.close());return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const dir=join(homedir(),'.nabu-rehearsal');mkdirSync(dir,{recursive:true});
  createApp(process.env.NABU_LOOKUP_DB||join(dir,'reading-help.sqlite')).listen(Number(process.env.PORT||8766),'127.0.0.1',function(){console.log('Open http://127.0.0.1:'+this.address().port);});
}
