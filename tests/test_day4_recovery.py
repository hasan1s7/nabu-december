"""Recovery failure boundaries and calendar-return acceptance; synthetic data only."""
from pathlib import Path
import sqlite3

import pytest

import backup_service
from backup_service import restore, file_digest
from tools.backup_database import backup
from test_backups import database
from media_services import SCHEMA as MEDIA_SCHEMA


def test_restore_revokes_all_replayable_credentials_without_losing_user(tmp_path):
    source = database(tmp_path)
    with sqlite3.connect(source) as conn:
        conn.executescript(MEDIA_SCHEMA)
        conn.execute('INSERT INTO extension_tokens VALUES(?,?,?,?,?,?,?,NULL)',
                     ('token-id', 'u', 'digest', 'a' * 32, 'synthetic', 1, 9999999999999))
        conn.execute('INSERT INTO recovery_codes VALUES(?,?,?)', ('u', 'old-code', 1))
    frozen = backup(source, tmp_path / 'snapshot.sqlite3')
    restored = restore(frozen, tmp_path / 'restored.sqlite3', expected_sha256=file_digest(frozen))
    with sqlite3.connect(restored) as conn:
        assert conn.execute('SELECT id,handle FROM users').fetchall() == [('u', 'alice')]
        for table in ('sessions', 'extension_tokens', 'recovery_codes'):
            assert conn.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0] == 0
    with sqlite3.connect(source) as conn:
        assert conn.execute('SELECT COUNT(*) FROM extension_tokens').fetchone()[0] == 1
        assert conn.execute('SELECT COUNT(*) FROM recovery_codes').fetchone()[0] == 1


def test_restore_checksum_mismatch_and_validation_failure_leave_no_final_file(tmp_path, monkeypatch):
    source = backup(database(tmp_path), tmp_path / 'snapshot.sqlite3')
    destination = tmp_path / 'recovered' / 'restored.sqlite3'
    with pytest.raises(ValueError, match='digest mismatch'):
        restore(source, destination, expected_sha256='0' * 64)
    assert not destination.exists()
    assert not list(destination.parent.iterdir())
    original = backup_service.validate_database
    calls = []
    def broken_validation(staged):
        calls.append(staged)
        assert not destination.exists(), 'Unvalidated bytes must never appear under the final name.'
        original(staged)
        raise RuntimeError('Synthetic validation interruption')
    monkeypatch.setattr(backup_service, 'validate_database', broken_validation)
    with pytest.raises(RuntimeError, match='Synthetic validation'):
        restore(source, destination)
    assert calls and not destination.exists() and not list(destination.parent.iterdir())


def test_atomic_restore_does_not_remove_a_concurrently_created_destination(tmp_path, monkeypatch):
    source = backup(database(tmp_path), tmp_path / 'snapshot.sqlite3')
    destination = tmp_path / 'restored.sqlite3'
    original = backup_service.publish_new
    def race(stage, output):
        output.write_bytes(b'concurrent operator file')
        return original(stage, output)
    monkeypatch.setattr(backup_service, 'publish_new', race)
    with pytest.raises(FileExistsError):
        restore(source, destination)
    assert destination.read_bytes() == b'concurrent operator file'
    assert not list(tmp_path.glob('.*.staging'))


def test_snapshot_captures_committed_wal_and_publishes_only_after_success(tmp_path, monkeypatch):
    import tools.backup_database as module
    source = database(tmp_path)
    destination = tmp_path / 'snapshot.sqlite3'
    with sqlite3.connect(source) as live:
        live.execute('PRAGMA journal_mode=WAL')
        live.execute('INSERT INTO users VALUES(?,?,?,?)', ('wal-user', 'wal_user', 'hash', 2))
        live.commit()
        assert Path(str(source) + '-wal').exists()
        original = module.publish_new
        def assert_complete(stage, output):
            assert not output.exists()
            with sqlite3.connect(stage) as frozen:
                assert frozen.execute('SELECT handle FROM users WHERE id=?', ('wal-user',)).fetchone() == ('wal_user',)
            return original(stage, output)
        monkeypatch.setattr(module, 'publish_new', assert_complete)
        backup(source, destination)
    assert destination.stat().st_mode & 0o777 == 0o600
    assert not list(tmp_path.glob('.*.staging'))


def test_restore_refuses_live_wal_instead_of_silently_losing_committed_rows(tmp_path):
    source = database(tmp_path)
    destination = tmp_path / 'restored.sqlite3'
    with sqlite3.connect(source) as live:
        live.execute('INSERT INTO users VALUES(?,?,?,?)', ('new-user', 'new_user', 'hash', 2))
        live.commit()
        assert Path(str(source) + '-wal').stat().st_size > 0
        with pytest.raises(ValueError, match='completed SQLite snapshot'):
            restore(source, destination)
    assert not destination.exists()


def test_populated_restore_and_calendar_return_are_separate_verified_scenarios(tmp_path):
    from tools.day_four_recovery import run_acceptance
    result = run_acceptance(tmp_path)
    assert result['status'] == 'passed'
    assert result['restore']['allLearnerTablesMatched'] is True
    assert result['restore']['oldCredentialsRejected'] is True
    assert result['calendarReturn']['calendarYears'] == 2
    assert result['calendarReturn']['elapsedDays'] == 731
    assert result['calendarReturn']['eventsUnchanged'] is True
    assert result['calendarReturn']['deadlineStatus'] == 'passed'
    assert result['legacyMigration']['fromVersion'] == 3
    assert result['humanEvidence'] is False


def test_calendar_year_addition_handles_leap_day_explicitly():
    from datetime import datetime
    from zoneinfo import ZoneInfo
    from tools.day_four_recovery import add_calendar_years
    start = datetime(2028, 2, 29, 12, 0, tzinfo=ZoneInfo('America/New_York'))
    end = add_calendar_years(start, 2)
    assert end.isoformat() == '2030-02-28T12:00:00-05:00'
