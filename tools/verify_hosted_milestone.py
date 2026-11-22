#!/usr/bin/env python3
"""Read-only HTTPS/build probe, separate from hosted account/extension acceptance.

No service, disk, domain, secret or account is created. Requires an explicit
operator manifest and --probe before network access. A declaration of ownership
or storage is recorded as a declaration, never promoted to observed evidence.
"""
from __future__ import annotations
import argparse,json,time,sys
from pathlib import Path,PurePosixPath
from urllib.parse import urlparse
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import httpx
from build_identity import runtime_identity


def validate_manifest(value):
 keys={'schemaVersion','ownerReference','origin','persistentMount','databasePath','secretStoreReference','rollback','build'}
 if not isinstance(value,dict) or set(value)!=keys or value['schemaVersion']!=1:raise ValueError('Invalid deployment declaration.')
 for name in ['ownerReference','origin','persistentMount','databasePath','secretStoreReference']:
  if not isinstance(value[name],str) or not value[name].strip() or len(value[name])>1000:raise ValueError('Missing deployment dependency.')
 parsed=urlparse(value['origin'])
 if parsed.scheme!='https' or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
  raise ValueError('An exact HTTPS origin without credentials or path is required.')
 mount=PurePosixPath(value['persistentMount']);database=PurePosixPath(value['databasePath'])
 if not mount.is_absolute() or not database.is_absolute() or '..' in database.parts or '..' in mount.parts or mount not in database.parents:
  raise ValueError('The database must be within the declared persistent mount.')
 rollback=value['rollback'];build=value['build']
 import re
 if not isinstance(rollback,dict) or set(rollback)!={'sourceBundleSha256','databaseSnapshotSha256','instructionsReference'} or not isinstance(rollback['instructionsReference'],str) or not rollback['instructionsReference'].strip():raise ValueError('A source and database rollback procedure is required.')
 for digest in [rollback['sourceBundleSha256'],rollback['databaseSnapshotSha256']]:
  if not isinstance(digest,str) or not re.fullmatch('[a-f0-9]{64}',digest):raise ValueError('Trusted rollback digests are required.')
 if not isinstance(build,dict) or set(build)!={'buildId','sourceFingerprint'} or not isinstance(build['buildId'],str) or not build['buildId'] or not isinstance(build['sourceFingerprint'],str) or not re.fullmatch('[a-f0-9]{64}',build['sourceFingerprint']):raise ValueError('Exact deployed build identity is required.')
 return value


def run_probe(manifest,*,probe=False,transport=None):
 report={'schemaVersion':1,'milestone':34,'observedAtEpoch':int(time.time()),'status':'blocked','localBuild':runtime_identity(),
  'networkRequests':0,'hostedAccepted':False,'accountAcceptance':False,'installedExtensionAcceptance':False,
  'persistentStorageObserved':False,'ownershipObserved':False,'rollbackPerformed':False,'providerCalls':0,'checks':[]}
 if manifest is None:
  report['remainingDependencies']=['An owned HTTPS origin, persistent storage, private secret configuration and exact rollback/build record are unavailable.'];return report
 try:manifest=validate_manifest(manifest)
 except (ValueError,TypeError):
  report['remainingDependencies']=['Complete the private deployment declaration; placeholders do not establish infrastructure.'];return report
 report['declaredOrigin']=manifest['origin'];report['expectedBuild']=manifest['build']
 if not probe:
  report['remainingDependencies']=['Explicit --probe is required before contacting the declared origin.'];return report
 try:
  with httpx.Client(base_url=manifest['origin'],transport=transport,verify=True,trust_env=False,follow_redirects=False,timeout=15) as client:
   def get(path):
    report['networkRequests']+=1;r=client.get(path)
    if r.status_code!=200:raise ValueError('An expected deployed resource was unavailable.')
    return r
   health=get('/api/health').json();frontend=get('/build-info.json').json();diag=get('/api/diagnostics').json();page=get('/lexa')
   expected=manifest['build'];backend=health['build']
   assert backend['integrityStatus']=='matched'
   assert backend['buildId']==frontend['buildId']==diag['build']['buildId']==expected['buildId']
   assert backend['sourceFingerprint']==frontend['sourceFingerprint']==diag['build']['sourceFingerprint']==expected['sourceFingerprint']
   assert health['installationId']==diag['installationId'] and health['instanceId']==diag['instanceId']
   assert diag['productMode'] is None
   assert 'max-age=' in page.headers.get('strict-transport-security','')
   assert "script-src 'self'" in page.headers.get('content-security-policy','')
   assert page.headers.get('x-content-type-options')=='nosniff'
   report['checks']=['HTTPS client certificate verification enabled; redirects refused.','Frontend, backend and declared build identities agree.','Health and diagnostics identify the same process and installation.','HSTS, reader CSP and nosniff headers present.','productMode remains null.']
   report['observedBuild']={k:backend[k] for k in ['buildId','sourceFingerprint','integrityStatus']}
   report['status']='fixture-http-contract-passed' if transport is not None else 'live-https-identity-probe-passed'
 except (httpx.HTTPError,ValueError,TypeError,KeyError,AssertionError):
  report['status']='failed';report['failure']='The declared deployment did not pass the HTTPS/identity/header probe. No account or service mutation was performed.'
 report['remainingDependencies']=['Observe persistent storage across process/deployment restart.','Complete real-origin account/isolation/recovery acceptance.','Install the exact extension against this origin and test token/permission lifecycle.','Demonstrate source rollback and compatible database recovery.']
 return report


def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--manifest',type=Path);p.add_argument('--output',required=True,type=Path);p.add_argument('--probe',action='store_true');a=p.parse_args()
 r=run_probe(json.loads(a.manifest.read_text()) if a.manifest else None,probe=a.probe)
 a.output.parent.mkdir(parents=True,exist_ok=True)
 with a.output.open('x') as f:json.dump(r,f,indent=2)
 print(json.dumps({'status':r['status'],'networkRequests':r['networkRequests'],'hostedAccepted':False}));return 0 if r['status']=='live-https-identity-probe-passed' else 2
if __name__=='__main__':raise SystemExit(main())
