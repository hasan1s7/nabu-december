"""Actual API time-budget checks, including revalidation and explicit start."""
import uuid
import circuit_backend
from test_social import env
from test_circuit_backend import successful, scene, prepared, command, set_preferences
from test_circuit_frontend_api import start


def body(source, seconds):
    return {'language': source['language'], 'contentId': source['contentId'],
            'sessionId': str(uuid.uuid4()),
            'context': {'requested': True, 'goalMode': 'practice', 'timeBudgetSeconds': seconds}}


def test_api_snapshot_and_direct_start_cannot_exceed_explicit_time(env):
    _, new, _ = env
    owner = new('day4_time')
    source = scene(owner, 'es')
    for seconds in (0, 5, 14):
        state = successful(owner.post('/api/circuit/snapshot', json=body(source, seconds)))
        assert state['selected']['estimatedSeconds'] <= seconds
        assert state['card']['practice']['available'] is False
        assert start(owner, source, context={'timeBudgetSeconds': seconds}).status_code == 422
    result = successful(start(owner, source, context={'timeBudgetSeconds': 15}))
    assert result['attempt']['status'] == 'open'
    assert start(owner, source, readOnly=True, context={'timeBudgetSeconds': 0}).status_code == 422
    assert start(owner, source, readOnly=True).status_code == 200


def test_delivery_rechecks_a_smaller_remaining_budget_and_replay_keeps_it(env):
    _, new, _ = env
    owner = new('day4_time_delivery')
    source = scene(owner, 'es')
    request = body(source, 30)
    offer = prepared(owner, **request, mode='live')
    delivered = command(owner, offer, 'deliver', context={
        'requested': True, 'goalMode': 'practice', 'timeBudgetSeconds': 0})
    assert delivered.status_code == 200, delivered.text
    result = delivered.json()
    assert result['decision']['result']['selected']['action'] == 'continue'
    assert result['intervention']['status'] != 'delivered'
    replay = successful(owner.post('/api/circuit/decisions/' + result['decision']['id'] + '/replay', json={}))
    assert replay['matched'] is True
    assert replay['result']['context']['timeBudgetSeconds'] == 0


def test_invalid_time_is_rejected_without_disabling_requested_help(env):
    _, new, _ = env
    owner = new('day4_time_validation')
    source = scene(owner, 'es')
    for value in (-1, True, '15', 36001):
        assert owner.post('/api/circuit/snapshot', json=body(source, value)).status_code == 422
    set_preferences(owner, maxSecondsPerSession=0, unsolicitedEnabled=False)
    request = body(source, None)
    request['context'].update(goalMode='understand', requestedAction='explain')
    state = successful(owner.post('/api/circuit/snapshot', json=request))
    assert state['selected']['action'] == 'explain'


def test_old_retry_receipt_hashes_survive_the_optional_context_field(env, monkeypatch):
    _, new, _ = env
    owner = new('day4_time_legacy_retry')
    source = scene(owner, 'es')
    current = circuit_backend.command_body

    def before_time_budget(model):
        # Reproduce the old wire-hash contract: Context did not contain this key.
        def remove(value):
            if isinstance(value, dict):
                return {k: remove(v) for k, v in value.items() if k != 'timeBudgetSeconds'}
            if isinstance(value, list):
                return [remove(v) for v in value]
            return value
        return remove(current(model))

    requests = [
        ('/api/circuit/prepare', {'requestId': str(uuid.uuid4()), 'mode': 'live'}),
        ('/api/circuit/practice/start', {'requestId': str(uuid.uuid4()),
                                       'taskRef': source['reviewedTasks'][0]['taskRef']}),
    ]
    for path, extra in requests:
        request = {**body(source, None), **extra}
        request['context'].pop('timeBudgetSeconds')
        with monkeypatch.context() as patcher:
            patcher.setattr(circuit_backend, 'command_body', before_time_budget)
            first = successful(owner.post(path, json=request))
        assert successful(owner.post(path, json=request)) == first
        null_request = {**request, 'context': {**request['context'], 'timeBudgetSeconds': None}}
        assert successful(owner.post(path, json=null_request)) == first
        zero_request = {**request, 'context': {**request['context'], 'timeBudgetSeconds': 0}}
        assert owner.post(path, json=zero_request).status_code == 409
