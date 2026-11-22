#!/usr/bin/env python3
"""Nabu intervention-timing sandbox. All people, events, and effects are synthetic.

This is a finite, small, partially observed simulation, NOT an implementation of
the Djehiche et al. existence theorem and NOT evidence that any policy teaches
real learners. See README.md for its assumptions and limitations.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import asdict, dataclass, replace
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent
SEED = 20261119
POLICIES = ("no_interruption", "fixed_rule", "uncertainty_heuristic", "myopic_value", "stopping_3")
LABELS = {"no_interruption": "No optional interruption", "fixed_rule": "Fixed rule",
          "uncertainty_heuristic": "Uncertainty heuristic", "myopic_value": "Same-model myopic", "stopping_3": "3-step stopping"}
COLORS = {"no_interruption": "#6c737f", "fixed_rule": "#c18a32",
          "uncertainty_heuristic": "#4182ad", "myopic_value": "#8b66a4", "stopping_3": "#24664e"}
CONCEPTS = ["existential_hay", "location_phrases", "noun_agreement",
            "negation", "object_pronouns", "past_reference"]
MODES = ["recognition", "recall", "production"]
GUESS = np.array([0.25, 0.02, 0.01])
SLIP = np.array([0.05, 0.06, 0.08])
BASE_RATE = np.array([0.06, 0.10, 0.13])  # inverse days
PASSIVE = np.array([0.025, 0.010, 0.004])
HELP = np.array([0.12, 0.07, 0.025])
ACTION_EFFECT = np.array([[0., 0., 0.], [0.16, 0.09, 0.04], [0.07, 0.20, 0.12]])
ACTION_SECONDS = np.array([0., 8., 20.])
BOUNDARIES = np.array([False, False, True, False, False, True, False, True])
SEQUENCE = np.array([0, 0, 1, 0, 2, 2, 1, 3])


@dataclass(frozen=True)
class Config:
    seed: int = SEED
    learners: int = 192
    concepts: int = 6
    particles: int = 48
    sessions: int = 6
    lines_per_session: int = 8
    line_seconds: float = 45.
    holdout_day: float = 7.
    max_optional_per_session: int = 2
    cooldown_steps: int = 2
    true_cost: float = 1.
    assumed_cost: float = 1.
    true_effect: float = 1.
    assumed_effect: float = 1.
    true_forgetting: float = 1.
    assumed_forgetting: float = 1.
    observation_delay_days: float = 0.
    base_return_probability: float = 0.98
    assumed_next_opportunity_probability: float = 0.995
    session_response_sd: float = 0.
    actual_assistance: float = 0.75
    assumed_assistance: float = 0.75
    informative_dropout: float = 0.04
    lookahead: int = 3


def sigmoid(x):
    return 1. / (1. + np.exp(-np.clip(x, -40, 40)))


def logit(x):
    x = np.clip(x, 1e-8, 1 - 1e-8)
    return np.log(x / (1 - x))


def response_probability(competence, mode: int, assistance=0.):
    supported = competence + assistance * (1 - competence)
    return GUESS[mode] + (1 - GUESS[mode] - SLIP[mode]) * supported


def world(cfg: Config):
    """Indexed random variables: each policy gets exactly this same base world."""
    rng = np.random.default_rng(cfg.seed)
    n, c, p, s, l = cfg.learners, cfg.concepts, cfg.particles, cfg.sessions, cfg.lines_per_session
    learner_factor = rng.normal(0., 0.70, (n, 1, 1))
    concept_factor = rng.normal(0., 0.50, (n, c, 1))
    modality_noise = rng.normal(0., 0.20, (n, c, 3))
    base = logit(np.array([0.64, 0.40, 0.27]))
    initial = sigmoid(base + learner_factor + concept_factor + modality_noise)
    # A population prior, independent of the actual individual's hidden draws.
    prior = sigmoid(base + rng.normal(0., 0.70, (n, c, p, 1))
                    + rng.normal(0., 0.50, (n, c, p, 1))
                    + rng.normal(0., 0.20, (n, c, p, 3)))
    rates = BASE_RATE * rng.lognormal(-0.5 * 0.30 ** 2, 0.30, (n, c, 1))
    responsiveness = rng.lognormal(-0.5 * 0.35 ** 2, 0.35, (n, 1, 1))
    curiosity = rng.uniform(0., 1., n)
    req_prob = 0.06 + 0.10 * (1 - initial[:, :, 0].mean(1)) + 0.04 * curiosity
    requests = rng.uniform(size=(n, s, l)) < req_prob[:, None, None]
    requests[:, :, 0] = False  # a separately specified voluntary check occurs here
    return dict(initial=initial, prior=prior, rates=rates, responsiveness=responsiveness,
                requests=requests,
                response_u=rng.uniform(size=(n, s, l, 3)),
                audit_u=rng.uniform(size=(n, s, l)),
                calibration_u=rng.uniform(size=(n, 3)),
                terminal_u=rng.uniform(size=(n, c, 3)),
                return_u=rng.uniform(size=(n, s)),
                assessment_u=rng.uniform(size=n),
                session_shock=rng.normal(size=(n, s)))


class Belief:
    """Joint particles over three modalities, factorized across concepts.

    This is an approximate filter with deterministic expected transitions. No
    resampling means delayed likelihoods retain their particle lineage. It does
    NOT claim exact filtering of unknown learning rates or endogenous states.
    """
    def __init__(self, prior, cfg: Config):
        self.x = prior.copy()
        self.w = np.full(self.x.shape[:-1], 1. / cfg.particles)
        self.cfg = cfg
        self.pending = []
        self.observation_counts = np.zeros(self.x.shape[:2], dtype=int)

    def means(self):
        return np.einsum("ncp,ncpm->ncm", self.w, self.x)

    def variance(self, concept, mode):
        x, w = self.x[:, concept, :, mode], self.w[:, concept]
        m = (x * w).sum(1)
        return (w * (x - m[:, None]) ** 2).sum(1)

    def predict(self, concept, mode, assistance=0.):
        q = response_probability(self.x[:, concept, :, mode], mode, assistance)
        return (q * self.w[:, concept]).sum(1)

    def schedule_observation(self, concept, mode, answer, mask, now, assistance=0.):
        # Likelihood is frozen at measurement time, before its learning effect.
        q = response_probability(self.x[:, concept, :, mode], mode, assistance)
        likelihood = np.where(answer[:, None], q, 1 - q)
        self.pending.append((now + self.cfg.observation_delay_days,
                             concept, likelihood, mask.copy()))

    def deliver(self, now):
        keep = []
        for due, concept, likelihood, mask in self.pending:
            if due <= now + 1e-10:
                updated = self.w[:, concept] * likelihood
                updated = np.maximum(updated, 1e-30)
                updated /= updated.sum(1, keepdims=True)
                self.w[mask, concept] = updated[mask]
                self.observation_counts[mask, concept] += 1
            else:
                keep.append((due, concept, likelihood, mask))
        self.pending = keep

    def decay(self, days):
        self.x *= np.exp(-self.cfg.assumed_forgetting * BASE_RATE * max(days, 0.))

    def learn(self, concept, coefficients, mask, factor=None):
        x = self.x[:, concept]
        f = 1. if factor is None else factor
        delta = np.asarray(coefficients) * self.cfg.assumed_effect * f * (1 - x)
        self.x[mask, concept] = np.minimum(0.999, x[mask] + delta[mask] if np.ndim(delta) > 1 else x[mask] + delta)


def raw_cost(action, boundary):
    """Expected day-7 correct-item equivalents, an invented exchange rate."""
    action = np.asarray(action)
    return 0.002 * ACTION_SECONDS[action] + np.where(action > 0, 0.025 if boundary else 0.120, 0.)


def candidate_values(mean, now, boundary, cfg: Config):
    """Expected marginal one-action retention minus time/disruption cost.

    Inputs are posterior means and known source context only. This approximation
    neglects saturation by later learning; that limitation is intentional.
    """
    survival = np.exp(-cfg.assumed_forgetting * BASE_RATE * max(cfg.holdout_day - now, 0.))
    answer_q = response_probability(mean[:, 1], 1)
    readiness = (0.25 + 0.75 * mean[:, 0]) * (0.80 + 0.40 * answer_q)
    effect_hint = ACTION_EFFECT[1] * cfg.assumed_effect * (1 - mean)
    effect_check = ACTION_EFFECT[2] * cfg.assumed_effect * readiness[:, None] * (1 - mean)
    conversion = (1 - GUESS - SLIP) * survival
    gain_hint = (effect_hint * conversion).sum(1)
    gain_check = (effect_check * conversion).sum(1)
    return np.stack([gain_hint - cfg.assumed_cost * raw_cost(1, boundary),
                     gain_check - cfg.assumed_cost * raw_cost(2, boundary)], axis=1)


def select_actions(policy, b: Belief, means, session, j, now, eligible, last_step,
                   step, cfg: Config):
    """Policy never receives the world, latent competence, or future outcomes."""
    n = cfg.learners
    action = np.zeros(n, dtype=int)
    c = int((SEQUENCE[j] + session) % cfg.concepts)
    if policy == "no_interruption":
        return action
    if policy == "fixed_rule":
        if j in (1, 5):
            action[eligible] = np.where(means[eligible, c, 0] < 0.50, 1, 2)
        return action
    if policy == "uncertainty_heuristic":
        # Fixed, interpretable trigger: a weak/uncertain concept at a boundary.
        uncertain = b.variance(c, 1) > 0.010
        needs_help = (means[:, c, 0] < 0.65) | (means[:, c, 1] < 0.45)
        trigger = eligible & BOUNDARIES[j] & (uncertain | needs_help)
        action[trigger] = np.where(means[trigger, c, 0] < 0.50, 1, 2)
        return action
    if policy == "myopic_value":
        values = candidate_values(means[:, c], now, bool(BOUNDARIES[j]), cfg)
        act = eligible & (values.max(1) > 0.)
        action[act] = values.argmax(1)[act] + 1
        return action
    if policy != "stopping_3":
        raise ValueError(policy)

    # One-impulse, finite-lookahead Snell recursion with deterministic forecast
    # paths and an assumed probability that a future opportunity remains usable.
    # Future source positions are known; future random responses are NOT used.
    future = means.copy()
    stop_values, choices = [], []
    max_d = min(cfg.lookahead, cfg.lines_per_session - 1 - j)
    for d in range(max_d + 1):
        future_j = j + d
        future_c = int((SEQUENCE[future_j] + session) % cfg.concepts)
        future_time = now + d * cfg.line_seconds / 86400.
        values = candidate_values(future[:, future_c], future_time, bool(BOUNDARIES[future_j]), cfg)
        best = values.max(1)
        allowed = (step + d - last_step >= cfg.cooldown_steps)
        stop_values.append(np.where(allowed, best, -np.inf))
        choices.append(values.argmax(1) + 1)
        # Expected passive transition under continuation, no fictitious success.
        readiness = 0.25 + 0.75 * future[:, future_c, 0]
        future[:, future_c] += PASSIVE * cfg.assumed_effect * readiness[:, None] * (1 - future[:, future_c])
        future *= np.exp(-cfg.assumed_forgetting * BASE_RATE * cfg.line_seconds / 86400.)
    continuation = np.zeros(n)
    q = cfg.assumed_next_opportunity_probability
    for d in range(max_d, 0, -1):
        continuation = np.maximum(0., np.maximum(stop_values[d], q * continuation))
    wait_value = q * continuation
    act = eligible & (stop_values[0] > 0.) & (stop_values[0] > wait_value + 1e-12)
    action[act] = choices[0][act]
    return action


def run_policy(cfg: Config, w, policy: str, keep_decisions=False):
    n, c = cfg.learners, cfg.concepts
    k = w["initial"].copy()
    b = Belief(w["prior"], cfg)
    active = np.ones(n, dtype=bool)
    last_step = np.full(n, -100)
    counts = np.zeros(n, dtype=int)
    hint_counts = np.zeros(n, dtype=int)
    check_counts = np.zeros(n, dtype=int)
    seconds = np.zeros(n)
    costs = np.zeros(n)
    consumed = np.zeros(n)
    comprehension = np.zeros(n)
    requested = np.zeros(n)
    brier = np.zeros(n)
    logloss = np.zeros(n)
    expected_kl = np.zeros(n)
    probability_mse = np.zeros(n)
    audits = np.zeros(n)
    previous_time = 0.
    decisions = []
    max_session_count = np.zeros(n, dtype=int)

    # Three common cold-start response observations. No imposed level label.
    # We deliberately omit an assessment-induced learning effect at calibration.
    for mode in range(3):
        answer = w["calibration_u"][:, mode] < response_probability(k[:, mode, mode], mode)
        b.schedule_observation(mode, mode, answer, np.ones(n, bool), 0.)
    b.deliver(0.)

    def learn_true(concept, coeff, mask, factor=None):
        f = 1. if factor is None else factor[:, None]
        delta = coeff * cfg.true_effect * w["responsiveness"][:, 0] * f * (1 - k[:, concept])
        k[mask, concept] = np.minimum(0.999, k[mask, concept] + delta[mask])

    for s in range(cfg.sessions):
        session_count = np.zeros(n, dtype=int)
        session_cost = np.zeros(n)
        for j in range(cfg.lines_per_session):
            step = s * cfg.lines_per_session + j
            now = s + j * cfg.line_seconds / 86400.
            dt = now - previous_time
            k *= np.exp(-cfg.true_forgetting * w["rates"] * dt)
            b.decay(dt)
            b.deliver(now)
            previous_time = now
            concept = int((SEQUENCE[j] + s) % c)
            mode = step % 3
            # Virtual evaluation probe at every pre-action opportunity for every
            # learner, including those who dropped out. It is NEVER disclosed to
            # the policy or fed back to the simulated learner.
            forecast = np.clip(b.predict(concept, mode), 1e-7, 1 - 1e-7)
            prob = response_probability(k[:, concept, mode], mode)
            audit_answer = (w["audit_u"][:, s, j] < prob).astype(float)
            brier += (forecast - audit_answer) ** 2
            logloss += -(audit_answer * np.log(forecast) + (1 - audit_answer) * np.log1p(-forecast))
            expected_kl += prob * np.log(prob / forecast) + (1 - prob) * np.log((1 - prob) / (1 - forecast))
            probability_mse += (prob - forecast) ** 2
            audits += 1

            consumed += active
            comprehension += active * k[:, concept, 0]
            shock = cfg.session_response_sd * w["session_shock"][:, s]
            request = active & w["requests"][:, s, j]
            requested += request
            # Requests are an exogenous scripted schedule shared across arms.
            # They are interest/support events, NOT direct competence evidence.
            if j == 0:
                previous_concept = (concept - 1) % c
                check_mode = s % 3
                q = response_probability(sigmoid(logit(k[:, previous_concept, check_mode]) + shock), check_mode)
                answer = w["response_u"][:, s, j, 0] < q
                b.schedule_observation(previous_concept, check_mode, answer, active, now)
                b.deliver(now)
                # Voluntary practice supplied identically in every arm.
                learn_true(previous_concept, 0.35 * ACTION_EFFECT[2], active)
                b.learn(previous_concept, 0.35 * ACTION_EFFECT[2], active)
            if np.any(request):
                q = response_probability(sigmoid(logit(k[:, concept, 0]) + shock), 0, cfg.actual_assistance)
                answer = w["response_u"][:, s, j, 1] < q
                b.schedule_observation(concept, 0, answer, request, now, cfg.assumed_assistance)
                b.deliver(now)
                learn_true(concept, HELP, request)
                b.learn(concept, HELP, request)

            means = b.means()
            eligible = active & ~request & (j != 0) & (session_count < cfg.max_optional_per_session) & (step - last_step >= cfg.cooldown_steps)
            action = select_actions(policy, b, means, s, j, now, eligible, last_step, step, cfg)
            assert np.all((action == 0) | eligible), "Ineligible unsolicited intervention"
            intervened = action > 0
            if np.any(action == 1):
                mask = action == 1
                learn_true(concept, ACTION_EFFECT[1], mask)
                b.learn(concept, ACTION_EFFECT[1], mask)
            if np.any(action == 2):
                mask = action == 2
                q = response_probability(sigmoid(logit(k[:, concept, 1]) + shock), 1)
                answer = w["response_u"][:, s, j, 2] < q
                # A response observation and its later learning effect are distinct.
                b.schedule_observation(concept, 1, answer, mask, now)
                b.deliver(now)
                readiness = (0.25 + 0.75 * k[:, concept, 0]) * (0.80 + 0.40 * answer)
                learn_true(concept, ACTION_EFFECT[2], mask, readiness)
                px = b.x[:, concept]
                expected_q = response_probability(px[:, :, 1], 1)
                expected_readiness = (0.25 + 0.75 * px[:, :, 0]) * (0.80 + 0.40 * expected_q)
                b.learn(concept, ACTION_EFFECT[2], mask, expected_readiness[:, :, None])

            paid = cfg.true_cost * raw_cost(action, bool(BOUNDARIES[j]))
            costs += paid
            session_cost += paid
            seconds += ACTION_SECONDS[action]
            counts += intervened
            hint_counts += action == 1
            check_counts += action == 2
            session_count += intervened
            last_step[intervened] = step
            if keep_decisions:
                for i in np.flatnonzero(eligible):
                    decisions.append(dict(learner=int(i), session=s, position=j, concept=CONCEPTS[concept],
                                          boundary=bool(BOUNDARIES[j]), action=int(action[i]),
                                          belief_recognition=float(means[i, concept, 0]),
                                          belief_recall=float(means[i, concept, 1]),
                                          belief_production=float(means[i, concept, 2]),
                                          raw_cost=float(paid[i]), policy=policy))
            # Incidental exposure can cause a small hypothetical learning effect,
            # but exposure/non-clicks DO NOT produce an observation likelihood.
            readiness = 0.25 + 0.75 * k[:, concept, 0]
            learn_true(concept, PASSIVE, active, readiness)
            px = b.x[:, concept]
            b.learn(concept, PASSIVE, active, (0.25 + 0.75 * px[:, :, 0])[:, :, None])
            assert np.all(session_count <= cfg.max_optional_per_session)
        max_session_count = np.maximum(max_session_count, session_count)
        if s < cfg.sessions - 1:
            # Actual return can differ under policies, while the exogenous uniform
            # draw is shared. Difficulty and burden cause informative dropout.
            return_p = np.clip(cfg.base_return_probability - cfg.informative_dropout * (1 - k[:, :, 0].mean(1))
                               - 0.045 * session_cost, 0.05, 0.999)
            active &= w["return_u"][:, s] < return_p

    dt = cfg.holdout_day - previous_time
    k *= np.exp(-cfg.true_forgetting * w["rates"] * dt)
    b.decay(dt)
    b.deliver(cfg.holdout_day)
    q_true = GUESS + (1 - GUESS - SLIP) * k
    q_pred = GUESS + (1 - GUESS - SLIP) * b.means()
    sampled = w["terminal_u"] < q_true
    # Assessment nonresponse is explicitly informative in this toy world.
    assessment_p = np.clip(np.where(active, 0.92, 0.32) - 0.15 * (1 - k[:, :, 0].mean(1)) - 0.015 * costs, 0.05, 0.99)
    assessed = w["assessment_u"] < assessment_p
    score = q_true.sum((1, 2))
    result = pd.DataFrame(dict(
        learner=np.arange(n), policy=policy,
        expected_day7_correct=score,
        expected_day7_accuracy=100. * q_true.mean((1, 2)),
        sampled_day7_accuracy=100. * sampled.mean((1, 2)),
        recognition_day7=100. * q_true[:, :, 0].mean(1),
        recall_day7=100. * q_true[:, :, 1].mean(1),
        production_day7=100. * q_true[:, :, 2].mean(1),
        latent_day7_competence=100. * k.mean((1, 2)),
        policy_net_utility=score - costs,
        optional_interruptions=counts, optional_hints=hint_counts,
        optional_recall_checks=check_counts, extra_seconds=seconds,
        interruption_cost=costs, media_lines=consumed,
        expected_understood_lines=comprehension,
        requested_help=requested, completed_all_sessions=active.astype(int),
        assessment_observed=assessed.astype(int),
        observed_day7_accuracy=np.where(assessed, 100. * sampled.mean((1, 2)), np.nan),
        preaction_brier=brier / audits,
        preaction_logloss=logloss / audits,
        preaction_expected_kl=expected_kl / audits,
        preaction_probability_rmse=np.sqrt(probability_mse / audits),
        terminal_probability_rmse=np.sqrt(((q_true - q_pred) ** 2).mean((1, 2))),
        max_optional_in_session=max_session_count,
    ))
    assert np.isfinite(result.drop(columns="observed_day7_accuracy").to_numpy()[:, 2:].astype(float)).all()
    assert np.all((k >= 0.) & (k <= 1.))
    return result, decisions


def scenarios(base):
    return {
        "baseline": base,
        "cost_0.4": replace(base, true_cost=0.4, assumed_cost=0.4),
        "cost_2.5": replace(base, true_cost=2.5, assumed_cost=2.5),
        "cost_5.0": replace(base, true_cost=5., assumed_cost=5.),
        "effect_0.5": replace(base, true_effect=0.5, assumed_effect=0.5),
        "effect_1.5": replace(base, true_effect=1.5, assumed_effect=1.5),
        "forgetting_0.6": replace(base, true_forgetting=0.6, assumed_forgetting=0.6),
        "forgetting_1.8": replace(base, true_forgetting=1.8, assumed_forgetting=1.8),
        "feedback_2days": replace(base, observation_delay_days=2.),
        "feedback_7days": replace(base, observation_delay_days=7.),
        "return_0.82": replace(base, base_return_probability=0.82),
        "miss_effect": replace(base, true_effect=0.4),
        "miss_forgetting": replace(base, true_forgetting=1.8),
        "miss_cost": replace(base, true_cost=3.),
        "miss_correlated": replace(base, session_response_sd=1.0),
        "miss_assistance": replace(base, actual_assistance=0.95),
        "miss_combined": replace(base, true_effect=0.5, true_forgetting=1.8,
                                  true_cost=2., session_response_sd=1.,
                                  observation_delay_days=2., base_return_probability=0.90,
                                  informative_dropout=0.14),
    }


METRICS = ["expected_day7_accuracy", "sampled_day7_accuracy", "recognition_day7",
           "recall_day7", "production_day7", "policy_net_utility", "optional_interruptions",
           "optional_hints", "optional_recall_checks", "extra_seconds", "interruption_cost",
           "media_lines", "expected_understood_lines",
           "requested_help", "completed_all_sessions", "assessment_observed",
           "observed_day7_accuracy", "preaction_brier", "preaction_logloss",
           "preaction_expected_kl", "preaction_probability_rmse", "terminal_probability_rmse"]


def summarize(frame, cfg):
    rng = np.random.default_rng(cfg.seed + 991)
    boot = rng.integers(0, cfg.learners, (1000, cfg.learners))
    rows = []
    for scenario, group in frame.groupby("scenario", sort=False):
        baseline = group[group.policy == "no_interruption"].sort_values("learner")
        for policy, subset in group.groupby("policy", sort=False):
            subset = subset.sort_values("learner")
            row = dict(scenario=scenario, policy=policy, n=len(subset))
            for metric in METRICS:
                row[metric] = subset[metric].mean()
            for metric in ["expected_day7_accuracy", "policy_net_utility", "media_lines"]:
                delta = subset[metric].to_numpy() - baseline[metric].to_numpy()
                samples = delta[boot].mean(1)
                row[metric + "_delta"] = delta.mean()
                row[metric + "_delta_lo"] = np.quantile(samples, 0.025)
                row[metric + "_delta_hi"] = np.quantile(samples, 0.975)
            rows.append(row)
    return pd.DataFrame(rows)


def make_plots(summary, out):
    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10,
                         "axes.spines.top": False, "axes.spines.right": False,
                         "figure.dpi": 130, "savefig.dpi": 180})
    base = summary[summary.scenario == "baseline"].set_index("policy").loc[list(POLICIES)]
    fig, ax = plt.subplots(1, 3, figsize=(13.4, 4.2))
    x = np.arange(len(POLICIES))
    ax[0].bar(x, base.expected_day7_accuracy, color=[COLORS[p] for p in POLICIES])
    ax[0].set_ylabel("Expected day-7 unaided accuracy (%)")
    ax[0].set_ylim(0, max(base.expected_day7_accuracy) * 1.25)
    ax[1].bar(x, base.optional_interruptions, color=[COLORS[p] for p in POLICIES])
    ax[1].set_ylabel("Optional interruptions per learner")
    d, lo, hi = (base["policy_net_utility" + suffix].to_numpy() for suffix in ["_delta", "_delta_lo", "_delta_hi"])
    ax[2].bar(x, d, color=[COLORS[p] for p in POLICIES])
    ax[2].errorbar(x, d, yerr=[d - lo, hi - d], fmt="none", ecolor="#222222", capsize=4)
    ax[2].axhline(0, color="#888888", lw=0.8)
    ax[2].set_ylabel("Net utility vs no interruption\n(correct-item equivalents)")
    for a in ax:
        a.set_xticks(x, ["None", "Fixed", "Heuristic", "Myopic", "Stopping"], rotation=22)
        a.grid(axis="y", alpha=0.16)
        a.set_axisbelow(True)
    fig.suptitle("Synthetic Nabu: learning, interruption burden, and assumed utility", fontsize=14, weight="bold")
    fig.text(.5, .01, f"{int(base.n.iloc[0])} synthetic learners; six short sessions; no real-learner claims. Error bars: paired bootstrap across simulated learners.", ha="center", fontsize=9)
    fig.tight_layout(rect=[0, .045, 1, .92])
    fig.savefig(out / "01_learning_burden.png")
    fig.savefig(out / "01_learning_burden.pdf")
    plt.close(fig)

    fig, ax = plt.subplots(1, 2, figsize=(11.5, 4.6))
    names = ["cost_0.4", "baseline", "cost_2.5", "cost_5.0"]
    multipliers = [0.4, 1., 2.5, 5.]
    for p in POLICIES:
        rows = summary[summary.policy == p].set_index("scenario").loc[names]
        ax[0].plot(multipliers, rows.policy_net_utility_delta, "o-", color=COLORS[p], label=LABELS[p])
        ax[1].plot(multipliers, rows.optional_interruptions, "o-", color=COLORS[p])
    ax[0].axhline(0, color="#888888", lw=0.8)
    ax[0].set_ylabel("Net utility vs no interruption")
    ax[1].set_ylabel("Optional interruptions per learner")
    for a in ax:
        a.set_xlabel("True and assumed interruption-cost multiplier")
        a.grid(alpha=0.15)
    ax[0].legend(frameon=False, fontsize=9)
    fig.suptitle("A stopping rule is only as useful as its costs and effects", fontsize=14, weight="bold")
    fig.text(.5, .015, "Invented utility: expected day-7 correct items minus time/disruption costs. No engagement reward.", ha="center", fontsize=9)
    fig.tight_layout(rect=[0, .045, 1, .93])
    fig.savefig(out / "02_cost_sensitivity.png")
    fig.savefig(out / "02_cost_sensitivity.pdf")
    plt.close(fig)

    names = ["baseline", "miss_effect", "miss_forgetting", "miss_cost", "miss_correlated", "miss_assistance", "miss_combined"]
    titles = ["Baseline", "Weaker effects", "Faster forgetting", "Underpriced costs", "Correlated answers", "Stronger assistance", "Combined mismatch"]
    fig, ax = plt.subplots(1, 2, figsize=(13, 5.2))
    for i, p in enumerate(POLICIES[1:]):
        rows = summary[summary.policy == p].set_index("scenario").loc[names]
        offsets = np.arange(len(names)) + (i - 1.5) * .19
        ax[0].barh(offsets, rows.policy_net_utility_delta, height=.17, color=COLORS[p], label=LABELS[p])
        ax[1].plot(rows.preaction_expected_kl, np.arange(len(names)), "o-", color=COLORS[p], label=LABELS[p])
    for a in ax:
        a.set_yticks(np.arange(len(names)), titles)
        a.invert_yaxis()
        a.grid(axis="x", alpha=.15)
    ax[0].axvline(0, color="#777777", lw=.8)
    ax[0].set_xlabel("Net utility vs no interruption")
    ax[1].set_xlabel("Pre-action expected excess log loss (nats)")
    handles, legend_labels = ax[0].get_legend_handles_labels()
    fig.legend(handles, legend_labels, frameon=False, fontsize=9,
               loc="lower center", bbox_to_anchor=(.5, .055), ncol=4)
    fig.suptitle("Misspecification stress test: utility and prediction are different targets", fontsize=14, weight="bold")
    fig.text(.5, .015, "Every condition reuses the same indexed worlds. Higher utility and lower log loss are preferable under the stated assumptions.", ha="center", fontsize=9)
    fig.tight_layout(rect=[0, .13, 1, .93])
    fig.savefig(out / "03_misspecification.png")
    fig.savefig(out / "03_misspecification.pdf")
    plt.close(fig)

    names = ["baseline", "feedback_2days", "feedback_7days", "return_0.82", "miss_combined"]
    titles = ["Baseline", "2-day feedback", "7-day feedback", "Lower return", "Combined mismatch"]
    fig, ax = plt.subplots(1, 2, figsize=(11.7, 4.6))
    for p in POLICIES:
        rows = summary[summary.policy == p].set_index("scenario").loc[names]
        ax[0].plot(np.arange(5), rows.expected_day7_accuracy, "o-", color=COLORS[p], label=LABELS[p])
        ax[1].plot(np.arange(5), 100 * rows.assessment_observed, "o-", color=COLORS[p])
    for a in ax:
        a.set_xticks(np.arange(5), titles, rotation=20, ha="right")
        a.grid(alpha=.15)
    ax[0].set_ylabel("Full-cohort expected day-7 accuracy (%)")
    ax[1].set_ylabel("Observed day-7 assessment (%)")
    ax[0].legend(frameon=False, fontsize=8)
    fig.suptitle("Delayed observations and selective return change what can be learned", fontsize=14, weight="bold")
    fig.tight_layout(rect=[0, .02, 1, .92])
    fig.savefig(out / "04_delay_dropout.png")
    fig.savefig(out / "04_delay_dropout.pdf")
    plt.close(fig)


def invariants(base):
    cfg = replace(base, learners=12)
    w = world(cfg)
    a, decisions = run_policy(cfg, w, "stopping_3", True)
    b, _ = run_policy(cfg, w, "stopping_3", False)
    pd.testing.assert_frame_equal(a, b)
    assert a.max_optional_in_session.max() <= cfg.max_optional_per_session
    assert a.optional_interruptions.max() <= cfg.sessions * cfg.max_optional_per_session
    none, _ = run_policy(cfg, w, "no_interruption")
    assert (none.optional_interruptions == 0).all()
    assert (none.extra_seconds == 0).all()
    # Silence/exposure has no likelihood update. Predicted forgetting or modeled
    # incidental learning may change a prior; observational certainty must not.
    belief = Belief(w["prior"], cfg)
    before = belief.w.copy()
    belief.decay(1.)
    belief.learn(0, PASSIVE, np.ones(cfg.learners, bool))
    np.testing.assert_array_equal(before, belief.w)
    # An assisted success is less discriminating than an unaided success.
    low, high = .1, .9
    assisted_lr = response_probability(high, 0, .75) / response_probability(low, 0, .75)
    unaided_lr = response_probability(high, 0) / response_probability(low, 0)
    assert assisted_lr < unaided_lr
    # Generated worlds and future responses never enter the policy interface.
    import inspect
    params = inspect.signature(select_actions).parameters
    assert not ({"w", "world", "true_state", "terminal_u", "response_u"} & set(params))
    policy_code = inspect.getsource(select_actions) + inspect.getsource(candidate_values)
    assert ".true_" not in policy_code and 'w["' not in policy_code
    # Sensitivity scenario does not alter the exogenous case/randomness bank.
    altered = world(replace(cfg, true_cost=5., true_effect=.4))
    for key in w:
        np.testing.assert_array_equal(w[key], altered[key])
    # Correlated Bernoulli noise and a policy's action effects have distinct data
    # channels; delayed responses are absent from weights until their due time.
    delayed = Belief(w["prior"], replace(cfg, observation_delay_days=2.))
    start = delayed.w.copy()
    delayed.schedule_observation(0, 1, np.ones(cfg.learners, bool), np.ones(cfg.learners, bool), 0.)
    delayed.deliver(1.)
    np.testing.assert_array_equal(start, delayed.w)
    delayed.deliver(2.)
    assert not np.allclose(start, delayed.w)
    return ["Deterministic rerun", "Shared indexed worlds across arms/scenarios",
            "Eligibility, 90-second cooldown and per-session budget enforced",
            "No-interruption arm has zero optional actions/cost",
            "Non-click/exposure does not update likelihood weights",
            "Assisted success has weaker evidence likelihood ratio",
            "Policy signature excludes true states and future random outcomes",
            "Delayed observation updates occur only when due"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--learners", type=int, default=192)
    parser.add_argument("--output", type=Path, default=ROOT / "outputs")
    args = parser.parse_args()
    if args.learners < 12:
        parser.error("Use at least 12 synthetic learners")
    cfg = Config(learners=args.learners)
    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    checks = invariants(cfg)
    configs = scenarios(cfg)
    (out / "configurations.json").write_text(json.dumps({n: asdict(c) for n, c in configs.items()}, indent=2) + "\n")
    w = world(cfg)
    results = []
    decisions = []
    for name, config in configs.items():
        for policy in POLICIES:
            result, trace = run_policy(config, w, policy, keep_decisions=name == "baseline")
            result["scenario"] = name
            results.append(result)
            decisions.extend(trace)
        print(f"Completed {name}", flush=True)
    frame = pd.concat(results, ignore_index=True)
    summary = summarize(frame, cfg)
    frame.to_csv(out / "per_learner_results.csv", index=False)
    summary.to_csv(out / "summary.csv", index=False)
    (out / "summary.json").write_text(summary.to_json(orient="records", indent=2) + "\n")
    pd.DataFrame(decisions).to_csv(out / "baseline_decision_trace.csv", index=False)
    # Isolate timing from candidate generation, action choice and utility model.
    rng = np.random.default_rng(cfg.seed + 991)
    boot = rng.integers(0, cfg.learners, (1000, cfg.learners))
    ablations = []
    for name, group in frame.groupby("scenario", sort=False):
        stop = group[group.policy == "stopping_3"].sort_values("learner")
        greedy = group[group.policy == "myopic_value"].sort_values("learner")
        row = {"scenario": name, "comparison": "stopping_3 minus myopic_value"}
        for metric in ["expected_day7_accuracy", "policy_net_utility", "optional_interruptions", "extra_seconds"]:
            delta = stop[metric].to_numpy() - greedy[metric].to_numpy()
            samples = delta[boot].mean(1)
            row[metric + "_delta"] = delta.mean()
            row[metric + "_lo"] = np.quantile(samples, .025)
            row[metric + "_hi"] = np.quantile(samples, .975)
        ablations.append(row)
    pd.DataFrame(ablations).to_csv(out / "timing_ablation.csv", index=False)
    make_plots(summary, out)
    environment = {"python": __import__("sys").version, "numpy": np.__version__,
                   "pandas": pd.__version__, "matplotlib": matplotlib.__version__,
                   "seed": cfg.seed, "checks_passed": checks,
                   "source_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                   "simulation_only": True}
    (out / "verification.json").write_text(json.dumps(environment, indent=2) + "\n")
    base = summary[summary.scenario == "baseline"]
    print(base[["policy", "expected_day7_accuracy", "optional_interruptions", "extra_seconds",
                "policy_net_utility_delta", "policy_net_utility_delta_lo", "policy_net_utility_delta_hi",
                "preaction_brier", "preaction_logloss", "assessment_observed"]].to_string(index=False))
    print("Invariant checks:", len(checks), "passed")


if __name__ == "__main__":
    main()
