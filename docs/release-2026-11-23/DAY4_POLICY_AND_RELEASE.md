# Day Four: time, decision receipts and release verification

Executed 19 November 2026. The Day Four requirements are preserved verbatim in
`DAY_FOUR_PROMPT.txt`, recovered from `Nabu_Sunday_2026-11-22.txt`. The source is
the continued release branch after `df23376be3a4b41ea467397912e6b9e3fe22f370`.
Phase labels do not imply that calendar days or human learning intervals passed.

## A defect the council audit actually found

The earlier production policy could select a 15-second recognition check when
its context explicitly supplied only zero or five remaining seconds. The adaptive
support helper considered time, but the common candidate menu and the ordinary
rule/model comparators did not. This was a real implementation inconsistency,
not an opinion attributed to an imagined council member.

`ux-circuit-decision-v4` applies an explicit `context.timeBudgetSeconds` ceiling
to every non-continuation candidate before either comparator or adaptation can
select it. A zero budget remains zero. An absent/null budget remains unknown.
The candidate keeps its authored duration and a `time-budget-exceeded` reason;
no duration is shortened to make a desired action look eligible. Continue is
always available. Task availability also respects this ceiling.

The API accepts an optional finite number from 0 through 36,000 seconds in the
existing Context contract. It freezes that input in decision receipts, rechecks
it during delivery, and preserves it during an explicit practice-start request.
Invalid negative/string/boolean/oversized values are rejected. The endpoint does
not claim to have measured elapsed learner time; the field is an explicit input.
Changing the budget is an ordinary deliberate context update, not an implicit
policy override. There is no new countdown UI or total study-time claim.

The independent unsolicited-interruption allowance remains distinct. Exhausting
that allowance does not remove explicitly requested contextual help. When both
time fields constrain adaptive repair, `bounded-support-decision-v3` uses the
smaller one; a loose help allowance cannot hide a tighter explicit ceiling.
The existing provisional model objective, likelihoods and causal-gain limits
are unchanged. All policy changes remain pinned by the implementation hash.

## Checks that exercise the boundary

- All twelve registry languages are checked at 0, 1, 5, 14, 15, 29 and 30 seconds.
  Every eligible and selected action must fit the declared value. Exact-boundary
  checks remain eligible; omitted budgets preserve ordinary requested practice.
- Explicit requested-action priority cannot rescue an over-budget check.
- The real authenticated backend refuses a direct scored start below its authored
  duration. Preparation followed by a zero-budget delivery cancels the action;
  replay retains the actual smaller budget and agrees with the recorded result.
- Requested help still works with unsolicited help disabled and its allowance at
  zero, unless a separate explicit time ceiling rules that candidate out.

These tests verify use of authored duration estimates. They do not establish
actual completion time on devices or estimate cognitive burden.

## One reproducible release verifier

```sh
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
npm run mobile:prepare
.venv/bin/python tools/release_verify.py --output /tmp/nabu-day4-verification
```

Use a new output directory. The verifier runs the complete JavaScript, DOM and
Python suites, checks generated extension identity, performs actual loopback
HTTP startup/resume, runs the separate populated recovery/calendar-return drill,
and executes the full beta matrix. It stores every command, duration, exit code,
raw log digest, parsed suite count and source fingerprint. Empty test output,
nonzero exits, timeouts and source changes invalidate the report. Missing or
skipped platform evidence never becomes an installed-client pass.

The manual-only `.github/workflows/nabu-release-quality.yml` uses the same gates.
It has read-only repository permissions, no production secrets, no deployment
job and no schedule/push trigger. It is prepared source until published and
actually run; the existing runner/billing availability is not assumed. Workflow
dispatch also requires the workflow to be available under GitHub's documented
rules; a review-branch file alone does not prove a runnable workflow.

GitHub's workflow syntax and manual-trigger semantics are documented at
https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
and https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow.

## Publication and operating boundaries

This phase uses the already authorized repository and review branch. It does not
merge main, alter the public Pages deployment, distribute native builds, purchase
services, contact participants or enable unsolicited experiments. The final
publication record states the actual connected write result.

Native source/configuration and installation commands remain in
`DAYS23_PLATFORMS.md`; Day Four's fresh doctor results and acceptance matrix
state which dependencies still prevent installation. A controlled HTTPS backend
and iOS app-group/signing identities must be actual supplied configuration. No
placeholder origin or invented mode name is promoted to a working release.

The beta programme can execute synthetic future dates immediately. Actual future
checks, human sessions and installed-client observations have separate receipts.
Read the current `EVIDENCE.md` and `ACCEPTANCE.md` before deciding to distribute.
