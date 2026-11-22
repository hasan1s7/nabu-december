"""Consistent SQLite backup, including committed WAL data; never copies a live file raw.
Example: python tools/backup_database.py --db /var/data/nabu.sqlite3 --out /var/data/backups/nabu.sqlite3
Copy the result to private off-host storage. A backup on the same disk is not disaster recovery.
"""
from __future__ import annotations
import argparse, os, sqlite3, sys, tempfile
from contextlib import closing
from pathlib import Path

WINDOWS = sys.platform == 'win32'


def operation_error(error, operation, path_role):
    """Attach controlled context without changing an exception's type/message."""
    error.nabu_operation = operation
    error.nabu_path_role = path_role
    return error


def private_staging(output: Path):
    """Create a same-filesystem stage; callers must remove it on failure.

    mkstemp already requests 0600 on POSIX. fchmod is unavailable on supported
    Windows Python versions; Windows privacy instead inherits the parent ACL.
    Use a private user-profile folder there, not a shared writable directory.
    """
    try:
        output.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd, name = tempfile.mkstemp(prefix='.' + output.name + '.', suffix='.staging', dir=output.parent)
        os.close(fd)
        return Path(name)
    except OSError as error:
        raise operation_error(error, 'create-staging', 'backup-destination')


def publish_new(staging: Path, output: Path):
    """Publish complete bytes atomically, without a check-then-overwrite race.

    The stage and destination must be on one filesystem. On Windows rename
    refuses an existing destination (including a concurrently created one).
    POSIX rename can overwrite, so that platform retains no-replace hard links.
    """
    try:
        # Windows _commit/fsync requires a writable descriptor. Flushing a
        # read-only snapshot can fail even when SQLite completed the backup.
        with staging.open('r+b') as handle:
            os.fsync(handle.fileno())
    except OSError as error:
        raise operation_error(error, 'flush-snapshot', 'backup-destination')
    try:
        if WINDOWS:
            os.rename(staging, output)
        else:
            os.link(staging, output)
            staging.unlink()
        if not WINDOWS and hasattr(os, 'O_DIRECTORY'):
            fd = os.open(output.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
    except OSError as error:
        raise operation_error(error, 'publish-snapshot', 'backup-destination')

def backup(database:Path,output:Path):
    database=database.resolve();output=output.resolve()
    if not database.is_file():
        raise operation_error(FileNotFoundError(database), 'sqlite-snapshot', 'source-database')
    if output.exists():
        raise operation_error(FileExistsError('Choose a new backup filename; existing backups are not overwritten.'), 'publish-snapshot', 'backup-destination')
    staging=private_staging(output)
    try:
        with closing(sqlite3.connect(database.as_uri()+'?mode=ro',uri=True)) as source,closing(sqlite3.connect(staging)) as target:
            source.backup(target)
            result=target.execute('PRAGMA integrity_check').fetchone()[0]
            if result!='ok': raise RuntimeError('Backup integrity check failed: '+result)
        publish_new(staging,output)
        return output
    except Exception as error:
        staging.unlink(missing_ok=True)
        if not getattr(error, 'nabu_operation', None):
            operation_error(error, 'sqlite-snapshot', 'source-database')
        raise

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db',required=True,type=Path);parser.add_argument('--out',required=True,type=Path)
    args=parser.parse_args();print(backup(args.db,args.out))
