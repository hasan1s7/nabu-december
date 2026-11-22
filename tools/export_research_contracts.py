#!/usr/bin/env python3
"""Export the maintained strict request schemas; contains no account data."""
import argparse
import json
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import research_backend as r

ROUTES = {
    'POST /api/research/sources/analyze': r.Analyze,
    'POST /api/research/occurrences/resolve': r.Resolve,
    'POST /api/research/exercises/propose': r.Propose,
    'POST /api/research/posterior/snapshot': r.Snapshot,
    'POST /api/research/observations': r.ImportObservation,
    'POST /api/research/attempts/start': r.AttemptStart,
    'POST /api/research/attempts/{id}/answer': r.AttemptAnswer,
    'POST /api/research/attempts/{id}/support': r.AttemptChange,
    'POST /api/research/attempts/{id}/cancel': r.AttemptChange,
    'POST /api/research/interventions/prepare': r.Prepare,
    'POST /api/research/interventions/{id}/evaluate': r.Transition,
    'POST /api/research/interventions/{id}/deliver': r.Transition,
    'POST /api/research/interventions/{id}/cancel': r.Transition,
    'POST /api/research/receipts/{id}/reinterpret': r.Reinterpret,
    'DELETE /api/research/history': r.Erase,
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = {'schemaVersion': 1, 'extensionEquivalentPrefix': '/api/extension/research',
              'requiredAccountHeader': 'X-Nabu-Account', 'webMutationHeader': 'X-CSRF-Token',
              'requests': {path: model.model_json_schema() for path, model in ROUTES.items()}}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps({'requests': len(ROUTES), 'output': str(args.output)}))


if __name__ == '__main__':
    main()
