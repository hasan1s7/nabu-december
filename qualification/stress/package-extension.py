"""Wrap the freshly generated tracked Chrome directory. Run in the checkout root."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
args = parser.parse_args()
root = Path('chrome-extension')
manifest = root / 'manifest.json'
if not manifest.is_file():
    raise SystemExit('Missing extension manifest')
files = subprocess.check_output(['git', 'ls-files', '-z', '--', 'chrome-extension'])
paths = sorted(Path(p.decode()) for p in files.split(b'\0') if p)
unexpected = [p for p in root.rglob('*') if (p.is_symlink() or not p.is_dir()) and p not in paths]
if unexpected:
    raise SystemExit('Untracked files in the installable extension: ' +
                     ', '.join(str(p) for p in sorted(unexpected)))
if manifest not in paths:
    raise SystemExit('Extension manifest is not tracked')
# The repository generator targets an unpacked directory; fixed container metadata
# lets two hosts independently compare archives without depending on file mtimes.
with zipfile.ZipFile(args.output, 'x') as archive:
    for path in paths:
        if not path.is_file() or path.is_symlink():
            raise SystemExit(f'Unexpected file type: {path}')
        entry = zipfile.ZipInfo(path.relative_to(root).as_posix(), (1980, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, path.read_bytes(), compress_type=zipfile.ZIP_STORED)
print(hashlib.sha256(args.output.read_bytes()).hexdigest(), args.output)
