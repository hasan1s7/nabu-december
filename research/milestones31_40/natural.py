"""Lossless natural Arabic text coding, isolated from inference and teaching.

Uses the original_text field of the pinned CC BY-SA 3.0 Arabic PUD corpus.
The inherited finite morphology inventory remains a supplied, unreviewed
mechanism prior. It is neither a learned analyzer nor gold Arabic morphology.
"""
from __future__ import annotations
from collections import defaultdict
import gzip
import hashlib
import json
import lzma
from pathlib import Path
import re
import struct
import time
import zlib

from research.arabic_mdl.codec import (decode, encode, train_morph_model,
                                     train_token_model)
from research.arabic_mdl.corpus import GRAMMAR
from .evidence import ROOT, canonical, digest, write_json

DATA = ROOT / 'research/milestones31_40/data/arabic-pud'
EXPECTED = 'befc6dd18b5b8803644ae8208e2e5f52c0957a36437627c05110914ec42281a3'


def read_corpus(path=DATA / 'ar_pud-ud-test.conllu'):
    raw = Path(path).read_bytes()
    if digest(raw) != EXPECTED:
        raise ValueError('natural corpus differs from the pinned source bytes')
    result = []
    for block in raw.decode('utf-8').split('\n\n'):
        metadata = {}
        for line in block.split('\n'):
            if line.startswith('# ') and ' = ' in line:
                key, _, value = line[2:].partition(' = ')
                metadata[key] = value
        if metadata:
            if not all(key in metadata for key in ('newdoc id', 'sent_id', 'original_text')):
                raise ValueError('source identity/original text missing')
            text = metadata['original_text']
            if not text or '\r' in text or '\n' in text:
                raise ValueError('unsupported original text record')
            result.append({'sourceId': metadata['sent_id'], 'documentId': metadata['newdoc id'], 'text': text})
    if len(result) != 1000 or len({r['sourceId'] for r in result}) != 1000:
        raise ValueError('unexpected source inventory')
    return result


def fold_for(document_id):
    return int(hashlib.sha256(document_id.encode('utf-8')).hexdigest()[:8], 16) % 10


def tokens_for(rows):
    """Whitespace is retained; an empty record codes an original sentence LF."""
    tokens = []
    for row in rows:
        tokens.extend(re.findall(r'\s+|\S+', row['text']))
        tokens.append('')
    return tokens


def original_bytes(rows):
    return ''.join(r['text'] + '\n' for r in rows).encode('utf-8')


def tokens_to_original(tokens):
    return ''.join('\n' if token == '' else token for token in tokens).encode('utf-8')


def wrap(metadata, payload):
    header = canonical(metadata)
    return b'NAT1\0' + struct.pack('<I', len(header)) + header + payload


def recover(blob):
    if len(blob) < 9 or blob[:5] != b'NAT1\0':
        raise ValueError('invalid natural coding artifact')
    length = struct.unpack('<I', blob[5:9])[0]
    if length > 100000 or 9 + length > len(blob):
        raise ValueError('invalid natural coding metadata')
    header = json.loads(blob[9:9 + length])
    payload = blob[9 + length:]
    method = header['method']
    if method == 'utf8':
        raw = payload
    elif method == 'gzip':
        raw = gzip.decompress(payload)
    elif method == 'xz':
        raw = lzma.decompress(payload)
    elif method.startswith('nmdl-'):
        raw = tokens_to_original(decode(payload))
    else:
        raise ValueError('unsupported natural codec')
    if len(raw) != header['targetBytes'] or digest(raw) != header['targetSha256']:
        raise ValueError('recovered natural text differs from its exact target')
    return raw


def experiment(output):
    output = Path(output); output.mkdir(parents=True, exist_ok=False)
    corpus = read_corpus()
    splits = {str(fold): [r['sourceId'] for r in corpus if fold_for(r['documentId']) == fold] for fold in range(10)}
    write_json(output / 'FOLDS.json', {'unit': 'upstream documentId', 'assignment': 'first 32 SHA-256 bits modulo 10',
               'tenFoldCrossValidation': True, 'folds': splits})
    rows = []
    decoder_sources = [Path(__file__), ROOT/'research/arabic_mdl/codec.py', ROOT/'research/arabic_mdl/corpus.py',
                       ROOT/'research/milestones31_40/evidence.py', ROOT/'research/milestones31_40/__init__.py',
                       ROOT/'research/arabic_mdl/__init__.py']
    decoder_bytes = sum(p.stat().st_size for p in decoder_sources)
    rights_files = [DATA/name for name in ('LICENSE.txt', 'README.upstream.md', 'PROVENANCE.json')]
    rights_bytes = sum(p.stat().st_size for p in rights_files)
    for fold in range(10):
        train = [r for r in corpus if fold_for(r['documentId']) != fold]
        test = [r for r in corpus if fold_for(r['documentId']) == fold]
        assert not ({r['documentId'] for r in train} & {r['documentId'] for r in test})
        train_tokens, test_tokens = tokens_for(train), tokens_for(test)
        target = original_bytes(test)
        assert tokens_to_original(test_tokens) == target
        for method in ('utf8', 'gzip', 'xz', 'nmdl-bytes', 'nmdl-bpe', 'nmdl-morphology', 'nmdl-morphology_dictionary'):
            start = time.perf_counter()
            metrics = {'model_bytes': 0, 'payload_bytes': 0, 'headers_bytes': 0,
                       'morph_records': 0, 'exceptions': 0, 'ambiguous': 0}
            if method == 'utf8':
                payload = target
            elif method == 'gzip':
                payload = gzip.compress(target, compresslevel=9, mtime=0)
            elif method == 'xz':
                payload = lzma.compress(target, preset=6)
            else:
                kind = method.removeprefix('nmdl-')
                if kind.startswith('morphology'):
                    model = train_morph_model(train_tokens, GRAMMAR, dictionary=kind.endswith('_dictionary'))
                else:
                    model = train_token_model(train_tokens, kind, budget=320)
                payload, metrics = encode(test_tokens, model)
            metadata = {'schemaVersion': 1, 'method': method, 'fold': fold, 'targetSha256': digest(target),
                        'targetBytes': len(target), 'sourceCorpusSha256': EXPECTED,
                        'sourceIds': [r['sourceId'] for r in test],
                        'object': 'ordered upstream original_text records, unchanged Unicode/whitespace, terminal LF per sentence',
                        'adapter': 'whitespace runs retained; empty NMDL record represents sentence LF',
                        'license': 'CC-BY-SA-3.0', 'sourceProvenance': 'research/milestones31_40/data/arabic-pud/PROVENANCE.json'}
            blob = wrap(metadata, payload)
            if recover(blob) != target:
                raise AssertionError('natural corpus failed exact reconstruction')
            generic = zlib.compress(blob, 9)
            if recover(zlib.decompress(generic)) != target:
                raise AssertionError('compressed complete frame failed reconstruction')
            (output / f'fold-{fold}-{method}.nat').write_bytes(blob)
            rows.append({'fold': fold, 'method': method, 'testSentences': len(test),
                         'trainSentences': len(train), 'targetBytes': len(target),
                         'modelBytes': metrics['model_bytes'], 'codedPayloadBytes': metrics['payload_bytes'] or len(payload),
                         'codecHeaderBytes': metrics['headers_bytes'],
                         'identityAndAdapterMetadataBytes': len(blob)-len(payload),
                         'completeStreamBytes': len(blob), 'completeStreamBitsPerSourceByte': 8*len(blob)/len(target),
                         'zlibCompleteStreamBytes': len(generic),
                         'implementationSourceBytesIfNotAlreadyShared': decoder_bytes,
                         'completeWithUnsharedImplementationBytes': len(blob)+decoder_bytes,
                         'morphologicallyCodedRecords': metrics['morph_records'],
                         'exceptionRecords': metrics['exceptions'], 'ambiguousRecords': metrics['ambiguous'],
                         'recordCountIncludingWhitespaceAndSentenceBoundaries': len(test_tokens),
                         'seconds': time.perf_counter()-start, 'artifactSha256': digest(blob),
                         'exactOriginalReconstruction': True})
    summary = []
    for method in sorted({r['method'] for r in rows}):
        group = [r for r in rows if r['method'] == method]
        total = sum(r['completeStreamBytes'] for r in group)
        total_source = sum(r['targetBytes'] for r in group)
        summary.append({'method': method, 'folds': 10, 'completeStreamBytes': total,
                        'targetBytes': total_source, 'bitsPerSourceByte': 8*total/total_source,
                        'zlibCompleteStreamBytes': sum(r['zlibCompleteStreamBytes'] for r in group),
                        'completeBytesPlusOneSharedDecoderSource': total+decoder_bytes,
                        'sharedAttributionLicenseProvenanceBytes': rights_bytes,
                        'completeBytesPlusSharedDecoderAndRights': total+decoder_bytes+rights_bytes,
                        'modelBytes': sum(r['modelBytes'] for r in group),
                        'codedPayloadBytes': sum(r['codedPayloadBytes'] for r in group),
                        'codecHeaderBytes': sum(r['codecHeaderBytes'] for r in group),
                        'identityAndAdapterMetadataBytes': sum(r['identityAndAdapterMetadataBytes'] for r in group),
                        'sharedDecoderSourceBytes': decoder_bytes,
                        'amortizedDecoderSourceBytesPerSentence': decoder_bytes/len(corpus),
                        'completeBytesWithSharedDecoderPerSentence': (total+decoder_bytes)/len(corpus),
                        'allRoundTripsExact': all(r['exactOriginalReconstruction'] for r in group),
                        'morphologicallyCodedRecords': sum(r['morphologicallyCodedRecords'] for r in group)})
    baseline = min(r['completeStreamBytes'] for r in summary if r['method'] in ('gzip', 'xz'))
    for row in summary:
        row['fractionAboveBestGenericBaseline'] = row['completeStreamBytes']/baseline-1
    report = {'schemaVersion': 1, 'status': 'executed', 'syntheticText': False, 'humanLearningEvidence': False,
              'productPolicyChanged': False, 'sentences': len(corpus), 'documents': len({r['documentId'] for r in corpus}),
              'language': 'ar', 'varietyScope': 'Human-translated news/Wikipedia Arabic PUD text; not evidence for all Arabic varieties.',
              'corpusSha256': EXPECTED, 'sourceField': 'original_text',
              'normalization': 'none', 'learnedCodecTraining': 'Other nine document-disjoint folds only; no held-out frequencies, BPE merges or dictionary entries learned at test time.',
              'morphologyPrior': 'Inherited fixed 16-root, six-pattern authored inventory, fully charged in each frame; unreviewed mechanism hypothesis, not a corpus analyzer.',
              'criteria': {'losslessRequired': True, 'improvementRequiredAgainst': 'best complete gzip/xz stream after all model, exception, ordering and metadata costs',
                           'decision': 'Retain or reject this codec claim only; no effect on learner inference or teaching policy.'},
              'summary': summary, 'runs': rows,
              'decoderSources': {str(p.relative_to(ROOT)): digest(p.read_bytes()) for p in decoder_sources},
              'sharedRightsSources': {str(p.relative_to(ROOT)): digest(p.read_bytes()) for p in rights_files},
              'costBoundary': 'Every per-fold model/frequency table/grammar/dictionary/header/record delimiter and source-ID metadata byte is included. The same complete unified benchmark decoder source is reported separately and once across ten archives for every method; this is a shared implementation cost, not a minimal standalone codec binary. Common Python/NumPy/stdlib runtime is external infrastructure, not claimed to shrink. This text-coding object does not encode syntactic annotations, English translations or human outcomes.',
              'limitation': 'A single translated news/wiki corpus is not a representative Arabic-language benchmark, qualified morphological review, unseen-root-family test or learning study. No gold morphology at test time. Training/test documents are disjoint; cross-document lexical overlap is expected and not a leakage-free family-generalization claim.'}
    write_json(output / 'RESULTS.json', report)
    return report
