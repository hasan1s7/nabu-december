"""Mathematical controls, corruption checks and anti-fabrication study boundaries."""
from copy import deepcopy
import json
from pathlib import Path
import struct

import numpy as np
import pytest

from research.milestones31_40.evidence import canonical, digest, language_registry
from research.milestones31_40.finite import (STATES, action_values, choose_plan, decode_frame,
    encode_decode, fit_encoders, histories, marginal_decode, measurement, plan_value,
    posterior, query_decode, quantize, weighted_tree, TEST_PRIORS)
from research.milestones31_40.natural import (read_corpus, fold_for, original_bytes, tokens_for,
                                             tokens_to_original, wrap, recover)
from research.milestones31_40.review_study import (review_packet, inspect_review, protocol,
                                                   local_preregistration, analyze_study, participant_assignments)


def item():
    return {'itemId': 'fixture-item', 'sourceId': 'fixture-source', 'sourceRevision': '1',
            'language': 'en', 'variety': 'explicit synthetic fixture; not a language-quality assertion',
            'sourceText': 'The same word, then the same word.', 'modality': 'form-recall',
            'prompt': 'Supply the missing fixture word.', 'rubric': {'method': 'exact-with-abstention',
                'acceptableAnswers': ['word'], 'scoringLimits': 'One authored literal; unlisted variants abstain.',
                'rubricVersion': 'fixture-1', 'unknownAnswerAction': 'abstain-and-request-review'}}


def supplied_review(packet):
    return {'contentSha256': packet['contentSha256'], 'language': 'en', 'variety': packet['content']['variety'],
            'modality': 'form-recall', 'reviewer': {'reviewerId': 'SYNTHETIC-NOT-A-PERSON',
                'qualificationSummary': 'Fixture only; no qualifications asserted.', 'qualificationEvidenceRef': 'fixture://not-real',
                'scopeOfExpertise': 'Schema validation only.'}, 'decision': 'accept-with-limits',
            'reviewedAt': '2026-11-21T00:00:00+00:00', 'limits': 'Not an actual review.',
            'independentVerificationEvidenceRef': 'fixture://unverified'}


def row(identity, arm, score, **changes):
    return {'participantId': identity, 'arm': arm, 'baselineStratum': 'fixture', 'consented': True,
            'protocolSha256': digest(canonical(protocol())), 'meaningRecallScore': score,
            'elapsedHours': 48 if score is not None else None,
            'assistanceDuringOutcome': False, 'outsidePracticeMinutes': None, **changes}


def test_history_count_and_generative_weights_are_exactly_the_prespecified_tree():
    assert len(histories()) == 1555
    cases, beliefs, weights = weighted_tree(TEST_PRIORS)
    assert len(cases) == 6220
    assert np.allclose(beliefs.sum(axis=1), 1)
    assert abs(weights.sum()-1) < 1e-12
    for name in TEST_PRIORS:
        assert sum(c['prior'] == name for c in cases) == 1555


def test_conjunctive_failure_induces_dependence_that_marginals_lose():
    belief, probability = posterior([.25]*4, [(2, 0)], measurement(0, 0))
    assert probability == .75
    assert np.allclose(belief, [1/3, 1/3, 1/3, 0])
    marginal = belief @ STATES
    assert np.allclose(marginal, [1/3, 1/3])
    assert marginal_decode([marginal])[0, 3] == pytest.approx(1/9)


def test_one_prediction_is_not_enough_for_different_source_component_actions():
    beliefs = np.array([[0, .8, .1, .1], [0, .1, .8, .1]])
    assert beliefs[0, 3] == beliefs[1, 3]
    values, actions = action_values(beliefs, [0, 0, 1], 0, .005, 1)
    assert [actions[i] for i in np.argmax(values, axis=1)] == [1, 2]


def test_query_complete_inverse_and_all_stored_frame_decoders():
    beliefs = np.random.default_rng(3).dirichlet([.5]*4, size=40)
    for encoder in fit_encoders():
        raw, expected, payload = encode_decode(beliefs, encoder)
        model = canonical(encoder)
        frame = b'NREP1\0' + struct.pack('<II', len(model), len(payload)) + model + payload
        actual = decode_frame(frame)
        assert np.allclose(actual, expected, atol=1e-12)
        assert np.all(actual >= 0) and np.allclose(actual.sum(axis=1), 1)
        if encoder['name'] in ('full-joint', 'full-joint-redundant', 'query-complete', 'pca-3'):
            assert np.max(np.abs(actual-beliefs)) < 1e-12
    assert np.allclose(query_decode([[.3, .4, .2]]), [[.5, .2, .1, .2]])


def test_full_belief_reference_counts_only_three_independent_coefficients():
    belief = np.array([[.1, .2, .3, .4]])
    controls = {e['name']: e for e in fit_encoders()}
    assert len(encode_decode(belief, controls['full-joint'])[2]) == 24
    assert len(encode_decode(belief, controls['full-joint-redundant'])[2]) == 32


def test_calibration_does_not_replace_identical_history_prediction_error():
    from research.milestones31_40.finite import calibration_metrics
    predictions, truth, weights = np.array([[.5], [.5]]), np.array([[.2], [.8]]), np.array([.5, .5])
    metrics = calibration_metrics(predictions, truth, weights)
    assert metrics['maximumQueryWeightedCalibrationGap'] == 0
    assert np.max(np.abs(predictions-truth)) > .29


def test_study_policy_is_bound_to_actual_source_without_claiming_delivery():
    from research.milestones31_40.evidence import ROOT
    plan = protocol()
    comparison = plan['comparisonPolicy']
    assert comparison['fixed-policy']['policyArgument'] == 'v1'
    assert comparison['decision-sensitive-policy']['policyArgument'] == 'v2'
    for path, sha in comparison['sourceSha256'].items():
        assert sha == digest((ROOT/path).read_bytes())
    assert comparison['studyDeliveryInstalledAndAccepted'] is False
    assert comparison['priorityIsMeasuredLearningEffect'] is False


@pytest.mark.parametrize('blob', [b'', b'NREP1\0', b'NREP1\0'+struct.pack('<II', 999999999, 0), b'wrong header'])
def test_corrupt_representation_frame_is_rejected(blob):
    with pytest.raises(ValueError):
        decode_frame(blob)


def test_quantized_mass_is_conserved_even_at_simplex_vertices():
    beliefs = np.vstack([np.eye(4), np.full((1, 4), .25)])
    result = quantize(beliefs)
    assert np.all(result.sum(axis=1) == 255)
    assert np.array_equal(result[:4], np.eye(4, dtype='u1')*255)


@pytest.mark.parametrize('goal', [[1, 0, 0], [0, 1, 0], [0, 0, 1]])
def test_zero_budget_does_not_become_feasible_through_compression_or_planning(goal):
    belief = np.array([.25]*4)
    assert choose_plan(belief, goal, 7, .005, .005, 0) == {'kind': 'terminal', 'action': 0}
    for encoder in fit_encoders():
        _, b, _ = encode_decode([belief], encoder)
        _, actions = action_values(b, goal, 7, .005, 0)
        assert actions == [0]


def test_two_stage_plan_includes_greedy_as_a_valid_model_control():
    belief = np.array([.4, .2, .2, .2])
    for goal in ([0, 0, 1], [1, 0, 0]):
        plan = choose_plan(belief, goal, 0, .005, .005, 2)
        value = plan_value(belief, plan, goal, 0, .005, .005)
        direct, _ = action_values([belief], goal, 0, .005, 1)
        assert value >= direct.max()-1e-12


def test_natural_source_is_pinned_and_documents_never_cross_folds():
    rows = read_corpus()
    assert len(rows) == 1000
    assert len({r['documentId'] for r in rows}) == 397
    assigned = {r['sourceId']: fold_for(r['documentId']) for r in rows}
    assert set(assigned.values()) == set(range(10))
    for fold in range(10):
        train = {r['documentId'] for r in rows if assigned[r['sourceId']] != fold}
        test = {r['documentId'] for r in rows if assigned[r['sourceId']] == fold}
        assert train.isdisjoint(test)


def test_natural_text_adapter_preserves_marks_spaces_repeated_terms_and_emoji():
    rows = [{'text': '  كَتَبَ كَتَبَ\t🙂  '}, {'text': 'A\u00a0B عربي.'}]
    target = original_bytes(rows)
    assert tokens_to_original(tokens_for(rows)) == target
    header = {'method': 'utf8', 'targetBytes': len(target), 'targetSha256': digest(target)}
    artifact = wrap(header, target)
    assert recover(artifact) == target
    with pytest.raises(ValueError, match='differs'):
        recover(artifact[:-1]+b'x')


def test_all_registry_languages_have_review_availability_without_qualified_claims():
    codes = [r['code'] for r in language_registry()]
    assert len(codes) == 12
    for code in codes:
        content = {**item(), 'language': code}
        packet = review_packet(content, codes)
        assert not packet['qualifiedReviewerVerified']
        assert not packet['productScoringAuthorized']
        assert packet['reviewStatus'] == 'unreviewed'


def test_structural_review_validation_never_grants_qualification_or_scoring():
    packet = review_packet(item(), ['en'])
    receipt = inspect_review(packet, supplied_review(packet), ['en'])
    assert receipt['recordStatus'] == 'structurally-complete-unverified-review'
    assert receipt['qualifiedReviewerVerified'] is False
    assert receipt['productScoringAuthorized'] is False
    assert receipt['humanLearningEvidence'] is False


@pytest.mark.parametrize('field,new', [('sourceText', 'changed'), ('sourceRevision', '2'), ('language', 'fr'), ('variety', 'another variety')])
def test_source_and_scope_changes_require_a_new_review(field, new):
    packet = review_packet(item(), ['en', 'fr'])
    review = supplied_review(packet)
    changed = deepcopy(packet)
    changed['content'][field] = new
    with pytest.raises(ValueError):
        inspect_review(changed, review, ['en', 'fr'])


def test_rubric_answer_change_and_modality_mismatch_do_not_inherit_review():
    packet = review_packet(item(), ['en'])
    review = supplied_review(packet)
    review['modality'] = 'speaking'
    with pytest.raises(ValueError, match='modality'):
        inspect_review(packet, review, ['en'])
    review = supplied_review(packet)
    changed = deepcopy(packet)
    changed['content']['rubric']['acceptableAnswers'] = ['another word']
    with pytest.raises(ValueError, match='content changed'):
        inspect_review(changed, review, ['en'])


def test_undefined_variety_can_be_queued_but_cannot_complete_review():
    packet = review_packet({**item(), 'variety': None}, ['en'])
    assert packet['pendingScopeFields'] == ['variety']
    with pytest.raises(ValueError, match='source variety'):
        inspect_review(packet, supplied_review(packet), ['en'])


def test_empty_human_results_and_local_commitment_are_not_a_registered_study():
    plan = protocol()
    local = local_preregistration(plan)
    assert local['humanParticipantsAtCommitment'] == 0
    assert local['publicRegistrationId'] is None
    assert local['enrollmentAuthorized'] is False
    result = analyze_study([], plan, provenance='human-supplied-unverified')
    assert result['status'] == 'no-participants-no-human-results'
    assert result['primaryITTContrast'] is None and result['primaryITTContrastBounds'] is None
    assert result['humanLearningClaim'] is False


def test_missing_followup_retains_randomized_denominator_and_bounds():
    rows = [row('c1', 'fixed-policy', .2), row('c2', 'fixed-policy', None),
            row('t1', 'decision-sensitive-policy', .8), row('t2', 'decision-sensitive-policy', None)]
    result = analyze_study(rows, protocol(), bootstrap_replicates=50)
    assert np.allclose(result['primaryITTContrastBounds'], [-.2, .8])
    assert result['primaryITTContrast'] is None
    assert result['observedCaseContrast'] == pytest.approx(.6)
    assert result['arms']['fixed-policy']['randomized'] == 2
    assert len(result['missingnessSensitivity']) == 25
    assert result['humanLearningClaim'] is False


def test_assisted_and_late_successes_remain_separate_from_primary_unaided_outcomes():
    rows = [row('c1', 'fixed-policy', .3), row('c2', 'fixed-policy', 1, elapsedHours=60),
            row('t1', 'decision-sensitive-policy', 1, assistanceDuringOutcome=True),
            row('t2', 'decision-sensitive-policy', .4, outsidePracticeMinutes=90)]
    result = analyze_study(rows, protocol(), bootstrap_replicates=50)
    assert result['arms']['fixed-policy']['missingReasons']['outside-primary-window'] == 1
    assert result['arms']['decision-sensitive-policy']['missingReasons']['assisted-outcome'] == 1
    assert result['arms']['decision-sensitive-policy']['observedMean'] == .4
    assert result['outsidePracticeAdjustedAway'] is False


@pytest.mark.parametrize('changes', [{'meaningRecallScore': float('nan')}, {'meaningRecallScore': 1.1},
    {'consented': False}, {'protocolSha256': '0'*64}, {'assistanceDuringOutcome': None}, {'outsidePracticeMinutes': -1}])
def test_invalid_study_records_are_rejected_instead_of_manufacturing_results(changes):
    with pytest.raises(ValueError):
        analyze_study([row('x', 'fixed-policy', .5, **changes)], protocol())


def test_duplicate_people_cannot_inflate_evidence_and_allocation_is_reproducible():
    with pytest.raises(ValueError, match='duplicate participant'):
        analyze_study([row('x', 'fixed-policy', .5)]*2, protocol())
    groups = {'lower': ['p1', 'p2', 'p3', 'p4'], 'higher': ['p5', 'p6']}
    assigned = participant_assignments(groups, 12)
    assert assigned == participant_assignments(groups, 12)
    assert len(assigned) == 6
    for stratum in groups:
        selected = [r for r in assigned if r['baselineStratum'] == stratum]
        assert sum(r['arm'] == 'fixed-policy' for r in selected) == len(selected)//2
