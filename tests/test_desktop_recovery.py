"""Desktop backup/startup boundaries. Windows branches are simulated on Linux.

No result in this file is evidence of a native Windows installation.
"""
import errno
import hashlib
import io
import json
from pathlib import Path
import socket
import sqlite3
import sys
import threading
from contextlib import closing

import pytest

import backup_service as service
import start_local as launcher
from tools import backup_database as snapshots
from tools import backup_status
from test_backups import database, FakeStorage


def database_records(path):
    # A read-only SQLite connection can checkpoint existing WAL bytes when its
    # last peer closes. Compare all schema/rows, not incidental file headers.
    with closing(sqlite3.connect(path)) as connection:
        return tuple(connection.iterdump())


def test_staging_does_not_require_unix_only_fchmod(tmp_path, monkeypatch):
    # Simulate Python's Windows os surface, without replacing the host OS.
    monkeypatch.delattr(snapshots.os, 'fchmod', raising=False)
    staging = snapshots.private_staging(tmp_path / 'snapshot.sqlite3')
    assert staging.is_file()
    if snapshots.os.name == 'posix':
        assert staging.stat().st_mode & 0o777 == 0o600
    staging.unlink()


def test_windows_style_flush_requires_writable_file_and_snapshot_still_succeeds(tmp_path, monkeypatch):
    source = database(tmp_path)
    original_open, original_sync = Path.open, snapshots.os.fsync
    writable = {}

    def track_open(path, *args, **kwargs):
        handle = original_open(path, *args, **kwargs)
        if str(path).endswith('.staging'):
            writable[handle.fileno()] = handle.writable()
        return handle

    def windows_flush(fd):
        if fd in writable and not writable[fd]:
            raise OSError(errno.EINVAL, 'Synthetic Windows rejection of read-only flush')
        return original_sync(fd)

    monkeypatch.setattr(Path, 'open', track_open)
    monkeypatch.setattr(snapshots.os, 'fsync', windows_flush)
    old_style = tmp_path / 'old.staging'
    old_style.write_bytes(b'old behavior')
    with old_style.open('rb') as handle:
        with pytest.raises(OSError) as raised:
            windows_flush(handle.fileno())
        assert raised.value.errno == errno.EINVAL
    old_style.unlink()
    target = snapshots.backup(source, tmp_path / 'snapshot.sqlite3')
    service.validate_database(target)
    assert not list(tmp_path.glob('.*.staging'))


def test_windows_publish_uses_no_replace_rename_without_hardlink_requirement(tmp_path, monkeypatch):
    stage = tmp_path / 'snapshot.staging'
    stage.write_bytes(b'complete')
    target = tmp_path / 'snapshot.sqlite3'
    real_link, real_unlink = snapshots.os.link, snapshots.os.unlink
    calls = []

    def windows_rename(source, destination):
        # Emulate Windows no-replace rename semantics on a POSIX test host.
        calls.append((source, destination))
        real_link(source, destination)
        real_unlink(source)

    monkeypatch.setattr(snapshots, 'WINDOWS', True)
    monkeypatch.setattr(snapshots.os, 'rename', windows_rename)
    monkeypatch.setattr(snapshots.os, 'link', lambda *a, **k: pytest.fail('Windows publication must not require hard links.'))
    snapshots.publish_new(stage, target)
    assert calls and target.read_bytes() == b'complete' and not stage.exists()
    stage.write_bytes(b'new complete')
    with pytest.raises(FileExistsError):
        snapshots.publish_new(stage, target)
    assert target.read_bytes() == b'complete'
    assert stage.read_bytes() == b'new complete'


def test_failed_snapshot_keeps_live_data_previous_snapshot_and_success_receipt(tmp_path, monkeypatch):
    source = database(tmp_path)
    directory = tmp_path / 'backups'
    first = service.run_backup(source, directory)
    previous = (directory / first['file']).read_bytes()
    live_before = database_records(source)
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'true')

    def interrupted(stage, output):
        assert stage.exists() and not output.exists()
        raise OSError(errno.ENOSPC, 'PRIVATE path and provider key should not appear')

    monkeypatch.setattr(snapshots, 'publish_new', interrupted)
    with pytest.raises(OSError):
        service.run_backup(source, directory)
    assert database_records(source) == live_before
    assert (directory / first['file']).read_bytes() == previous
    assert json.loads((directory / 'status.json').read_text()) == first
    assert not list(directory.glob('.*.staging'))
    summary = service.backup_status_summary(source, directory=directory)
    assert summary['state'] == 'failed' and summary['localSnapshotAvailable']
    assert summary['lastError']['code'] == 'disk-full'
    assert summary['lastError']['errno'] == errno.ENOSPC
    assert 'PRIVATE' not in json.dumps(summary)


def test_status_publication_failure_preserves_previous_receipt_and_snapshot(tmp_path, monkeypatch):
    source = database(tmp_path)
    directory = tmp_path / 'backups'
    first = service.run_backup(source, directory)
    old_status = (directory / 'status.json').read_bytes()
    original = service._write_private_json

    def fail_status(path, value):
        if path.name == 'status.json':
            raise PermissionError(errno.EACCES, 'private OS error')
        return original(path, value)

    monkeypatch.setattr(service, '_write_private_json', fail_status)
    with pytest.raises(PermissionError):
        service.run_backup(source, directory)
    assert (directory / first['file']).is_file()
    assert (directory / 'status.json').read_bytes() == old_status
    summary = service.backup_status_summary(source, directory=directory)
    assert summary['state'] == 'failed'
    assert summary['lastError']['operation'] == 'write-status'
    assert summary['lastError']['code'] == 'permission-denied'


def test_interrupted_attempt_leaves_previous_backup_and_recovers_on_next_attempt(tmp_path, monkeypatch):
    source = database(tmp_path)
    directory = tmp_path / 'backups'
    first = service.run_backup(source, directory)
    original = service.backup
    before = database_records(source)
    prior_bytes = (directory / first['file']).read_bytes()
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'true')

    def interrupted(database_path, target):
        partial = snapshots.private_staging(target)
        partial.write_bytes(b'incomplete synthetic snapshot')
        raise KeyboardInterrupt()

    monkeypatch.setattr(service, 'backup', interrupted)
    with pytest.raises(KeyboardInterrupt):
        service.run_backup(source, directory)
    assert database_records(source) == before
    assert (directory / first['file']).read_bytes() == prior_bytes
    assert json.loads((directory / 'status.json').read_text()) == first
    assert service.backup_status_summary(source, directory=directory)['state'] == 'running'
    assert len(list(directory.glob('nabu-*.sqlite3'))) == 1
    monkeypatch.setattr(service, 'backup', original)
    service.run_backup(source, directory)
    assert service.backup_status_summary(source, directory=directory)['state'] == 'ready'
    assert database_records(source) == before


def test_windows_sharing_violation_is_not_misreported_as_directory_permissions():
    error = PermissionError(errno.EACCES, 'PRIVATE OS MESSAGE')
    error.winerror = 32
    details = service.failure_details(error)
    assert details['code'] == 'file-locked'
    assert details['errno'] == errno.EACCES and details['winerror'] == 32
    assert 'PRIVATE' not in json.dumps(details)


def test_unavailable_destination_is_preserved_and_failure_is_available_in_memory(tmp_path):
    source = database(tmp_path)
    directory = tmp_path / 'not-a-directory'
    directory.write_bytes(b'existing operator file')
    before = source.read_bytes()
    with pytest.raises(OSError):
        service.run_backup(source, directory)
    assert source.read_bytes() == before
    assert directory.read_bytes() == b'existing operator file'
    summary = service.backup_status_summary(source, directory=directory)
    assert summary['state'] == 'failed'
    assert summary['lastError']['code'] == 'destination-unavailable'


def test_safe_failure_diagnostics_hide_paths_sdk_messages_and_config_values(tmp_path, monkeypatch):
    from cryptography.fernet import Fernet
    source = database(tmp_path)
    directory = tmp_path / 'backups'
    secret = 'DO_NOT_EXPORT_PRIVATE_VALUES'
    monkeypatch.setenv('NABU_BACKUP_BUCKET', secret)
    monkeypatch.setenv('NABU_BACKUP_ENDPOINT', 'https://' + secret)

    class BrokenStorage(FakeStorage):
        def upload_file(self, *args, **kwargs):
            raise RuntimeError(secret + str(source))

    with pytest.raises(RuntimeError):
        service.run_backup(source, directory, secret, Fernet.generate_key().decode(), client=BrokenStorage())
    summary = service.backup_status_summary(source, directory=directory)
    encoded = json.dumps(summary)
    assert secret not in encoded and str(source) not in encoded and str(directory) not in encoded
    assert summary['lastError']['code'] == 'offsite-error'
    assert summary['lastError']['operation'] == 'upload-snapshot'
    assert summary['offsiteConfigured'] is True
    assert summary['independentRestoreVerified'] is False


def test_failed_latest_attempt_cannot_pass_monitor_with_older_success(tmp_path, monkeypatch, capsys):
    source = database(tmp_path)
    directory = tmp_path / 'backups'
    service.run_backup(source, directory)
    original = service._run_backup
    monkeypatch.setattr(service, '_run_backup', lambda *a, **k: (_ for _ in ()).throw(OSError(errno.ENOSPC, 'secret')))
    with pytest.raises(OSError):
        service.run_backup(source, directory)
    monkeypatch.setattr(sys, 'argv', ['backup_status', '--directory', str(directory)])
    assert backup_status.main() == 1
    assert 'secret' not in capsys.readouterr().out
    monkeypatch.setattr(service, '_run_backup', original)
    service.run_backup(source, directory)
    assert backup_status.main() == 0


def test_bad_backup_interval_does_not_prevent_app_startup(tmp_path, monkeypatch, caplog):
    source = database(tmp_path)
    directory = tmp_path / 'backups'
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'true')
    monkeypatch.setenv('NABU_BACKUP_DIR', str(directory))
    monkeypatch.setenv('NABU_BACKUP_INTERVAL_SECONDS', 'PRIVATE_CONFIGURATION_VALUE')
    stop, thread = service.start_worker(source)
    assert thread is None and not stop.is_set()
    summary = service.backup_status_summary(source)
    assert summary['state'] == 'failed'
    assert summary['lastError']['operation'] == 'configure-worker'
    assert 'PRIVATE_CONFIGURATION_VALUE' not in json.dumps(summary) + caplog.text


def test_worker_logs_safe_operation_and_numeric_os_error(tmp_path, monkeypatch, caplog):
    source = database(tmp_path)
    monkeypatch.setenv('NABU_BACKUP_ENABLED', 'true')
    monkeypatch.setenv('NABU_BACKUP_DIR', str(tmp_path / 'backups'))
    attempted = threading.Event()

    def fail(*args, **kwargs):
        attempted.set()
        error = OSError(errno.EACCES, 'PRIVATE_MESSAGE', '/PRIVATE_PATH')
        error.winerror = 5
        raise snapshots.operation_error(error, 'flush-snapshot', 'backup-destination')

    monkeypatch.setattr(service, 'run_backup', fail)
    stop, thread = service.start_worker(source)
    try:
        assert attempted.wait(2)
    finally:
        stop.set()
        thread.join(timeout=2)
    assert not thread.is_alive()
    assert 'errno=13' in caplog.text and 'winerror=5' in caplog.text
    assert 'flush-snapshot' in caplog.text
    assert 'PRIVATE_MESSAGE' not in caplog.text and 'PRIVATE_PATH' not in caplog.text


def test_offline_setup_never_attempts_network_or_creates_environment(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher, 'ROOT', tmp_path)
    (tmp_path / 'requirements.txt').write_text('fastapi==0.165.0\n')
    (tmp_path / 'requirements-lock.txt').write_text('starlette==1.6.0\n')
    monkeypatch.setattr(launcher.venv, 'EnvBuilder', lambda *a, **k: pytest.fail('Offline setup must not create an environment.'))
    monkeypatch.setattr(launcher.subprocess, 'run', lambda *a, **k: pytest.fail('Offline setup must not download packages.'))
    with pytest.raises(RuntimeError, match='already prepared environment'):
        launcher.bootstrap(['--offline'], offline=True)
    assert not (tmp_path / '.venv').exists()


def test_prepared_offline_startup_reuses_dependencies_without_pip(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher, 'ROOT', tmp_path)
    requirements = tmp_path / 'requirements.txt'
    requirements.write_text('fastapi==0.165.0\n')
    (tmp_path / 'requirements-lock.txt').write_text('starlette==1.6.0\n')
    executable = tmp_path / '.venv' / ('Scripts/python.exe' if launcher.os.name == 'nt' else 'bin/python')
    executable.parent.mkdir(parents=True)
    executable.write_bytes(b'fixture')
    (tmp_path / '.venv/.nabu-requirements-sha256').write_text(launcher.dependency_fingerprint())
    monkeypatch.setattr(launcher.subprocess, 'run', lambda *a, **k: pytest.fail('Prepared offline startup must not run pip.'))
    called = []
    monkeypatch.setattr(launcher.subprocess, 'call', lambda command, **kwargs: called.append(command) or 0)
    assert launcher.bootstrap(['--offline', '--no-browser'], offline=True) == 0
    assert '--ready' in called[0] and '--offline' in called[0]


def test_changed_lockfile_requires_setup_again_and_offline_does_not_download(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher, 'ROOT', tmp_path)
    (tmp_path / 'requirements.txt').write_text('fastapi==0.165.0\n')
    lock = tmp_path / 'requirements-lock.txt'
    lock.write_text('starlette==1.6.0\n')
    executable = tmp_path / '.venv' / ('Scripts/python.exe' if launcher.os.name == 'nt' else 'bin/python')
    executable.parent.mkdir(parents=True)
    executable.write_bytes(b'fixture')
    marker = tmp_path / '.venv/.nabu-requirements-sha256'
    marker.write_text(launcher.dependency_fingerprint())
    lock.write_text('starlette==1.6.1\n')
    commands = []
    monkeypatch.setattr(launcher.subprocess, 'run', lambda command, **kw: commands.append(command))
    monkeypatch.setattr(launcher.subprocess, 'call', lambda *a, **kw: 0)
    with pytest.raises(RuntimeError, match='already prepared environment'):
        launcher.bootstrap(['--offline'], offline=True)
    assert commands == []
    assert launcher.bootstrap([]) == 0
    assert commands[0][-2:] == ['-c', str(lock)]
    assert marker.read_text() == launcher.dependency_fingerprint()


def test_unreadable_build_identity_has_actionable_startup_error(tmp_path, monkeypatch):
    import build_identity
    monkeypatch.chdir(launcher.ROOT)
    monkeypatch.setattr(launcher, 'prepare_environment', lambda *a: (8000, 'http://127.0.0.1:8000', tmp_path / 'unused.sqlite3'))
    monkeypatch.setattr(build_identity, 'runtime_identity', lambda *a: {'integrityStatus': 'unavailable'})
    with pytest.raises(RuntimeError, match='Re-extract the complete application package'):
        launcher.main(['--ready', '--check'])
    assert not (tmp_path / 'unused.sqlite3').exists()


def test_browser_open_requires_current_launch_and_installation(monkeypatch):
    bodies = [
        {'service': 'nabu', 'instanceId': 'this-launch', 'installationId': 'other-copy'},
        {'service': 'nabu', 'instanceId': 'previous-launch', 'installationId': 'this-copy'},
        {'service': 'nabu', 'instanceId': 'this-launch', 'installationId': 'this-copy'},
    ]
    observed = []

    class Response(io.BytesIO):
        status = 200

    class Opener:
        def open(self, url, **kwargs):
            observed.append(url)
            return Response(json.dumps(bodies.pop(0)).encode())

    monkeypatch.setattr(launcher.urllib.request, 'build_opener', lambda *a: Opener())
    monkeypatch.setattr(launcher.time, 'sleep', lambda *a: None)
    opened = []
    monkeypatch.setattr(launcher.webbrowser, 'open', opened.append)
    launcher.open_when_ready('http://127.0.0.1:8000', 'this-launch', 'this-copy')
    assert len(observed) == 3
    assert opened == ['http://127.0.0.1:8000/explore']


def test_occupied_port_does_not_open_another_app_or_move_browser_storage(tmp_path, monkeypatch):
    monkeypatch.chdir(launcher.ROOT)
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        listener.listen()
        port = listener.getsockname()[1]
        monkeypatch.setattr(launcher, 'prepare_environment', lambda *a: (port, 'http://127.0.0.1:' + str(port), tmp_path / 'unused.sqlite3'))
        monkeypatch.setattr(launcher.webbrowser, 'open', lambda *a: pytest.fail('Occupied port must not open a browser.'))
        with pytest.raises(RuntimeError, match='separate browser storage|does not move browser-only work'):
            launcher.main(['--ready', '--port', str(port)])
    assert not (tmp_path / 'unused.sqlite3').exists()


def test_missing_shipped_assets_fail_before_dependency_setup(tmp_path, monkeypatch):
    # main() selects the installation directory; register restoration for later
    # tests whose real Node fixture imports are relative to the process cwd.
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(launcher, 'ROOT', tmp_path)
    monkeypatch.setattr(launcher, 'bootstrap', lambda *a, **k: pytest.fail('Incomplete extraction must be diagnosed before setup.'))
    with pytest.raises(RuntimeError, match='Extract the whole consolidated ZIP'):
        launcher.main([])
    assert not (tmp_path / '.env.local').exists()
