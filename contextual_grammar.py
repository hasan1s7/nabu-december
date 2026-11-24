"""Occurrence-bound contextual help: local rules, authored examples and Lexama.

All analyses remain unreviewed hypotheses. This module neither writes learner
state nor calls a remote provider. Presentation remains outside this module.
"""
from __future__ import annotations

from copy import deepcopy
import hashlib
import json
from pathlib import Path
import re

from lexa_contracts import ContractError, language_code, utf16_length, utf16_slice
from contextual_analysis import (CATALOG, catalog_coverage, checked_targets,
                                 construction_hypotheses, fixture_frame, span)
from contextual_audio import audio_alignment

_FIXTURES = json.loads((Path(__file__).parent / 'public/contextual-grammar-fixtures.json').read_text(encoding='utf8'))
MODALITIES = ('reading', 'listening')
VARIANTS = ('gloss-only', 'gloss-highlight', 'gloss-highlight-rule')


def capability_matrix():
    codes = catalog_coverage()
    if {e['language'] for e in _FIXTURES['entries']} != codes:
        raise RuntimeError('Contextual fixture coverage differs from the language registry.')
    return {code: {
        'reading': {'meaning': 'construction-and-curated', 'grammar': 'local-rules',
                    'audio_alignment': 'conditional', 'evaluation': 'instrumentation-only'},
        'listening': {'meaning': 'conditional-transcript-help', 'grammar': 'conditional-transcript-rules',
                      'audio_alignment': 'conditional', 'evaluation': 'instrumentation-only'},
        'outputLanguages': sorted(codes), 'lexicalTranslation': 'exact-bound-saved-annotation-or-curated',
        'morphology': 'lexama-candidates' if code == 'ar' else 'construction-dependent',
        'coverage': 'bounded-constructions-not-complete-parsing',
        'ruleIds': [r['id'] for r in CATALOG['rules'] if r['language'] == code],
        'reviewStatus': 'draft-unreviewed',
    } for code in sorted(codes)}


def _fixture_cues(text, frame, base, entry, target, output_language):
    result = []
    for index, spec in enumerate(entry['cues']):
        needle = spec['text']
        found = target['text'].find(needle) if spec['type'] in ('morphology', 'clitic', 'particle') else -1
        if found >= 0:
            start = target['start'] + utf16_length(target['text'][:found])
        else:
            found = -1
            for _ in range(spec.get('nth', 0) + 1):
                found = frame.find(needle, found + 1)
                if found < 0:
                    raise RuntimeError('Authored contextual cue is absent from its fixture.')
            start = base + utf16_length(frame[:found])
        result.append({**span(text, start, start + utf16_length(needle)),
                       'id': entry['id'] + ':cue-' + str(index), 'type': spec['type'],
                       'force': spec['force'], 'supports': spec['why'] if output_language == 'en' else None,
                       'supportsLanguage': 'en' if output_language == 'en' else None,
                       'ruleId': entry['constructionId']})
    return result


def _sense_projection(sense, output_language):
    # Do not imply that an English dictionary definition has been translated.
    definition = sense.get('definition') if output_language == 'en' else None
    return {key: deepcopy(sense[key]) for key in ('id', 'lemma', 'pos', 'sourceUrl', 'historyUrl',
            'reviewStatus', 'source', 'via') if key in sense} | {
        'definition': definition, 'definitionLanguage': 'en' if definition else None,
        'status': 'unresolved', 'confidence': None}


def _local_evidence(document, targets, output_language):
    """Use the existing local morphology/dictionary seam without selecting a sense."""
    lexical = {'status': 'unavailable', 'senseSelection': 'unresolved', 'entries': [],
               'outputLanguage': output_language, 'providerCalls': 0}
    morphology = {'status': 'unavailable', 'provider': None, 'candidates': [], 'providerCalls': 0}
    try:
        from lexama.lexicon import bundled
        lexicon = bundled()
    except (FileNotFoundError, OSError):
        # Optional dictionary assets may be absent. A malformed/hash-invalid pack
        # raises instead of masquerading as missing evidence.
        lexical['reason'] = 'local-dictionary-assets-unavailable'
        lexicon = None
    if lexicon is not None and hasattr(lexicon, 'lookup_language'):
        lexical['status'] = 'no-exact-entry'
        sense_count = 0
        for target in targets:
            if len(target['text']) > 128:
                continue
            senses = lexicon.lookup_language(document['language'], target['text'])
            sense_count += len(senses)
            if sense_count > 128:
                lexical.update(status='capacity-exceeded', entries=[])
                break
            if senses:
                lexical['status'] = 'unranked-candidates'
                lexical['entries'].append({'sourceSpans': [deepcopy(target)],
                                           'senses': [_sense_projection(s, output_language) for s in senses]})
    if document['language'] != 'ar':
        return lexical, morphology
    from lexama.engine import project, resolve_profile
    from labs.arabic_morphology.analyzer import word_ranges
    words = []
    for target in targets:
        for a, b in word_ranges(target['text']):
            first = target['start'] + utf16_length(target['text'][:a])
            words.append(span(document['text'], first, first + utf16_length(target['text'][a:b])))
    morphology.update(provider='Lexama', profile=resolve_profile(document.get('variety'), None))
    if len(words) > 16:
        morphology['status'] = 'capacity-exceeded'
        return lexical, morphology
    for word in words:
        try:
            view = project(document, word['start'], word['end'])
        except FileNotFoundError:
            morphology['reason'] = 'local-morphology-assets-unavailable'
            continue
        if not view:
            continue
        for item in view.get('lexama', {}).get('candidates', []):
            if len(morphology['candidates']) >= 128 or len(item.get('senses', [])) > 128:
                return lexical, {'status': 'capacity-exceeded', 'provider': 'Lexama',
                                 'candidates': [], 'providerCalls': 0}
            morphology['candidates'].append({
                'id': item['id'], 'lemma': item['lemma'], 'pos': item['pos'],
                'origin': item['origin'], 'sourceSpans': [deepcopy(word)],
                'status': 'unresolved', 'confidence': None,
                'label': item['label'] if output_language == 'en' else None,
                'labelLanguage': 'en' if output_language == 'en' else None,
                'senses': [_sense_projection(s, output_language) for s in item.get('senses', [])],
                'reviewStatus': 'draft-unreviewed'})
        # Unit offsets are useful only for the single compatible segmentation.
        # Ambiguous forms keep all candidates and do not inherit choice zero.
        if len(view.get('lexama', {}).get('candidates', [])) == 1:
            morphology.setdefault('units', []).extend(
                {**span(document['text'], unit['start'], unit['end']), 'role': unit.get('detail'),
                 'reviewStatus': 'draft-unreviewed'} for unit in view.get('units', []))
        if view.get('rootAndPattern'):
            morphology.setdefault('rootsAndPatterns', []).append(deepcopy(view['rootAndPattern']))
    if morphology['candidates']:
        morphology['status'] = 'unresolved-candidates'
    return lexical, morphology


def _saved_meanings(document, targets, output_language, binding):
    """Reuse source-bound help only as an unreviewed persisted annotation.

    The immutable source version is distinct from the document's annotation
    revision. Never trust source identity merely because it appears in a card.
    """
    if len(targets) != 1 or type(binding) is not dict:
        return []
    ref = binding.get('sourceRef')
    if (type(ref) is not dict or not binding.get('documentId') or
            ref.get('language') != document['language'] or
            type(ref.get('version')) is not int or ref['version'] < 1 or
            not ref.get('contentId') or binding.get('sourceHash') != hashlib.sha256(document['text'].encode()).hexdigest()):
        return []
    target = targets[0]
    matches = []
    for field in ('gloss', 'lines', 'lt'):
        values = document.get(field)
        if type(values) is not dict:
            continue
        for key, value in values.items():
            if type(value) is not dict:
                continue
            meta, meaning = value.get('_nabu'), value.get('text' if field == 'lt' else 'm')
            if type(meta) is not dict or type(meaning) is not str or not meaning.strip() or len(meaning) > 8000:
                continue
            context = meta.get('context')
            if (meta.get('documentId') != binding['documentId'] or meta.get('sourceHash') != binding['sourceHash'] or
                    meta.get('sourceRef') != ref or meta.get('sourceRevision') != ref['version'] or
                    meta.get('start') != target['start'] or meta.get('end') != target['end'] or
                    meta.get('outputLanguage') != output_language or not meta.get('jobId') or not meta.get('requestItemId') or
                    meta.get('contextScope') == 'topic' or type(context) is not dict or
                    context.get('selectionPreserved') is not True or context.get('basis') == 'general-discussion' or
                    type(context.get('start')) is not int or type(context.get('end')) is not int or
                    not 0 <= context['start'] <= target['start'] < target['end'] <= context['end'] <= utf16_length(document['text']) or
                    context.get('sourceUtf16') != utf16_length(document['text'])):
                continue
            matches.append({'meaning': meaning, 'outputLanguage': output_language,
                            'sourceSpans': deepcopy(targets), 'field': field, 'key': key,
                            'jobId': meta['jobId'], 'requestItemId': meta['requestItemId'],
                            'reviewStatus': 'unreviewed-annotation', 'providerAuthorshipVerified': False})
    return matches


def project_occurrence(document, start, end, *, modality='reading', variant='gloss-highlight',
                       target_spans=None, output_language=None, binding=None, alignment_record=None):
    text = document.get('text')
    if utf16_length(text) > 20000:
        raise ContractError('invalid-text', 'Use at most 20000 UTF-16 source units.')
    selection, targets = checked_targets(text, start, end, target_spans)
    code = language_code(document.get('language'))
    if code is None:
        raise ContractError('unsupported-language', 'Source language must be registered.')
    requested_output = output_language if output_language is not None else (
        document.get('explanationLanguage') or document.get('outputLanguage') or code)
    output = language_code(requested_output)
    if output is None:
        raise ContractError('unsupported-output-language', 'Explanation language must be registered.')
    if modality not in MODALITIES:
        raise ContractError('invalid-modality', 'Choose reading or listening.')
    if variant not in VARIANTS:
        raise ContractError('invalid-variant', 'Unknown assistance comparison condition.')
    normalized_document = {**document, 'language': code}
    hypotheses, normalization, analysis_status = construction_hypotheses(normalized_document, targets, output)
    locale = CATALOG['locales'][output]
    match = None
    if len(targets) == 1:
        for entry in _FIXTURES['entries']:
            if entry['language'] == code:
                at = fixture_frame(text, entry, start, end)
                if at:
                    match = entry, *at
                    break
    response = {
        'schemaVersion': 1, 'language': code, 'outputLanguage': output,
        'outputStatus': 'draft-localized', 'modality': modality, 'variant': variant,
        'evidenceMode': 'transcript' if modality == 'listening' else 'source-text',
        'selection': selection, 'targetSpans': deepcopy(targets), 'sourceSpans': deepcopy(targets),
        'sourceSnapshotHash': hashlib.sha256(json.dumps(text, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest(),
        'meaning': None, 'meaningKind': None, 'lexicalMeaningStatus': 'unavailable',
        'candidates': [], 'cues': [], 'explanation': None, 'translationAlignment': [],
        'status': 'fallback', 'analysisStatus': analysis_status, 'hypotheses': [],
        'capabilities': capability_matrix()[code][modality],
        'provenance': {'kind': 'none', 'reviewStatus': 'unavailable', 'id': None,
                       'ruleVersion': CATALOG['version'], 'ruleIds': []},
        'normalization': normalization,
        'audio': audio_alignment(document, start, end, target_spans=targets,
                                 binding=binding, alignment_record=alignment_record),
        'uncertainty': [locale['uncertainty']], 'providerCalls': 0,
        'learningEvidenceCreated': False, 'masteryUpdated': False}
    # Authored meanings are reused only for exact source occurrences and their
    # declared output language. No automatic translation is fabricated.
    if match:
        entry, base, frame = match
        response.update(status='curated-only', analysisStatus='authored-hypothesis')
        response['provenance'] = {'kind': 'authored-fixture', 'reviewStatus': 'draft-unreviewed',
            'id': entry['id'], 'constructionId': entry['constructionId'],
            'ruleVersion': CATALOG['version'], 'ruleIds': [entry['constructionId']]}
        response['candidates'] = [{**deepcopy(c), 'sourceSpans': deepcopy(targets),
            'label': c['label'] if output == 'en' else None,
            'labelLanguage': 'en' if output == 'en' else None,
            'reason': c.get('reason') if output == 'en' else None,
            'reviewStatus': 'draft-unreviewed', 'confidence': None} for c in entry['candidates']]
        response['cues'] = _fixture_cues(text, frame, base, entry, targets[0], output)
        if output == 'en':
            response.update(meaning=entry['meaning'], meaningKind='authored-lexical',
                            lexicalMeaningStatus='curated-only', explanation=entry['explanation'])
            response['translationAlignment'] = [{'sourceSpans': deepcopy(targets),
                'meaning': entry['meaning'], 'outputLanguage': output,
                'kind': 'expression-level', 'wordByWord': False}]
        else:
            response.update(outputStatus='partial-lexical-translation-unavailable',
                            explanation=locale['fixtureOutputUnavailable'])
    if hypotheses:
        response['hypotheses'] = deepcopy(hypotheses)
        response['analysisStatus'] = 'local-construction-hypotheses'
        response['provenance']['ruleIds'] = list(dict.fromkeys(
            response['provenance']['ruleIds'] + [h['ruleId'] for h in hypotheses]))
        if not match:
            response.update(status='supported-hypothesis', meaning=hypotheses[0]['meaning'],
                            meaningKind='construction', explanation=hypotheses[0]['explanation'])
            response['provenance'].update(kind='local-construction-rules', reviewStatus='draft-unreviewed',
                id=hypotheses[0]['ruleId'], constructionId=hypotheses[0]['constructionId'])
        elif output != 'en':
            response.update(meaning=hypotheses[0]['meaning'], meaningKind='construction',
                explanation=hypotheses[0]['explanation'] + ' ' + locale['fixtureOutputUnavailable'])
        if not match or output != 'en':
            response['candidates'] = [deepcopy(c) for h in hypotheses for c in h['candidates']]
            response['cues'] = [deepcopy(c) for h in hypotheses for c in h['cues']]
    lexical, morphology = _local_evidence(normalized_document, targets, output)
    response.update(lexical=lexical, morphology=morphology)
    if response['status'] == 'fallback' and morphology['candidates']:
        response.update(status='analysis-candidates', analysisStatus='morphology-unresolved')
        response['candidates'] = deepcopy(morphology['candidates'])
        response['provenance'].update(kind='lexama', reviewStatus='draft-unreviewed')
        response['explanation'] = locale['labels']['morphology'] + '. ' + locale['uncertainty']
    if response['status'] == 'fallback':
        response['explanation'] = locale['unavailable']
    saved = _saved_meanings(normalized_document, targets, output, binding)
    response['savedAnnotationStatus'] = 'unavailable'
    if saved:
        distinct = {item['meaning'] for item in saved}
        response['savedAnnotationStatus'] = 'matched' if len(distinct) == 1 else 'conflicting'
        response['savedAnnotations'] = saved
        if len(distinct) == 1:
            response.update(meaning=saved[0]['meaning'], meaningKind='saved-annotation',
                            lexicalMeaningStatus='unreviewed-annotation', outputStatus='available-unreviewed')
            response['translationAlignment'] = [{'sourceSpans': deepcopy(targets), 'meaning': saved[0]['meaning'],
                'outputLanguage': output, 'kind': 'expression-level', 'wordByWord': False}]
            response['provenance']['savedAnnotationRefs'] = [{k: item[k] for k in ('field', 'key', 'jobId', 'requestItemId')} for item in saved]
            if response['status'] == 'fallback':
                response.update(status='unreviewed-annotation', analysisStatus='saved-annotation')
                response['provenance'].update(kind='saved-annotation', reviewStatus='draft-unreviewed')
    if binding is not None:
        response['binding'] = deepcopy(binding)
    if variant == 'gloss-only':
        response['cues'] = []
        response['explanation'] = None
        response['candidates'] = []
        response['hypotheses'] = [{k: h[k] for k in ('ruleId', 'constructionId', 'reviewStatus')} for h in response['hypotheses']]
        response['morphology'] = {'status': 'withheld-by-assistance-condition', 'candidates': [], 'providerCalls': 0}
        response['lexical'] = {'status': 'withheld-by-assistance-condition', 'entries': [], 'providerCalls': 0}
        response.pop('savedAnnotations', None)
    elif variant == 'gloss-highlight':
        response['explanation'] = None
        for cue in response['cues']:
            cue.update(supports=None, supportsLanguage=None)
        response['candidates'] = [{k: c[k] for k in ('id', 'status', 'sourceSpans', 'reviewStatus', 'confidence') if k in c}
                                  for c in response['candidates']]
        response['hypotheses'] = [{k: h[k] for k in ('ruleId', 'constructionId', 'reviewStatus')} for h in response['hypotheses']]
        response['morphology'] = {'status': 'withheld-by-assistance-condition', 'candidates': [], 'providerCalls': 0}
        response['lexical'] = {'status': 'withheld-by-assistance-condition', 'entries': [], 'providerCalls': 0}
        response.pop('savedAnnotations', None)
    return response
