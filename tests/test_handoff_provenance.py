"""A verified working tree cannot be reported as delivered before it is committed."""
import importlib.util
from pathlib import Path
import subprocess

import pytest


@pytest.fixture
def handoff(monkeypatch):
    tools = Path(__file__).resolve().parents[1] / 'tools'
    monkeypatch.syspath_prepend(str(tools))
    spec = importlib.util.spec_from_file_location('handoff_provenance_fixture', tools / 'build_day4_handoff.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize('state', ['clean', 'modified', 'untracked'])
def test_handoff_requires_committed_source_even_when_current_bytes_are_verified(tmp_path, handoff, state):
    subprocess.run(['git', 'init', '-q'], cwd=tmp_path, check=True)
    source = tmp_path / 'source.py'
    source.write_text('# committed source\n')
    subprocess.run(['git', 'add', 'source.py'], cwd=tmp_path, check=True)
    subprocess.run(['git', '-c', 'user.name=Release Fixture', '-c', 'user.email=fixture@example.invalid',
                    'commit', '-qm', 'Fixture source'], cwd=tmp_path, check=True)
    if state == 'modified':
        source.write_text('# changed and verified, but not present in bundle HEAD\n')
    elif state == 'untracked':
        (tmp_path / 'new_module.py').write_text('# verified, but absent from bundle HEAD\n')
    verified = handoff.source_manifest(tmp_path)
    assert handoff.source_manifest(tmp_path) == verified
    if state == 'clean':
        handoff.require_clean_worktree(tmp_path)
    else:
        with pytest.raises(SystemExit, match='Commit tracked changes and untracked files'):
            handoff.require_clean_worktree(tmp_path)


@pytest.mark.parametrize('ref_head,ref_branch,accepted', [
    ('a' * 40, 'release/2026-11-23-day-one', True),
    ('a' * 40, 'another-branch', False),
    ('b' * 40, 'release/2026-11-23-day-one', False),
])
def test_bundle_requires_the_exact_head_on_the_documented_recovery_branch(handoff, ref_head, ref_branch, accepted):
    # An unrelated ref may contain the correct commit; it cannot make the
    # documented `git clone -b release/...` command recover another revision.
    refs = f"{ref_head} refs/heads/{ref_branch}\n{'a' * 40} refs/heads/unrelated\n"
    if accepted:
        handoff.require_bundle_branch(refs, 'a' * 40)
    else:
        with pytest.raises(SystemExit, match='documented release branch'):
            handoff.require_bundle_branch(refs, 'a' * 40)
