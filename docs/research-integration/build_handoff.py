#!/usr/bin/env python3
"""Build the self-contained review report from recorded Nabu evidence."""
import argparse
import base64
import hashlib
from html import escape
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT/'docs/research-integration'

def read(name):
    return json.loads((DOCS/name).read_text())

def table(headers, rows):
    return '<div class="table-wrap"><table><thead><tr>'+''.join('<th>'+escape(str(h))+'</th>' for h in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+escape(str(c))+'</td>' for c in row)+'</tr>' for row in rows)+'</tbody></table></div>'

def figure(name, caption):
    encoded=base64.b64encode((DOCS/name).read_bytes()).decode()
    return '<figure><img src="data:image/png;base64,'+encoded+'" alt="'+escape(caption)+'"><figcaption>'+escape(caption)+'</figcaption></figure>'

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--archives',type=Path)
    args=parser.parse_args()
    verification=read('final-verification/results.json')
    if verification['softwareStatus']!='passed' or not verification['sourceUnchangedDuringRun']:
        raise RuntimeError('A passing source-bound full verification is required.')
    head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    gates=verification['gates']
    counts={g['id']:g.get('counts',{}).get('passed') for g in gates if g.get('counts')}
    gate_table=table(['Gate','Executed result','Recorded evidence'],[
        (g['id'],f"{g['counts']['passed']:,} passed; zero failed or unverified" if g.get('counts') else g['status'],f"final-verification/{g['log']} · {g['elapsedSeconds']:.2f} s") for g in gates])
    inference=read('inference/comparison/results.json')
    names={'independent_beta':'Independent Beta baseline','hierarchical_learner_item':'Hierarchical learner–item','joint_observation':'Joint observation model'}
    inference_rows=[]
    for x in inference['aggregate']:
        if x['scenario']=='mnar_stress' or x['scenario']=='mnar_wrong_sign' and x['model']=='joint_observation':
            m=x['metrics']
            label=names[x['model']]+(' — wrong missingness direction' if x['scenario']=='mnar_wrong_sign' else '')
            inference_rows.append((label,f"{m['rmse']['mean']:.4f}",f"{m['log_loss']['mean']:.4f}",f"{m['coverage_90']['mean']:.1%}",f"{m['decision_regret']['mean']:.5f}"))
    inference_table=table(['Model on the same stressed histories','Latent RMSE','Held-out log loss','90% interval coverage','Assumed decision regret'],inference_rows)
    planning=read('planning/results.json')
    planning_table=table(['Evaluation world','V2 minus V1 utility','95% seed interval'],[
        (x['world'],f"{x['utilityDifference']['mean']:+.5f}",f"[{x['utilityDifference']['low']:+.5f}, {x['utilityDifference']['high']:+.5f}]")
        for x in planning['summary']['paired'] if x['contrast']=='v2 minus v1'])
    arabic=read('arabic/final-study/results.json')
    coding=[x for x in arabic['coding_summary'] if x['condition']=='regular' and x['split']=='test_unseen']
    by_method={x['method']:x for x in coding}
    morphology=by_method['morphology']
    arabic_table=table(['Lossless representation','Total bits / source UTF-8 byte'],[
        ('Literal UTF-8 in the common frame',f"{by_method['utf8']['total_bits_per_byte']['mean']:.3f}"),
        ('Characters',f"{by_method['characters']['total_bits_per_byte']['mean']:.3f}"),
        ('First-order byte-context arithmetic code',f"{by_method['byte_lm1']['total_bits_per_byte']['mean']:.3f}"),
        ('Learned BPE',f"{by_method['bpe']['total_bits_per_byte']['mean']:.3f}"),
        ('Learned unigram subword',f"{by_method['unigram']['total_bits_per_byte']['mean']:.3f}"),
        ('Explicit morphology',f"{morphology['total_bits_per_byte']['mean']:.3f}"),
        ('Explicit morphology, then compress complete frame with zlib',f"{morphology['whole_frame_zlib_bits_per_byte']['mean']:.3f}"),
        ('Raw UTF-8 compressed with zlib',f"{morphology['raw_zlib_bits_per_byte']['mean']:.3f}")])
    module_table=table(['Layer','Implemented behavior','Boundary'],[
        ('Typed language graph','Exact source/revision/span; typed forms, senses, morphology, constructions, alternatives and compositional factors; provenance and correction mappings.','Rich analyses are authored French, Arabic and Chinese fixtures. Other sources retain unresolved spans and unscored rehearsal.'),
        ('Multi-node ladder','Recognition, recall, production, transfer and delayed-check properties; item loadings; bounded bundle search; V1, goal-weighted V2 and recorded fallback.','One compound answer never certifies every node. Priority is authored and is not a measured learning gain.'),
        ('Joint learner inference','Finite joint latent states with an explicit five-point shared hierarchy, assistance, scorer assumptions, dependency exclusions and time transitions.','Bounded, authored model. Not a fitted universal student model. Legacy aggregate scores have their own separate posterior.'),
        ('Intervention lifecycle','Prepare, evaluate, deliver, cancel; explicit no-intervention choice; current authority, goal, source, position, modality, time and expiry rechecks.','Delivery records a server-issued offer, not actual presentation or attention. No background delivery daemon enabled.'),
        ('Evidence and recovery','Atomic owner/scoped attempts, exact retries, immutable observations and interpretation receipts, replay, opt-in reinterpretation, export/clear and backup integration.','Same implementation recomputes old receipts; different source bytes return the preserved original and explicitly report no recomputation.'),
        ('Offline research','Original READS and finite/timing reproductions, five-seed inference comparison, actual-code planning comparison, reversible Arabic coding and matched classifier heads.','All new datasets and learner histories are fictional. No human or installed native acceptance is claimed.')])
    doc_table=table(['Document inside docs/research-integration/','Purpose'],[
        ('API_AND_OPERATIONS.md + API_SCHEMAS.json','Stable routes and strict requests; examples, startup, migration, authority, replay, retention and error handling.'),
        ('BASELINE_AND_PROVENANCE.md','Exact Day Four recovery, architecture map, unchanged baseline gates and claim/provenance ledger.'),
        ('GRAPH_LADDER.md','Typed graph, factor/alternative semantics, all-language fallback, provisional Lexa adapter, worked examples and ladder.'),
        ('INFERENCE.md','Observation model, identification limits, legacy bridge, dependencies, READS reproduction and sensitivity results.'),
        ('PLANNING_EVALUATION.md','Matched histories, policy comparison, oracle bounds, shifted goals and negative utility cases.'),
        ('ARABIC_STUDY.md','Lossless stream accounting, corpora, ablations, model budgets, raw outputs and original-paper reproduction.'),
        ('LLM_GEOMETRY_RESEARCH.md','Primary-paper audit and proposed posterior/decision-preservation experiments prompted by Zhong’s talk.'),
        ('RESEARCH_AGENDA.md','Hypotheses, estimands, data requirements, baselines, falsification and publication criteria.'),
        ('MATHEMATICS_DECK_OUTLINE.md','24-slide backend mathematics outline with evidence and limitations.'),
        ('final-verification/results.json + logs','Exact commands, test counts, source hashes and complete final software gate records.'),
        ('http-demo-first.json','25-operation real-loopback HTTP trace on a disposable fictional account.'),
        ('clean-environment.txt','Exact installed packages in the independent clean verification environment.')])
    archives=''
    if args.archives:
        rows=[]
        for p in sorted(args.archives.iterdir()):
            if p.suffix in {'.zip','.bundle'}:
                rows.append((p.name,f'{p.stat().st_size/1024/1024:.2f} MiB',hashlib.sha256(p.read_bytes()).hexdigest()))
        archives='<h3>Archive integrity</h3>'+table(['File','Size','SHA-256'],rows)
    code_head=verification['sourceHeadAtRun']
    fingerprint=verification['sourceManifest']['sha256']
    body=f'''
<header class="hero"><div class="eyebrow">NABU / BACKEND &amp; RESEARCH</div><h1>Versioned evidence.<br>Inspectable decisions.</h1>
<p class="lead">A verified continuation of the Day Four product, with a typed language graph, multi-node planning, bounded joint inference and reproducible research.</p>
<div class="tags"><span>20 November 2026 · America/New_York</span><span>8 software gates passed</span><span>Synthetic evidence</span></div></header>
<main><section class="summary"><h2>Review outcome</h2>
<p>The backend integration is implemented and all eight software gates passed on an unchanged source fingerprint. The existing product, source history, private account boundaries and Patrick’s learner interface remain the foundation. The archive includes complete source, experiments, generated evidence, API contracts and a mathematics deck outline.</p>
<p>Learning effects are still unvalidated. The experiments preserve their unfavorable results: the richer inference model can fail severely under the wrong missingness assumption; goal weighting can reverse its advantage after a goal shift; and a generic compressor beats the explicit morphology codec on the supplied synthetic corpus.</p>
<div class="metrics"><div><strong>{counts['javascript']:,}</strong><span>JavaScript tests passed</span></div><div><strong>{counts['dom']:,}</strong><span>DOM/interface tests passed</span></div><div><strong>{counts['python']:,}</strong><span>Python tests passed</span></div><div><strong>15,264</strong><span>Synthetic council snapshots</span></div></div>
<p class="small">Focused tests overlap the full suites and are not added again. Council members are authored review perspectives, not real participants. No GitHub push, merge, deployment or store submission occurred.</p></section>

<section id="implementation"><h2>1 / What is implemented</h2>{module_table}
<p>The full FastAPI server installs the new service under <code>/api/research</code> and the account-bound extension equivalent. The maintained Node worker runs the graph, learner and planner modules. SQLite stores analyses, attempts, observations, receipts, plans and command identities separately. Production inference does not import scientific Python dependencies.</p>
<p>All 12 registered languages complete common source analysis, exact occurrence resolution and usable same-language unscored proposals. The packaged HTTP smoke reads the registry dynamically. This is transport and rehearsal coverage; it is not equal linguistic, listening, speaking or scoring quality.</p>
<p>The exact three global product modes remain unresolved and <code>productMode</code> remains null. Read / Saved / Practice are navigation areas. Patrick’s actual Lexa schema is still unavailable; its adapter requires explicit column mappings and remains provisional.</p></section>

<section id="examples"><h2>2 / Executed examples and evidence semantics</h2>
<h3>French coordination</h3><p>The real HTTP trace analyzes <em>Je comprends et j’aime</em> as a compound requirement involving two verbs, agreement, coordination and contextual meaning. In the authored fixture, a supported correct answer moves the unprovided recognition components from 0.5000 to approximately 0.5426. The supplied semantic component changes only through the shared prior, to approximately 0.5134. These numbers are outputs under a declared model, not measured learner abilities.</p>
<p>Every fully unassisted response count remains zero. Recognition evidence is conditional on the declared assistance; recall and production shifts are labeled shared-prior inference. There is no independent certification or global mastery. Exact submission retry returns the same answer and receipt, and replay matches the saved result.</p>
<h3>Arabic identifiability</h3><p>The finite reference compares root/pattern profiles (0.4, 0.9) and (0.9, 0.4). Both predict ordinary compound success of 0.36. Three stipulated root-probe failures put approximately 0.9868 probability on the first profile and favor root help; three successes put approximately 0.9022 on the second and favor pattern help. The probes are assumed non-teaching and their response/lesson effects are stipulated. This reproduces the counterexample; it does not validate those teaching effects in people.</p>
<h3>Chinese source and return</h3><p>A fictional learner supplies original lyric-shaped Mandarin text, gives a two-day goal, saves a line and restores the exact source and position. Requested help remains separate from unsolicited practice and all imported exercises stay unscored. There is no supplied audio or alignment. The real chosen song, permitted transcript/audio and verified variety remain required for actual song acceptance.</p>
<h3>Persistence across change</h3><p>Regression checks cover account and extension revocation races, goal/source/workspace changes, exact zero versus unknown time, invalid answers, lost acknowledgments, concurrent retries, shared interruption budgets and local cancellation when the worker is unavailable. A simulated 730-day absence changes present availability while retaining historical evidence; it is not a two-year human follow-up.</p>
<p>Earlier support cannot be erased by cancelling a task. The 30-minute same-source assistance window and day-level repetition grouping are explicit conservative implementation rules, not empirically established independence thresholds. Actual attention, external assistance and language understanding remain unobserved.</p></section>

<section id="research"><h2>3 / Research results that survived the checks</h2>
<h3>Original experiments reproduced without redefining them</h3><p>The Day Four source was recovered from its verified full-history bundle. Its eight-gate baseline was rerun separately: 1,069 JavaScript, 211 DOM and 715 Python passes. The unchanged Days Two–Three experiment ran all 14,400 policy/learner cases under the same available training time. Its uncertainty-aware heuristic retained a slightly higher reference utility than stopping: 0.379589 versus 0.379038.</p>
<p>The recovered November 19 programs reproduced their three archived numerical objects. The original timing simulation is a separate common-opportunity experiment: stopping achieved 37.652753% simulated day-seven performance versus 38.464184% for myopic. These experiments are not pooled. The paper <em>When Prediction Is Not Enough</em> remains an AI-assisted working paper, not a peer-reviewed publication.</p>
<p>The original READS stress test reproduced its 30-row CSV byte-for-byte. Baseline RMSE was 0.111474; the stated missingness/dependence stress produced RMSE 0.354014 and bias +0.263931. The archived prose had described smoothing; the actual original estimator uses an unsmoothed observed mean. Assistance is already present in its baseline, and all-missing estimates are excluded by the original metric. Those discrepancies are preserved.</p>

<h3>Inference: improved fit under the assumed mechanism, severe failure when it is wrong</h3><p>The new comparison uses five seeds, nine mechanisms, 800 fictional learners and 24 items: 16 observed items and eight held-out items. Each model has 288,000 held-out prediction evaluations, with shared random opportunities; that number is not a count of independent participants. Item calibration uses separate fictional learners.</p>{inference_table}
<p>The last row uses the identical stressed histories and outcomes but reverses the assumed relationship between missingness and ability. The nominal 90% intervals then cover only about 29% of the target values. Even the correct-direction joint model undercovers in this stress case. Missing-not-at-random mechanisms are not identified from observed responses alone; sensitivity analysis is essential.</p>
{figure('inference/comparison/mnar-sensitivity.png','Five-seed missingness sensitivity. The horizontal dashed line marks nominal 90% coverage; these are simulation sensitivities, not estimates of human learning effects.')}
<p>The Python comparison includes richer calibration and source effects than the bounded runtime model; it is not silently installed as a fitted production teacher. A separate exact-filter experiment and runtime bound exercise the actual JavaScript model. The recorded bounded fixture took about 21–52 ms with approximately 51 MB maximum resident memory in this environment; this is not a universal latency guarantee.</p>

<h3>Planning: goal weighting has a measurable reversal</h3><p>The actual-code evaluation runs 2,700 plan calls on 300 fictional histories. V1, V2 and a one-item myopic comparator receive the same candidates, posterior and time ceiling. The same selections are scored in three stipulated coverage-and-cost worlds; no action creates later skill or evidence.</p>{planning_table}
<p>Intervals are paired t intervals over five simulation seeds. V2’s advantage reverses when the evaluator’s focused goal changes. Under the alternative effect law, all three policies average −0.05125 at the 20-second ceiling; no intervention has value zero there. This is a direct limit of the authored priority function.</p>
<p>Average consumed time is 47.58 seconds for V1, 47.24 for V2 and 20.36 for myopic. Equal available time does not mean equal used time. Exhaustive comparison finds zero search gap only for these menus of at most eight eligible items under each policy’s own ranking surrogate. It does not prove global or pedagogical optimality; the independent evaluator still shows substantial regret.</p>

<h3>Arabic: reversible coding, honest overhead, stronger baseline retained</h3><p>The mechanism corpus is synthetic Arabic-script material with explicit inventories, register/normalization assumptions, ambiguity, exceptions and held-out root–pattern pairs. It is not a licensed natural-language benchmark or qualified lexicon. Five seeds produce 190 lossless coding runs, every one reconstructing exactly, and 90 classifier evaluations.</p>
<p>The following values are for unseen combinations. They charge complete inventory, header, ambiguity and exception costs; they are bits per original UTF-8 byte, not token counts.</p>{arabic_table}
<p>The explicit morphology representation beats several simple coding baselines but loses to raw UTF-8 plus zlib, even after compressing its complete frame. Under the authored shift, the morphology frame becomes still more expensive. The negative result remains in the primary report.</p>
{figure('arabic/final-study/03_negative_controls.png','Negative controls: a generic compressor wins this synthetic corpus, and a transition-law shift breaks all three next-pattern predictors. Error bars reflect variation across five seeds.')}
<p>At each of the two training budgets (120 and 1,200 records), all classifier heads share 390 float64 coefficients and 60 updates. The plotted headline comparison uses 1,200 training records. Explicit factors and the hybrid help on held-out combinations in a generator designed around those factors; all three predictors collapse under the shifted law. Grammar construction and feature/tokenizer costs are accounted separately, so the complete pipelines are not claimed compute-matched. This is an artificial next-pattern classifier, not a full language model. Compression, prediction and useful learner intervention remain three separate claims.</p></section>

<section id="geometry"><h2>4 / How Zhong’s talk changes the next experiment</h2>
<p>The source audit identifies two distinct papers: <a href="https://arxiv.org/html/2605.03780v2">Task Vector Geometry Underlies Dual Modes of Task Inference in Transformers</a> and <a href="https://arxiv.org/html/2609.38958v1">Targeted Retrieval, Compact Representations: How CoT Reasoning Improves Long-Context Counting</a>. The accompanying research note records the theorem assumptions and separates them from empirical intervention results.</p>
<p>The proposed Nabu test asks whether a smaller representation preserves the posterior queries and action distinctions that matter. Start with an exact four-state, two-node model and all 1,555 histories in a bounded design. Compare the full joint posterior with marginal-only, compressed and residual-augmented encodings on the same histories. Vary goals, costs and available actions; charge actual storage; measure held-out prediction, calibration and decision regret.</p>
<p>A representation fails if it merges histories requiring different actions, loses dependence needed for a compound query or breaks after a goal change. An explicit controller ledger should retain assistance, permissions, source revision, time and pending actions. This experiment is proposed, not executed; it makes no assumption of a spherical manifold or equivalence between LLM activations and human learning.</p></section>

<section id="verification"><h2>5 / Exact verification and source identity</h2>{gate_table}
<p>The final gates ran in an independent clean environment using Python 3.12.14 and Node 24.22.3. Dependency installation and <code>pip check</code> succeeded. The source manifest includes the newly added executable research files and did not change during verification. Existing test-client deprecation warnings did not fail the suite.</p>
<p>The initial full attempt stopped at Python collection because two archived original READS programs shared a module name. It is preserved under <code>verification-collection-failure/</code>. The correction explicitly scopes pytest discovery to the maintained <code>tests/</code> directory; the byte-preserved original experiments remain separately executable. The table above records the subsequent complete run.</p>
<p>The packaged gate starts an isolated copy of declared Docker inputs using the host runtimes. Its added real-HTTP stage performs capability discovery, intake, analysis and an unscored proposal for every registry language. It does not build an OCI image. Recovery uses independent local restored databases and credential revocation; independent offsite recovery remains open.</p>
{table(['Identity','Value'],[('Original Day Four head','2ccbe5a5725c580bff71ba577a6fc6e9a0c48870'),('Original bundle SHA-256','ea88de2e58cec91d8b3429e73fa85da82f1c307509852d47b84b3ee580681acd'),('Branch','release/2026-11-23-day-one'),('Implementation head at full verification',code_head),('Archive head at report generation',head),('Verified source-manifest SHA-256',fingerprint),('Machine verification timestamp (UTC)',verification['generatedAt'])])}
{archives}
<details><summary>Inspect the complete software verification receipt</summary><pre>{escape(json.dumps(verification,indent=2))}</pre></details></section>

<section id="handoff"><h2>6 / What remains open</h2>
<p>The implementation is ready for backend review and controlled synthetic reproduction. Production linguistic and learning claims still need the following evidence:</p>
<ul><li>Authoritative definitions of the three global product modes and Patrick’s actual Lexa table schema.</li><li>Permitted actual Mandarin song, transcript/audio, verified variety and reviewed assessment items.</li><li>Qualified linguistic and scoring review; real-corpus analyzer comparisons; broader language and modality coverage.</li><li>Controlled HTTPS backend and permitted provider configuration; actual Docker execution; independent offsite recovery.</li><li>Installed Chrome, Android and iOS acceptance, plus real-device accessibility, performance and media checks.</li><li>Consented learner sessions with genuinely later unaided and transfer outcomes, including enough data to estimate intervention effects.</li></ul>
<p>The next low-cost mathematical experiment is the posterior/decision-preservation benchmark above. The next product-evidence step is qualified review of a small, source-bound item set and consented delayed measurement. Neither follows automatically from a software pass or a successful compression result.</p>
<h3>Find the complete contracts and evidence</h3>{doc_table}
<h3>Start and reproduce</h3><pre>python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip==26.2
.venv/bin/python -m pip install -r requirements.txt -c requirements-lock.txt
NABU_HOST=127.0.0.1 PORT=8000 NABU_ORIGIN=http://127.0.0.1:8000 .venv/bin/python server.py

# Existing learner application: http://127.0.0.1:8000/learn
# Node satisfying package.json is required for backend model operations.

.venv/bin/python -m pip install -r requirements-dev.txt -r requirements-research.txt -c requirements-lock.txt
npm ci
.venv/bin/python tools/demo_research_backend.py --output /tmp/nabu-http-new.json
.venv/bin/python tools/release_verify.py --output /tmp/nabu-verify-new
node tools/evaluate_research_planning.mjs --output /tmp/nabu-planning-new
.venv/bin/python tools/evaluate_research_inference.py --output /tmp/nabu-inference-new
.venv/bin/python tools/evaluate_arabic_mdl.py --output /tmp/nabu-arabic-new</pre>
<p>Use fresh output paths. The source ZIP contains the complete application and research files; the full-history Git bundle also preserves prior commits and requires no prerequisite repository. Recover with <code>git clone -b release/2026-11-23-day-one Nabu-Backend-Research-Full-History.bundle nabu</code>. Use that Git checkout for source-fingerprint verification; the ZIP starts the application but has no Git metadata. The existing launchers remain included. No repository has been pushed or deployment performed.</p></section>
<footer>Prepared for Hasan Laith and Patrick Pieper · Nabu backend research continuation · Source-grounded software and synthetic evidence; external and human acceptance remain separate.</footer></main>'''
    css='''*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#f2f5f7;color:#1b2938;font:17px/1.65 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.hero{background:#112c3a;color:#fff;padding:64px max(24px,calc((100vw - 1120px)/2)) 54px}.eyebrow{font-size:13px;font-weight:750;letter-spacing:.18em;color:#a7d8d1}.hero h1{font-size:clamp(38px,5vw,64px);line-height:1.07;letter-spacing:-.035em;max-width:900px;margin:20px 0}.lead{font-size:21px;line-height:1.5;max-width:900px;color:#d3e5e8}.tags{display:flex;flex-wrap:wrap;gap:9px;margin-top:26px}.tags span{border:1px solid #54727d;border-radius:20px;padding:5px 12px;font-size:12px;color:#d8e9eb}main{max-width:1200px;padding:0 40px 50px;margin:auto}section{background:#fff;padding:38px 40px;margin:24px 0;border:1px solid #dde5e8;border-radius:10px;box-shadow:0 3px 12px #122b3910}.summary{border-top:5px solid #197e6a}h2{font-size:29px;line-height:1.22;letter-spacing:-.02em;margin:0 0 22px;color:#123b47}h3{font-size:21px;line-height:1.35;margin:32px 0 12px;color:#1c5360}p{margin:0 0 17px}a{color:#146f81;text-decoration-thickness:1px;text-underline-offset:3px}code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;background:#edf2f4;border-radius:4px;padding:2px 5px;font-size:.86em;overflow-wrap:anywhere}.table-wrap{overflow-x:auto;margin:18px 0 24px}table{border-collapse:collapse;width:100%;font-size:14px;line-height:1.5}th{text-align:left;background:#eaf2f3;color:#214954;padding:13px 14px;border-bottom:2px solid #afcbd1}td{vertical-align:top;padding:13px 14px;border-bottom:1px solid #dfe7ea;overflow-wrap:anywhere}tr:nth-child(even) td{background:#f8fafb}td:first-child{font-weight:600}figure{margin:28px 0;background:#fff;border:1px solid #e0e7eb;padding:12px;border-radius:7px}figure img{width:100%;height:auto;display:block}figcaption{font-size:13px;line-height:1.5;color:#566776;margin-top:10px}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:26px 0}.metrics div{background:#eff6f5;border-radius:6px;padding:18px 16px}.metrics strong{display:block;font-size:31px;color:#145c4f;line-height:1.2}.metrics span{display:block;font-size:12px;line-height:1.35;margin-top:8px;color:#45635f}.small{font-size:13px;color:#536773}pre{font:13px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace;background:#102b38;color:#def0ef;overflow:auto;padding:22px;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere}details pre{max-height:500px}summary{cursor:pointer;color:#176776;font-weight:600}ul{padding-left:24px}li{margin:9px 0}footer{font-size:13px;color:#59717b;padding:16px 10px}@media(max-width:720px){.hero{padding:35px 22px}.hero h1{font-size:38px}.lead{font-size:18px}main{padding:0 12px 30px}section{padding:26px 20px}h2{font-size:25px}.metrics{grid-template-columns:repeat(2,1fr)}th,td{padding:10px 9px;min-width:100px}table{font-size:13px}}@media print{body{background:white;font-size:11pt}.hero{padding:25px;color:#102b38;background:white}.eyebrow,.lead,.tags span{color:#234852}.hero h1{font-size:32pt}main{padding:0;max-width:none}section{border:0;padding:20px 0;box-shadow:none;break-inside:auto}h2,h3{break-after:avoid}tr,figure{break-inside:avoid}details{display:none}.metrics strong{font-size:23pt}}'''
    html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Nabu — Backend Research Handoff</title><style>'+css+'</style></head><body>'+body+'</body></html>'
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(html)
    print(json.dumps({'output':str(args.output),'bytes':args.output.stat().st_size,'sourceHeadAtRun':code_head,'archiveHead':head,'counts':counts}))

if __name__=='__main__':
    main()
