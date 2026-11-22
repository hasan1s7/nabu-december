# Days Two and Three — connected media and adaptation

Implemented in the existing shared Circuit surface. This document records code
and software verification; native installation, Chrome installation, visual
inspection and human learning outcomes require their own evidence.

## User-visible behavior

1. **A check that can run.** Snapshot, preparation/delivery and practice-start
   carry the versioned client capability contract. The shared view only offers
   the reviewed French device-voice task when a matching browser voice is
   actually available. Other auditory tasks without an authored playback asset
   remain unavailable. Written/choice/text activities continue to work under
   the ordinary audio-allowed default preferences.
2. **Real audio events.** Playing an authored device-voice sentence records actual
   `onstart`, `onend` or `onerror` events against that asset and attempt. A click
   alone never unlocks an answer. Stop/error does not become completion. Scored
   submission waits for the backend playback acknowledgement; original media
   is paused before starting a check. Device audio is labeled as a synthetic
   voice, not a different human speaker or the original song.
3. **Bring a permitted recording.** A transcript can carry an explicitly chosen
   HTTPS audio/video file URL (loopback HTTP is allowed for development).
   The player does not connect until its Open player control is activated.
   Play/pause, seek, playback rate and a bounded loop are real media controls.
   Provided or estimated segment timing remains labeled. Source playback
   position persists separately from the original link. Unsupported codecs,
   missing files and autoplay restrictions preserve the text and locator.
4. **Review a text or subtitle file.** UTF-8 TXT, SRT and VTT inputs are read into
   the existing draft before transmission. SRT/VTT cue timestamps become
   provided segment annotations; edited extracted text invalidates those draft
   timings. Oversized/invalid inputs are rejected without truncating or silently
   replacing the draft. The file must be explicitly opened after review.
5. **Prepare the chosen piece.** The normal reader can request versioned source
   analysis, inspect repeated forms and bounded sections, open a shorter
   source-linked section and return to the original. The bridge preserves the
   selected goal, original source reference, selection, seconds and scroll
   position. The backend retains the return reference across restart. These
   source features are never labeled measured personal difficulty.
6. **Correct a transcript.** A learner can submit a corrected transcript or
   adjust individual section timing. Changed text drops the new version's
   unconfirmed alignment; the old source and its timing stay intact. A concurrent
   correction keeps the unsent edit and offers the exact newer source with an
   explicit discard choice. Old saves never silently move to the new source.
7. **Purpose with several modalities.** The existing intent adapter accepts
   several selected modalities. An optional absolute deadline is explicitly
   confirmed with the device's IANA timezone. Editing it clears confirmation;
   nonexistent daylight-saving wall times are rejected, not normalized into a
   different appointment. Relative wording remains available independently.
8. **Adaptation that delivers something.** An adaptive contextual-help decision
   opens its actual selected task/support through existing read-only support
   events. Its explanation appears with the delivered help. A bridge decision
   opens the actual prepared section. After repair, **Try the check** supplies
   an explicit eligible task, so the learner cannot be trapped in repeated
   automatic repair. The start receipt preserves recommendation versus choice.
9. **Support is recorded.** Original-media start/stop, successful arbitrary
   lookups and private rehearsal answer reveal use `/sources/exposure`.
   Receipts create no knowledge claim. Failed acknowledgements retain the exact
   in-memory request for explicit retry and prevent starting/submitting a scored
   check until confirmed. No new browser persistence/outbox was added.

## Shared contracts and lifecycle

- New client methods: `analysis`, `revise`, `bridge`, `exposure`.
- Source-related controls use advertised server features. Older hosts retain
  their earlier flow; no new route is called merely because a button exists.
- Capability is technical availability, distinct from `allowAudio` permission.
- The source player and browser speech renderer are separate from task scoring.
- Source/goal/account epochs discard stale responses. On account change, the
  player stops and private drafts, deadlines, analysis, bridge references,
  exposure retries and media URLs are cleared.
- Workspace writes retain the Day One revision-checked serialization. Scroll
  position is saved after scrolling settles; exact player position is captured
  on pause/return. A locator for an external webpage is still not a promise of
  automatic seeking in that external player.
- No source, save, bridge, transcript correction, goal edit, player event or
  unscored rehearsal creates a scored success.

## Meaningful verification

`tests/circuit-days23.dom.mjs` uses the actual authenticated FastAPI application,
SQLite, model/runtime and shared client/UI. Its cases cover:

- Default settings, executable task selection, several goal modalities and a
  confirmed deadline surviving remount.
- Every language from `public/nabu-core.js`: private source → Keep → analysis →
  shorter bridge → restart → original return → unscored rehearsal → immutable
  correction, with zero invented response events.
- New York's nonexistent 2027-03-14 02:30 local time rejected; 03:30 preserved as
  the explicitly chosen instant and timezone.
- Concurrent source correction retains the local edit and exposes the exact
  successor reference, preserving the original source.
- Authored audio answer disabled until actual start/end callbacks are confirmed;
  click alone or playback error never becomes completion.
- A synthetic support-dependent history changes delivered support, followed by
  an explicitly selected check, actual response and return to the source.
- SRT upload preserves timing; media stays unrequested until a user gesture;
  real controller events record source exposure, speed/loop and saved position.

Browser media and speech event sources in these tests are controlled fixtures.
The server, database, policy, mutation validation and UI actions are real. This
is not evidence of installed browser/phone behavior, actual audio output or
human learning efficacy.

Run:

```sh
node --test --test-concurrency=1 tests/circuit-days23.dom.mjs tests/circuit-experience.dom.mjs tests/circuit-client.test.mjs tests/circuit-web.test.mjs
```

Rebuild the standalone web, shared extension and native web assets after source
integration, then run generated-product acceptance. Final totals and installed
client evidence belong in the canonical `EVIDENCE.md`.

## Remaining boundaries

Original media URLs must be permitted and reachable. Nabu does not turn a
YouTube webpage link into a media file or fabricate its transcript. Uploading
audio/video bytes, protected-media extraction and arbitrary external-player
seeking are not implemented by this shared player.

Scored audio is limited to existing reviewed tasks with a declared compatible
asset. The general media/import/bridge/correction/unscored path works across the
registered languages; this does not imply a valid listening or pronunciation
assessment exists in each language. The independent use of another language,
speaker or task still needs its own evidence.

An unacknowledged support event remains only in memory. Account change or app
termination discards it; the UI does not promise an offline durable private
outbox. Unknown outside assistance remains unknown. A source playback receipt
does not establish attention, audibility, comprehension or retention.
