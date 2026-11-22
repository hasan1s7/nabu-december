> Historical revision record. For the current consolidated package, instructions, and acceptance status, use [CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). Evidence below applies only to its stated revision.

# Capture demo and Lexa signup correction

This is a targeted update to the Nabu × Lexa delivery at commit
`2389b23d00d330fdc14c935d3416b6c33a981c25`.

## What was wrong

The Capture page returned HTTP 200, but contained inline JavaScript and CSS.
The server attached the main application's Content Security Policy, whose hashes
did not authorize those different inline blocks. A successful page response did
not establish that the interactive demo could initialize.

The evidence is recorded in `baseline-policy.json`: both original inline hashes
were absent from the actual server policy. The fix extracts the same JavaScript
and CSS bytes into same-origin files that the existing policy already permits.
The server security policy and authentication requirements were not weakened.
Static Pages and native asset lists include the two new dependencies. The page
also references the existing favicon instead of relying on a missing favicon.ico.

Lexa's account form advertised bounds that disagreed with the server, omitted
invitation input, replaced useful errors with a generic message, and discarded
the registration recovery code. The corrected form matches the handle bounds,
distinguishes existing-password login from new-account registration, accepts an
optional invitation, and displays safe server errors. Successful registration
shows the recovery code only after verifying the current account and session.
The code is not stored in the reader state, local storage or exports; account
changes clear it. Concurrent submissions are serialized.

## Install the update on the existing Windows copy

1. Close the Nabu browser tab and stop its running launcher with Ctrl+C.
2. Extract `Nabu-Capture-and-Signup-Fix.zip`.
3. Open the extracted `Nabu-Capture-and-Signup-Fix` folder. Copy the **contents
   of its `update` folder** into your existing Nabu application folder, the one
   containing `server.py`. Merge matching folders and replace matching files.
4. Start Nabu with the same launcher you were using.
5. Open `http://127.0.0.1:8000/capture-demo.html` and press Ctrl+Shift+R once.
   Try **Play the demo**, then **Try it yourself**.

This is an update, not a standalone application. The manifest identifies every
included file and its previous/replacement digest. Runtime corrections are the
four `public/` files: `capture-demo.html`, `capture-demo.css`, `capture-demo.js`
and `lexa.js`. The other files preserve maintained source, reproducible packaging,
and verification evidence. No account database, environment configuration,
password or recovery credential is included.

The Capture page remains an interactive concept demonstration using original
placeholder scenes. Its Save/Familiar actions remain inside the demonstration.
It does not capture another application and does not require an account.

## Create an account on your actual running instance

Open `http://127.0.0.1:8000/friends`, select **Create account**, and enter the
chosen handle and password. The corrected Lexa account dialog is also available
at `/lexa` through **Sign in / data**.

- Handle: 3–24 letters, digits or underscores.
- New password: 12–128 characters. An existing password is used for login.
- Invitation: required only if this local server has an invitation configured.
- Save the recovery code shown after successful registration somewhere private.

Accounts belong to the database of the server receiving the request. Creating
one in a different workspace does not create it on your Windows computer. This
update does not provision an account or change any password requirement.

## What was verified

The frozen implementation was
`79d541f390ac10d04aa92504caf42e1cb207aaf3`, with executable source fingerprint
`d269621a6d67320773dd817261cddb7cc76b5bc13b861bc18c883e4a9f7eee5b`.

`verification/results.json` records:

- 34 Capture and Lexa DOM tests passed, including actual shipped external demo
  loading, Play/Try, lookup, Save/Familiar/Undo, keyboard navigation, signup
  validation/errors, invitation submission, recovery-code privacy and account
  changes. Play's timeline uses compressed fixture timers; it is not a real-time
  browser recording.
- 6 server tests passed: served Capture assets under the actual strict policy,
  video byte-range delivery, existing media policy, registration/password hashing,
  password minimum, hostile-origin rejection and duplicate handles.
- The Lexa reference/build freshness check passed.
- Prepared native assets and their recorded source inputs matched. No native
  application was compiled or installed.
- The actual reader with real HTTP/accounts/SQLite completed 313 HTTP operations
  across all twelve registered languages; all 13 journey checks passed. Provider
  output was synthetic. No real provider call or user account was created.

The source did not change during these checks. This is targeted hotfix evidence;
the earlier eight-gate release counts are not presented as a new full-suite run.
DOM tests do not establish actual browser rendering, CSP enforcement, physical
device accessibility or Windows installation acceptance. The browser environment
was unavailable for that verification.

## Backup warning

The screenshot's backup `OSError` is separate from the Capture policy defect.
The backup worker catches that error and the server continues running. The log
does not include the OS error number, so it does not establish which filesystem
operation failed or that credentials are wrong. This update does not change
backup behavior or claim to repair that warning.

## Scope and rollback

The patch adds no backend route or schema migration and does not weaken the
12-character registration minimum. To roll back these source changes, restore
the matching source files from the preceding delivery; retain the existing
account database and configuration. Earlier release evidence remains unchanged.
