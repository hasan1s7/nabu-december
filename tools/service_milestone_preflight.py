#!/usr/bin/env python3
"""Read-only, content-free environment inspection for milestones 31/32/34/35."""
import argparse,json,os,platform,shutil,sys,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build_identity import runtime_identity
from lexa_provider import provider_capabilities

def inspect():
 names=['NABU_LEXA_PROVIDER','NABU_LEXA_ANTHROPIC_API_KEY','NABU_LEXA_MODEL','NABU_LEXA_ALLOWED_MODELS','NABU_LEXA_OPERATING_POLICY','NABU_LEXA_OPERATING_LEDGER',
  'NABU_ORIGIN','RENDER_EXTERNAL_URL','NABU_BACKUP_BUCKET','NABU_BACKUP_KEY','NABU_BACKUP_ENDPOINT','NABU_RECOVERY_AUTHORITY_KEY','AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_SESSION_TOKEN']
 caps=provider_capabilities()
 return {'schemaVersion':1,'observedAtEpoch':int(time.time()),'build':runtime_identity(),'environment':{'platform':platform.platform(),'python':platform.python_version()},
  'configurationPresence':{k:bool(os.environ.get(k)) for k in names},'executables':{k:bool(shutil.which(k)) for k in ['docker','podman','aws','ssh','python3','node']},
  'providerCapabilities':caps,'networkRequests':0,'providerCalls':0,'externalAcceptance':{'providerConfiguration':False,'liveHelp':False,'hosted':False,'independentOffsiteRestore':False},
  'remainingDependencies':{'31':['Explicit operator-approved provider/model and source rights scope.','Server-side provider credential.','Approved finite request/reservation scope and verified provider-side spend limit.'],
   '32':['Run the complete permitted acceptance set with the live provider.','Observe usable output and explanation language; preserve unreviewed labels.'],
   '34':['Owned HTTPS origin and permitted deployment account.','Persistent writable storage with verified ownership; server-side secrets.','Actual deployed identity, restart, account/extension and rollback acceptance.'],
   '35':['Private encrypted offsite object store, separately retained keys/digests and independent host.','Authenticated current authority record at or after the incident/change cutoff.','Actual restored-service, deletion/credential/permission and browser-outbox reconciliation evidence.']}}

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,required=True);a=p.parse_args();r=inspect();a.output.parent.mkdir(parents=True,exist_ok=True)
 with a.output.open('x') as f:json.dump(r,f,indent=2)
 print(json.dumps({'status':'inspection-complete-external-gates-unaccepted','networkRequests':0,'providerCalls':0,'externalAcceptance':r['externalAcceptance']}))
if __name__=='__main__':main()
