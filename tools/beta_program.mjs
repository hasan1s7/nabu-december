/** Authored synthetic review lenses. These are test specifications, not people,
 * psychological models, quotations, endorsements, or observed learner results. */
export const BETA_PROGRAM_VERSION = 'nabu-beta-day5-month2-v1';
export const BETA_SEED = 20261123;
export const EXPECTED_LANGUAGES = ['en','ar','zh-CN','fr','ru','es','de','it','ja','ko','pt','tr'];
export const LEVELS = [
  {id:'unknown',label:'No independent evidence',description:'Encounters, saves and optional help only; no inferred competence.'},
  {id:'beginner',label:'Support-heavy history',description:'Authored assisted success and unaided difficulty; not a CEFR assignment.'},
  {id:'developing',label:'Mixed independent evidence',description:'A mix of unaided outcomes and recorded help across two authored contexts.'},
  {id:'advanced',label:'Repeated independent success',description:'Several successful authored checks plus a slip; not global language mastery.'},
  {id:'returning',label:'Old evidence after a calendar gap',description:'Successes recorded two calendar years earlier, followed by optional fresh evidence.'},
  {id:'heritage',label:'Uneven modality evidence',description:'Written recognition evidence only; heritage is an illustrative history label, not a demographic inference.'},
];
export const COUNCIL = [
  {id:'hasan',name:'Hasan',provenance:'user-named-collaborator',lens:'Changing goals and chosen media',risk:'goal-choice'},
  {id:'patrick',name:'Patrick',provenance:'user-named-collaborator',lens:'Immediate understanding without compulsory testing',risk:'requested-help'},
  {id:'gates',name:'Bill Gates',provenance:'user-invoked-public-perspective',lens:'Repeatable contracts and retries',risk:'idempotency'},
  {id:'zuckerberg',name:'Mark Zuckerberg',provenance:'user-invoked-public-perspective',lens:'Graph scope and account separation',risk:'scope-isolation'},
  {id:'musk',name:'Elon Musk',provenance:'user-invoked-public-perspective',lens:'Executable capabilities and bounded burden',risk:'capability-burden'},
  {id:'shannon',name:'Shannon',provenance:'user-invoked-information-theory-council',lens:'Keep information gain separate from action value',risk:'information-value'},
  {id:'blitzstein',name:'Blitzstein',provenance:'user-invoked-probability-council',lens:'Condition on assistance, guessing and slips',risk:'conditional-evidence'},
  {id:'morris',name:'Morris (identity unspecified)',provenance:'user-invoked-probability-council',lens:'Keep unobserved outcomes unknown',risk:'missing-evidence'},
  {id:'diaconis',name:'Diaconis',provenance:'user-invoked-probability-council',lens:'Dependence, duplicate evidence and calibration limits',risk:'dependent-evidence'},
  {id:'linguists',name:'Council of linguists',provenance:'user-requested-disciplinary-council',lens:'Sense, variety, modality and source boundaries',risk:'linguistic-scope'},
  {id:'3b1b',name:'3Blue1Brown-inspired explanatory lens',provenance:'user-referenced-series',lens:'Preserve distinctions that can change a decision',risk:'compression-distortion'},
  {id:'jobs',name:'Steve Jobs',provenance:'prior-assistant-proposed-perspective',lens:'Reference use and clear unavailable states',risk:'simple-fallback'},
  {id:'bezos',name:'Jeff Bezos',provenance:'prior-assistant-proposed-perspective',lens:'Longitudinal return and source fidelity',risk:'long-return'},
  {id:'hassabis',name:'Demis Hassabis',provenance:'prior-assistant-proposed-perspective',lens:'Falsification and no unsupported learning claims',risk:'falsification'},
  {id:'yunus',name:'Yunus',provenance:'user-roleplay-2026-11-04-and-08',lens:'Continue reading without accepting an interruption',risk:'requested-help'},
  {id:'antara',name:'Antara',provenance:'user-roleplay-2026-11-04-and-08',lens:'Keep original script and avoid cross-language substitution',risk:'linguistic-scope'},
  {id:'imru-al-qays',name:'Imru’ al-Qays',provenance:'user-roleplay-2026-11-04-and-06',lens:'Separate probability claims from observed evidence',risk:'conditional-evidence'},
  {id:'al-hanash',name:'Al-Hanash',provenance:'user-accepted-family-council-2026-11-04',lens:'Question missing evidence and misleading progress',risk:'missing-evidence'},
  {id:'ayoub',name:'Ayoub',provenance:'user-accepted-family-council-2026-11-04',lens:'Return to saved material after an absence',risk:'long-return'},
  {id:'reem',name:'Reem',provenance:'user-accepted-family-council-2026-11-04',lens:'Retain deliberate choice and reference-only use',risk:'goal-choice'},
  {id:'alyosha',name:'Alyosha Karamazov',provenance:'user-roleplay-2026-11-04-and-12',lens:'Requested help stays available after opting out of prompts',risk:'requested-help'},
  {id:'ivan',name:'Ivan Karamazov',provenance:'user-roleplay-2026-11-04-and-12',lens:'Reject claims that do not follow from the data',risk:'falsification'},
  {id:'dmitri',name:'Dmitri Karamazov',provenance:'user-roleplay-2026-11-04-and-12',lens:'Rapid repeat gestures and uncertain acknowledgements',risk:'idempotency'},
  {id:'smerdyakov',name:'Smerdyakov',provenance:'user-roleplay-2026-11-04-and-12',lens:'Challenge correlation and evidence attribution',risk:'dependent-evidence'},
  {id:'fyodor',name:'Fyodor Karamazov',provenance:'user-roleplay-2026-11-04-and-12',lens:'Change priorities and decline interruption burden',risk:'capability-burden'},
  {id:'raskolnikov',name:'Raskolnikov',provenance:'user-roleplay-2026-11-17',lens:'Question authority, privacy and account scope',risk:'scope-isolation'},
];
export const CHECKPOINT_DAYS = [5,7,14,28,42,60];
export const PROGRAM = {
  schemaVersion:1,version:BETA_PROGRAM_VERSION,seed:BETA_SEED,
  classification:'synthetic-software-acceptance-and-proposed-human-protocol',
  scope:'Accessible named Nabu councils and collaborators only; not every person in an unavailable chat archive.',
  attribution:'Review lenses are authored test specifications. No named person participated, supplied quotations, endorsed Nabu, or consented to a beta through this file.',
  levelsAreValidatedProficiencyBands:false,allLanguagesMeans:'Every code in the current production language registry; not all world languages or equal assessment coverage.',
  simulation:{start:'2026-11-19T12:00:00-05:00',timezone:'America/New_York',day5:'2026-11-23',day60:'2027-01-17',dayConvention:'Day 1 is November 19 in America/New_York; day N adds N-1 calendar dates. All dates in this fixed November–January window are at UTC-05:00. These are controlled clocks, not elapsed human days.',checkpoints:CHECKPOINT_DAYS,
    causalLearningModel:false,syntheticResultsAreHumanRetention:false,
    histories:'Authored event patterns, with seed-keyed outcome/omission variation. No personal biographies or private messages are used.',
    faultModel:'Deterministic core constraints and controlled client transport outcomes; no claimed network, native OS or browser rendering emulation.'},
  languages:EXPECTED_LANGUAGES,levels:LEVELS,council:COUNCIL,
  stages:[
    {days:[5,7],purpose:'Prove a complete own-media journey and predictable recovery',software:['Run full registry matrix and backend recovery acceptance.','Install each promised client on a capable host and record actual capture, audio, account and deletion behavior.'],human:['After consent, observe one short self-selected piece without founder coaching.','Offer immediate help; do not force tests. Record observed breakdowns and feedback receipts.'],gate:'No unresolved data loss, cross-account exposure, false save, or altered assistance attribution; installed-client requirements remain mandatory.'},
    {days:[8,14],purpose:'Observe return and a second self-chosen piece',software:['Exercise calendar return, retries, version changes and permission revocation.'],human:['Ask whether people return to the same source and voluntarily bring a second piece.','If separately consented, collect a short delayed unaided check with exposure timing and missingness.'],gate:'Do not relabel clicks, time, saves or feedback volume as learning.'},
    {days:[15,28],purpose:'Broaden backgrounds and test a bounded intervention comparison',software:['Run deterministic seeds and adverse capability/goal changes; preserve failed results.'],human:['Enroll additional language reviewers where actual support exists.','Only with explicit opt-in, randomize eligible natural-boundary opportunities to no unsolicited offer versus the conservative offer. Keep requested help available.'],gate:'Maximum one optional experimental offer per session, a visible pause/opt-out control, no practice needed to finish reading; stop on distress or repeated disruption.'},
    {days:[29,60],purpose:'Assess durable return, retention and product readiness',software:['Repeat recovery and deletion on a copy; audit shipped source hashes and actual platform evidence.'],human:['Measure prespecified later unaided outcomes and unfamiliar-transfer tasks only when reviewed scoring exists.','Report dropout and unavailable outcomes separately by assigned condition and language/support stratum.'],gate:'No aggregate efficacy claim from this small feasibility beta; missing outcomes and unsupported modalities remain explicit.'},
  ],
  rolloutStopConditions:['Any cross-account/private-text leak','Loss or silent alteration of confirmed saved data or evidence','False scoring or assistance attribution','A retry creates duplicate observation credit','A severe accessibility blocker in an advertised core route','A participant asks to stop, reports distress, or the offer burden exceeds their consent'],
  unresolvedAcceptance:['Exact three global product modes','Actual chosen song and permitted assets','Configured controlled HTTPS backend','Installed Chrome, iOS and Android checks','Native-speaker and accessibility review','Consenting real participants and actual elapsed outcomes'],
};
