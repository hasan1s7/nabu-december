# Integrated verification: observed failures and queued repair

This records the read-only review while the first integrated Python run remained
in progress. It is failure evidence and a repair plan, not a repaired-build pass
or Desktop Alpha acceptance. Source and tests were left unchanged during review.

## Observed source and result

- Source commit: `653f88976b8625e0148adaa8e2a0bcb63f77046b`.
- Manifest fingerprint: `ba287b1011c8303eaf296c38401a3d3150e77d9252e596495751cc2ab3f9a8a4`.
- Delivery HEAD at this attempt: `a41b70c`.
- Focused reproduction: two failures, two dependency deprecation warnings,
  2.25 seconds. The full suite was still running; this is not its final result.
- Observed log: `phase2-integration-failures-focused.log`, SHA-256
  `c0a76f41f28e11ab6be96873b5b1055a2074c37e054a6be3461f79ce9abd7937`.

## 1. Docker source inventory admission

`tests/test_build_identity.py::test_docker_inputs_preserve_complete_identity_and_exclude_nested_private_data`
found 482 matching staged files and 13 missing source files. The complete source
inventory contained 495 files. Read-only comparison using the current
`build_identity.source_files`, `ignore_rules` and `excluded` functions confirmed
that the following 13 exact admission rules account for every omission:

```text
!chrome-extension/circuit/nabu-source-intake.js
!lexa/src/82-accessibility.js
!public/nabu-source-intake.js
!tests/desktop-journey.accessibility.dom.mjs
!tests/desktop-journey.exposure.dom.mjs
!tests/desktop-journey.help-persistence.dom.mjs
!tests/desktop-journey.intake.dom.mjs
!tests/desktop-journey.intake.test.mjs
!tests/test_desktop_journey_help.py
!tests/test_desktop_journey_intake.py
!tests/test_desktop_package_verifier.py
!tools/package_desktop_candidate.py
!tools/verify_desktop_package.py
```

Applying these rules to the matcher in memory left no excluded source paths.
All files already fall under existing explicit Dockerfile COPY directories.
The queued repair is to add these exact paths to `.dockerignore`, preserving
its deny-by-default policy and the existing private-file exclusion assertions.
No Dockerfile change, wildcard broadening, or container acceptance claim is
required. A passing staged-input check will still not certify an OCI build.

## 2. Capture asset revision assertion

`tests/test_capture_demo.py::test_capture_assets_are_executable_under_the_actual_strict_server_policy`
expected `capture-r2`, while both root and public Capture HTML deliberately
reference `capture-r3` for the script and stylesheet. The queued repair changes
both exact test expectations to `capture-r3`. It retains strict CSP, absence of
inline styles, asset MIME and byte comparisons, and video range checks.

## Required follow-through

After the unchanged run finishes, apply the two narrow repairs, rerun both named
tests and the applicable integrated gates, and record their actual results under
the new source identity. Preserve this failed attempt and its logs. This review
does not assert that unperformed checks pass or that the full run has only these
two failures.

## Completed first attempt and focused repair

The unchanged first attempt completed with seven of eight gates passing. Its
Python gate reported 1,148 passed and exactly the two failures above. Source
remained unchanged throughout. The full result and logs are retained in
`first-integrated-attempt/`; this is a failed candidate verification, not a pass.

The release lead then added the exact 13 admission paths and updated both
Capture cache-tag expectations. The two named regression tests passed together
(2 passed, 2 existing dependency deprecation warnings, 2.62 seconds). See
`integration-repaired-focused.log`. The complete replacement verification must
run against its regenerated identity; the final index records that outcome.

The replacement evidence coordinator, `../run_parallel_verification.py`, uses
the same eight commands and the existing `tools.release_verify.run_gate`
implementation, including its timeout and zero-skip rules. At most three gates
run concurrently. It verifies source inventory, build identity, Git HEAD and
its own recorded script hash remain unchanged. This alters scheduling, not the
acceptance requirements.
