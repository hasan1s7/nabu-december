> **Lexama 0.3 review candidate:** all 12 registered languages now use the included open dictionary snapshot. See [the release note](docs/lexama03/RELEASE.md) and [measured coverage](docs/lexama03/COVERAGE.md). This isolated candidate is not merged or deployed; older release evidence below remains historical.

# Current release: Lexama integration candidate

Application **1.18.0**, channel **lexama-integration-candidate**, linguistic component **Lexama 0.1.0**. This release connects automated Arabic morphology and a 12-sense original lexical pilot to the existing account-bound reader. See [LEXAMA-START-HERE.md](LEXAMA-START-HERE.md) for operation, scope, data attribution, tests and limitations. The machine results and native screenshots are in `docs/lexama/`. The preceding record is preserved in `docs/history/pre-lexama/CURRENT_RELEASE.md`.

This candidate does not establish linguistic supremacy, Doha integration, independent review, human learning benefit, or Desktop Alpha acceptance. The following earlier release description records capabilities inherited from the preceding build.

---

## Inherited release record

Application **1.18.0**, channel **session-lexa-review-candidate**. Target **1.18.1 Desktop Alpha remains unaccepted**. `release.json` is the version authority; `BUILD_MANIFEST.json`, `public/build-info.json` and `build-info.json` identify the executable source bytes.

This candidate continues the supplied milestones 31–40 delivery `83461347374002d1c35f110f5c3be8e5cc759667` (executable source `871d54a6a765c0e1fcf0bee826140fb5016321a9`). Its complete prior release record is preserved in [history](docs/history/pre-session-lexa-review/CURRENT_RELEASE.md). Earlier milestone evidence remains historical evidence for its recorded inputs. It is not reassigned to this changed candidate.

The current review and verification evidence are in [REASSESSMENT.md](docs/session-lexa-review/REASSESSMENT.md) and [VERIFICATION.json](docs/session-lexa-review/evidence/VERIFICATION.json). Patrick retains UX ownership. Existing product-mode definitions and `productMode: null` remain intact.

## What changed

- Persistent default local account storage across extracted release folders, conservative copying of the previous generated default using SQLite backup, preservation of explicit custom paths and safe refusal to merge unrelated existing databases. `--check` does no migration.
- Correct native-fetch receiver binding, content-versioned Lexa asset URLs and revalidation headers. Validated session responses, ordered connection checks and account epochs across main-app, Circuit, Lexa and speech paths. Malformed responses, incorrect sign-in attempts and stale replies cannot sign out a newer account.
- Seven-day idle session renewal, throttled to at most daily, with a hard 30-day absolute limit. HttpOnly, Secure-on-HTTPS, SameSite, CSRF, hashed tokens and revocation remain enforced.
- Shared locale segmentation rules, bounded to 16 instances. Exact linguistic outputs match the supplied implementation across all 12 registry languages in the recorded benchmark.
- An optional **See the pieces** view in Lexa's existing term panel. It requests an owner- and revision-bound projection. The original **فكلمتلكياهم** diagram is an explicitly unreviewed authored hypothesis with contextual ambiguity, overlapping root/pattern analysis and many-to-many alignment. Other selections preserve the source and report when verified segmentation is absent. This is not a universal morphology parser.
- Displayed structure guidance uses the existing assistance receipt. It does not create assessed success, learning gains or a mastery update. Save, return, source revision, provider-job and practice boundaries are preserved.

## Run and update

Run `Start-Nabu.cmd`, `Start-Nabu.command` or `python start_local.py`. Stop the old server before updating; keep the same browser profile and exact host/origin for browser-only work. The launcher prints the selected database. New default storage is outside the application folder; `NABU_DATA_DIR` selects a persistent directory and `NABU_DB` selects an explicit database. Historical per-folder backups and private configuration are retained. Never clear browser data or delete a database to fix sign-in.

GitHub Pages serves the static application. It cannot run the account server or its SQLite database. Publishing source to GitHub does not establish a hosted backend deployment or fix a separately running older server. Use Build & connection or `/nabu-diagnostics.html` to identify the running build.

## Acceptance boundaries

Verification uses disposable accounts, synthetic/local source material and local software checks. It includes no production account access, live provider call, external paid service, installed-client acceptance, independent penetration test, qualified language review or human-learning outcome. A later focused Chromium screenshot session verified the signed-in reader, reload continuity, morphology selections and Circuit inspector with a disposable local account. It also exposed and corrected the native-fetch receiver and stale-asset defects. This is partial browser observation, not full desktop acceptance.

The earlier live-provider, installed extension, hosted service, independent offsite restore, Android/iOS installation, qualified review and human-learning gates remain open. The new source work does not close those gates or promote Desktop Alpha acceptance. Public publication receipts, when present, report source publication only.
