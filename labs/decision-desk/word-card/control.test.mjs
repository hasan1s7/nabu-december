import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,fork,policy,seed,pinFor,verifyPin,editedEdition,moveInfo,neighborhood,receipt} from './control-contract.mjs';
import {encounter} from './engine.mjs';
import {SOURCES,resolveOccurrence} from './content.mjs';

test('same correct recall updates the real recommendation only when independent',()=>{
 const shown=Date.UTC(2026,11,9),q={id:'check',learnerId:'retrieval',occurrenceId:'es-recall',promptId:'es-recall',shownAt:shown,at:shown+2000,priorExposures:1};
 for(const [kind,help,action,classification] of [['answer',null,'read','match'],['answer',shown+1000,'retrieve','assisted_match'],['skip',null,'retrieve','unassessed']]){
  const e=encounter({...q,kind,helpAt:help,response:kind==='skip'?null:'aguantaremos'});
  const selected=policy(defaults,[e],q.at);
  assert.equal(selected.action,action);assert.equal(e.status,classification);
  assert.equal(receipt(e).response,undefined);
  if(kind==='skip')assert.deepEqual(selected,policy(defaults,[],q.at));
 }
});
test('source edit at fixed offsets never substitutes for the archived edition',()=>{
 const pin=pinFor('es-storm'),newer=editedEdition();
 assert.deepEqual(resolveOccurrence({...pin.ref,version:3},[newer]).scalar,pin.range);
 assert.ok(verifyPin(pin,[...SOURCES,newer]));assert.equal(verifyPin(pin,[newer]),false);
 assert.equal(verifyPin(pin,[{...newer,version:1}]),false);
});
test('fork scope, modality evidence and graph overlay are independent',()=>{
 const altered=fork(defaults,'bridge','hidden'),pin=pinFor('es-storm'),at=Date.UTC(2026,11,9);
 assert.notEqual(neighborhood(pin,defaults).length,neighborhood(pin,altered).length);
 assert.deepEqual(policy(defaults,[],at),policy(altered,[],at));
 assert.equal(moveInfo('Speak',policy(defaults,[],at))[0],'Proposed');
 assert.equal(seed(defaults).length-seed(fork(defaults,'priorRecall','absent')).length,1);
 assert.throws(()=>fork(defaults,'modelThreshold',5));
});
test('viewer build fingerprint matches every pinned runtime asset',async()=>{
 const {readFileSync}=await import('node:fs');
 const {createHash}=await import('node:crypto');
 const manifest=JSON.parse(readFileSync(new URL('./control-build.json',import.meta.url)));
 for(const [path,expected] of Object.entries(manifest.assets)){
  const bytes=readFileSync(new URL(path,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,path);
 }
});
