import test from 'node:test';
import assert from 'node:assert/strict';
import {supportReport,identitiesMatch} from '../public/nabu-diagnostics.js';

test('redacted report never copies session, source, pending commands or raw backup errors',()=>{
  const secret='PRIVATE-CONTENT-DO-NOT-EXPORT';
  const front={buildId:'build-a',sourceFingerprint:'abc',applicationVersion:'1.18.0'};
  const backend={build:{...front,integrityStatus:'matched',privatePath:secret},session:{csrf:secret,user:{id:secret}},sources:[secret],pending:[secret],environment:{home:secret},
    providers:{translation:{configured:true,credential:secret,reasonCode:secret}},backup:{enabled:true,state:'failed',lastError:{code:'permission-denied',errno:13,raw:secret,remediation:secret},path:secret}};
  const report=supportReport(front,backend,'signed-in','loopback');
  assert.equal(report.identityMatched,true);
  assert.equal(report.connection.accountState,'signed-in');
  assert.equal(JSON.stringify(report).includes(secret),false);
  assert.equal(report.backup.lastError.errno,13);
  assert.equal(report.desktopAlphaAccepted,false);
});

test('mismatched or missing identity cannot produce a matched status',()=>{
  const front={buildId:'a',sourceFingerprint:'fp'};
  assert.equal(identitiesMatch(front,{...front,integrityStatus:'mismatch'}),false);
  assert.equal(identitiesMatch(front,{...front,buildId:'b',integrityStatus:'matched'}),false);
  assert.equal(identitiesMatch(null,{...front,integrityStatus:'matched'}),false);
  const report=supportReport(front,null,'signed-in','loopback');
  assert.equal(report.identityMatched,false);
  assert.equal(report.connection.backendReachable,false);
});
