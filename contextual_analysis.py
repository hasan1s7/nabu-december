"""Bounded local construction hypotheses, with reversible NFC offset mapping.

No network/provider calls, learner state, inferred confidence, or text rewriting.
The shared rule catalog is deliberately incomplete and explicitly unreviewed.
"""
from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import re
import unicodedata

from lexa_contracts import ContractError, language_registry, utf16_length, utf16_slice

CATALOG = json.loads((Path(__file__).parent / 'public/contextual-constructions.json').read_text(encoding='utf8'))
MAX_SPANS = 16
MAX_HYPOTHESES = 32


def catalog_coverage():
    expected = {row['code'] for row in language_registry()}
    if {rule['language'] for rule in CATALOG['rules']} != expected or set(CATALOG['locales']) != expected:
        raise RuntimeError('Contextual rules and output languages must cover the authoritative registry.')
    return expected


def span(text, start, end):
    return {'start': start, 'end': end, 'text': utf16_slice(text, start, end), 'offsetUnit': 'utf16'}


def checked_targets(text, start, end, target_spans=None):
    envelope = span(text, start, end)
    values = [{'start': start, 'end': end}] if target_spans is None else target_spans
    if type(values) is not list or not 1 <= len(values) <= MAX_SPANS:
        raise ContractError('invalid-target-spans', 'Supply one to sixteen ordered source spans.')
    targets, previous = [], -1
    for value in values:
        if type(value) is not dict or set(value) - {'start', 'end', 'text', 'offsetUnit'}:
            raise ContractError('invalid-target-spans', 'Target spans contain unsupported fields.')
        item = span(text, value.get('start'), value.get('end'))
        if item['start'] < previous or not item['text'].strip():
            raise ContractError('invalid-target-spans', 'Target spans must be nonempty, ordered, and nonoverlapping.')
        if ('text' in value and value['text'] != item['text']) or value.get('offsetUnit', 'utf16') != 'utf16':
            raise ContractError('invalid-target-spans', 'Target text must match its original UTF-16 range.')
        targets.append(item)
        previous = item['end']
    if targets[0]['start'] != start or targets[-1]['end'] != end:
        raise ContractError('invalid-target-spans', 'The selection envelope must contain exactly the requested target spans.')
    return {**envelope, 'discontinuous': any(b['start'] > a['end'] for a, b in zip(targets, targets[1:]))}, targets


def normalized_source(text):
    """Normalize canonical clusters, retaining an exact source range per cluster.

    Mark sequences are never split; Hangul Jamo that compose under NFC stay in
    one cluster too. Compatibility forms, case, diacritics and spacing survive.
    Identity runs are coalesced in the public map, while private boundary maps
    support exact inversion without claiming character-wise correspondence.
    """
    utf16_length(text)
    groups, current = [], ''
    for char in text:
        if current and (unicodedata.category(char).startswith('M') or
                        unicodedata.normalize('NFC', current + char) !=
                        unicodedata.normalize('NFC', current) + unicodedata.normalize('NFC', char)):
            current += char
        else:
            if current:
                groups.append(current)
            current = char
    if current:
        groups.append(current)
    result, segments = [], []
    source_at = normalized_at = 0
    forward, backward = {0: 0}, {0: 0}
    for raw in groups:
        normalized = unicodedata.normalize('NFC', raw)
        source_end = source_at + utf16_length(raw)
        normalized_end = normalized_at + utf16_length(normalized)
        # Every original scalar boundary in an unchanged cluster is reversible.
        if raw == normalized:
            at = 0
            for char in raw:
                forward[source_at + at] = normalized_at + at
                backward[normalized_at + at] = source_at + at
                at += utf16_length(char)
        forward[source_at], forward[source_end] = normalized_at, normalized_end
        backward[normalized_at], backward[normalized_end] = source_at, source_end
        item = {'sourceStart': source_at, 'sourceEnd': source_end,
                'normalizedStart': normalized_at, 'normalizedEnd': normalized_end,
                'kind': 'identity' if raw == normalized else 'canonical'}
        if segments and item['kind'] == segments[-1]['kind'] == 'identity':
            segments[-1].update(sourceEnd=source_end, normalizedEnd=normalized_end)
        else:
            segments.append(item)
        result.append(normalized)
        source_at, normalized_at = source_end, normalized_end
    return {'form': 'NFC', 'offsetUnit': 'utf16', 'normalizedText': ''.join(result),
            'segments': segments}, forward, backward


def _word(char):
    return bool(char) and (char.isalnum() or char == '_' or unicodedata.category(char).startswith('M'))


def _boundaries(text, a, b):
    return not (a > 0 and _word(text[a - 1]) and _word(text[a]) or
                b < len(text) and _word(text[b - 1]) and _word(text[b]))


def fixture_frame(text, entry, start, end):
    """An authored sentence must be source exact and cannot start inside a word."""
    offset = 0
    while (index := text.find(entry['frame'], offset)) >= 0:
        offset = index + 1
        if not _boundaries(text, index, index + len(entry['frame'])):
            continue
        inner = 0
        while (at := entry['frame'].find(entry['target'], inner)) >= 0:
            a = utf16_length(text[:index + at])
            if a == start and a + utf16_length(entry['target']) == end:
                return utf16_length(text[:index]), entry['frame']
            inner = at + 1
    return None


def _guard(rule, match, document):
    guard = rule.get('guard')
    features = deepcopy(rule['features'])
    concept = rule['concept']
    if guard == 'en-do':
        verb, auxiliary = match[3].lower(), match[1].lower()
        if verb in {'not', 'no', 'and', 'but', 'or', 'a', 'an', 'the'}:
            return None
        features['Tense'] = 'Past' if auxiliary == 'did' else 'Pres'
        if auxiliary == 'does':
            features.update(Person='3', Number='Sing')
    elif guard == 'fr-negation':
        if any(w.lower() in {'que', 'mais', 'et', 'ou', 'si'} for w in match[2].split()):
            return None
        features['NegativeMarker'] = match[3].lower()
    elif guard == 'ru-net':
        if match[2].lower() in {'нет', 'да', 'не', 'это', 'но', 'и'}:
            return None
    elif guard == 'de-dative':
        article = match[2].lower()
        if article in {'dem', 'einem'}:
            features.update(Number='Sing', Gender=['Masc', 'Neut'])
        elif article in {'der', 'einer'}:
            features.update(Number='Sing', Gender='Fem')
        else:
            features.update(Number='Plur')
    elif guard == 'es-existence':
        if match[3].split()[0].lower() == 'que':  # hay que is obligation, not existence.
            return None
        features['Tense'] = {'hay': 'Pres', 'había': 'Past', 'hubo': 'Past', 'habrá': 'Fut'}[match[2].lower()]
    elif guard == 'msa':
        variety = (document.get('variety') or '').casefold()
        if any(s in variety for s in ('levant', 'leban', 'شامي', 'لبنان', 'egypt', 'مصري')):
            return None
    elif guard == 'ko-allomorph':
        final = ord(match[1][-1]) - 0xac00
        if not 0 <= final <= 11171 or (final % 28 != 0) != (match[2] == '을'):
            return None
    elif guard == 'tr-harmony':
        base = match[1].replace('I', 'ı').replace('İ', 'i').lower()
        suffix = match[2]
        vowels = [c for c in base if c in 'aeıioöuü']
        if not vowels:
            return None
        last = vowels[-1]
        if suffix in {'da', 'de', 'ta', 'te'}:
            expected = ('t' if base[-1] in 'çfhkpsşt' else 'd') + ('a' if last in 'aıou' else 'e')
            if suffix != expected:
                return None
            features, concept = {'Case': 'Loc'}, 'locative'
        else:
            vowel = 'ı' if last in 'aı' else 'i' if last in 'ei' else 'u' if last in 'ou' else 'ü'
            expected = ('y' if base[-1] in 'aeıioöuü' else '') + vowel
            if suffix != expected:
                return None
            features, concept = {'Case': 'Acc'}, 'accusative'
    return features, concept


def construction_hypotheses(document, targets, output_language):
    catalog_coverage()
    original = document['text']
    normalization, forward, backward = normalized_source(original)
    text = normalization['normalizedText']
    offsets, at = [0], 0
    for char in text:
        at += utf16_length(char)
        offsets.append(at)
    cp_for = {offset: index for index, offset in enumerate(offsets)}
    if any(t['start'] not in forward or t['end'] not in forward for t in targets):
        return [], normalization, 'normalization-boundary-unavailable'
    requested = [(cp_for[forward[t['start']]], cp_for[forward[t['end']]]) for t in targets]
    locale = CATALOG['locales'][output_language]
    found = []
    for rule in CATALOG['rules']:
        if rule['language'] != document['language']:
            continue
        for match in re.finditer(rule['pattern'], text, re.I if 'i' in rule['flags'] else 0):
            if rule.get('boundary') != 'cjk' and not _boundaries(text, match.start(), match.end()):
                continue
            guarded = _guard(rule, match, document)
            if guarded is None:
                continue
            features, concept = guarded
            scope_a, scope_b = match.span()
            focus_a, focus_b = match.span(rule['focusGroup'])
            # An explicitly selected multiword predicate may extend the first
            # lexical head, but never cross a clause separator or conjunction.
            if rule.get('extendFocus') and requested[-1][1] > scope_b:
                tail = text[scope_b:requested[-1][1]]
                words = tail.split()
                if len(words) > 5 or not re.fullmatch(r'[ \tA-Za-zÀ-ÖØ-öø-ÿĀ-ž]+', tail):
                    continue
                if any(w.casefold() in rule.get('stopWords', []) for w in words):
                    continue
                scope_b = focus_b = requested[-1][1]
            stops = rule.get('stopWords', [])
            if stops:
                stop = next((m.start() + focus_a for m in re.finditer(r'\S+', text[focus_a:focus_b])
                             if m[0].casefold() in stops), None)
                if stop is not None:
                    focus_b = scope_b = len(text[:stop].rstrip())
            cue_ranges = [match.span(cue['group']) for cue in rule['cueGroups']]
            if not all(scope_a <= a < b <= scope_b for a, b in requested):
                continue
            if not any(a < focus_b and b > focus_a or (a, b) in cue_ranges for a, b in requested):
                continue
            if rule.get('boundary') != 'cjk' and any(
                    not _boundaries(text, a, b) and (a, b) not in cue_ranges and (a, b) != (focus_a, focus_b)
                    for a, b in requested):
                continue
            def original_span(a, b):
                first, last = offsets[a], offsets[b]
                if first not in backward or last not in backward:
                    return None
                return span(original, backward[first], backward[last])
            scope, focus = original_span(scope_a, scope_b), original_span(focus_a, focus_b)
            if not scope or not focus:
                continue
            cues = []
            for index, (cue, bounds) in enumerate(zip(rule['cueGroups'], cue_ranges)):
                value = original_span(*bounds)
                if value:
                    cues.append({**value, 'id': rule['id'] + ':cue-' + str(index),
                                 'type': cue['type'], 'force': 'supports',
                                 'constructionForce': cue['force'], 'conditionalOn': rule['id'],
                                 'supports': locale['labels'][concept], 'supportsLanguage': output_language,
                                 'ruleId': rule['id']})
            if len(cues) != len(rule['cueGroups']):
                continue
            choices = rule.get('alternatives') or [{'id': 'reading', 'concept': concept, 'features': features}]
            candidates = [{'id': rule['id'] + ':' + choice['id'], 'ruleId': rule['id'],
                           'label': locale['labels'][choice['concept']], 'labelLanguage': output_language,
                           'features': deepcopy(choice['features']),
                           'status': 'unresolved' if len(choices) > 1 else 'supported',
                           'sourceSpans': deepcopy(targets), 'scope': scope, 'focusSpans': [focus],
                           'cueIds': [cue['id'] for cue in cues], 'confidence': None,
                           'conditional': True, 'verification': 'surface-pattern-only',
                           'reviewStatus': 'draft-unreviewed'} for choice in choices]
            label = locale['labels'][concept]
            explanation = locale['explanation'].replace('{cues}', ' · '.join(c['text'] for c in cues)).replace('{label}', label)
            found.append({'ruleId': rule['id'], 'constructionId': rule['id'], 'scope': scope,
                          'focusSpans': [focus], 'candidates': candidates, 'cues': cues,
                          'meaning': label, 'meaningKind': 'construction',
                          'explanation': explanation + ' ' + locale['uncertainty'],
                          'sourceUrls': rule['sourceUrls'], 'reviewStatus': 'draft-unreviewed'})
            if len(found) > MAX_HYPOTHESES:
                return [], normalization, 'analysis-capacity-exceeded'
    return found, normalization, 'supported' if found else 'unavailable'
