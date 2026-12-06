# Reproduce Nabu’s software checks

Run these instructions on Linux/x64. The verification checkout contains the scripts in this directory. The detached product checkout supplies every runtime module and package lock. A change to a runtime file requires a new candidate SHA and a repeat of these checks.

## Run

Start in the verification checkout. Supply the full candidate SHA recorded by the release lead. Set PYTHON to the CPython 3.13.5 executable. Put Node 24.22.3 and npm 11.19.1 on PATH. Install Git and uv. The Python environment below installs the repository-pinned dependency used by the graph build. The program checks runtime versions, runs npm ci and captures results in a new directory.

```bash
set -eu
: "${CANDIDATE_SHA:?Set this to the reconciled 40-character candidate SHA}"
: "${PYTHON:?Set this to the Python 3.13.5 executable}"
suite="$(pwd)/qualification/stress"
git fetch origin refs/heads/release/nabu-audit-candidate
test "$(git rev-parse FETCH_HEAD)" = "$CANDIDATE_SHA"
run_dir="$(mktemp -d)"
git worktree add --detach "$run_dir/product" "$CANDIDATE_SHA"
cd "$run_dir/product"
uv venv --python "$PYTHON" "$run_dir/venv"
uv pip install --python "$run_dir/venv/bin/python" -c requirements-lock.txt 'Unidecode==1.4.0'
"$run_dir/venv/bin/python" "$suite/run-checkout.py" "$CANDIDATE_SHA" "$run_dir/evidence"
```

`evidence/receipt.json` contains sanitized counts, exit codes, input lock hashes and the archive SHA-256. A local software pass requires both seed outputs, nonzero executed tests, successful commands and a clean tracked and untracked product tree. The runner streams both compressed case files to verify counts, per-row statuses and SHA-256. The field `localSoftwareQualifiedPackageSHA256` is populated only for a passing candidate run. Failed and historical runs may record a `diagnosticArchiveSHA256`. Local standard output stays in `evidence/local-output/`. The runner builds the static application on disk, rebuilds its offline mobile assets using `npm run mobile:prepare`, compares its mirror, regenerates the extension’s shared modules using the repository command, checks their bytes, and wraps the complete tracked unpacked extension in a ZIP with reproducible metadata. Compare the receipt hash to the archive before installation. The returned package hash identifies software eligible for browser qualification. CI, installation and staging still require separate receipts. 

For CI, request the repository Actions runs with `head_sha=<full candidate SHA>`, keeping every trigger type. For each matching run, ask for its jobs and steps. Record run ID, head SHA, job ID, conclusion, executed qualifying step names, and checkout provenance. A state of success alone or zero executed jobs leaves this gate open.

## Historical comparison

`historical-guarded-run.json` records the end-to-end runner replay with software commands, case-file counts, a clean tree, and a null candidate hash. `historical-receipt.json` describes the recovered November 30 source that the December 4 audit ran. Two sets of authored histories, using seeds 20261123 and 20261204, each produced 11,232 checkpoint snapshots and 4,032 daily snapshots. Both compressed case archives are byte-identical to the December 4 outputs, including 1,944 rows per seed. Every field of both results reports matched except the measured runtime and elapsed duration. The 122 historical focused tests comprise 67 model tests and 55 platform tests. A separately counted native fixture that previously stopped during import executed 16 tests here after npm ci. It uses jsdom. No native device was exercised.

The added contract contains six tests. A saved annotation and opened help leave the learner unassessed. The same correct response with prior help retains its assistance witness. Arabic passive-participle and Spanish irregular-participle fixtures exercise different cues. Three evidence dimensions retain distinct outcomes for a shared lexical target. A changed passage version cannot inherit a previous save even when its words and annotation identifier recur. An event attributed to a changed version, segment or annotation cannot become a learner observation. Five disposable wrong-expectation variants intentionally produce six assertion failures. The unmodified tests run first.

The historical audit has zero executed GitHub Actions jobs on the supplied private repository. No candidate gate inherits the historical data.
