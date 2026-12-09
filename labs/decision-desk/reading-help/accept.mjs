import {createApp} from './server.mjs';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
const app=createApp(':memory:');
const bookMode=process.argv.includes('--books');
const normal=app.listeners('request')[0];app.removeListener('request',normal);
let inject=true,child;
const timer=setTimeout(()=>finish(false),40000);
function finish(ok){clearTimeout(timer);child?.kill();app.closeAllConnections();app.close();process.exitCode=ok?0:1;}
app.on('request',(req,res)=>{
 if(req.url==='/check'){res.setHeader('Content-Type','text/html');res.end('<meta charset=utf-8><iframe width=390 height=740 src="/"></iframe><script type=module src="/test.mjs"></script>');return;}
 if(req.url==='/test.mjs'){res.setHeader('Content-Type','text/javascript');res.end(readFileSync(new URL(bookMode?'./market-check.mjs':'./browser-check.mjs',import.meta.url)));return;}
 if(req.url==='/api/save'&&inject){inject=false;res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"simulated write failure"}');return;}
 if(req.url==='/done'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{const r=JSON.parse(body);console.log(JSON.stringify(r));res.end('done');setTimeout(()=>finish(r.passed),50);});return;}
 normal(req,res);
});
app.listen(0,'127.0.0.1',()=>{const url='http://127.0.0.1:'+app.address().port+'/check';console.log('Open '+url);
 if(process.argv[2]&&process.argv[2]!=='--books')child=spawn(process.argv[2],[url],{stdio:'ignore'});});
