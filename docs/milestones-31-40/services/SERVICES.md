# Provider, live-help, hosted and independent-recovery milestones

These are separate milestones 31, 32, 34 and 35. None is accepted as a live external capability in this environment. The previously delivered desktop candidate and its evidence remain separate and unaccepted. No provider call, paid resource, deployment, remote backup, or independent-host restoration was performed. `productMode: null`, existing UX and existing mode definitions are unchanged.

The final aggregate milestone record supplies the new source/build identity. The focused receipt `SERVICES_STATUS.json` binds this work to its exact file hashes and logs; earlier logs are retained as scoped evidence rather than certification of later source changes.

## 31 — Explicit provider scope and spending controls

The existing server adapter is Anthropic Messages with four supported tasks: term cards, context analysis, line translations, and passage questions. DeepL and ElevenLabs remain distinct existing integrations. No actual provider/model, approved source scope, dollar budget, or credential was supplied here. The shipped operating-policy example is **disabled**, has zero allowed spending/requests and no approval identity. It does not grant permission.

`provider_policy.py` adds an optional server-side operating policy. Set `NABU_LEXA_OPERATING_POLICY` and `NABU_LEXA_OPERATING_LEDGER` to absolute private paths only after approval. The policy binds provider/model and permitted returned-model identities, exact original source digests and declared languages, source-rights/approval references, permitted tasks, explanation languages, expiry, maximum requests, a finite USD reservation cap and provider-side spending-limit evidence. Credentials remain in `NABU_LEXA_ANTHROPIC_API_KEY`; no credential, private source, prompt, path or approval-person identity is exposed by capability reporting or stored in the reservation ledger.

Reservations use a separate private SQLite ledger and an immediate transaction. Concurrent calls cannot exceed the declared request/reservation totals. Failures, ambiguous timeouts, cancellation and process death do **not** refund reservations or trigger automatic retries. A used scope ID cannot be edited to reset its ledger. Keep the ledger and its policy together across restart and disaster recovery; deleting, rolling back or replacing the ledger is an operator incident, not additional authorization.

**The USD figures are operator-declared conservative reservations, not measured provider billing.** They must cover the worst-case configured request and output. The adapter cannot independently prove a provider's actual charge or spending-cap setting from a local JSON assertion. Configure and verify the provider-side account/workspace spend cap before live acceptance; retain that evidence privately. No tariff, cost-per-call or budget was invented in this assignment.

Legacy configured installations without the optional policy retain their prior operation and are explicitly reported as `legacy-unscoped`, with live milestone eligibility false. An enabled policy with missing/invalid authority or ledger fails closed. Capability reporting reads existing ledger usage without creating state, distinguishes exhaustion/conflict/unavailability, and exposes remaining reservation allowance. New jobs cannot enter or dispatch when the scoped allowance is unavailable. The last permitted job can finish: only volatile ledger usage is excluded from before/after provider-configuration comparison; model, policy hash, expiry/revocation and configuration identity remain checked.

## 32 — Live requested help

`tools/verify_live_help_milestone.py` is opt-in. A complete, validated acceptance set, valid policy and private ledger, configured credential/model, and `--execute` are all required before any external request. All cases are scope-checked before the first call; insufficient allowance blocks the set. The included `HELP_ACCEPTANCE_SET.json` contains four tasks for all 12 actual registry languages. Its short authored texts are software fixtures and **linguistically unreviewed**.

The probe uses the actual adapter, exact source/item mappings, explanation language, configured and returned model identities, structured response validation and unreviewed provenance. Outputs are saved to a new private directory for a later usable-output review. It reports attempted generation separately from uncertain external execution. A structural live result does not establish that a human found every output usable or that its prose is in the intended language; those observations remain required. Qualified review belongs to milestone 36, and learning effectiveness to milestone 39.

The deterministic malformed-output, wrong-model, exact-source, timeout, cancellation, source/account race and all-language tests remain alongside this probe. Synthetic transports are always labeled fixtures and never count as live integration.

Read-only/blocked inspection (no credentials needed):

```text
python tools/service_milestone_preflight.py --output NEW_PREFLIGHT.json
python tools/verify_live_help_milestone.py --cases docs/milestones-31-40/services/HELP_ACCEPTANCE_SET.json --output NEW_HELP_EVIDENCE_DIRECTORY
```

The latter exits 2 when dependencies or explicit execution authorization are absent; that is a recorded blocked gate, not a passed live test. With actual approved configuration, the operator adds `--execute`. Never place secrets in arguments or share private generated outputs by default.

## 34 — Hosted foundation and actual-origin acceptance

The repository already contains Docker, Compose and Render foundations. The Render declaration now uses the existing Dockerfile, supplying the same constrained Python dependencies and supported Node worker, and sets `autoDeployTrigger: 'off'`. No resource was created. The existing persistent path is retained. A target operator must verify that the mounted path is writable by the container's UID 10001; an image declaration does not prove mounted-volume ownership. Do not change an existing disk or database path without a data-preserving migration.

Docker/Podman and a deployment account/origin were unavailable here. Therefore no container build, container installation, Render deployment, DNS/TLS ownership, disk persistence or hosted rollback is accepted. YAML/static and mocked HTTP checks are recorded separately from an actual deployment.

`HOSTED_DEPLOYMENT.example.json` intentionally contains unresolved owner, HTTPS origin, persistent mount/database, private secret-store reference, rollback source/snapshot digests and expected build identity. `tools/verify_hosted_milestone.py` rejects incomplete declarations, non-HTTPS origins, credential-bearing URLs, ephemeral database paths and missing rollback records. Without `--probe`, it performs no network request. Its read-only probe checks health, frontend build information, diagnostics identity, HSTS, CSP, nosniff and unchanged `productMode: null`, with certificate verification and no redirects. This cannot certify accounts, extension permissions, storage persistence or rollback.

```text
python tools/verify_hosted_milestone.py --output NEW_HOSTED_PREFLIGHT.json
python tools/verify_hosted_milestone.py --manifest PRIVATE_APPROVED_DEPLOYMENT.json --probe --output NEW_HOSTED_PROBE.json
```

After permitted deployment, run actual-origin account/recovery/isolation checks and installed-extension acceptance, restart the service to prove persistence, verify the deployed fingerprint, and rehearse a compatible source/database rollback. `tests/hosted_accounts.py` remains an opt-in browser harness creating only explicitly authorized disposable accounts. Its execution is still unavailable here. Do not pass arbitrary public traffic as evidence of your own service's acceptance.

## 35 — Independent encrypted recovery and current security authority

The existing offsite worker encrypts snapshots before S3-compatible upload. Its HEAD/metadata success remains weaker than download, decryption, restoration and service acceptance. Existing `tools/verify_offsite_backup.py` supports an independently retained object key and trusted ciphertext digest; that local drill is not proof of a separate host.

A concrete remaining risk was confirmed: ordinary desktop restoration invalidates sessions, extension/recovery tokens and public word links, but restores old password hashes and old permissions/data. **Ordinary restore behavior is preserved. It is not the new independent-recovery reconciliation path.**

The separate `recovery_quarantine.py` workflow now:

1. Restores authenticated encrypted bytes into a new private quarantine copy, disables its passwords and marks it unreconciled. It sets SQLite `user_version` to **400001**, outside all supported database versions. Both the new startup guard and the actual previous delivered server reject it before serving. Never manually reset this version.
2. Requires a separately retained, encrypted/authenticated current security-authority record, a trusted digest, exact snapshot/source binding, a minimum incident/change cutoff, and an unexpired validity window. Its key (`NABU_RECOVERY_AUTHORITY_KEY`) must differ from the backup key in the operator CLI. The authority export contains sensitive current password hashes and resource-row hashes, so it must remain private and independently retained.
3. Creates a separate service copy, removes principals absent from current authority, applies current password hashes, and withholds changed/deleted resource rows by exact row digest. This includes removed cards and changed/soft-deleted rows. It does not guess whether old text belongs to a new revision or merge newer learner data. Dependent rows can also disappear through foreign-key cascades. The original encrypted snapshot and quarantined copy remain intact for review.
4. Revokes social/library grants, named assessment reviewers, assignment permissions and departmental sharing consent. Only an unchanged current workspace-owner relationship can remain. Renew sharing explicitly after recovery; a historic permission is not a current grant.
5. Restores the original supported SQLite version and permits startup only after the full reconciliation commits and integrity checks pass. Missing/wrong/stale/misbound authority, a simulated prepublication interruption or an existing destination leaves originals intact and publishes no service copy. An interruption or error after the final name is atomically created can leave a completed reconciled copy without a success receipt; preserve it, verify its recovery marker and integrity and the intended authority cutoff before switching. Do not overwrite it or infer that a missing receipt means no output exists.

An authenticated cutoff proves the record's integrity and declared temporal coverage; it does **not** prove that no subsequent change occurred. Obtain the final authoritative record under the incident's write/change-control procedure. If current authority is lost or older than the required cutoff, recovery stays quarantined. Newer browser outboxes and provider reservation ledgers also need explicit reconciliation. This workflow does not claim to restore data newer than the chosen snapshot or to erase copies that other people already downloaded.

The authority export defaults to 3,600 seconds of validity. `--valid-seconds` accepts 60–86,400 seconds; expired records are rejected. Disaster recovery needs a sufficiently recent independently retained record or a surviving authoritative source from which to generate one. Otherwise recovery deliberately remains quarantined.

These commands do not load `.env.local`. Supply `NABU_BACKUP_KEY`, a distinct `NABU_RECOVERY_AUTHORITY_KEY`, `NABU_BACKUP_BUCKET` for fetch, optional HTTPS `NABU_BACKUP_ENDPOINT`, and the deployment’s permitted AWS/S3 credential configuration privately in the environment.

Operator sequence (replace paths/digests with private approved records):

```text
python tools/offsite_recovery_milestone.py export-authority --db CURRENT_AUTHORITATIVE_DB --snapshot-sha256 CIPHERTEXT_SHA256 --source-identity SOURCE_ID --out NEW_AUTHORITY.fernet
python tools/offsite_recovery_milestone.py fetch --remote-key EXACT_OBJECT.sqlite3.fernet --sha256 CIPHERTEXT_SHA256 --version-id EXACT_VERSION --out NEW_DOWNLOAD.fernet
python tools/offsite_recovery_milestone.py quarantine --backup NEW_DOWNLOAD.fernet --sha256 CIPHERTEXT_SHA256 --source-identity SOURCE_ID --out NEW_QUARANTINED.sqlite3
python tools/offsite_recovery_milestone.py reconcile --quarantined NEW_QUARANTINED.sqlite3 --authority NEW_AUTHORITY.fernet --authority-sha256 AUTHORITY_CIPHERTEXT_SHA256 --minimum-cutoff INCIDENT_CUTOFF_EPOCH --out NEW_SERVICE.sqlite3
```

The bounded downloader pins the requested S3 version when supplied, enforces ciphertext size, checks the separately retained digest, closes the response and publishes only a new complete file. Versioning alone does not erase deleted historical object versions; the offsite owner must explicitly define retention and deletion of versioned backups. No live bucket, keys, authority feed or independent host was available, so actual offsite acceptance remains false.

## Primary technical references checked for this work

- Anthropic API authentication and workspace/version headers: https://platform.claude.com/docs/en/api/overview (checked 2026-11-21).
- Anthropic spend limits distinguish organization/workspace limits and API rate limits: https://platform.claude.com/docs/en/api/rate-limits (checked 2026-11-21). No price or account limit is assumed.
- Render Blueprint Docker and `autoDeployTrigger: 'off'`: https://render.com/docs/blueprint-spec (checked 2026-11-21).
- FastAPI trusted proxy handling: https://fastapi.tiangolo.com/advanced/behind-a-proxy/ (checked 2026-11-21). Trust only the deployment's actual proxy boundary; the supplied server does not trust arbitrary forwarded headers.
- SQLite online backup semantics: https://sqlite.org/backup.html (checked 2026-11-21).
- S3 delete markers versus permanent version deletion: https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html (checked 2026-11-21).

## External dependencies and acceptance boundaries

Provider: an approved account/model, exact permitted source scope, credential, finite budget and independently verified provider-side cap. Live help: the full scoped live set and observed usable output. Hosted: an owned HTTPS deployment, persistent storage/ownership and actual account/extension/restart/rollback evidence. Offsite: an authorized private destination, separately retained encryption/authority keys and trusted digests, a sufficiently current authoritative record, and an independent host on which recovered service behavior is actually exercised. No successful synthetic test closes any of those gates or establishes language quality or human learning.
