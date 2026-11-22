/** Execute the shipped external demo assets in JSDOM; no real-browser claim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import jsdom from 'jsdom';
import {mobileAssetPaths} from '../tools/mobile_assets.mjs';
import {fileURLToPath} from 'node:url';
const {JSDOM,requestInterceptor,VirtualConsole}=jsdom;

const root=fileURLToPath(new URL('../',import.meta.url));
const bytes=name=>readFileSync(new URL('../public/'+name,import.meta.url));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate) {
  const deadline=Date.now()+3000;
  while(!predicate()){if(Date.now()>deadline)assert.fail('Capture control did not finish');await delay(5);}
}

async function reader(t,{fast=false,reducedMotion=false}={}) {
  const errors=[],requested=[],scrolls=[];
  const load=requestInterceptor(request=>{
      const location=new URL(request.url);
      assert.equal(location.origin,'http://capture.test');
      const name=location.pathname.slice(1);
      assert.ok(['capture-demo.js','capture-demo.css'].includes(name));
      requested.push(name);
      return new Response(bytes(name),{headers:{'Content-Type':name.endsWith('.js')?'application/javascript':'text/css'}});
  });
  const console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM(bytes('capture-demo.html').toString(),{
    url:'http://capture.test/capture-demo.html',runScripts:'dangerously',
    resources:{interceptors:[load]},pretendToBeVisual:true,virtualConsole:console,
    beforeParse(window){
      window.matchMedia=()=>({matches:reducedMotion});
      window.HTMLElement.prototype.scrollIntoView=function(options){scrolls.push(options);};
      window.fetch=()=>assert.fail('The concept demo must not submit account or learner records');
      if(fast){const schedule=window.setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>schedule(fn,Math.min(ms,5),...args);}
    }
  });
  t.after(()=>dom.window.close());
  await until(()=>dom.window.reelDemo);
  return {w:dom.window,errors,requested,scrolls};
}

test('external demo initializes and Try / lookup / Save / Undo work',async t=>{
  const {w,errors,requested}=await reader(t),d=w.document;
  assert.deepEqual(requested.sort(),['capture-demo.css','capture-demo.js']);
  assert.equal(d.querySelectorAll('.reel').length,6);
  d.querySelector('#try').click();
  await until(()=>d.querySelector('.bubble'));
  assert.equal(w.reelDemo.current,2);
  assert.equal(d.querySelector('.bubble .word').textContent,'de repente');
  d.querySelector('.bubble .word').click();
  assert.ok(d.querySelector('.bubble').classList.contains('expanded'));
  assert.match(d.querySelector('.detail').textContent,/Suddenly/);
  d.querySelector('.save').click();
  await until(()=>d.querySelector('#toast').classList.contains('on'));
  assert.equal(w.reelDemo.events.filter(event=>event.type==='save').length,1);
  d.querySelector('#undo').click();
  assert.equal(w.reelDemo.events.filter(event=>event.type==='undo').length,1);
  assert.equal(w.localStorage.length,0);
  assert.deepEqual(errors,[]);
});

test('keyboard navigation reaches the existing Arabic and French scenes and Familiar stays demo-only',async t=>{
  const {w,errors}=await reader(t),d=w.document;
  d.querySelector('#try').click();await until(()=>d.querySelector('.bubble'));
  d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  await until(()=>d.querySelector('.bubble .word')?.textContent==='على مهلك');
  assert.equal(d.querySelector('.bubble .word').dir,'rtl');
  d.querySelector('.bubble .word').click();d.querySelector('.familiar').click();
  await until(()=>d.querySelector('#toast').classList.contains('on'));
  assert.equal(w.reelDemo.events.filter(event=>event.type==='familiar').length,1);
  d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  await until(()=>d.querySelector('.bubble .word')?.textContent==='au fur et à mesure');
  assert.equal(w.localStorage.length,0);
  assert.deepEqual(errors,[]);
});

test('Play the demo completes the existing save / familiar / undo timeline',async t=>{
  const {w,errors}=await reader(t,{fast:true});
  w.document.querySelector('#watch').click();
  await until(()=>w.reelDemo.current===5&&w.reelDemo.events.filter(event=>event.type==='save').length===2);
  assert.equal(w.reelDemo.events.filter(event=>event.type==='lookup').length,3);
  assert.equal(w.reelDemo.events.filter(event=>event.type==='familiar').length,1);
  assert.equal(w.reelDemo.events.filter(event=>event.type==='undo').length,1);
  assert.equal(w.localStorage.length,0);
  assert.deepEqual(errors,[]);
});

test('static Pages and native packaging include both new demo dependencies',()=>{
  const paths=mobileAssetPaths(root);
  for(const name of ['capture-demo.html','capture-demo.css','capture-demo.js']){
    assert.ok(paths.includes(name));
    assert.deepEqual(readFileSync(new URL('../'+name,import.meta.url)),bytes(name));
  }
  const builder=readFileSync(new URL('../tools/build_pages.py',import.meta.url),'utf8');
  assert.ok(builder.includes("'capture-demo.css'"));
  assert.ok(builder.includes("'capture-demo.js'"));
});

test('invisible demo controls stay out of keyboard navigation and Try focuses the visible phrase',async t=>{
  const {w}=await reader(t),d=w.document;
  assert.equal(d.querySelector('#handle').hidden,true);
  assert.equal(d.querySelector('#toast').hidden,true);
  d.querySelector('#try').click();await until(()=>d.querySelector('.bubble'));
  assert.equal(d.querySelector('#handle').hidden,false);
  assert.equal(d.activeElement,d.querySelector('.bubble .word'));
  d.querySelector('.bubble .word').click();d.querySelector('.save').click();
  await until(()=>d.querySelector('#toast').classList.contains('on'));
  assert.match(d.querySelector('#toast span').textContent,/demo/i);
});

test('reduced-motion Capture avoids smooth scrolling and animated dismissals',async t=>{
  const {w,scrolls}=await reader(t,{fast:true,reducedMotion:true}),d=w.document;
  d.querySelector('#watch').click();assert.equal(scrolls[0].behavior,'auto');
  d.querySelector('#try').click();await until(()=>d.querySelector('.bubble'));
  const bubble=d.querySelector('.bubble');bubble.querySelector('.word').click();bubble.querySelector('.save').click();
  assert.equal(bubble.style.transition,'none');
  await until(()=>d.querySelector('#toast').classList.contains('on'));
  assert.equal(w.localStorage.length,0);
});
