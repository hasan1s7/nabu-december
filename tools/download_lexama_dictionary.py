#!/usr/bin/env python3
"""Install the exact Lexama snapshot attached to this GitHub release."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "hasan1s7/nabu-december"
RELEASE = "nabu-december-2026-11-22"
EXPECTED_FILES = {f"words-{n:02d}.lexdb" for n in range(16)} | {"redirects.lexdb"}


def read_manifest(path: Path) -> dict:
    manifest = json.loads(path.read_text(encoding="utf-8"))
    files = manifest.get("files", {})
    if set(files) != EXPECTED_FILES:
        raise ValueError("The dictionary manifest does not describe the expected 17 assets.")
    for name, record in files.items():
        if (not isinstance(record, dict)
                or type(record.get("bytes")) is not int
                or not 0 < record["bytes"] < 2 * 1024**3
                or not re.fullmatch(r"[0-9a-f]{64}", str(record.get("sha256", "")))):
            raise ValueError(f"Invalid dictionary manifest entry: {name}")
    return files


def valid_file(path: Path, record: dict) -> bool:
    if path.is_symlink() or not path.is_file() or path.stat().st_size != record["bytes"]:
        return False
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest() == record["sha256"]


def install(data_dir: Path, files: dict, *, source_dir: Path | None = None,
            verify_only: bool = False) -> int:
    if data_dir.is_symlink():
        raise ValueError("Refusing to install into a symbolic-link dictionary directory.")
    pending = []
    for name, record in sorted(files.items()):
        target = data_dir / name
        if target.is_symlink():
            raise ValueError(f"Refusing to replace a symbolic link: {name}")
        if valid_file(target, record):
            print(f"Verified {name}", flush=True)
        else:
            pending.append((name, record))
    if not pending:
        print("All 17 dictionary files match the release manifest. All 12 languages are installed.")
        return 0
    if verify_only:
        print("Missing or invalid: " + ", ".join(name for name, _ in pending), file=sys.stderr)
        return 1
    gh = shutil.which("gh") if source_dir is None else None
    if source_dir is None and gh is None:
        raise ValueError("Install GitHub CLI from https://cli.github.com, then run 'gh auth login' "
                         "as an account with access to hasan1s7/nabu-december and run this again. "
                         "Alternatively download the .lexdb release assets in your browser and "
                         "use --source-dir with their folder.")
    print(f"Installing {len(pending)} files ({sum(r['bytes'] for _, r in pending)/1024**3:.2f} GiB). "
          "Completed, verified files are kept if you need to retry.", flush=True)
    data_dir.mkdir(parents=True, exist_ok=True)
    for name, record in pending:
        with tempfile.TemporaryDirectory(prefix=".dictionary-download-", dir=data_dir) as temp:
            downloaded = Path(temp) / name
            if source_dir is None:
                print(f"Downloading {name}…", flush=True)
                subprocess.run([gh, "release", "download", RELEASE, "--repo", REPOSITORY,
                                "--pattern", name, "--dir", temp], check=True)
            else:
                source = source_dir / name
                if not valid_file(source, record):
                    raise ValueError(f"The downloaded asset is missing or does not match its SHA-256: {name}")
                shutil.copyfile(source, downloaded)
            if not valid_file(downloaded, record):
                raise ValueError(f"Download rejected: size or SHA-256 mismatch for {name}")
            os.replace(downloaded, data_dir / name)
            print(f"Installed and verified {name}", flush=True)
    print("All 17 dictionary files installed and verified. Start Nabu with its usual launcher.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true", help="Check every asset without downloading or changing it.")
    parser.add_argument("--source-dir", type=Path, help="Use release assets already downloaded through your browser.")
    args = parser.parse_args()
    data_dir = ROOT / "lexama" / "data"
    try:
        return install(data_dir, read_manifest(data_dir / "manifest.json"),
                       source_dir=args.source_dir, verify_only=args.verify_only)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Dictionary setup stopped: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
