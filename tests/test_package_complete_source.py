from pathlib import Path
import subprocess
import zipfile

import pytest

from tools.compare_package_source import compare_package_source


def package_fixture(tmp_path):
    root = tmp_path / 'recovered'
    root.mkdir()
    subprocess.run(['git', 'init', '-q', str(root)], check=True)
    for name, content in [('server.py', 'pass\n'), ('research/experiment.py', 'value = 1\n'),
                          ('mobile/Share.swift', '// native source\n'), ('docs/evidence.json', '{}\n')]:
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
    subprocess.run(['git', 'add', '.'], cwd=root, check=True)
    subprocess.run(['git', '-c', 'user.name=Disposable fixture', '-c', 'user.email=fixture@example.invalid',
                    'commit', '-qm', 'Synthetic package comparison fixture'], cwd=root, check=True)
    archive = tmp_path / 'delivery.zip'
    return root, archive


def write_archive(root, archive, *, corrupt=None, omit=None):
    with zipfile.ZipFile(archive, 'w') as package:
        for name in ('server.py', 'research/experiment.py', 'mobile/Share.swift', 'docs/evidence.json'):
            if name != omit:
                package.writestr('Nabu/' + name, b'changed\n' if name == corrupt else (root / name).read_bytes())
        package.writestr('START-HERE.txt', 'Outer delivery instructions.\n')


def test_full_tree_check_includes_research_native_sources_and_evidence(tmp_path):
    root, archive = package_fixture(tmp_path)
    write_archive(root, archive)
    result = compare_package_source(archive, root)
    assert result['status'] == 'passed' and result['fileCount'] == 4
    write_archive(root, archive, corrupt='research/experiment.py')
    with pytest.raises(ValueError, match='bytes differ.*research'):
        compare_package_source(archive, root)
    write_archive(root, archive, corrupt='mobile/Share.swift')
    with pytest.raises(ValueError, match='bytes differ.*mobile'):
        compare_package_source(archive, root)


def test_missing_evidence_cannot_pass_complete_delivery_comparison(tmp_path):
    root, archive = package_fixture(tmp_path)
    write_archive(root, archive, omit='docs/evidence.json')
    with pytest.raises(ValueError, match='inventory differs'):
        compare_package_source(archive, root)
