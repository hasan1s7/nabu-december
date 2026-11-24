"""Synthetic HTTP/storage tests; no provider, hosted account or offsite host used."""
from copy import deepcopy
from io import BytesIO
from pathlib import Path
import hashlib,json
import httpx
import pytest
from test_provider_operating_policy import configured,CONFIG,TEXT,SHA,document
from tools.verify_live_help_milestone import run_probe as help_probe, MILESTONE_HELP_TASKS
from tools.verify_hosted_milestone import run_probe as hosted_probe,validate_manifest
from tools.offsite_recovery_milestone import fetch_ciphertext
from recovery_quarantine import RecoveryBlocked

ROOT=Path(__file__).resolve().parents[1]

def cases(tmp_path):
 source=json.loads((ROOT/'docs/milestones-31-40/services/HELP_ACCEPTANCE_SET.json').read_text())
 source['cases']=[row for row in source['cases'] if row['sourceRef']['language']=='en']
 for row in source['cases']:
  row.update(sourceText=TEXT,sourceDigest=SHA,outputLanguage='de',items=[{'id':'selected','start':6,'end':11,'text':'water'}])
 path=tmp_path/'cases.json';path.write_text(json.dumps(source));return path

def test_live_help_default_never_calls_even_with_valid_credentials_and_policy(tmp_path):
 config=configured(tmp_path,maxRequests=4,spendingLimitMicroUsd=400)
 r=help_probe(cases(tmp_path),tmp_path/'evidence',config=config,transport=httpx.MockTransport(lambda _:pytest.fail('network')))
 assert r['status']=='blocked' and r['generationAttempts']==0 and not r['liveIntegrationVerified']

def test_live_help_refuses_legacy_unscoped_configuration(tmp_path):
 r=help_probe(cases(tmp_path),tmp_path/'evidence',execute=True,config=CONFIG,transport=httpx.MockTransport(lambda _:pytest.fail('network')))
 assert r['status']=='blocked' and r['generationAttempts']==0

def test_all_four_help_types_bound_and_fixture_output_never_claims_live_or_qualified_acceptance(tmp_path):
 config=configured(tmp_path,maxRequests=4,spendingLimitMicroUsd=400);seen=[]
 def respond(request):
  sent=json.loads(json.loads(request.content)['messages'][0]['content']);task=sent['task'];seen.append(task)
  if task=='term-cards':payload={'card':{'v':10,'r':'','m':'Unreviewed fixture','l':'','pos':'','d':[],'root':'','rm':'','f':'','c':'','n':'','h':'','p':[]}}
  elif task=='context-analysis':payload={'analysis':{'v':10,'m':'Unreviewed fixture','s':'','i':''}}
  elif task=='line-translations':payload={'translation':'Unreviewed fixture'}
  else:payload={'answer':'Unreviewed fixture'}
  return httpx.Response(200,json={'type':'message','role':'assistant','model':'claude-returned-test','stop_reason':'end_turn','content':[{'type':'text','text':json.dumps({'items':[{'id':'selected',**payload}]})}]})
 r=help_probe(cases(tmp_path),tmp_path/'evidence',execute=True,config=config,transport=httpx.MockTransport(respond))
 assert r['status']=='fixture-structural-checks-passed' and len(r['checks'])==4 and len(set(seen))==4
 assert not r['liveIntegrationVerified'] and not r['qualifiedReview'] and not r['usableOutputObserved']
 assert all(x['outputLanguage']=='de' and x['itemIds']==['selected'] for x in r['checks'])
 assert set(seen)==MILESTONE_HELP_TASKS==set(r['requiredHelpTasks'])
 assert 'contextual-grammar' not in seen
 assert r['ledger']['amountReservedMicroUsd']==400

def test_legacy_help_milestone_does_not_silently_adopt_an_added_provider_task(tmp_path):
 import lexa_provider
 assert 'contextual-grammar' in lexa_provider.TASKS
 # Even an explicitly broader synthetic policy does not widen this milestone.
 config=configured(tmp_path,maxRequests=5,spendingLimitMicroUsd=500,tasks=list(lexa_provider.TASKS))
 policy_before=Path(config.operating_policy_path).read_bytes()
 path=cases(tmp_path);value=json.loads(path.read_text())
 contextual=deepcopy(value['cases'][0])
 contextual.update(id='new-contextual-case',task='contextual-grammar')
 contextual.pop('question',None)
 value['cases'].append(contextual);path.write_text(json.dumps(value))
 report=help_probe(path,tmp_path/'evidence',execute=True,config=config,
  transport=httpx.MockTransport(lambda _:pytest.fail('Expanded acceptance scope dispatched')))
 assert report['status']=='blocked' and report['generationAttempts']==0
 assert set(report['requiredHelpTasks'])==MILESTONE_HELP_TASKS
 assert not report['liveIntegrationVerified'] and not report['humanLearningEvidence']
 assert not Path(config.operating_ledger_path).exists()
 assert Path(config.operating_policy_path).read_bytes()==policy_before

def deployment():
 return {'schemaVersion':1,'ownerReference':'fixture operator only','origin':'https://fixture.invalid','persistentMount':'/data','databasePath':'/data/nabu.sqlite3','secretStoreReference':'fixture private store',
  'rollback':{'sourceBundleSha256':'a'*64,'databaseSnapshotSha256':'b'*64,'instructionsReference':'synthetic rollback record'},'build':{'buildId':'fixture-build','sourceFingerprint':'c'*64}}

def test_hosted_no_manifest_and_no_probe_make_no_network_claims():
 r=hosted_probe(None,probe=True,transport=httpx.MockTransport(lambda _:pytest.fail('network')))
 assert r['status']=='blocked' and r['networkRequests']==0 and not r['hostedAccepted']
 r=hosted_probe(deployment(),transport=httpx.MockTransport(lambda _:pytest.fail('network')))
 assert r['status']=='blocked' and r['networkRequests']==0

@pytest.mark.parametrize('change',[{'origin':'http://public.invalid'},{'origin':'https://user:secret@host.invalid'},{'origin':'https://host.invalid/path'},{'databasePath':'/tmp/ephemeral.sqlite3'},{'secretStoreReference':None}])
def test_hosted_manifest_rejects_unusable_declarations(change):
 value=deployment();value.update(change)
 with pytest.raises(ValueError):validate_manifest(value)

def test_hosted_http_contract_does_not_certify_storage_accounts_extension_or_tls_with_fixture():
 d=deployment();build={**d['build'],'integrityStatus':'matched'};instance={'installationId':'fixture-install','instanceId':'fixture-process'}
 def respond(request):
  if request.url.path=='/api/health':return httpx.Response(200,json={'build':build,**instance})
  if request.url.path=='/build-info.json':return httpx.Response(200,json=build)
  if request.url.path=='/api/diagnostics':return httpx.Response(200,json={'build':build,'productMode':None,**instance})
  return httpx.Response(200,text='fixture',headers={'strict-transport-security':'max-age=31536000','content-security-policy':"script-src 'self'",'x-content-type-options':'nosniff'})
 r=hosted_probe(d,probe=True,transport=httpx.MockTransport(respond))
 assert r['status']=='fixture-http-contract-passed' and r['networkRequests']==4
 assert not r['hostedAccepted'] and not r['persistentStorageObserved'] and not r['accountAcceptance'] and not r['installedExtensionAcceptance']

def test_hosted_identity_mismatch_fails_without_acceptance():
 r=hosted_probe(deployment(),probe=True,transport=httpx.MockTransport(lambda _:httpx.Response(200,json={'build':{'integrityStatus':'mismatch'}})))
 assert r['status']=='failed' and not r['hostedAccepted']

class Storage:
 def __init__(self,data):self.data=data;self.calls=[];self.body=None
 def get_object(self,**kwargs):
  self.calls.append(kwargs);self.body=BytesIO(self.data);return {'Body':self.body,'ContentLength':len(self.data)}

def test_ciphertext_fetch_pins_version_digest_and_new_destination(tmp_path):
 payload=b'encrypted-object-fixture';client=Storage(payload);sha=hashlib.sha256(payload).hexdigest();target=tmp_path/'cipher.fernet'
 r=fetch_ciphertext(target,bucket='fixture',remote_key='nabu/fixture.sqlite3.fernet',expected_sha256=sha,version_id='version-7',client=client)
 assert target.read_bytes()==payload and r['versionPinned'] and not r['restored'] and not r['independentHostAcceptance']
 assert client.calls==[{'Bucket':'fixture','Key':'nabu/fixture.sqlite3.fernet','VersionId':'version-7'}] and client.body.closed
 with pytest.raises(FileExistsError):fetch_ciphertext(target,bucket='fixture',remote_key='nabu/fixture.sqlite3.fernet',expected_sha256=sha,client=client)
 assert len(client.calls)==1

def test_tampered_ciphertext_does_not_publish_and_closes_remote_body(tmp_path):
 client=Storage(b'corrupt');target=tmp_path/'cipher.fernet'
 with pytest.raises(RecoveryBlocked):fetch_ciphertext(target,bucket='fixture',remote_key='nabu/fixture.sqlite3.fernet',expected_sha256='a'*64,client=client)
 assert not target.exists() and client.body.closed and not list(tmp_path.glob('nabu-cipher-fetch-*'))

def test_oversized_ciphertext_rejected_before_body_read(tmp_path):
 class Huge:
  def get_object(self,**kwargs):
   class Body:
    def read(self,*args):pytest.fail('oversized body read')
    def close(self):pass
   return {'Body':Body(),'ContentLength':90*1024*1024+1}
 with pytest.raises(RecoveryBlocked):fetch_ciphertext(tmp_path/'out',bucket='fixture',remote_key='nabu/f.sqlite3.fernet',expected_sha256='a'*64,client=Huge())
