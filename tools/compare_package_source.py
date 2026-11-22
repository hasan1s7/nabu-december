"""Compare every application file in a ZIP with the recovered Git checkout.

The desktop runtime manifest intentionally has a narrower inventory. Milestone
research and native source files must also match the delivered full-history tree.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile


def compare_package_source(archive, recovered):
    recovered = Path(recovered).resolve()
    if subprocess.run(['git', 'diff', '--quiet', 'HEAD', '--'], cwd=recovered).returncode:
        raise ValueError('Recovered Git checkout differs from its committed delivery tree.')
    names = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only', '-z', 'HEAD'], cwd=recovered).decode('utf-8').split('\0')
    names = {name for name in names if name}
    hashes = {}
    with zipfile.ZipFile(archive) as package:
        entries = [item.filename for item in package.infolist() if not item.is_dir() and item.filename.startswith('Nabu/')]
        if len(entries) != len(set(entries)) or {name[5:] for name in entries} != names:
            raise ValueError('Archive application file inventory differs from the recovered Git tree.')
        for name in sorted(names):
            path = recovered / name
            if path.is_symlink() or not path.resolve().is_relative_to(recovered) or not path.is_file():
                raise ValueError('Recovered application source contains an unsupported path.')
            with path.open('rb') as stream:
                expected = hashlib.file_digest(stream, 'sha256').hexdigest()
            with package.open('Nabu/' + name) as stream:
                observed = hashlib.file_digest(stream, 'sha256').hexdigest()
            if observed != expected:
                raise ValueError('Archive application bytes differ from recovered Git source: ' + name)
            hashes[name] = observed
    fingerprint = hashlib.sha256(json.dumps(hashes, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return {'status': 'passed', 'fileCount': len(hashes), 'sha256': fingerprint,
            'scope': 'Every tracked application file, including native sources, research inputs, evidence and documentation; excludes only outer package metadata and history bundle.'}
