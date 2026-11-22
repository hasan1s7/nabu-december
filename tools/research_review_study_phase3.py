#!/usr/bin/env python3
"""Inspect an offline review or analyze a declared study dataset; no score promotion."""
import argparse
import json
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from research.milestones31_40.evidence import language_registry, write_json
from research.milestones31_40.review_study import inspect_review, analyze_study


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='operation', required=True)
    review = sub.add_parser('inspect-review')
    review.add_argument('--packet', type=Path, required=True)
    review.add_argument('--review', type=Path, required=True)
    study = sub.add_parser('analyze-study')
    study.add_argument('--protocol', type=Path, required=True)
    study.add_argument('--participants', type=Path, required=True)
    study.add_argument('--provenance', choices=['synthetic-fixture', 'human-supplied-unverified'], required=True)
    for command in (review, study):
        command.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Choose a new result path; prior evidence is never overwritten.')
    if args.operation == 'inspect-review':
        result = inspect_review(json.loads(args.packet.read_text()), json.loads(args.review.read_text()),
                                [r['code'] for r in language_registry()])
    else:
        result = analyze_study(json.loads(args.participants.read_text()), json.loads(args.protocol.read_text()), provenance=args.provenance)
    write_json(args.output, result)
    print(json.dumps({'operation': args.operation, 'output': str(args.output),
                      'qualifiedReviewVerified': False, 'humanLearningClaim': False,
                      'productScoringChanged': False}))


if __name__ == '__main__':
    main()
