"""Real owner-bound extension Circuit routes, no browser or provider simulation."""
import uuid
from test_media_services import env, issue, ext, EXT, ORIGIN
from test_circuit_frontend_api import correct_choices


def checked(response):
    assert response.status_code in (200,201), response.text
    return response.json()


def test_extension_circuit_requires_origin_bound_token_and_exact_account(env):
    app,new,anonymous=env
    owner,other=new('circuit_ext_owner'),new('circuit_ext_other')
    token=issue(owner)
    assert anonymous.get('/api/extension/circuit/catalogue',headers={'Origin':ORIGIN}).status_code==401
    with ext(app,token) as client:
        client.headers['X-Nabu-Account']=owner.headers['X-Nabu-Account']
        assert checked(client.get('/api/extension/status'))['circuitDecisions']['available']
        assert len(checked(client.get('/api/extension/circuit/catalogue'))['languages'])==12
        assert client.get('/api/circuit/catalogue').status_code==401
        assert client.get('/api/extension/circuit/catalogue',headers={'X-Nabu-Account':other.headers['X-Nabu-Account']}).status_code==409
        assert client.get('/api/extension/circuit/catalogue',headers={'Origin':'chrome-extension://'+'b'*32}).status_code==401
        assert client.get('/api/extension/circuit/catalogue',headers={'Origin':'https://example.org'}).status_code==403


def test_extension_and_website_use_same_private_sources_preferences_and_saved_history(env):
    app,new,_=env
    owner,other=new('circuit_ext_owner'),new('circuit_ext_other')
    with ext(app,issue(owner)) as client:
        client.headers['X-Nabu-Account']=owner.headers['X-Nabu-Account']
        body={'requestId':str(uuid.uuid4()),'language':'ar','title':'My reading',
              'text':'هذا مفتاح البيت.','selectionStart':4,'selectionEnd':9,'origin':'extension',
              'sourceUrl':'https://example.org/reading','seconds':12}
        original=checked(client.post('/api/extension/circuit/intake',json=body))
        assert checked(client.post('/api/extension/circuit/intake',json=body))==original
        content=original['contentId']
        web=checked(owner.post('/api/circuit/snapshot',json={'language':'ar','contentId':content,'sessionId':str(uuid.uuid4())}))
        assert web['card']['source']['text']==body['text']
        assert web['card']['source']['sourceUrl']==body['sourceUrl']
        assert web['card']['source']['seconds']==12
        assert web['card']['practice']['available'] is False
        assert other.post('/api/circuit/snapshot',json={'language':'ar','contentId':content,'sessionId':str(uuid.uuid4())}).status_code==404
        checked(client.post('/api/extension/circuit/keep',json={'requestId':str(uuid.uuid4()),'contentId':content,'mode':'reference'}))
        saved=checked(owner.get('/api/circuit/saved'))
        assert any(item['contentId']==content for item in saved['items'])
        prefs=checked(client.get('/api/extension/circuit/preferences'))
        changed=checked(client.put('/api/extension/circuit/preferences',json={'expectedRevision':prefs['revision'],'preferences':{**prefs['preferences'],'maxPerSession':1}}))
        assert checked(owner.get('/api/circuit/preferences'))==changed
        events=checked(owner.get('/api/content-progress'))['events']
        assert len(events)==1 and events[0]['kind']=='moment'


def test_revocation_blocks_existing_extension_circuit_read_and_write(env):
    app,new,_=env;owner=new('circuit_ext_owner');token=issue(owner)
    with ext(app,token) as client:
        checked(client.get('/api/extension/circuit/preferences'))
        checked(owner.request('DELETE','/api/extension-tokens/'+token['id'],json={}))
        assert client.get('/api/extension/circuit/saved').status_code==401
        assert client.post('/api/extension/circuit/intake',json={'requestId':str(uuid.uuid4()),'language':'es','text':'Hola'}).status_code==401


def test_extension_circuit_preflight_allows_exact_account_headers_without_cookie_access(env):
    _,_,client=env
    response=client.options('/api/extension/circuit/preferences',headers={'Origin':ORIGIN,
        'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'authorization,content-type,x-nabu-account'})
    assert response.status_code==204
    assert response.headers['access-control-allow-origin']==ORIGIN
    assert 'PUT' in response.headers['access-control-allow-methods']
    assert 'X-Nabu-Account' in response.headers['access-control-allow-headers']
    assert 'access-control-allow-credentials' not in response.headers


def test_extension_practice_response_updates_same_web_evidence_without_turning_help_into_mastery(env,correct_choices,monkeypatch):
    import circuit_backend
    monkeypatch.setattr(circuit_backend,'implementation_hash',lambda:'extension-contract-test-release')
    app,new,_=env;owner=new('circuit_ext_learner')
    with ext(app,issue(owner)) as client:
        client.headers['X-Nabu-Account']=owner.headers['X-Nabu-Account']
        catalogue=checked(client.get('/api/extension/circuit/catalogue'))
        scene=next(item for item in catalogue['scenes'] if item['language']=='es')
        task=next(task['taskRef'] for task in scene['reviewedTasks'] if task['taskType']=='recognition')
        begun=checked(client.post('/api/extension/circuit/practice/start',json={'requestId':str(uuid.uuid4()),
            'sessionId':str(uuid.uuid4()),'language':'es','contentId':scene['contentId'],'taskRef':task}))
        item=begun['attempt']
        helped=checked(client.post('/api/extension/circuit/practice/'+item['id']+'/support',json={
            'requestId':str(uuid.uuid4()),'expectedRevision':item['revision'],'supportId':'translation'}))
        item=helped['attempt'];command={'requestId':str(uuid.uuid4()),'expectedRevision':item['revision'],
            'response':{'choice':correct_choices[task['id']]}}
        answered=checked(client.post('/api/extension/circuit/practice/'+item['id']+'/answer',json=command))
        assert checked(client.post('/api/extension/circuit/practice/'+item['id']+'/answer',json=command))==answered
        assert answered['result']['scoring']['outcome']=='correct'
        assert answered['result']['independent'] is False
        assert answered['snapshot']['ladder']['reading']['demonstratedContexts']==0
        web=checked(owner.get('/api/circuit/practice/'+item['id']))
        assert web['attempt']['id']==item['id'] and web['attempt']['status']=='answered'
        responses=[event for event in checked(owner.get('/api/content-progress'))['events'] if event.get('cycle',{}).get('observation')=='response']
        assert len(responses)==1
