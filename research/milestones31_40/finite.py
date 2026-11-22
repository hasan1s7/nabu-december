"""Exact four-state representation and bounded planning experiments.

This executes the proposal in docs/research-integration/LLM_GEOMETRY_RESEARCH.md.
There are no people, fitted teaching effects, transformer activations or product
policy updates here. Every history/outcome is enumerated under stated kernels.
"""
from __future__ import annotations
import itertools
import json
import math
from pathlib import Path
import struct

import numpy as np

from .evidence import canonical, digest, write_json

STATES = np.array([[0., 0.], [0., 1.], [1., 0.], [1., 1.]])
FEATURES = np.column_stack([STATES, STATES[:, 0] * STATES[:, 1]])
DEV_PRIORS = [[.25, .25, .25, .25], [.24, .56, .06, .14]]
TEST_PRIORS = {'asymmetric-independent': [.28, .12, .42, .18],
               'positive-dependence': [.45, .05, .05, .45],
               'negative-dependence': [.05, .45, .45, .05],
               'asymmetric-correlated': [.10, .15, .25, .50]}
GOALS = [[1., 0., 0.], [0., 1., 0.], [0., 0., 1.], [.5, .5, 0.], [.25, .25, .5]]
SEEDS = [20261121, 20261122, 20261123, 20261124, 20261125]


def measurement(guess=.1, lapse=.1):
    return guess + (1 - guess - lapse) * FEATURES


def histories(max_length=4, items=(0, 1, 2)):
    alphabet = [(item, outcome) for item in items for outcome in (0, 1)]
    return [history for length in range(max_length + 1) for history in itertools.product(alphabet, repeat=length)]


def posterior(prior, history, likelihood=None):
    likelihood = measurement() if likelihood is None else likelihood
    belief = np.asarray(prior, dtype=float).copy()
    probability = 1.
    for item, outcome in history:
        term = likelihood[:, item] if outcome else 1 - likelihood[:, item]
        mass = float(belief @ term)
        if mass <= 0:
            raise ValueError('zero-probability history')
        belief *= term / mass
        probability *= mass
    return belief, probability


def weighted_tree(priors, max_length=4, likelihood=None):
    cases, beliefs, weights = [], [], []
    for name, prior in priors.items():
        for history in histories(max_length):
            belief, probability = posterior(prior, history, likelihood)
            cases.append({'prior': name, 'history': [list(pair) for pair in history],
                          'heldOutDiagnosticSchedule': any(item == 2 for item, _ in history)})
            beliefs.append(belief)
            weights.append(probability / (3 ** len(history)) / (max_length + 1) / len(priors))
    weights = np.array(weights)
    if abs(float(weights.sum()) - 1) > 1e-12:
        raise AssertionError('history likelihood/policy weights do not sum to one')
    return cases, np.array(beliefs), weights


def simplex(rows):
    """Euclidean projection, explicitly measured rather than hidden in fitting."""
    a = np.asarray(rows, dtype=float)
    order = np.sort(a, axis=1)[:, ::-1]
    cssv = np.cumsum(order, axis=1) - 1
    indices = np.arange(1, a.shape[1] + 1)
    valid = order - cssv / indices > 0
    rho = valid.sum(axis=1) - 1
    theta = cssv[np.arange(len(a)), rho] / (rho + 1)
    return np.maximum(a - theta[:, None], 0)


def marginal_decode(values):
    r, p = np.asarray(values).T
    return np.column_stack([(1-r)*(1-p), (1-r)*p, r*(1-p), r*p])


def query_decode(values):
    r, p, both = np.asarray(values).T
    return np.column_stack([1-r-p+both, p-both, r-both, both])


def quantize(beliefs):
    scaled = np.asarray(beliefs) * 255
    floor = np.floor(scaled).astype(np.uint8)
    for i in range(len(floor)):
        remaining = 255 - int(floor[i].sum())
        indices = np.argsort(-(scaled[i] - floor[i]), kind='stable')[:remaining]
        floor[i, indices] += 1
    return floor


def fit_encoders():
    # Complete root/pattern-only trees; compound-item schedules are absent from
    # development, and every test prior is different. No test tuning is used.
    rows = []
    for prior in DEV_PRIORS:
        rows.extend(posterior(prior, h)[0] for h in histories(4, (0, 1)))
    x = np.array(rows)
    mean = x.mean(axis=0)
    centered = x - mean
    _, _, vt = np.linalg.svd(centered, full_matrices=False)
    encoders = []
    def add(name, encoder, dimensions, *, seed=None):
        encoder = np.asarray(encoder)
        decoder = np.linalg.lstsq(centered @ encoder, centered, rcond=1e-12)[0]
        encoders.append({'name': name, 'kind': 'linear', 'dimensions': dimensions,
                         'mean': mean.tolist(), 'encoder': encoder.tolist(), 'decoder': decoder.tolist(),
                         'seed': seed, 'fit': 'same linear least-squares decoder; development trees only'})
    for dimensions in (1, 2, 3):
        add('pca-' + str(dimensions), vt[:dimensions].T, dimensions)
    for seed in SEEDS:
        rng = np.random.default_rng(seed)
        for dimensions in (1, 2):
            a = rng.normal(size=(4, dimensions))
            a -= a.mean(axis=0)
            q, _ = np.linalg.qr(a)
            add(f'random-{dimensions}-seed-{seed}', q[:, :dimensions], dimensions, seed=seed)
    # The same fitting budget, optimized for the three prespecified prediction
    # queries, not tuned against any test action/goal result.
    _, _, query_vt = np.linalg.svd(centered @ FEATURES, full_matrices=False)
    for dimensions in (1, 2):
        add('query-directed-' + str(dimensions), FEATURES @ query_vt[:dimensions].T, dimensions)
    return [{'name': name, 'kind': name, 'dimensions': dimensions}
            for name, dimensions in [('full-joint', 3), ('full-joint-redundant', 4), ('marginals', 2), ('one-compound-score', 1),
                                     ('query-complete', 3), ('joint-uint8', 4)]] + encoders


def encode_decode(beliefs, encoder):
    b = np.asarray(beliefs)
    kind = encoder['kind']
    if kind == 'full-joint':
        z = b[:, :3]
        raw = np.column_stack([z, 1-z.sum(axis=1)])
    elif kind == 'full-joint-redundant':
        z = b
        raw = z
    elif kind == 'marginals':
        z = b @ STATES
        raw = marginal_decode(z)
    elif kind == 'one-compound-score':
        z = b[:, 3:4]
        raw = np.column_stack([(1-z[:, 0])/3] * 3 + [z[:, 0]])
    elif kind == 'query-complete':
        z = b @ FEATURES
        raw = query_decode(z)
    elif kind == 'joint-uint8':
        z = quantize(b)
        raw = z / 255
    elif kind == 'linear':
        z = (b - encoder['mean']) @ np.asarray(encoder['encoder'])
        raw = z @ np.asarray(encoder['decoder']) + encoder['mean']
    else:
        raise ValueError('unknown representation')
    payload = z.astype('u1' if kind == 'joint-uint8' else '<f8').tobytes()
    return raw, simplex(raw), payload


def decode_frame(frame):
    """Recover stored coordinates using only the transmitted basis/decoder."""
    if not isinstance(frame, bytes) or len(frame) < 14 or frame[:6] != b'NREP1\0':
        raise ValueError('invalid representation frame')
    model_length, payload_length = struct.unpack('<II', frame[6:14])
    if model_length > 100000 or payload_length > 10000000 or 14+model_length+payload_length != len(frame):
        raise ValueError('invalid representation frame lengths')
    model = json.loads(frame[14:14+model_length])
    dimensions = model['dimensions']
    if type(dimensions) is not int or not 1 <= dimensions <= 4:
        raise ValueError('invalid coordinate dimension')
    kind = model['kind']
    dtype = np.dtype('u1' if kind == 'joint-uint8' else '<f8')
    if payload_length % (dtype.itemsize*dimensions):
        raise ValueError('truncated coordinate payload')
    z = np.frombuffer(frame[14+model_length:], dtype=dtype).reshape(-1, dimensions)
    if not np.isfinite(z).all():
        raise ValueError('nonfinite representation')
    if kind == 'full-joint' and dimensions == 3:
        raw = np.column_stack([z, 1-z.sum(axis=1)])
    elif kind == 'full-joint-redundant' and dimensions == 4:
        raw = z
    elif kind == 'marginals' and dimensions == 2:
        raw = marginal_decode(z)
    elif kind == 'one-compound-score' and dimensions == 1:
        raw = np.column_stack([(1-z[:, 0])/3]*3+[z[:, 0]])
    elif kind == 'query-complete' and dimensions == 3:
        raw = query_decode(z)
    elif kind == 'joint-uint8' and dimensions == 4:
        if np.any(z.sum(axis=1) != 255):
            raise ValueError('quantized mass must sum to 255')
        raw = z / 255
    elif kind == 'linear':
        raw = z @ np.asarray(model['decoder']) + model['mean']
    else:
        raise ValueError('invalid representation kind/dimension')
    return simplex(raw)


def teaching_kernel(action, rate=.25):
    kernel = np.eye(4)
    if action == 0:
        return kernel
    if action not in (1, 2):
        raise ValueError('unknown terminal action')
    component = action - 1
    for index, state in enumerate(STATES):
        if state[component] == 0:
            target = state.copy(); target[component] = 1
            match = int(np.flatnonzero(np.all(STATES == target, axis=1))[0])
            kernel[index, index] = 1 - rate
            kernel[index, match] = rate
    return kernel


def forgetting(days):
    retention = [math.exp(-.02 * days), math.exp(-.01 * days)]
    kernel = np.zeros((4, 4))
    for i, state in enumerate(STATES):
        known = state * retention
        kernel[i] = [(1-known[0])*(1-known[1]), (1-known[0])*known[1], known[0]*(1-known[1]), known[0]*known[1]]
    return kernel


def action_values(beliefs, goal, delay, cost, budget, rates=(.25, .25)):
    reward = FEATURES @ np.asarray(goal)
    reward = forgetting(delay) @ reward
    actions = [0] if budget == 0 else [0, 1, 2]
    coefficients = np.column_stack([teaching_kernel(a, rates[a-1] if a else .25) @ reward for a in actions])
    return np.asarray(beliefs) @ coefficients - np.array([0 if a == 0 else cost for a in actions]), actions


def decision_metrics(reference, decoded, weights):
    maximum = mean = value_error = 0.
    changes = 0
    contexts = 0
    worst = None
    for goal, delay, cost, budget in itertools.product(GOALS, [0, 7, 30], [0., .005, .04], [0, 1]):
        true, actions = action_values(reference, goal, delay, cost, budget)
        proposed, _ = action_values(decoded, goal, delay, cost, budget)
        choices = np.argmax(proposed, axis=1)
        regret = true.max(axis=1) - true[np.arange(len(true)), choices]
        regret = np.maximum(regret, 0)
        local = float(regret.max())
        if local > maximum:
            i = int(np.argmax(regret))
            worst = {'caseIndex': i, 'goalWeights': goal, 'delayDays': delay, 'lessonCost': cost,
                     'timeBudgetLessons': budget, 'referenceAction': actions[int(np.argmax(true[i]))],
                     'encodedAction': actions[int(choices[i])], 'regret': local}
        maximum = max(maximum, local)
        mean += float(weights @ regret)
        value_error = max(value_error, float(np.max(np.abs(proposed-true))))
        changes += int(np.sum(regret > 1e-12))
        contexts += 1
    return {'contextCount': contexts, 'maximumRegret': maximum,
            'probabilityWeightedMeanRegret': mean / contexts,
            'nonoptimalCaseContextDecisions': changes, 'maximumActionValueError': value_error,
            'worstCase': worst, 'evaluationUsesReferenceBeliefForBothActions': True}


def calibration_metrics(predictions, truth, weights):
    """Expected calibration on enumerated histories, not empirical people.

    Bin reliability averages the true supplied-model event probability, not
    fabricated response samples. Calibration does not imply per-history fidelity.
    """
    predictions, truth, weights = map(np.asarray, (predictions, truth, weights))
    queries = []
    for item in range(predictions.shape[1]):
        indices = np.minimum((predictions[:, item]*10).astype(int), 9)
        bins, expected_gap = [], 0.
        for index in range(10):
            chosen = indices == index
            mass = float(weights[chosen].sum())
            if mass == 0:
                continue
            forecast = float(weights[chosen] @ predictions[chosen, item] / mass)
            event = float(weights[chosen] @ truth[chosen, item] / mass)
            gap = abs(forecast-event)
            expected_gap += mass*gap
            bins.append({'bin': index, 'mass': mass, 'meanPrediction': forecast,
                         'trueConditionalEventProbability': event, 'absoluteGap': gap})
        queries.append({'item': item, 'probabilityWeightedAbsoluteCalibrationGap': expected_gap,
                        'reliabilityBins': bins})
    return {'binEdges': [i/10 for i in range(11)], 'queries': queries,
            'maximumQueryWeightedCalibrationGap': max(r['probabilityWeightedAbsoluteCalibrationGap'] for r in queries),
            'scope': 'Expected calibration under the supplied synthetic history distribution; no human response sample.'}


def representation_experiment(output):
    output = Path(output); output.mkdir(parents=True, exist_ok=False)
    cases, b, weights = weighted_tree(TEST_PRIORS)
    likelihood = measurement()
    exact_predictions = b @ likelihood
    encoders = fit_encoders()
    decoder_files = [Path(__file__), Path(__file__).with_name('evidence.py'), Path(__file__).with_name('__init__.py')]
    code_bytes = sum(p.stat().st_size for p in decoder_files)
    common = {'schemaVersion': 1, 'states': STATES.tolist(), 'measurement': likelihood.tolist(),
              'developmentPriors': DEV_PRIORS, 'testPriors': TEST_PRIORS,
              'goals': GOALS, 'delaysDays': [0, 7, 30], 'costs': [0, .005, .04],
              'budgets': [0, 1], 'teachingRates': [.25, .25], 'decayRatesPerDay': [.02, .01],
              'byteOrder': 'little', 'numericPrecision': 'IEEE754 float64 except uint8 comparator',
              'decoderCodeSha256': digest(Path(__file__).read_bytes()),
              'caseIdentitySha256': digest(canonical(cases)),
              'likelihoodWeighting': 'Uniform history length 0..4; uniform diagnostic choices, true conditional outcome likelihood; equal prior-block weights.'}
    # Store the actual byte streams being charged. Pretty-printing these files
    # while charging compact JSON would understate the delivered decoder input.
    (output / 'MODEL.json').write_bytes(canonical(common))
    (output / 'CASES.json').write_bytes(canonical(cases))
    common_model_bytes = (output / 'MODEL.json').stat().st_size
    case_identity_bytes = (output / 'CASES.json').stat().st_size
    common_bytes = common_model_bytes + case_identity_bytes
    results = []
    heldout = np.array([case['heldOutDiagnosticSchedule'] for case in cases])
    for encoder in encoders:
        raw, decoded, payload = encode_decode(b, encoder)
        predictions = decoded @ likelihood
        errors = np.abs(predictions - exact_predictions)
        model = canonical(encoder)
        frame = b'NREP1\0' + struct.pack('<II', len(model), len(payload)) + model + payload
        recovered = decode_frame(frame)
        assert np.max(np.abs(recovered-decoded)) < 1e-12
        (output / (encoder['name'] + '.nrep')).write_bytes(frame)
        # Complete per-run artifact cost includes case/source identity, common
        # probabilistic/action model, full decoder source, header and basis.
        total = len(frame) + common_bytes + code_bytes
        full_payload = len(b) * 3 * 8
        full_model = canonical(next(e for e in encoders if e['name'] == 'full-joint'))
        full_total = 14 + len(full_model) + full_payload + common_bytes + code_bytes
        decisions = decision_metrics(b, decoded, weights)
        gate = float(errors.max()) <= .01 and decisions['maximumRegret'] <= .005 and total < full_total
        row = {'representation': encoder['name'], 'dimensions': encoder['dimensions'],
               'maximumQueryError': float(errors.max()),
               'heldOutScheduleMaximumQueryError': float(errors[heldout].max()),
               'probabilityWeightedBrierExcess': float(weights @ np.mean((predictions-exact_predictions)**2, axis=1)),
               'calibration': calibration_metrics(predictions, exact_predictions, weights),
               'maximumPosteriorTotalVariation': float(np.max(np.sum(np.abs(decoded-b), axis=1)/2)),
               'maximumQueryErrorBeforeSimplexProjection': float(np.max(np.abs(raw @ likelihood-exact_predictions))),
               'invalidProbabilityRowsBeforeProjection': int(np.sum((raw.min(axis=1) < -1e-12) | (np.abs(raw.sum(axis=1)-1) > 1e-12))),
               'decodedRowsChangedByProjection': int(np.sum(np.max(np.abs(raw-decoded), axis=1)>1e-12)),
               'payloadBytes': len(payload), 'headerAndBasisBytes': len(frame)-len(payload),
               'payloadBytesPerCase': len(payload)/len(b),
               'commonModelBytes': common_model_bytes, 'caseIdentityBytes': case_identity_bytes,
               'commonModelAndCaseIdentityBytes': common_bytes, 'decoderSourceBytes': code_bytes,
               'sharedModelBasisAndDecoderBytesPerCase': (common_model_bytes + len(frame)-len(payload) + code_bytes)/len(b),
               'completeBytesPerCase': total/len(b),
               'completeStoredBytes': total, 'referenceCompleteStoredBytes': full_total,
               'singleCaseCompleteStoredBytes': 14 + len(model) + len(payload)//len(b) + len(canonical(common)) + len(canonical([cases[0]])) + code_bytes,
               'sha256': digest(frame), 'decisionMetrics': decisions,
               'storedFrameReconstructionVerified': True,
               'engineeringCriteriaSatisfied': gate,
               'criterionScope': 'Only this finite supplied-model grid; no production or educational threshold.'}
        results.append(row)
    exact_names = ('full-joint', 'full-joint-redundant', 'query-complete', 'pca-3')
    for row in results:
        if row['representation'] in exact_names:
            assert row['maximumQueryError'] < 1e-12
            assert row['decisionMetrics']['maximumRegret'] < 1e-12
    p, q = np.array([[.45, .05, .05, .45], [.05, .45, .45, .05]])
    assert np.allclose(p @ STATES, q @ STATES)
    wrong = np.array([posterior(TEST_PRIORS[c['prior']], c['history'])[0] for c in cases])
    _, true_shift, shift_weights = weighted_tree(TEST_PRIORS, likelihood=measurement(.2, .25))
    wrong_predictions = wrong @ likelihood
    true_predictions = true_shift @ measurement(.2, .25)
    counterexample = {'beliefA': p.tolist(), 'beliefB': q.tolist(), 'equalMarginals': (p @ STATES).tolist(),
                      'compoundSuccessA': float(p @ likelihood[:, 2]), 'compoundSuccessB': float(q @ likelihood[:, 2]),
                      'lostDirection': [1., -1., -1., 1.],
                      'orthogonalityIsConstructed': True, 'trainedModelGeometryClaim': False}
    report = {'schemaVersion': 1, 'status': 'executed', 'synthetic': True, 'humanEvidence': False,
              'productPolicyChanged': False, 'historiesPerPrior': 1555, 'testPriorCount': len(TEST_PRIORS),
              'totalTestHistories': len(cases), 'heldOutScheduleHistories': int(heldout.sum()),
              'developmentHistoriesPerPrior': len(histories(4, (0, 1))),
              'developmentAndTestPriorsDisjoint': True, 'compoundSchedulesAbsentFromDevelopment': True,
              'criteriaFixedBeforeRun': {'maximumQueryError': .01, 'maximumRegret': .005, 'completeBytesLessThanReference': True,
                  'exactControlTolerance': 1e-12, 'source': 'docs/research-integration/LLM_GEOMETRY_RESEARCH.md section 4'},
              'reference': {'name': 'full-joint', 'independentCoordinates': 3, 'payloadBytesPerCase': 24,
                  'redundantComparator': 'full-joint-redundant', 'redundantPayloadBytesPerCase': 32,
                  'reason': 'Four probabilities have three free coordinates; compression must beat the minimal float64 baseline.'},
              'results': results, 'counterexample': counterexample,
              'measurementMisspecification': {'trueGuess': .2, 'trueLapse': .25, 'assumedGuess': .1, 'assumedLapse': .1,
                   'maximumPredictionErrorEvenWithFullJointState': float(np.max(np.abs(wrong_predictions-true_predictions))),
                   'weightedBrierExcess': float(shift_weights @ np.mean((wrong_predictions-true_predictions)**2, axis=1)),
                   'interpretation': 'A complete posterior under the wrong likelihood does not recover the true conditional predictions.'},
              'costBoundary': 'All stored case IDs, common model, basis, headers, payload and complete decoder module source are counted at 1 and 6220 cases. Python/NumPy runtime is shared external infrastructure, versions recorded separately; no claim of smaller total runtime installation.',
              'limitation': 'No transformer trained, activation measured, Arabic linguistic analysis validated or human teaching effect estimated. PCA/random/query fits and uncertainty are conditional on this four-state process.'}
    write_json(output / 'RESULTS.json', report)
    inference_names = {'full-joint', 'full-joint-redundant', 'marginals', 'one-compound-score', 'query-complete', 'joint-uint8'}
    shared = {key: report[key] for key in ('schemaVersion', 'status', 'synthetic', 'humanEvidence', 'productPolicyChanged',
              'historiesPerPrior', 'totalTestHistories', 'reference', 'criteriaFixedBeforeRun', 'costBoundary')}
    write_json(output / 'INFERENCE.json', {**shared, 'experiment': 'identical-history-inference',
        'scope': 'Compare inferred predictions and selected actions on the same enumerated histories. No policy-induced history changes.',
        'results': [row for row in results if row['representation'] in inference_names],
        'measurementMisspecification': report['measurementMisspecification']})
    write_json(output / 'GEOMETRY.json', {**shared, 'experiment': 'finite-belief-projection',
        'scope': 'Constructed four-state belief geometry; same histories and queries as INFERENCE.json, not independent data or a neural mechanism replication.',
        'results': [row for row in results if row['representation'] not in inference_names or row['representation'] in exact_names],
        'counterexample': counterexample, 'developmentAndTestPriorsDisjoint': True,
        'compoundSchedulesAbsentFromDevelopment': True, 'transformerExperimentPerformed': False,
        'remaining': 'Frozen permitted neural model, training/evaluation scope and budget, controlled activation interventions and held-out comparisons.'})
    return report


def terminal_policy(belief, goal, delay, cost, budget, kind='greedy'):
    values, actions = action_values([belief], goal, delay, cost, budget)
    if len(actions) == 1:
        return {'kind': 'terminal', 'action': 0}
    if kind == 'weakest-marginal':
        proposed = 1 if float(belief @ STATES[:, 0]) <= float(belief @ STATES[:, 1]) else 2
    elif kind == 'fixed-root':
        proposed = 1
    else:
        proposed = int(np.argmax(values[0]))
    if values[0, proposed] < values[0, 0]:
        proposed = 0
    return {'kind': 'terminal', 'action': proposed}


def plan_value(belief, plan, goal, delay, lesson_cost, probe_cost, rates=(.25, .25)):
    if plan['kind'] == 'terminal':
        values, _ = action_values([belief], goal, delay, lesson_cost, 1, rates)
        return float(values[0, plan['action']])
    likelihood = measurement()
    item = plan['item']
    value = -probe_cost
    for outcome in (0, 1):
        updated, mass = posterior(belief, [(item, outcome)], likelihood)
        value += mass * plan_value(updated, plan['then'][outcome], goal, delay, lesson_cost, probe_cost, rates)
    return value


def choose_plan(belief, goal, delay, lesson_cost, probe_cost, budget):
    plans = [terminal_policy(belief, goal, delay, lesson_cost, budget)]
    if budget >= 2:
        for item in (0, 1, 2):
            children = [terminal_policy(posterior(belief, [(item, outcome)])[0], goal, delay, lesson_cost, 1) for outcome in (0, 1)]
            plans.append({'kind': 'probe', 'item': item, 'then': children})
    values = [plan_value(belief, plan, goal, delay, lesson_cost, probe_cost) for plan in plans]
    return plans[int(np.argmax(values))]


def planning_experiment(output):
    output = Path(output); output.mkdir(parents=True, exist_ok=False)
    cases, beliefs, weights = weighted_tree(TEST_PRIORS, max_length=2)
    rows = []
    for goal, delay, lesson_cost, probe_cost, budget in itertools.product(GOALS[:3], [0, 30], [.005, .04], [.005, .05], [0, 1, 2]):
        for i, belief in enumerate(beliefs):
            policies = {'bounded-two-stage': choose_plan(belief, goal, delay, lesson_cost, probe_cost, budget)}
            for name in ('greedy', 'weakest-marginal', 'fixed-root'):
                policies[name] = terminal_policy(belief, goal, delay, lesson_cost, budget, name)
            for world, rates in [('supplied-kernel', (.25, .25)), ('wrong-teaching-effects', (.02, .45))]:
                values = {name: plan_value(belief, plan, goal, delay, lesson_cost, probe_cost, rates) for name, plan in policies.items()}
                if world == 'supplied-kernel':
                    assert values['bounded-two-stage'] + 1e-12 >= values['greedy']
                rows.append({'caseIndex': i, 'goal': goal, 'delayDays': delay, 'lessonCost': lesson_cost,
                             'probeCost': probe_cost, 'opportunityBudget': budget, 'world': world,
                             'historyWeight': float(weights[i]), 'values': values,
                             'selectedPlan': policies['bounded-two-stage']})
    summary = []
    for world in ('supplied-kernel', 'wrong-teaching-effects'):
        block = [r for r in rows if r['world'] == world]
        normalization = sum(r['historyWeight'] for r in block)
        for policy in ('bounded-two-stage', 'greedy', 'weakest-marginal', 'fixed-root'):
            summary.append({'world': world, 'policy': policy,
                'weightedMeanUtility': sum(r['historyWeight']*r['values'][policy] for r in block)/normalization,
                'weightedMeanDifferenceFromGreedy': sum(r['historyWeight']*(r['values'][policy]-r['values']['greedy']) for r in block)/normalization,
                'worstDifferenceFromGreedy': min(r['values'][policy]-r['values']['greedy'] for r in block),
                'casesWorseThanGreedy': sum(r['values'][policy] < r['values']['greedy']-1e-12 for r in block)})
    report = {'schemaVersion': 1, 'status': 'executed', 'synthetic': True, 'humanEvidence': False,
              'productPolicyChanged': False, 'worldCaseContexts': len(rows), 'referenceHistories': len(cases),
              'summary': summary, 'equalOpportunityBudgets': True,
              'feasibleSequences': 'All policies share a maximum of one terminal lesson per decision window. Stop or one lesson is feasible; with budget two, a diagnostic may precede that one lesson. Two successive lessons are outside this declared action space; this is not general curriculum optimization.',
              'probeTimeConsumesOneOpportunity': True, 'helpTimeConsumesOneOpportunity': True,
              'zeroBudgetOnlyNoAction': True, 'outcomeEnumeration': 'Exact two-response branches; no Monte Carlo learner sample or invented confidence interval.',
              'assumedTeachingRates': [.25, .25], 'challengedTrueTeachingRates': [.02, .45],
              'criteria': {'modelSanity': 'Bounded two-stage policy includes greedy as an option and must weakly dominate it under its own supplied kernel.',
                  'comparison': 'Report magnitude, worst cases and all unfavorable cases under changed effects with policies fixed.',
                  'productAdoption': 'No adoption criterion can be satisfied by synthetic planning utility; reviewed outcomes and an independently justified human comparison remain necessary.'},
              'limitation': 'Planning is a separate supplied-kernel calculation; its histories and effects are synthetic. Optimality relative to a known finite model is not superiority for people or justification to change product policy.'}
    import gzip
    with (output / 'CASES.jsonl.gz').open('wb') as stream:
        stream.write(gzip.compress(b'\n'.join(canonical(r) for r in rows)+b'\n', mtime=0))
    write_json(output / 'REFERENCE_HISTORIES.json', cases)
    write_json(output / 'RESULTS.json', report)
    return report
