"""Validate and normalize an authorized source pack without fetching any data."""
import argparse
import json
from pathlib import Path
from .lexicon import Lexicon

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.input.stat().st_size > 32 * 1024 * 1024:
        parser.error('Pack exceeds 32 MiB')
    payload = json.loads(args.input.read_text(encoding='utf8'))
    catalog = Lexicon(payload)
    if args.output.exists():
        parser.error('Output exists; choose a new versioned filename')
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps({'entries': len(catalog.ids), 'sha256': catalog.version,
                     'permissionMetadataPresent': True, 'rightsIndependentlyVerified': False}))

if __name__ == '__main__':
    main()
