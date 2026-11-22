"""Finite, versioned construction recipes. Acceptance is not grammatical mastery."""
from collections import Counter
from functools import lru_cache
from pathlib import Path
import json
from lexa_contracts import ContractError, language_registry, utf16_length, utf16_slice


@lru_cache(maxsize=1)
def catalog():
    value = json.loads((Path(__file__).parents[1] / 'public/lexama-puzzles.json').read_text(encoding='utf8'))
    if value.get('schemaVersion') != 1:
        raise ValueError('Unsupported composition catalog')
    codes = [p['language'] for p in value['packs']]
    if sorted(codes) != sorted(r['code'] for r in language_registry()):
        raise ValueError('Composition catalog must cover the language registry exactly')
    indexed = {}
    for pack in value['packs']:
        ids = [p['id'] for p in pack['pieces']]
        if pack['id'] in indexed or len(ids) != len(set(ids)) or len(ids) > 16:
            raise ValueError('Invalid piece identity')
        recipes = {}
        for recipe in pack['recipes']:
            order = recipe['order']
            if not order or len(order) > 16 or len(order) != len(set(order)) or any(i not in ids for i in order):
                raise ValueError('Invalid recipe sequence')
            key = tuple(order)
            if key in recipes or not 0 < utf16_length(recipe['output']) <= 600:
                raise ValueError('Duplicate recipe or invalid output')
            for link in recipe['links']:
                if not link['pieceIds'] or any(i not in order for i in link['pieceIds']):
                    raise ValueError('Invalid output alignment identity')
                for start, end in link['spans']:
                    utf16_slice(recipe['output'], start, end)
                    if start >= end:
                        raise ValueError('Empty output alignment')
            recipes[key] = recipe
        indexed[pack['id']] = (pack, recipes)
    return value, indexed


def compose(puzzle_id, piece_ids, version):
    value, indexed = catalog()
    if version != value['version']:
        raise ContractError('composition-version-changed', 'Reload the word workshop to use the current recipes.')
    if puzzle_id not in indexed:
        raise ContractError('unknown-composition', 'This construction is not in the recipe catalog.')
    pack, recipes = indexed[puzzle_id]
    if not isinstance(piece_ids, list) or len(piece_ids) > 16 or any(not isinstance(i, str) for i in piece_ids):
        raise ContractError('invalid-pieces', 'Use at most 16 declared piece IDs.')
    allowed = {p['id'] for p in pack['pieces']}
    if any(i not in allowed for i in piece_ids) or len(piece_ids) != len(set(piece_ids)):
        raise ContractError('invalid-pieces', 'Choose each declared piece at most once.')
    recipe = recipes.get(tuple(piece_ids))
    if recipe:
        status = 'recipe-match'
    elif not piece_ids or any(r['order'][:len(piece_ids)] == piece_ids for r in pack['recipes']):
        status = 'incomplete'
    elif any(Counter(r['order']) == Counter(piece_ids) for r in pack['recipes']):
        status = 'order-needed'
    else:
        status = 'outside-scope'
    return {'schemaVersion': 1, 'catalogVersion': value['version'], 'puzzleId': puzzle_id,
            'language': pack['language'], 'pieceIds': list(piece_ids), 'status': status,
            'recipe': recipe, 'reviewStatus': pack['reviewStatus'],
            'assessmentEvidenceCreated': False, 'learningEvidenceCreated': False,
            'providerCalls': 0, 'originalSourceChanged': False}
