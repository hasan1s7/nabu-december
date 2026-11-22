#!/usr/bin/env python3
"""Create a self-contained release handoff from verified repository records.

No network, provider or production mutation. Run after the final handoff commit
and full Git-bundle creation; both exact HEAD and bundle checksum are embedded.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import html
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / 'docs' / 'release-2026-11-23'


def esc(value):
    return html.escape(str(value))


def checksum(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def code(value):
    return '<pre><code>' + esc(value.strip()) + '</code></pre>'


def figure(name, caption):
    path = ROOT / 'docs' / 'days23-evaluation' / name
    encoded = base64.b64encode(path.read_bytes()).decode('ascii')
    return '<figure><img src="data:image/png;base64,' + encoded + '" alt="' + esc(caption) + '"><figcaption>' + esc(caption) + '</figcaption></figure>'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bundle', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not args.bundle.is_file():
        parser.error('The finished Git bundle is required.')
    manifest = json.loads((RELEASE / 'BUILD_MANIFEST.json').read_text())
    evaluation = json.loads((ROOT / 'docs/days23-evaluation/results.json').read_text())
    publication = json.loads((RELEASE / 'DAYS23_PUBLICATION.json').read_text())
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    if manifest['tests']['failed'] != 0 or not all(evaluation['checks'].values()):
        raise SystemExit('Release records do not show passed gates.')
    sha = checksum(args.bundle)
    stats = manifest['tests']
    css = '''
    :root{color-scheme:light;--ink:#152c37;--muted:#53646e;--blue:#205c70;--line:#dce5e6;--pale:#f3f7f5}
    *{box-sizing:border-box}body{margin:0;background:#fbfcfa;color:var(--ink);font:17px/1.65 system-ui,-apple-system,Segoe UI,sans-serif}
    header{padding:70px max(24px,calc((100vw - 1160px)/2));background:#12343d;color:#fff;border-bottom:9px solid #eac574}
    header p{max-width:880px;color:#d9e6e6}h1{font-size:clamp(36px,5vw,62px);line-height:1.08;letter-spacing:-.035em;margin:18px 0 22px}
    h2{font-size:30px;line-height:1.25;margin:0 0 20px}h3{font-size:21px;margin:28px 0 12px}.eyebrow{font-size:13px;text-transform:uppercase;letter-spacing:.18em;font-weight:750}
    main{max-width:1208px;margin:auto;padding:35px 24px 80px}section{padding:35px 0;border-bottom:1px solid var(--line)}p{max-width:960px}a{color:#126279}a:focus-visible{outline:3px solid #bc7511}
    .status{display:inline-block;margin:8px 8px 0 0;padding:7px 12px;border:1px solid #7c969c;border-radius:6px;font-size:14px}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:28px 0}
    .stat{background:var(--pale);padding:24px;border:1px solid var(--line);border-radius:12px}.stat b{display:block;font-size:40px;line-height:1.2}.stat span{font-size:14px;color:var(--muted)}
    .note{background:#fff5de;padding:22px 26px;border-left:4px solid #c9902c;border-radius:0 8px 8px 0}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;font-size:15px;margin:18px 0}th,td{vertical-align:top;text-align:left;border-bottom:1px solid var(--line);padding:12px 14px}th{background:#eaf0ee}td:first-child{font-weight:650}ul,ol{padding-left:25px}li{margin:10px 0}
    pre{background:#102b34;color:#ecf6f4;overflow:auto;padding:22px;border-radius:10px;font:13px/1.7 ui-monospace,SFMono-Regular,Consolas,monospace}code{overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}.hash{font-size:13px;overflow-wrap:anywhere}figure{margin:30px 0}img{display:block;max-width:100%;height:auto;border:1px solid var(--line);border-radius:8px;background:white}figcaption{font-size:14px;color:var(--muted);margin:10px 0}footer{padding-top:30px;color:var(--muted);font-size:14px}
    @media(max-width:650px){body{font-size:16px}.stats{grid-template-columns:1fr}.stat{display:flex;justify-content:space-between;align-items:center}.stat b{font-size:32px}th,td{padding:10px}header{padding-top:40px;padding-bottom:40px}}
    @media print{header{background:#fff;color:#152c37;padding:20px 0}header p{color:#53646e}main{padding:10px 0}.status{border-color:#53646e}section{break-inside:avoid}pre{white-space:pre-wrap;color:#152c37;background:#eef2f0}figure{break-inside:avoid}}
    '''
    out = ['<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
           '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
           '<title>Nabu — Days Two and Three build handoff</title><style>', css, '</style></head><body>',
           '<header><div class="eyebrow">Nabu · implementation handoff · 19 November 2026</div><h1>Media, help, practice.<br>A connected loop.</h1>',
           '<p>The combined Day Two and Day Three work extends the actual Day One release branch. It connects source preparation, executable practice, evidence-aware help and durable return. This document records what shipped in source, what was tested, and what still needs a connected or installed client.</p>',
           '<span class="status">Core software verified</span><span class="status">GitHub write blocked</span><span class="status">Installed-client gates open</span></header><main>']
    out.append('<section><h2>The result</h2><p>A learner can bring text or subtitles, request available help, Keep an occurrence, open a manageable source section, practise through a valid task or unscored rehearsal, and return to the original position. The app now checks what the client can actually play before selecting an auditory assessment.</p>')
    out.append('<div class="stats">' + ''.join('<div class="stat"><b>' + f'{stats[k]:,}' + '</b><span>' + label + '</span></div>' for k, label in [('javascript', 'JavaScript tests passed'), ('dom', 'DOM tests passed'), ('python', 'Python tests passed')]) + '</div>')
    out.append('<p>These are separate final regression suites, with zero failures or skips. Focused test counts are not added. UI checks include the generated application using the actual authenticated backend and SQLite. Media callbacks are controlled fixtures; no installed browser or phone playback is inferred.</p></section>')
    out.append('''<section><h2>What changed for the learner</h2><ol>
    <li><strong>Bring material without losing it.</strong> Paste text or review a UTF-8 TXT, SRT or VTT file. Supplied subtitle timing stays labeled. An invalid or oversized input keeps an actionable recovery path rather than silently truncating the source.</li>
    <li><strong>Prepare and return.</strong> Inspect sections, repeated forms and source novelty, open an actual shorter source section, then return to the original passage, selection and media position. The destination survives restart.</li>
    <li><strong>Play a permitted recording.</strong> An explicitly supplied secure audio/video file URL has an Open player control, play/pause, seek, loop and speed. A webpage link remains a locator; Nabu does not invent a stream or transcript.</li>
    <li><strong>Get help for the actual difficulty.</strong> Recent relevant difficulty can change the support delivered. A matched reading/listening or assistance comparison requires compatible targets, source/version, task demands and recorded cues. Unrelated answers are not described as a matched comparison.</li>
    <li><strong>Choose the next check.</strong> The explicit Try the check control avoids an endless repair loop. The decision receipt preserves the model recommendation and the eligible task the learner chose.</li>
    <li><strong>Correct the source safely.</strong> Transcript and timing corrections create immutable successors. Old saves and attempts retain their original meaning. Ambiguous matches require deliberate repair; a concurrent edit preserves the draft and offers the exact newer source.</li>
    <li><strong>Keep goals precise.</strong> Several modalities can be selected. An optional absolute deadline is confirmed with its timezone; invalid daylight-saving times are rejected. Original relative wording is kept separately.</li>
    <li><strong>Keep evidence honest.</strong> Lookups, answer reveals and original-media start/stop have private receipts. They affect assistance and delayed-return interpretation. A save, encounter, non-click or playback never becomes a successful answer.</li>
    </ol><p>The feedback submission and receipt path remains in the shared product. All twelve existing registry languages retain the common source/help-availability/Keep/bridge/rehearsal/return workflow. Valid scoring, audio and contextual meaning have their own coverage requirements.</p></section>''')
    out.append('''<section><h2>How a real decision changes</h2><p>If a recent unaided task was difficult, Nabu can open that task’s actual extra support. If an earlier answer to the same task was correct with recorded help, the explanation reports that contrast without claiming that help caused the difference. An unrelated written success does not diagnose an auditory problem elsewhere. After help, the learner can deliberately try an eligible check and return to the source.</p><p>The live policy is a bounded authored rule with a conditional forecast comparator. Goals, consent, source identity, client capability and time are constraints. Its learning and retention gains remain unknown. The exact joint/diagnostic module is a tested research reference; hypothetical root/pattern types are not silently assigned to people.</p></section>''')
    out.append('''<section><h2>Research that survives its own review</h2><p>The maintained evaluation uses <strong>15 scenarios × 192 synthetic learners × 5 policies = 14,400 cases</strong>, seed <code>20261120</code>, with 600 available training seconds per policy. Explanation, practice, transition and interruption time are charged. Common keyed random cases prevent policy order from changing unrelated draws.</p><div class="table-wrap"><table><thead><tr><th>Reference policy</th><th>Latent 48-hour retention</th><th>Net utility</th><th>Optional interventions</th></tr></thead><tbody>''')
    labels = {'requested_help_only':'Requested help only', 'fixed_rule':'Fixed rule', 'uncertainty_aware':'Uncertainty-aware heuristic', 'day_one_target':'Day One target', 'stopping':'One-step stopping'}
    for row in evaluation['summaries']:
        if row['scenario'] != 'reference':
            continue
        m = row['metrics']
        out.append('<tr><td>' + esc(labels[row['policy']]) + '</td><td>' + f"{m['retention']['mean']:.6f}" + '</td><td>' + f"{m['netUtility']['mean']:.6f}" + '</td><td>' + f"{m['interventions']['mean']:.2f}" + '</td></tr>')
    out.append('''</tbody></table></div><p><strong>The stopping policy does not beat everything.</strong> The simpler uncertainty heuristic slightly exceeds it on the reference net objective. Stopping loses when teaching is ineffective, costs are underestimated or instruction targets a genuinely irrelevant prerequisite. The corrected unreliable-provider interval includes zero. Those results remain in the report.</p><p>Exact finite checks recover compound accuracy0.36, perfect-information net value0.130, mixed-prior net value0.0675 and value of perfect type information0.0625 under the declared toy law. A noisy diagnostic has lower value and an inconclusive branch. Five separate same-history comparisons change predictions after factorization but show zero tested terminal-action disagreement.</p><p class="note">All effects, priors, durations and utility conversions are declared simulation assumptions. These experiments verify computations and expose tradeoffs; they do not establish that Nabu improves human learning or that a stochastic-control existence theorem applies to this product.</p>''')
    out.append(figure('01_matched_time.png', 'Equal available training time: synthetic retention, optional intervention burden and reading coverage.'))
    out.append(figure('02_stress.png', 'Paired synthetic differences from the requested-help baseline, including negative and null findings.'))
    out.append(figure('03_joint_inference.png', 'Discarding dependence changes these posterior/prediction results; it did not change the tested terminal actions.'))
    out.append('</section>')
    out.append('''<section><h2>Measured responsiveness and integrity</h2><p>Sequential local authenticated snapshots had median latency61.38 ms with no prior history and87.34 ms with24 valid synthetic attempts/130 events. Repeated p95 values were78.83 and104.69 ms. Source analysis medians were about3.3 ms. Every timed case retained its complete expected history; a decision manifest matched all130 event hashes.</p><p>This is a small ASGI/SQLite/Node measurement on one machine, without deployment-network or browser delay. It is not a concurrency, maximum-history or service-level guarantee. The report preserves all raw durations, setup, versions, sample sizes and bounds.</p></section>''')
    out.append('''<section><h2>Client status and concrete release gates</h2><div class="table-wrap"><table><thead><tr><th>Area</th><th>Completed</th><th>Required next evidence or input</th></tr></thead><tbody>
    <tr><td>Chrome</td><td>Exact selection, narrow API routes, shared UI and regenerated unpacked assets.</td><td>Actual installed-extension run. Local Chromium aborts at socket creation; cloud browser could not access the local server.</td></tr>
    <tr><td>Android</td><td>Official target source, guarded share/selected-text intake, synced assets and configuration checks.</td><td>Java21 compiler, SDK36/build tools, available Gradle distribution, controlled HTTPS backend, emulator/device.</td></tr>
    <tr><td>iOS</td><td>Real Share Extension Swift source, protected account-bound handoff and tested target configurator.</td><td>macOS/Xcode, provisioned app group/signing, compile and device acceptance. The learner opens Nabu manually after preparing a share.</td></tr>
    <tr><td>Meaning and assessment</td><td>Existing reviewed bank/tasks and provider adapters; honest unscored imported rehearsal.</td><td>Configured permitted provider or reviewed source-specific support. Scored auditory delivery is presently limited to the declared French device-voice task.</td></tr>
    <tr><td>Product modes</td><td>Current navigation/depth/Keep labels preserved.</td><td>Authoritative names and transitions for the exact three global modes. They were not recovered from accessible sources.</td></tr>
    <tr><td>Real-media learning</td><td>General importer and prepared consent/measurement protocol.</td><td>Actual selected song/text/audio/variety, consenting participants and real elapsed later outcomes. No participant was contacted or result fabricated.</td></tr>
    </tbody></table></div><p>Pending browser exposure retries remain in memory. Android share drafts are memory-only; iOS explicitly prepared drafts use protected app-group storage. iOS logical expiry is ten minutes and physical cleanup occurs on next access. Confirmed server saves and source lineage survive restart.</p></section>''')
    out.append('<section><h2>Recover the exact build</h2><p><strong>GitHub publication remains blocked.</strong> The authorized write to <code>hasan1s7/NA</code> returned HTTP ' + str(publication['httpStatus']) + ': <em>' + esc(publication['message']) + '</em>. The account can read the repository; the integration needs contents-write scope. No remote branch, production deployment or store submission was created.</p>')
    out.append('<p>The full bundle contains this release branch and its ancestors, including Day One. It does not require a separate clone as a prerequisite.</p><p><strong>Bundle:</strong> <code>' + esc(args.bundle.name) + '</code><br><strong>Delivered head:</strong> <code class="hash">' + esc(head) + '</code><br><strong>SHA-256:</strong> <code class="hash">' + sha + '</code></p>')
    out.append(code(f'''git clone -b release/2026-11-23-day-one /absolute/path/{args.bundle.name} nabu-review
cd nabu-review
git switch release/2026-11-23-day-one
git rev-parse HEAD'''))
    out.append('<p>Compare the printed head with the value above. Use a fresh destination; preserve unrelated local work. With repository write access restored, set this recovered clone’s publication remote and push the review branch:</p>')
    out.append(code('''git remote set-url origin https://github.com/hasan1s7/NA.git
git push -u origin release/2026-11-23-day-one'''))
    out.append('<p>No force push or main merge is part of this handoff.</p><h3>Run the connected web app</h3>')
    out.append(code('''python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt -r requirements-dev.txt
npm ci
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
.venv/bin/python start_local.py --no-browser --port 8000'''))
    out.append('<p>Open <code>http://127.0.0.1:8000/learn</code>, sign in, and use the existing account. Restart an upgraded backend for additive exposure-table initialization. A static Pages site cannot serve these APIs. Chrome Load unpacked uses the <code>chrome-extension/</code> directory and the same full backend.</p><h3>Reproduce verification and evaluation</h3>')
    out.append(code('''npm test
npm run test:dom
.venv/bin/python -m pytest -q
python3 tools/build_circuit_extension.py --check
.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-days23-recheck.json
.venv/bin/python tools/benchmark_circuit_days23.py --samples 20 --history-attempts 24 --output /tmp/nabu-latency.json
node tools/evaluate_days23.mjs --output docs/days23-evaluation
python3 tools/plot_days23.py'''))
    out.append('</section>')
    out.append('''<section><h2>Where the detailed records live</h2><p>Inside the repository, <code>docs/release-2026-11-23/</code> contains the current five canonical records: <code>RELEASE_STATE.md</code>, <code>DECISIONS.md</code>, <code>CAPABILITIES.md</code>, <code>EVIDENCE.md</code> and <code>ACCEPTANCE.md</code>. It also contains exact backend/frontend/platform contracts, source reconciliation, graph import review, publication status, latency measurements and final build hashes. Historical Day One records remain intact.</p><p><code>docs/days23-evaluation/</code> contains the machine-readable summaries, checksummed14,400-case archive, sensitivity analysis and figures. The code, seed, assumptions, missingness invariants and negative findings are all retained.</p><h3>Research connection</h3><p>The <a href="https://arxiv.org/abs/2601.15803">2026 Hamadène–Hdhiri paper</a> distinguishes preparing an intervention from choosing its action at execution time; Nabu rechecks the feasible action against current evidence and constraints. The <a href="https://arxiv.org/abs/1904.11924">2019 delayed impulse-control paper</a> remains a separate source. Neither theorem proves this product optimal. The <a href="https://3blue1brown.substack.com/p/how-to-compress-text-to-1-bit-per">3Blue1Brown compression companion</a> motivates retaining reusable structure without throwing away distinctions that change the teaching decision. Full-video viewing is not claimed.</p></section>''')
    out.append('<footer>Executed19 November2026; release target Monday23 November2026, America/New_York. These phase labels do not represent elapsed human learning time. All engineering learners and research outcomes are explicitly synthetic.</footer></main></body></html>')
    document = ''.join(out)
    for before, after in {'accuracy0.36':'accuracy 0.36','value0.130':'value 0.130','value0.0675':'value 0.0675','information0.0625':'information 0.0625','latency61.38':'latency 61.38','and87.34':'and 87.34','with24':'with 24','were78.83':'were 78.83','and104.69':'and 104.69','about3.3':'about 3.3','all130':'all 130','Java21':'Java 21','SDK36':'SDK 36','checksummed14,400':'checksummed 14,400','Executed19':'Executed 19','November2026':'November 2026','Monday23':'Monday 23'}.items():
        document = document.replace(before, after)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(document, encoding='utf-8')
    print(json.dumps({'output': str(args.output.resolve()), 'bytes': args.output.stat().st_size, 'head': head, 'bundleSha256': sha}))


if __name__ == '__main__':
    main()
