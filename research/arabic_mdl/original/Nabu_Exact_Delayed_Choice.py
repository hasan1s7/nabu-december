#!/usr/bin/env python3
"""Exact, invented decision example: later choice, calibration, and cost context.

All world probabilities and utility calculations use Fraction. No simulation,
random seed, training, learner data, timing optimization, or paper solver is used.
Matplotlib is needed only for the two plots; all other imports are stdlib.
"""

import argparse
import csv
import itertools
import json
import math
from fractions import Fraction as F
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


# X=0: needs explanation; X=1: ready for retrieval. S uses the same labels.
PAYOFFS = {"E": (F(4), F(1)), "R": (F(-1), F(5))}
IRRELEVANT = {"E": (F(4), F(3)), "R": (F(1), F(0))}
ACTIONS = ("E", "R")
CANCEL_ACTIONS = ("E", "R", "cancel")
QS = [F(100 + i, 200) for i in range(101)]
Q_REF = F(4, 5)
BUSY_COST = F(8)


def worlds(q):
    """The 8 (X, S, Z) worlds; X and independent busy flag Z have prior 1/2."""
    return [(x, s, z, (q if s == x else 1 - q) / 4)
            for x, s, z in itertools.product(range(2), repeat=3)]


def observation(w, view):
    return {"none": (), "signal": (w[1],), "signal_busy": (w[1], w[2])}[view]


def utility(w, action, payoffs=PAYOFFS, busy_cost=F(0)):
    return F(0) if action == "cancel" else payoffs[action][w[0]] - busy_cost * w[2]


def choose_policy(model_worlds, view, actions=ACTIONS, payoffs=PAYOFFS, busy_cost=F(0)):
    """Optimize only over observable keys, using the model's posterior."""
    policy, scores = {}, {}
    for key in sorted({observation(w, view) for w in model_worlds if w[3]}):
        group = [w for w in model_worlds if observation(w, view) == key]
        mass = sum(w[3] for w in group)
        scores[key] = {a: sum(w[3] * utility(w, a, payoffs, busy_cost)
                              for w in group) / mass for a in actions}
        policy[key] = max(actions, key=lambda a: scores[key][a])
    return policy, scores


def evaluate(actual_worlds, view, policy, payoffs=PAYOFFS, busy_cost=F(0)):
    return sum(w[3] * utility(w, policy[observation(w, view)], payoffs, busy_cost)
               for w in actual_worlds)


def exhaustive_best(actual_worlds, view, actions=ACTIONS, payoffs=PAYOFFS, busy_cost=F(0)):
    keys = sorted({observation(w, view) for w in actual_worlds})
    return max(evaluate(actual_worlds, view, dict(zip(keys, choices)), payoffs, busy_cost)
               for choices in itertools.product(actions, repeat=len(keys)))


def prediction(actual_worlds, view):
    """Posterior on X and expected base-2 log loss; never feeds X into a policy."""
    beliefs = {}
    for key in sorted({observation(w, view) for w in actual_worlds}):
        group = [w for w in actual_worlds if observation(w, view) == key]
        mass = sum(w[3] for w in group)
        beliefs[key] = tuple(sum(w[3] for w in group if w[0] == x) / mass
                            for x in range(2))
    loss = -sum(float(w[3]) * math.log2(float(beliefs[observation(w, view)][w[0]]))
                for w in actual_worlds if w[3])
    return beliefs, loss


def h2(q):
    return -sum(float(p) * math.log2(float(p)) for p in (q, 1 - q) if p)


def number(value):
    return {"exact": str(value), "value": float(value)}


def describe_policy(policy, scores):
    return [{"observation": list(key), "action": policy[key],
             "conditional_action_values": {a: number(v) for a, v in scores[key].items()}}
            for key in sorted(policy)]


def build_results():
    fixed, fixed_scores = choose_policy(worlds(Q_REF), "none")
    miscalibrated, _ = choose_policy(worlds(Q_REF), "signal")
    rows = []
    for q in QS:
        ws = worlds(q)
        calibrated, _ = choose_policy(ws, "signal")
        irrelevant, _ = choose_policy(ws, "signal", payoffs=IRRELEVANT)
        baseline = evaluate(ws, "none", fixed)
        late = evaluate(ws, "signal", calibrated)
        wrong = evaluate(ws, "signal", miscalibrated)
        irrelevant_value = evaluate(ws, "signal", irrelevant, IRRELEVANT)
        rows.append({"q": q, "fixed_value": baseline, "calibrated_value": late,
                     "calibrated_gain": late - baseline, "miscalibrated_value": wrong,
                     "miscalibrated_gain": wrong - baseline, "signal_entropy_bits": h2(q),
                     "mutual_information_bits": 1 - h2(q),
                     "irrelevant_value": irrelevant_value,
                     "irrelevant_gain": irrelevant_value - F(7, 2),
                     "action_S0": calibrated[(0,)], "action_S1": calibrated[(1,)]})

    ws = worlds(Q_REF)
    full, full_scores = choose_policy(ws, "signal_busy", CANCEL_ACTIONS, busy_cost=BUSY_COST)
    compressed, compressed_scores = choose_policy(ws, "signal", CANCEL_ACTIONS, busy_cost=BUSY_COST)
    full_value = evaluate(ws, "signal_busy", full, busy_cost=BUSY_COST)
    compressed_value = evaluate(ws, "signal", compressed, busy_cost=BUSY_COST)
    full_beliefs, full_loss = prediction(ws, "signal_busy")
    compressed_beliefs, compressed_loss = prediction(ws, "signal")

    checks = []
    def check(name, condition):
        if not condition:
            raise AssertionError(name)
        checks.append({"check": name, "passed": True})

    check("Each grid point enumerates 8 worlds with normalized nonnegative probabilities",
          all(len(worlds(q)) == 8 and sum(w[3] for w in worlds(q)) == 1
              and all(w[3] >= 0 for w in worlds(q)) for q in QS))
    check("X, S, Z each have balanced marginals; realized signal accuracy equals q",
          all(all(sum(w[3] for w in worlds(q) if w[i] == 0) == F(1, 2) for i in range(3))
              and sum(w[3] for w in worlds(q) if w[0] == w[1]) == q for q in QS))
    check("Early commitment chooses E: value 5/2 versus R value 2",
          fixed == {(): "E"} and fixed_scores[()] == {"E": F(5, 2), "R": F(2)})
    check("Calibrated policy matches exhaustive search over all 4 signal policies",
          all(r["calibrated_value"] == exhaustive_best(worlds(r["q"]), "signal") for r in rows))
    check("Correctly modeled later choice weakly dominates early commitment on the entire grid",
          all(r["calibrated_value"] >= r["fixed_value"] for r in rows))
    check("Enumerated calibrated values equal independent formula max(5/2, 9q/2)",
          all(r["calibrated_value"] == max(F(5, 2), F(9, 2) * r["q"]) for r in rows))
    check("An uninformative signal is ignored: q=1/2 chooses E for both observations",
          rows[0]["calibrated_value"] == F(5, 2) and rows[0]["action_S0"] == rows[0]["action_S1"] == "E")
    threshold_policy, _ = choose_policy(worlds(F(5, 9)), "signal")
    check("At q=5/9 the action-switch tie retains E and value 5/2",
          threshold_policy == {(0,): "E", (1,): "E"}
          and evaluate(worlds(F(5, 9)), "signal", threshold_policy) == F(5, 2))
    ref = next(r for r in rows if r["q"] == Q_REF)
    check("At q=4/5 calibrated value is 18/5 and gain is 11/10",
          ref["calibrated_value"] == F(18, 5) and ref["calibrated_gain"] == F(11, 10))
    check("At q=1 the value is 9/2 and all calibrated values remain below this limit",
          rows[-1]["calibrated_value"] == F(9, 2)
          and all(r["calibrated_value"] <= F(9, 2) for r in rows))
    check("Assumed accuracy 4/5 chooses E on S=0 and R on S=1",
          miscalibrated == {(0,): "E", (1,): "R"})
    check("Miscalibration at true q=1/2 yields 9/4, losing 1/4 against commitment",
          rows[0]["miscalibrated_value"] == F(9, 4) and rows[0]["miscalibrated_gain"] == F(-1, 4))
    check("Correctly assumed q=4/5 has no calibration loss",
          ref["miscalibrated_value"] == ref["calibrated_value"])
    check("In the alternative matrix E dominates R by 3 in either hidden state",
          all(IRRELEVANT["E"][x] - IRRELEVANT["R"][x] == 3 for x in range(2)))
    check("When action ranking is constant every accuracy yields value 7/2 and zero decision gain",
          all(r["irrelevant_value"] == F(7, 2) and r["irrelevant_gain"] == 0 for r in rows))
    check("Information rises monotonically from 0 to 1 bit across the sweep",
          rows[0]["mutual_information_bits"] == 0 and rows[-1]["mutual_information_bits"] == 1
          and all(a["mutual_information_bits"] <= b["mutual_information_bits"]
                  for a, b in zip(rows, rows[1:])))
    check("Both compression policies have exactly E/R/cancel as available actions",
          all(set(v) == set(CANCEL_ACTIONS) for v in list(full_scores.values()) + list(compressed_scores.values())))
    check("Full context cancels when busy and follows the signal when quiet",
          full == {(0, 0): "E", (0, 1): "cancel", (1, 0): "R", (1, 1): "cancel"})
    check("Compressed context cancels for either signal", compressed == {(0,): "cancel", (1,): "cancel"})
    check("Full context utility is 9/5 and compressed utility is zero",
          full_value == F(9, 5) and compressed_value == 0)
    check("Compression values match exhaustive search over 81 and 9 observable policies",
          full_value == exhaustive_best(ws, "signal_busy", CANCEL_ACTIONS, busy_cost=BUSY_COST)
          and compressed_value == exhaustive_best(ws, "signal", CANCEL_ACTIONS, busy_cost=BUSY_COST))
    check("Dropping independent Z preserves every posterior on X exactly",
          all(full_beliefs[(s, z)] == compressed_beliefs[(s,)] for s, z in itertools.product(range(2), repeat=2)))
    check("Both prediction log losses equal h2(4/5)=0.7219280948873623 bits",
          math.isclose(full_loss, compressed_loss, abs_tol=1e-14)
          and math.isclose(full_loss, h2(Q_REF), abs_tol=1e-14)
          and math.isclose(full_loss, 0.7219280948873623, abs_tol=1e-14))

    summary = {
        "method": "Exact enumeration with rational probabilities and utilities; entropy uses floating point.",
        "scope": ["Invented net utility units, not measured learning or retention.",
                  "Fixed delivery time and commitment window; timing is not optimized.",
                  "Policies observe only S, optionally Z, never hidden X.",
                  "S is a measurement with no teaching or state-changing effect.",
                  "No simulation, random seed, training, hyperparameter tuning, or paper numerical solution.",
                  "Cancellation and busy costs are explicit product-inspired extensions, not claims about a paper."],
        "settings": {"prior_X0": "1/2", "busy_probability": "1/2", "assumed_q_for_miscalibrated_policy": "4/5",
                     "grid": {"start": "1/2", "stop": "1", "step": "1/200", "points": len(QS)},
                     "payoff_rows_X0_X1_columns_E_R": [[4, -1], [1, 5]],
                     "irrelevant_payoff_rows_X0_X1_columns_E_R": [[4, 1], [3, 0]]},
        "primary": {"common_action_set": list(ACTIONS), "fixed_policy": describe_policy(fixed, fixed_scores),
                    "switch_threshold_q": "5/9", "calibrated_value_formula": "max(5/2, (9/2)*q)",
                    "q_0_8_value": number(ref["calibrated_value"]), "q_0_8_gain": number(ref["calibrated_gain"]),
                    "q_0_5_correct_value": number(rows[0]["calibrated_value"]),
                    "q_0_5_miscalibrated_value": number(rows[0]["miscalibrated_value"]),
                    "q_0_5_miscalibrated_loss": number(-rows[0]["miscalibrated_gain"])},
        "compression": {"q": "4/5", "common_action_set": list(CANCEL_ACTIONS), "busy_cost": 8,
                        "cancel_utility": 0, "both_choose_at": "same fixed delivery time",
                        "full_policy": describe_policy(full, full_scores),
                        "compressed_policy": describe_policy(compressed, compressed_scores),
                        "full_value": number(full_value), "compressed_value": number(compressed_value),
                        "full_prediction_logloss_bits": full_loss, "compressed_prediction_logloss_bits": compressed_loss},
        "verification": {"passed": len(checks), "checks": checks}}
    world_rows = [{"X": w[0], "S": w[1], "Z_busy": w[2], "probability_exact": str(w[3]),
                   "probability": float(w[3]), "posterior_X0": float(compressed_beliefs[(w[1],)][0]),
                   "full_action": full[(w[1], w[2])], "compressed_action": compressed[(w[1],)],
                   "full_utility": float(utility(w, full[(w[1], w[2])], busy_cost=BUSY_COST)),
                   "compressed_utility": float(utility(w, compressed[(w[1],)], busy_cost=BUSY_COST))} for w in ws]
    return rows, summary, world_rows


def write_csv(path, rows):
    with path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows({k: float(v) if isinstance(v, F) else v for k, v in row.items()} for row in rows)


def make_plots(rows, summary, out):
    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.spines.top": False,
                         "axes.spines.right": False, "axes.titleweight": "bold", "savefig.facecolor": "white"})
    blue, red, gold, grey = "#1769A6", "#B34536", "#AD7A00", "#6C7785"
    q = [float(r["q"]) for r in rows]
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(12, 4.8))
    ax.plot(q, [float(r["fixed_value"]) for r in rows], color=grey, lw=2, ls=":", label="Choose E before the signal")
    ax.plot(q, [float(r["calibrated_value"]) for r in rows], color=blue, lw=2.6, label="Choose later, correct accuracy")
    ax.plot(q, [float(r["miscalibrated_value"]) for r in rows], color=red, lw=1.8, ls="--", label="Choose later, assume q = 0.8")
    ax.scatter([0.8, 0.5], [3.6, 2.25], color=[blue, red], s=32, zorder=5)
    ax.annotate("q = 0.8: value 3.6\nGain over commitment: 1.1", (0.8, 3.6), (0.58, 3.85),
                arrowprops={"arrowstyle": "-", "color": blue}, fontsize=9)
    ax.annotate("Uninformative signal:\nmiscalibrated value 2.25", (0.5, 2.25), (0.58, 2.12),
                arrowprops={"arrowstyle": "-", "color": red}, fontsize=9)
    ax.set(title="Later choice and calibration", xlabel="True signal accuracy q", ylabel="Expected invented utility", ylim=(1.95, 4.75))
    ax.legend(loc="upper left", fontsize=8.5, frameon=False)
    info = [r["mutual_information_bits"] for r in rows]
    bx.plot(info, [float(r["calibrated_gain"]) for r in rows], color=blue, lw=2.6, label="Original payoffs: action can change")
    bx.plot(info, [float(r["irrelevant_gain"]) for r in rows], color=gold, lw=2.5, label="Alternative payoffs: E always dominates")
    bx.set(title="Information and decision gain", xlabel="Mutual information I(X; S), bits",
           ylabel="Gain from observing the signal", ylim=(-0.1, 2.2))
    bx.legend(loc="upper left", fontsize=8.5, frameon=False)
    for axis in (ax, bx):
        axis.grid(axis="y", alpha=0.18)
    fig.suptitle("A fixed delivery time: only the time of action choice changes", fontsize=14, weight="bold")
    fig.text(0.5, 0.02, "Exact enumeration • Invented utilities • Signals do not teach or alter the state • No hidden-state oracle", ha="center", fontsize=9, color=grey)
    fig.tight_layout(rect=(0, 0.06, 1, 0.94))
    fig.savefig(out / "delayed_choice_accuracy.png", dpi=180)
    plt.close(fig)

    c = summary["compression"]
    fig, axes = plt.subplots(1, 2, figsize=(10.5, 4.8))
    labels = ["Signal + busy flag", "Signal only"]
    values = [[c["full_value"]["value"], c["compressed_value"]["value"]],
              [c["full_prediction_logloss_bits"], c["compressed_prediction_logloss_bits"]]]
    for axis, vals in zip(axes, values):
        bars = axis.bar(labels, vals, color=[blue, grey], width=0.57, zorder=3)
        axis.bar_label(bars, labels=[f"{v:.3f}" for v in vals], padding=6, fontsize=11, weight="bold")
        axis.grid(axis="y", alpha=0.18, zorder=0)
    axes[0].set(title="Decision value", ylabel="Expected invented utility", ylim=(0, 2.3))
    axes[1].set(title="Prediction quality on hidden X", ylabel="Expected log loss, bits (lower is better)", ylim=(0, 1.05))
    fig.suptitle("Prediction quality alone does not establish control sufficiency", fontsize=14, weight="bold")
    fig.text(0.5, 0.09, "Both policies choose at delivery from E, R, or cancel. Signal accuracy q = 0.8.", ha="center", fontsize=10)
    fig.text(0.5, 0.035, "8 exact worlds • Busy probability 1/2, independent of X • E/R cost 8 when busy • Cancel pays 0", ha="center", fontsize=9, color=grey)
    fig.tight_layout(rect=(0, 0.14, 1, 0.94))
    fig.savefig(out / "compression_context.png", dpi=180)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    rows, summary, world_rows = build_results()
    write_csv(args.output_dir / "accuracy_sweep.csv", rows)
    write_csv(args.output_dir / "compression_worlds.csv", world_rows)
    (args.output_dir / "results.json").write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    make_plots(rows, summary, args.output_dir)
    print(json.dumps({"output_dir": str(args.output_dir), "checks_passed": summary["verification"]["passed"],
                      "q_0_8_delayed_value": summary["primary"]["q_0_8_value"],
                      "q_0_8_gain": summary["primary"]["q_0_8_gain"],
                      "q_0_5_miscalibrated_value": summary["primary"]["q_0_5_miscalibrated_value"],
                      "compression_full_value": summary["compression"]["full_value"],
                      "compression_compressed_value": summary["compression"]["compressed_value"],
                      "both_logloss_bits": summary["compression"]["full_prediction_logloss_bits"]}, indent=2))


if __name__ == "__main__":
    main()
