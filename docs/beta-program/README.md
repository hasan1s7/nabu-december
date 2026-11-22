# Nabu: Days Five through Month Two beta programme

**Planned window:** November 23, 2026–January 17, 2027, America/New_York.
Day 1 is November 19; Day 5 is November 23; Day 60 is January 17.

This directory contains an executable synthetic software audit and a proposed,
consent-based human beta protocol. These are separate evidence streams. The
software clock can visit all 56 dates immediately; a human retention interval
cannot be created that way. Neither this script nor a green report enrolls,
contacts, or schedules a person.

## Current release and retained initial result

The 20 November repair candidate and its complete current verification are
recorded in `../release-2026-11-23/closure-verification/` and the canonical
`EVIDENCE.md`. Use the exact source, locks and results there for the delivered
build. GitHub work is deferred by the owner and excluded from the daily task.
The original Day Four run below remains historical comparison evidence.

The full audit executed with seed **20261123** and passed **1,872 matrix
histories**, **11,232 matrix checkpoints**, **72 daily continuity histories**
and **4,032 daily snapshots**, for **15,264 primary production-core snapshots**.
All 12 language-specific client fault cases passed their five transport
contracts. There were **zero failed cases** in this initial full run. Its elapsed
time was **103.765 seconds** on the recorded local runtime; this is not a device
latency or concurrency guarantee. The eight dedicated harness regression tests
also passed.

The earlier Day Four integrated rerun is retained separately in
`../release-2026-11-23/day4-verification/`. Its source and results describe that
earlier build. The initial artifacts here remain unchanged for comparison.
Focused/initial counts are not added to the current integrated run.

The matrix's ordinary requested-practice snapshots selected recognition 7,808
times and contextual explanation 3,424 times. These are policy-routing counts
under authored histories, not correct-response counts or learning gains.
Separate review-lens variants exercise continuation, unavailable modalities,
reference use, account separation and the other constraints described below.

The compressed case archive has **1,944 rows** and SHA-256
`7ee3a4bfb17773326c895f4e8c856cd4a39fa8151954274412e00aedc707e25d`.
The source hashes recorded in `RESULTS.json` were checked against the executed
candidate after the run. An initial regression exposed the remaining-time bug
described below; after the production fix, the same expectation passed. No
failing expectation was weakened to obtain the final result.

**Real participant count: 0. Installed-client verification by this harness: none.
Human retention measured by this harness: none.** External acceptance gates
stay open even though these software checks passed.

## Run the actual software audit

From the repository root, with the project's pinned dependencies installed:

```sh
node --test tests/beta-program.test.mjs
node tools/beta_stress.mjs --mode quick --output /tmp/nabu-beta-quick
node tools/beta_stress.mjs --mode full --output /tmp/nabu-beta-full-new-run
```

The full command exits nonzero if any case fails and writes:

- `PROGRAM.json`: exact review lenses, provenance, axes, assumptions and stages.
- `RESULTS.json`: coverage, failures, runtime, source hashes and the case checksum.
- `cases.jsonl.gz`: each matrix history's checkpoint actions and each daily
  continuity history's actual production-core output summary.

Use a different integer seed with `--seed 20261124` for a prespecified sensitivity
run. Preserve the original output directory and any failed result. A changed
seed varies authored response/omission patterns; it does not make them observed
human data. The default seed is **20261123**.

The normal unit suite includes the harness's regression checks. Quick mode uses
Days 5 and 60; full mode uses Days 5, 7, 14, 28, 42 and 60 and separately checks
every date from Day 5 through Day 60. Only the explicit observation checkpoints
add synthetic responses. A day without a response adds no success or failure.

## What the matrix actually tests

The release's 12 registered languages are English (`en`), Arabic (`ar`),
Mandarin Chinese (`zh-CN`), French (`fr`), Russian (`ru`), Spanish (`es`),
German (`de`), Italian (`it`), Japanese (`ja`), Korean (`ko`), Portuguese (`pt`)
and Turkish (`tr`). The runner compares this list to the production registry
and fails if a language is added without an explicit fixture review. It uses
the actual authored source, source range and tasks for each language.

The six history labels are **unknown, beginner, developing, advanced,
returning and heritage**. They describe six deliberately different event
patterns, not measured proficiency, CEFR levels, demographic inference or a
complete model of any learner. Recognition observations do not become listening,
recall or production successes. “Heritage” here contains written evidence and
no listening/speaking observation; it deliberately tests that the label supplies
no extra competence. The returning history has actual fixture timestamps two
calendar years earlier. Historical observations remain intact when the current
prediction changes.

The 26 accessible names and perspectives select **14 distinct risk families**.
They do not supply 26 independent scientific opinions. Some lenses repeat a
risk with a different seeded history. The expected full matrix is 26 × 12 × 6
= **1,872 synthetic histories**, with six checkpoints each. The separate daily
audit has 12 × 6 = **72 histories**, each checked on 56 dates. These are software
trajectory counts; the unit-test total and human participant total are reported
separately. No claim is made that this represents every character in chats that
were not accessible.

### Grounded council roster

| Provenance | Names or perspectives used | How they are used |
|---|---|---|
| User-named collaborators | Hasan, Patrick | Authored goal-change, immediate-help and media-flow requirements; no real actions attributed to either person |
| User-invoked public perspectives | Bill Gates, Mark Zuckerberg, Elon Musk | Contracts/retries, scope separation, executable capabilities/burden |
| User-invoked information/probability council | Shannon, Blitzstein, Morris, Diaconis | Information versus action value, conditional evidence, missingness and dependence; Morris's identity remains unspecified |
| User-requested disciplinary or explanatory perspectives | Council of linguists, 3Blue1Brown-inspired lens | Linguistic scope and preserving decision-relevant distinctions |
| Earlier assistant-proposed perspectives | Steve Jobs, Jeff Bezos, Demis Hassabis | Simple fallback, longitudinal return, falsification; explicitly not retrospectively presented as user-named experts |
| Retrieved user roleplay/council requests | Yunus, Antara, Imru’ al-Qays, Al-Hanash, Ayoub, Reem, Alyosha, Ivan, Dmitri, Smerdyakov, Fyodor, Raskolnikov | Newly authored adversarial test lenses, with invocation dates in `PROGRAM.json`; no claimed personality reconstruction, personal biography, clinical trait, quotation or endorsement |

### Meaningful failure conditions

The harness calls the **production** Circuit policy, evidence projection,
conditional model, finite diagnostic model and client adapter. It fails on
cross-language task substitution, a selected ineligible action, invented
modality success, a scored nonresponse, assisted evidence counted as independent,
duplicate observation credit, conflicting immutable identities, cross-account
history exposure, invented causal learning estimates, unsupported default
audio, interruption after exhausted permission/burden, or loss of the selected
UTF-16 range in repeated text.

It also checks that a zero- or five-second remaining practice budget cannot
produce a fifteen-second check. This regression was discovered during Day Four:
the earlier global candidate selection ignored a remaining-time value that only
the adaptive helper considered. Keep this assertion when changing policies.

For transport faults, the actual client adapter receives controlled lost
acknowledgements and late responses. It must reuse the command identity,
preserve the first submitted answer, clear pending state after acknowledgement,
abort on account change and reject the old private response. This is a client
state-machine test. It is not a real network outage, SQLite transaction test,
installed extension, mobile lifecycle test or device screenshot.

The finite evidence audit uses explicit authored likelihoods. A direct correct
response changes an equal prior to 0.8 under `[0.8, 0.2]`; using the less
discriminating `[0.65, 0.35]` changes it to 0.65. Missing responses, unknown
assistance, declared dependence and duplicate IDs do not add independent credit.
These numbers verify conditional arithmetic and sensitivity. They do not
estimate any person's guessing or slip rate. A diagnostic can have positive
information gain and zero action value. Neither quantity is a teaching effect.

## Required independent release evidence

Run the final backend, DOM, migration, recovery, deletion and extension-package
gates recorded in `../release-2026-11-23/EVIDENCE.md`. Their counts are not
included in this matrix. The production-core audit does not replace them.

Required external gates remain visible: exact three global product modes,
controlled HTTPS backend, intended provider/reviewed source support, real
Chrome/iOS/Android installation, actual chosen song/variety/assets, real
accessibility and native-speaker review, and consented learners. A source-only
native target or a responsive website is not installed-client evidence.

## Days 5–7: first complete own-media loop

Start with a small consented cohort, such as five adult outsiders with relevant
language/media goals. A smaller feasibility cohort is preferable to claiming
every language is human-validated. Keep the full software registry matrix, and
track human language coverage separately; obtain a qualified reviewer for each
language before making a language-specific quality claim.

Each person chooses a short permitted passage or supported piece of media. Give
only the ordinary installation/onboarding instructions, then observe whether
they can capture/import, understand a selected passage, deliberately Keep it,
return to the original position, optionally practise, and recover from one
predictable error. Do not coach them through the journey and then count it as
independent usability. Record every instruction or rescue the observer gives.

Requested help stays available. A participant can use reference-only saving,
skip practice and finish the session without choosing a long-term destination.
Ask them to submit one ordinary feedback report and verify the actual receipt.
Do not attach raw passage text, private URLs or account contents automatically.
An optional minimal example requires their deliberate review.

**Exit gate:** no unresolved confirmed-save loss, account leak, incorrect
assistance attribution, unrecoverable core error or severe accessibility barrier
in the surface being offered. Every promised native platform must meet its
own installed-device gate; a web fallback does not close a native failure.

## Days 8–14: return and a second self-chosen piece

Observe whether the person returns to a prior piece and voluntarily brings a
second piece they chose. Record the actual interval and any reminder or founder
nudge. These are product-use observations, not evidence that language knowledge
improved.

Invite a short later unaided check only under separate, explicit consent and a
reviewed source-specific task/rubric. Keep the original source/task/scorer
versions and assistance conditions. Record prior exposure, any requested help,
answer reveal, external practice if volunteered, and whether the outcome was
missing. Do not record missing as wrong, use a clock-advanced fixture as a later
session, or count a successful assisted answer as unaided retention.

## Days 15–28: a bounded, reversible intervention comparison

First ensure installation, comprehension and scoring quality for the included
language/media strata. The programme does not turn on experimental prompts by
itself. The current conservative policy and requested help remain the default.

If learners explicitly opt into a small timing study, predeclare eligibility at
a natural media boundary and randomly assign an **eligible opportunity** to
either continuation with no unsolicited offer or one conservative optional
offer. Block randomization by the supported language/task type, retain the
assignment probability and every eligible opportunity, and cap the experiment
at **one unsolicited experimental offer per session**. Set the matching product
burden preference before running it. Do not randomize requested help away.
Pausing suggestions or withdrawing must take effect before delivery.

This is an optional feasibility design, not an implemented production
randomizer or a preregistered efficacy trial. Before launch, write down the
allocation seed, unit, eligibility rule, burden cap, primary endpoint and missing
data treatment, then freeze that record. If repeated opportunities from one
learner are analyzed, retain the learner cluster; do not treat them as independent
people. Inspect whether assignment is actually followed and whether low
completion makes a learning comparison uninformative.

Primary learning evidence, when feasible, is a later unaided response on a
reviewed task with a known exposure interval. Separate practised-item retention
from transfer to a new passage. Keep diagnostic information, prediction error,
learning outcomes, interruption burden and product use in separate columns.
The tiny feasibility beta can reveal broken measurement or unacceptable burden;
it cannot establish a universal teaching advantage.

## Days 29–60: durable return and readiness decisions

Repeat restore/deletion checks on a copy of representative data, audit the
source hash actually installed, and retest previously failing installed-client
flows. Include closed/backgrounded apps, denied permissions, expired tokens,
service-worker suspension, repeated selection, disconnected media, slow networks,
large text/RTL layout, zoom and screen-reader operation on actual devices.

Complete the consented later outcomes that fall due. Report missingness and
dropout by assigned condition and supported language/task stratum; investigate
whether people who struggled are less likely to return. Publish counts and
uncertainty with both favorable and unfavorable results. Do not discard a
language, low-confidence scorer result or unsuccessful participant after seeing
outcomes to improve the apparent result.

Decide what to ship by demonstrated route: usable media/return, trustworthy
evidence, acceptable interruption burden, account safety and supportability.
Do not optimize the beta for the most clicks, longest sessions or flattering
testimonials. Leave unsupported modalities explicit until their assets, scoring
and installed-client behavior have their own evidence.

## Observation record and stop rules

For a real beta record, retain an opaque participant ID, consent version,
build/source hash, platform and actual verification level, self-selected
language/variety and goal, task/source version references, assistance, assignment
probability if randomized, actual timestamps, outcome or explicit missingness,
observer help, feedback receipt, burden rating and withdrawal/deletion status.
Use private authorized storage for participant records. **Do not commit real
participant data, source excerpts, feedback, account identifiers or credentials
to this repository.** The included machine-readable outputs contain synthetic
fixtures only.

Stop a participant session on request, distress, excessive interruption or an
unresolved accessibility barrier. Pause the affected release route immediately
for account leakage, lost confirmed data, silent evidence alteration, false
success or incorrect assistance/scoring attribution. Preserve a minimal private
reproduction, repair the cause, rerun the relevant gate and obtain a fresh
review before resuming. Never make a learner continue so that a metric improves.

Track five statuses separately for every route: **software tested, compiled,
installed, observed with a person, measured after real delay**. This distinction
keeps a large synthetic test programme useful without turning its coverage
counts into claims it cannot support.


## Enabled future software checks

A daily software-audit automation is enabled for **56 occurrences**,
**November 23, 2026 through January 17, 2027**, around **8 a.m. America/New_York**.
At the Day Four handoff **no scheduled occurrence has executed**. This is separate
from the controlled-clock results above and does not schedule a human session.

Each occurrence must recover the latest verified source from the authorized
review branch or durable handoff, then run full mode with seed 20261123 plus the
actual New York calendar date as a sensitivity seed when different. Preserve
earlier successes and failures, report what actually ran, and record fixes with
their affected regressions. Use the latest completed audit's source identity so
a later run does not silently reset to the Day Four baseline. Full release gates
run weekly or after a material repair. No automatic merge, deployment, provider
purchase, store submission or participant outreach is authorized by this schedule.

If the source, runtime or connection is unavailable, report the actual blocker;
do not substitute an older public main branch, a prior pass or a simulation of
execution. Each audit must retain a recoverable source identity and dated results
for the next occurrence.
