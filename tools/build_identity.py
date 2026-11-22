#!/usr/bin/env python3
"""Generate or verify the complete desktop source build identity."""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build_identity import IdentityError, generate_manifest, public_identity, runtime_identity


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--write', action='store_true', help='Generate root and browser manifests from committed source.')
    action.add_argument('--check', action='store_true', help='Fail if manifests, source bytes, or package labels disagree.')
    parser.add_argument('--require-clean', action='store_true', help='Reject uncommitted source when generating.')
    parser.add_argument('--root', type=Path, default=ROOT)
    args = parser.parse_args()
    try:
        if args.write:
            manifest = generate_manifest(args.root, require_clean=args.require_clean)
            print(json.dumps(public_identity(manifest), indent=2, sort_keys=True))
            return 0
        result = runtime_identity(args.root)
        print(json.dumps(result, indent=2, sort_keys=True))
        return 0 if not args.check or result['integrityStatus'] == 'matched' else 1
    except IdentityError as error:
        print(json.dumps({'status': 'failed', 'issue': str(error)}))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
