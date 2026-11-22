NABU RESEARCH WORKING PAPER 01
When Prediction Is Not Enough
Linguistic structure, learner identifiability, and the timing of help
19 November 2026 | Version 0.1

Prepared for Hasan and Patrick Pieper. AI-assisted synthesis with separate
linguistics, information-theory/control and statistical reviews. This is not
peer review or participation by named scholars. No human efficacy study,
production deployment, GitHub publication or recruitment is reported.

READ
Nabu_When_Prediction_Is_Not_Enough.pdf - typeset paper with proofs, figures,
  implementation audit, experiment protocol, source-access ledger and references.
Nabu_When_Prediction_Is_Not_Enough.html - self-contained editable web edition;
  all figures and equations embedded, no external scripts or network required.
Nabu_Research_References.json - 44 sources and their actual access levels.
Nabu_Research_Results.json - complete summary and provenance ledger, including
  exact rational results, all 85 simulation policy/scenario summaries,
  configurations, timing ablations, source hashes and verification evidence.

RUN
Python 3.12.14 was used. The new root script uses only Python's standard library.
The two recovered scripts use NumPy, pandas and/or Matplotlib. Tested versions:
  numpy==2.3.5
  pandas==2.2.3
  matplotlib==3.10.8

python3 Nabu_Root_Decision_Experiments.py --output root-results
python3 Nabu_Exact_Delayed_Choice.py --output-dir exact-results
python3 Nabu_Media_Timing_Simulation.py --output timing-results

Outputs are written under the chosen directories. The simulation recreates
detailed per-learner CSVs and plots, so they need not be downloaded separately.
Default synthetic population: 192; scenarios: 17; policies: 5; seed: 20261119.
The artificial morphology codec uses the same seed. Finite decision examples
use exhaustive rational enumeration and do not need a random seed.

VERIFIED RESULTS AND LIMITS
1. Two fixed root/pattern profiles (.4,.9) and (.9,.4) have the same compound
   response probability .36. Under the declared teaching law, informed targeting
   has value .13 versus .0675 after merging them; regret .0625. This is an exact
   counterexample, not a measured gain in human retention.
2. Four free diagnostic probes raise value to .107865 in the known two-profile
   model. Probe cost can consume that advantage. Probes are assumed not to teach
   in this particular experiment. Fixed probe budgets are not adaptive stopping.
3. A lossless artificial-table codec occupies 102 bytes for a supplied regular
   table versus 676 raw bytes; exceptions and scrambled cells can remove its
   advantage. All byte streams reconstruct all forms without external bitlength.
   This is not an Arabic corpus, a learned grammar or held-out generalization.
4. With identical delivery observations and cancellation rights, early content
   commitment has value 1.25 and late content choice 1.8 at signal accuracy .8.
   The difference .55 is in invented utility units. Common information costs
   cancel; additional late-flexibility costs can eliminate the gain.
5. In the repeated-media reference simulation, three-step stopping reduces
   interventions and extra time but loses to the same-model myopic policy on
   delayed accuracy and utility. Intervention time is charged but does not
   displace media, so this is not an equal-time experiment.
6. Missing later frontier scripts/results were not reconstructed from charts or
   promoted to verified findings. The paper relies on recovered and rerun code.

WHAT WAS CHECKED
Recovered exact results and trajectory summary/timing CSVs reproduced byte for
byte. The original scripts retain their original hashes. Source hashes are in
Nabu_Research_Results.json. Twenty-three recovered exact checks, eight trajectory
invariants, 69 targeted current-checkout JavaScript tests, and independent checks
of new exact calculations are documented. These checks do not establish human
calibration, causal efficacy, full app readiness or a theorem's applicability.

NEXT EMPIRICAL STEP
Independently review the task family and implement the small evidence/shadow
receipt additions described in the paper. Use the existing consent-based pilot
proposal: same 12-minute available wall clock, fixed versus decision-sensitive
offers, requested help available in both, and a preregistered 48-hour unaided
assessment. Determine sample size only after a defensible effect/variance and
follow-up plan. The proposed study has not been launched.

COPYING AND SOURCES
The paper is a research draft for further human review. Citations and source
access limits are preserved. Named scholars are not authors or endorsers. No
private learner data or external copyrighted corpus is included in the synthetic
experiments. The application checkout itself is not duplicated in these files.
