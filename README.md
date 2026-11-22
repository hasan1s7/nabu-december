# Nabu December

The complete Nabu application, including the Lexa reader, Lexama 0.3 morphology and puzzle engine, backend, prebuilt frontend, and local launchers. App version remains **1.18.0**; this is a review candidate, not an accepted Desktop Alpha.

## Download and run

1. Download this repository with **Code → Download ZIP** and extract it, or clone it.
2. Install **Python 3.11 or newer**. To download the full offline dictionary automatically, install [GitHub CLI](https://cli.github.com) and run `gh auth login` using an account with access to this private repository.
3. Open **Download-Dictionaries.cmd** on Windows. On macOS/Linux, run `python3 tools/download_lexama_dictionary.py` from this folder. This downloads the 17 exact assets from the [Nabu December release](https://github.com/hasan1s7/nabu-december/releases/tag/nabu-december-2026-11-22), verifies their size and SHA-256, and installs them in `lexama/data`. Completed files are reused on retry. Approximately 3.2 GiB of dictionary data is needed.
4. Open **Start-Nabu.cmd** on Windows, **Start-Nabu.command** on macOS, or run `bash start-local.sh` on Linux. Keep its terminal open. First launch installs pinned Python dependencies and opens the local app.

**All 12 supported languages are retained.** The large dictionary files are release assets, not part of GitHub's source ZIP. The helper downloads the existing snapshot; it does not rebuild a smaller substitute or fetch a changed dictionary. No npm build is required for the shipped frontend. Connected research/practice services additionally require the Node version specified in `package.json`.

If you download the `.lexdb` release assets through your browser instead, install them with `python tools/download_lexama_dictionary.py --source-dir "PATH_TO_DOWNLOADS"`. To check an installed dictionary without changing anything: `python tools/download_lexama_dictionary.py --verify-only`.

Existing user data, local credentials, and browser profiles are not included in this repository. Follow the existing upgrade/backup instructions before replacing an installation. Keep the same browser profile and exact local URL to retain browser storage.

This distribution adds a verified dictionary-download helper. It does not claim new linguistic results, Windows acceptance, mobile acceptance, or human-learning evidence. See [distribution provenance](docs/distribution/README.md) and the historical release record below.

---

> **Original Lexama 0.3 release record:** all 12 registered languages use the open dictionary snapshot (downloaded from Releases in this GitHub distribution). See [the release note](docs/lexama03/RELEASE.md) and [measured coverage](docs/lexama03/COVERAGE.md). This isolated candidate is not merged or deployed; older release evidence below remains historical.

# Nabu milestones 31–40 candidate

**Start with [CURRENT_RELEASE.md](CURRENT_RELEASE.md).** It is the authoritative release record for this consolidated package: source and build identity, capabilities, evidence, defects, installation, backup, restoration, upgrade, rollback, and the next assignment.

This package retains application version **1.18.0** while separately implementing provider, platform, recovery and research milestones toward **1.18.1 Desktop Alpha**. Its unique build identity distinguishes it from earlier 1.18.0 packages. Desktop Alpha is **not accepted**. Windows and complete browser acceptance remain explicit gates. `release.json` is the canonical version/configuration source; `BUILD_MANIFEST.json` binds the delivered source bytes to the build. Read the manifest instead of identifying a build from a ZIP filename.

## Start and identify this copy

Extract the complete package into a new writable folder. With Python 3.11 or newer installed, use `Start-Nabu.cmd` on Windows, `Start-Nabu.command` on macOS, or `bash start-local.sh` on Linux. First setup needs internet to install the pinned Python dependencies. The shipped frontend needs no npm build. The connected research/practice services also require a supported Node runtime; missing optional providers do not prevent existing text, notes, and local word-bank use.

Keep the launcher terminal open. Use the exact address it prints (normally `http://127.0.0.1:8000/explore`). Open **Build & connection** in the sidebar or Settings to inspect served frontend/server identities, account-server connection, providers, and backup state, or download a redacted diagnostic report. A matching source identity does not certify Windows, providers, or release acceptance.

Before upgrading an existing installation, follow the populated-data procedure in the current release record. Preserve `.data`, `.env.local`, any external `NABU_DB`, the existing browser profile, and its exact scheme/host/port. A new port, `localhost` instead of `127.0.0.1`, or a fresh profile has separate browser storage. Do not clear site data to repair app loading.

## Find your way

| Entry point | Purpose |
| --- | --- |
| Explore | Existing discovery and first-use walkthroughs. |
| Lexa | Patrick's connected reader, with explicit Account & data imports and requested help when configured. |
| Read | The reading beta at `/learn`; choose Read. Classic own-text reading remains at `/read`. |
| Saved | Saved material in the reading beta; classic vocabulary remains at `/library`. |
| Practice | Practice in the reading beta; classic review remains at `/review`. |
| Capture demo | A clearly labeled concept demonstration at `/capture-demo.html`. It is not evidence of installed capture functionality. |

These are entry points and existing spaces. They do not define new product modes. Existing semantics and `productMode: null` are preserved; Patrick owns UX.

## Engineering and handoff

The [separate milestone record](docs/milestones-31-40/MILESTONES.json) identifies all ten scopes, exact evidence, external dependencies and remaining acceptance criteria. Read the [service](docs/milestones-31-40/services/SERVICES.md), [platform](docs/milestones-31-40/platforms/README.md) and [research](docs/milestones-31-40/research/RESULTS.md) reports. No live provider, deployed service, independent offsite host, installed Chrome/Android/iOS client, qualified reviewer or human study is accepted. The four computational experiments and their unfavorable results are retained separately from product claims.

To edit source, install the pinned development dependencies using `requirements-lock.txt` and `npm ci`, rebuild with `python tools/build_lexa.py`, `python tools/build_standalone.py` and `python tools/build_pages.py`, commit source locally, then generate identity with `python tools/build_identity.py --write --require-clean`. See the current record for exact verification commands. That historical handoff did not authorize a push. The separate Nabu December repository publication was explicitly requested by the owner on November 22, 2026.

## Historical records

The preceding desktop candidate and its exact records are retained in [desktop journey history](docs/history/desktop-journey/INDEX.md). Earlier [desktop foundations history](docs/history/desktop-foundations/INDEX.md) is also preserved. Still earlier root instructions are preserved byte-for-byte in [pre-desktop-foundations history](docs/history/pre-desktop-foundations/INDEX.md). Older release, research, Lexa, and Capture reports remain evidence of those revisions only. Their dates, branch labels, package names, and test totals do not certify this build. Use CURRENT_RELEASE.md to resolve differences in operational instructions.
