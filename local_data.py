"""Stable local account storage, independent of the extracted application folder.

Configured paths remain authoritative. Legacy data is copied with SQLite's backup
API on real startup, never moved, merged, overwritten, or touched by --check.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile


def data_directory():
    if os.environ.get('NABU_DATA_DIR'):
        return Path(os.environ['NABU_DATA_DIR']).expanduser().resolve()
    if sys.platform == 'win32':
        base = Path(os.environ.get('LOCALAPPDATA') or Path.home() / 'AppData' / 'Local')
        return base / 'Nabu'
    if sys.platform == 'darwin':
        return Path.home() / 'Library' / 'Application Support' / 'Nabu'
    return Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share') / 'nabu'


def database_path(root, configured=None):
    if configured:
        value = Path(configured).expanduser()
        return (value if value.is_absolute() else Path(root) / value).resolve()
    return (data_directory() / 'nabu.sqlite3').resolve()


def prepare_local_database(root, destination):
    """Promote one legacy installation only, retaining its complete source DB."""
    destination = Path(destination).resolve()
    legacy = (Path(root) / '.data' / 'nabu.sqlite3').resolve()
    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if destination == legacy or not legacy.exists():
        return False
    receipt = destination.parent / 'legacy-import.json'
    if destination.exists():
        try:
            previous = json.loads(receipt.read_text())
        except (OSError, ValueError):
            previous = {}
        if previous.get('source') == str(legacy):
            return False
        raise RuntimeError('Two local account databases exist. Set NABU_DB to the intended database; neither was changed or merged.')
    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    lock = destination.parent / '.legacy-import-lock'
    try:
        lock.mkdir(mode=0o700)
    except FileExistsError:
        raise RuntimeError('Another local data import is pending. Stop duplicate launchers and inspect the import lock before retrying.') from None
    staged = None
    try:
        fd, name = tempfile.mkstemp(prefix='.nabu-import-', suffix='.sqlite3', dir=destination.parent)
        os.close(fd)
        staged = Path(name)
        with sqlite3.connect(legacy.as_uri() + '?mode=ro', uri=True) as source, sqlite3.connect(staged) as target:
            source.backup(target)
            if target.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
                raise RuntimeError('The legacy database did not pass its integrity check. The original was preserved.')
        # link is atomic and refuses to replace a concurrently created target.
        os.link(staged, destination)
        fd = os.open(receipt, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as stream:
            json.dump({'source': str(legacy), 'method': 'sqlite-backup', 'originalPreserved': True}, stream)
        return True
    finally:
        if staged is not None:
            staged.unlink(missing_ok=True)
        lock.rmdir()
