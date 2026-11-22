# Lexa integration: baseline and scope

## Authoritative inputs

Implementation continues commit `c20dad6d044a762630b88a331e6663e5ea441aab` on the
local additive branch `integration/lexa-reader`. The prior release branch remains
available. No merge, push, deployment, external message or store submission is
part of this delivery.

The input full-history bundle SHA-256 is
`60e880bd46ceb51a234b4470017c072e1b327b6244c441577204d4f2e4d79747`.
The input source ZIP SHA-256 is
`66cc02c229befe893b169ed00eaf8766ab6bd44fb0dc39c9490a6b8ad5576a80`.
Both were checked before implementation. The starting executable source
fingerprint was
`0b32fc6bb1493af879882c735bc1341ff459ba60819b410ad4720add944c6abd`.

The baseline was independently rerun from a recovered checkout of that commit.
Its eight gates passed without changing the source during the run. See
[baseline-verification/results.json](baseline-verification/results.json) for
commands, environment, source manifest and logs. These baseline passes do not
verify subsequent changes. New release results are recorded separately in
[ACCEPTANCE.md](ACCEPTANCE.md).

## Recovered interface

The six supplied files remain unchanged under `lexa/reference/`. The supplied
`index.html` is 185,567 bytes with SHA-256
`e482b07f6ba3bcf2755a5d18b83a42333d95ab37193a1e7bd6b38960e66f3316`.
The seven missing JavaScript modules were mechanically reconstructed from its
embedded script under `lexa/recovered/src/`. The original split-file authoring
history was not available. The recovered build reproduces the supplied HTML
byte for byte; `lexa/RECOVERY.json` records the inputs and reconstructed boundaries.

Integration changes live separately in `lexa/src/`, `public/lexa-core.js` and
`public/lexa-client.js`. `tools/build_lexa.py` generates `public/lexa.html`,
`public/lexa.css` and `public/lexa.js`. This is a maintained version of the
supplied interface, with narrow correctness, authority and accessibility hooks.
It does not establish Patrick's production database schema or human acceptance.

## Product and behavior inventory

| Existing behavior | Integration decision | Main enforcement or evidence |
|---|---|---|
| Dictionary, Text and Scribe | Retain original views and layout controls | Maintained Lexa source; actual-bundle DOM checks |
| Card layout, table, sorting, tutorial | Retain prototype semantics | Recovered modules and interface tests |
| Line, verse, term and passage selections | Map raw UTF-16 spans without normalizing source identity | `public/lexa-core.js`; repeated/Unicode occurrence tests |
| Notes and language banks | Preserve originals and bounded safe unknown fields | `lexa_contracts.py`; migration archive tests |
| Unsorted/Study/Known and undo | Manual organization only | No assessment writes; science-bridge checks |
| Sort/Study/Revise | Unscored prototype queues | Existing UI retained; no invented grading |
| Guest reading | Separate local data; login alone does not import | Account client and DOM acceptance |
| Account synchronization | Explicit migration, UUID commands and optimistic revisions | Lexa API, HTTP and retry tests |
| Generated support | Explicit bounded server request; unreviewed result | Provider/job validation and provenance |
| Saving and optional practice | Use existing Circuit source/keep/workspace and `/learn` | All-language HTTP and DOM journeys |
| Correcting source | New immutable source context, archived annotations and marks | History, correction and stale-result tests |
| Source media | Preserve links and supplied metadata; no automatic fetch/transcript | Existing source policy and declared capability limits |
| Interface language | Retain English/German interface simulation; separate help language | Output-language cache isolation tests |
| Twelve source languages | Registry-driven shared workflow | Real HTTP and actual-bundle DOM receipts |

Dictionary/Text/Scribe, Sort/Study/Revise, Unsorted/Study/Known and
Read/Saved/Practice have distinct meanings. None defines the unresolved three
global Nabu product modes. `productMode` stays `null`.

## Research and release limits

The graph, joint model, multi-node ladder, constrained planner and Arabic study
from the input delivery remain available. Ordinary imported sources use
unscored practice unless an independently reviewed assessment contract exists.
Source support is not assessment authority. Existing unfavorable synthetic
findings are retained. [RESEARCH_BOUNDARIES.md](RESEARCH_BOUNDARIES.md) explains
the separation from the Zhong geometry hypotheses and human learning claims.

Live provider acceptance, controlled hosted HTTPS configuration, actual native
installation, physical-device accessibility, permitted Chinese media, qualified
language review, independent offsite recovery and consented later unaided learner
outcomes require separate evidence. Browser visual acceptance in this workspace
was blocked; see [browser-availability.json](browser-availability.json).

The user's later request for an “Anonymous-proof” implementation is treated as
defensive hardening and adversarial testing of anonymous/account boundaries.
It does not confer a hacker-proof, NSA-approved or independently audited status.

