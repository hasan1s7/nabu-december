"""Replicated synthetic READS extension; no human learning or efficacy claims.

The original Nov19 script is preserved and rerun separately. This is a new
experiment: identical generated histories, independently calibrated item offsets,
16 training items and eight later, unaided held-out items. Mechanism parameters
are declared assumptions; MNAR and misspecification analyses expose this limit.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import platform
import subprocess
import time

import numpy as np
from scipy.special import expit, logsumexp
from scipy.stats import beta, t as student_t

ROOT = Path(__file__).resolve().parents[1]
VERSION = 'research-inference-comparison-v1'
MODELS = ['independent_beta', 'hierarchical_learner_item', 'joint_observation']
THETA = np.linspace(-4.5, 4.5, 61)
HYPER_WEIGHTS = np.exp(-THETA ** 2 / 2)
HYPER_WEIGHTS /= HYPER_WEIGHTS.sum()
GH_X, GH_W = np.polynomial.hermite.hermgauss(7)
GH_X *= math.sqrt(2)
GH_W /= math.sqrt(math.pi)
SCENARIOS = [
    {'id': 'complete_assisted', 'missing': 0., 'rho': 0., 'mechanism': 'MCAR', 'gain': .9, 'flip': 0.},
    {'id': 'mcar_dependence', 'missing': .5, 'rho': .35, 'mechanism': 'MCAR', 'gain': .9, 'flip': .08},
    {'id': 'mar_observed_context', 'missing': .5, 'rho': .35, 'mechanism': 'MAR', 'gain': .9, 'flip': .08},
    {'id': 'mnar_stress', 'missing': .7, 'rho': .35, 'mechanism': 'MNAR', 'gain': .9, 'flip': .08},
    {'id': 'strong_dependence', 'missing': .3, 'rho': .8, 'mechanism': 'MCAR', 'gain': .9, 'flip': .08},
    {'id': 'scorer_group_drift', 'missing': .3, 'rho': .35, 'mechanism': 'MAR', 'gain': .9, 'flip': .12, 'rater_drift': .15},
    {'id': 'heterogeneous', 'missing': .5, 'rho': .35, 'mechanism': 'MAR', 'gain': .9, 'flip': .08, 'heterogeneity': 1.5},
    {'id': 'assistance_misspecified', 'missing': .3, 'rho': .35, 'mechanism': 'MAR', 'gain': 1.5, 'fit_gain': .9, 'flip': .08},
    {'id': 'mnar_wrong_sign', 'missing': .7, 'rho': .35, 'mechanism': 'MNAR', 'gain': .9, 'flip': .08, 'fit_selection_slope': -.9},
]


def digest_arrays(*arrays):
    h = hashlib.sha256()
    for a in arrays:
        h.update(str(a.shape).encode()); h.update(str(a.dtype).encode()); h.update(a.tobytes())
    return h.hexdigest()


def generate(seed, scenario, learners=800):
    """No fitting routine receives the returned latent ability/truth fields."""
    rng = np.random.default_rng(seed)
    group = rng.binomial(1, .35, learners)
    ability = rng.normal(0, 1, learners) + group * rng.normal(-.4, .35, learners)
    ability += (group - .35) * scenario.get('heterogeneity', 0)
    difficulty = rng.normal(0, .8, 24)
    discrimination = rng.lognormal(0, .3, 24)
    clusters = rng.normal(0, 1, (learners, 6))
    assistance = rng.binomial(1, expit(-1-ability[:, None]+.45*difficulty), (learners, 24))
    unaided = expit(discrimination*(ability[:, None]-difficulty))
    score_probability = expit(discrimination*(ability[:, None]-difficulty)+scenario['rho']*clusters[:, np.arange(24)//4]+scenario['gain']*assistance)
    latent_response = rng.binomial(1, score_probability)
    if scenario['mechanism'] == 'MCAR':
        prop = np.full((learners, 24), scenario['missing'])
    elif scenario['mechanism'] == 'MAR':
        # Only observed assistance and calibrated item covariates enter.
        raw = expit(.8*difficulty[None, :]-.6*assistance)
        prop = np.clip(scenario['missing']*raw/raw.mean(), 0, .97)
    else:
        raw = expit(-.9*ability[:, None]+.8*difficulty[None, :]+.6*(1-latent_response))
        prop = np.clip(scenario['missing']*raw/raw.mean(), 0, .97)
    observed = rng.random((learners, 24)) > prop
    flips_a = rng.random((learners, 24)) < scenario['flip']+group[:, None]*scenario.get('rater_drift', 0)
    flips_b = rng.random((learners, 24)) < scenario['flip']
    rater_a = np.where(flips_a, 1-latent_response, latent_response)
    rater_b = np.where(flips_b, 1-latent_response, latent_response)
    # Fresh held-out responses, no support or source-cluster response shock.
    heldout = rng.binomial(1, unaided[:, 16:])
    # Independent calibration learners, never reused as evaluation learners.
    cal_theta = rng.normal(0, 1, 640)
    cal_y = rng.binomial(1, expit(discrimination*(cal_theta[:, None]-difficulty)))
    item_rate = (cal_y.sum(axis=0)+2)/(len(cal_theta)+4)
    item_offset = -np.log(item_rate/(1-item_rate))
    # Selection normalizer from an independent synthetic calibration assay.
    # This deliberately strong identifying information is stated, not hidden.
    cal_assist = rng.binomial(1, expit(-1-cal_theta[:, None]+.45*difficulty))
    cal_score = rng.binomial(1, expit(discrimination*(cal_theta[:, None]-difficulty)+scenario['gain']*cal_assist))
    if scenario['mechanism'] == 'MNAR':
        selection_normalizer = expit(-.9*cal_theta[:, None]+.8*difficulty+.6*(1-cal_score)).mean()
    elif scenario['mechanism'] == 'MAR':
        selection_normalizer = expit(.8*difficulty-.6*cal_assist).mean()
    else:
        selection_normalizer = 1.
    public = {'assistance': assistance[:, :16], 'observed': observed[:, :16], 'rater_a': rater_a[:, :16],
              'rater_b': rater_b[:, :16], 'item_offset': item_offset, 'selection_normalizer': selection_normalizer}
    evaluation = {'truth': unaided.mean(axis=1), 'heldout_probability': unaided[:, 16:], 'heldout': heldout,
                  'group': group, 'latent_ability': ability, 'true_difficulty': difficulty, 'true_discrimination': discrimination}
    return public, evaluation


def weighted_interval(values, weights):
    order = np.argsort(values)
    cdf = np.cumsum(weights[:, order], axis=1)
    low = np.argmax(cdf >= .05, axis=1)
    high = np.argmax(cdf >= .95, axis=1)
    return values[order][low], values[order][high]


def independent(data):
    valid = data['observed']; scores = data['rater_a']
    alpha = 1+(scores*valid).sum(axis=1)
    beta_param = 1+((1-scores)*valid).sum(axis=1)
    mean = alpha/(alpha+beta_param)
    return {'mean': mean, 'low': beta.ppf(.05, alpha, beta_param), 'high': beta.ppf(.95, alpha, beta_param),
            'heldout': np.repeat(mean[:, None], 8, axis=1)}


def hierarchical(data):
    p = expit(THETA[:, None]-data['item_offset'][None, :])
    train = p[:, :16]
    y, r = data['rater_a'], data['observed']
    ll = (y*r)@np.log(train).T + ((1-y)*r)@np.log1p(-train).T
    ll += np.log(HYPER_WEIGHTS)
    posterior = np.exp(ll-logsumexp(ll, axis=1)[:, None])
    values = p.mean(axis=1)
    low, high = weighted_interval(values, posterior)
    return {'mean': posterior@values, 'low': low, 'high': high, 'heldout': posterior@p[:, 16:]}


def joint(data, scenario, selection_slope=None, panel=False):
    n = len(data['observed'])
    total = np.zeros((n, len(THETA)))
    gain = scenario.get('fit_gain', scenario['gain'])
    slope = scenario.get('fit_selection_slope', .9) if selection_slope is None else selection_slope
    rho = scenario['rho']; flip = scenario['flip']
    d = data['item_offset']
    # Four separate source clusters × four training items. The cluster effects
    # are integrated jointly within source, never counted as four independent
    # draws. This is quadrature for a declared model, not an estimated nuisance.
    for cluster in range(4):
        cluster_ll = np.zeros((n, len(THETA), len(GH_X)))
        for j in range(4*cluster, 4*cluster+4):
            aid = data['assistance'][:, j, None, None]
            p = expit(THETA[None, :, None]-d[j]+rho*GH_X[None, None, :]+gain*aid)
            a, b = data['rater_a'][:, j, None, None], data['rater_b'][:, j, None, None]
            # Primary comparisons expose the same first-rater label to all
            # three estimators. A separately labeled panel ablation uses the
            # second label; it must not masquerade as a pure inference gain.
            positive = np.where(a == 1, 1-flip, flip)
            negative = np.where(a == 0, 1-flip, flip)
            if panel:
                positive = positive*np.where(b == 1, 1-flip, flip)
                negative = negative*np.where(b == 0, 1-flip, flip)
            if scenario['mechanism'] == 'MNAR':
                raw_y1 = expit(-slope*THETA[None, :, None]+.8*d[j])
                raw_y0 = expit(-slope*THETA[None, :, None]+.8*d[j]+.6)
                response_y1 = 1-np.clip(scenario['missing']*raw_y1/data['selection_normalizer'], 0, .97)
                response_y0 = 1-np.clip(scenario['missing']*raw_y0/data['selection_normalizer'], 0, .97)
            elif scenario['mechanism'] == 'MAR':
                response_y1 = response_y0 = 1-np.clip(scenario['missing']*expit(.8*d[j]-.6*aid)/data['selection_normalizer'], 0, .97)
            else:
                response_y1 = response_y0 = 1-scenario['missing']
            observed_likelihood = p*response_y1*positive+(1-p)*response_y0*negative
            missing_likelihood = p*(1-response_y1)+(1-p)*(1-response_y0)
            likelihood = np.where(data['observed'][:, j, None, None], observed_likelihood, missing_likelihood)
            cluster_ll += np.log(np.maximum(likelihood, 1e-250))
        total += logsumexp(cluster_ll+np.log(GH_W), axis=2)
    total += np.log(HYPER_WEIGHTS)
    posterior = np.exp(total-logsumexp(total, axis=1)[:, None])
    # Predict the same later unaided reference item distribution for all models.
    p = expit(THETA[:, None]-d)
    values = p.mean(axis=1)
    low, high = weighted_interval(values, posterior)
    return {'mean': posterior@values, 'low': low, 'high': high, 'heldout': posterior@p[:, 16:]}


def metrics(fit, evaluation):
    truth = evaluation['truth']; q = fit['mean']; pred = np.clip(fit['heldout'], 1e-10, 1-1e-10); y = evaluation['heldout']
    ece = 0.
    bin_index = np.minimum(9, (pred*10).astype(int))
    for bucket in range(10):
        chosen = bin_index == bucket
        if chosen.any(): ece += chosen.mean()*abs(pred[chosen].mean()-y[chosen].mean())
    # A stipulated two-action pedagogic decision. It is not a measured gain.
    effect = .18*(1-truth)-.06
    intervene = .18*(1-q) > .06
    regret = np.maximum(0, effect)-intervene*effect
    subgroup = [np.sqrt(np.mean((q[evaluation['group'] == g]-truth[evaluation['group'] == g])**2)) for g in [0, 1]]
    return {'rmse': float(np.sqrt(np.mean((q-truth)**2))), 'bias': float((q-truth).mean()),
            'log_loss': float(-(y*np.log(pred)+(1-y)*np.log1p(-pred)).mean()),
            'brier': float(((pred-y)**2).mean()), 'ece_10_bins': float(ece),
            'coverage_90': float(((truth >= fit['low']) & (truth <= fit['high'])).mean()),
            'interval_width': float((fit['high']-fit['low']).mean()), 'decision_regret': float(regret.mean()),
            'worst_group_rmse': float(max(subgroup))}


def production_filter_experiment(output, seeds):
    """Run the actual new JS filter, using synthetic immutable histories."""
    cases = []
    for seed in seeds:
        rng = np.random.default_rng(seed+711)
        for learner in range(80):
            h = rng.choice([-2, -1, 0, 1, 2], p=[.1, .2, .4, .2, .1])
            z = rng.binomial(1, expit(.65*h), (2, 3))
            nodes = [{'id': n, 'language': 'ar', 'prior': dict.fromkeys(['recognition', 'recall', 'production'], .5)} for n in ['root', 'pattern']]
            items = []
            for mode in ['recognition', 'recall', 'production']:
                for name, ids in [('joint', ['root', 'pattern']), ('root', ['root']), ('pattern', ['pattern'])]:
                    items.append({'id': name+'-'+mode, 'version': 1, 'loadings': [{'nodeId': n, 'modality': mode} for n in ids], 'guess': .05, 'lapse': .05, 'sourceId': 'authored-source', 'familyId': name+'-'+mode})
            observations = []
            for j in range(12):
                mode = j % 3; chosen = (j//3) % 3
                item = items[3*mode+chosen]
                supported = bool(rng.random() < .2)
                unknown = bool(rng.random() < .1)
                missing = bool(rng.random() < .1)
                ids = [0, 1] if chosen == 0 else [chosen-1]
                ideal = np.prod(z[ids, mode]) if not supported else 1.
                score = int(rng.random() < .05+.9*ideal)
                observations.append({'id': f'o{j}', 'itemId': item['id'], 'itemVersion': 1, 'at': 1000+j, 'kind': 'response',
                                     'correct': None if missing else score, 'sourceId': 'authored-source',
                                     'assistance': {'known': not unknown, 'strength': 0 if unknown else int(supported), 'providedNodeIds': []}})
            truth = [.05+.9*np.prod(z[:, m]) for m in range(3)]
            heldout = [int(rng.random() < p) for p in truth]
            cases.append({'seed': seed, 'learner': learner, 'input': {'nodes': nodes, 'items': items, 'observations': observations, 'asOf': 1012, 'options': {'historyMode': 'static'}}, 'truth': truth, 'heldout': heldout})
    payload = output/'production-histories.json'
    payload.write_text(json.dumps(cases, ensure_ascii=False, separators=(',', ':'))+'\n')
    runner = """import fs from 'node:fs';
import {posteriorSnapshot} from './public/nabu-joint-model.js';
const cases=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));
const results=cases.map(c=>{const at=performance.now();const p=posteriorSnapshot(c.input);return {seed:c.seed,learner:c.learner,runtimeMs:performance.now()-at,predictions:p.predictions.filter(x=>x.itemId.startsWith('joint-')),meanByModality:Object.fromEntries(['recognition','recall','production'].map(m=>[m,['root','pattern'].map(n=>p.nodeStates[n][m].mean)])),admitted:p.trace.admittedObservationIds.length};});
process.stdout.write(JSON.stringify(results));"""
    start = time.perf_counter()
    ran = subprocess.run(['node', '--input-type=module', '-e', runner, str(payload)], cwd=ROOT, text=True, capture_output=True, check=True, timeout=120)
    estimates = json.loads(ran.stdout)
    rows = []
    for seed in seeds:
        for model in ['exact_joint', 'product_of_joint_marginals']:
            predictions, outcomes, truths = [], [], []
            for case, result in zip(cases, estimates):
                if case['seed'] != seed: continue
                by_id = {x['itemId']: x for x in result['predictions']}
                for mi, mode in enumerate(['recognition', 'recall', 'production']):
                    row = by_id['joint-'+mode]
                    predictions.append(row['unaidedSuccessProbability'] if model == 'exact_joint' else row['factorizedConjunction'])
                    outcomes.append(case['heldout'][mi]); truths.append(case['truth'][mi])
            p = np.clip(np.array(predictions), 1e-10, 1-1e-10); y = np.array(outcomes); truth = np.array(truths)
            rows.append({'seed': seed, 'model': model, 'brier': float(np.mean((p-y)**2)),
                         'log_loss': float(-np.mean(y*np.log(p)+(1-y)*np.log1p(-p))),
                         'probability_rmse': float(np.sqrt(np.mean((p-truth)**2))),
                         'decision_regret': float(np.mean(np.maximum(0,.18*(1-truth)-.06)-(.18*(1-p)>.06)*(.18*(1-truth)-.06)))})
    result = {'case_count': len(cases), 'heldout_outcomes': 3*len(cases), 'seeds': seeds, 'rows': rows,
              'histories_sha256': hashlib.sha256(payload.read_bytes()).hexdigest(),
              'module_sha256': hashlib.sha256((ROOT/'public/nabu-joint-model.js').read_bytes()).hexdigest(),
              'runtime_seconds_with_startup': time.perf_counter()-start,
              'mean_filter_runtime_ms': float(np.mean([x['runtimeMs'] for x in estimates])),
              'max_filter_runtime_ms': float(max(x['runtimeMs'] for x in estimates)),
              'boundary': 'Synthetic binary capabilities generated from the same finite hyperprior; evidence of executable inference and approximation error under that model, not human calibration or comparative scientific novelty.'}
    (output/'production-filter-results.json').write_text(json.dumps(result, indent=2)+'\n')
    return result


def aggregate(rows):
    result = []
    for scenario in SCENARIOS:
        for model in MODELS:
            group = [r for r in rows if r['scenario'] == scenario['id'] and r['model'] == model]
            metrics_ = {}
            for name in ['rmse', 'bias', 'log_loss', 'brier', 'ece_10_bins', 'coverage_90', 'interval_width', 'decision_regret', 'worst_group_rmse', 'runtime_seconds']:
                values = np.array([r[name] for r in group]); half = float(student_t.ppf(.975,len(values)-1)*values.std(ddof=1)/math.sqrt(len(values))) if len(values)>1 else None
                metrics_[name] = {'mean': float(values.mean()), 'seed_interval_95': None if half is None else [float(values.mean()-half),float(values.mean()+half)]}
            result.append({'scenario': scenario['id'], 'model': model, 'replications': len(group), 'metrics': metrics_})
    return result


def plot(report, output):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    colors = ['#6b7280', '#397d8e', '#c25735']
    fig, axs = plt.subplots(2, 2, figsize=(14, 9), constrained_layout=True)
    for ax, metric, title in zip(axs.flat, ['rmse','coverage_90','log_loss','decision_regret'], ['Unaided expectation RMSE','90% interval coverage','Held-out unaided log loss','Assumed intervention decision regret']):
        for mi, model in enumerate(MODELS):
            selected = [r for r in report['aggregate'] if r['model']==model]
            means = np.array([r['metrics'][metric]['mean'] for r in selected])
            err = np.array([(r['metrics'][metric]['seed_interval_95'][1]-r['metrics'][metric]['mean']) if r['metrics'][metric]['seed_interval_95'] else 0 for r in selected])
            ax.errorbar(np.arange(len(selected))+(mi-1)*.12, means, yerr=err, fmt='o', capsize=3, color=colors[mi], label=model.replace('_',' '))
        ax.set_xticks(np.arange(len(SCENARIOS)), [s['id'].replace('_','\n') for s in SCENARIOS], rotation=35, ha='right', fontsize=8)
        ax.set_title(title);ax.grid(alpha=.2, axis='y')
        if metric=='coverage_90': ax.axhline(.9,color='black',ls='--',lw=1);ax.set_ylim(0,1.05)
    axs[0,0].legend(fontsize=8);fig.suptitle('Synthetic READS extension · identical histories · 95% intervals across seeds',fontsize=15)
    fig.savefig(output/'inference-sensitivity.png',dpi=170);fig.savefig(output/'inference-sensitivity.pdf');plt.close(fig)
    fig, axs=plt.subplots(1,2,figsize=(11,4),constrained_layout=True)
    for seed in report['seeds']:
        rows=[r for r in report['mnar_sensitivity'] if r['seed']==seed]
        axs[0].plot([r['assumed_slope'] for r in rows],[r['bias'] for r in rows],alpha=.5,marker='o',label=str(seed))
        axs[1].plot([r['assumed_slope'] for r in rows],[r['coverage_90'] for r in rows],alpha=.5,marker='o')
    axs[0].axhline(0,color='black',lw=1);axs[1].axhline(.9,color='black',ls='--',lw=1)
    for ax in axs:ax.set_xlabel('Assumed missingness ability slope');ax.grid(alpha=.2)
    axs[0].set_ylabel('Bias in unaided expectation');axs[1].set_ylabel('90% interval coverage');axs[0].legend(fontsize=8)
    fig.suptitle('MNAR sensitivity: the response data do not identify these assumptions')
    fig.savefig(output/'mnar-sensitivity.png',dpi=170);fig.savefig(output/'mnar-sensitivity.pdf');plt.close(fig)


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',default='docs/research-integration/inference/comparison');parser.add_argument('--seeds',default='20261119,20261120,20261121,20261122,20261123');parser.add_argument('--learners',type=int,default=800)
    args=parser.parse_args();output=Path(args.output).resolve();output.mkdir(parents=True,exist_ok=True)
    seeds=[int(s) for s in args.seeds.split(',')];rows=[];sensitivity=[];history_hashes=[];panels=[]
    for seed in seeds:
        for scenario in SCENARIOS:
            data,evaluation=generate(seed,scenario,args.learners)
            history_hash=digest_arrays(data['assistance'],data['observed'],data['rater_a'],data['rater_b'],data['item_offset'])
            history_hashes.append({'seed':seed,'scenario':scenario['id'],'sha256':history_hash,'heldout_sha256':digest_arrays(evaluation['heldout'],evaluation['heldout_probability']),'observed_training_fraction':float(data['observed'].mean()),'all_missing_learners':int((data['observed'].sum(axis=1)==0).sum()),'observed_rater_disagreement':float((data['rater_a'][data['observed']]!=data['rater_b'][data['observed']]).mean())})
            for model,fn in [('independent_beta',lambda:independent(data)),('hierarchical_learner_item',lambda:hierarchical(data)),('joint_observation',lambda:joint(data,scenario))]:
                started=time.perf_counter();fit=fn();runtime=time.perf_counter()-started
                rows.append({'seed':seed,'scenario':scenario['id'],'model':model,'history_sha256':history_hash,'runtime_seconds':runtime,**metrics(fit,evaluation)})
            if scenario['id']=='mnar_stress':
                for slope in [-.9,0,.45,.9,1.35]:sensitivity.append({'seed':seed,'assumed_slope':slope,**metrics(joint(data,scenario,selection_slope=slope),evaluation)})
            if scenario['id']=='scorer_group_drift':
                for panel in [False,True]:panels.append({'seed':seed,'labels_per_response':2 if panel else 1,**metrics(joint(data,scenario,panel=panel),evaluation)})
        print(f'Finished inference seed {seed}',flush=True)
    production=production_filter_experiment(output,seeds)
    paired=[]
    for scenario in SCENARIOS:
        for comparator in MODELS[:2]:
            selected={model:[r for r in rows if r['scenario']==scenario['id'] and r['model']==model] for model in [comparator,'joint_observation']}
            for metric in ['rmse','log_loss','brier','coverage_90','decision_regret']:
                differences=np.array([a[metric]-b[metric] for a,b in zip(selected['joint_observation'],selected[comparator])]);half=float(student_t.ppf(.975,len(seeds)-1)*differences.std(ddof=1)/math.sqrt(len(seeds))) if len(seeds)>1 else None
                paired.append({'scenario':scenario['id'],'contrast':'joint_observation minus '+comparator,'metric':metric,'mean_difference':float(differences.mean()),'seed_interval_95':None if half is None else [float(differences.mean()-half),float(differences.mean()+half)]})
    report={'version':VERSION,'seeds':seeds,'learners_per_scenario':args.learners,'items':24,'training_items':16,'heldout_items':8,'heldout_prediction_evaluations_per_model':len(seeds)*len(SCENARIOS)*args.learners*8,'distinct_heldout_set_hashes':len({x['heldout_sha256'] for x in history_hashes}),'common_randomness_note':'Scenarios share seeded learners and random opportunities; the wrong-sign MNAR case intentionally reuses the identical history and held-out outcomes. Evaluation counts are not counts of independent samples.','scenarios':SCENARIOS,'rows':rows,'aggregate':aggregate(rows),'paired_comparisons':paired,'mnar_sensitivity':sensitivity,'rater_panel_ablation':panels,'history_hashes':history_hashes,'production_filter':production,
            'code_sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),'environment':{'python':platform.python_version(),'numpy':np.__version__},
            'splits':{'learner':'640 independent calibration learners; all evaluation learners are disjoint. No test learner outcomes fit item offsets.','item_family_source':'First four four-item source clusters train; final two source clusters are held out. Item offsets come only from the calibration cohort.','time':'Fresh held-out unaided responses are generated after training histories. No assumed teaching effect is injected.','modality':'Original READS binary score generator has no distinct modalities. The separate executable production-filter experiment has recognition, recall and production; no language/source transfer claim.'},
            'estimands':{'rmse_bias_coverage':'Each learner\'s mean latent unaided success probability across the fixed 24-item reference distribution.','prediction':'Eight fresh unaided held-out binary outcomes per learner.','decision_regret':'Assumed two-action loss: help adds .18*(1-reference_probability) and costs .06; same available actions and utility for all models.'},
            'model_definitions':{'independent_beta':'Beta(1,1) plus observed first-rater successes/failures; no covariate, support, missingness or dependence corrections.','hierarchical_learner_item':'61-point N(0,1) learner hyperprior with independent first-rater item likelihood and plug-in item offsets shrunk from disjoint calibration learners. Does not propagate uncertainty in item offsets.','joint_observation':'Same learner/item backbone and identical first-rater labels; seven-point Gaussian quadrature for each shared four-item source effect, assistance term, confusion-matrix scoring and explicit selection model. Known synthetic nuisance assumptions plus sensitivity/misspecified cases; does not estimate MNAR from response data. A separate rater-panel ablation integrates both labels through one latent response.'},
            'limitations':['All data and intervention effects are synthetic. No human calibration, learning benefit or efficacy is established.','The new READS comparison is a separate experiment; its figures do not replace or modify the original Nov19 single-seed simulation.','Extra information is used only when a model explicitly represents it; rich-model gains depend on strong declared calibration assumptions.','True generating discrimination varies by item; every fitted model assumes unit discrimination. Estimated item offsets and nuisance calibration are imperfect; hierarchy is not an exact posterior for the generator.','Scorer group drift and assistance misspecification are intentionally unmodeled; results include losses and interval undercoverage.','MNAR assumption sensitivity is not an identified posterior. Report its full range.','90% intervals condition on fitted item offsets and declared nuisance parameters, so their empirical coverage can fail.','95% intervals are t intervals over simulation seeds, not uncertainty about scientific mechanism choice.','Repeated held-out modalities in the production-filter experiment share a learner; seed aggregation preserves this clustering.'], 'human_data':False}
    (output/'results.json').write_text(json.dumps(report,indent=2)+'\n')
    with (output/'metrics.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
    plot(report,output)
    print(json.dumps({'output':str(output),'replicate_model_rows':len(rows),'heldout_prediction_evaluations_per_model':len(seeds)*len(SCENARIOS)*args.learners*8,'production_cases':production['case_count']}))


if __name__=='__main__': main()
