# Session continuity, security, efficiency and Lexa

2026-11-21. Application 1.18.0; target 1.18.1 remains unaccepted. This review
builds on delivery `83461347374002d1c35f110f5c3be8e5cc759667`, whose source is
`871d54a6a765c0e1fcf0bee826140fb5016321a9`. It includes no real-user account
access, live AI call, paid service, production deployment or human result.

## Why a login can appear to disappear

| Finding in the supplied source | Change | Remaining distinction |
| --- | --- | --- |
| The launcher default put accounts and sessions inside the extracted application folder. A new folder could select a fresh database. | New local installs select persistent per-user storage. The previous generated `.data/nabu.sqlite3` default is recognized; real startup copies that installation with SQLite backup, retaining its original. | Explicit custom paths stay authoritative. Two unrelated existing databases cause a safe stop. The user's actual installed copy was not available. |
| A malformed successful `/api/session` document could be interpreted as signed out. | Both clients validate the session envelope before changing account state. | A valid signed-out response still locks account access. A network failure never proves logout. |
| Main-app requests could finish after an account switch and apply an old 401 or old session result to the new account. | Request epochs and ordered backend checks discard stale replies. Incorrect login attempts do not expire a previously authenticated account. | Other tabs share a cookie; account changes must still invalidate private views and pending presentation. |
| Sessions had a fixed seven-day deadline even during regular use. | Seven-day idle window renews at most daily, with a hard 30-day absolute limit; CSRF identity stays stable during renewal. | Expired or revoked sessions cannot be renewed. Recovery, logout and deletion continue to revoke server authority. |
| Lexa could remain disconnected after a failed startup until an explicit reconnect. | Online/focus/storage recovery reconnects when needed, retaining durable pending commands. | A changed account still clears the old private presentation. |

Keep the same browser profile and host when returning. `localhost` and
`127.0.0.1` have separate cookies and browser storage. Ports separate browser
storage but **cookies do not isolate ports**; do not run unrelated Nabu account
databases on different ports of the same host and expect cookie isolation.
GitHub Pages serves static files and cannot run the Python account database.

The default private locations are `%LOCALAPPDATA%/Nabu` on Windows,
`~/Library/Application Support/Nabu` on macOS, and `$XDG_DATA_HOME/nabu` (or
`~/.local/share/nabu`) on Linux. `NABU_DATA_DIR` selects a persistent directory;
`NABU_DB` selects an exact custom database. `--check` performs no migration.
Stop the old local server before upgrading. Old backups and private provider
configuration remain at their original locations; the migration copies the
database, including its WAL contents, rather than moving private configuration.

## Security review

The examined paths cover account hashing and recovery, cookie/CSRF and origin
guards, stale browser results, Lexa ownership checks, immutable source revisions,
provider admission and output validation, bounded uploads, private data routing,
extension authority, public packaging and dependency declarations. Existing
test suites exercise these controls; fresh results are recorded separately.

| Control | Result / decision |
| --- | --- |
| Password verification | Retain PBKDF2-HMAC-SHA256 at 600,000 iterations and timing equalization for unknown handles. Do not trade password protection for throughput. |
| Sessions | Keep hashed random tokens server-side, HttpOnly cookies, Secure on HTTPS, SameSite strict, same-origin mutations and CSRF checks. No browser-stored bearer-token workaround. Add expiry index and deterministic session pruning. |
| Revocation and ownership | Keep fresh server authorization at sensitive boundaries and Lexa's before/after account confirmations. Never cache authorization decisions to reduce requests. |
| Durable commands | Preserve opaque IDs, original payloads and account-bound outboxes after uncertain results. No automatic replay of external paid generation. |
| New structure endpoint | Owner/scope/session checks, exact document revision and source hash, bounded UTF-16 selection, no provider execution, escaped display, private no-store response. |
| New visual help | Record displayed help as assistance through the existing exposure path. It creates no assessed success or mastery update. |
| Secrets and publication | Preserve server-only credentials, ignored local data/configuration, and explicit Docker allowlists for the new modules. Do not publish private runtime receipts. |
| Dependencies | Fresh npm and Python advisory reports are in `evidence/`. These report known advisories in the checked declarations, not immunity or an independent penetration test. |

OWASP's [Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
was consulted for cookie protection, server-enforced expiry and absolute timeout.
Longer persistence has a bounded stolen-cookie exposure window; the hard
30-day cap remains in force regardless of browser polling.

## Computational efficiency without linguistic loss

The implemented optimization reuses at most 16 locale-specific `Intl.Segmenter`
instances instead of reconstructing ICU segmentation rules for every source
line. The cache holds rules, not private source text or learner state. Text is
never normalized, trimmed, translated or shortened for speed. Turkish casing,
Arabic combining marks, CJK segmentation, CRLF offsets and astral characters
retain their existing handling. The benchmark compares complete outputs with
the delivered implementation for all languages in the registry.

The structure projection is computed locally from the exact selected source,
requires no model call and does not duplicate the graph into another account
store. Its view is requested only when opened. Session renewal writes at most
daily rather than on every confirmation request. Provider budgets, source
binding, uncertainty, assistance and learner-model dimensions remain intact.

Future optimizations should key reusable linguistic artifacts by exact source
revision, language, variety, analyzer version and output language. Authorization,
learner beliefs and contextual uncertainty need separate lifetimes. Do not
implement shared caching by raw word alone: the same surface form can have
different senses, analyses, dialects and assistance histories.

## How Lexa meshes with Nabu

| Stage | Existing authority | Lexa's role |
| --- | --- | --- |
| Text and media intake | Original bytes/text, language/variety, cues, source hash and immutable `sourceRef` | Read and select an exact occurrence; retain source revisions. |
| Linguistic analysis | Circuit source graph and research occurrence resolution | Show a small projection of the selected expression, including uncertainty. An authored illustration is not a general parser. |
| Requested help | Server provider policy, budget reservations, validated jobs and annotation provenance | Request contextual help; show its review status; record displayed assistance. |
| Save and return | Account-bound Circuit keep/workspace and Lexa reading positions | Keep the reference and return to the same source. No silent guest upload. |
| Practice | Reviewed source-bound tasks where available; otherwise explicitly unscored rehearsal | Pass exact source and help history into existing practice. Imported material cannot borrow an unrelated rubric. |
| Learner inference | Existing evidence ledger, separate recognition/recall/production uncertainty | Reading, looking up, marking Known and viewing morphology do not become assessed learning outcomes. |

No product mode was invented. `productMode: null` and the existing mode
definitions are preserved. The conversational Council still has no configured
dialogue adapter; this review does not claim otherwise.

## The original diagram as Lexa's visual grammar

The recovered October 6 `Features-fixed.tsx` contains the original five-part
illustration of **فكلمتلكياهم**. The new view preserves that idea:

| Source span | Proposed function | What must remain open |
| --- | --- | --- |
| ف | so / then / and | Discourse relation depends on context. |
| كلم | speech / addressing stem | Form II is a candidate; the unwritten vowels and gemination cannot be inferred with certainty. |
| ت | perfective person suffix | Person/gender need vocalization, dialect and context. |
| لك | to / for you | The relation and addressee features are not fully specified by the spelling. |
| ياهم | proposed dialectal object grouping, them | Dialect and attachment need review; `يا` is not independently asserted to be a vocative here. |

Selecting the stem reveals root **ك ل م** and candidate pattern **فَعَّلَ** as
overlapping structure inside that stem. The English illustration highlights
both “I spoke” and “to them” for the stem: it does not pretend every source
piece has one independent target word. “So I spoke to them for you” is one
possible reading, not a definitive translation.

The same view contract works for every supported language. Where an analysis
is absent it preserves the exact expression and says so. This delivery does
**not** claim universal morphological parsing, qualified dialect review or
new reviewed translations into every language.

## Hanash and Council design review

These are creative design perspectives used for this review, not statements
from real participants or a configured Council service. Patrick retains UX
ownership; only one optional control was added to the existing term panel.

| Perspective | Proposal | Disposition |
| --- | --- | --- |
| Hanash, demanding simplicity | “I tapped one word. Show me what is happening inside it. Don't make me become the dashboard operator.” | Implemented as the optional See the pieces view. Existing reading remains the default. |
| Linguist | Treat a word as a compact construction. Show roots/patterns as overlapping layers, and allow many-to-many alignment. | Implemented for the authored Arabic illustration; a general linguistic analyzer is future work. |
| Skeptical scientist | Separate what the text supports, what the analysis proposes, and what the learner has demonstrated. | Maintained in status/uncertainty contracts and existing assistance/evidence boundaries. |
| Security engineer | A failed request should never choose a different account database or resurrect revoked authority. | Implemented session response/epoch checks and conservative migration. |
| Performance engineer | Spend CPU on distinct linguistic work, not rebuilding the same locale rules. | Implemented rule reuse and exact-output benchmark. |
| Reader | Offer the smallest useful answer, with a path to inspect why. | Small selectable pieces plus detail, rather than an additional permanent graph panel. |
| Patrick's UX remit | Make backend capabilities composable before deciding the final interaction. | Backend projection is independent; further interface decisions remain proposals. |

### Creative next modifications, deliberately not shipped as completed features

1. **A semantic zipper.** Selecting a source piece gently unfolds the matching
   target phrase; discontinuous and many-to-many links share a color. Keep
   uncertainty visible through a label and an inspectable alternative, not
   a fabricated confidence percentage.
2. **A single reading anchor.** Capture, reader, Lexa, saved reference and
   practice exchange one exact source/selection identity. The backend resolves
   the appropriate next action; the frontend exposes the relevant action in
   place. Navigation is not a new product mode.
3. **An ambiguity drawer.** When two source analyses produce different help,
   show the one contextual question that could distinguish them. “Unresolved”
   is a valid terminal result. Its answer changes the source analysis, not the
   learner's mastery unless an actual assessment supports that inference.
4. **One help receipt, multiple views.** A translation, root view, spoken
   explanation and alignment can reference one annotation/provenance object.
   Display events remain exact and assistance-aware; no duplicate learning
   updates or duplicated private content stores.
5. **An answer-shaped backend.** Return a compact presentation projection with
   exact bindings, usable actions and explicit availability. The browser should
   not reconstruct policy from provider failures or scattered feature flags.
6. **A linguistic work queue.** Incrementally recompute affected spans after
   source corrections; retire only the invalid projections. Preserve old
   source, notes and interpretations in history. Benchmark worst-case Unicode,
   memory and account-isolation behavior before enabling cross-request reuse.

These proposals need separate implementation and acceptance. They do not
close the earlier installed-client, hosted-service, live-provider, independent
recovery, qualified-review or human-learning gates.

## Follow-up from actual Chromium screenshots

A focused live-browser capture found an additional transport defect: the default
native `fetch` function was retained as a `LexaClient` object property and then
called with that object as its receiver. Chromium rejected it with “Illegal
invocation,” so the account bootstrap could not reach the server. The default
transport now delegates through the browser global; an explicit receiver test
covers this behavior. Lexa's HTML and assets also receive revalidation headers,
and generated CSS/JavaScript URLs carry content hashes so cached copies cannot
silently select an older client after an update.

The corrected running build was opened in Chromium with a disposable local
account. The reader loaded the saved Arabic text, the five-part view opened,
root/pattern and person-ambiguity selections worked, and a reload retained the
signed-in account and reading position. The Circuit inspector separately
computed a private source snapshot for the same surface text, preserving zero
assessed observations and unmeasured retention. These are focused browser
observations, not a complete Desktop Alpha or native-client acceptance.
