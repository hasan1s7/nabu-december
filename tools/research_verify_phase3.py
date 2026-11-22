#!/usr/bin/env python3
"""Read stored research artifacts, verify reconstruction and actual byte costs."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import sys
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from research.milestones31_40.evidence import canonical, digest, unchanged, write_json
from research.milestones31_40.finite import decode_frame, posterior
from research.milestones31_40.natural import read_corpus, fold_for, original_bytes, recover


def verify(directory):
    directory = Path(directory)
    receipt = json.loads((directory/'RESULTS.json').read_text())
    if not unchanged(receipt['identity']):
        raise ValueError('Research source inputs differ from this receipt; rerun on the intended revision.')
    verified = {}
    rep = directory/'representation'
    if rep.exists():
        result = json.loads((rep/'RESULTS.json').read_text())
        model_bytes, cases_bytes = (rep/'MODEL.json').read_bytes(), (rep/'CASES.json').read_bytes()
        model, cases = json.loads(model_bytes), json.loads(cases_bytes)
        likelihood = np.asarray(model['measurement'])
        beliefs = np.array([posterior(model['testPriors'][case['prior']], case['history'], likelihood)[0] for case in cases])
        decoder_bytes = sum((ROOT/path).stat().st_size for path in
            ('research/milestones31_40/finite.py', 'research/milestones31_40/evidence.py', 'research/milestones31_40/__init__.py'))
        if canonical(model) != model_bytes or canonical(cases) != cases_bytes:
            raise ValueError('Representation identity/model metadata must match the stored bytes being charged.')
        for row in result['results']:
            frame = (rep/(row['representation']+'.nrep')).read_bytes()
            if digest(frame) != row['sha256']:
                raise ValueError('Stored representation hash mismatch.')
            decoded = decode_frame(frame)
            error = float(np.max(np.abs((decoded-beliefs) @ likelihood)))
            if abs(error-row['maximumQueryError']) > 1e-12:
                raise ValueError('Stored representation does not reproduce its prediction error.')
            total = len(frame)+len(model_bytes)+len(cases_bytes)+decoder_bytes
            if total != row['completeStoredBytes']:
                raise ValueError('Complete representation cost differs from the actual delivered bytes.')
        verified['representationFrames'] = len(result['results'])
        verified['representationActualMetadataBytes'] = len(model_bytes)+len(cases_bytes)
        verified['representationActualCostsVerified'] = True
    arabic = directory/'arabic'
    if arabic.exists():
        result, corpus = json.loads((arabic/'RESULTS.json').read_text()), read_corpus()
        source_bytes = 0
        for path, expected in result['decoderSources'].items():
            raw = (ROOT/path).read_bytes()
            if digest(raw) != expected:
                raise ValueError('Decoder implementation differs from recorded bytes.')
            source_bytes += len(raw)
        rights_bytes = 0
        for path, expected in result['sharedRightsSources'].items():
            raw = (ROOT/path).read_bytes()
            if digest(raw) != expected:
                raise ValueError('Rights or provenance file differs from recorded bytes.')
            rights_bytes += len(raw)
        totals = {}
        for row in result['runs']:
            blob = (arabic/f"fold-{row['fold']}-{row['method']}.nat").read_bytes()
            target = original_bytes([r for r in corpus if fold_for(r['documentId']) == row['fold']])
            if digest(blob) != row['artifactSha256'] or recover(blob) != target:
                raise ValueError('Stored natural-text artifact failed exact source reconstruction.')
            parts = sum(row[key] for key in ('modelBytes', 'codedPayloadBytes', 'codecHeaderBytes', 'identityAndAdapterMetadataBytes'))
            if len(blob) != row['completeStreamBytes'] or parts != len(blob):
                raise ValueError('Natural stream costs omit or duplicate stored bytes.')
            totals[row['method']] = totals.get(row['method'], 0)+len(blob)
        for row in result['summary']:
            if totals[row['method']]+source_bytes+rights_bytes != row['completeBytesPlusSharedDecoderAndRights']:
                raise ValueError('Shared natural-codec implementation or rights costs do not reconcile.')
        verified['naturalTextArchives'] = len(result['runs'])
        verified['naturalTextActualCostsVerified'] = True
        verified['naturalOriginalSentencesVerified'] = len(corpus)
    if not unchanged(receipt['identity']):
        raise ValueError('Source inputs changed during stored-artifact verification.')
    return {'schemaVersion': 1, 'status': 'stored-artifacts-verified',
        'inputFingerprint': receipt['identity']['inputFingerprint'], 'verified': verified,
        'qualifiedReviewAccepted': False, 'humanLearningEvidence': False, 'productPolicyChanged': False,
        'scope': 'Read actual stored streams and reconstruct their declared objects. This does not accept platforms, providers, language quality or human outcomes.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        raise SystemExit('Output already exists; preserve previous evidence and choose a new path.')
    result = verify(args.directory)
    write_json(args.output, result)
    print(json.dumps(result))


if __name__ == '__main__':
    main()
