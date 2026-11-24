#!/usr/bin/env python3
"""Opt-in scoped live Lexa probe. Default invocation makes zero provider calls.

Credentials remain in server-side environment variables. Both --execute and a
valid operating policy are required. The output directory is new/private. A
structural pass still requires observed usable output and qualified review is
separate. Deterministic test transport injection is never exposed on the CLI.
"""
from __future__ import annotations
import argparse,hashlib,json,os,sys,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lexa_provider as provider
from provider_policy import load_policy,ledger_summary,PolicyError
from build_identity import runtime_identity


# Milestones 31/32 authorize an explicit four-task acceptance set. Adding an
# adapter capability must not expand this probe's scope or spending implicitly.
MILESTONE_HELP_TASKS = frozenset(('term-cards', 'context-analysis', 'line-translations', 'question'))


def read_cases(path):
 d=json.loads(Path(path).read_text())
 if not isinstance(d,dict) or set(d)!={'schemaVersion','cases'} or d['schemaVersion']!=1 or not isinstance(d['cases'],list) or not 1<=len(d['cases'])<=100:
  raise ValueError('Use a bounded version-1 acceptance set.')
 seen=set();cases=[]
 for case in d['cases']:
  required={'id','task','sourceRef','sourceText','sourceDigest','items','outputLanguage'}
  if not isinstance(case,dict) or not required<=set(case) or set(case)-required-{'question','sourceVariety'} or not isinstance(case['id'],str) or not case['id'] or case['id'] in seen:
   raise ValueError('Acceptance case identity/fields are invalid.')
  seen.add(case['id'])
  args={'task':case['task'],'source_ref':case['sourceRef'],'source_text':case['sourceText'],'source_digest':case['sourceDigest'],
        'items':case['items'],'output_language':case['outputLanguage'],'question':case.get('question'),'source_variety':case.get('sourceVariety')}
  provider._validate_input(**args)
  cases.append((case['id'],args))
 if {args['task'] for _,args in cases}!=MILESTONE_HELP_TASKS:raise ValueError('Acceptance set must exercise exactly the four help types defined by milestones 31 and 32.')
 return cases


def run_probe(cases_path,output,*,execute=False,config=None,transport=None):
 output=Path(output).resolve();output.mkdir(parents=True,exist_ok=False,mode=0o700)
 config=config or provider.ProviderConfig.from_env();caps=provider.provider_capabilities(config)
 report={'schemaVersion':1,'milestones':[31,32],'observedAtEpoch':int(time.time()),'status':'blocked','build':runtime_identity(),
   'requiredHelpTasks':sorted(MILESTONE_HELP_TASKS),
   'providerCapabilities':caps,'generationAttempts':0,'externalExecution':'not-dispatched','checks':[],'liveIntegrationVerified':False,'qualifiedReview':False,
   'usableOutputObserved':False,'humanLearningEvidence':False,'desktopAcceptanceChanged':False,
   'transportScope':'deterministic-fixture' if transport is not None else 'provider-network'}
 blocked=[]
 if not execute:blocked.append('Explicit --execute authorization has not been supplied.')
 if not caps['available']:blocked.append('The provider credential/model configuration is disabled or unavailable.')
 if not caps['operatingPolicy']['enforced'] or not caps['operatingPolicy']['liveAcceptanceEligible']:blocked.append('An approved operating policy and private durable reservation ledger are required.')
 if not cases_path:blocked.append('An explicit permitted acceptance set is required.')
 try:
  cases=read_cases(cases_path) if cases_path else []
  if not blocked:
   policy=load_policy(config.operating_policy_path,provider=config.provider,model=config.model)
   for _,args in cases:policy.check_scope(task=args['task'],source_digest=args['source_digest'],source_language=args['source_ref']['language'],output_language=args['output_language'])
   before=ledger_summary(config.operating_ledger_path,policy)
   if before['requestsReserved']+len(cases)>policy.document['maxRequests'] or before['amountReservedMicroUsd']+len(cases)*policy.document['reservePerRequestMicroUsd']>policy.document['spendingLimitMicroUsd']:
    blocked.append('The remaining reservation scope does not cover the entire acceptance set.')
  report['acceptanceSetCases']=len(cases)
  if blocked:
   report['remainingDependencies']=blocked
  else:
   for identifier,args in cases:
    try:
     report['generationAttempts']+=1
     report['externalExecution']='fixture-only' if transport is not None else 'may-have-incurred-cost'
     result=provider.generate(**args,config=config,transport=transport)
     # Persist unreviewed output privately for an operator's usable-output review.
     filename=hashlib.sha256(identifier.encode()).hexdigest()+'.json'
     fd=os.open(output/filename,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
     with os.fdopen(fd,'w') as f:json.dump({'caseId':identifier,'result':result},f,ensure_ascii=False,indent=2)
     p=result['provenance']
     report['checks'].append({'caseId':identifier,'task':args['task'],'status':'structurally-verified-unreviewed',
       'sourceRef':p['sourceRef'],'sourceDigest':p['sourceDigest'],'outputLanguage':p['outputLanguage'],
       'configuredModel':p['configuredModel'],'returnedModel':p['returnedModel'],'outputHash':p['outputHash'],
       'itemIds':[x['id'] for x in result['items']],'privateOutputFile':filename,
       'qualifiedReview':False,'usableOutputObserved':False})
    except provider.ProviderError as error:
     report['checks'].append({'caseId':identifier,'task':args['task'],'status':'uncertain' if error.uncertain else 'failed',
        'code':error.code,'message':error.message,'automaticRetry':False})
     report['status']='uncertain' if error.uncertain else 'failed';break
   else:
    report['status']='fixture-structural-checks-passed' if transport is not None else 'live-structural-checks-passed-awaiting-output-review'
    report['liveIntegrationVerified']=transport is None
    report['remainingDependencies']=['Observe usable, applicable output for every case; record explanation-language review.','Qualified language/assessment review and human-learning evidence remain separate gates.']
   report['ledger']=ledger_summary(config.operating_ledger_path,policy)
 except (ValueError,PolicyError,OSError) as error:
  report['remainingDependencies']=['Acceptance configuration could not be validated; no further request was attempted.']
  report['errorType']=type(error).__name__
 fd=os.open(output/'results.json',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'w') as f:json.dump(report,f,indent=2)
 return report


def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--cases',type=Path);parser.add_argument('--output',required=True,type=Path)
 parser.add_argument('--execute',action='store_true',help='Explicitly authorize scoped provider requests; may incur cost.')
 args=parser.parse_args();r=run_probe(args.cases,args.output,execute=args.execute)
 print(json.dumps({'status':r['status'],'generationAttempts':r['generationAttempts'],'externalExecution':r['externalExecution'],'liveIntegrationVerified':r['liveIntegrationVerified'],'qualifiedReview':False}))
 return 0 if r['liveIntegrationVerified'] else 2
if __name__=='__main__':raise SystemExit(main())
