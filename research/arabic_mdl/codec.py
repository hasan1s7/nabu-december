"""Self-contained finite precision arithmetic codecs; all decoder state is sent.

The morphology inventory is supplied and charged, not claimed to be inferred
Arabic grammar. BPE and unigram inventories are learned from training bytes.
Unicode is never normalized. The object coded is an ordered newline-free list
of UTF-8 strings, represented as UTF-8 lines with a terminal LF per record.
"""
from __future__ import annotations

import base64
from bisect import bisect_right
from collections import Counter
import hashlib
import json
import math
import struct

MAGIC = b'NMDL1\x00'
MAX_FRAME = 16 * 1024 * 1024
MAX_HEADER = 4 * 1024 * 1024
MAX_RECORDS = 100000
MAX_TEXT = 8 * 1024 * 1024
MAX_TOKEN = 1024
HALF, QUARTER, THREE_QUARTERS, MASK = 1 << 31, 1 << 30, 3 << 30, (1 << 32) - 1


def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')


def source_bytes(records):
    if not isinstance(records, list) or len(records) > MAX_RECORDS:
        raise ValueError('bounded list of records required')
    for word in records:
        if not isinstance(word, str) or '\n' in word or '\r' in word:
            raise ValueError('records must be newline-free Unicode strings')
    raw = ''.join(word + '\n' for word in records).encode('utf-8')
    if len(raw) > MAX_TEXT:
        raise ValueError('text work bound exceeded')
    return raw


def frequencies(counts, total=16384):
    """Integer quantization with positive support; actual table is transmitted."""
    values = [float(x) for x in counts]
    if not values or len(values) > 4096 or any(not math.isfinite(x) or x < 0 for x in values):
        raise ValueError('invalid frequency counts')
    mass = sum(values) + len(values)
    result = [1 + int((total - len(values)) * (x + 1) / mass) for x in values]
    return result


class Distribution:
    def __init__(self, freq):
        if not isinstance(freq, list) or not freq or len(freq) > 4096 or any(type(x) is not int or x < 1 for x in freq) or sum(freq) > 65535:
            raise ValueError('invalid finite coding distribution')
        self.freq = freq
        self.cum = [0]
        for x in freq:
            self.cum.append(self.cum[-1] + x)
        self.total = self.cum[-1]


class Encoder:
    def __init__(self):
        self.low, self.high, self.pending = 0, MASK, 0
        self.bits = []
        self.ideal_bits = 0.0
        self.symbols = 0

    def emit(self, bit):
        self.bits.append(bit)
        self.bits.extend([1 - bit] * self.pending)
        self.pending = 0

    def put(self, value, d):
        if type(value) is not int or not 0 <= value < len(d.freq):
            raise ValueError('symbol outside coding alphabet')
        width = self.high - self.low + 1
        self.high = self.low + width * d.cum[value + 1] // d.total - 1
        self.low += width * d.cum[value] // d.total
        self.ideal_bits -= math.log2(d.freq[value] / d.total)
        self.symbols += 1
        while True:
            if self.high < HALF:
                self.emit(0)
            elif self.low >= HALF:
                self.emit(1)
                self.low -= HALF
                self.high -= HALF
            elif self.low >= QUARTER and self.high < THREE_QUARTERS:
                self.pending += 1
                self.low -= QUARTER
                self.high -= QUARTER
            else:
                break
            self.low <<= 1
            self.high = (self.high << 1) | 1

    def finish(self):
        self.pending += 1
        self.emit(0 if self.low < QUARTER else 1)
        self.bits.extend([0] * ((-len(self.bits)) % 8))
        return bytes(sum(self.bits[i + j] << (7 - j) for j in range(8)) for i in range(0, len(self.bits), 8))


class Decoder:
    def __init__(self, payload):
        self.payload, self.position = payload, 0
        self.low, self.high, self.value = 0, MASK, 0
        for _ in range(32):
            self.value = (self.value << 1) | self.bit()

    def bit(self):
        i = self.position
        self.position += 1
        return (self.payload[i // 8] >> (7 - i % 8)) & 1 if i < len(self.payload) * 8 else 0

    def get(self, d):
        width = self.high - self.low + 1
        scaled = ((self.value - self.low + 1) * d.total - 1) // width
        value = bisect_right(d.cum, scaled) - 1
        if not 0 <= value < len(d.freq):
            raise ValueError('invalid arithmetic stream')
        self.high = self.low + width * d.cum[value + 1] // d.total - 1
        self.low += width * d.cum[value] // d.total
        while True:
            if self.high < HALF:
                pass
            elif self.low >= HALF:
                self.value -= HALF
                self.low -= HALF
                self.high -= HALF
            elif self.low >= QUARTER and self.high < THREE_QUARTERS:
                self.value -= QUARTER
                self.low -= QUARTER
                self.high -= QUARTER
            else:
                break
            self.low <<= 1
            self.high = (self.high << 1) | 1
            self.value = (self.value << 1) | self.bit()
        return value


def frame(header, payload):
    header_bytes = canonical(header)
    if len(header_bytes) > MAX_HEADER or len(payload) > MAX_FRAME:
        raise ValueError('coding frame work bound exceeded')
    return MAGIC + struct.pack('>II', len(header_bytes), len(payload)) + header_bytes + payload


def unframe(blob):
    if not isinstance(blob, bytes) or len(blob) > MAX_FRAME or not blob.startswith(MAGIC) or len(blob) < 14:
        raise ValueError('invalid NMDL frame')
    hlen, plen = struct.unpack('>II', blob[6:14])
    if hlen > MAX_HEADER or 14 + hlen + plen != len(blob):
        raise ValueError('invalid frame lengths')
    header = json.loads(blob[14:14 + hlen])
    if not isinstance(header, dict) or header.get('version') != 1:
        raise ValueError('unsupported frame version')
    if type(header.get('record_count')) is not int or not 0 <= header['record_count'] <= MAX_RECORDS:
        raise ValueError('invalid record bound')
    if type(header.get('raw_bytes')) is not int or not 0 <= header['raw_bytes'] <= MAX_TEXT:
        raise ValueError('invalid output bound')
    return header, blob[14 + hlen:]


def pack_tokens(tokens):
    return [base64.b64encode(t).decode('ascii') for t in tokens]


def unpack_tokens(values):
    if not isinstance(values, list) or not 256 <= len(values) <= 4096:
        raise ValueError('invalid token inventory')
    tokens = [base64.b64decode(x, validate=True) for x in values]
    if any(not t or len(t) > MAX_TOKEN for t in tokens) or len(set(tokens)) != len(tokens) or tokens[:256] != [bytes([i]) for i in range(256)]:
        raise ValueError('invalid byte fallback inventory')
    return tokens


def bpe_train(records, merges=64):
    rows = [list(w.encode('utf-8')) for w in records]
    tokens, merge_rules = [bytes([i]) for i in range(256)], []
    for _ in range(merges):
        counts = Counter(pair for row in rows for pair in zip(row, row[1:]))
        if not counts:
            break
        pair, count = min(counts.items(), key=lambda x: (-x[1], x[0]))
        if count < 2:
            break
        new = tokens[pair[0]] + tokens[pair[1]]
        if len(new) > 32 or new in tokens:
            break
        idx = len(tokens)
        tokens.append(new)
        merge_rules.append(list(pair))
        for ri, row in enumerate(rows):
            out, i = [], 0
            while i < len(row):
                if i + 1 < len(row) and (row[i], row[i + 1]) == pair:
                    out.append(idx)
                    i += 2
                else:
                    out.append(row[i])
                    i += 1
            rows[ri] = out
    return tokens, merge_rules


def bpe_segment(raw, rules):
    row = list(raw)
    for idx, pair in enumerate(rules, 256):
        out, i = [], 0
        while i < len(row):
            if i + 1 < len(row) and row[i] == pair[0] and row[i + 1] == pair[1]:
                out.append(idx)
                i += 2
            else:
                out.append(row[i])
                i += 1
        row = out
    return row


def token_index(tokens):
    index = {}
    for i, tok in enumerate(tokens):
        index.setdefault(tok[0], []).append((tok, i))
    return index


def viterbi(raw, tokens, weights, index=None):
    index = index or token_index(tokens)
    n = len(raw)
    scores = [math.inf] * (n + 1)
    back = [None] * (n + 1)
    scores[0] = 0
    costs = [-math.log(x) for x in weights]
    for pos in range(n):
        for tok, i in index[raw[pos]]:
            end = pos + len(tok)
            if raw.startswith(tok, pos) and scores[pos] + costs[i] < scores[end]:
                scores[end], back[end] = scores[pos] + costs[i], (pos, i)
    result, pos = [], n
    while pos:
        prev, i = back[pos]
        result.append(i)
        pos = prev
    return list(reversed(result))


def unigram_train(records, budget=320, iterations=4):
    """Finite vocabulary unigram with EM over all segmentations, no Kudo claim.

    Candidate mining and fixed vocabulary differ from SentencePiece's pruning.
    This is a transparent unigram baseline, not a SentencePiece reproduction.
    """
    candidates = Counter()
    words = Counter(w.encode('utf-8') for w in records)
    for raw, count in words.items():
        for i in range(len(raw)):
            for n in range(2, min(10, len(raw) - i) + 1):
                candidates[raw[i:i + n]] += count
    extra = sorted(candidates, key=lambda t: (-candidates[t] * (len(t) - 1), t))[:budget - 256]
    tokens = [bytes([i]) for i in range(256)] + extra
    weights = [1 / len(tokens)] * len(tokens)
    index = token_index(tokens)
    for _ in range(iterations):
        expected = [0.01] * len(tokens)
        for raw, count in words.items():
            n = len(raw)
            forward, backward = [0.0] * (n + 1), [0.0] * (n + 1)
            forward[0] = backward[n] = 1.0
            matches = []
            for pos in range(n):
                here = [(tok, i) for tok, i in index[raw[pos]] if raw.startswith(tok, pos)]
                matches.append(here)
                for tok, i in here:
                    forward[pos + len(tok)] += forward[pos] * weights[i]
            for pos in range(n - 1, -1, -1):
                backward[pos] = sum(weights[i] * backward[pos + len(tok)] for tok, i in matches[pos])
                for tok, i in matches[pos]:
                    expected[i] += count * forward[pos] * weights[i] * backward[pos + len(tok)] / forward[n]
        total = sum(expected)
        weights = [x / total for x in expected]
    return tokens, weights


def train_token_model(records, kind, budget=320):
    raw = source_bytes(records)
    if kind == 'utf8':
        return {'kind': kind}
    if kind == 'byte_lm1':
        rows = {256: [0] * 256}
        previous = 256
        for b in raw:
            rows.setdefault(previous, [0] * 256)[b] += 1
            previous = b
        return {'kind': kind, 'tables': {str(k): frequencies(v) for k, v in rows.items()}, 'fallback': [1] * 256}
    tokens = [bytes([i]) for i in range(256)]
    model = {'kind': kind}
    if kind == 'characters':
        tokens += sorted({c.encode('utf-8') for c in raw.decode('utf-8') if len(c.encode('utf-8')) > 1})
    elif kind == 'bpe':
        tokens, model['merges'] = bpe_train(records, budget - 256)
    elif kind == 'unigram':
        tokens, weights = unigram_train(records, budget)
        model['segment_weights'] = frequencies(weights)
    elif kind != 'bytes':
        raise ValueError('unknown token model')
    model['tokens'] = pack_tokens(tokens)
    provisional = dict(model, freq=[1] * len(tokens))
    counts = Counter(segment_records(records, provisional))
    model['freq'] = frequencies([counts[i] for i in range(len(tokens))])
    return model


def segment_records(records, model):
    kind = model['kind']
    tokens = unpack_tokens(model['tokens'])
    index = token_index(tokens)
    lookup = {tok: i for i, tok in enumerate(tokens)}
    weights = model.get('segment_weights', model['freq'])
    weights = [v / sum(weights) for v in weights]
    out = []
    for word in records:
        raw = word.encode('utf-8')
        if kind == 'bpe':
            out.extend(bpe_segment(raw, model['merges']))
        elif kind == 'unigram':
            out.extend(viterbi(raw, tokens, weights, index))
        elif kind == 'characters':
            for char in word:
                encoded = char.encode('utf-8')
                out.extend([lookup[encoded]] if encoded in lookup else encoded)
        else:
            out.extend(raw)
        out.append(10)
    return out


def render(root, pattern, prefix='', suffix=''):
    return prefix + ''.join(root[int(c)] if c in '012' else c for c in pattern) + suffix


def analyses(word, grammar):
    output = []
    for pi, prefix in enumerate(grammar['prefixes']):
        if not word.startswith(prefix):
            continue
        for si, suffix in enumerate(grammar['suffixes']):
            if suffix and not word.endswith(suffix):
                continue
            core = word[len(prefix):len(word) - len(suffix) if suffix else None]
            for ti, pattern in enumerate(grammar['patterns']):
                if len(core) != len(pattern):
                    continue
                root = [None] * 3
                valid = True
                for c, expected in zip(core, pattern):
                    if expected in '012':
                        j = int(expected)
                        if root[j] is not None and root[j] != c:
                            valid = False
                            break
                        root[j] = c
                    elif c != expected:
                        valid = False
                        break
                if valid and all(root):
                    try:
                        ri = grammar['roots'].index(''.join(root))
                    except ValueError:
                        continue
                    output.append((ri, ti, pi, si))
    return output


def train_morph_model(records, grammar, dictionary=False):
    grammar = json.loads(json.dumps(grammar, ensure_ascii=False))
    if not all(grammar[k] for k in ('roots', 'patterns', 'prefixes', 'suffixes')):
        raise ValueError('empty morphology inventory')
    fields = ('roots', 'patterns', 'prefixes', 'suffixes')
    counts = [[0.0] * len(grammar[k]) for k in fields]
    raw_words, tag = Counter(), [0, 0, 0]
    ambiguity = 0
    for word in records:
        choices = analyses(word, grammar)
        ambiguity += len(choices) > 1
        if choices:
            tag[1] += 1
            for choice in choices:
                for i, value in enumerate(choice):
                    counts[i][value] += 1 / len(choices)
        else:
            raw_words[word] += 1
            tag[0] += 1
    exceptions = sorted(raw_words, key=lambda w: (-raw_words[w], w))[:128] if dictionary else []
    if exceptions:
        tag[2] = sum(raw_words[w] for w in exceptions)
        tag[0] -= tag[2]
    raw_counts = Counter()
    for word, count in raw_words.items():
        for b in word.encode('utf-8'):
            raw_counts[b] += count
    return {'kind': 'morphology', 'grammar': grammar, 'exceptions': exceptions,
            'tag': frequencies(tag), 'component_freq': [frequencies(x) for x in counts],
            'raw_freq': frequencies([raw_counts[i] for i in range(256)] + [sum(raw_words.values())]),
            'exception_freq': frequencies([raw_words[w] for w in exceptions]) if exceptions else [],
            'training_ambiguous_records': ambiguity, 'analysis_policy': 'all exact reconstructions retained; encode highest product frequency, tie lexicographic'}


def analysis_distribution(word, model):
    choices = analyses(word, model['grammar'])
    scores = [math.prod(model['component_freq'][i][v] / sum(model['component_freq'][i]) for i, v in enumerate(c)) for c in choices]
    total = sum(scores)
    return [{'components': list(c), 'probability': s / total, 'status': 'synthetic-model-conditional-not-linguistic-confidence'} for c, s in zip(choices, scores)]


def encode(records, model):
    raw = source_bytes(records)
    kind = model['kind']
    encoder = Encoder()
    header = {'version': 1, 'model': model, 'record_count': len(records), 'raw_bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
    diagnostics = {'exceptions': 0, 'ambiguous': 0, 'morph_records': 0}
    if kind == 'utf8':
        payload = raw
        encoder.ideal_bits = len(raw) * 8
    elif kind == 'byte_lm1':
        tables = {int(k): Distribution(v) for k, v in model['tables'].items()}
        fallback = Distribution(model['fallback'])
        previous = 256
        for b in raw:
            encoder.put(b, tables.get(previous, fallback))
            previous = b
        payload = encoder.finish()
    elif kind == 'morphology':
        tag = Distribution(model['tag'])
        comp = [Distribution(v) for v in model['component_freq']]
        raw_d = Distribution(model['raw_freq'])
        exception_d = Distribution(model['exception_freq']) if model['exceptions'] else None
        for word in records:
            choices = analysis_distribution(word, model)
            diagnostics['ambiguous'] += len(choices) > 1
            if choices:
                diagnostics['morph_records'] += 1
                chosen = min(choices, key=lambda x: (-x['probability'], x['components']))
                encoder.put(1, tag)
                for i, value in enumerate(chosen['components']):
                    encoder.put(value, comp[i])
            elif word in model['exceptions']:
                diagnostics['exceptions'] += 1
                encoder.put(2, tag)
                encoder.put(model['exceptions'].index(word), exception_d)
            else:
                diagnostics['exceptions'] += 1
                encoder.put(0, tag)
                for b in word.encode('utf-8'):
                    encoder.put(b, raw_d)
                encoder.put(256, raw_d)
        payload = encoder.finish()
    else:
        values = segment_records(records, model)
        header['symbol_count'] = len(values)
        d = Distribution(model['freq'])
        for i in values:
            encoder.put(i, d)
        payload = encoder.finish()
    blob = frame(header, payload)
    return blob, {'total_bytes': len(blob), 'model_bytes': len(canonical(model)), 'payload_bytes': len(payload),
                  'headers_bytes': len(blob) - len(payload) - len(canonical(model)),
                  'ideal_payload_bits': encoder.ideal_bits, 'coded_symbols': encoder.symbols,
                  'raw_bytes': len(raw), **diagnostics}


def decode(blob):
    header, payload = unframe(blob)
    model = header['model']
    kind = model.get('kind')
    decoder = Decoder(payload)
    expected = header['raw_bytes']
    if kind == 'utf8':
        raw = payload
    elif kind == 'byte_lm1':
        tables = {int(k): Distribution(v) for k, v in model['tables'].items()}
        fallback = Distribution(model['fallback'])
        previous, out = 256, bytearray()
        for _ in range(expected):
            previous = decoder.get(tables.get(previous, fallback))
            out.append(previous)
        raw = bytes(out)
    elif kind == 'morphology':
        grammar = model['grammar']
        for field in ('roots', 'patterns', 'prefixes', 'suffixes'):
            if not isinstance(grammar.get(field), list) or not 1 <= len(grammar[field]) <= 1024 or any(not isinstance(s, str) or len(s) > 128 for s in grammar[field]):
                raise ValueError('invalid grammar inventory')
        tag = Distribution(model['tag'])
        comp = [Distribution(v) for v in model['component_freq']]
        raw_d = Distribution(model['raw_freq'])
        exception_d = Distribution(model['exception_freq']) if model['exceptions'] else None
        out = bytearray()
        for _ in range(header['record_count']):
            t = decoder.get(tag)
            if t == 1:
                r, p, a, z = [decoder.get(d) for d in comp]
                word = render(grammar['roots'][r], grammar['patterns'][p], grammar['prefixes'][a], grammar['suffixes'][z]).encode('utf-8')
            elif t == 2 and exception_d:
                word = model['exceptions'][decoder.get(exception_d)].encode('utf-8')
            elif t == 0:
                word = bytearray()
                while True:
                    b = decoder.get(raw_d)
                    if b == 256:
                        break
                    word.append(b)
                    if len(word) + len(out) > expected:
                        raise ValueError('exception output bound exceeded')
                word = bytes(word)
            else:
                raise ValueError('invalid exception tag')
            out.extend(word + b'\n')
            if len(out) > expected:
                raise ValueError('morphological output bound exceeded')
        raw = bytes(out)
    elif kind in ('bytes', 'characters', 'bpe', 'unigram'):
        tokens = unpack_tokens(model['tokens'])
        d = Distribution(model['freq'])
        count = header.get('symbol_count')
        if len(tokens) != len(d.freq) or type(count) is not int or not 0 <= count <= expected:
            raise ValueError('invalid token work bound')
        out = bytearray()
        for _ in range(count):
            out.extend(tokens[decoder.get(d)])
            if len(out) > expected:
                raise ValueError('token output bound exceeded')
        raw = bytes(out)
    else:
        raise ValueError('unknown coding model')
    if len(raw) != expected or hashlib.sha256(raw).hexdigest() != header['sha256'] or raw.count(b'\n') != header['record_count']:
        raise ValueError('decoded data integrity failure')
    if raw and not raw.endswith(b'\n'):
        raise ValueError('missing record terminator')
    return raw.decode('utf-8').split('\n')[:-1] if raw else []
