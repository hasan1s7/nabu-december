import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createJournalServer} from './journal-server.mjs';

test('the reader serves full audio, range probes, suffixes and unsatisfiable ranges',async()=>{
  const {assets}=JSON.parse(await readFile(new URL('./control-build.json',import.meta.url),'utf8'));
  const clip=Object.keys(assets).find(name=>name.startsWith('audio/') && name.endsWith('.mp3'));
  assert.ok(clip,'The reader build must publish a listening asset.');
  const original=await readFile(new URL(clip,import.meta.url));
  assert.ok(original.length>16);
  const server=createJournalServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url=new URL(clip,'http://127.0.0.1:'+server.address().port+'/word-card/');
  try {
    const full=await fetch(url);
    assert.equal(full.status,200);
    assert.equal(full.headers.get('accept-ranges'),'bytes');
    assert.equal(full.headers.get('content-type'),'audio/mpeg');
    assert.deepEqual(Buffer.from(await full.arrayBuffer()),original);
    for (const [range,start,end] of [
      ['0-1',0,1],['-8',original.length-8,original.length-1],[String(original.length-4)+'-',original.length-4,original.length-1]
    ]) {
      const partial=await fetch(url,{headers:{Range:'bytes='+range}});
      assert.equal(partial.status,206);
      assert.equal(partial.headers.get('content-range'),'bytes '+start+'-'+end+'/'+original.length);
      assert.equal(partial.headers.get('content-length'),String(end-start+1));
      assert.deepEqual(Buffer.from(await partial.arrayBuffer()),original.subarray(start,end+1));
    }
    const head=await fetch(url,{method:'HEAD',headers:{Range:'bytes=0-1'}});
    assert.equal(head.status,206);
    assert.equal(head.headers.get('content-length'),'2');
    assert.equal((await head.arrayBuffer()).byteLength,0);
    const unsatisfiable=await fetch(url,{headers:{Range:'bytes='+original.length+'-'}});
    assert.equal(unsatisfiable.status,416);
    assert.equal(unsatisfiable.headers.get('content-range'),'bytes */'+original.length);
    assert.equal((await unsatisfiable.arrayBuffer()).byteLength,0);
  } finally {
    const closed=once(server,'close');server.close();await closed;
  }
});
