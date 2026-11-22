"""Operator authorization, exact scope and durable budget; synthetic transports only."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
import hashlib,json,sqlite3,time
from pathlib import Path
import sys
import httpx
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import provider_policy as policy
from lexa_provider import ProviderConfig,ProviderError,generate,provider_capabilities,same_provider_configuration

TEXT='water water'
SHA=hashlib.sha256(TEXT.encode()).hexdigest()
CONFIG=ProviderConfig(provider='anthropic',api_key='test-only-not-live',model='claude-test-model',allowed_models=('claude-test-model',))

def document(**changes):
 d={'schemaVersion':1,'enabled':True,'id':'synthetic-scope','approvedBy':'fixture operator','approvalReference':'synthetic test only',
    'expiresAt':int(time.time())+3600,'provider':'anthropic','model':CONFIG.model,'returnedModels':['claude-returned-test'],
    'sourceScope':[{'sha256':SHA,'language':'en','rightsBasis':'authored test fixture','approvalReference':'synthetic test only'}],
    'tasks':['term-cards','context-analysis','line-translations','question'],'outputLanguages':['de','en'],
    'maxRequests':3,'spendingLimitMicroUsd':300,'reservePerRequestMicroUsd':100,'providerSpendLimitEvidence':'synthetic assertion; not a live provider setting'}
 d.update(changes);return d

def configured(tmp_path,**changes):
 p=tmp_path/'policy.json';p.write_text(json.dumps(document(**changes)))
 return replace(CONFIG,operating_policy_path=str(p),operating_ledger_path=str(tmp_path/'private'/'ledger.sqlite3'))

def request(config=CONFIG,**updates):
 d={'task':'question','source_ref':{'contentId':'source:fixture','version':1,'language':'en'},'source_text':TEXT,'source_digest':SHA,
    'items':[{'id':'second','start':6,'end':11,'text':'water'}],'output_language':'de','question':'Explain this occurrence.','config':config}
 d.update(updates);return d

def reply(request,model='claude-returned-test'):
 return httpx.Response(200,json={'type':'message','role':'assistant','model':model,'stop_reason':'end_turn',
    'content':[{'type':'text','text':json.dumps({'items':[{'id':'second','answer':'Synthetic answer, unreviewed.'}]})}],
    'usage':{'input_tokens':1,'output_tokens':1}})

def loaded(c):return policy.load_policy(c.operating_policy_path,provider=c.provider,model=c.model)

def test_existing_config_remains_available_but_explicitly_not_scoped_or_live_accepted():
 c=provider_capabilities(CONFIG)
 assert c['available'] and c['operatingPolicy']['status']=='legacy-unscoped'
 assert not c['operatingPolicy']['enforced'] and not c['operatingPolicy']['liveAcceptanceEligible']
 assert not c['liveProviderVerified']

def test_scoped_exact_occurrence_has_identity_and_durable_reservation_without_content_leaks(tmp_path):
 c=configured(tmp_path)
 before=provider_capabilities(c)
 output=generate(**request(c),transport=httpx.MockTransport(reply))
 after=provider_capabilities(c)
 assert same_provider_configuration(before,after) # Budget activity cannot falsely look like a provider change mid-job.
 assert after['operatingPolicy']['remainingRequests']==2
 assert output['provenance']['sourceDigest']==SHA
 assert output['provenance']['returnedModel']=='claude-returned-test'
 assert output['provenance']['reviewStatus']=='unreviewed'
 assert output['provenance']['operatingPolicy']['reservedMicroUsd']==100
 assert not output['provenance']['operatingPolicy']['actualBillingMeasured']
 report=policy.ledger_summary(c.operating_ledger_path,loaded(c))
 assert report['requestsReserved']==1 and report['amountReservedMicroUsd']==100 and report['states']=={'completed':1}
 raw=Path(c.operating_ledger_path).read_bytes()
 for secret in [TEXT.encode(),CONFIG.api_key.encode(),b'Explain this occurrence.']:
  assert secret not in raw

@pytest.mark.parametrize('update',[{'source_ref':{'contentId':'source:fixture','version':1,'language':'ar'}},{'output_language':'fr'},{'source_text':'other other','source_digest':hashlib.sha256(b'other other').hexdigest(),'items':[{'id':'second','start':6,'end':11,'text':'other'}]}])
def test_unpermitted_scope_never_dispatches_or_reserves(tmp_path,update):
 c=configured(tmp_path)
 with pytest.raises(ProviderError) as error:
  generate(**request(c,**update),transport=httpx.MockTransport(lambda _:pytest.fail('network called')))
 assert error.value.code=='source_scope_not_permitted'
 assert not Path(c.operating_ledger_path).exists()

def test_exact_returned_model_rejected_and_reserved_cost_not_refunded(tmp_path):
 c=configured(tmp_path,maxRequests=1,spendingLimitMicroUsd=100)
 with pytest.raises(ProviderError) as error:
  generate(**request(c),transport=httpx.MockTransport(lambda r:reply(r,'claude-unapproved')))
 assert error.value.code=='returned_model_not_permitted' and error.value.uncertain
 with pytest.raises(ProviderError) as repeated:
  generate(**request(c),transport=httpx.MockTransport(lambda _:pytest.fail('second paid call')))
 assert repeated.value.code=='operating_budget_exhausted'
 assert policy.ledger_summary(c.operating_ledger_path,loaded(c))['states']=={'uncertain':1}

def test_timeout_reservation_survives_fresh_config_and_never_automatically_retries(tmp_path):
 c=configured(tmp_path,maxRequests=1)
 calls=[]
 def timeout(r):
  calls.append(r);raise httpx.ReadTimeout('private provider detail')
 with pytest.raises(ProviderError) as error:generate(**request(c),transport=httpx.MockTransport(timeout))
 assert error.value.uncertain and len(calls)==1
 new=replace(c)
 with pytest.raises(ProviderError) as again:generate(**request(new),transport=httpx.MockTransport(lambda _:pytest.fail('retry')))
 assert again.value.code=='operating_budget_exhausted'
 assert policy.ledger_summary(c.operating_ledger_path,loaded(c))['amountReservedMicroUsd']==100

def test_concurrent_reservations_cannot_exceed_declared_limit(tmp_path):
 c=configured(tmp_path,maxRequests=20,spendingLimitMicroUsd=300)
 p=loaded(c)
 def reserve(_):
  try:return policy.reserve(p,c.operating_ledger_path)
  except policy.PolicyError as e:return e.code
 with ThreadPoolExecutor(max_workers=8) as pool:results=list(pool.map(reserve,range(20)))
 assert results.count('operating_budget_exhausted')==17
 assert policy.ledger_summary(c.operating_ledger_path,p)['requestsReserved']==3

def test_policy_edit_cannot_reset_existing_id_or_budget(tmp_path):
 c=configured(tmp_path);p=loaded(c);policy.reserve(p,c.operating_ledger_path)
 d=document(maxRequests=100);Path(c.operating_policy_path).write_text(json.dumps(d))
 with pytest.raises(policy.PolicyError) as e:policy.reserve(loaded(c),c.operating_ledger_path)
 assert e.value.code=='operating_policy_changed'

@pytest.mark.parametrize('change',[{'enabled':False},{'expiresAt':0},{'approvedBy':''},{'providerSpendLimitEvidence':''},{'spendingLimitMicroUsd':0},{'maxRequests':True},{'returnedModels':[{}]},{'sourceScope':[{'sha256':SHA,'language':[],'rightsBasis':'x','approvalReference':'x'}]},{'tasks':['other']}])
def test_invalid_or_disabled_policy_is_actionably_unavailable_and_never_dispatches(tmp_path,change):
 c=configured(tmp_path,**change);caps=provider_capabilities(c)
 assert not caps['available'] and not caps['operatingPolicy']['liveAcceptanceEligible']
 with pytest.raises(ProviderError):generate(**request(c),transport=httpx.MockTransport(lambda _:pytest.fail('network')))
 assert not Path(c.operating_ledger_path).exists()

def test_expiry_checked_again_between_validation_and_reservation(tmp_path,monkeypatch):
 c=configured(tmp_path);p=loaded(c)
 monkeypatch.setattr(policy.time,'time',lambda:p.document['expiresAt']+1)
 with pytest.raises(policy.PolicyError) as error:policy.reserve(p,c.operating_ledger_path)
 assert error.value.code=='operating_policy_expired'
 assert policy.ledger_summary(c.operating_ledger_path,p)['requestsReserved']==0


def test_read_only_capabilities_report_exhaustion_restart_policy_conflict_and_bad_ledger(tmp_path):
 c=configured(tmp_path,maxRequests=1,spendingLimitMicroUsd=100)
 initial=provider_capabilities(c)
 assert initial['operatingPolicy']['dispatchAvailable'] and not Path(c.operating_ledger_path).exists()
 generate(**request(c),transport=httpx.MockTransport(reply))
 exhausted=provider_capabilities(replace(c))
 assert exhausted['configured'] and not exhausted['available'] and not exhausted['operatingPolicy']['dispatchAvailable']
 assert exhausted['operatingPolicy']['status']=='budget-exhausted'
 assert exhausted['operatingPolicy']['remainingRequests']==0
 assert same_provider_configuration(initial,exhausted)
 Path(c.operating_policy_path).write_text(json.dumps(document(maxRequests=2,spendingLimitMicroUsd=100)))
 conflict=provider_capabilities(c)
 assert not conflict['available'] and conflict['operatingPolicy']['reasonCode']=='operating_policy_changed'
 Path(c.operating_ledger_path).write_bytes(b'not a sqlite database')
 broken=provider_capabilities(c)
 assert not broken['available'] and broken['operatingPolicy']['reasonCode']=='operating_ledger_unavailable'


from test_social import env

def test_actual_job_finishes_last_permitted_call_then_rejects_new_admission(env,tmp_path,monkeypatch):
 import lexa_provider as adapter
 from test_lexa_backend import save,document as source_document,job,key,ok
 app,new,_=env
 c=configured(tmp_path,maxRequests=1,spendingLimitMicroUsd=100)
 values={'NABU_LEXA_PROVIDER':'anthropic','NABU_LEXA_ANTHROPIC_API_KEY':c.api_key,'NABU_LEXA_MODEL':c.model,
  'NABU_LEXA_ALLOWED_MODELS':c.model,'NABU_LEXA_OPERATING_POLICY':c.operating_policy_path,'NABU_LEXA_OPERATING_LEDGER':c.operating_ledger_path}
 for k,v in values.items():monkeypatch.setenv(k,v)
 calls=[]
 async def synthetic_send(body,config,transport):
  calls.append(body)
  return json.dumps({'type':'message','role':'assistant','model':'claude-returned-test','stop_reason':'end_turn',
   'content':[{'type':'text','text':json.dumps({'items':[{'id':'second','answer':'Synthetic unreviewed help.'}]})}],
   'usage':{'input_tokens':1,'output_tokens':1}}).encode(),'fixture'
 monkeypatch.setattr(adapter,'_send',synthetic_send)
 a=new('policy_last_call')
 doc=save(a,[source_document(language='English',text=TEXT)])['state']['texts'][0]
 pending=job(a,doc,task='question',question='Explain this occurrence.',outputLanguage='de',items=[{'id':'second','start':6,'end':11}])
 result=ok(a.post('/api/lexa/jobs/'+pending['id']+'/run',json={'requestId':key(),'expectedRevision':pending['revision']}))['job']
 assert result['status']=='completed' and result['historicalResultVerified'] and len(calls)==1
 caps=ok(a.get('/api/lexa/capabilities'))
 assert caps['provider']['operatingPolicy']['status']=='budget-exhausted'
 second=a.post('/api/lexa/jobs',json={'requestId':key(),'documentId':doc['_nabu']['documentId'],'expectedRevision':doc['_nabu']['revision'],
  'task':'question','question':'Explain again.','outputLanguage':'de','items':[{'id':'second','start':6,'end':11}]})
 assert second.status_code==503 and len(calls)==1
