# Nabu Chrome · Circuit preview

The extension brings the shared **Read / Saved / Practice** experience alongside
existing capture, private notes, translation and recording controls. It uses the
same account, sources, task responses and intervention service as the website.
It requires the accompanying full Python + Node server; static GitHub Pages
cannot supply private APIs. This is an unpacked preview, not a Web Store release.

## Install and connect

1. Start the updated full Nabu application and sign in.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**,
   and select this directory containing `manifest.json`.
3. Copy its extension ID. In Nabu, open **Settings & data → Manage extension
   connections**, enter that ID and create a connection token.
4. In the extension's **Connection** options, enter the server origin (for
   example `http://127.0.0.1:8000`) and paste the token. **Check connection & save**
   confirms the exact account. Remote servers require HTTPS and host access is
   requested only for the selected server.

The revocable bearer token is bound to this extension ID and stays in trusted
extension-local storage, never Chrome sync, page scripts or URLs. The Circuit
transport pins account and connection before and after each request, discards
stale responses, and clears private views when connection or authority changes.

## Highlight → understand. No screenshot.

Highlight selectable text on a normal page and choose **Understand selection in
Nabu** from its context menu. This explicit gesture opens the shared reader with
the selected phrase and surrounding excerpt. When connected, that excerpt is
sent to your Nabu account for source intake. The whole page, Capture note and
screenshots are not sent. A supported page-declared language is an editable
initial hint, not language detection. Explicit language choices are preserved;
missing or unsupported declarations lead to a choice before transmission.

This direct route leaves existing Capture text and private notes intact. Its
separate request is bound to the account and consumed once. **Capture selection
in Nabu** only fills a local draft. **Read this selection** in Capture explicitly
opens that draft in the shared reader.

Editable fields and browser settings pages are not captured. An image, scanned
document or unselectable subtitle does not silently start OCR. Type or paste a
permitted transcript when selectable text is unavailable. No screenshot, history
or passive-content permission was added.

## Read, keep and return

- **Read:** the shared card preserves phrase, passage and source locator. Help
  uses authored material or the existing bank/configured translation service.
  The Capture provider-consent checkbox remains respected. Machine translations
  and draft bank meanings remain labeled.
- **Saved:** kept Circuit passages appear in the same account on web and Chrome.
  Existing Capture word/note saves remain in the ordinary vocabulary library;
  the extension does not create a second copy of those records.
- **Practice:** eligible authored tasks use the same server scorer and evidence
  ledger. Assistance is recorded before the answer. Arbitrary captured passages
  do not acquire fabricated exercises or mastery scores.
- **Preferences and feedback:** the shared surface uses the account APIs.
  Unsolicited interventions default to off, with separate stopping-point gates.

Source links use the existing sanitizer: tracking queries and fragments are
removed, except valid YouTube video identifiers. The Capture source-link checkbox
controls whether URL and playback position accompany intake. Positions use whole
seconds. Private notes and typed meanings never automatically enter Circuit
intake or provider lookup.

## Existing Capture controls

Editable context, confirmed meanings, private notes, transliteration, speech and
explicit audio recording remain available. No passive recording starts. Audio
uploads only on **Transcribe**, requires the configured optional local model,
and remains an editable draft. Closing the panel stops recording. An audio
picker does not discover source URLs.

Unsaved Capture material is session-only; save before quitting Chrome.
Reconnecting or rotating a token preserves separate account drafts and uncertain
save requests. Explicit disconnect removes the local connection and that account's
draft; drafts belonging to other accounts remain separate. Revoke the token in Nabu to
invalidate it server-side. Disconnecting does not delete saved account records.

Milestone 33 implementation and its still-open installed-browser acceptance are
recorded in [the platform milestone record](../docs/milestones-31-40/platforms/README.md).

## Build and verification

`circuit/` is generated from the identical website UI and client sources, with a
dependency/hash manifest. There is no separate extension learner policy or scorer.

```bash
python3 tools/build_circuit_extension.py
python3 tools/build_circuit_extension.py --check
node --test tests/circuit-extension.test.mjs tests/extension.test.mjs
node --test tests/circuit-extension.dom.mjs
.venv/bin/python -m pytest -q tests/test_circuit_extension_api.py
```

Checks exercise actual modules, explicit Chrome API fixtures and real ASGI/SQLite.
They do not establish an installed Chrome runtime. Native permissions, real
selection injection, microphone/tab audio and browser layout still need an
installed-extension acceptance pass. Minimum declared Chrome remains 116.

## Open an excerpt in the founder reader

In the Capture panel, review the selected words and context. Choose **Use this
excerpt in the founder reader** and **Export selection file**. Open that file
under **Bring your own text** in the founder preview. This local transfer works without
a connected translation or learning server. A captured exact range uses UTF-16
offsets into the excerpt. If the user edits the excerpt and the same quote
appears twice, the reader asks them to locate it. The file omits the page
address, title, account details, notes and player position. It can reopen the
imported excerpt. It cannot navigate back to the live browser tab.
