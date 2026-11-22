"""Deterministic source metadata, not a parser or learner-difficulty estimator.

Every range is in UTF-16 units to match the reader and historical occurrence
contract. Source corrections create new immutable identities, never mutations.
"""
from collections import Counter
import hashlib
import json
import re
from urllib.parse import urlsplit

from media_services import safe_source_url
from lexa_contracts import validate_source_import


ANALYSIS_VERSION = 'source-sequence-v1'


def _hash(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                    separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def units(text):
    return len(text.encode('utf-16-le')) // 2


def media_url(value):
    value = safe_source_url(value)
    if not value:
        raise ValueError('A media URL is required.')
    parsed = urlsplit(value)
    if parsed.scheme != 'https' and not (parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1', '::1')):
        raise ValueError('Media needs HTTPS, or a loopback development URL.')
    return value


def selected(text, start, end):
    raw = text.encode('utf-16-le')
    if start is None or end is None or not 0 <= start < end <= len(raw) // 2:
        raise ValueError('Choose a nonempty range within this text revision.')
    try:
        return raw[start * 2:end * 2].decode('utf-16-le')
    except UnicodeDecodeError:
        raise ValueError('Source offsets must not split Unicode characters.') from None


def validate_segments(text, values):
    """Validate supplied annotations without promoting them to ground truth."""
    if values is None:
        return None
    seen, last_end, result = set(), 0, []
    for value in values:
        v = value.model_dump() if hasattr(value, 'model_dump') else dict(value)
        if v['id'] in seen or v['start'] < last_end:
            raise ValueError('Segments must have distinct IDs and nonoverlapping ordered ranges.')
        selected(text, v['start'], v['end'])
        start, end = v.get('startSeconds'), v.get('endSeconds')
        if (start is None) != (end is None) or start is not None and end <= start:
            raise ValueError('Segment timing needs a start and a later end.')
        if (start is None) != (v.get('timingStatus', 'none') == 'none'):
            raise ValueError('Label supplied or estimated timing; untimed segments use none.')
        seen.add(v['id']); last_end = v['end']; result.append(v)
    return result


def build_private_source(*, language, text, title, start, end, origin='pasted',
                         source_url=None, seconds=None, media=None, variety=None,
                         segments=None, revision_of=None, revision_number=1,
                         revision_reason=None, anchor_status='mapped', bridge=None,
                         source_import=None, source_anchor=None):
    if units(text) > 20000:
        raise ValueError('Source exceeds the 20000 UTF-16 unit limit; nothing was truncated.')
    excerpt = None if anchor_status == 'needs-review' else selected(text, start, end)
    if excerpt is not None and not excerpt.strip():
        raise ValueError('Select some nonempty text.')
    media_value = media.model_dump() if hasattr(media, 'model_dump') else dict(media) if media else None
    segment_values = validate_segments(text, segments)
    validate_source_import(text, source_import, segment_values)
    identity = {'language': language, 'text': text}
    if source_url is not None:
        identity['sourceUrl'] = source_url
    if seconds is not None:
        identity['seconds'] = seconds
    if media_value is not None:
        media_value = {k: v for k, v in media_value.items() if k in ('kind', 'url', 'mimeType')}
        media_value['url'] = media_url(media_value['url'])
        identity['media'] = media_value
    if variety is not None:
        identity['variety'] = variety
    if segment_values is not None:
        identity['segments'] = segment_values
    if source_import is not None:
        identity['sourceImport'] = source_import
    if revision_of:
        identity['revisionOf'] = revision_of
        identity['revisionNumber'] = revision_number
        identity['revisionReason'] = revision_reason
    if source_anchor:
        identity['sourceAnchor'] = source_anchor
    if bridge:
        identity['bridge'] = bridge
    piece_id = _hash(identity)
    content_id = 'moment:own:' + _hash({'pieceId': piece_id, 'start': start, 'end': end})
    value = {'contentId': content_id, 'version': 1, 'language': language,
             'title': title, 'text': text, 'selectedText': excerpt, 'origin': 'learner',
             'captureOrigin': origin, 'pieceId': piece_id, 'offset': start,
             'endOffset': end, 'seconds': seconds, 'sourceUrl': source_url,
             'languageStatus': 'learner-declared', 'knowledgeClaim': None}
    if media_value:
        value['media'] = {**media_value, 'id': 'source-media:' + _hash(media_value),
                          'version': 1, 'provenance': 'learner-supplied-url',
                          'durationSeconds': None, 'availability': 'client-must-load'}
    if variety is not None:
        value['variety'] = variety
    if segment_values is not None:
        value['segments'] = segment_values
    if source_import is not None:
        value['sourceImport'] = source_import
    if revision_of:
        value.update(revisionOf=revision_of, revisionNumber=revision_number,
                     revisionReason=revision_reason, anchorStatus=anchor_status)
    if bridge:
        value['bridge'] = bridge
    if source_anchor:
        value['sourceAnchor'] = source_anchor
    return value


def _segments(text):
    # Sentence punctuation/newlines are candidate boundaries, not reviewed
    # syntactic constituents. Preserve every original unit, including tail.
    boundaries = [m.end() for m in re.finditer(r'[.!?。！？]+(?:\s+|$)|\n+', text)]
    boundaries = [0, *boundaries[:79], len(text)]
    result = []
    for start, end in zip(boundaries, boundaries[1:]):
        if start == end or not text[start:end].strip():
            continue
        result.append({'id': f'segment-{len(result) + 1}', 'start': units(text[:start]),
                       'end': units(text[:end]), 'startSeconds': None,
                       'endSeconds': None, 'timingStatus': 'none'})
    return result


def _surface_units(text, language):
    if language in ('zh-CN', 'ja'):
        return [c.casefold() for c in text if c.isalpha()]
    return [m.group().casefold() for m in re.finditer(r"[^\W\d_]+(?:['’][^\W\d_]+)*", text, re.UNICODE)]


def analyze_source(source):
    text, language = source['text'], source['language']
    source_ref = {k: source[k] for k in ('contentId', 'version', 'language')}
    raw_segments = source.get('segments') or _segments(text)
    seen, counts, segments = set(), Counter(), []
    for raw in raw_segments:
        excerpt = selected(text, raw['start'], raw['end'])
        tokens = _surface_units(excerpt, language)
        novelty = sorted(set(tokens) - seen)
        frequencies = Counter(tokens)
        segments.append({**raw, 'text': excerpt, 'unitCount': len(tokens),
                         'newSurfaceUnits': len(novelty), 'repeatedSurfaceUnits': sum(n for t, n in frequencies.items() if t in seen),
                         'annotationStatus': 'learner-supplied' if source.get('segments') else 'punctuation-heuristic',
                         'learnerDifficulty': None})
        counts.update(tokens); seen.update(tokens)
    repeated = sorted(((word, n) for word, n in counts.items() if n > 1), key=lambda x: (-x[1], x[0]))
    gaps, cursor = [], 0
    for segment in raw_segments:
        if segment['start'] > cursor:
            gaps.append({'start': cursor, 'end': segment['start']})
        cursor = segment['end']
    if cursor < units(text):
        gaps.append({'start': cursor, 'end': units(text)})
    nonempty_gaps = [g for g in gaps if selected(text, g['start'], g['end']).strip()]
    bridges = []
    if len(segments) > 1:
        # A bounded, reproducible preparation suggestion. It does not estimate
        # comprehension, grammar knowledge, or causal teaching value.
        pick = min(segments[:8], key=lambda s: (s['unitCount'], s['start']))
        if pick['text'].strip() and pick['end'] - pick['start'] <= 600:
            bridges.append({'id': 'bridge:' + pick['id'], 'segmentId': pick['id'],
                            'title': 'Start with a shorter part', 'text': pick['text'],
                            'reason': 'A shorter source segment offers a manageable preview. Difficulty is unmeasured.',
                            'sourceRef': source_ref,
                            'position': {'selectionStart': pick['start'], 'selectionEnd': pick['end'],
                                         'seconds': pick.get('startSeconds')},
                            'estimatedSeconds': max(10, min(90, pick['unitCount'] * 3)),
                            'costStatus': 'authored-planning-estimate', 'learningGain': None})
    unit_kind = 'Unicode letters; not word segmentation' if language in ('zh-CN', 'ja') else 'Unicode letter runs; not lemmas'
    analysis = {'version': ANALYSIS_VERSION, 'sourceRef': source_ref,
                'sourceHash': _hash(source), 'segments': segments,
                'tokenization': {'method': unit_kind, 'normalization': 'casefold for counts; original ranges preserved'},
                'counts': {'segments': len(segments), 'surfaceUnits': sum(counts.values()),
                           'distinctSurfaceUnits': len(counts), 'utf16Units': units(text),
                           'surfaceUnitsScope': 'listed-segments'},
                'textCoverage': {'completeNonWhitespaceText': not nonempty_gaps,
                                 'unsegmentedRanges': nonempty_gaps,
                                 'coveredUtf16Units': sum(s['end'] - s['start'] for s in raw_segments),
                                 'totalUtf16Units': units(text)},
                'repetition': [{'surface': word, 'count': n} for word, n in repeated[:30]],
                'annotationStatus': 'descriptive-heuristic-not-measured-difficulty',
                'unknowns': ['contextual senses', 'constructions', 'prerequisites', 'learner familiarity',
                             'interest unless declared', 'causal learning value'],
                'learningEvidenceCreated': False}
    return {'schemaVersion': 1, 'sourceRef': source_ref, 'analysis': analysis,
            'preparation': {'summary': f"{len(segments)} source segments. Preview and timing remain optional.",
                            'bridges': bridges, 'goalRef': None}}
