# Installed Chrome verification

Run on the exact candidate and extension package recorded by the stress suite. This directory contains two authored fixture pages, a package/input verifier and a native acceptance procedure. The source for the UI labels below was the private repository’s `chrome-extension/README.md` at `cbd427ed9f2655838d4f7c41f17d5208ba89ee05`. That documentation SHA is not a candidate or an installed build.

## Prepare the release inputs

1. Obtain the stress receipt, its full SHA, ZIP and SHA-256. Use a fresh local checkout of that SHA for the full Nabu backend, a new test database and disposable accounts. Collect no real browsing history or student records. Keep the service local or use an authorized candidate service. Do not configure an external translation provider for this fixture.
2. Unpack the recorded ZIP into a new empty directory. Find the packaged extension's `manifest.json`. Verify every file in the exact directory you will select in Chrome, using Python 3.11+ and a real Google Chrome or Chrome for Testing executable.

   ```sh
   python3 verify_install_input.py --sha "$RC_SHA" --expected "$PACKAGE_SHA256" \
     --package "$PACKAGE_ZIP" --manifest "$MANIFEST_PATH_INSIDE_ZIP" \
     --unpacked "$EXTRACTED_EXTENSION_DIR" --chrome "$CHROME_BIN"
   ```

   Preserve the verifier's JSON output. Its SHA is operator-supplied and must match the stress receipt. The verifier compares the entire package hash and unpacked extension contents. Its output alone cannot attest installation.
3. Start Chrome with a new profile. Keep its directory for the restart test. An unpacked install through the browser avoids dependency on version-specific command-line extension-loading support.

   ```sh
   PROFILE_DIR="$(mktemp -d)"
   "$CHROME_BIN" --user-data-dir="$PROFILE_DIR" --no-first-run chrome://extensions
   ```

   Enable Developer mode and choose **Load unpacked**. Select the verified directory. Record observed Chrome product/version, the displayed extension version, installed ID and enabled status. Create the extension connection in the disposable account via **Settings & data → Manage extension connections**. In extension **Connection**, check and save the local origin and connection token. Keep the token only in the browser. Re-verify the unpacked directory after the run. A replacement ZIP, modified unpacked file or different server build invalidates the prior pairing.
4. Start the fixture server in this directory. Use only the two URLs it prints. Keep the port and paths stable across both source versions.

   ```sh
   python3 serve_fixture.py --version 1
   ```

5. The product needs eligible authored tasks for real **Practice** checks. Before starting, confirm that the candidate's supported authoring/intake path links its versioned assignment, first check and fresh check to the occurrence under test. Use the prompts and keys below to author cleared items through that path or record the IDs of equivalent reviewed items. Capture the canonical mapping between served occurrence, content ID, version, selected span, and the two task refs. If the product exposes an arbitrary capture only, exercise capture and save, record the missing task link, and leave the end-to-end gate open. A separate catalogue exercise cannot close it.

## Authored passages and checks

Each URL repeats the same target phrase. Always start on the second occurrence, never the first text match.

| Page | Exact V1 target and identifying context | Practice check and key | Fresh unaided contrast and key |
| --- | --- | --- | --- |
| `/spanish` | `el libro` in paragraph 2, “En el jardín, Elena prestó el libro a Nora.” | Who received the book in the garden? **Nora**. Hint for the helped path only: look after “a”. | “En el jardín, Nora prestó el libro a Elena.” Who received it? **Elena**. |
| `/mixed` | `كتاب Q7` in paragraph 2, “في المكتبة، أعارت مريم كتاب Q7 إلى سلمى يوم الاثنين.” Select the Arabic word and the Latin label in DOM order. | Who received Q7 in the library? **سلمى / Salma**. Hint for the helped path only: look after “إلى”. | “في المكتبة، أعارت سلمى كتاب Q7 إلى مريم يوم الاثنين.” Who received Q7? **مريم / Maryam**. |

## Run the native UI and reconcile evidence

Exercise both pages end to end. Use two separate clean disposable learner histories for the hinted and unaided first answers to the same practice item. Keep source, task version, chosen answer and scorer fixed for the pair. Do not synthesize events. Read only the disposable histories through the release’s existing evidence view or a read-only local export. Start and end each case with the same scope filters; normalize IDs to local case aliases only after matching the originals.

| Row | Operation in installed Chrome | Required UI observation | Evidence comparison |
| --- | --- | --- | --- |
| E01 | Select the second target, then choose **Understand selection in Nabu** in the native context menu. | The actual extension opens and shows the intended phrase, language and context. | Match the source version and occurrence against paragraph 2. |
| E02 | Request reading help in one path and decline in the paired path. | Requested help is visible; declining returns to reading. | Report each help timing. Opening help alone yields no mastery increment. |
| E03 | Keep the passage, keep it again, and continue to the last sentence. | Exactly one saved entry for that occurrence; ordinary reading can continue. | Report before/after kept-row and event counts. Repeated physical gestures may have separate documented interaction events; count logical records and mastery separately. |
| E04 | Reload, quit all windows in the test profile and restart with the same profile. Open Saved and use the displayed return action. | Record destination URL, paragraph, selection and neighboring words. It must identify paragraph 2, including the mixed-script boundary. | Match persisted source/version/span and saved row. A URL alone does not distinguish two occurrences. |
| E05 | Open the linked practice item, submit the same correct first answer in the two histories, with an in-check hint in one only. Close and reopen the panel. | Record how the first response and assistance appear after reopening. | Compare pre-answer support, task/check ID, skill, first response, independent/assisted evidence and relative order. Reading help and in-check help must remain distinguishable. |
| E06 | Answer the fresh item once without opening help. | New item appears, answer and scored status correspond to its own key. | Distinct task/occurrence; include prior exposure and no in-check hint. A skip is a separate outcome. If unavailable, record it explicitly. |
| E07 | Open another selection and cancel before saving or answering. | The previous reading position is recoverable. | Compare saved count, completed attempts and skill evidence before/after. An actual cancel event is allowable. |
| E08 | With mouse set aside, enable Chrome caret browsing if needed. Focus the passage, select the target, open native context menu with the platform keyboard, invoke the Lens action, tab to controls, close and return. | Record the observed key sequence, visible focus, returned focus and retained selection. Report any trap/lost location. | Record the final occurrence and whether any unintended save, help or answer occurred. No screen-reader inference. |
| E09 | Sign out via the app. Inspect the extension, reload and reopen. Then revoke/disconnect the disposable extension connection and reconnect through its normal flow. | Record separately what web sign-out, server-side revocation and extension disconnect each do, against their documented scopes. After revocation/disconnect, prior account data should be inaccessible in panel. | Check saved records survive legitimate reconnection, stale responses cannot repaint private data, and the two answer histories stay distinct. Never export browser storage or tokens. |
| E10 | Stop the fixture server. Run `python3 serve_fixture.py --version 2` on the same port, then reload the same URL. Return to the old saved occurrence. | V2 inserts an identical earlier phrase and removes the old target. Record a stale-version signal, an explicit old-version view or a request to reselect. Landing at a different matching phrase as if it were the old occurrence fails. | Compare source version, selected occurrence and existing evidence before and after; V2 cannot silently inherit V1 evidence. |

Record each row for each language and label any missing dependency. An observed product contradiction is FAIL. Inability to run or inspect the assertion is BLOCKED. The operator may copy this row shape into the shared release ledger:

```text
case | fixture + version | learner alias | full candidate SHA | package SHA-256 | Chrome version + extension ID | action | expected | observed UI | observed evidence delta and order | local sanitized receipt | PASS / FAIL / BLOCKED
```

Capture only a cropped extension/fixture state, bounded counts, aliased event IDs, task/occurrence refs and help timing. Exclude tokens, cookies, private URLs, raw request/response logs, and profile data. Screenshots of the token, sign-in or account setup surfaces are unnecessary. Revoke the test extension connection at the end. Screen readers require an actual assistive technology session and a separate observation.
