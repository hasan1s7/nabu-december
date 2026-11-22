"""Small deterministic evidence utilities for the separate research milestones."""
from __future__ import annotations
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
from pathlib import Path
import platform
import subprocess

ROOT = Path(__file__).resolve().parents[2]


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')


def digest(value):
    return hashlib.sha256(value).hexdigest()


def file_digest(path):
    return digest(Path(path).read_bytes())


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False) + '\n')


def language_registry(root=ROOT):
    script = "import {LANGUAGES} from './public/nabu-core.js';console.log(JSON.stringify(LANGUAGES.map(([code,name])=>({code,name}))));"
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=root, text=True))


def execution_identity(paths, root=ROOT):
    """The actual inputs certify a run; an older release manifest does not."""
    relative = sorted({str(Path(p).resolve().relative_to(root)) for p in paths})
    files = {p: file_digest(root / p) for p in relative}
    try:
        head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
        dirty = bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=root, text=True))
    except (OSError, subprocess.CalledProcessError):
        head, dirty = None, None
    packages = {name: importlib.metadata.version(name) for name in ('numpy', 'scipy', 'matplotlib')}
    return {'sourceHeadAtRun': head, 'workingTreeDirty': dirty, 'inputFiles': files,
            'inputFingerprint': digest(canonical(files)), 'python': platform.python_version(),
            'node': subprocess.check_output(['node', '--version'], cwd=root, text=True).strip(),
            'packages': packages,
            'platform': platform.platform(), 'generatedAt': datetime.now(timezone.utc).isoformat(),
            'identityScope': 'Exact enumerated research inputs; not certification of other product or platform behavior.'}


def unchanged(identity, root=ROOT):
    return all(file_digest(root / p) == h for p, h in identity['inputFiles'].items())
