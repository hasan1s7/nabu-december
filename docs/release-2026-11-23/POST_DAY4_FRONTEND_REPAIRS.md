# Frontend repairs after Day Four

Observed 20 November 2026. These repairs continue the recovered Day Four source.
The canonical release record owns the delivered commit, regenerated artifacts
and complete integrated verification. This record covers maintained shared UI
source and focused regressions. No installed client, real speech output, device
accessibility session or human learning result is inferred from these tests.

## Practice now has a deliberate end

The old Read and Saved navigation hid an open scored check without closing it.
The same attempt could reappear after the learner inspected the source. A late
cancellation could also change a newer view, a failed cancellation could trap the
learner in Practice, and a late start response could reopen a check after they
had left it. Four initial regression cases failed on the recovered UI.

The shared UI now retires the scored attempt immediately when leaving Practice
or opening another source. Reading and requested help remain available. The
exact retired attempt is closed in an account-scoped background queue; a late
receipt cannot restore it or change the new passage/view. Unconfirmed closure
has a visible retry action. Before another scored check starts, the UI resolves
pending starts and confirms closure of any retired check. An in-flight start
that returns after retirement is closed using the identity it actually returned.
This also prevents the existing idempotent client from reusing an old pending
start as a supposedly fresh check.

Closure retries read the exact attempt before retrying. If a cancellation or
answer committed but its acknowledgement was lost, a terminal server status
resolves the pending closure without creating another answer. Revision conflicts
are reconciled against that same attempt. Account changes discard all private
pending UI state and reject late callbacks. A cancellation is never fabricated
as a failed answer, and navigation never awards success.

Ordinary Read/Saved navigation preserves the existing unsent, unscored rehearsal
draft. Explicitly leaving that rehearsal, selecting another source or changing
accounts clears it. No browser persistence or private outbox was added.

## An uncertain answer stays visibly the original answer

The client already retried the original response with its original request ID.
The UI, however, re-enabled answer editing after an uncertain failure, allowing
the visible choice to disagree with the response actually being retried. A new
real-backend regression drops the acknowledgement after SQLite has committed
the answer; it failed on the original editable form.

The repaired form keeps the original submitted response visible and locked
while its receipt is uncertain. It offers **Retry my original answer** and still
allows the learner to return to reading. Extra assistance cannot be added to
that uncertain submission. A definite non-timeout 4xx rejection releases the
pending response so a rejected answer can be corrected. Actual success clears
the pending state and displays only the returned result. The new integration
test covers every registered language and checks the same retry body, request
identity and resulting event identity after a real commit.

## A saved-card gesture stays with its chosen passage

A delayed saved-source open formerly called `beginPractice()` against whatever
passage happened to be current when the old request completed. A reproduction
opened an Arabic passage while the older Spanish saved-card request was pending:
the old gesture then launched Practice on the new passage. The regression failed
with `practice` where the deliberately selected `read` view was required.

Saved-card scored and unscored starts now check the exact account, source-open
operation and practice operation before continuing. An older gesture cannot
launch a check or rehearsal on a new passage. Replacing unavailable audio
practice uses the same continuation boundary after returning to the source.

## Media availability reflects the current platform

The maintained player now explains unavailable native HTTP and literal IPv6
HTTP playback instead of silently displaying a player that the platform policy
cannot allow. Native detection uses the established `window.NabuNative` bridge,
installed by the actual native entry point. It does not infer a native platform
from a user-agent string.

The saved media reference, original text and position remain intact. Blocked
references do not create an audio/video element or start a request. HTTPS
media and permitted desktop localhost HTTP remain explicitly gesture gated.
There is no silent URL replacement and no weakening of native HTTP restrictions.
The long retained reference wraps in the unavailable-state panel. The separate
platform repair record covers generated document CSP and its verification.

The real-backend UI test exercises all 12 registered languages across five
cases: desktop HTTPS, desktop localhost HTTP, desktop IPv6 HTTP, native HTTP and
native HTTPS. It verifies the unchanged server reference, original script and
saved position. Player events remain controlled fixtures, so the test does not
prove decoding, audibility or actual installed-device behavior.

The compact phrase action also honors the explicit reduced-motion preference
when bringing its contextual card into view.

## Verification and limits

The registry is read from `public/nabu-core.js`: en, ar, zh-CN, fr, ru, es, de,
it, ja, ko, pt and tr. The added navigation, rehearsal, uncertain-answer and
media cases iterate that registry rather than maintaining a smaller language
sample. The Spanish-to-Arabic stale-source case deliberately checks a distinct
script/source transition. Existing suites retain source selection, UTF-16
offsets, inert markup, assistance, account separation, feedback receipts,
workspace recovery and source-revision coverage.

```sh
node --test --test-concurrency=1 \
  tests/circuit-experience.dom.mjs \
  tests/circuit-days23.dom.mjs \
  tests/circuit-client.test.mjs
```

Observed final focused result: **59 passed, 0 failed, 0 cancelled, 0 skipped,
0 todo in 53.162 seconds**. This includes 37 experience DOM cases, 11 real-backend
Days Two/Three DOM cases and 11 existing client contract cases. Twelve regressions
were added across the two DOM files. `git diff --check` passed for the owned UI,
CSS, tests and this record. Focused totals overlap the complete release suites
and must not be added to them.

The experience suite uses the actual shared UI/client/core with controlled
transport and JSDOM. The Days Two/Three suite uses the actual ASGI application
and SQLite through a child process; response loss is injected after real writes.
Neither is an installed Chrome, Android or iOS acceptance test. Unconfirmed
answer and closure state is held in memory, not a durable cross-device retry
store. A page/process restart does not make an unknown acknowledgement known.
No three global modes, external provider, song, screen-reader result or causal
learning gain was invented as part of these repairs.
