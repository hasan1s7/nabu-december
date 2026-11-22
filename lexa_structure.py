"""Local authored linguistic examples. Selection offsets always address the original text."""
import json
import unicodedata
from collections import defaultdict
from pathlib import Path
from lexa_contracts import ContractError, language_code, utf16_length, utf16_slice

CATALOG = json.loads((Path(__file__).parent / 'public/lexa-examples.json').read_text(encoding='utf-8'))
EXAMPLE = next(entry['frame'] for entry in CATALOG['entries'] if entry['id'] == 'ar-speech')


EXAMPLES_BY_FOCUS = defaultdict(list)
for entry in CATALOG['entries']:
    frame = entry['frame']
    for focus in {frame, *entry['focus']}:
        EXAMPLES_BY_FOCUS[(entry['language'], focus)].append((entry, utf16_length(frame[:frame.index(focus)])))


def _match(text, language, start, selected):
    candidates = EXAMPLES_BY_FOCUS.get((language, selected), ())
    if not candidates:
        return None, start
    raw = text.encode('utf-16-le')
    for entry, offset in candidates:
        left = start - offset
        frame = entry['frame'].encode('utf-16-le')
        if left < 0 or not raw.startswith(frame, left * 2):
            continue
        if language == 'en':
            before = raw[:left*2].decode('utf-16-le')[-1:]
            after = raw[left*2+len(frame):].decode('utf-16-le')[:1]
            def word(char):
                return char and (char.isalnum() or unicodedata.category(char).startswith('M'))
            if word(before) and word(entry['frame'][0]) or word(after) and word(entry['frame'][-1]):
                continue
        return entry, left
    return None, start


def project_structure(document, start, end, profile=None, choice=None):
    text = document['text']
    selected = utf16_slice(text, start, end)
    language = language_code(document.get('language'))
    entry, left = _match(text, language, start, selected)
    if not entry and language == 'ar':
        from lexama.engine import project
        try:
            generated = project({**document, 'language': language}, start, end, profile, choice)
        except ValueError as exc:
            raise ContractError('invalid-lexama-selection', str(exc)) from exc
        if generated is not None:
            return generated
    elif choice is not None:
        raise ContractError('invalid-lexama-selection', 'Candidate choice is unavailable for this selection')
    scope = entry['frame'] if entry else selected
    selection = {'text': selected, 'start': start, 'end': end, 'offsetUnit': 'utf16'}
    if entry:
        units, cursor = [], 0
        for unit in entry['units']:
            offset = scope.index(unit['text'], cursor)
            cursor = offset + len(unit['text'])
            units.append({**unit, 'start': left + utf16_length(scope[:offset]),
                          'end': left + utf16_length(scope[:cursor])})
    else:
        units = [{'id': 'selection', **selection, 'label': 'Selected expression',
                  'detail': 'No morphological segmentation has been verified for this expression.'}]
    example = entry or {}
    lexical = example.get('lexical')
    value = {'schemaVersion': 1, 'language': language, 'variety': document.get('variety'),
            'selection': selection, 'scope': {'start': left, 'end': left + utf16_length(scope),
            'text': scope, 'reason': example.get('reason')}, 'units': units,
            'artifactId': example.get('id'), 'catalogVersion': CATALOG['version'],
            'status': 'authored-hypothesis' if entry else 'surface-only', 'outputLanguage': 'en',
            'lexical': CATALOG['lexicon'].get(lexical), 'lexicalId': lexical,
            'meaning': example.get('meaning'), 'mnemonic': example.get('mnemonic'),
            'rootAndPattern': example.get('rootAndPattern'), 'alignment': example.get('alignment', []),
            'interpretation': ('One possible reading: “' + example['meaning'] + '.”') if entry else None,
            'alternatives': example.get('alternatives', []),
            'uncertainty': example.get('uncertainty', ['The analysis of this occurrence is open.']),
            'reviewStatus': 'unreviewed', 'learningEvidenceCreated': False, 'providerCalls': 0}
    if not entry and language == 'ar':
        from lexama.engine import resolve_profile
        from lexama import VERSION
        value['lexama'] = {'engine': VERSION, 'profile': resolve_profile(document.get('variety'), profile),
            'choice': None, 'candidates': [], 'senses': [], 'confidence': None,
            'senseSelection': 'unresolved', 'doha': 'not-connected'}
    from lexama.lexicon import bundled
    lexicon = bundled()
    if not entry and hasattr(lexicon, 'attach'):
        try:
            value = lexicon.attach(value, profile=profile)
        except ValueError as exc:
            raise ContractError('invalid-lexama-selection', str(exc)) from exc
    return value
