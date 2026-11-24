"""Real authenticated contextual API and preservation regressions; no providers or UI."""
from copy import deepcopy
import hashlib
import json
import sqlite3
import uuid

import pytest

import contextual_backend
import lexa_backend
from contextual_backend import migrate_context_events
from lexa_contracts import language_registry
from test_lexa_backend import env, document, save, ok

ROOT = '/api/lexa/contextual-grammar'


def key():
    return str(uuid.uuid4())


def bounded(item, **changes):
    meta = item['_nabu']
    return {'requestId':key(), 'documentId':meta['documentId'], 'expectedRevision':meta['revision'],
            'sourceHash':meta['sourceHash'], 'sourceRef':deepcopy(meta['sourceRef']), **changes}


def analysis_body(item, **changes):
    return {**bounded(item), 'spans':[{'start':4,'end':9}], 'outputLanguage':'en',
            'modality':'reading', 'variant':'gloss-highlight-rule', **changes}


def event_body(item, presentation, **changes):
    view = presentation['analysis']
    return {**bounded(item), 'start':view['selection']['start'], 'end':view['selection']['end'],
            'presentationId':presentation['presentationId'], 'kind':'gloss',
            'modality':view['modality'], 'variant':view['variant'], **changes}


def saved(client, **changes):
    return save(client,[document(language='ru',text='Нет книги.',**changes)])


def records(app, table, owner=None):
    with sqlite3.connect(app.state.db_path) as conn:
        conn.row_factory=sqlite3.Row
        query='SELECT * FROM '+table
        return [dict(r) for r in conn.execute(query+(' WHERE owner_user_id=?' if owner else ''), (owner,) if owner else ())]


def test_analysis_requires_session_account_origin_and_exact_source(env):
    app,new,anonymous=env
    alice,bob=new('ctx_owner'),new('ctx_other')
    item=saved(alice)['state']['texts'][0]
    body=analysis_body(item)
    assert anonymous.post(ROOT+'/analyses',json=body).status_code==401
    assert bob.post(ROOT+'/analyses',json=body).status_code==404
    assert alice.post(ROOT+'/analyses',headers={'Origin':'https://foreign.invalid'},json=body).status_code==403
    csrf=alice.headers.pop('X-CSRF-Token')
    assert alice.post(ROOT+'/analyses',json=body).status_code==403
    alice.headers['X-CSRF-Token']=csrf
    account=alice.headers['X-Nabu-Account'];alice.headers['X-Nabu-Account']=bob.headers['X-Nabu-Account']
    assert alice.post(ROOT+'/analyses',json=body).status_code==409
    alice.headers['X-Nabu-Account']=account
    for patch in ({'expectedRevision':body['expectedRevision']+1},{'sourceHash':'b'*64},
                  {'sourceRef':{**body['sourceRef'],'contentId':'different'}}):
        assert alice.post(ROOT+'/analyses',json={**body,**patch}).status_code==409
    result=ok(alice.post(ROOT+'/analyses',json=body))
    assert result['analysis']['binding']==item['_nabu']
    assert result['analysis']['outputLanguage']=='en'
    assert result['analysis']['meaning']=='no book / there is no book'
    assert not result['learningEvidenceCreated'] and not result['masteryUpdated']
    assert records(app,'lexa_context_events')==[]
    assert records(app,'research_observations')==[]
    assert records(app,'lexa_jobs')==[]


def test_readonly_get_has_no_presentation_or_interaction_side_effect(env):
    app,new,_=env;alice=new('ctx_readonly')
    item=saved(alice)['state']['texts'][0];meta=item['_nabu']
    path='/api/lexa/documents/'+meta['documentId']+'/contextual-grammar'
    params={'start':4,'end':9,'revision':meta['revision'],'sourceHash':meta['sourceHash'],'outputLanguage':'ja'}
    first=ok(alice.get(path,params=params));second=ok(alice.get(path,params=params))
    assert first==second and first['outputLanguage']=='ja'
    for table in ('lexa_context_events','lexa_context_presentations','lexa_context_commands','research_observations'):
        assert records(app,table)==[]
    assert alice.get(path,params={**params,'modality':'listening'}).status_code==422


def test_analysis_and_interaction_retry_are_exact_and_kind_is_server_classified(env):
    app,new,_=env;alice=new('ctx_retry')
    item=saved(alice)['state']['texts'][0];body=analysis_body(item)
    result=ok(alice.post(ROOT+'/analyses',json=body))
    assert ok(alice.post(ROOT+'/analyses',json=body))==result
    assert len(records(app,'lexa_context_presentations'))==1
    assert alice.post(ROOT+'/analyses',json={**body,'outputLanguage':'fr'}).status_code==409
    event=event_body(item,result,assistanceUsed=False)
    receipt=ok(alice.post(ROOT+'/events',json=event))
    assert ok(alice.post(ROOT+'/events',json=event))==receipt
    assert alice.post(ROOT+'/events',json={**event,'kind':'cue-highlight'}).status_code==409
    stored=json.loads(records(app,'lexa_context_events')[0]['payload'])
    assert stored['assistanceUsed'] is True
    assert stored['classification']=='client-reported-interaction'
    assert stored['measurement']=='reported-display-or-resume'
    assert stored['sourceRef']==item['_nabu']['sourceRef']
    assert stored['learningEvidenceCreated'] is stored['masteryUpdated'] is False
    assert stored['serverElapsedMs']>=0
    assert len(records(app,'lexa_context_commands'))==2


def test_same_client_request_id_is_independent_between_owners(env):
    app,new,_=env;alice,bob=new('ctx_collision_a'),new('ctx_collision_b')
    event_id=key()
    for client in (alice,bob):
        item=saved(client)['state']['texts'][0]
        presentation=ok(client.post(ROOT+'/analyses',json=analysis_body(item)))
        event=event_body(item,presentation,requestId=event_id)
        assert ok(client.post(ROOT+'/events',json=event))['recorded']
        assert ok(client.post(ROOT+'/events',json=event))['recorded']
    events=records(app,'lexa_context_events')
    assert len(events)==2 and {e['id'] for e in events}=={event_id}
    assert len({e['owner_user_id'] for e in events})==2


@pytest.mark.parametrize('field,value',[('start',0),('end',10),('modality','listening'),('variant','gloss-only')])
def test_presentation_requires_exact_selection_modality_and_variant(env,field,value):
    _,new,_=env;alice=new('ctx_binding')
    item=saved(alice)['state']['texts'][0]
    presentation=ok(alice.post(ROOT+'/analyses',json=analysis_body(item)))
    assert alice.post(ROOT+'/events',json=event_body(item,presentation,**{field:value})).status_code==409


def test_foreign_and_other_document_presentations_are_rejected(env):
    _,new,_=env;alice,bob=new('ctx_present_a'),new('ctx_present_b')
    state=save(alice,[document(language='ru',text='Нет книги.'),document(language='ru',text='Нет книги.')])
    first,second=state['state']['texts']
    presentation=ok(alice.post(ROOT+'/analyses',json=analysis_body(first)))
    assert alice.post(ROOT+'/events',json=event_body(second,presentation)).status_code==409
    own=saved(bob)['state']['texts'][0]
    assert bob.post(ROOT+'/events',json=event_body(own,presentation)).status_code==404
    forged=event_body(first,presentation,presentationId=key())
    assert alice.post(ROOT+'/events',json=forged).status_code==404


def test_presentation_construction_cannot_be_relabelled(env):
    app,new,_=env;alice=new('ctx_construction')
    item=saved(alice)['state']['texts'][0]
    presentation=ok(alice.post(ROOT+'/analyses',json=analysis_body(item)))
    response=alice.post(ROOT+'/events',json=event_body(item,presentation,constructionId='unrelated-construction'))
    assert response.status_code==409,response.text
    assert records(app,'lexa_context_events')==[]


def test_cached_support_cannot_be_redelivered_during_open_check_without_receipt(env):
    from test_contextual_evaluation_api import begin, issue, response

    app,new,_=env;alice=new('ctx_retry_assistance')
    item=saved(alice)['state']['texts'][0]
    body=analysis_body(item)
    original=ok(alice.post(ROOT+'/analyses',json=body))
    episode=begin(alice,item)
    attempt=issue(alice,item,episode)
    replay=alice.post(ROOT+'/analyses',json=body)
    if replay.status_code==409:
        # Requiring a new delivery identity is also safe; rejected retries
        # cannot return support and must not change the old receipt.
        assert 'analysis' not in replay.json()
        delivered=ok(alice.post(ROOT+'/analyses',json={**body,'requestId':key()}))
        assert delivered['analysis']['meaning']==original['analysis']['meaning']
    else:
        assert ok(replay)==original
        before=len(records(app,'contextual_eval_receipts'))
        assert ok(alice.post(ROOT+'/analyses',json=body))==original
        assert len(records(app,'contextual_eval_receipts'))==before
    result=ok(response(alice,item,attempt,response=attempt['options'][0]['id']))['result']
    assert result['assistance']['assistanceCondition']=='assisted'
    assert result['assistance']['receiptIds']


def test_unavailable_help_and_client_asserted_learning_are_rejected(env):
    app,new,_=env;alice=new('ctx_conditions')
    item=saved(alice)['state']['texts'][0]
    gloss=ok(alice.post(ROOT+'/analyses',json=analysis_body(item,variant='gloss-only')))
    assert alice.post(ROOT+'/events',json=event_body(item,gloss,kind='cue-highlight')).status_code==422
    assert alice.post(ROOT+'/events',json=event_body(item,gloss,kind='explanation')).status_code==422
    missing=event_body(item,gloss);del missing['presentationId']
    assert alice.post(ROOT+'/events',json=missing).status_code==422
    for patch in ({'kind':'unaided-response','itemId':'claimed','isFreshItem':True,'responseCorrect':True},
                  {'kind':'assisted-answer','itemId':'claimed'}, {'kind':'caption-opened'},
                  {'kind':'audio-replay'}, {'responseCorrect':False}, {'isFreshItem':True}):
        assert alice.post(ROOT+'/events',json=event_body(item,gloss,**patch)).status_code==422
    assert records(app,'lexa_context_events')==records(app,'research_observations')==[]


def test_discontinuous_analysis_and_strict_numeric_spans(env):
    _,new,_=env;alice=new('ctx_multispan')
    item=save(alice,[document(language='fr',text='Elle ne chante pas.')])['state']['texts'][0]
    body=analysis_body(item,spans=[{'start':5,'end':7},{'start':15,'end':18}],outputLanguage='fr')
    result=ok(alice.post(ROOT+'/analyses',json=body))['analysis']
    assert result['selection']['discontinuous']
    assert [s['text'] for s in result['targetSpans']]==['ne','pas']
    for spans in ([{'start':5.0,'end':7}], [{'start':True,'end':7}], [{'start':7,'end':5}],
                  [{'start':5,'end':9},{'start':7,'end':18}],body['spans'][::-1]):
        assert alice.post(ROOT+'/analyses',json={**body,'requestId':key(),'spans':spans}).status_code==422
    assert alice.post(ROOT+'/analyses',json={**body,'requestId':key(),'outputLanguage':'xx'}).status_code==422
    assert alice.post(ROOT+'/analyses',json={**body,'requestId':key(),'modality':'listening'}).status_code==422


@pytest.mark.parametrize('correction',['text','media'])
def test_old_presentations_and_idempotent_retries_do_not_survive_source_correction(env,correction):
    _,new,_=env;alice=new('ctx_correction')
    state=saved(alice);item=state['state']['texts'][0]
    body=analysis_body(item);presentation=ok(alice.post(ROOT+'/analyses',json=body))
    event=event_body(item,presentation);ok(alice.post(ROOT+'/events',json=event))
    changed=deepcopy(item)
    if correction=='text':changed['text']='Нет книги. Уже поздно.'
    else:changed['media']={'kind':'audio','url':'https://example.invalid/new-audio.ogg'}
    current=save(alice,[changed],revision=state['revision'])['state']['texts'][0]
    assert current['_nabu']['sourceRef']!=item['_nabu']['sourceRef']
    assert alice.post(ROOT+'/analyses',json=body).status_code==409
    assert alice.post(ROOT+'/events',json=event).status_code==409
    assert alice.post(ROOT+'/events',json=event_body(current,presentation)).status_code==409


def test_event_and_receipt_roll_back_together_on_storage_limit(env,monkeypatch):
    app,new,_=env;alice=new('ctx_storage')
    item=saved(alice)['state']['texts'][0]
    presentation=ok(alice.post(ROOT+'/analyses',json=analysis_body(item)))
    monkeypatch.setattr(lexa_backend,'MAX_STORAGE_BYTES',1)
    response=alice.post(ROOT+'/events',json=event_body(item,presentation))
    assert response.status_code==409,response.text
    assert records(app,'lexa_context_events')==[]
    assert len(records(app,'lexa_context_commands'))==1  # the earlier analysis only


def test_export_and_clear_keep_other_owner_and_source_history(env):
    app,new,_=env;alice,bob=new('ctx_export_a'),new('ctx_export_b')
    states={}
    for client in (alice,bob):
        state=states[client.headers['X-Nabu-Account']]=saved(client)
        item=state['state']['texts'][0]
        presentation=ok(client.post(ROOT+'/analyses',json=analysis_body(item)))
        ok(client.post(ROOT+'/events',json=event_body(item,presentation)))
    archive=ok(alice.get('/api/lexa/export'))['archive']
    assert len(archive['context_events'])==len(archive['context_presentations'])==1
    assert len(archive['context_commands'])==2
    assert archive['assessmentEvidenceIncluded'] is False
    assert len(ok(alice.get('/api/circuit/export'))['lexa']['context_events'])==1
    body={'requestId':key(),'expectedRevision':states[alice.headers['X-Nabu-Account']]['revision'],
          'confirmation':'DELETE_MY_LEXA_DATA'}
    ok(alice.request('DELETE','/api/lexa/history',json=body))
    cleared=ok(alice.get('/api/lexa/export'))['archive']
    assert cleared['context_events']==cleared['context_presentations']==cleared['context_commands']==[]
    remaining=ok(bob.get('/api/lexa/export'))['archive']
    assert len(remaining['context_events'])==len(remaining['context_presentations'])==1
    assert len(records(app,'circuit_inputs'))==2
    assert records(app,'research_observations')==[]
    old=states[alice.headers['X-Nabu-Account']]['state']['texts'][0]
    assert alice.post(ROOT+'/analyses',json=analysis_body(old)).status_code==404


def test_event_migration_preserves_bytes_ids_owners_and_is_idempotent():
    with sqlite3.connect(':memory:',isolation_level=None) as conn:
        conn.row_factory=sqlite3.Row
        conn.executescript("""PRAGMA foreign_keys=ON;
        CREATE TABLE users(id TEXT PRIMARY KEY);
        CREATE TABLE lexa_context_events (
          id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          scope TEXT NOT NULL, document_id TEXT NOT NULL, source_revision INTEGER NOT NULL,
          source_hash TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL,
          UNIQUE(owner_user_id,id));
        CREATE INDEX lexa_context_events_owner ON lexa_context_events(owner_user_id,scope,created_at);
        INSERT INTO users VALUES('alice'); INSERT INTO users VALUES('bob');""")
        payload='{"kind": "gloss", "raw": "e\\u0301 العربية", "oldFlags": true}'
        original=('event-1','alice','scope-1','document-1',4,'a'*64,17,payload)
        conn.execute('INSERT INTO lexa_context_events VALUES(?,?,?,?,?,?,?,?)',original)
        migrate_context_events(conn)
        assert tuple(conn.execute('SELECT * FROM lexa_context_events').fetchone())==original
        conn.execute('INSERT INTO lexa_context_events VALUES(?,?,?,?,?,?,?,?)',('event-1','bob','scope-2','document-2',1,'b'*64,18,'{}'))
        migrate_context_events(conn)
        assert conn.execute('SELECT COUNT(*) FROM lexa_context_events').fetchone()[0]==2
        assert conn.execute('PRAGMA foreign_key_check').fetchall()==[]
        conn.execute("DELETE FROM users WHERE id='bob'")
        assert tuple(conn.execute('SELECT * FROM lexa_context_events').fetchone())==original


def test_capabilities_are_registry_derived_and_not_ui_or_learning_claims(env):
    _,new,_=env;alice=new('ctx_capabilities')
    value=ok(alice.get(ROOT+'/capabilities'))
    assert set(value['languages'])=={row['code'] for row in language_registry()}
    assert value['reviewStatus']=='draft-unreviewed'
    assert value['uiIntegration']=='owned-by-Patrick'
    assert value['masteryUpdated'] is value['learningEvidenceCreated'] is False


def test_bound_saved_annotation_is_available_through_actual_api_in_requested_language(env):
    _,new,_=env;alice=new('ctx_saved_annotation')
    raw='Необычное слово.';at=raw.index('слово');end=at+len('слово')
    state=save(alice,[document(language='ru',text=raw)])
    item=state['state']['texts'][0];meta=item['_nabu']
    updated=deepcopy(item)
    updated['gloss']['exact']={'v':10,'m':'ことば','_nabu':{
        'jobId':key(),'requestItemId':'term-1','documentId':meta['documentId'],
        'sourceHash':meta['sourceHash'],'sourceRef':meta['sourceRef'],'sourceRevision':meta['sourceRef']['version'],
        'start':at,'end':end,'outputLanguage':'ja','reviewStatus':'unreviewed',
        'context':{'selectionPreserved':True,'start':0,'end':len(raw),'sourceUtf16':len(raw)}}}
    current=save(alice,[updated],revision=state['revision'])['state']['texts'][0]
    result=ok(alice.post(ROOT+'/analyses',json=analysis_body(current,
        spans=[{'start':at,'end':end}],outputLanguage='ja')))['analysis']
    assert result['status']=='unreviewed-annotation'
    assert result['meaning']=='ことば' and result['outputLanguage']=='ja'
    assert result['binding']==current['_nabu']
    assert result['provenance']['savedAnnotationRefs'][0]['field']=='gloss'
    wrong_output=ok(alice.post(ROOT+'/analyses',json=analysis_body(current,
        spans=[{'start':at,'end':end}],outputLanguage='de')))['analysis']
    assert wrong_output['meaning'] is None
