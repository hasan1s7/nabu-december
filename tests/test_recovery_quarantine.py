"""Synthetic current-authority recovery; no offsite host or live credentials."""
from contextlib import closing
from pathlib import Path
import json,sqlite3,time
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from server import create_app,password_hash,password_matches
from backup_service import backup,encrypt_snapshot,file_digest
from recovery_quarantine import export_authority,restore_quarantined,reconcile_authority,assert_startable,RecoveryBlocked

@pytest.fixture
def recovery(tmp_path,monkeypatch):
 monkeypatch.setenv('NABU_BACKUP_ENABLED','false');monkeypatch.setenv('NABU_LEXA_PROVIDER','disabled')
 db=tmp_path/'live.sqlite3';old='old-test-password-123';new='new-test-password-456'
 with TestClient(create_app(db,'http://testserver',invite='',translation_key='')):pass
 with closing(sqlite3.connect(db)) as c:
  c.execute('PRAGMA foreign_keys=ON')
  for uid in ['alice','bob','deleted']:
   c.execute('INSERT INTO users VALUES(?,?,?,?)',(uid,uid,password_hash(old),int(time.time())))
  c.execute("INSERT INTO decision_tenants VALUES('team','Synthetic team','alice')")
  c.execute("INSERT INTO decision_memberships VALUES('team','alice','owner')")
  c.execute("INSERT INTO decision_memberships VALUES('team','bob','member')")
  # Plain fixture payloads, not assertions of real learner quality.
  c.execute("INSERT INTO cloud_cards VALUES('alice','kept','kept','{}',1)")
  c.execute("INSERT INTO cloud_cards VALUES('alice','later-deleted','later-deleted','{}',1)")
  c.execute("INSERT INTO cloud_cards VALUES('bob','private','private','{}',1)")
  c.commit()
 snapshot=tmp_path/'snapshot.sqlite3';backup(db,snapshot)
 key=Fernet.generate_key().decode();authority_key=Fernet.generate_key().decode()
 encrypted=tmp_path/'snapshot.fernet';encrypt_snapshot(snapshot,encrypted,key);digest=file_digest(encrypted)
 with closing(sqlite3.connect(db)) as c:
  c.execute('PRAGMA foreign_keys=ON')
  c.execute("UPDATE users SET password_hash=? WHERE id='alice'",(password_hash(new),))
  c.execute("DELETE FROM users WHERE id='deleted'")
  c.execute("DELETE FROM cloud_cards WHERE owner_id='alice' AND identity='later-deleted'")
  c.execute("DELETE FROM decision_memberships WHERE user_id='bob'")
  c.commit()
 authority=tmp_path/'authority.fernet'
 authority_receipt=export_authority(db,authority,authority_key=authority_key,snapshot_sha256=digest,source_identity='fixture-source')
 quarantine=tmp_path/'quarantined.sqlite3'
 restore_quarantined(encrypted,quarantine,backup_key=key,expected_sha256=digest,source_identity='fixture-source')
 return dict(db=db,old=old,new=new,key=key,authority_key=authority_key,authority=authority,authority_receipt=authority_receipt,
   encrypted=encrypted,digest=digest,quarantine=quarantine,tmp=tmp_path)

def reconcile(r,**updates):
 kwargs=dict(authority_file=r['authority'],authority_key=r['authority_key'],authority_sha256=r['authority_receipt']['cipherSha256'],minimum_cutoff=r['authority_receipt']['authorityCutoffEpoch'])
 kwargs.update(updates)
 return reconcile_authority(r['quarantine'],r['tmp']/'service.sqlite3',**kwargs)

def test_quarantined_database_rejects_application_start_and_old_passwords(recovery):
 r=recovery
 with pytest.raises(RuntimeError,match='quarantined'):
  with TestClient(create_app(r['quarantine'],'http://testserver',invite='',translation_key='')):pass
 with closing(sqlite3.connect(r['quarantine'])) as c:
  for (stored,) in c.execute('SELECT password_hash FROM users'):assert not password_matches(r['old'],stored)
  assert c.execute('SELECT COUNT(*) FROM users').fetchone()[0]==3

def test_authenticated_current_state_prevents_password_account_data_and_permission_resurrection(recovery):
 r=recovery;before=file_digest(r['quarantine']);report=reconcile(r)
 assert report['serveAllowed'] and report['originalQuarantinePreserved'] and not report['independentHostAcceptance']
 assert file_digest(r['quarantine'])==before
 with closing(sqlite3.connect(r['tmp']/'service.sqlite3')) as c:
  assert_startable(c)
  assert not c.execute("SELECT 1 FROM users WHERE id='deleted'").fetchone()
  assert not c.execute("SELECT 1 FROM cloud_cards WHERE identity='later-deleted'").fetchone()
  assert c.execute("SELECT 1 FROM cloud_cards WHERE identity='kept'").fetchone()
  assert not c.execute("SELECT 1 FROM decision_memberships WHERE user_id='bob'").fetchone()
  assert c.execute("SELECT role FROM decision_memberships WHERE user_id='alice'").fetchone()==('owner',)
  stored=c.execute("SELECT password_hash FROM users WHERE id='alice'").fetchone()[0]
  assert password_matches(r['new'],stored) and not password_matches(r['old'],stored)
 # Actual service starts with reconciled current credentials; old password fails.
 with TestClient(create_app(r['tmp']/'service.sqlite3','http://testserver',invite='',translation_key='')) as client:
  bad=client.post('/api/login',headers={'origin':'http://testserver'},json={'handle':'alice','password':r['old']})
  assert bad.status_code in (401,403)
  good=client.post('/api/login',headers={'origin':'http://testserver'},json={'handle':'alice','password':r['new']})
  assert good.status_code==200

@pytest.mark.parametrize('condition',['wrong-key','bad-digest','stale-cutoff','expired','other-source','other-snapshot','missing-authority'])
def test_missing_stale_misbound_or_invalid_authority_never_publishes_service_copy(recovery,condition):
 r=recovery;before=file_digest(r['quarantine']);kwargs={}
 if condition=='wrong-key':kwargs['authority_key']=Fernet.generate_key().decode()
 elif condition=='bad-digest':kwargs['authority_sha256']='0'*64
 elif condition=='stale-cutoff':kwargs['minimum_cutoff']=r['authority_receipt']['authorityCutoffEpoch']+1
 elif condition=='missing-authority':kwargs['authority_file']=r['tmp']/'missing.fernet'
 else:
  f=Fernet(r['authority_key'].encode());data=json.loads(f.decrypt(r['authority'].read_bytes()))
  if condition=='expired':data['expiresAtEpoch']=int(time.time())-1
  elif condition=='other-source':data['sourceIdentity']='wrong-source'
  else:data['snapshotCipherSha256']='0'*64
  r['authority'].write_bytes(f.encrypt(json.dumps(data).encode()));kwargs['authority_sha256']=file_digest(r['authority'])
 with pytest.raises((RecoveryBlocked,OSError)):reconcile(r,**kwargs)
 assert not (r['tmp']/'service.sqlite3').exists() and file_digest(r['quarantine'])==before

def test_interrupted_reconciliation_preserves_quarantine_and_previous_usable_database(recovery,monkeypatch):
 import recovery_quarantine as module
 r=recovery;before=file_digest(r['quarantine'])
 def interrupted(*args,**kwargs):raise OSError('synthetic interrupted publication')
 monkeypatch.setattr(module,'publish_new',interrupted)
 with pytest.raises(OSError):reconcile(r)
 assert file_digest(r['quarantine'])==before and not (r['tmp']/'service.sqlite3').exists()
 assert not list(r['tmp'].glob('nabu-reconcile-*'))

def test_existing_destination_is_never_overwritten(recovery):
 r=recovery;target=r['tmp']/'service.sqlite3';target.write_bytes(b'previous usable database placeholder')
 with pytest.raises(FileExistsError):reconcile(r)
 assert target.read_bytes()==b'previous usable database placeholder'

def test_encrypted_authority_does_not_expose_source_text_or_password_hashes(recovery):
 r=recovery;raw=r['authority'].read_bytes()
 assert b'pbkdf2_sha256' not in raw and b'alice' not in raw and b'currentUsers' not in raw
 assert r['authority_receipt']['containsSensitiveCredentialHashes'] and not r['authority_receipt']['independentRetentionVerified']


def test_prior_delivered_server_rejects_quarantine_before_serving(recovery,tmp_path):
 import os,subprocess,sys,tarfile
 root=Path(__file__).resolve().parents[1]
 archive=tmp_path/'old-source.tar';old=tmp_path/'old-source';old.mkdir()
 subprocess.run(['git','archive','--format=tar','--output='+str(archive),'83865a5f0f67ac2ba8d9aaf312e70e9df850cc40'],cwd=root,check=True)
 with tarfile.open(archive) as t:t.extractall(old,filter='data')
 script="""from server import create_app
from fastapi.testclient import TestClient
import sys
try:
    with TestClient(create_app(sys.argv[1],'http://testserver',invite='',translation_key='')):
        raise AssertionError('Old server served quarantine')
except RuntimeError as error:
    assert 'Unsupported database version' in str(error),str(error)
    print('prior-delivery-rejected-quarantine')
"""
 env={k:v for k,v in os.environ.items() if not k.startswith(('NABU_','DEEPL_','ELEVENLABS_','AWS_'))}
 env.update(NABU_BACKUP_ENABLED='false',NABU_LEXA_PROVIDER='disabled')
 result=subprocess.run([sys.executable,'-c',script,str(recovery['quarantine'])],cwd=old,env=env,capture_output=True,text=True,timeout=60)
 assert result.returncode==0,result.stderr
 assert 'prior-delivery-rejected-quarantine' in result.stdout
