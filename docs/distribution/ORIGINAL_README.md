> **Lexama 0.3 review candidate:** all 12 registered languages now use the included open dictionary snapshot. See [the release note](docs/lexama03/RELEASE.md) and [measured coverage](docs/lexama03/COVERAGE.md). This isolated candidate is not merged or deployed; older release evidence below remains historical.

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

To edit source, install the pinned development dependencies using `requirements-lock.txt` and `npm ci`, rebuild with `python tools/build_lexa.py`, `python tools/build_standalone.py` and `python tools/build_pages.py`, commit source locally, then generate identity with `python tools/build_identity.py --write --require-clean`. See the current record for exact verification commands. No GitHub push is authorized by this handoff.

## Historical records

The preceding desktop candidate and its exact records are retained in [desktop journey history](docs/history/desktop-journey/INDEX.md). Earlier [desktop foundations history](docs/history/desktop-foundations/INDEX.md) is also preserved. Still earlier root instructions are preserved byte-for-byte in [pre-desktop-foundations history](docs/history/pre-desktop-foundations/INDEX.md). Older release, research, Lexa, and Capture reports remain evidence of those revisions only. Their dates, branch labels, package names, and test totals do not certify this build. Use CURRENT_RELEASE.md to resolve differences in operational instructions.
