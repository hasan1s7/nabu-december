import test from 'node:test';
import assert from 'node:assert/strict';
import {accountInput} from '../public/nabu-auth-contract.js';
import {LexaClient} from '../public/lexa-client.js';
test('main and Lexa use the same account rules without changing password bytes',()=>{
 const lexa=new LexaClient({storage:{}}),input={handle:'Mixed_Case',password:'  keep spaces  ',invite:'invitation'};
 assert.deepEqual(accountInput(input,'register'),input);assert.deepEqual(lexa.accountInput(input,'register'),input);
 assert.deepEqual(accountInput({handle:'alice',password:'x'},'login'),{handle:'alice',password:'x'});
 for(const password of ['x'.repeat(11),'x'.repeat(129),'😀'.repeat(6)])assert.throws(()=>accountInput({handle:'alice',password},'register'),/12 characters/);
 assert.equal(accountInput({handle:'alice',password:'😀'.repeat(12)},'register').password,'😀'.repeat(12));
 assert.throws(()=>accountInput({handle:'invalid-handle',password:'x'.repeat(12)},'register'),/handle/);
 assert.throws(()=>accountInput({handle:'alice',password:'x'.repeat(12),code:'short'},'recover'),/recovery code/);
});
