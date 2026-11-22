#!/usr/bin/env python3
"""Execute separately scoped offline milestones; never invent external acceptance.

python tools/research_milestones_phase3.py --output NEW_DIRECTORY
Uses the bundled licensed corpus, prepared Node and requirements-research.txt.
No downloads, providers, human participants, production DB or product changes.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from research.milestones31_40.evidence import (canonical, digest, execution_identity,
                                               language_registry, unchanged, write_json)
from research.milestones31_40.finite import representation_experiment, planning_experiment
from research.milestones31_40.natural import experiment as natural_experiment
from research.milestones31_40.review_study import (review_packet, blank_review, protocol,
                                                 local_preregistration, analyze_study)


def review_and_study(output):
    output.mkdir(parents=True, exist_ok=False)
    languages = language_registry()
    script = "import {analyzeSource,researchExamples} from './public/nabu-research-graph.js'; console.log(JSON.stringify(researchExamples().map(source=>({source,graph:source.text?analyzeSource({source}):null}))));"
    sources = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=ROOT, text=True))
    codes = [r['code'] for r in languages]
    if [r['source']['language'] for r in sources] != codes:
        raise AssertionError('review inventory differs from actual registry')
    packets, coverage = [], []
    for entry in sources:
        source, graph = entry['source'], entry['graph']
        count = 0
        for exercise in graph['exercises'] if graph else []:
            scoring = exercise['scoring']
            if scoring['method'] == 'none':
                continue
            item = {'itemId': exercise['id'], 'sourceId': source['id'], 'sourceRevision': str(source['revision']),
                    'sourceText': source['text'], 'language': source['language'], 'variety': source['variety'],
                    'modality': {'recognition': 'recognition', 'recall': 'form-recall', 'production': 'written-production'}[exercise['loadings'][0]['modality']],
                    'prompt': exercise['prompt'],
                    'rubric': {'method': 'choice' if scoring['method'] == 'choice' else 'exact-with-abstention',
                        'acceptableAnswers': [scoring['expected']], 'choices': scoring.get('choices'),
                        'scoringLimits': 'Existing AI-assisted authored rubric; no independent language or psychometric review. Unlisted variants abstain. Does not assess listening, pronunciation or broad competence.',
                        'rubricVersion': scoring['rubricVersion'], 'unknownAnswerAction': 'abstain-and-request-review',
                        'assessedProperty': scoring['assessedProperty'], 'sourceExerciseVersion': exercise['version'],
                        'loadings': exercise['loadings'], 'providedNodeIds': exercise['providedNodeIds'],
                        'delayMs': exercise['delayMs'], 'likelihoodAssumptions': {'guess': exercise['guess'], 'lapse': exercise['lapse'], 'kind': exercise['likelihood'], 'empiricallyValidated': False}}}
            packet = review_packet(item, codes)
            packet['originalProductReviewStatus'] = exercise['reviewStatus']
            packets.append(packet); count += 1
        coverage.append({'language': source['language'], 'declaredVariety': source['variety'],
                         'authoredSourcePresent': source['text'] is not None, 'reviewPackets': count,
                         'qualifiedReviews': 0, 'languageQualityAccepted': False, 'assessmentQualityAccepted': False,
                         'listeningQualityAccepted': False, 'speakingQualityAccepted': False,
                         'remaining': 'Qualified reviewer for the specific language, declared variety, construct, acceptable answers and scoring limits; absent source variety must be resolved in a new bound packet.'})
    write_json(output/'review/PACKETS.json', {'schemaVersion': 1, 'status': 'unreviewed', 'packets': packets})
    write_json(output/'review/REVIEW_FORMS.json', [blank_review(packet) for packet in packets])
    write_json(output/'review/COVERAGE.json', {'schemaVersion': 1, 'registrySha256': digest((ROOT/'public/nabu-core.js').read_bytes()), 'languages': coverage})
    plan = protocol()
    write_json(output/'study/PROTOCOL.json', plan)
    write_json(output/'study/LOCAL_PREREGISTRATION.json', local_preregistration(plan))
    empty = analyze_study([], plan, provenance='human-supplied-unverified')
    write_json(output/'study/HUMAN_RESULTS.json', empty)
    template = {'participantId': None, 'arm': None, 'baselineStratum': None, 'consented': False,
                'protocolSha256': digest(canonical(plan)), 'meaningRecallScore': None,
                'elapsedHours': None, 'assistanceDuringOutcome': False, 'outsidePracticeMinutes': None}
    write_json(output/'study/PARTICIPANT_ROW_TEMPLATE.json', template)
    result = {'schemaVersion': 1, 'milestone36': {'implementation': 'source/task/rubric-bound review packets and strict offline validation',
              'registeredLanguages': len(codes), 'authoredPackets': len(packets), 'qualifiedReviewers': 0,
              'qualifiedReviewAccepted': False, 'productScoringChanged': False},
              'milestone39': {'implementation': 'locally committed precollection protocol, missingness-aware analysis and seeded allocation tooling',
                  'protocolSha256': digest(canonical(plan)), 'publicPreregistration': False,
                  'humanParticipants': 0, 'studyExecuted': False, 'humanLearningEvidence': False},
              'externalDependencies': ['qualified reviewers and verified scope', 'registered protocol and responsible governance approval',
                  'consenting participants and blinded scorers', 'accepted installed study flow and private data destination'],
              'productPolicyChanged': False}
    write_json(output/'RESULTS.json', result)
    return result


def plot_reports(output, reports):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    plt.rcParams.update({'font.size': 9, 'font.family': 'DejaVu Sans', 'axes.spines.top': False, 'axes.spines.right': False})
    if 'representation' in reports:
        rows = reports['representation']['results']
        chosen = [r for r in rows if not r['representation'].startswith('random-')]
        fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.8), layout='constrained')
        for row in rows:
            color = '#207968' if row['engineeringCriteriaSatisfied'] else '#ac4b44'
            axes[0].scatter(row['completeStoredBytes']/1024, row['maximumQueryError'], c=color, s=24)
        axes[0].axhline(.01, color='#777', ls='--', lw=1)
        axes[0].set(xlabel='Complete stored artifacts (KiB; 6,220 histories)', ylabel='Maximum query error', title='Prediction fidelity and full storage cost')
        axes[1].barh([r['representation'] for r in chosen], [r['decisionMetrics']['maximumRegret'] for r in chosen], color='#376c8f')
        axes[1].axvline(.005, color='#777', ls='--', lw=1)
        axes[1].set(xlabel='Worst regret under supplied action model', title='Goal, delay, cost and budget changes')
        fig.suptitle('Synthetic finite-state representation experiment — no human or transformer evidence')
        fig.savefig(output/'representation.png', dpi=180); fig.savefig(output/'representation.pdf'); plt.close(fig)
    if 'arabic' in reports:
        rows = reports['arabic']['summary']
        fig, ax = plt.subplots(figsize=(10, 4.6), layout='constrained')
        ax.barh([r['method'] for r in rows], [r['bitsPerSourceByte'] for r in rows], color='#437d73')
        ax.axvline(8, color='#777', ls='--', lw=1)
        ax.set(xlabel='Complete stream bits / original UTF-8 byte', title='Arabic PUD: 1,000 human-translated sentences, 10 document-disjoint folds')
        fig.text(.5, -.01, 'Models, exceptions, ordering, headers and source-ID metadata included. Fixed morphology is unreviewed.', ha='center', fontsize=8)
        fig.savefig(output/'arabic-compression.png', dpi=180, bbox_inches='tight'); fig.savefig(output/'arabic-compression.pdf', bbox_inches='tight'); plt.close(fig)
    if 'planning' in reports:
        rows = reports['planning']['summary']
        fig, axes = plt.subplots(1, 2, figsize=(10.5, 4.4), layout='constrained')
        for ax, world in zip(axes, ('supplied-kernel', 'wrong-teaching-effects')):
            group = [r for r in rows if r['world'] == world]
            ax.barh([r['policy'] for r in group], [r['weightedMeanDifferenceFromGreedy'] for r in group], color='#6c6897')
            ax.axvline(0, color='#444', lw=1)
            ax.set(xlabel='Mean utility difference from greedy', title=world)
        fig.suptitle('Separate synthetic planning comparison — stipulated teaching effects')
        fig.savefig(output/'planning.png', dpi=180); fig.savefig(output/'planning.pdf'); plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--only', choices=['all', 'representation', 'planning', 'arabic', 'review-study'], default='all')
    args = parser.parse_args()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=False)
    paths = list((ROOT/'research/milestones31_40').rglob('*.py')) + list((ROOT/'research/milestones31_40/data').rglob('*'))
    paths += [ROOT/p for p in ('tools/research_milestones_phase3.py', 'tools/research_review_study_phase3.py',
              'tools/research_verify_phase3.py',
              'research/arabic_mdl/codec.py', 'research/arabic_mdl/corpus.py', 'public/nabu-core.js',
              'public/nabu-research-graph.js', 'public/nabu-graph-kernel.js', 'public/nabu-research-planner.js',
              'public/nabu-decision-analysis.js', 'requirements-research.txt')]
    paths = [p for p in paths if p.is_file()]
    identity = execution_identity(paths)
    reports = {}
    for name, call in [('review-study', review_and_study), ('representation', representation_experiment),
                       ('planning', planning_experiment), ('arabic', natural_experiment)]:
        if args.only not in ('all', name):
            continue
        print('Running ' + name, flush=True)
        reports[name] = call(args.output/name)
        print(name + ': executed', flush=True)
    plot_reports(args.output, reports)
    stable = unchanged(identity)
    result = {'schemaVersion': 1, 'status': 'executed-with-external-acceptance-unresolved',
              'identity': identity, 'sourceInputsUnchangedDuringRun': stable,
              'command': [sys.executable, *sys.argv], 'milestones': reports,
              'desktopAcceptanceChanged': False, 'productMode': None, 'productPolicyChanged': False,
              'qualifiedReviewAccepted': False, 'humanLearningEvidence': False,
              'note': 'Research result success means reproducible computation, not that each hypothesis passed or any external review/study occurred.'}
    write_json(args.output/'RESULTS.json', result)
    if not stable:
        raise SystemExit('Source inputs changed during the run; retain this evidence and rerun on unchanged inputs.')
    print(json.dumps({'status': result['status'], 'sourceInputsUnchangedDuringRun': stable,
                     'milestonesExecuted': list(reports), 'inputFingerprint': identity['inputFingerprint']}))


if __name__ == '__main__':
    main()
