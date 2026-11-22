"""Research codec CLI. New output only; decompression needs no model file."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from .codec import decode, encode, source_bytes, train_morph_model, train_token_model
from .corpus import GRAMMAR


def read_records(path):
    raw = path.read_bytes()
    if not raw:
        return []
    if not raw.endswith(b'\n'):
        raise ValueError('Input must end in LF; byte-preserving record contract')
    records = raw.decode('utf-8').split('\n')[:-1]
    if source_bytes(records) != raw:
        raise ValueError('Input is not canonical UTF-8 line records')
    return records


def write_new(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as f:
        f.write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    train = sub.add_parser('train')
    train.add_argument('--input', type=Path, required=True)
    train.add_argument('--output', type=Path, required=True)
    train.add_argument('--method', choices=['utf8', 'bytes', 'characters', 'byte_lm1', 'bpe', 'unigram', 'morphology'], required=True)
    train.add_argument('--grammar', type=Path, help='Explicit charged grammar; default is synthetic fixture inventory')
    compress = sub.add_parser('encode')
    compress.add_argument('--input', type=Path, required=True)
    compress.add_argument('--model', type=Path, required=True)
    compress.add_argument('--output', type=Path, required=True)
    decompress = sub.add_parser('decode')
    decompress.add_argument('--input', type=Path, required=True)
    decompress.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.command == 'train':
        records = read_records(args.input)
        if args.method == 'morphology':
            grammar = json.loads(args.grammar.read_text()) if args.grammar else GRAMMAR
            model = train_morph_model(records, grammar)
        else:
            model = train_token_model(records, args.method)
        write_new(args.output, json.dumps(model, ensure_ascii=False, sort_keys=True).encode('utf-8') + b'\n')
        print(json.dumps({'method': args.method, 'model_file': str(args.output), 'scope': 'research codec, not a linguistic correctness claim'}))
    elif args.command == 'encode':
        records = read_records(args.input)
        model = json.loads(args.model.read_text())
        blob, costs = encode(records, model)
        if decode(blob) != records:
            raise AssertionError('roundtrip failed')
        write_new(args.output, blob)
        print(json.dumps({'file': str(args.output), 'costs': costs, 'exact_reconstruction': True}))
    else:
        records = decode(args.input.read_bytes())
        write_new(args.output, source_bytes(records))
        print(json.dumps({'file': str(args.output), 'records': len(records)}))


if __name__ == '__main__':
    main()
