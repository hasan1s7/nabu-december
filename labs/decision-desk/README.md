# Nabu Decision Desk | day-one kit

Open [Nabu-Decision-Desk.html](Nabu-Decision-Desk.html) in a browser to run the complete offline demonstration. [Nabu-Founder-Brief.html](Nabu-Founder-Brief.html) is the founder memo. Download [Nabu-Day-One-Kit.zip](Nabu-Day-One-Kit.zip) for the original offline package. Use the download button on a GitHub file page and open the HTML locally. The project requires no package installation to run in a browser. The HTML uses in-memory state. Use Studio to opt into a local event journal or download one before closing.

## Three demonstrations

For Patrick’s five-minute Spanish word-card rehearsal, start with [the passage and instructor walkthrough](word-card/README.md). It opens on *aguantaremos* and compares four synthetic reading histories. The Arabic example follows the recipient of a loaned book.

- **A learner changes their answer.** From Desk, choose a practice language. At Word map you can swap the people or retell the same event from the recipient's side. A viewed item loses its fresh status. At Switch seats, one person describes a concealed scene and the other responds on the same device. Studio offers nine synthetic English audio files and local recording attachment for the other varieties.
- **A real Nabu catalogue occurrence.** Choose Studio, then Open Nabu reader excerpt. Read Samer’s request and Layla’s reply. Tap قريب من المحطة, choose Return to the source words and inspect the source location. This connects the existing versioned Nabu catalogue format to the standalone Desk. It uses a two-segment extract of original Nabu material with provenance in catalogue-excerpt.json. Actor identity, tenant access and cloud sync are outside this build.
- **An institutional source changes.** In Decision room choose a sector. Commit your interpretation and scope, then issue v2. A wording-only version can carry both fields. A changed assignment reopens the affected field. An incomplete v3 supports asking for clarification. Download the decision record to replay it with the CLI. A read-back never grants authorization.

## Rebuild and check

Python 3.9+ and Node.js 18+ work without third-party dependencies.

```sh
python3 build.py
node replay.mjs --write
node ui-test.mjs Nabu-Decision-Desk.html
node source-anchor-test.mjs
node check-handoff.mjs < example-handoff.json
```

Inside a checkout of Nabu, run `node ui-test.mjs --registry` from this directory to exercise reading, Lens help, saving, answering, map navigation, source return and the next practice item in every language registered in `../../public/nabu-core.js`. The Arabic pack uses Lebanese Arabic, the Mandarin pack uses Simplified Chinese, and the Portuguese pack uses Brazilian Portuguese.

You can pass a JSON decision record downloaded inside the Decision room to the same last command. It checks the version, the structured source and its receipts. All eight institutional keys are authored. General-purpose interpretation of arbitrary texts has not been implemented. The training scene packs can be imported independently of the core grader. The original Nabu graph kernel and its MIT license are included in kernel.mjs and LICENSE-kernel.txt.

## What to use with people

| File | Purpose |
|---|---|
| FOUNDER-BRIEF.md / Nabu-Founder-Brief.html | Long bet, eight buyers, expansion gates, day plan, unit economics |
| PILOT-OFFER.md | Proposed four-week paid pilot for sharing with an instructor sponsor |
| PILOT-OUTREACH.md | Two editable, unsent introductions with verified public contact routes |
| FIRST-EIGHT.md | Printable protocol and blank observation ledger |
| executed-results.json | Measured synthetic counts and scope of the benchmark |
| verification/ | Executed interaction, source-adapter, CLI and real-browser checks |

The learner packs and institutional translations await independent review. English listening uses a synthetic voice. The real Arabic catalogue item is explicitly an AI-assisted editorial draft. Human learning, field savings, demand and paid conversion require prospective observation. The first eight are a feasibility test.

