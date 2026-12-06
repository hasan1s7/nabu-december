"""Verify an unpacked Chrome extension against its recorded release ZIP before loading it."""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile


def digest(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(args):
    if not re.fullmatch(r"[0-9a-f]{40}", args.sha):
        raise ValueError("supply the full tested Git SHA from workstream 2")
    if not re.fullmatch(r"[0-9a-f]{64}", args.expected):
        raise ValueError("supply the full SHA-256 from workstream 2")
    with args.package.open("rb") as stream:
        package_hash = digest(stream)
    if package_hash != args.expected:
        raise ValueError("release package SHA-256 mismatch")
    prefix = PurePosixPath(args.manifest).parent
    if PurePosixPath(args.manifest).name != "manifest.json":
        raise ValueError("select the packaged manifest.json")
    if prefix.is_absolute() or ".." in prefix.parts or "\\" in str(prefix):
        raise ValueError("invalid manifest path")
    manifest_dir = args.unpacked
    files = {}
    with ZipFile(args.package) as archive:
        for info in archive.infolist():
            path = PurePosixPath(info.filename)
            if not path.is_relative_to(prefix) or info.is_dir():
                continue
            rel = path.relative_to(prefix)
            if (rel in files or rel.is_absolute() or ".." in rel.parts or
                    "\\" in info.filename or info.external_attr >> 28 == 10):
                raise ValueError("unexpected duplicate, link or path in extension")
            with archive.open(info) as src:
                files[rel] = digest(src)
    if PurePosixPath("manifest.json") not in files:
        raise ValueError("selected manifest is absent in the package")
    local = {}
    for path in manifest_dir.rglob("*"):
        if path.is_symlink():
            raise ValueError("unexpected link in unpacked directory")
        if path.is_file():
            with path.open("rb") as src:
                local[path.relative_to(manifest_dir)] = digest(src)
    if local != files:
        raise ValueError("unpacked file list or content differs from packaged extension")
    manifest = json.loads((manifest_dir / "manifest.json").read_text(encoding="utf-8"))
    command = subprocess.run([str(args.chrome), "--version"], capture_output=True, text=True, timeout=10)
    version = command.stdout.strip()
    if command.returncode or not re.fullmatch(r"Google Chrome(?: for Testing)? \d+(\.\d+){3}(?: (?:beta|dev|canary))?", version):
        raise ValueError("a working Google Chrome binary or Chrome for Testing binary is required")
    return {"tested_input_git_sha": args.sha, "package_sha256": package_hash,
            "chrome_version": version, "manifest_version": manifest["version"],
            "packaged_manifest": args.manifest, "matched_files": len(files),
            "verified": "input bytes and browser executable only",
            "installation_observed": False, "flow_observed": False}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--expected", required=True)
    parser.add_argument("--package", type=Path, required=True)
    parser.add_argument("--manifest", required=True, help="manifest.json path inside release ZIP")
    parser.add_argument("--unpacked", type=Path, required=True, help="directory to select in Load unpacked")
    parser.add_argument("--chrome", type=Path, required=True, help="path to the actual Google Chrome binary")
    try:
        print(json.dumps(verify(parser.parse_args()), indent=2))
    except (BadZipFile, OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        sys.exit(f"Input verification stopped: {exc}")
