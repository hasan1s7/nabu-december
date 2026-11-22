"""Source-bound review packets and a precollection study analysis contract.

These offline tools validate evidence structure. They cannot verify a person's
qualifications or consent, authorize product scoring, recruit participants, or
turn a synthetic run into a human result.
"""
from __future__ import annotations
from datetime import datetime, timezone
import hashlib
import math
import random
import re
import statistics

from .evidence import ROOT, canonical, digest

HEX64 = re.compile(r'^[a-f0-9]{64}$')
MODALITIES = {'reading', 'meaning-recall', 'recognition', 'form-recall', 'written-production', 'listening', 'speaking'}


def required_text(value, field):
    if not isinstance(value, str) or not value.strip() or len(value) > 4000:
        raise ValueError(field + ' must be nonempty bounded text')
    return value


def sha_value(value, field):
    if not isinstance(value, str) or not HEX64.fullmatch(value):
        raise ValueError(field + ' must be a SHA-256 digest')
    return value


def review_packet(item, registered_languages):
    """Copy explicit authored content into a reviewable packet, always unreviewed."""
    if item.get('language') not in registered_languages:
        raise ValueError('language is absent from the actual registry')
    required_text(item.get('itemId'), 'itemId')
    required_text(item.get('sourceId'), 'sourceId')
    required_text(item.get('sourceRevision'), 'sourceRevision')
    if item.get('variety') is not None:
        required_text(item.get('variety'), 'variety')
    required_text(item.get('sourceText'), 'sourceText')
    required_text(item.get('prompt'), 'prompt')
    if item.get('modality') not in MODALITIES:
        raise ValueError('unsupported assessment modality')
    rubric = item.get('rubric')
    if not isinstance(rubric, dict):
        raise ValueError('explicit rubric required')
    if rubric.get('method') not in ('choice', 'exact-with-abstention', 'human-rated'):
        raise ValueError('supported bounded rubric required')
    answers = rubric.get('acceptableAnswers')
    if not isinstance(answers, list) or not answers or len(answers) > 100:
        raise ValueError('nonempty bounded acceptable-answer list required')
    for answer in answers:
        required_text(answer, 'acceptable answer')
    required_text(rubric.get('scoringLimits'), 'scoringLimits')
    required_text(rubric.get('rubricVersion'), 'rubricVersion')
    if rubric.get('unknownAnswerAction') != 'abstain-and-request-review':
        raise ValueError('unlisted variants must abstain rather than become wrong automatically')
    # The binding includes language/variety, the exact source, task and rubric.
    content = {key: item[key] for key in ('itemId', 'sourceId', 'sourceRevision', 'sourceText',
               'language', 'variety', 'modality', 'prompt', 'rubric')}
    return {'schemaVersion': 1, 'content': content, 'contentSha256': digest(canonical(content)),
            'sourceTextSha256': digest(content['sourceText'].encode('utf-8')),
            'reviewStatus': 'unreviewed', 'pendingScopeFields': ['variety'] if content['variety'] is None else [],
            'qualifiedReviewerVerified': False,
            'productScoringAuthorized': False, 'humanLearningEvidence': False}


def inspect_review(packet, review, registered_languages):
    """Validate a supplied review, but never treat an assertion as verified authority."""
    rebuilt = review_packet(packet['content'], registered_languages)
    if rebuilt['contentSha256'] != packet.get('contentSha256'):
        raise ValueError('packet content changed without a new review binding')
    if rebuilt['sourceTextSha256'] != packet.get('sourceTextSha256'):
        raise ValueError('packet source hash is inconsistent')
    required_text(packet['content']['variety'], 'an explicit source variety before review completion')
    if sha_value(review.get('contentSha256'), 'contentSha256') != rebuilt['contentSha256']:
        raise ValueError('review belongs to another source/task/rubric revision')
    if review.get('language') != packet['content']['language'] or review.get('variety') != packet['content']['variety']:
        raise ValueError('review language or variety does not match the content')
    if review.get('modality') != packet['content']['modality']:
        raise ValueError('a review cannot silently cover another modality')
    reviewer = review.get('reviewer')
    if not isinstance(reviewer, dict):
        raise ValueError('named or privately resolvable reviewer record required')
    for key in ('reviewerId', 'qualificationSummary', 'qualificationEvidenceRef', 'scopeOfExpertise'):
        required_text(reviewer.get(key), key)
    if review.get('decision') not in ('accept-with-limits', 'revise', 'reject'):
        raise ValueError('explicit review decision required')
    for key in ('reviewedAt', 'limits', 'independentVerificationEvidenceRef'):
        required_text(review.get(key), key)
    try:
        stamp = datetime.fromisoformat(review['reviewedAt'].replace('Z', '+00:00'))
    except ValueError as exc:
        raise ValueError('reviewedAt must be an ISO timestamp') from exc
    if stamp.tzinfo is None:
        raise ValueError('reviewedAt must include a timezone')
    return {'schemaVersion': 1, 'recordStatus': 'structurally-complete-unverified-review',
            'declaredDecision': review['decision'], 'contentSha256': rebuilt['contentSha256'],
            'reviewRecordSha256': digest(canonical(review)),
            'qualifiedReviewerVerified': False, 'productScoringAuthorized': False,
            'humanLearningEvidence': False,
            'remainingRequirement': 'An authorized maintainer must independently verify reviewer identity, relevant qualifications, evidence and scope before a separately audited product-content approval. This offline record changes no product score or catalogue.'}


def blank_review(packet):
    return {'schemaVersion': 1, 'contentSha256': packet['contentSha256'],
            'language': packet['content']['language'], 'variety': packet['content']['variety'],
            'modality': packet['content']['modality'], 'reviewer': {'reviewerId': None,
                'qualificationSummary': None, 'qualificationEvidenceRef': None, 'scopeOfExpertise': None},
            'reviewedAt': None, 'decision': None, 'limits': None,
            'independentVerificationEvidenceRef': None, 'status': 'not-reviewed'}


def protocol():
    """Preserve the existing November 19 design; expose its launch dependencies."""
    policy_paths = ('public/nabu-research-planner.js', 'public/nabu-decision-analysis.js')
    return {'schemaVersion': 1, 'protocolId': 'nabu-delayed-meaning-recall-feasibility-v1',
            'status': 'precollection-protocol-awaiting-external-registration-and-launch-approval',
            'humanParticipants': 0, 'publicRegistrationId': None,
            'designOrigin': 'research/arabic_mdl/original/When_Prediction_Is_Not_Enough_2026-11-19.txt section 12',
            'estimand': 'Effect of randomized assignment to an optional offer policy on mean later unaided meaning recall among all eligible consenting randomized adults; uptake and time allocation are part of assignment effects.',
            'languageAndVariety': 'Select one explicitly reviewed language/variety and source-bound item family before registration. No cross-language pooling or substitution.',
            'unitOfRandomization': 'participant',
            'arms': ['fixed-policy', 'decision-sensitive-policy'],
            'comparisonPolicy': {
                'implementation': 'public/nabu-research-planner.js:planInterventions',
                'versionLabel': 'graph-belief-planner-v1',
                'sourceSha256': {path: digest((ROOT/path).read_bytes()) for path in policy_paths},
                'fixed-policy': {'policyArgument': 'v1', 'ordering': 'Frozen ordinal candidate order; the same eligibility, authority, positive-priority and time checks apply.'},
                'decision-sensitive-policy': {'policyArgument': 'v2', 'ordering': 'Current authored priority: bundle + goal + uncertainty - .005*durationSeconds - .10*unsolicited - 2*unsupportedRisk; stable candidate ID breaks ties.'},
                'commonCandidatePool': 'Identical reviewed candidate inventory and numerical feature definitions in both arms, frozen and hashed before enrollment. Version any goal/context updates; no test-outcome tuning or duplicate counting of bundle terms.',
                'commonPermissionCaps': {'unsolicitedEnabled': 'Only after explicit participant opt-in', 'maxSecondsPerSession': 120, 'maxPerSession': 3},
                'deliveryOpportunity': 'At an eligible natural reading boundary only; requested help remains available at any time. Count and time caps are session totals, with all offers optional and cancellation immediate.',
                'noIntervention': 'Always available; preserve ordinary reading, skip and continue.',
                'priorityIsMeasuredLearningEffect': False,
                'studyDeliveryInstalledAndAccepted': False},
            'allocation': '1:1 blocked randomization within prespecified baseline strata; concealed seeded allocation stored privately by an independent operator',
            'requestedHelpAvailableInEveryArm': True, 'skipAndContinueAvailableInEveryArm': True,
            'wallClockSeconds': 720, 'maximumOptionalOfferSeconds': 120,
            'interventionTimeDeductedFromWallClock': True,
            'primaryOutcome': {'name': 'unaided-meaning-recall', 'scale': [0, 1],
                'targetHours': 48, 'primaryWindowHours': [42, 54],
                'newContextsAndHeldOutForms': True, 'blindScoringRequired': True,
                'rubricsFrozenBeforeEnrollment': True,
                'perParticipantAggregation': 'Mean of the same frozen item set; incomplete items make the primary participant score missing, without changing its randomized denominator.'},
            'secondaryOutcomes': ['recognition', 'form-recall', 'written-production', 'source-comprehension', 'actual-media-exposure-seconds', 'offer-burden-seconds', 'requested-help-count', 'outside-practice-minutes', 'late-unaided-meaning-recall'],
            'samplePlan': {'kind': 'feasibility', 'maximumRandomizedParticipants': 60,
                'allocationPerArm': 30, 'powerClaim': None,
                'rationale': 'Fixed feasibility cohort to estimate follow-up, delivery reliability and outcome dispersion; not a powered superiority study. A later efficacy trial needs a justified sample size before registration.'},
            'analysis': {'primary': 'Randomized-arm means and difference when fully observed; otherwise report bounded ITT identification intervals on [0,1] without imputing missing outcomes as failure or claiming point identification.',
                'secondary': 'Observed-case contrast and participant-level bootstrap interval, explicitly conditional on observed outcomes; not an unconditional causal estimate under selective missingness.',
                'missingnessSensitivityDelta': [-0.25, -0.10, 0, 0.10, 0.25],
                'outsidePractice': 'Retain in the primary randomized denominator. Report by arm and as descriptive strata; do not adjust away a possible treatment mediator in the primary contrast.',
                'lateOrAssisted': 'Not primary unaided outcomes. Preserve separately rather than silently recoding as success, failure or on-time data.',
                'multiplicity': 'One primary capability/window. Secondary contrasts exploratory; no favorable outcome switching.',
                'bootstrapSeed': 20261121, 'bootstrapReplicates': 2000},
            'stopRules': ['privacy or consent incident', 'wrong source/account attachment', 'assistance-label failure', 'inaccessible core flow', 'broken or changed scoring rubric', 'continued unsolicited offers after opt-out'],
            'progressionRules': {'minimumFollowupFraction': 0.80, 'maximumProtocolViolationFraction': 0.05,
                'minimumUsefulDifferenceForFutureTrial': 0.05,
                'rule': 'Use feasibility, variance and burden to design a later trial; no efficacy declaration from this cohort. Retain null/unfavorable outcomes. Product-policy adoption requires a separately justified, registered, adequately precise delayed-outcome trial.'},
            'launchRequirements': ['qualified source/task/rubric review for the named language/variety',
                'governance/ethics determination and consent approved by responsible humans',
                'public or independently timestamped preregistration before first randomization',
                'accepted installed delivery and working assistance/source/account boundaries',
                'named study owner, recruitment permission, private data destination and retention policy',
                'participants and blinded qualified scorers', 'prespecified baseline strata and frozen item inventory',
                'freeze candidate/feature definitions, policy source hashes and opt-in delivery logs; demonstrate both arms in an accepted installation'],
            'productPolicyChanged': False, 'humanLearningEvidence': False}


def local_preregistration(plan):
    """A content commitment is auditable, but is not public preregistration."""
    return {'schemaVersion': 1, 'protocolId': plan['protocolId'], 'protocolSha256': digest(canonical(plan)),
            'status': 'local-precollection-content-commitment', 'generatedAt': datetime.now(timezone.utc).isoformat(),
            'humanParticipantsAtCommitment': 0, 'publicRegistrationId': None,
            'externallyTimestamped': False, 'enrollmentAuthorized': False,
            'requirement': 'Publish/register this exact protocol or an explicitly versioned revision and lock reviewed materials before collecting human outcomes.'}


def participant_assignments(ids_by_stratum, seed):
    """Balanced assignments for an approved study; no participant contact."""
    if type(seed) is not int or not isinstance(ids_by_stratum, dict):
        raise ValueError('explicit seed and stratum lists required')
    randomizer = random.Random(seed)
    seen, result = set(), []
    for stratum in sorted(ids_by_stratum):
        required_text(stratum, 'stratum')
        ids = list(ids_by_stratum[stratum])
        for identity in ids:
            required_text(identity, 'pseudonymous participantId')
            if identity in seen:
                raise ValueError('duplicate participant identity')
            seen.add(identity)
        randomizer.shuffle(ids)
        for block in range(0, len(ids), 2):
            arms = ['fixed-policy', 'decision-sensitive-policy']
            randomizer.shuffle(arms)
            result.extend({'participantId': identity, 'baselineStratum': stratum, 'arm': arm}
                          for identity, arm in zip(ids[block:block + 2], arms))
    return result


def analyze_study(rows, plan, *, provenance='synthetic-fixture', bootstrap_replicates=None):
    """Participant-level missingness bounds. No actual outcomes are invented."""
    if provenance not in ('synthetic-fixture', 'human-supplied-unverified'):
        raise ValueError('explicit supported data provenance required')
    if not isinstance(rows, list):
        raise ValueError('participant rows required')
    arms = {key: [] for key in plan['arms']}
    seen = set()
    window = plan['primaryOutcome']['primaryWindowHours']
    for row in rows:
        identity = required_text(row.get('participantId'), 'participantId')
        if identity in seen:
            raise ValueError('duplicate participant rows cannot inflate the denominator')
        seen.add(identity)
        if row.get('arm') not in arms:
            raise ValueError('unknown assignment arm')
        if row.get('consented') is not True:
            raise ValueError('unconsented data cannot enter study analysis')
        if row.get('protocolSha256') != digest(canonical(plan)):
            raise ValueError('data belongs to a different protocol')
        required_text(row.get('baselineStratum'), 'baselineStratum')
        if type(row.get('assistanceDuringOutcome')) is not bool:
            raise ValueError('outcome assistance state must be explicit')
        elapsed = row.get('elapsedHours')
        score = row.get('meaningRecallScore')
        if elapsed is not None and (type(elapsed) not in (int, float) or not math.isfinite(elapsed) or elapsed < 0):
            raise ValueError('invalid follow-up elapsed hours')
        if score is not None and (type(score) not in (int, float) or not math.isfinite(score) or not 0 <= score <= 1):
            raise ValueError('outcome must be null or in [0,1]')
        outside = row.get('outsidePracticeMinutes')
        if outside is not None and (type(outside) not in (int, float) or not math.isfinite(outside) or outside < 0):
            raise ValueError('outside practice must be missing or a nonnegative duration')
        reason = ('missing-score' if score is None else 'missing-elapsed-time' if elapsed is None else
                  'assisted-outcome' if row['assistanceDuringOutcome'] else
                  'outside-primary-window' if not window[0] <= elapsed <= window[1] else None)
        arms[row['arm']].append({**row, 'outsidePracticeMinutes': outside, 'primaryScore': score if reason is None else None,
                                'primaryMissingReason': reason})
    summary = {}
    for arm, values in arms.items():
        observed = [r['primaryScore'] for r in values if r['primaryScore'] is not None]
        n, k = len(values), len(observed)
        summary[arm] = {'randomized': n, 'observedPrimary': k, 'missingPrimary': n - k,
                        'followupFraction': k / n if n else None,
                        'observedMean': statistics.mean(observed) if observed else None,
                        'ittMeanBounds': [sum(observed) / n, (sum(observed) + n - k) / n] if n else None,
                        'missingReasons': {reason: sum(r['primaryMissingReason'] == reason for r in values)
                          for reason in ('missing-score', 'missing-elapsed-time', 'assisted-outcome', 'outside-primary-window')},
                        'outsidePracticeReported': sum(r['outsidePracticeMinutes'] is not None for r in values),
                        'outsidePracticeMinutesObservedMean': statistics.mean([r['outsidePracticeMinutes'] for r in values if r['outsidePracticeMinutes'] is not None]) if any(r['outsidePracticeMinutes'] is not None for r in values) else None}
    control, treatment = plan['arms']
    a, b = summary[control], summary[treatment]
    bound = [b['ittMeanBounds'][0] - a['ittMeanBounds'][1], b['ittMeanBounds'][1] - a['ittMeanBounds'][0]] if a['randomized'] and b['randomized'] else None
    complete = a['randomized'] > 0 and b['randomized'] > 0 and a['missingPrimary'] == b['missingPrimary'] == 0
    contrast = b['observedMean'] - a['observedMean'] if a['observedMean'] is not None and b['observedMean'] is not None else None
    interval = None
    if contrast is not None:
        randomizer = random.Random(plan['analysis']['bootstrapSeed'])
        groups = {arm: [r['primaryScore'] for r in vals if r['primaryScore'] is not None] for arm, vals in arms.items()}
        reps = plan['analysis']['bootstrapReplicates'] if bootstrap_replicates is None else bootstrap_replicates
        if type(reps) is not int or not 50 <= reps <= 10000:
            raise ValueError('bootstrap replicates must be 50–10000')
        draws = sorted(statistics.mean(randomizer.choices(groups[treatment], k=len(groups[treatment]))) -
                       statistics.mean(randomizer.choices(groups[control], k=len(groups[control]))) for _ in range(reps))
        interval = [draws[int(.025 * (reps - 1))], draws[int(.975 * (reps - 1))]]
    sensitivities = []
    if contrast is not None:
        for dc in plan['analysis']['missingnessSensitivityDelta']:
            for dt in plan['analysis']['missingnessSensitivityDelta']:
                cm = min(1, max(0, a['observedMean'] + dc))
                tm = min(1, max(0, b['observedMean'] + dt))
                c = (a['observedMean'] * a['observedPrimary'] + cm * a['missingPrimary']) / a['randomized']
                t = (b['observedMean'] * b['observedPrimary'] + tm * b['missingPrimary']) / b['randomized']
                sensitivities.append({'missingMinusObservedControl': dc, 'missingMinusObservedTreatment': dt,
                                      'assumedITTContrast': t - c, 'assumptionNotObserved': True})
    return {'schemaVersion': 1, 'protocolId': plan['protocolId'], 'protocolSha256': digest(canonical(plan)),
            'status': 'no-participants-no-human-results' if not rows else 'analysis-computed',
            'dataProvenance': provenance, 'rows': len(rows), 'arms': summary,
            'primaryITTContrastBounds': bound, 'primaryITTPointIdentifiedFromCompleteFollowup': complete,
            'primaryITTContrast': contrast if complete else None,
            'observedCaseContrast': contrast, 'observedCaseBootstrap95': interval,
            'intervalMeaning': 'Participant-level resampling among observed outcomes; does not repair selective missingness or prove human provenance.',
            'missingnessSensitivity': sensitivities, 'humanEvidenceVerified': False,
            'humanLearningClaim': False, 'productPolicyChanged': False,
            'outsidePracticeAdjustedAway': False,
            'limitation': 'An input file is not evidence of consent, randomization integrity, reviewer qualification or actual human follow-up. Those records require independent verification. Synthetic fixtures only test analysis behavior.'}
