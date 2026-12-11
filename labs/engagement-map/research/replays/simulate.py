"""Replay two item schedulers against matched, entirely synthetic learners. Python 3.9+."""
import argparse
import json
import math
import random
from pathlib import Path

CHECKS = [2, 7, 30, 90, 180]
TERMS = ["aguantar", "prestar", "volver", "quedar", "acordarse", "pedir", "llevar", "faltar"]
MODES = ["recognition", "recall", "recall", "covert", "production"]
GROUPS = [
    ("Regular reader", .56, .03, -.1),
    ("Intermittent reader", .26, .07, .05),
    ("Frequent reader with input friction", .56, .23, -.1),
]
ARMS = {"fixed": "Fixed rotation", "history": "Recall-history rotation"}
SCENARIOS = {"base": (1, 1), "fast_forgetting": (.45, 1), "higher_response_friction": (1, 2)}
PROFILE_IDS = [0, 1, 2]


def logistic(x):
    return 1 / (1 + math.exp(-x))


class Item:
    def __init__(self, base, half_life):
        self.base = base
        self.half_life = half_life
        self.durable = [0., 0., 0.]
        self.fast = [0., 0., 0.]
        self.last = 0
        self.count = 0
        self.last_practice = -3
        self.last_scored_probe = -1
        self.last_result = None

    def decay(self, day):
        factor = 2 ** (-(day - self.last) / self.half_life)
        self.fast = [x * factor for x in self.fast]
        self.last = day

    def chances(self, day):
        self.decay(day)
        return [logistic(x + y + z) for x, y, z in zip(self.base, self.durable, self.fast)]

    def practice(self, gains):
        self.fast = [v + gain * (1 - min(v, 3.) / 4.) for v, gain in zip(self.fast, gains)]
        self.durable = [v + .135 * gain * (1 - min(v, 2.) / 2.) for v, gain in zip(self.durable, gains)]


def observe(mode, chances, u, friction, friction_scale, item_id):
    recognition, retrieval, composition = chances
    blocked = min(.85, friction * friction_scale)
    if mode == "recognition":
        success = u[0] < .25 + .75 * recognition
        return ("Selected correct" if success else "Selected distractor", [.46, .08, .02],
                "The target appears among four options. Record recognition in this format.")
    if mode == "covert":
        reported = u[0] < .35 + .55 * retrieval
        return ("Reported remembered" if reported else "Reported unsure", [.29, .17, .04],
                "A silent attempt followed by reveal and self-rating. The answer was never committed.")
    if u[1] < blocked:
        return ("Input unavailable", [.03, .01, 0.], "The input channel failed. No scored attempt.")
    if mode == "production":
        success = u[0] < retrieval * (.4 + .6 * composition)
        return ("Accepted in context" if success else "Use needs review", [.17, .28, .64],
                "A new sentence samples selection of a form and its use. Keep a separate production record.")
    if u[2] < .11:
        return ("Hint before commitment", [.36, .21, .08], "The first letter was requested before a response. Store assisted practice.")
    if u[3] < .055:
        return ("Unresolved scoring", [.14, .14, .04], "The form needs adjudication. Hold the recall observation open.")
    # A plausible answer can be reconstructed from a cue without the posited retrieval process.
    reconstructed = u[4] < (.08 if item_id % 3 == 0 else .025)
    success = (u[0] < retrieval or reconstructed) and u[5] > .035
    return ("Accepted unaided" if success else "Unaided miss",
            [.19, .64 if success else .40, .12],
            "Fresh meaning cue, target hidden, open answer locked before feedback.")


def choose(items, arm, index, day, excluded):
    if arm == "fixed":
        return index % len(items)
    def priority(i):
        item = items[i]
        # Rank from observable practice history only. A recent miss shortens the review interval.
        gap = day - item.last_practice
        if item.last_result is False:
            gap *= 1.55
        if item.last_scored_probe < 0:
            gap += 2.5
        return (gap, -item.count, -((i - index) % len(items)))
    return max((i for i in range(len(items)) if i not in excluded), key=priority)


def checkpoint(item, day, draws, available, friction, scale, index):
    if not available:
        return None, "Missed check-in"
    if draws[1] < min(.85, friction * scale):
        return None, "Input unavailable"
    if draws[2] < .035:
        return None, "Unresolved scoring"
    retrieve = item.chances(day)[1]
    # Pressure of fresh phrasing and observable output errors.
    accepted = (draws[0] < .93 * retrieve or draws[3] < (.055 if index % 3 == 0 else .018)) and draws[4] > .025
    # A test can strengthen memory, even without feedback or adaptation.
    item.practice([.02, .16 if accepted else .07, .015])
    return accepted, "Accepted unaided" if accepted else "Unaided miss"


def person(pid, seed, scenario):
    rng = random.Random(seed * 8191 + pid)
    label, attend, friction, bias = GROUPS[pid % len(GROUPS)]
    ability = rng.gauss(bias, .65)
    fluency = rng.gauss(0, .4)
    forget, friction_scale = SCENARIOS[scenario]
    persistence = rng.uniform(.85, 1.15)
    lifetime = rng.randint(24, 160) if rng.random() < (.23 if pid % 3 == 1 else .11) else 181
    difficulty = [.10, -.35, -.25, .40, .60, -.15, .15, .35]
    worlds = {arm: [] for arm in ARMS}
    for diff in difficulty:
        item_bias = ability - diff + rng.gauss(0, .35)
        base = [item_bias + .45, item_bias - 1.2 + rng.gauss(0,.26), item_bias - .8 + fluency]
        half_life = rng.uniform(8, 18) * persistence * forget
        for arm in ARMS:
            worlds[arm].append(Item(base, half_life))
    audits = {arm: {d: [] for d in CHECKS} for arm in ARMS}
    events, slots = [], 0
    def add(day, task, outcome, detail):
        if pid in PROFILE_IDS and scenario == "base":
            events.append(dict(day=day, term=TERMS[0], task=task, outcome=outcome, detail=detail))
    for day in range(CHECKS[-1]+1):
        if day in CHECKS:
            available = rng.random() < (.93 if pid % 3 != 1 else .77) and day < lifetime
            for i in range(len(TERMS)):
                draws = [rng.random() for _ in range(5)]
                for arm, items in worlds.items():
                    result, status = checkpoint(items[i],day,draws,available,friction,friction_scale,i)
                    audits[arm][day].append(result)
                    if arm == "history" and i == 0:
                        add(day,"Held-out recall check",status,"A new meaning cue, hidden Spanish target, first committed answer. The scheduler cannot see this check.")
        if day > 173 or day >= lifetime or rng.random() >= attend * persistence:
            continue
        excluded = {arm: set() for arm in ARMS}
        for _ in range(2):
            mode = rng.choice(MODES)
            u = [rng.random() for _ in range(6)]
            for arm, items in worlds.items():
                i = choose(items,arm,slots,day,excluded[arm])
                excluded[arm].add(i)
                item = items[i]
                chances = item.chances(day)
                outcome, gains, note = observe(mode,chances,u,friction,friction_scale,i)
                item.practice(gains)
                item.count += 1
                item.last_practice = day
                if mode == "recall" and outcome in ("Accepted unaided","Unaided miss"):
                    item.last_scored_probe, item.last_result = day, outcome == "Accepted unaided"
                if arm == "history" and i == 0:
                    add(day,mode.capitalize()+" practice",outcome,note)
            slots += 1
    return audits, slots, events


def aggregate(rows):
    offered = sum(len(r) for r in rows)
    scored = sum(v is not None for r in rows for v in r)
    correct = sum(v is True for r in rows for v in r)
    return dict(offered=offered, scored=scored, correct=correct, rate=correct/scored if scored else None,
                lower=correct/offered, upper=(correct + offered-scored)/offered)


def paired_interval(endpoints, seed):
    rng = random.Random(seed + 997)
    # Paired attendance and scoring-availability draws give exactly the same valid masks.
    assert all(all((a is None)==(b is None) for a,b in zip(fixed,history)) for fixed,history in endpoints)
    rows = [(sum((int(b)-int(a)) for a,b in zip(fixed,history) if a is not None),
             sum(a is not None for a in fixed)) for fixed,history in endpoints]
    def difference(sample):
        den = sum(n for _,n in sample)
        return sum(d for d,_ in sample) / den if den else None
    values = [difference(rng.choices(rows,k=len(rows))) for _ in range(600)]
    values = sorted(v for v in values if v is not None)
    return dict(difference=difference(rows),low=values[int(.025*len(values))] if values else None,
                high=values[min(len(values)-1,int(.975*len(values)))] if values else None)


def run(n, seed):
    output = dict(seed=seed,n=n,weeks=round(180/7,1),days=180,items=len(TERMS),arms=[],contrast={},
                  profiles=[],sensitivity=[],dataKind="Entirely synthetic")
    for scenario in SCENARIOS:
        records = [person(pid,seed,scenario) for pid in range(n)]
        used = sum(row[1] for row in records)
        rates = {}
        for arm, label in ARMS.items():
            series = [dict(day=d,**aggregate([r[0][arm][d] for r in records])) for d in CHECKS]
            rates[arm] = series[-1]["rate"]
            if scenario == "base":
                output["arms"].append(dict(id=arm,label=label,series=series,final=series[-1],practiceSlots=used))
        endpoints = [(r[0]["fixed"][180],r[0]["history"][180]) for r in records]
        comparison = paired_interval(endpoints,seed)
        if scenario == "base":
            output["contrast"] = comparison
            for pid in PROFILE_IDS:
                events = records[pid][2]
                output["profiles"].append(dict(id="P"+str(pid+1),label=GROUPS[pid][0],
                    description="Preselected synthetic participant. Every logged event for aguantar under the history schedule.",
                    arm="history", events=events))
        output["sensitivity"].append(dict(scenario=scenario,rates=rates,**comparison))
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--learners",type=int,default=600)
    parser.add_argument("--seed",type=int,default=20261210)
    parser.add_argument("--out",type=Path,default=Path(__file__).with_name("progressions.json"))
    args = parser.parse_args()
    if args.learners <= max(PROFILE_IDS):
        parser.error("--learners must be at least 3")
    result = run(args.learners,args.seed)
    with args.out.open("w",encoding="utf-8") as out:
        json.dump(result,out,ensure_ascii=False,indent=2,allow_nan=False)
        out.write("\n")
