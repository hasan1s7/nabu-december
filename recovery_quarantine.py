"""Fail-closed offsite restoration with independently retained current authority.

Ordinary desktop restore is unchanged. This opt-in workflow keeps a quarantined
copy and publishes a NEW service copy only after authenticated, cutoff-bound
reconciliation. Authority records contain encrypted current password hashes and
hashes of rows, never plaintext source/note contents. Changed or deleted rows are
withheld, not guessed or relabeled. Sharing grants are conservatively revoked.
"""
from __future__ import annotations
from contextlib import closing
import hashlib,hmac,json,os,re,sqlite3,tempfile,time,uuid
from pathlib import Path
from cryptography.fernet import Fernet,InvalidToken
from backup_service import restore,validate_database,file_digest,publish_new
from tools.backup_database import backup

MAX_AUTHORITY_BYTES=64*1024*1024
_DIGEST=re.compile(r'^[0-9a-f]{64}$')
_IDENTIFIER=re.compile(r'^[A-Za-z_][A-Za-z0-9_]*$')
_CONTROL='nabu_recovery_control'
QUARANTINE_SCHEMA=400001
_PASSWORD=re.compile(r'^pbkdf2_sha256\$600000\$[0-9a-f]{32}\$[0-9a-f]{64}$')

class RecoveryBlocked(ValueError):
    pass

def _canonical(value):return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)
def _digest(value):return hashlib.sha256(_canonical(value).encode()).hexdigest()
def _quote(name):
    if not _IDENTIFIER.fullmatch(name):raise RecoveryBlocked('Unsupported database identifier; recovery remains quarantined.')
    return '"'+name+'"'
def _value(value):
    if isinstance(value,bytes):return {'sqliteBlobHex':value.hex()}
    return value

def _schema(conn):
    result={}
    for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
        if name==_CONTROL:continue
        rows=conn.execute('PRAGMA table_info('+_quote(name)+')').fetchall()
        columns=[r[1] for r in rows]
        primary=[r[1] for r in sorted(rows,key=lambda r:r[5]) if r[5]]
        result[name]={'columns':columns,'primaryKey':primary}
    return result

def _records(conn,name,schema):
    columns=schema['columns'];pk=schema['primaryKey']
    for row in conn.execute('SELECT rowid,* FROM '+_quote(name)):
        values={column:_value(value) for column,value in zip(columns,row[1:])}
        key=[values[x] for x in pk] if pk else list(values.values())
        yield row[0],_canonical(key),_digest(values),values

def _write_new(path,payload):
    path=Path(path).resolve();path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    try:
        with os.fdopen(fd,'wb') as stream:stream.write(payload);stream.flush();os.fsync(stream.fileno())
    except BaseException:
        path.unlink(missing_ok=True);raise

def export_authority(database,target,*,authority_key,snapshot_sha256,source_identity,valid_seconds=3600):
    """Export from the current authoritative DB; retain separately from backups.

    A signed cutoff is not evidence that no later change happened. Operators must
    bind the recovery's minimum cutoff to their incident/change-control record.
    """
    database=Path(database).resolve();target=Path(target).resolve()
    if not _DIGEST.fullmatch(snapshot_sha256) or not re.fullmatch(r'[A-Za-z0-9_.:-]{1,160}',source_identity):
        raise RecoveryBlocked('A trusted snapshot digest and explicit source identity are required.')
    if type(valid_seconds) is not int or not 60<=valid_seconds<=86400:
        raise RecoveryBlocked('Authority validity must be between 60 seconds and one day.')
    validate_database(database)
    with closing(sqlite3.connect(database.as_uri()+'?mode=ro',uri=True)) as conn:
        conn.execute('BEGIN')
        if conn.execute('PRAGMA integrity_check').fetchone()[0]!='ok' or conn.execute('PRAGMA foreign_key_check').fetchall():
            raise RecoveryBlocked('Current authority database is not consistent.')
        cutoff=int(time.time());schema=_schema(conn)
        tables={};users=[];count=0
        for name,definition in schema.items():
            rows={}
            for _,key,digest,values in _records(conn,name,definition):
                rows[key]=digest;count+=1
                if count>500000:raise RecoveryBlocked('The bounded authority export exceeds 500000 rows.')
                if name=='users':
                    if not _PASSWORD.fullmatch(str(values.get('password_hash'))):
                        raise RecoveryBlocked('A current account has an unsupported or quarantined credential; resolve it before export.')
                    users.append(values)
            tables[name]=rows
        payload={'schemaVersion':1,'kind':'nabu-current-security-authority','snapshotCipherSha256':snapshot_sha256,
            'sourceIdentity':source_identity,'authorityCutoffEpoch':cutoff,'expiresAtEpoch':cutoff+valid_seconds,
            'schema':schema,'databaseUserVersion':conn.execute('PRAGMA user_version').fetchone()[0],'rowDigests':tables,'currentUsers':users,
            'policy':'retain-unchanged-rows-current-credentials-revoke-sharing-v1'}
        raw=_canonical(payload).encode()
        if len(raw)>MAX_AUTHORITY_BYTES:raise RecoveryBlocked('The authority export exceeds the supported 64 MiB limit.')
    encrypted=Fernet(authority_key.encode()).encrypt(raw)
    _write_new(target,encrypted)
    return {'status':'exported','cipherSha256':file_digest(target),'authorityCutoffEpoch':cutoff,
        'expiresAtEpoch':cutoff+valid_seconds,'tables':len(schema),'rows':count,
        'containsSensitiveCredentialHashes':True,'independentRetentionVerified':False}

def _marker(conn):
    if not conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(_CONTROL,)).fetchone():return None
    rows=conn.execute('SELECT payload FROM '+_CONTROL+' WHERE singleton=1').fetchall()
    if len(rows)!=1:raise RecoveryBlocked('The offsite recovery control record is invalid.')
    try:return json.loads(rows[0][0])
    except (ValueError,TypeError):raise RecoveryBlocked('The offsite recovery control record is invalid.') from None

def assert_startable(conn):
    marker=_marker(conn)
    if marker is not None and (not isinstance(marker,dict) or marker.get('state')!='reconciled'):
        raise RuntimeError('Offsite recovery is quarantined. Reconcile an authenticated current security-authority record into a new database before starting Nabu.')

def restore_quarantined(source,target,*,backup_key,expected_sha256,source_identity):
    source,target=Path(source).resolve(),Path(target).resolve()
    if not backup_key or not _DIGEST.fullmatch(expected_sha256) or not re.fullmatch(r'[A-Za-z0-9_.:-]{1,160}',source_identity):
        raise RecoveryBlocked('Encrypted offsite recovery needs its private key, trusted digest and source identity.')
    if target.exists():raise FileExistsError('Refusing to replace an existing recovery copy.')
    target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    with tempfile.TemporaryDirectory(prefix='nabu-quarantine-',dir=target.parent) as directory:
        staging=Path(directory)/'quarantine.sqlite3'
        restore(source,staging,backup_key,expected_sha256=expected_sha256)
        with closing(sqlite3.connect(staging)) as conn:
            conn.execute('BEGIN IMMEDIATE')
            conn.execute('UPDATE users SET password_hash=?',('offsite-quarantined$'+uuid.uuid4().hex,))
            conn.execute('CREATE TABLE IF NOT EXISTS '+_CONTROL+'(singleton INTEGER PRIMARY KEY CHECK(singleton=1),payload TEXT NOT NULL)')
            original_schema=conn.execute('PRAGMA user_version').fetchone()[0]
            marker={'schemaVersion':1,'originalDatabaseUserVersion':original_schema,'state':'quarantined','snapshotCipherSha256':expected_sha256,
                'sourceIdentity':source_identity,'createdAtEpoch':int(time.time()),'currentAuthorityReconciled':False}
            conn.execute('INSERT OR REPLACE INTO '+_CONTROL+' VALUES(1,?)',(_canonical(marker),))
            conn.execute('PRAGMA user_version='+str(QUARANTINE_SCHEMA))
            if conn.execute('PRAGMA integrity_check').fetchone()[0]!='ok' or conn.execute('PRAGMA foreign_key_check').fetchall():
                raise RecoveryBlocked('The quarantined database did not pass integrity checks.')
            conn.commit()
        publish_new(staging,target)
    return {'status':'quarantined','snapshotCipherSha256':expected_sha256,'serveAllowed':False,
        'oldPasswordsDisabled':True,'authorityReconciled':False,'independentHostAcceptance':False}

def reconcile_authority(quarantined,target,*,authority_file,authority_key,authority_sha256,minimum_cutoff):
    """Create a service copy; preserve the original quarantined and encrypted copies.

    This intentionally withholds rows changed/deleted since the snapshot. It is
    not a merge of newer learner data. Current credentials replace old ones;
    shared grants/reviewers/consents are revoked and must be explicitly renewed.
    """
    source,target=Path(quarantined).resolve(),Path(target).resolve();authority_file=Path(authority_file).resolve()
    if target.exists():raise FileExistsError('Refusing to replace an existing service database.')
    if not _DIGEST.fullmatch(authority_sha256) or type(minimum_cutoff) is not int or minimum_cutoff<=0:
        raise RecoveryBlocked('An independently retained authority digest and minimum change cutoff are required.')
    if authority_file.stat().st_size>90*1024*1024 or not hmac.compare_digest(file_digest(authority_file),authority_sha256):
        raise RecoveryBlocked('The encrypted authority record does not match its trusted digest.')
    try:
        raw=Fernet(authority_key.encode()).decrypt(authority_file.read_bytes())
        if len(raw)>MAX_AUTHORITY_BYTES:raise RecoveryBlocked('The authority record exceeds its supported limit.')
        authority=json.loads(raw)
    except (InvalidToken,ValueError,TypeError,UnicodeError):
        raise RecoveryBlocked('The current authority record could not be authenticated.') from None
    if (not isinstance(authority,dict) or authority.get('schemaVersion')!=1 or authority.get('kind')!='nabu-current-security-authority' or
        type(authority.get('authorityCutoffEpoch')) is not int or authority['authorityCutoffEpoch']<minimum_cutoff or
        authority['authorityCutoffEpoch']>int(time.time())+5 or type(authority.get('expiresAtEpoch')) is not int or
        authority['expiresAtEpoch']<=int(time.time()) or authority['expiresAtEpoch']>authority['authorityCutoffEpoch']+86400 or
        authority.get('policy')!='retain-unchanged-rows-current-credentials-revoke-sharing-v1'):
        raise RecoveryBlocked('The authority record is incomplete, expired or older than the required change cutoff.')
    target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    original_digest=file_digest(source)
    removed={};changed=0
    with tempfile.TemporaryDirectory(prefix='nabu-reconcile-',dir=target.parent) as directory:
        staging=Path(directory)/'service.sqlite3';backup(source,staging)
        with closing(sqlite3.connect(staging)) as conn:
            conn.execute('PRAGMA foreign_keys=ON');conn.execute('BEGIN IMMEDIATE');conn.execute('PRAGMA defer_foreign_keys=ON')
            marker=_marker(conn)
            if not marker or marker.get('state')!='quarantined' or any(marker.get(k)!=authority.get(k) for k in ('snapshotCipherSha256','sourceIdentity')):
                raise RecoveryBlocked('The authority record belongs to a different snapshot or source; recovery remains quarantined.')
            original_schema=marker.get('originalDatabaseUserVersion')
            if conn.execute('PRAGMA user_version').fetchone()[0]!=QUARANTINE_SCHEMA or type(original_schema) is not int or original_schema not in (1,2,3,4) or authority.get('databaseUserVersion')!=original_schema:
                raise RecoveryBlocked('The quarantined schema and current authority do not match.')
            schema=_schema(conn)
            if authority.get('schema')!=schema or set(authority.get('rowDigests',{}))!=set(schema):
                raise RecoveryBlocked('The authority schema does not match this recovery. An explicit migration review is required.')
            users=authority.get('currentUsers')
            if not isinstance(users,list) or any(not isinstance(row,dict) or set(row)!=set(schema['users']['columns']) or
                    not _PASSWORD.fullmatch(str(row.get('password_hash'))) for row in users):
                raise RecoveryBlocked('Current account authority is incomplete.')
            by_id={row['id']:row for row in users}
            if len(by_id)!=len(users):raise RecoveryBlocked('Current account identities are ambiguous.')
            old_users=conn.execute('SELECT id FROM users').fetchall()
            for (uid,) in old_users:
                if uid not in by_id:
                    conn.execute('DELETE FROM users WHERE id=?',(uid,));removed['users']=removed.get('users',0)+1
                else:
                    # Vacate old handles before applying current names, preserving a rename swap.
                    conn.execute('UPDATE users SET handle=? WHERE id=?',('recovery_'+uuid.uuid4().hex,uid))
            for (uid,) in conn.execute('SELECT id FROM users').fetchall():
                row=by_id[uid]
                conn.execute('UPDATE users SET handle=?,password_hash=? WHERE id=?',(row['handle'],row['password_hash'],uid));changed+=1
            # Compare complete row digests, not guessed timestamps or merely names.
            # This withholds changed/deleted sources, soft-deleted records, privacy
            # decisions and removed resources without reattaching historical text.
            for name,definition in schema.items():
                if name=='users':continue
                current=authority['rowDigests'][name]
                if not isinstance(current,dict):raise RecoveryBlocked('Current resource authority is incomplete.')
                for rowid,key,digest,_ in list(_records(conn,name,definition)):
                    if current.get(key)!=digest:
                        conn.execute('DELETE FROM '+_quote(name)+' WHERE rowid=?',(rowid,))
                        removed[name]=removed.get(name,0)+1
            # Credentials already revoked by restore. Do not reactivate social or
            # assessment permissions merely because a row survived the snapshot.
            for name in ('collection_roles','library_members','friendships','institution_reviewers'):
                if name in schema:conn.execute('DELETE FROM '+_quote(name))
            if 'institution_support_consent' in schema:conn.execute('UPDATE institution_support_consent SET enabled=0,revision=revision+1')
            if 'institution_assignments' in schema:conn.execute("UPDATE institution_assignments SET status='revoked'")
            if 'decision_memberships' in schema:
                # Only a still-current, unchanged owner relationship can remain.
                conn.execute("DELETE FROM decision_memberships WHERE role<>'owner' OR NOT EXISTS(SELECT 1 FROM decision_tenants t WHERE t.id=tenant_id AND t.owner_user_id=user_id)")
            record={'schemaVersion':1,'state':'reconciled','snapshotCipherSha256':marker['snapshotCipherSha256'],
                'sourceIdentity':marker['sourceIdentity'],'currentAuthorityReconciled':True,
                'authorityCipherSha256':authority_sha256,'authorityCutoffEpoch':authority['authorityCutoffEpoch'],
                'minimumRequiredCutoffEpoch':minimum_cutoff,'reconciledAtEpoch':int(time.time()),
                'changedOrDeletedRowsWithheld':removed,'currentCredentialsApplied':changed,
                'sharingPolicy':'revoked-require-explicit-renewal','independentHostAcceptance':False,
                'laterChangesAfterCutoffCovered':False,'browserOutboxReconciled':False}
            conn.execute('UPDATE '+_CONTROL+' SET payload=? WHERE singleton=1',(_canonical(record),))
            conn.execute('PRAGMA user_version='+str(original_schema))
            if conn.execute('PRAGMA foreign_key_check').fetchall():
                raise RecoveryBlocked('Reconciliation needs a dependency review; no service copy was published.')
            conn.commit()
        validate_database(staging)
        if file_digest(source)!=original_digest:raise RecoveryBlocked('The original quarantined copy changed unexpectedly; no service copy was published.')
        publish_new(staging,target)
    return {'status':'reconciled-software-only','serveAllowed':True,'authorityCutoffEpoch':authority['authorityCutoffEpoch'],
        'changedOrDeletedRowsWithheld':removed,'currentCredentialsApplied':changed,
        'sharingGrantsRevoked':True,'originalQuarantinePreserved':True,'independentHostAcceptance':False,
        'laterChangesAfterCutoffCovered':False,'browserOutboxReconciled':False}
