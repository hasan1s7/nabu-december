#!/usr/bin/env python3
"""Build the self-contained Day Four handoff from actual final evidence."""
from __future__ import annotations
import argparse
import hashlib
import html
import json
from pathlib import Path
import subprocess
from release_verify import source_manifest

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / 'docs/release-2026-11-23'
RELEASE_BRANCH = 'release/2026-11-23-day-one'


def esc(value):
    return html.escape(str(value))


def digest(path):
    with path.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def table(headers, rows):
    return '<div class="table-wrap"><table><thead><tr>' + ''.join('<th>' + esc(x) + '</th>' for x in headers) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join('<td>' + esc(x) + '</td>' for x in row) + '</tr>' for row in rows) + '</tbody></table></div>'


def code(value):
    return '<pre><code>' + esc(value.strip()) + '</code></pre>'


def require_clean_worktree(root=ROOT):
    """The bundle's committed HEAD must include the source we just verified."""
    changes = subprocess.check_output(
        ['git', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd=root
    )
    if changes:
        raise SystemExit('Commit tracked changes and untracked files before building the delivered handoff.')


def require_bundle_branch(refs, head):
    expected = [head, 'refs/heads/' + RELEASE_BRANCH]
    if expected not in [line.split() for line in refs.splitlines()]:
        raise SystemExit('Bundle does not contain the delivered head on the documented release branch.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bundle', type=Path, required=True)
    parser.add_argument('--restore-check', type=Path, required=True,
                        help='Actual standalone clone/object-integrity result for this bundle.')
    parser.add_argument('--evidence', type=Path, default=RELEASE / 'closure-verification')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    require_clean_worktree()
    run = json.loads((args.evidence / 'results.json').read_text())
    beta = json.loads((args.evidence / 'beta/RESULTS.json').read_text())
    program = json.loads((args.evidence / 'beta/PROGRAM.json').read_text())
    recovery = json.loads((args.evidence / 'recovery.json').read_text())
    install = json.loads((RELEASE / 'CLOSURE_CLEAN_INSTALL.json').read_text())
    audit = json.loads((RELEASE / 'CLOSURE_NPM_AUDIT_AFTER.json').read_text())
    python_install = json.loads((RELEASE / 'CLOSURE_PYTHON_INSTALL.json').read_text())
    python_audit = json.loads((RELEASE / 'CLOSURE_PYTHON_AUDIT_AFTER.json').read_text())
    packaged = json.loads((args.evidence / 'packaged-runtime.json').read_text())
    gates = json.loads((RELEASE / 'DAY4_GATES.json').read_text())
    schedule = json.loads((RELEASE / 'DAY4_SCHEDULE.json').read_text())
    if run['softwareStatus'] != 'passed' or beta['status'] != 'pass' or recovery['status'] != 'passed':
        raise SystemExit('Required software evidence does not pass.')
    if source_manifest() != run['sourceManifest']:
        raise SystemExit('Source differs from the final verified inputs.')
    if (install['status'] != 'passed' or not install['freshNpmCi']
            or install['packageLockSha256'] != digest(ROOT / 'package-lock.json')
            or audit['metadata']['vulnerabilities']['total'] != 0
            or python_install['status'] != 'passed'
            or python_install['freshInstall']['status'] != 'passed'
            or not python_install['freshInstall']['constraintsMatchInstalledApplicationDistributions']
            or {item['path'] for item in python_install['requirements']}
                != {'requirements.txt', 'requirements-dev.txt', 'requirements-lock.txt'}
            or any(item['sha256'] != digest(ROOT / item['path']) for item in python_install['requirements'])
            or python_install['audit']['sha256'] != digest(RELEASE / 'CLOSURE_PYTHON_AUDIT_AFTER.json')
            or not python_audit['dependencies']
            or any(d.get('vulns') or d.get('skip_reason') for d in python_audit['dependencies'])
            or packaged['status'] != 'passed'):
        raise SystemExit('Install, advisory or packaged-runtime evidence does not match the release.')
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    refs = subprocess.check_output(['git', 'bundle', 'list-heads', str(args.bundle.resolve())], cwd=ROOT, text=True)
    require_bundle_branch(refs, head)
    sha = digest(args.bundle)
    restored = json.loads(args.restore_check.read_text())
    if (restored.get('status') != 'passed' or restored.get('head') != head
            or restored.get('branch') != RELEASE_BRANCH
            or restored.get('bundleSha256') != sha
            or not all(restored.get(key) is True for key in
                       ('standalone', 'cleanWorktree', 'objectIntegrity'))):
        raise SystemExit('Standalone restore evidence does not match this delivered bundle.')
    css = '''
    :root{color-scheme:light;--ink:#14313a;--muted:#50636a;--line:#d6e3df;--soft:#eff5f1;--gold:#dfb75d}
    *{box-sizing:border-box}body{margin:0;background:#fbfcf8;color:var(--ink);font:17px/1.65 system-ui,-apple-system,Segoe UI,sans-serif}
    header{background:#12363c;color:#fff;padding:60px max(24px,calc((100vw - 1120px)/2));border-bottom:8px solid var(--gold)}
    h1{font-size:clamp(36px,5vw,62px);line-height:1.08;letter-spacing:-.03em;max-width:900px;margin:16px 0 24px}header p{color:#dce9e5;max-width:850px}
    main{max-width:1168px;margin:auto;padding:24px 24px 70px}h2{font-size:29px;line-height:1.25;margin:0 0 22px}h3{font-size:21px;margin:25px 0 10px}
    section{padding:30px 0;border-bottom:1px solid var(--line)}p{max-width:980px}.eyebrow{text-transform:uppercase;letter-spacing:.15em;font-size:13px;font-weight:700}
    .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:24px 0}.stat{background:var(--soft);padding:22px;border-radius:10px;border:1px solid var(--line)}.stat b{display:block;font-size:37px}.stat span{font-size:14px;color:var(--muted)}
    .notice{border-left:4px solid var(--gold);padding:17px 22px;background:#fff5dc;border-radius:0 8px 8px 0}.tag{display:inline-block;padding:5px 10px;border:1px solid #86a59e;border-radius:5px;margin:6px 8px 0 0;font-size:13px}
    .table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px;margin:18px 0}th,td{padding:11px 13px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{background:#eaf1ed}td:first-child{font-weight:650}
    pre{background:#112d35;color:#edf6f1;overflow:auto;padding:20px;border-radius:9px;font:13px/1.7 ui-monospace,Consolas,monospace}code{font-family:ui-monospace,Consolas,monospace;overflow-wrap:anywhere}.hash{font-size:12px;overflow-wrap:anywhere}li{margin:9px 0}ul,ol{padding-left:24px}a{color:#116477}a:focus-visible{outline:3px solid #bd841e}footer{font-size:14px;color:var(--muted);padding-top:25px}
    @media(max-width:650px){body{font-size:16px}.stats{grid-template-columns:1fr}header{padding-top:35px;padding-bottom:35px}.stat{display:flex;align-items:center;justify-content:space-between}.stat b{font-size:30px}th,td{padding:9px}}
    @media print{header{background:white;color:var(--ink);padding:20px 0}header p{color:var(--muted)}main{padding:10px 0}pre{white-space:pre-wrap;background:#edf3ef;color:var(--ink)}h2,h3{break-after:avoid}.stat{break-inside:avoid}}
    '''
    out = ['<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
           '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
           '<title>Nabu — release repair and verified beta build</title><style>', css, '</style></head><body>',
           '<header><div class="eyebrow">Nabu · Release repair · Verified 20 November 2026</div><h1>Repair the failures.<br>Verify the delivered build.</h1>',
           '<p>This follow-up continues the exact Day Four branch. Additional account, practice, evidence, media, extension and packaging failures were reproduced and repaired. The complete software verification is bound to the delivered source. Actual device and learner acceptance still require their own evidence.</p>',
           '<span class="tag">Integrated software verified</span><span class="tag">Clean install checked</span><span class="tag">GitHub deferred</span></header><main>']
    out.append('<section><h2>Additional failures repaired in this pass</h2>')
    out.append(table(['Failure found', 'Repair', 'Evidence'], [
        ['Old password won a race with account recovery', 'Login and account deletion recheck the verified credential inside the write transaction.', 'The old login/delete paths failed the adversarial test; reset credentials now prevent either operation.'],
        ['Leaving Practice left a scored attempt alive', 'Navigation retires the exact attempt; unconfirmed closure is retried before another scored check.', 'Late start/cancel receipts, changed passages, lost acknowledgements and all-language navigation regressions.'],
        ['The visible answer differed from the answer being retried', 'Freeze the original uncertain submission and resend its original identity; show only the actual result.', 'Acknowledgement loss after a real SQLite commit across all 12 registered languages.'],
        ['An old saved-card gesture started practice on a newer passage', 'Require the original account, source-open operation and practice operation before continuing.', 'The original Spanish-to-Arabic race failed; the repaired continuation respects the new source.'],
        ['An impossible choice became evidence of failure', 'Scorer v2 rejects malformed/out-of-menu responses and incompatible response modalities, preserving historical records.', 'Registry-wide admission tests retain legitimate wrong-answer evidence and expose explicit rescoring provenance.'],
        ['Accepted HTTPS media was blocked by document policy', 'Allow HTTPS media and narrow desktop loopback HTTP; unsupported native/IPv6 HTTP gets a truthful unavailable state.', 'Generated document/server policy checks plus all-language platform cases; actual decoding remains a device gate.'],
        ['Delayed extension capture replaced newer private work', 'Bind capture results to the exact request, connection and unchanged draft.', 'Controlled Chrome message/storage races exercise the actual extension source.'],
        ['The packaged server could not import its media module', 'Include the required module and execute an isolated copy of the declared runtime inputs.', 'Real authenticated API/SQLite and decisions in all 12 languages from the copied tree.'],
        ['Clean install and dependency security were incomplete', 'Add the complete npm lock and Python constraints; update the native framework and vulnerable server/bootstrap packages.', 'Fresh locked installs, native esbuild/crypto execution, real API checks and recorded advisory scans; no installed-device claim.'],
        ['Offsite recovery relied on the failed host’s local status file', 'Allow a trusted remote object key plus checksum on a fresh recovery host.', 'Controlled object storage with real encrypted SQLite; an independent real storage/host drill remains open.'],
        ['Native readiness trusted stale bundled files', 'Record and verify the actual source, output and dependency-lock provenance.', 'Stale/missing/modified source and output regressions; native doctor remains blocked when host/configuration is absent.'],
    ]))
    out.append('<p>Exact reproduction details are included in the frontend, backend, platform and scoring closure records. These are software failures and software checks; no named council member or real learner is represented as a participant.</p></section>')
    out.append('<section><h2>Earlier Day Four repairs retained</h2>')
    out.append(table(['Failure found', 'Repair', 'Evidence'], [
        ['Old backup revived credentials', 'Restore clears browser sessions, extension tokens and recovery codes; public links remain revoked.', 'Populated restore rejects tested old sessions, extension tokens, recovery codes and public links while retaining learner records.'],
        ['Partial backup/restore output', 'Private validated staging, no-overwrite atomic publication, trusted-checksum option and live-WAL rejection.', 'Interrupted validation, bad checksum, concurrent destination and committed WAL cases.'],
        ['Late selection opened the wrong passage', 'Selection-triggered help is tied to the source epoch.', 'Old UI failed the regression; repaired shared UI passes.'],
        ['Feedback receipt erased newer work', 'Freeze uncertain submissions and retry the original identity/context; show only actual receipts.', 'Lost acknowledgement after a real SQLite commit, across all 12 languages.'],
        ['Practice lost keyboard position', 'Focus enters the practice heading and returns to the visible original phrase/title.', 'Registry-wide DOM behavior; real assistive-technology testing remains open.'],
        ['A passed deadline looked current', 'Optional purpose review, preserving the original deadline, goal and history.', 'Two-calendar-year return plus UI regression.'],
        ['15-second check under a 5-second ceiling', 'Every policy candidate respects explicit remaining time; start/delivery revalidate it.', 'All-language boundaries, direct API, cancellation, replay and old retry-hash compatibility.'],
        ['Release evidence could hide skipped coverage', 'Required suites reject skipped/deselected/todo outcomes and bind results to non-documentation Git inputs.', 'Adversarial verifier regressions and final integrated run.'],
    ]))
    out.append('<p>The decision policy is <code>ux-circuit-decision-v4</code>; adaptive support is <code>bounded-support-decision-v3</code>; the authored scorer is <code>support-authored-score-v2</code>. Missing time stays unknown, explicit zero stays zero, and requested help remains independent of unsolicited-interruption permission. Raw historical scores stay intact; any new interpretation records its applied rule and changed outcome. No causal learning gain was invented.</p></section>')
    tests = [g for g in run['gates'] if g['counts'] is not None]
    out.append('<section><h2>Final integrated software evidence</h2><div class="stats">' + ''.join('<div class="stat"><b>' + f"{g['counts']['passed']:,}" + '</b><span>' + esc(g['id']) + ' tests passed</span></div>' for g in tests) + '</div>')
    out.append(table(['Gate', 'Observed result', 'Seconds'], [[g['id'],g['status'],g['elapsedSeconds']] for g in run['gates']]))
    out.append('<p>Source bytes were unchanged during this run. Required suites had no failed or unverified cases. Focused counts are not added to full-suite totals. Browser speech/player events and client transport faults are controlled fixtures; the loopback server and authenticated SQLite paths are real software executions.</p><p class="hash">Verified source fingerprint: ' + esc(run['sourceManifest']['sha256']) + '</p></section>')
    out.append('<section><h2>Installation and packaged runtime</h2><p>A clean directory completed <code>npm ci</code> using the delivered lockfile. The installed DOM library, native esbuild transform and Capacitor imports were exercised. The framework core, CLI, Android and iOS packages are pinned to <strong>' + esc(install['frameworkVersion']) + '</strong>. A separate fresh Python environment installed the exact constrained server/development dependencies, checked native cryptography and exercised actual APIs. The patched server stack uses FastAPI 0.165.0, Starlette 1.6.0 and cryptography 50.0.0 with pip 26.2 bootstrap.</p><p>The recorded final npm and Python advisory scans returned zero known findings for the checked distributions at that time. This is not a guarantee of absence of vulnerabilities, and it does not audit OS, SDK or browser packages. The Python constraints were exercised on CPython 3.12/Linux; the existing Docker Python 3.13 base still requires an actual image build.</p><p>The packaged-runtime gate stages the Dockerfile’s supported local final-stage inputs, honors its supported ignore rules and refuses unsupported input syntax. It runs actual authentication, SQLite and ' + str(packaged['checks']['decisionSnapshots']) + ' language-specific decisions from that isolated tree. It does not build an OCI image, install a native app or validate production networking. Docker image execution and real devices remain separate evidence.</p></section>')
    coverage = beta['coverage']
    out.append('<section><h2>The council’s actual test matrix</h2><p><strong>' + f"{coverage['primarySnapshotCount']:,}" + ' primary production-core snapshots</strong>, using ' + str(coverage['councilLenses']) + ' review lenses, all ' + str(len(coverage['languages'])) + ' registered languages and ' + str(len(coverage['levels'])) + ' authored evidence profiles. Seed: <code>' + str(beta['seed']) + '</code>. The final matrix has ' + str(beta['results']['failedCases']) + ' failed cases.</p>')
    out.append(table(['Axis', 'Coverage'], [
        ['Languages', ', '.join(coverage['languages'])],
        ['Evidence profiles', ', '.join(coverage['levels'])],
        ['Distinct risk families', len(coverage['distinctRiskFamilies'])],
        ['Matrix histories / checkpoints', f"{coverage['matrixHistories']:,} / {coverage['checkpointDays']}"],
        ['Daily continuity', f"{coverage['dailyContinuityHistories']} histories across all 56 dates; {coverage['dailyContinuitySnapshots']:,} snapshots"],
        ['Client transport contracts', f"{coverage['transportLanguageCases']} languages × {coverage['transportContracts']} lost-acknowledgement/account-switch checks"],
        ['Actual human participants', '0'],
    ]))
    out.append('<p>These are evidence profiles, not validated proficiency bands. Every language means the current production registry, not every world language or equal listening/speaking/scoring coverage. The names label authored criticism and failure cases; no named person participated, supplied a quotation or endorsed Nabu.</p>')
    out.append(table(['Review lens', 'Authored challenge', 'Provenance'], [[c['name'],c['lens'],c['provenance']] for c in program['council']]))
    out.append('<p>The suite tests original-script/source boundaries, missing and assisted responses, duplicate/conflicting observations, capability loss, goal changes, interruption burden, exact time limits, immutable history and decision-relevant information. Repeated lenses are not independent scientific opinions. Routing counts are not correct answers or learning gains.</p></section>')
    out.append('<section><h2>Recovery and return are different tests</h2><p>The populated recovery drill compared <strong>' + str(recovery['restore']['tablesCompared']) + ' noncredential tables</strong>, including ' + str(recovery['restore']['populatedTablesCompared']) + ' populated tables. Notes, goals, preferences, source revisions, bridges, evidence, feedback and relationships survived. Actual v3-to-v4 migration preserved a pre-existing scheduled card.</p><p>A separate controlled clock moved from 19 November 2026 to 19 November 2028: <strong>731 days</strong>. Historical answers and observed-time estimates stayed unchanged. The provisional present prediction changed, the deadline was labeled passed, and the pending offer expired. Continuing did not require a test.</p><p class="notice">A local restore drill is not offsite disaster-recovery certification. Snapshot recovery returns passwords and records to the snapshot date; later deletions, consent withdrawals and password changes need a trusted later reconciliation record. The synthetic two-year interval is not human retention evidence.</p></section>')
    out.append('<section><h2>Day Five through Month Two</h2><p>The programme runs from <strong>23 November 2026 through 17 January 2027</strong>, in America/New_York. Controlled software clocks have been tested now. Actual future automation has its own status below; real learners enter only with consent.</p>')
    out.append(table(['Stage', 'Purpose', 'Required gate'], [[str(s['days'][0]) + '–' + str(s['days'][1]),s['purpose'],s['gate']] for s in program['stages']]))
    out.append('<p><strong>Scheduled software checks:</strong> ' + esc(schedule['summary']) + '</p><p>The human protocol begins with independent use of one self-chosen piece, a real feedback receipt and a voluntary second piece. Later unaided outcomes require reviewed tasks, preserved assistance/exposure and actual elapsed time. Missing outcomes and dropout are reported separately. Any timing experiment is separately opt-in, caps optional offers and keeps requested help available.</p><p>Stop a rollout for private-data exposure, confirmed-save loss, false scoring/assistance, duplicate observation credit, a severe core accessibility barrier, or a participant’s withdrawal. The programme does not auto-enroll people or enable an experiment.</p></section>')
    out.append('<section><h2>What still prevents a complete release</h2>')
    out.append(table(['Gate', 'Status', 'Concrete requirement'], [[g['id'],g['status'],g['nextAction']] for g in gates['gates'] if g['status'] not in ('passed', 'deferred')]))
    out.append('<p>GitHub is deferred at the owner’s request and is excluded from the current release gates and scheduled audits. No repository publication or deployment was attempted in this pass.</p><p>A responsive website is not an installed extension or native app. No store approval, real song trial, human efficacy, universal linguistic quality or unrestricted cross-app capture is claimed.</p></section>')
    out.append('<section><h2>Recover and run this exact build</h2><p>The full bundle contains the complete branch history and needs no prerequisite repository.</p><p><strong>File:</strong> <code>' + esc(args.bundle.name) + '</code><br><strong>Delivered head:</strong> <code class="hash">' + esc(head) + '</code><br><strong>Bundle SHA-256:</strong> <code class="hash">' + sha + '</code></p>')
    out.append('<p><strong>Standalone source recovery verified:</strong> a fresh clone from this bundle reached the exact delivered head, had a clean working tree and passed <code>git fsck --full --no-reflogs</code>. This verifies source recovery and object integrity; dependencies were not freshly installed in that clone, and no installed-client test is inferred.</p>')
    out.append(code(f'''git clone -b release/2026-11-23-day-one /absolute/path/{args.bundle.name} nabu-review
cd nabu-review
git rev-parse HEAD
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip==26.2
.venv/bin/python -m pip install -r requirements.txt -r requirements-dev.txt -c requirements-lock.txt
npm ci
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
.venv/bin/python start_local.py --no-browser --port 8000'''))
    out.append('<p>Open <code>http://127.0.0.1:8000/learn</code> and sign in through the existing account controls. For Chrome on a capable host, load the <code>chrome-extension/</code> folder unpacked and connect it to the same full backend. Highlight selectable text and choose <strong>Understand selection in Nabu</strong>. Native setup, dependency changes and missing host/signing requirements are recorded in <code>docs/release-2026-11-23/RELEASE_PLATFORM_CLOSURE.md</code> and <code>DAYS23_PLATFORMS.md</code>.</p>')
    out.append(code('''.venv/bin/python tools/release_verify.py --output /tmp/nabu-day4-new-run
node tools/beta_stress.mjs --mode full --seed 20261123 --output /tmp/nabu-beta-new-run
.venv/bin/python tools/day_four_recovery.py --output /tmp/nabu-recovery-new-run.json'''))
    out.append('<p>Preserve earlier result directories. These commands recover and test the local build; they do not publish a repository, merge a branch or deploy an application.</p></section>')
    out.append('<section><h2>Operating records included in the source</h2><p>The five canonical release records explain the exact build, decisions, capabilities, evidence and remaining acceptance gates. Earlier records remain under <code>days-two-three-history/</code> and <code>day-four-history/</code>; prior raw verification directories are preserved. <code>DAY4_RECOVERY.md</code> supplies backup, restore, migration and rollback commands. <code>docs/beta-program/</code> contains the full protocol, programme manifest, source hashes and checksummed case archive.</p><p>Use private controlled paths for backups. The restored target must be new; the tools refuse overwriting it. Stop the application before switching its database path. Keep the original database and the relevant source/dependency versions until restored acceptance passes. No production database was touched during this work.</p></section>')
    out.append('<footer>All council histories and test outcomes are synthetic software fixtures. Actual source and execution records are preserved; external release gates stay open until their own evidence exists.</footer></main></body></html>')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(''.join(out), encoding='utf-8')
    print(json.dumps({'output':str(args.output.resolve()),'bytes':args.output.stat().st_size,
                      'head':head,'bundleSha256':sha}))


if __name__ == '__main__':
    main()
