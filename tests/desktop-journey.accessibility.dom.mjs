/** Core keyboard regressions against the shipping bundle; no layout/browser claim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {backend,document,page} from './lexa-fixture.mjs';

const controls = root => [...root.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
  .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[hidden]'));

test('reader layout enters a single modal, traps focus, and returns to its exact opener', async t => {
  const p=await page(backend());t.after(()=>p.close());const d=p.w.document;
  const opener=d.querySelector('[data-act="open-layout"][data-v="card"]');
  assert.ok(opener);opener.focus();opener.click();
  const modal=d.querySelector('#modal'),dialog=modal.querySelector('[role="dialog"]');
  assert.ok(dialog.contains(d.activeElement),'Opening the layout must move focus into it');
  assert.equal(modal.querySelectorAll('[role="dialog"]').length+(modal.matches('[role="dialog"]')?1:0),1);
  const list=controls(dialog);list[0].focus();
  const backwards=new p.w.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true});
  list[0].dispatchEvent(backwards);assert.equal(backwards.defaultPrevented,true);assert.equal(d.activeElement,list.at(-1));
  const forwards=new p.w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});
  list.at(-1).dispatchEvent(forwards);assert.equal(forwards.defaultPrevented,true);assert.equal(d.activeElement,list[0]);
  d.activeElement.dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(modal.hidden,true);assert.equal(d.activeElement,opener);
  assert.deepEqual(p.errors,[]);
});

test('changing layout controls keeps keyboard focus on the matching live control', async t => {
  const p=await page(backend());t.after(()=>p.close());const d=p.w.document;
  p.click('[data-act="open-layout"][data-v="card"]');
  const toggle=d.querySelector('#modal [data-act="side"]');toggle.focus();
  const key=toggle.dataset.k,value=toggle.dataset.v;toggle.click();
  assert.equal(d.activeElement.dataset.act,'side');assert.equal(d.activeElement.dataset.k,key);assert.equal(d.activeElement.dataset.v,value);
  assert.deepEqual(p.errors,[]);
});

test('study keyboard shortcuts do not steal Enter or Space from Close and navigation buttons', async t => {
  const p=await page(backend([document('en',0,{text:'read water read',status:{read:1,water:1}})]));t.after(()=>p.close());
  const d=p.w.document;p.click('[data-act="open-study"]');p.click('#modal [data-act="study-mode"]:not([disabled])');
  for(const key of ['Enter',' ']){
    const close=d.querySelector('#modal [data-act="layout-close"]');close.focus();
    const before=d.querySelector('.fcard')?.textContent;
    const event=new p.w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});close.dispatchEvent(event);
    assert.equal(event.defaultPrevented,false,'Native button activation must remain available');
    assert.equal(d.querySelector('.fcard')?.textContent,before,'The focused Close key must not flip the card');
  }
  d.querySelector('#modal [data-act="layout-close"]').click();assert.equal(d.querySelector('#modal').hidden,true);
  assert.deepEqual(p.errors,[]);
});

test('focused study card keeps arrow marking and undo while Enter and Space use native activation', async t => {
  const p=await page(backend([document('en',0,{text:'read water read',status:{read:1,water:1}})]));t.after(()=>p.close());
  const d=p.w.document;p.click('[data-act="open-study"]');p.click('#modal [data-act="study-mode"]:not([disabled])');
  function key(value){
    const card=d.querySelector('#modal .fcard[data-act="study-flip"]');assert.ok(card);card.focus();
    const event=new p.w.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true});card.dispatchEvent(event);return event;
  }
  const before=p.w.NabuLexa.snapshot().texts[0].status;
  assert.equal(key('Enter').defaultPrevented,false);assert.equal(key(' ').defaultPrevented,false);
  assert.equal(key('ArrowRight').defaultPrevented,true);
  assert.equal(Object.values(p.w.NabuLexa.snapshot().texts[0].status).filter(v=>v===2).length,1);
  assert.equal(key('z').defaultPrevented,true);
  assert.deepEqual(p.w.NabuLexa.snapshot().texts[0].status,before);
  assert.deepEqual(p.errors,[]);
});
