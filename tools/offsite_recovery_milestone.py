#!/usr/bin/env python3
"""Separate encrypted offsite recovery workflow. Keys are environment-only.

Subcommands create NEW files and never switch a live service/database. Authority
records must be independently retained with a separate key and trusted digest.
An operator must supply the incident's minimum authoritative change cutoff.
"""
from __future__ import annotations
import argparse,json,os,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backup_service import file_digest,publish_new
from recovery_quarantine import export_authority,restore_quarantined,reconcile_authority,RecoveryBlocked


def fetch_ciphertext(target,*,bucket,remote_key,expected_sha256,version_id=None,client=None):
 target=Path(target).resolve()
 if target.exists():raise FileExistsError('Choose a new ciphertext destination.')
 if not bucket or not remote_key or not remote_key.endswith('.sqlite3.fernet') or len(remote_key)>1024 or any(ord(c)<32 for c in remote_key):
  raise RecoveryBlocked('An explicitly permitted encrypted object and private bucket are required.')
 import re
 if not re.fullmatch(r'[a-f0-9]{64}',expected_sha256):raise RecoveryBlocked('A separately retained ciphertext SHA-256 is required.')
 if version_id is not None and (not isinstance(version_id,str) or not 1<=len(version_id)<=1024 or any(ord(c)<32 for c in version_id)):
  raise RecoveryBlocked('The object version is invalid.')
 if client is None:
  import boto3
  from botocore.config import Config
  endpoint=os.environ.get('NABU_BACKUP_ENDPOINT') or None
  if endpoint and not endpoint.startswith('https://'):raise RecoveryBlocked('Offsite retrieval requires HTTPS.')
  client=boto3.client('s3',endpoint_url=endpoint,region_name=os.environ.get('AWS_DEFAULT_REGION','us-east-1'),config=Config(connect_timeout=10,read_timeout=30,retries={'max_attempts':1}))
 target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
 parameters={'Bucket':bucket,'Key':remote_key}
 if version_id is not None:parameters['VersionId']=version_id
 with tempfile.TemporaryDirectory(prefix='nabu-cipher-fetch-',dir=target.parent) as folder:
  staging=Path(folder)/'snapshot.fernet';response=client.get_object(**parameters);body=response['Body']
  try:
   length=response.get('ContentLength')
   if type(length) is not int or not 0<length<=90*1024*1024:raise RecoveryBlocked('The encrypted object size is missing or outside the supported limit.')
   fd=os.open(staging,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600);total=0
   with os.fdopen(fd,'wb') as out:
    while True:
     data=body.read(1024*1024)
     if not data:break
     total+=len(data)
     if total>length or total>90*1024*1024:raise RecoveryBlocked('The encrypted object exceeded its declared size.')
     out.write(data)
   if total!=length or file_digest(staging)!=expected_sha256:raise RecoveryBlocked('The downloaded ciphertext does not match its separately retained record.')
   publish_new(staging,target)
  finally:body.close()
 return {'status':'ciphertext-retrieved','sha256':expected_sha256,'versionPinned':version_id is not None,
   'restored':False,'independentHostAcceptance':False}


def main():
 p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='action',required=True)
 export=sub.add_parser('export-authority');export.add_argument('--db',required=True,type=Path);export.add_argument('--out',required=True,type=Path)
 export.add_argument('--snapshot-sha256',required=True);export.add_argument('--source-identity',required=True);export.add_argument('--valid-seconds',type=int,default=3600)
 fetch=sub.add_parser('fetch');fetch.add_argument('--out',required=True,type=Path);fetch.add_argument('--remote-key',required=True);fetch.add_argument('--sha256',required=True);fetch.add_argument('--version-id')
 q=sub.add_parser('quarantine');q.add_argument('--backup',required=True,type=Path);q.add_argument('--out',required=True,type=Path);q.add_argument('--sha256',required=True);q.add_argument('--source-identity',required=True)
 r=sub.add_parser('reconcile');r.add_argument('--quarantined',required=True,type=Path);r.add_argument('--out',required=True,type=Path);r.add_argument('--authority',required=True,type=Path);r.add_argument('--authority-sha256',required=True);r.add_argument('--minimum-cutoff',type=int,required=True)
 args=p.parse_args();backup_key=os.environ.get('NABU_BACKUP_KEY','');authority_key=os.environ.get('NABU_RECOVERY_AUTHORITY_KEY','')
 try:
  if args.action in ('export-authority','reconcile') and (not authority_key or authority_key==backup_key):
   raise RecoveryBlocked('Set a private, separately retained NABU_RECOVERY_AUTHORITY_KEY distinct from the backup key.')
  if args.action=='export-authority':result=export_authority(args.db,args.out,authority_key=authority_key,snapshot_sha256=args.snapshot_sha256,source_identity=args.source_identity,valid_seconds=args.valid_seconds)
  elif args.action=='fetch':result=fetch_ciphertext(args.out,bucket=os.environ.get('NABU_BACKUP_BUCKET',''),remote_key=args.remote_key,expected_sha256=args.sha256,version_id=args.version_id)
  elif args.action=='quarantine':result=restore_quarantined(args.backup,args.out,backup_key=backup_key,expected_sha256=args.sha256,source_identity=args.source_identity)
  else:result=reconcile_authority(args.quarantined,args.out,authority_file=args.authority,authority_key=authority_key,authority_sha256=args.authority_sha256,minimum_cutoff=args.minimum_cutoff)
  print(json.dumps(result,indent=2));return 0
 except Exception as error:
  # Never echo SDK errors, private storage paths, hashes of credentials or keys.
  print(json.dumps({'status':'blocked-or-failed','action':args.action,'errorType':type(error).__name__,'message':str(error) if isinstance(error,RecoveryBlocked) else 'The recovery step did not complete; preserve the originals and inspect the private operator environment.','independentHostAcceptance':False}),file=sys.stderr);return 2
if __name__=='__main__':raise SystemExit(main())
