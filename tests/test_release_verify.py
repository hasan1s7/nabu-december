"""A release report must not silently pass empty output or changed source."""
from tools.release_verify import final_status, parse_test_totals, run_gate, source_manifest
import sys
import subprocess


def test_gate_totals_require_one_real_summary():
    assert parse_test_totals('javascript', 'all good') is None
    text = '# pass 12\n# fail 0\n# skipped 1\n'
    expected = {'passed': 12, 'failed': 0, 'skipped': 1, 'cancelled': 0, 'todo': 0, 'unverified': 1}
    assert parse_test_totals('dom', text) == expected
    assert parse_test_totals('javascript', text.replace('#', 'ℹ')) == expected
    assert parse_test_totals('dom', text + text) is None
    totals = parse_test_totals('python', '17 passed, 1 warning in 3.2s')
    assert totals['passed'] == 17 and totals['unverified'] == 0


def test_changed_source_and_failed_gate_invalidate_release():
    gate = [{'status': 'passed'}]
    assert final_status(gate, {'a': 'one'}, {'a': 'two'}) == 'failed'
    assert final_status([{'status': 'failed'}], {}, {}) == 'failed'
    assert final_status(gate, {'a': 'one'}, {'a': 'one'}) == 'passed'
    assert final_status([], {}, {}) == 'failed'


def test_successful_empty_test_process_is_not_a_verified_suite(tmp_path):
    result = run_gate('javascript', [sys.executable, '-c', 'print("done")'], tmp_path, 10)
    assert result['exitCode'] == 0
    assert result['status'] == 'failed'
    assert result['counts'] is None


def test_nonzero_exit_and_timeout_are_preserved(tmp_path):
    result = run_gate('command_failure', [sys.executable, '-c', 'raise SystemExit(7)'], tmp_path, 10)
    assert result['status'] == 'failed' and result['exitCode'] == 7
    result = run_gate('blocked_command', [sys.executable, '-c', 'import time; time.sleep(5)'], tmp_path, 1)
    assert result['status'] == 'failed' and result['timedOut'] and result['exitCode'] == 124


def test_skips_and_deselection_cannot_make_a_required_suite_green(tmp_path):
    for name, output in (
        ('javascript', '# pass 1\n# fail 0\n# skipped 999'),
        ('python', '1 passed, 999 deselected in 0.1s'),
        ('python', '1 passed, 2 xfailed in 0.1s'),
    ):
        result = run_gate(name, [sys.executable, '-c', 'print(' + repr(output) + ')'], tmp_path, 10)
        assert result['exitCode'] == 0 and result['counts']['unverified'] > 0
        assert result['status'] == 'failed'


def test_source_manifest_detects_shell_docker_and_tabular_source_changes(tmp_path):
    subprocess.run(['git', 'init', '--quiet', str(tmp_path)], check=True)
    for name in ('Dockerfile', 'start-local.sh', 'words.tsv'):
        (tmp_path / name).write_text('original')
    before = source_manifest(tmp_path)
    assert set(before['files']) == {'Dockerfile', 'start-local.sh', 'words.tsv'}
    for name in before['files']:
        (tmp_path / name).write_text('changed')
        assert source_manifest(tmp_path)['sha256'] != before['sha256']
        (tmp_path / name).write_text('original')


def test_source_manifest_binds_executable_research_code(tmp_path):
    subprocess.run(['git', 'init', '--quiet', str(tmp_path)], check=True)
    directory = tmp_path / 'research'
    directory.mkdir()
    source = directory / 'codec.py'
    source.write_text('MODEL = 1\n')
    before = source_manifest(tmp_path)
    assert 'research/codec.py' in before['files']
    source.write_text('MODEL = 2\n')
    assert source_manifest(tmp_path)['sha256'] != before['sha256']
