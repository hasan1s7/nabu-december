# Original intake, exact selection, and source correction

This report covers the intake, occurrence selection, and declared source-context work assigned for steps 16–17 and 22. The implementation and scoped checks below do **not** constitute Desktop Alpha acceptance. The authoritative integrated build, package identity, and final release gates belong to [CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). Native Windows, installed-browser interaction, and linguistic quality remain separate acceptance requirements.

The inspected starting delivery was commit `4336ebcb34cfbf503d726c31aee39ef782693ce7`, on `work/desktop-alpha-foundations`, whose executable manifest identified source `4f9f4a390c4919aed2b48ca088a18f90441e7508`. These are the baseline identities, not a certification of the changes described here. [The scoped source receipt](evidence/intake-source-receipt.json) records the source and test file hashes used for this work; the integrated release record supersedes its uncommitted-worktree identity once the release lead freezes the candidate. No GitHub push was performed.

## Reproduced defects and repairs

The observations below came from the existing shipping Lexa bundle in its DOM fixture and the existing Circuit parser before editing. They are recorded with their synthetic inputs in [the baseline observations](evidence/intake-baseline-observations.json).

| Observed defect | Implemented behavior |
| --- | --- |
| Circuit TXT intake removed the BOM and normalized CRLF/CR. Subtitle intake removed cue padding and did not retain the original file. | One shared browser parser retains the exact decoded UTF-8 file. TXT reader text preserves every original unit. Subtitle reader text retains exact cue payloads and a mapping into the retained file. The server independently re-derives and validates that mapping. |
| A malformed subtitle minute component such as `00:99:00,000` was accepted. | Timestamp components, increasing cue times, the 24-hour timing limit, source size, file size, and cue count are checked before intake. A malformed WEBVTT header without the required blank separator is rejected instead of silently losing the first cue. |
| A 20,001-unit Lexa guest passage was added to the active library before the eventual save rejected it; durable storage still held the old library. | Lexa validates a candidate document and complete bounded snapshot before inserting or replacing active data. An invalid passage remains in the form with an actionable error. |
| A delayed file read overwrote text that the learner had typed while it was in flight. | File completions are bound to the same form, account epoch, read sequence, and unchanged empty draft. Replacing the form, typing, pasting, signing out, or loading a later file makes an older completion inapplicable. |
| File provenance could be omitted when a Circuit source was projected or opened as a highlighted subpassage. | Projection, intake, source identity, and highlighted-subpassage forwarding retain `sourceImport`. Account reset clears both the retained original and pending read state. |
| Integration review caught the new provenance validator blocking the existing subtitle timing-correction control, and an unchanged CRLF textarea being treated as changed text. | Timing-only corrections retain original text/ranges and the original file, label current timing as explicitly edited, and keep the exact prior selected occurrence. Textarea normalization alone does not remove supplied timing. The affected handler and API paths have dedicated regression checks. |
| Unbound offsets could appear valid after a source or declared context changed. | New positions carry an exact source-context fingerprint plus existing server document/hash/source-reference identity. Correction receipts clear an unchanged old position while preserving a newer local selection awaiting its own reconciliation. |

The help/persistence workstream also binds generated cards, analyses, questions, and line translations to exact occurrence ranges and the authoritative source reference. This report's repeated-term test checks that requesting help for the second same-line occurrence cannot display it on the first occurrence. The broader cache, cancellation, uncertain-response, and exposure behavior is documented by that workstream's evidence.

## Accepted intake contract

The browser implementation is [nabu-source-intake.js](../../public/nabu-source-intake.js); the independent server implementation is [lexa_contracts.py](../../lexa_contracts.py). Both validate these boundaries:

| Input or field | Current supported behavior |
| --- | --- |
| UTF-8 TXT | At most 100,000 file bytes and 20,000 UTF-16 reader units. Exact BOM, CRLF/CR/LF, leading/trailing whitespace, combining marks, and supplementary characters are retained. Invalid UTF-8 and unsupported control characters are rejected. |
| SRT / VTT | Same file and reader bounds, at most 80 cues. VTT requires its `WEBVTT` header. Each nonempty cue supplies valid start/end times within 24 hours. Nothing is silently truncated. |
| Subtitle reader text | Concatenates exact cue payloads with one LF separator between cues. Payload whitespace and internal line endings remain exact. Header metadata, cue identifiers, original timing lines, blank separators, and VTT NOTE/STYLE/REGION blocks remain in `rawText`. |
| Subtitle markup | Cue markup is retained as literal text. This is a bounded text-and-timing intake path; it does not claim a full SRT/WebVTT layout or styling renderer. |
| Paste | An empty-form clipboard paste captures exact supplied text before textarea CRLF normalization. Browser textarea offsets are translated back to the retained source's UTF-16 offsets. Subsequent edits are used as the active edited text. |
| Language | The learner chooses one of the existing twelve registered languages, or existing unresolved `Other` where Lexa already offers it. Script and variety declarations do not add registry languages or infer linguistic identity. |
| Variety | Optional learner-supplied text is retained through source storage and correction. For example, Traditional Chinese text can remain registry language `zh-CN` with variety `Traditional script`. The server labels a declared variety `learner-declared-unreviewed`; it does not claim that the variety has been reviewed or mapped to a new registry entry. |
| Source link / media | Existing source links remain separate from language and mode. Media declarations are bounded `audio`/`video` references with an HTTPS URL, or HTTP on loopback, without embedded credentials. Loading a reference is not evidence that the remote media is available or correctly aligned. |

Original-file metadata has this shape:

```json
{
  "schemaVersion": 1,
  "format": "srt",
  "fileName": "original-subtitles.srt",
  "rawText": "exact original decoded UTF-8 file",
  "textStatus": "original",
  "cues": [
    {"id": "cue-1", "sourceStart": 32, "sourceEnd": 41, "start": 0, "end": 9}
  ]
}
```

The offsets in that illustrative schema are UTF-16 units. Actual accepted offsets must exactly match the retained file; clients cannot invent them. `sourceStart`/`sourceEnd` address a cue payload in `rawText`, while `start`/`end` address the same payload in the original derived reader text. The active `segments` retain the existing supplied-timing contract and are checked against those derived ranges.

After a successful text correction, `textStatus` becomes `edited`, the original file and original cue mapping remain available, and active old cue timings are removed. A correction cannot silently attach the old timing ranges to changed text. An unchanged edit form whose only apparent difference is browser CRLF normalization does not create a correction. The account backend creates a new immutable source identity for changed text or declared source context, archives prior annotations and positions, and does not convert old manual marks or help into evidence for the corrected source.

The existing **Correct section timing** control remains available for unchanged imported subtitle text. An explicit timing correction adds optional `sourceImport.timingStatus: "edited"`; `textStatus` stays `original`, and the original timing lines remain in `rawText`. Active cue IDs and exact text ranges must still match the original mapping, while their validated timing values or timing confidence may change. A later text correction removes this active timing marker and drops the inherited cue timing. The retained original is never rewritten to pretend that it supplied the learner's correction.

Original-file data can be up to 100 KB even when reader text is much shorter. The document's `sourceImport.rawText` has a dedicated bounded allowance; the overall 4 MiB snapshot limit remains in place. An oversized or unsupported export is still rejected through the existing explicit import workflow. Normal source edits do not cause an implicit guest upload or merge.

## What the visible selection controls support

Lexa exposes term tokens, line/verse context, and spans made with its existing mouse drag or Shift-click token controls. Its active subject signatures and help requests use the original reader text's UTF-16 start/end range. Repeated same-line words and repeated lines therefore remain different occurrences even when their normalized vocabulary key is shared. Tests invoke the visible token and Shift-click paths and compare `source.text.slice(start, end)` with the exact expected passage, including a CRLF between selected lines.

This does not claim arbitrary native character-range selection in Lexa. Circuit has its separate native selection path, currently bounded to 600 UTF-16 units for opening a selected phrase. The scoped Circuit test constructs a DOM Range through that existing handler, then checks the resulting intake and actual server projection. Real pointer, touch, browser selection, keyboard, and assistive-technology behavior still require installed-browser acceptance.

The language checks cover all twelve registry entries. They include Japanese/Korean word segmentation, Arabic combining marks, emoji, composed/decomposed text, and Turkish `I/İ/ı/i`. Turkish vocabulary grouping retains the dotted/dotless distinction; source ranges always retain the exact original forms. These are data and interaction-contract checks, not evidence of native-speaker review or semantic analysis quality.

New reading positions use `positionAnchor(text)` and `positionAnchorCurrent(anchor, text)` from [lexa-core.js](../../public/lexa-core.js). The SHA-256 context fingerprint includes exact reader text, declared language/variety, source link, retained original-file metadata, segments, and media. It avoids copying a large original file into every position. Tests compare it with Node's SHA-256 implementation. Existing assigned server document identity, source hash, and source reference must also match. Ordinary annotation revision changes do not invalidate an unchanged source. Legacy unbound positions are not retroactively certified; the integration preserves their compatibility boundary and binds the next explicit selection.

The study keyboard repair keeps Enter/Space native on focused controls, and preserves arrow/undo shortcuts on the focused study card. The release lead's accessibility suite verifies that repair against regenerated shipping assets.

## Scoped verification and evidence

Run from the repository root with the documented Python dependencies and `npm ci` installed:

```bash
python -m pytest tests/test_desktop_journey_intake.py tests/test_circuit_frontend_api.py -q
node --test tests/desktop-journey.intake.test.mjs tests/desktop-journey.intake.dom.mjs
node --test tests/circuit-core.test.mjs tests/circuit-days23.dom.mjs tests/circuit-experience.dom.mjs
node --test --test-name-pattern='subtitle import preserves' tests/circuit-days23.dom.mjs
```

| Check | Observed result | Evidence |
| --- | --- | --- |
| New intake contracts plus Circuit frontend API | **75 passed**: 53 intake tests and 22 existing API tests. Actual SQLite account/source storage and HTTP handlers are exercised. | [Python log](evidence/intake-python.log) |
| Parser parity, exact context fingerprints, and visible Lexa intake/selection | **36 passed**: 17 pure/contract Node tests and 19 DOM-emulation tests. The Lexa DOM suite bundles current source in memory; it does not write shipping assets. | [Node and DOM log](evidence/intake-javascript-dom.log) |
| Circuit core, actual-handler DOM journey, and existing Circuit UI regressions | **77 passed**. This scoped run preceded the final highlighted-provenance and timing-correction repairs; the exact affected flow is checked separately below. | [Circuit regression log](evidence/intake-circuit-regression.log) |
| Subtitle import, player behavior, highlighted original-file propagation, and explicit retiming | **1 passed**. The final affected-flow test retains the BOM/CRLF upload through projection, remount, a repeated-word highlighted subpassage, and timing-only correction without rewriting its source text or original timing lines. | [Highlighted-subpassage log](evidence/intake-highlight-http-dom.log) |
| Existing Lexa contracts, backend, and authority checks | **112 passed** during development. This was a scoped regression check, not a final release gate. | The integrated release gate must rerun these tests for the frozen candidate. |

The API checks keep original file bytes, cue mappings, declared variety, and source history for all twelve registered languages. Corrections create different source references, remove active old positions, and leave the prior sources available. Tests verify that this work creates no research observations or scored response evidence.

## Remaining acceptance boundaries

- The release lead must build and test the frozen shipping bundles and delivered archive. In-memory source bundles and earlier-revision tests do not certify those artifacts.
- Native Windows file selection, UTF-8 decoding and malformed-file errors, writable installation paths, restart, backup/restore, and actual browser-origin behavior remain unperformed in this Linux workspace.
- Installed Chromium cannot start in this workspace because its process-singleton socket creation is denied before UI interaction. DOM-emulation and handler checks do not substitute for native browser acceptance.
- Human pointer/touch selection, bidirectional layout, IME input, keyboard focus, and assistive-technology behavior need browser checks against the exact release candidate.
- Real providers, remote playable media, subtitle timing accuracy, and linguistic quality have not been accepted by these fixtures. Supplied timing and variety remain unreviewed declarations.
- `productMode: null` and the existing product-mode definitions are unchanged. Explore, Lexa, Read, Saved, Practice, and Capture remain entry points; this work does not declare them product modes.

No destructive migration is needed for this additive metadata. Preserve existing browser exports and server backups before upgrading. A browser that carries new original-file fields still needs the matching application/server version; use the release record's database restoration and browser-origin instructions for rollback. Do not treat a newer-source receipt, a fresh empty installation, or this report alone as proof of delivered-package recovery.
