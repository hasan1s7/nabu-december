# Days Two and Three: executable media and evidence contracts

These additions extend the existing Circuit backend, stores and shared JS core.
They are implementation contracts, not evidence that a device was installed or
that the policy improves human learning. Canonical release verification belongs
in `EVIDENCE.md` after the final integrated build.

## Capability-aware practice

Snapshot, preparation, delivery and practice-start context can contain:

```json
{
  "clientCapabilities": {
    "schemaVersion": 1,
    "renderers": ["text", "speech-synthesis"],
    "responseModes": ["choice", "text"],
    "playableAssets": [
      {"id": "moment-scene:camille:first", "version": 1, "kind": "speech-synthesis"}
    ]
  }
}
```

The example names the actual authored device-voice exercise. Clients advertise
it only when an appropriate installed voice is available. Omission means the
safe written/choice/text capabilities, even when preferences allow audio. An
auditory task without an authored playback descriptor remains ineligible. The
server rechecks at start and retains the capability snapshot in the receipt.
It cannot attest that a client really played sound, that the sound was audible,
or that a person attended. Those limitations are explicit in the output.

`catalogue.scenes[].reviewedTasks[].playback` and `attempt.task.playback` expose
the stimulus descriptor, or null. The current explicitly supported synthetic
stimulus is the French device-voice task; other source audio is separate from
scored listening. TTS is not substituted for an original recording.

`POST /practice/{id}/playback` now requires a media reference, kind, event
(`started`, `completed`, or `error`) and bounded `positionMs`, in addition to
the existing request ID and expected revision. A completion requires its
matching observed start and positive elapsed time. Retries are idempotent.
The browser must send actual player callbacks. A second start records `replay`
as extra support before any later answer, including a partial/error followed
by another start. Replay never becomes a second independent response.

## Media intake and source revision

Intake accepts explicit `media: {kind, url, mimeType?}`, declared `variety`,
validated `segments`, and current client context. `origin: "uploaded"` supports
reviewed local text/subtitle imports. Media URLs are HTTPS or loopback HTTP for
development; the server does not fetch arbitrary URLs or promise that they
will play. The source retains an immutable media identity/version, unknown
duration and its learner-supplied provenance.

Segment ranges are UTF-16 offsets. Timing is paired start/end seconds labeled
`provided`, `estimated`, or `none`; text ranges are ordered, bounded and
nonoverlapping. Unknown alignment is not synthesized into timestamps.

`POST /sources/revise` accepts a source reference, corrected text, optional
title/media/segments/selection, a reason and the existing request ID/scope.
It preserves the original source and every original event. A correction has a
new content identity with `revisionOf` and `revisionNumber`; its source version
is 1 because each identity is immutable and the existing moment schema uses
version 1. A second correction of the same parent returns 409: edit its child.

An old selected excerpt is reattached only if it occurs once in the new text,
or the user explicitly supplies validated corrected offsets. Repeated/missing
matches produce `anchorStatus: "needs-review"`, null offsets and no automatic
Keep. The original saved occurrence remains accessible. Corrected timing and
text do not mutate earlier task/rubric/scoring or assistance records.

## Source preparation and actual bridges

`POST /sources/analysis` accepts the ordinary snapshot request. It returns a
versioned analysis for the exact source: segments, original ranges/timing,
surface repetition and sequential novelty, annotation method, text coverage
and explicit unknowns. Counts use Unicode letter runs (individual letters for
the current Chinese/Japanese fallback), not a morphological parser. They are
not a validated measure of difficulty, vocabulary knowledge, senses or grammar.
Partial supplied segmentation reports uncovered non-whitespace ranges.

For a source with multiple segments, the preparation can suggest a shorter
early segment. Selection and duration are transparent authored heuristics.
`POST /sources/bridge` accepts `{requestId, tenantId?, sourceRef, segmentId,
returnPosition?}` and creates a private source snapshot of the selected part.
It carries no unrelated authored task or learner-success claim.

The bridge source persists `{destinationRef, position, segmentId}`. An explicit
return position is checked against the destination; otherwise a matching saved
workspace or source locator supplies it. Original return seconds/scroll are
distinct from the bridge's own segment playback start. This supports
bridge → restart → original source without changing the learner's goal.

## Source exposure and retention

`POST /sources/exposure` accepts a scoped source reference, request ID,
`kind` (`playback-started`, `playback-ended`, `answer-reveal`, `lookup-opened`),
optional observed time/position, and the exact media reference for playback.
It records a client-observed action in the additive `circuit_exposures` table.
There is no scored response, comprehension claim, or attention claim.

The original client time is retained; server receipt time is the conservative
exposure bound. Bridge exposures are also related to the original destination.
Every decision pins the applicable exposure IDs/hashes/times. Replay validates
them; deleted inputs return unavailable instead of silently reconstructing them.
Export and history/account deletion include the new table.

Recent same-source playback/help within an authored 30-minute window becomes
an extra assistance condition in a subsequent answer. It does not rewrite an
old answer. Retention additionally audits relevant task support, replay and
source exposure rather than using only the preceding response timestamp.
An auditory assessment's own required stimulus is not treated as earlier study
that makes delayed listening impossible. Unknown outside activity stays unknown.
Neither 30 minutes nor a one-day due interval proves biological independence.

## Goals and delivered policy

The existing goal adapter supports several modalities and an explicitly
confirmed `deadlineAt` (epoch milliseconds) with `deadlineTimeZone` (IANA).
Both fields are paired. Original `timeHorizon` text remains intact. Existing
clients that omit deadline fields preserve an existing deadline; explicit nulls
clear it. No parallel goal store or inferred relative deadline is introduced.

The core retains the conditional challenge-target selector as a comparator,
then uses the maintained bounded decision-analysis module for executable help
or a source bridge after observed difficulty. Candidate records include actual
delivery paths, capabilities, expected observation and authored time costs.
Supported success followed by unaided difficulty, or written/auditory contrasts,
can select a concrete support. At a boundary, repeated difficulty across
contexts can select an available source-segment bridge. Explicit requests,
goals, capabilities and time remain constraints. Subtle hints without an
authored cue are unavailable rather than translations mislabeled as hints.

The live policy is a transparent bounded rule informed by recorded conditions;
it does not identify a unique latent psychological cause or causal teaching
gain. Exact joint inference and diagnostic utility are evaluated separately in
the maintained research module. Exposures/lookups/non-clicks do not award
neighboring-concept or cross-language mastery.

## Focused verification

- `node --test tests/circuit-core.test.mjs tests/circuit-model-choice.test.mjs tests/circuit-days23.test.mjs`: 35 passed in the focused run.
- `.venv/bin/python -m pytest -q tests/test_circuit_days23.py`: 10 passed in the focused run.
- The existing 104-case Circuit/Day One/frontend API run passed 103 and found
  one stale exact feature-metadata assertion. That assertion now checks the
  new deadline feature. Its focused rerun passed; the final full regression is
  recorded by the integrating release owner.

The tests use disposable synthetic accounts and authored/engineering media.
They exercise the full language registry, actual HTTP/SQLite, capability
rechecks, playback sequencing, support effects, original evidence preservation,
replay, source correction/ambiguity, exact bridge return, owner privacy and
deletion. They are not real learner, real browser playback or installed native
acceptance results. Focused counts overlap other suites and must not be added
to the final totals.
