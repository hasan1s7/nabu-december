# Starting point for roadmap steps 31–40

## Acceptance state

**No accepted 1.18.1 Desktop Alpha exists in this delivery.** The supplied source
is an identifiable desktop journey candidate with application label `1.18.0`,
target `1.18.1`, channel `desktop-journey-candidate` and `accepted: false`.
`CURRENT_RELEASE.md` is the authoritative current record. Follow the original
40-step roadmap for steps 31–40; this handoff does not invent or renumber unseen
requirements.

The generated `BUILD_MANIFEST.json` identifies the executable source commit,
build ID, fingerprint, schema versions and source inventory. The external
`Nabu-Desktop-Journey-DELIVERY.json` binds that identity to the actual ZIP,
standalone full-history bundle, delivery commit and extraction/recovery results.
The bundle inside the ZIP is byte-identical to the standalone bundle. Match
these before modifying code. A later documentation/manifest commit can differ
from the executable source commit without changing its fingerprint.

## Recover and verify the starting point

1. Keep the ZIP, bundle, release record, receipt and checksums together. Verify
   their SHA-256 values, then extract into a new writable folder. Enter `Nabu/`.
2. Read `AGENTS.md`, `CURRENT_RELEASE.md`, `release.json`, `BUILD_MANIFEST.json`,
   this handoff, the three scoped intake/help/practice reports and the final
   verification index. Read retained failure evidence before drawing conclusions.
3. Run the normal launcher, retain its exact folder, address, installation and
   process instance IDs, and compare frontend/server identity in Build & connection.
   A filename and an old screenshot do not identify a running build.
4. For source work, recover the standalone full-history bundle into a fresh Git
   folder; verify its branch HEAD against the delivery receipt and run
   `python tools/build_identity.py --check`. Keep recovered predecessor commits.
   No GitHub push is authorized.
5. Preserve user data, browser profile and exact origin. Never use production
   learner data for destructive recovery tests. Use the release record's
   snapshot, restore and populated-upgrade procedure first.

## Work that still blocks Desktop Alpha acceptance

| Gate | Exact remaining requirement |
| --- | --- |
| SOURCE-EXPOSURE-01 | Reconcile a preserved uncertain help-reveal receipt after its source reference changes without reattaching it to the new revision; currently reading/history/export remain available and optional practice and the general Nabu reading/practice handoff stay paused. Reference Keep remains available. Viewing history alone is not reconciliation. |
| WIN-01 | Normal fresh Windows installation from delivered bytes, writable new folder, fresh browser profile, documented dependencies only; identify the actual process and frontend/backend build |
| WIN-02 | Populated Windows upgrade with existing accounts, original browser storage and pending commands; compare notes, sources, marks, correction history and positions |
| WIN-03 | Windows account creation/login/logout/relogin/restart/isolation and recovery; prove the account belongs to the receiving server |
| WIN-04 | Capture original Windows backup OSError details if reproducible, then prove successful supported backup and disposable restoration, interrupted backup and unavailable-destination behavior |
| BROWSER-01 | Actual browser acceptance of every advertised entry point/control, including Capture Play/Try, signup/import, source opening, help states and return; inspect console/network/CSP |
| JOURNEY-01 | Actual complete reading/help/save/optional-practice/return journey on all 12 registered languages, including precise visible selections and source corrections |
| A11Y-01 | Actual keyboard/focus/dialog/error/scroll/selection/zoom/narrow-window/RTL/reduced-motion checks, plus relevant assistive technology; DOM checks do not certify layout |
| PERF-01 | Target Windows/browser startup, source opening, selection, saving and return measurements near documented material limits using PERFORMANCE_PROTOCOL.md |
| PILOT-01 | Consenting unfamiliar users complete the core journey with coaching and failures recorded; USABILITY_PILOT.md records zero observed participants here |
| RELEASE-01 | Resolve blockers, agree accepted scope, update canonical version only when gates pass, regenerate identity, rerun affected/full gates as required, and recover the final numbered delivery bytes |

Browser inspection in this environment was unavailable: local Chromium could
not create its required socket; a separate browser could not reach the local
service, and URL policy rejected further inspection. Do not count that as an app
failure or a browser pass, and do not bypass the policy. Native Windows and human
pilot participants were unavailable.

## Preserve these decisions and repairs

Patrick owns UX. Preserve the established design and exact existing product-mode
definitions, including `productMode: null`. Navigation labels are not modes.
Preserve original uploaded text, language/variety, supplied timing, versioned
source identity and UTF-16 occurrence mappings. Source correction must not
retarget saved help or a position to different text.

Keep durable newer drafts distinct from an older command being retried. An old
receipt cannot authorize a false Saved state, a silent overwrite or another
account's work. Generated help is unreviewed; legacy annotations have unverified
provenance. A provider-disabled reader still permits its declared local work.
Imported material stays unscored without an actual reviewed task and rubric.
Reveals, manual marks, cancellations and abandoned attempts do not manufacture
assessment events or independent success.

The delivered source is a checkpoint for continuation, not an accepted release
freeze. Any executable change needs a new build identity and verification of the
affected behavior. Complete the remaining desktop gates before treating later
hosted, provider, mobile, capture or research work as evidence for this boundary.
Live providers, offsite recovery, hosted service, Chrome capture unless included
and accepted separately, Android/iOS, broad distribution, qualified linguistic
or assessment quality and human-learning effectiveness all retain their own gates.

## Identified candidate source

- Source commit: `b99de210fb320d507f6c4d9331818811afb3cd3c`.
- Build ID: `nabu-1.18.0-desktop-journey-candidate-b99de210fb32-34931119dcc4`.
- Source fingerprint: `34931119dcc48d38481fb87652e65e040046359d822595f1011f4e54a382394b`.
- Source inventory: 495 files; schema versions are in the manifest.

These identify the executable checkpoint, not an accepted release. Read the external delivery receipt for the later delivery commit, package bytes and actual recovery observations.
