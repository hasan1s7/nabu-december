# Lexa security boundaries and operations

## Claim and attacker model

This integration has explicit controls and executable adversarial tests. It is
not guaranteed immune to compromise or denial of service. “Anonymous-proof” is
the user's request to harden against hostile anonymous callers and common attack
paths; it is not a certification or a claim about defeating a particular group.

The tests consider an unauthenticated network caller; an authenticated attacker
with another account; a member of the same tenant; a stale or revoked web or
extension credential; hostile source/import/provider text; and asynchronous
requests racing with correction, deletion, cancellation or account switching.
They do not assume that an attacker who controls the server host, browser
profile, operator credential or database backup is contained by this application.

Assets are private source text, notes, cached explanations, immutable evidence,
account authority, migration/operation receipts and provider spending. Tests use
disposable accounts and fixtures. There was no attack on a live third-party site,
no live provider spending and no independent penetration test.

## Trust boundaries

| Boundary | Control | What the control does not establish |
|---|---|---|
| Anonymous caller → Lexa API | Current existing session or extension authentication before request-body buffering; exact account header; all endpoint dependencies and transaction checks remain | Network-edge DDoS protection or trust in any browser-provided owner ID |
| Browser → mutation | Exact configured origin, existing CSRF checks, JSON content type, body size cap and 30-second Lexa upload deadline | That the user intended a request made by an already compromised browser |
| Account → another learner | Owner/scope lookup for every state, history, job, export and command; tenant membership checked | Shared-tenant membership does not reveal private learner records |
| Accepted job → external work → commit | Short reservation transaction; provider outside SQLite lock; current authority/preferences/configuration checked before final commit | Exactly-once upstream execution or billing |
| Stale client → current source | Document revision, immutable source reference, exact UTF-16 span, source digest and operation context | Automatic semantic alignment after a correction |
| Imported JSON → state | Version/type/size/depth checks, finite JSON, forbidden object keys, bounded records, preserved original archive | Linguistic or assessment review of imported annotations |
| Source/provider text → interface | Escaped prose/attributes, controlled schemas and task IDs, safe HTTP(S) link handling, external-script CSP | Real-browser CSP execution was not exercised in this environment |
| Browser → provider | Fixed server-side endpoint, allowlisted model, secret never returned, bounded task-specific operation | A generic arbitrary-prompt/tool/model relay is not provided |
| Service admission → spending | Atomic active/daily reservations, additional new-job admission rate limit, clear-resistant minimal accounting | Reservation units are conservative limits, not provider invoices |
| Backup → restored app | Existing verified restore path and credential revocation; in-flight jobs become uncertain | Erasure from every old backup or independent offsite recovery |

### Authentication before large uploads

Lexa state/import endpoints accept bounded JSON envelopes up to 6 MiB because
JSON escaping and migration wrappers can exceed the canonical 4 MiB state size.
The guard now authenticates Lexa requests before consuming that body. Missing or
forged credentials therefore cannot force full Lexa upload buffering and JSON
parsing. It reuses the existing authentication functions and rejects a missing
or mismatched exact account binding. This early check supplements the later
transaction check; revocation during an upload or provider call remains relevant.

Authenticated Lexa uploads also have a total 30-second receive deadline, not a
fresh timeout per chunk. Missing or misleading Content-Length cannot bypass the
actual byte counter. API success and error responses use `Cache-Control: no-store`.
Private data and provider secrets are not embedded into public reader assets.

### Cost and retained-data limits

An account may have two active generation leases; the service may have eight.
The daily account allowance is 100 jobs and 1,000,000 conservative reservation
units; the service allowance is 20,000,000 units. A unit reservation uses source
UTF-8 bytes plus the maximum output-token allowance, without claiming a tokenizer
estimate or monetary amount. A new generation admission is additionally limited
to 180 per account per hour. An exact accepted create retry is resolved before
that rate limiter and cannot dispatch fresh work.

Import previews are limited to 60 per account per hour. Autosave, job inspection
and cancellation do not share these new admission limits. Existing signup and
login controls remain in force. Service infrastructure still needs appropriate
connection, bandwidth and resource limits before public exposure.

Lexa caps private retained content at 32 MiB per account and ordinary admissions
at 5,000 records per bounded table. Terminal cancellation and clear command
receipts can bypass the normal command-admission ceiling so recovery remains
available. Active results reserve output storage before dispatch. Queue leases expire
after five minutes; running leases use the configured total provider deadline
plus a short finalization allowance. Terminal failure is small enough to remain
recordable when output storage is exhausted. Integrity failures withhold stored
results rather than returning corrupt output as usable help.

Clearing content does not reset incurred spending or free an actual in-flight
call. A minimal accounting ledger retains a derived owner key, job identity,
scope, time and conservative reservation. Entries count toward a rolling
24-hour allowance; eligible expired records are physically removed during
subsequent startup or API maintenance. An inactive database can retain rows
longer. The ledger contains no
source, prompt, response or credential. The derived key is not claimed anonymous.
Unsent zero-reservation records are removed after terminal cleanup.

### Generation and cancellation

Provider output is plain validated data. Exact request IDs, allowed fields,
bounded arrays/strings, finite JSON, source spans and hashes are checked.
Reordered output binds by item identity. Missing, duplicate, foreign or invalid
items fail the full response rather than attaching by array position. Provider
text cannot set another owner, execute tools, create a score, change a budget,
certify itself or alter the operation's source.

Cancellation works without contacting a provider. One SQLite terminal transition
decides races. An already committed completion remains complete; a cancellation
that wins cannot be revived by late output. Cancel/abort does not prove that
upstream execution or billing stopped. Timeout, response loss, restart or revoked
authority can leave externally uncertain work. No background paid redispatch is
performed. The operator and learner can inspect the same durable job.

### Private browser state

Drafts, command UUIDs/payloads and recoverable generation requests are partitioned
by account. A session change clears visible prior-account state and private
dialogs, aborts subscriptions and fences late callbacks. Local archives remain
on that browser profile for explicit recovery. Login does not authorize uploading
guest text. A shared or compromised browser profile can expose its own local
data; account partitioning is not local-disk encryption.

Unknown or future guest snapshots are retained for export and explicit archival.
Storage failures produce recoverable status instead of fake save success. Server
tombstones and optimistic revisions prevent old tabs from silently recreating
removed documents. Corrections preserve the old raw source and annotations while
resetting active applicability. Manual Known marks never change assessed mastery.

### Media, links and external assets

A link is a locator, not permission to fetch or a declaration of playable media.
The backend performs no generic link fetch, proxy, lyric download or automatic
transcription. Unsafe legacy links remain in the recoverable archive but are not
active connected source locators. Explicit declared variety is preserved without
inferring a variety from script. Unsupported legacy variety shapes remain
unresolved and cannot authorize generation.

External fonts and explicit supported embeds remain subject to the page CSP and
their own network availability. Those URLs do not contain private source text.
Fallback fonts remain available. Device speech is a browser voice capability,
not verified recording alignment or a pronunciation score.

## Operator setup and rollback

Run locally with the existing `python start_local.py` launcher and open `/lexa`.
The provider is disabled by default. Configure server-only credentials and an
explicit allowed model in `.env.local` or the deployment environment only when
authorized to transmit selected material and incur the configured cost. The
adapter's configuration status is distinct from successful live acceptance.

For non-local use, the existing server requires an HTTPS origin and either an
invite code or explicit open-signup configuration. No hosted deployment was
performed here. Terminate TLS using a controlled deployment, protect operator
secrets and database/backups, and run the pending browser/provider/device checks
on the intended environment before presenting production acceptance.

Set `NABU_LEXA_PROVIDER=disabled` to stop new provider dispatch. In-flight work is
rechecked before committing; this switch cannot reverse a request already sent.
Set `NABU_LEXA_ENABLED=false` and restart to disable the additive route/API while
retaining `/learn` and stored history. Do not drop tables or restore an old
database merely to hide the route. Use the existing verified snapshot/restore
tools for actual recovery and retain credential revocation. Deleting live data
does not erase copies from historical backups.

## Evidence and remaining uncertainty

See [ACCEPTANCE.md](ACCEPTANCE.md), `tests/test_lexa_authority.py`,
`tests/test_lexa_provider.py`, `tests/test_lexa_backend.py`, the actual-bundle DOM
tests and the real-HTTP DOM journey. Source-bound final receipts determine which
checks passed, rather than this narrative alone.

The local Chromium launch was denied a required socket; the separate cloud
browser could not reach the loopback server and further observation was denied
by its URL policy. No browser policy was bypassed. Therefore visual rendering,
real-browser CSP execution, physical mobile/touch behavior and assistive-tech
acceptance remain unverified. Real provider behavior, production load and
infrastructure security require independent checks. There is no claim of NSA
certification, immunity to Anonymous or universal security.

