"""Consistent SQLite snapshots, optional encrypted off-server upload, safe restore.
One instance only. Backups remain disabled unless NABU_BACKUP_ENABLED=true.
Never restores over an existing file; never logs secrets or user data.
"""
from __future__ import annotations
import hashlib
import hmac
import errno
import json
import logging
import math
import os
from pathlib import Path
import sqlite3
import shutil
import tempfile
import threading
import time
import uuid
from contextlib import closing
from tools.backup_database import backup, private_staging, publish_new, operation_error

log=logging.getLogger('nabu.backup')
_ATTEMPTS = {}
_ATTEMPTS_LOCK = threading.Lock()
_OPERATIONS = {'prepare-destination', 'create-staging', 'sqlite-snapshot', 'flush-snapshot',
               'publish-snapshot', 'validate-snapshot', 'encrypt-snapshot', 'upload-snapshot',
               'confirm-upload', 'write-status', 'configure-worker', 'backup', 'restore'}
_PATH_ROLES = {'backup-destination', 'source-database', 'offsite-destination', 'configuration'}
_FAILURES = {
    'permission-denied': ('The backup location could not be written.', 'Choose a private writable folder and check its permissions or security-software restrictions.'),
    'disk-full': ('There is not enough space for the backup.', 'Free space or choose another private backup location; keep the previous backup.'),
    'read-only': ('The backup location is read-only.', 'Choose a writable location; do not move or delete the active database.'),
    'destination-unavailable': ('A required file or backup directory is unavailable.', 'Check NABU_DB and NABU_BACKUP_DIR and reconnect any removable destination.'),
    'unsupported-operation': ('The filesystem rejected a required backup operation.', 'Use a private writable local filesystem and retry with this updated build.'),
    'destination-exists': ('The destination already exists and was preserved.', 'Choose a new backup or restore filename; existing files are never replaced.'),
    'file-locked': ('Another process is holding a required file.', 'Close the conflicting process or choose another backup location, then retry.'),
    'database-error': ('SQLite could not complete or validate the snapshot.', 'Check the database location and permissions, retain the original data, and review the operator diagnostic code.'),
    'configuration-error': ('The backup configuration is invalid.', 'Check backup interval, destination and any required offsite encryption configuration.'),
    'offsite-error': ('The offsite upload or its confirmation failed.', 'Check the private offsite configuration and connection. A local snapshot is not offsite recovery.'),
    'backup-error': ('The backup attempt did not complete.', 'Keep the active database and previous backup; use the error code and operation in this diagnostic report.'),
}


def failure_details(error, operation='backup', path_role='backup-destination'):
    """Safe diagnostic fields only: never stringify an OS/SDK exception."""
    operation = getattr(error, 'nabu_operation', operation)
    path_role = getattr(error, 'nabu_path_role', path_role)
    number = getattr(error, 'errno', None)
    windows_number = getattr(error, 'winerror', None)
    number = number if type(number) is int else None
    windows_number = windows_number if type(windows_number) is int else None
    if windows_number in (32, 33):
        # Windows sharing/locking violations commonly map to EACCES too.
        code = 'file-locked'
    elif number in (errno.EACCES, errno.EPERM) or windows_number == 5 or isinstance(error, PermissionError):
        code = 'permission-denied'
    elif number == errno.ENOSPC or windows_number == 112:
        code = 'disk-full'
    elif number == errno.EROFS:
        code = 'read-only'
    elif number in (errno.ENOENT, errno.ENOTDIR) or windows_number in (2, 3) or isinstance(error, (FileNotFoundError, NotADirectoryError)):
        code = 'destination-unavailable'
    elif number in (errno.EINVAL, errno.ENOSYS, errno.ENOTSUP) or windows_number in (1, 50, 87):
        code = 'unsupported-operation'
    elif number == errno.EEXIST or windows_number in (80, 183) or isinstance(error, FileExistsError):
        code = 'destination-unavailable' if operation in ('prepare-destination', 'create-staging') else 'destination-exists'
    elif number in (errno.EBUSY, errno.EAGAIN) or windows_number in (32, 33):
        code = 'file-locked'
    elif isinstance(error, sqlite3.Error):
        code = 'database-error'
    elif operation in ('upload-snapshot', 'confirm-upload'):
        code = 'offsite-error'
    elif isinstance(error, ValueError):
        code = 'configuration-error'
    else:
        code = 'backup-error'
    message, remediation = _FAILURES[code]
    return {'code': code, 'errorType': type(error).__name__, 'errno': number, 'winerror': windows_number,
            'operation': operation if operation in _OPERATIONS else 'backup',
            'pathRole': path_role if path_role in _PATH_ROLES else 'backup-destination',
            'platform': os.name, 'message': message, 'remediation': remediation}


def _write_private_json(path, value):
    staging = private_staging(path)
    try:
        with staging.open('w', encoding='utf-8') as stream:
            json.dump(value, stream, allow_nan=False)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(staging, path)
    finally:
        staging.unlink(missing_ok=True)


def _record_attempt(database, directory, attempt):
    with _ATTEMPTS_LOCK:
        _ATTEMPTS[(str(database), str(directory))] = dict(attempt)
    try:
        _write_private_json(directory / 'last-attempt.json', attempt)
    except (OSError, ValueError):
        # An unavailable destination must not hide the original failure. The
        # running process retains a redacted receipt when disk storage cannot.
        pass


def _read_receipt(path):
    try:
        if path.stat().st_size > 65536:
            return {}
        value = json.loads(path.read_text(encoding='utf-8'))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def _timestamp(value):
    return value if type(value) in (int, float) and math.isfinite(value) and value >= 0 else None


def backup_status_summary(database, *, directory=None, now=None):
    """Redacted local/scheduled backup status for application diagnostics.

    No bucket, endpoint, object key, filename, absolute path, exception message,
    credential or user record leaves this boundary. A snapshot is not a drill.
    """
    database = Path(database).resolve()
    directory = Path(directory or os.environ.get('NABU_BACKUP_DIR') or database.parent / 'backups').resolve()
    now = time.time() if now is None else now
    status = _read_receipt(directory / 'status.json')
    attempt = _read_receipt(directory / 'last-attempt.json')
    with _ATTEMPTS_LOCK:
        memory = _ATTEMPTS.get((str(database), str(directory)), {})
        if (_timestamp(memory.get('checkedAt')) or 0) >= (_timestamp(attempt.get('checkedAt')) or 0):
            attempt = dict(memory)
    last_success = _timestamp(status.get('lastSuccess'))
    last_attempt = _timestamp(attempt.get('checkedAt'))
    enabled = os.environ.get('NABU_BACKUP_ENABLED') == 'true'
    try:
        interval = max(300, int(os.environ.get('NABU_BACKUP_INTERVAL_SECONDS', '21600')))
    except ValueError:
        interval = 21600
    filename = status.get('file')
    available = isinstance(filename, str) and filename.startswith('nabu-') and Path(filename).name == filename
    if available:
        try:
            available = (directory / filename).is_file()
        except OSError:
            available = False
    age = max(0, int(now - last_success)) if last_success is not None and last_success <= now else None
    state = 'disabled' if not enabled else 'not-run'
    if enabled and last_success is not None:
        state = 'ready' if available and age is not None and age <= max(interval * 2, 3600) else 'stale-or-missing'
    if attempt.get('status') in ('failed', 'running'):
        state = attempt['status']
    failure = attempt.get('error')
    safe_failure = None
    if attempt.get('status') == 'failed' and isinstance(failure, dict) and failure.get('code') in _FAILURES:
        code = failure['code']
        safe_failure = {'code': code, 'message': _FAILURES[code][0], 'remediation': _FAILURES[code][1],
                        'operation': failure.get('operation') if failure.get('operation') in _OPERATIONS else 'backup',
                        'pathRole': failure.get('pathRole') if failure.get('pathRole') in _PATH_ROLES else 'backup-destination',
                        'errno': failure.get('errno') if type(failure.get('errno')) is int else None,
                        'winerror': failure.get('winerror') if type(failure.get('winerror')) is int else None}
    return {'enabled': enabled, 'state': state, 'lastAttempt': last_attempt,
            'lastAttemptStatus': attempt.get('status') if attempt.get('status') in ('running', 'succeeded', 'failed') else None,
            'lastSuccess': last_success, 'ageSeconds': age, 'localSnapshotAvailable': bool(available),
            'offsiteConfigured': bool(os.environ.get('NABU_BACKUP_BUCKET')),
            'lastSuccessOffsiteUpload': status.get('offsite') is True,
            'independentRestoreVerified': False, 'lastError': safe_failure}

def validate_database(path:Path):
    path=path.resolve()
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as conn:
        if conn.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise ValueError('Database integrity check failed.')
        if conn.execute('PRAGMA foreign_key_check').fetchall():raise ValueError('Database has broken foreign keys.')
        version=conn.execute('PRAGMA user_version').fetchone()[0]
        if version not in (1,2,3,4):raise ValueError('Unsupported backup version.')
        if version==4:conn.execute('SELECT slug,owner_id,expires_at FROM word_links LIMIT 1')
        for table in ('users','sessions'):conn.execute('SELECT 1 FROM '+table+' LIMIT 1')


def encrypt_snapshot(source:Path,target:Path,key:str):
    from cryptography.fernet import Fernet
    f=Fernet(key.encode())
    if source.stat().st_size>64*1024*1024:raise ValueError('Snapshot exceeds the 64 MB encrypted-backup pilot limit. Use a streaming backup solution.')
    token=f.encrypt(source.read_bytes())
    fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'wb') as out:out.write(token)
    return target


def file_digest(path: Path):
    with path.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def restore(source:Path,target:Path,key:str='',expected_sha256:str=''):
    """Validate privately, revoke replayable credentials, then publish a NEW file.

    expected_sha256 is the digest of the provided file (ciphertext if encrypted).
    Obtain it from a trusted backup record: a checksum is not authentication.
    The application must be stopped before the operator swaps database files.
    """
    source=source.resolve();target=target.resolve()
    if target.exists():raise FileExistsError('Refusing to overwrite an existing database.')
    if not key and any(Path(str(source)+suffix).exists() and Path(str(source)+suffix).stat().st_size
                       for suffix in ('-wal','-journal')):
        raise ValueError('Use a completed SQLite snapshot, not a live database with WAL or journal data. Run backup_database.py first.')
    if expected_sha256 and (len(expected_sha256)!=64 or any(c not in '0123456789abcdefABCDEF' for c in expected_sha256)):
        raise ValueError('Expected SHA-256 must contain 64 hexadecimal characters.')
    staging=private_staging(target)
    try:
        # Copy once before checking; a changed source cannot pass a check and
        # then supply different bytes to the restore. Bound encryption by its
        # existing pilot contract; plain SQLite copies are streamed.
        with source.open('rb') as src, staging.open('wb') as out:
            shutil.copyfileobj(src,out)
        if not key and any(Path(str(source)+suffix).exists() and Path(str(source)+suffix).stat().st_size
                           for suffix in ('-wal','-journal')):
            raise ValueError('Source changed while copying. Create a consistent snapshot with backup_database.py first.')
        if expected_sha256 and not hmac.compare_digest(file_digest(staging),expected_sha256.lower()):
            raise ValueError('Backup SHA-256 digest mismatch.')
        if key:
            from cryptography.fernet import Fernet
            if staging.stat().st_size>90*1024*1024:
                raise ValueError('Encrypted backup exceeds the supported pilot size.')
            payload=Fernet(key.encode()).decrypt(staging.read_bytes())
            if len(payload)>64*1024*1024:
                raise ValueError('Snapshot exceeds the 64 MB encrypted-backup pilot limit.')
            staging.write_bytes(payload)
        validate_database(staging)
        with closing(sqlite3.connect(staging)) as conn:
            for table in ('sessions','extension_tokens','recovery_codes'):
                if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone():
                    conn.execute('DELETE FROM '+table)
            if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='word_links'").fetchone():
                # Restoring an older snapshot must not resurrect a revoked public link.
                conn.execute('UPDATE word_links SET revoked_at=COALESCE(revoked_at,?)',(int(time.time()),))
            conn.commit()
            # Do not leave recovery changes in a sidecar when publishing only
            # the main file. Backups normally use DELETE mode; handle WAL input.
            conn.execute('PRAGMA wal_checkpoint(TRUNCATE)')
            conn.execute('PRAGMA journal_mode=DELETE')
        validate_database(staging)
        publish_new(staging,target)
        return target
    except Exception:
        staging.unlink(missing_ok=True);raise
    finally:
        for suffix in ('-wal','-shm','-journal'):
            Path(str(staging)+suffix).unlink(missing_ok=True)


def _run_backup(database:Path,directory:Path,bucket='',key='',client=None,keep=7,prefix='nabu/'):
    database=database.resolve();directory=directory.resolve()
    try:
        directory.mkdir(parents=True,exist_ok=True,mode=0o700)
    except OSError as error:
        raise operation_error(error, 'prepare-destination', 'backup-destination')
    name=time.strftime('nabu-%Y%m%dT%H%M%SZ-',time.gmtime())+uuid.uuid4().hex[:8]
    target=directory/(name+'.sqlite3')
    backup(database,target)
    try:
        validate_database(target)
    except Exception as error:
        raise operation_error(error, 'validate-snapshot', 'backup-destination')
    uploaded=False;encrypted=None;remote_key=None;cipher_digest=None
    if bucket:
        if not key:raise ValueError('Off-server backups require NABU_BACKUP_KEY; no plaintext is uploaded.')
        try:
            encrypted=encrypt_snapshot(target,directory/(name+'.sqlite3.fernet'),key)
        except Exception as error:
            raise operation_error(error, 'encrypt-snapshot', 'backup-destination')
        if client is None:
            import boto3
            from botocore.config import Config
            endpoint=os.environ.get('NABU_BACKUP_ENDPOINT') or None
            if endpoint and not endpoint.startswith('https://'):raise ValueError('Backup storage requires an HTTPS endpoint.')
            client=boto3.client('s3',endpoint_url=endpoint,region_name=os.environ.get('AWS_DEFAULT_REGION','us-east-1'),
                               config=Config(connect_timeout=10,read_timeout=30,retries={'max_attempts':3}))
        remote_key=prefix+encrypted.name
        cipher_digest=hashlib.sha256(encrypted.read_bytes()).hexdigest()
        try:
            client.upload_file(str(encrypted),bucket,remote_key,ExtraArgs={
                'ContentType':'application/octet-stream','Metadata':{'sha256':cipher_digest}})
        except Exception as error:
            raise operation_error(error, 'upload-snapshot', 'offsite-destination')
        # A HEAD response only checks upload metadata; an independent download and
        # SQLite restore drill is still required for verified disaster recovery.
        try:
            meta=client.head_object(Bucket=bucket,Key=remote_key)
            if meta['ContentLength']!=encrypted.stat().st_size:raise RuntimeError('Remote backup size did not match.')
            if meta.get('Metadata',{}).get('sha256')!=cipher_digest:raise RuntimeError('Remote backup digest metadata did not match.')
        except Exception as error:
            raise operation_error(error, 'confirm-upload', 'offsite-destination')
        uploaded=True
    report={'lastSuccess':time.time(),'offsite':uploaded,'file':target.name,'sha256':file_digest(target)}
    if uploaded:report.update(remoteKey=remote_key,cipherSHA256=cipher_digest)
    try:
        _write_private_json(directory/'status.json', report)
    except Exception as error:
        raise operation_error(error, 'write-status', 'backup-destination')
    # Only rotate after a complete, verified run. Offsite retention is a bucket lifecycle rule.
    for pattern in ('nabu-*.sqlite3','nabu-*.fernet'):
        try:
            paths = sorted(directory.glob(pattern),key=lambda x:x.stat().st_mtime,reverse=True)[max(1,keep):]
            for path in paths:
                path.unlink()
        except OSError:
            # A completed backup stays successful if a locked old snapshot
            # cannot be removed. Retain extra copies and retry next time.
            log.warning('Nabu backup succeeded; an older snapshot could not be removed. Retained extra copies.')
    return report


def run_backup(database:Path,directory:Path,bucket='',key='',client=None,keep=7,prefix='nabu/'):
    database=database.resolve();directory=directory.resolve()
    _record_attempt(database, directory, {'checkedAt': time.time(), 'status': 'running'})
    try:
        report = _run_backup(database, directory, bucket, key, client, keep, prefix)
    except Exception as error:
        _record_attempt(database, directory, {'checkedAt': time.time(), 'status': 'failed',
                                            'error': failure_details(error)})
        raise
    _record_attempt(database, directory, {'checkedAt': time.time(), 'status': 'succeeded'})
    return report


def start_worker(database:Path):
    stop=threading.Event()
    if os.environ.get('NABU_BACKUP_ENABLED')!='true':return stop,None
    directory=Path(os.environ.get('NABU_BACKUP_DIR') or database.parent/'backups').resolve()
    try:
        interval=max(300,int(os.environ.get('NABU_BACKUP_INTERVAL_SECONDS','21600')))
    except ValueError as error:
        details = failure_details(error, 'configure-worker', 'configuration')
        _record_attempt(database.resolve(), directory, {'checkedAt': time.time(), 'status': 'failed', 'error': details})
        log.error('Nabu backup is unavailable: invalid NABU_BACKUP_INTERVAL_SECONDS. Use an integer number of seconds (minimum 300).')
        return stop, None
    def work():
        while not stop.is_set():
            try:
                run_backup(database,directory,os.environ.get('NABU_BACKUP_BUCKET',''),os.environ.get('NABU_BACKUP_KEY',''))
                log.info('Nabu backup completed. Offsite=%s',bool(os.environ.get('NABU_BACKUP_BUCKET')))
            except Exception as error:
                # Numeric OS codes and controlled context explain local failures
                # without disclosing an SDK message, URL, path or credential.
                details = failure_details(error)
                log.error('Nabu backup failed: code=%s operation=%s pathRole=%s errno=%s winerror=%s. %s',
                          details['code'], details['operation'], details['pathRole'],
                          details['errno'], details['winerror'], details['remediation'])
            stop.wait(interval)
    thread=threading.Thread(target=work,name='nabu-backup',daemon=True);thread.start();return stop,thread
