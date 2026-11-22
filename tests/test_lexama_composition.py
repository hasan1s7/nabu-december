"""Finite recipes, HTTP authority and read-only exploration semantics."""
import sqlite3
import pytest
from lexa_contracts import ContractError
from lexama.composition import catalog, compose
from test_lexa_backend import env, key, ok

VALUE, INDEX = catalog()
RECIPES = [(p, r) for p in VALUE['packs'] for r in p['recipes']]

@pytest.mark.parametrize('pack,recipe', RECIPES, ids=[p['language']+':'+r['id'] for p,r in RECIPES])
def test_every_declared_recipe_and_reordering(pack, recipe):
    result = compose(pack['id'], recipe['order'], VALUE['version'])
    assert result['status'] == 'recipe-match'
    assert result['recipe']['output'] == recipe['output']
    assert not result['assessmentEvidenceCreated'] and not result['learningEvidenceCreated']
    assert not result['originalSourceChanged'] and result['providerCalls'] == 0
    assert compose(pack['id'], [], VALUE['version'])['status'] == 'incomplete'
    assert compose(pack['id'], list(reversed(recipe['order'])), VALUE['version'])['status'] == 'order-needed'

@pytest.mark.parametrize('ids,version', [(['foreign'], VALUE['version']), (['help','help'],VALUE['version']), ([], 'old')])
def test_unknown_duplicate_and_stale_catalog_refused(ids,version):
    with pytest.raises(ContractError): compose('en-pieces', ids, version)


def test_mixed_turkish_harmony_is_outside_declared_scope():
    pack = INDEX['tr-pieces'][0]
    mixed = pack['recipes'][0]['order'][:1]+pack['recipes'][1]['order'][1:]
    assert compose(pack['id'], mixed, VALUE['version'])['status'] == 'outside-scope'


def test_http_auth_account_tenant_csrf_and_no_evidence(env):
    app, new, anonymous = env
    client = new('piece_owner')
    pack, recipe = RECIPES[0]
    body = {'requestId':key(),'puzzleId':pack['id'],'pieceIds':recipe['order'],'catalogVersion':VALUE['version']}
    assert anonymous.post('/api/lexa/compose',json=body).status_code == 401
    assert ok(client.post('/api/lexa/compose',json=body))['status'] == 'recipe-match'
    assert client.post('/api/lexa/compose',json={**body,'tenantId':'foreign-tenant'}).status_code in (403,404)
    assert client.post('/api/lexa/compose',json=body,headers={'X-Nabu-Account':'foreign-account'}).status_code == 409
    csrf=client.headers.pop('X-CSRF-Token')
    assert client.post('/api/lexa/compose',json=body).status_code == 403
    client.headers['X-CSRF-Token']=csrf
    assert client.post('/api/lexa/compose',json=body,headers={'Origin':'https://foreign.invalid'}).status_code == 403
    assert client.post('/api/lexa/compose',json={**body,'pieceIds':['x']*17}).status_code == 422
    assert client.post('/api/lexa/compose',json={**body,'catalogVersion':'old'}).status_code == 422
    assert client.post('/api/lexa/compose',json={**body,'output':'client supplied'}).status_code == 422
    with sqlite3.connect(app.state.db_path) as conn:
        for table in ('research_observations','content_events','lexa_jobs','lexa_documents'):
            assert conn.execute('SELECT COUNT(*) FROM '+table).fetchone()[0] == 0
