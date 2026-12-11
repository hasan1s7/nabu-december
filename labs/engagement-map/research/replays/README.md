# Vocabulary progressions for V2 research

Two public studies describe what people could produce after seeing or practicing word pairs. A separate synthetic experiment compares two item-selection rules. The V1 graph maps the language activity in each event. A count of events or a position on the ladder cannot tell us what someone silently remembered.

## Observations from research participants

| Study | Who did what | Correct on the delayed or immediate test |
|---|---|---|
| OMNI | 190 people studied 45 Lithuanian–English pairs five times, then saw the pairs again while rating confidence. Each person typed English answers to Lithuanian prompts at one assigned delay. | Immediate 552/900 (20 people), 24 hours 1,156/2,205 (49), 48 hours 10/45 (1), 72 hours 955/2,250 (50), separate 72-hour scanner cohort 353/945 (21), seven days 549/2,205 (49). |
| Zerr et al., Study 1 | 119 returning participants practiced two 28-pair lists with feedback until each item had been recalled once, restudied, then answered again an average of 51.28 hours later (41.78–78.76). | Lithuanian to English 1,550/3,332. Chinese to English 1,416/3,332. On the initial test, the same groups of items yielded 1,154/3,332 and 874/3,332 respectively. |

OMNI assigns different people to different delays. Connecting its cohort averages would invent an individual trajectory. Zerr preserves each person's practice and delayed scores. A 100% practice criterion counts items ever answered correctly across rounds. A fresh test counts answers produced on that occasion. In 10,000 simulated classes of 24 drawn from those 119 returners, the middle 95% of delayed class averages spanned 36.98% to 52.08%. The released sample cannot describe people who failed to return. Neither dataset compares Nabu schedules or measures recall during silent consumption.

[OMNI protocol](https://maya-malaviya.github.io/nyu_lab_in_cognition/chapters/07/00-describingdata.html) · [Pinned OMNI data](https://raw.githubusercontent.com/NYUCCL/omni_releases/78d86bea97dac1feff7b66d86a0e1de4172bebca/data_release_1/omni_behav_data_release_April-2-2018.csv) · [Zerr et al. paper](https://pubmed.ncbi.nlm.nih.gov/34057036/) · [Study archive](https://osf.io/qznwk/) · [Study 1 CSV](https://osf.io/download/38u29/)

## Six-month synthetic experiment

Six hundred simulated learners practiced eight Spanish target senses. Fixed rotation and history-based selection received the same people, attendance, practice time, exercise menu and random draws. Each condition delivered 90,346 practice slots. Fresh meaning-to-form probes preceded practice on days 2, 7, 30, 90 and 180. The scheduler had no access to probe results.

| Day 180 | Fixed rotation | History-based selection |
|---|---:|---:|
| Correct / scorable | 1,245 / 3,090 (40.29%) | 1,247 / 3,090 (40.36%) |
| Scorable / planned | 3,090 / 4,800 | 3,090 / 4,800 |

The history rule gained 0.06 percentage points among scorable probes (paired learner-bootstrap 95% interval −0.55 to +0.69). Faster forgetting or greater response friction each reversed the sign. Absence, dropout, unavailable input and unresolved scores account for the 1,710 missing probes per condition. Depending on how those missing attempts would have scored, history-based accuracy across planned probes could range from 25.98% to 61.60%.

The human studies establish measurable cued outcomes. The simulation shows how much missingness and modeling assumptions matter. Changing the default would require a comparison with consenting Nabu learners. Randomize the scheduling rule, give both groups the same practice budget and menu, and measure fresh, target-hidden production at a prespecified delay. Report planned, offered, assisted, scorable and missing probes separately, alongside time spent and interruptions. The ordered design questions are in [the register](../questions.md).

## Reproduce

From this directory, use Python 3.9 or newer and the standard library. The public replays verify each input's SHA-256. Supply the two CSV paths for offline runs or omit their arguments to fetch the source files. Write full outputs outside the checkout. The checked-in [baseline](baseline.json) contains aggregate values for comparison.

```sh
python replay_omni.py /tmp/nabu-omni-recall.csv > /tmp/nabu-recheck-omni.json
python replay_zerr.py /tmp/nabu-zerr.csv > /tmp/nabu-recheck-zerr.json
python simulate.py --learners 600 --seed 20261210 --out /tmp/nabu-recheck-six-month.json
```
