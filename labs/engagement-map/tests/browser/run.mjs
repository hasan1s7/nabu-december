// Run with the repo's supported Node version against a disposable Chromium profile.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {installChecks} from './cases.mjs';

const defaultFile = fileURLToPath(new URL('../../Nabu-Consume-Produce.html', import.meta.url));
const file = resolve(process.argv[2] || defaultFile);
const digest = createHash('sha256').update(await readFile(file)).digest('hex');
const endpoint = process.env.BROWSER_DEBUG_URL || 'http://127.0.0.1:9222';
const targets = await (await fetch(new URL('/json/list', endpoint))).json();
const target = targets.find(t=>t.type === 'page' && t.url === 'about:blank');
if (!target) throw new Error('Open an about:blank tab in the browser profile used for testing.');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ready,fail)=>{
  ws.addEventListener('open', ready, {once:true});
  ws.addEventListener('error', fail, {once:true});
});
let number = 0;
const pending = new Map();
const errors = [];
const external = new Set();
const checks = [];
ws.addEventListener('message', event=>{
  const packet = JSON.parse(event.data);
  if (pending.has(packet.id)) {
    const {done,fail} = pending.get(packet.id);
    pending.delete(packet.id);
    if (packet.error) fail(new Error(packet.error.message));
    else done(packet.result);
    return;
  }
  const p = packet.params;
  if (packet.method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
  if (packet.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(p.args.map(a=>a.value??a.description));
  if (packet.method === 'Network.requestWillBeSent' && /^https?:/.test(p.request.url)) external.add(p.request.url);
});
function call(method, params={}) {
  const id = ++number;
  return new Promise((done,fail)=>{
    pending.set(id,{done,fail});
    ws.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression) {
  const reply = await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
  return reply.result.value;
}
function check(name, condition) {
  if (!condition) throw new Error(name);
  checks.push(name);
}
async function load() {
  // A unique query makes a second navigation reload the published file from disk.
  const url = pathToFileURL(file);
  url.searchParams.set('map-check', String(number));
  await call('Page.navigate',{url:String(url)});
  const ready = "document.readyState==='complete' && !!document.querySelector('#data')";
  for (let i=0; i<100; i++) {
    if (await evaluate(ready)) {
      await evaluate('('+installChecks.toString()+')()');
      return;
    }
    await delay(50);
  }
  throw new Error('The standalone reader did not load.');
}
async function widths(region) {
  for (const width of [320,390,768,1280]) {
    await call('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false});
    await delay(50);
    const layout = await evaluate(`({
      shown:document.getElementById('${region}').getClientRects().length>0,
      width:document.documentElement.scrollWidth, viewport:document.documentElement.clientWidth
    })`);
    check(region+' fits the '+width+' px viewport', layout.shown && layout.width <= layout.viewport+1);
  }
}
async function drag() {
  const center = await evaluate(`(() => {
    const ring=document.querySelector('#edit-plane [data-selected]');
    ring.scrollIntoView({block:'center'});
    const rect=ring.getBoundingClientRect();
    return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,oldX:+document.querySelector('#coord-x').value,oldY:+document.querySelector('#coord-y').value};
  })()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:center.x,y:center.y,button:'left',buttons:1,clickCount:1});
  const point = {x:center.x+10,y:center.y+9,button:'left'};
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',buttons:1,...point});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',buttons:0,clickCount:1,...point});
  const moved = await evaluate("({x:+document.querySelector('#coord-x').value,y:+document.querySelector('#coord-y').value,dirty:!document.querySelector('#apply').disabled})");
  check('A native pointer drag changes both coordinates and marks the form dirty', moved.dirty && moved.x>center.oldX && moved.y>center.oldY);
  await evaluate("document.querySelector('#discard').click()");
}

const timeout = setTimeout(()=>{
  console.error('Timed out waiting for a browser response.');
  process.exit(1);
},60000);
try {
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await load();
  await widths('reader');
  await evaluate('mapChecks.reader()');
  await evaluate('mapChecks.editor()');
  checks.push(...await evaluate('mapChecks.pass'));
  await load();
  check('A new visit restores the published reader', await evaluate("!document.querySelector('#reader').innerText.includes(mapChecks.editReason) && !document.querySelector('#reader').hidden"));
  await evaluate("document.querySelector('#open-editor').click()");
  await widths('editor');
  await drag();
  await evaluate('mapChecks.stress()');
  checks.push(...await evaluate('mapChecks.pass'));
  check('Offline file requests no network resources', external.size===0);
  check('Browser reports no console errors or uncaught exceptions', errors.length===0);
  console.log(JSON.stringify({sha256:digest,passed:checks.length,browser:await evaluate('navigator.userAgent'),checks},null,2));
} finally {
  clearTimeout(timeout);
  await call('Emulation.clearDeviceMetricsOverride');
  await call('Page.navigate',{url:'about:blank'});
  ws.close();
}
