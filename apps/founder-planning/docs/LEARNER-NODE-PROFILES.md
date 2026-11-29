# Learner evidence on every vocabulary node

The map now has a per-word learner profile in addition to its semantic connections. The implementation separates what a learner has encountered or saved, what an isolated check actually recorded, and when a practice schedule says to review. There is no aggregate mastery percentage.

## Read the map

Word positions continue to come from the existing semantic geometry. The center color identifies language. Three equal ring segments represent recognition, recall, and production in that order, clockwise from the top.

| Visual state | Meaning |
| --- | --- |
| Solid green | At least one correct isolated response without assistance is recorded for this skill. |
| Dashed amber | Correct isolated responses with assistance exist, but no correct unaided isolated response is recorded. |
| Muted pink | Scored isolated checks exist, without a correct isolated response in the record. |
| Thin neutral outline | There is no scored isolated check for this skill. This is unknown, not a low measured ability. |
| Separate amber clock | A recorded review schedule is due. This does not establish forgetting or proficiency. |

The ring is categorical. Segment length, circle size, node radius, and opacity do not encode a probability of mastery. Earlier success is not erased by a later error: the history retains both, and the next-check suggestion can respond to the later result.

The renderer uses a shared overlay canvas for its WebGL and perspective-Canvas paths. It draws at most 48 detailed rings on wider views, 24 on narrow views, and 320 compact glyphs. Selection and zoom reveal detail without placing thousands of labels in the DOM. The word list exposes the same three skill states and review timing as text.

## Inspect a word

The Evidence tab separates recognition, recall, and production. Each skill shows correct/total isolated responses without help, correct/total assisted responses, valid delayed checks, and explicitly reported new-context checks. Delayed and new-context counts are subsets of unaided isolated checks; they are not additional independent totals.

Compound-task participation and unscored responses stay separate. A correct response to a task containing several words does not establish which individual word capabilities caused that response. The History tab retains the original modality, assistance, scope, time, task label, and reported outcome. Its visible list is bounded; no records are deleted to produce that list.

The next-check card is a transparent rule-based suggestion. It can recommend a due review, an isolated unaided check, revisiting context after an incorrect response, or a delayed/new-context check. It does not launch a new exercise, claim a learned intervention policy, or invent a production scorer. The existing Nabu exercises are unchanged.

The Connections tab still shows the selected word's exhaustive cosine comparisons and nearby suggestions. Semantic similarity never transfers learner evidence to a neighboring word.

## Filter and replay

The learning lens focuses on all three skills, recognition, recall, production, or scheduling. Filters select words with isolated checks, unaided evidence, assisted success only, checks without success, no isolated assessment, or due reviews. Skill-specific filtering reads only the chosen skill. Summary counts concern the current learner's vocabulary in the selected languages.

Changing the learner swaps its records, schedule, and history. Changing a lens or filter does not recompute semantic coordinates. Timeline scrubbing excludes later observations. A current schedule snapshot cannot reconstruct a past schedule, so earlier views explicitly display historical scheduling as unavailable.

On a narrow screen, a learner selector appears above the map. The Word profile button moves to the selected word's evidence panel. The original sidebar still provides language and connection controls.

## Data sources and boundaries

The hosted Site remains a demonstration with 4,320 authored entries and trained multilingual vectors. Each of its three fictional learners has six illustrated words in each of the 12 supported languages: 72 example words and 180 authored observations per learner. The original vocabulary-growth events and vector catalog are unchanged. These 540 observations are interface fixtures, not learning outcomes or model validation.

Ordinary Nabu backup imports preserve validated learning/reference mode and canonical schedules when present. A legacy schedule named `production` is displayed as **Recall a form**; it does not become evidence of open-ended production. Invalid or missing schedules remain unavailable. Review repetitions, lapses, intervals, and ease never create an assessment result.

Optional imported assessment bundles use `learnerEvidence.schemaVersion: 1`. Every observation has an exact profile, node, language direction, concept, and context binding; a stable event ID; a time and corresponding day; a modality; assistance; isolated/compound scope; and an explicit scored or unscored result. Duplicate or conflicting identities and malformed records are rejected. A delayed check must refer to an earlier correct, isolated, unaided result on the exact same target at least a day earlier. New-context flags remain unverified reports.

An import creates a new local profile, even when the file claims an account owner. Its evidence is visibly labeled imported and unverified. Export retains the evidence and normalized schedules. Authenticated-account exports can be reimported offline without granting account authority.

The authenticated account bridge accepts a versioned canonical scheduling extension with exact owner/card/target binding. Its current contract does not attest research assessments, so an injected assessment bundle is rejected there. Clearing an account removes the learner cache, panel, hidden word-list text, graph labels, and evidence canvas synchronously, including when animation frames are paused.

## Source map

| File | Responsibility |
| --- | --- |
| `public/learner-profile.mjs` | Validates records, separates schedules and evidence, applies time boundaries, and creates display projections. |
| `public/demo-learner-profile.mjs` | Creates explicitly fictional examples across all registered languages. |
| `public/learner-profile-view.mjs` | Escaped text presentation, skill filters, and node-inspector markup. |
| `public/learner-overlay.mjs` | Bounded categorical glyph planning and shared canvas rendering. |
| `public/graph-state.mjs` | Import, export-roundtrip boundaries, and browser-local ownership. |
| `public/account-client.mjs` | Existing session-bound account transport plus validation of canonical schedule metadata. |
| `public/app.mjs` | Connects map, inspector, filters, timeline, accessible list, and account clearing. |

## Connect the real backend

`integration/node-profile/backend/` contains an exact-baseline patch for the previously delivered connected Nabu candidate, a payload contract, tests, and hashes. The patch preserves the authenticated route's session, generation, revision, and source-snapshot checks. It makes no database writes or schema changes.

`integration/node-profile/frontend/` contains the corresponding host-frontend integration. The authenticated HTML entrypoint must be updated together with the JavaScript because the richer inspector needs additional DOM controls. Do not drop demo HTML into an authenticated account route.

These integration patches are reviewable source. Publishing the Site does not deploy the connected FastAPI backend, grant Patrick access, bind canonical cards to research nodes, or activate a trained learner posterior. Real assessment/model binding remains an explicit integration task. The reconstructed candidate's acceptance flags are unchanged.

## Validation

The Site's complete suite passes 129 tests, including the original planner checks. Focused checks cover exact target/owner isolation, all 12 languages, delayed-check anchors, historical cutoffs, import/export identity, schedule separation, unsafe text escaping, renderer bounds, and synchronous clearing in both renderer paths.

The exact host frontend patch passed 122 account, DOM, projection, and renderer checks, including library-reset fencing and clearing a closed word list while animation frames are paused. These overlap some Site checks and are not added to them as distinct tests.

The backend patch passed 94 Python checks with one preexisting real-encoder test skipped because its separate model assets were not configured. That result is recorded independently in its provenance file.

Browser QA covered the actual local app: visible evidence rings and review clocks, profile changes, skill-specific filters, history conditions, historical evidence cutoff, schedule suppression, exact connection scores, accessible word-list states, and a 390px iframe containing a 375px CSS viewport without horizontal overflow. The observed renderer was the perspective Canvas fallback. Physical touch and an actual WebGL browser execution were not verified in this session. Production publication is verified by the Sites deployment response; production account assessment integration is not claimed.
