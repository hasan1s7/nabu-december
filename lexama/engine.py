"""Read-only production seam. Existing owner/revision checks belong to the route."""
import hashlib
import json
import re
from . import VERSION
from .lexicon import bundled, canonical
from labs.arabic_morphology.analyzer import project_occurrence
from labs.arabic_morphology.lexa_adapter import as_lexa_structure, description

PROFILES = ('msa', 'levantine')
MAX_CANDIDATES = 32


def resolve_profile(variety, requested):
    if requested is not None:
        if requested not in PROFILES:
            raise ValueError('Unknown Lexama profile')
        return requested
    name = (variety or '').strip().lower()
    if any(x in name for x in ('levant', 'leban', 'لبنان', 'شامي')):
        return 'levantine'
    return 'msa'


def project(document, start, end, profile=None, choice=None):
    profile = resolve_profile(document.get('variety'), profile)
    result = project_occurrence(document, start, end, profile)
    if result is None or not result['selection']['candidates']:
        if choice is not None:
            raise ValueError('No candidate available for this selection')
        return None
    candidates = result['selection']['candidates']
    # Refuse overflow instead of silently discarding alternatives.
    if len(candidates) > MAX_CANDIDATES:
        return None
    view = as_lexa_structure(document, start, end, profile, choice, occurrence=result)
    lexicon = bundled()
    raw = document['text'].encode('utf-16-le')
    # Bounded context, with no selected token self-vote and no account-text cache.
    before = raw[:start*2].decode('utf-16-le')[-256:]
    after = raw[end*2:].decode('utf-16-le')[:256]
    context = ' '.join(re.findall(r'[^\W\d_]+', canonical(before + ' ' + after)))
    context_words = lexicon.context_words(context)
    lexical_reads = {}
    choices = []
    for i, candidate in enumerate(candidates):
        key = (candidate['lemma'], candidate['pos'], profile)
        if key not in lexical_reads:
            lexical_reads[key] = lexicon.lookup(candidate['lemma'], candidate['pos'], profile,
                                                context, prepared_words=context_words)
        senses = lexical_reads[key]
        identity = json.dumps([candidate, profile], ensure_ascii=False, sort_keys=True)
        choices.append({'index': i, 'id': hashlib.sha256(identity.encode()).hexdigest()[:20],
                        'label': description(candidate), 'lemma': candidate['lemma'],
                        'pos': candidate['pos'], 'origin': candidate['origin'],
                        'senses': senses, 'contextScore': max((s['contextScore'] for s in senses), default=0)})
    chosen = 0 if choice is None and len(candidates) == 1 else choice
    visible = choices[chosen]['senses'] if chosen is not None else []
    root = candidates[chosen]['rootAndPattern'] if chosen is not None else None
    if root and view['rootAndPattern']:
        view['rootAndPattern']['radicalSpans'] = root['radicalSpans']
    view['artifactId'] = 'lexama-' + hashlib.sha256(json.dumps(
        [VERSION, lexicon.version, document['text'], start, end, profile, choice],
        ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()[:24]
    view['lexama'] = {'engine': VERSION, 'profile': profile, 'choice': chosen,
        'candidates': choices, 'senses': visible, 'lexiconVersion': lexicon.version,
        'confidence': None, 'ranking': 'unranked-dictionary-senses' if hasattr(lexicon, 'manifest') else 'explicit-context-cues-v1',
        'senseSelection': 'unresolved', 'doha': 'not-connected',
        'provenance': lexicon.source['title'] + ' + Arabic PUD morphology',
        'scope': 'Arabic morphology candidates with independent dictionary evidence'}
    view['uncertainty'] = ['Experimental Lexama analysis. Candidates and lexical entries await qualified review.',
        'Context matches are clues, not calibrated confidence. Other readings may exist.']
    return view
