# Desktop foundations build identity

`release.json` is the version/configuration authority. It currently describes
application **1.18.0**, target **1.18.1**, channel
**desktop-foundations-candidate**, and `accepted: false`. Generating a manifest
does not accept the Desktop Alpha or close Windows, browser, or later roadmap
gates. `productMode` remains `null`.

## Build and verify

Finish source edits and regenerate the ordinary application assets first. Commit
those source changes locally. Then run, from the repository root:

```sh
python tools/build_identity.py --write --require-clean
python tools/build_identity.py --check
```

The first command synchronizes the package/package-lock root version labels from
`release.json` when needed. A version repair is a source change, so commit it
before using `--require-clean` again. Generation writes:

- `BUILD_MANIFEST.json`: complete inventory and source provenance.
- `public/build-info.json`: compact identity for the backend-served frontend.
- `build-info.json`: byte-identical compact identity for the root static mirror.

These three generated identity files are excluded from their own inventory.
Committing only these outputs and release documentation afterward is supported:
`sourceCommit` remains the code commit, while `currentCommit` reports the actual
delivery checkout. The CLI checks that the declared clean source commit exists
and its source paths still match the current source. Regenerate after any source
or runtime-asset change. All three identity files must be included in the final
source ZIP and repository bundle.

Running the CLI without flags reports current identity without changing files.
`--check` returns nonzero for missing/stale manifests, changed source, mismatched
frontend/static labels, inconsistent package versions, or declared schema drift.
Writing without `--require-clean` is supported for development, with
`sourceDirtyAtBuild: true` and an explicit `-modified` build ID.

## Integration contract

`build_identity.release_config(root)` returns `version`, `targetRelease`,
`channel`, `accepted`, and `schemaVersions` from the canonical configuration.

`build_identity.installation_id(root)` returns a 16-character SHA-256-derived
identifier for the resolved installation directory. The identifier differentiates
two application copies without returning their absolute filesystem paths.

`build_identity.runtime_identity(root)` returns the safe fields below. Compute it
once for a running instance, and refresh it explicitly in diagnostics when useful;
it reads the source inventory and must not run in a high-frequency health poll.

| Field | Meaning |
| --- | --- |
| `applicationVersion`, `targetRelease`, `channel`, `releaseAccepted` | Canonical current label, future target, build channel, and explicit acceptance state. |
| `buildId` | Version/channel, source-commit prefix, source-fingerprint prefix, and a modified-source suffix when applicable. |
| `sourceCommit`, `sourceDirtyAtBuild` | Git HEAD at generation and whether its source bytes differed from that commit. |
| `currentCommit`, `currentBranch` | Actual checkout identity at inspection; null for a source ZIP without Git. |
| `sourceFingerprint`, `sourceFileCount`, `fingerprintPolicy` | Declared source inventory digest, file count, and exact hashing policy. |
| `observedSourceFingerprint` | Independently calculated current digest when a valid manifest is present. |
| `schemaVersions` | SQLite user version, API contract, Lexa state/contract, and circuit workspace versions. Lexa and SQLite declarations are checked against source constants. |
| `integrityStatus`, `integrityIssues` | `matched`, `mismatch`, `unpackaged`, or `unavailable`, plus safe diagnostic codes. |
| `frontendMatchesBackend`, `staticMirrorMatchesBackend` | Whether the two browser identity files match the root manifest. |
| `provenance` | `git`, `manifest-declared-archive`, or `unpackaged`. |

## Inventory and evidence boundaries

Policy `nabu-desktop-source-v1` hashes root runtime scripts, launchers, assets,
dependency/configuration inputs and the `public`, `data`, `icons`,
`chrome-extension`, `lexa/src`, `tools`, and `tests` source directories. File
digests are SHA-256; the overall fingerprint hashes the canonical JSON mapping
and policy identifier. Traversal rejects source symlinks rather than reading
outside the installation.

The inventory excludes credentials, environment values, databases and journals,
recovery codes, pending-user exports, logs, caches, dependencies, backups,
historical packages, documentation/evidence, and generated identity files.
Native Android/iOS sources and research/paper archives are outside this desktop
identity policy and need their own later acceptance. This is a new explicit
policy, not the historical `tools/release_verify.py` digest; do not compare those
different fingerprint schemes as if they were the same calculation.

A recovered full source ZIP can check every declared source byte and every
browser identity file without Git. It reports **manifest-declared-archive**
provenance: matching bytes do not independently authenticate a Git commit or
prove that an unsigned manifest is trusted. A deployment containing only a
subset of these source files does not pass the complete-source identity check.

## Verification

`python -m pytest -q tests/test_build_identity.py` exercises deterministic
generation, source change/add/delete detection, private-data exclusion, ZIP
recovery, stale frontend/static manifests, package version generation, dirty
source rejection, delivery-only commits, fabricated commit rejection, path
traversal/symlink rejection, schema drift, ancestor-repository isolation, missing
manifests, malformed package metadata, and installation-copy distinction. These are disposable software
fixtures; they do not establish Windows installation acceptance.
