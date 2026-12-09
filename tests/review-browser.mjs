// Run with a graphical display (or xvfb-run -a): node tests/review-browser.mjs
// Requires Node with node:sqlite, Python 3 and WebKitGTK 4.1 on Linux.
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createJournalServer} from '../labs/decision-desk/word-card/journal-server.mjs';

const server=createJournalServer(); // This process gets its own in-memory SQLite database.
const productionHandler=server.listeners('request')[0];
const run=randomUUID();
let reviewerKey, browser, finish;
const completed=new Promise(resolve=>{finish=resolve;});
server.removeListener('request',productionHandler);
server.on('request',async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(!url.pathname.startsWith('/__'))return productionHandler(req,res);
  if(url.searchParams.get('run')!==run){res.writeHead(404).end();return;}
  res.setHeader('Cache-Control','no-store');
  if(req.method==='GET' && url.pathname==='/__acceptance'){
    // Only the ephemeral fixture receives this disposable pairing key.
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(
      '<!doctype html><meta charset=utf-8><main></main><iframe title="Review"></iframe>'+
      '<script type="module" src="/__scenario?run='+run+'" data-review-key="'+reviewerKey+'"></script>');
  }else if(req.method==='GET' && url.pathname==='/__scenario'){
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(
      await readFile(new URL('./aligned-review-browser.mjs',import.meta.url)));
  }else if(req.method==='POST' && url.pathname==='/__result'){
    let raw='';
    for await(const chunk of req)raw+=chunk;
    res.writeHead(204).end();
    finish(JSON.parse(raw));
  }else res.writeHead(404).end();
});
let timer;
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const created=await fetch(origin+'/api/aligned/account',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
  if(created.status!==201)throw Error('Could not create the temporary reviewer.');
  const reviewer=await created.json();
  reviewerKey=reviewer.pairingKey;
  process.env.NABU_REVIEWERS=reviewer.learnerId;
  browser=spawn('python3',[fileURLToPath(new URL('./mock-media-webkit.py',import.meta.url)),origin+'/__acceptance?run='+run],{stdio:'inherit'});
  browser.once('error',error=>finish({passed:false,error:error.message}));
  browser.once('exit',code=>finish({passed:false,error:'Browser exited before reporting ('+code+')'}));
  timer=setTimeout(()=>finish({passed:false,error:'Timed out. Verify the display and WebKitGTK installation.'}),60000);
  const report=await completed;
  console.log(JSON.stringify(report,null,2));
  if(!report.passed)process.exitCode=1;
}finally{
  clearTimeout(timer);
  browser?.kill();
  server.close();
  server.closeAllConnections();
}
