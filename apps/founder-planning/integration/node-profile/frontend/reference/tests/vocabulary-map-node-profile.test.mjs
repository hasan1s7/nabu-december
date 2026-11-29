import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeSchedule,normalizeLearnerSchedule,normalizeLearnerEvidence,parseAccountLearnerMetadata,
  projectLearnerProfiles,LEARNER_MODALITIES} from '../public/vocabulary-map/learner-profile.mjs';
import {enrichDemoProfile,DEMO_LEARNER_TIME_ORIGIN} from '../public/vocabulary-map/demo-learner-profile.mjs';
import {parseVocabularyImport} from '../public/vocabulary-map/graph-state.mjs';
import {LANGUAGES,DEMO_NODES,DEMO_PROFILES,profileEvents,loadDemoCatalog} from '../public/vocabulary-map/demo-data.mjs';
import {LANGUAGES as REGISTRY} from '../public/nabu-core.js';

const DAY=86400000,origin=Date.UTC(2026,9,1),now=origin+30*DAY;
const node={id:'word',label:'water',language:'en',glossLanguage:'ar',conceptId:'food.water',context:'A glass of water.',archived:false};
const profile=()=>({id:'learner',nodes:[{...node}],events:[],maxDay:30});
const binding=()=>({profileId:'learner',nodeId:node.id,language:node.language,glossLanguage:node.glossLanguage,
  conceptId:node.conceptId,context:node.context});
const observation=(id,day,values={})=>({id,binding:binding(),modality:'recognition',day,
  at:origin+(day-1)*DAY+3600000,result:'correct',assistance:'unaided',scope:'isolated',
  newContext:false,retainedFromEventId:null,...values});
const evidence=(records,opts={})=>normalizeLearnerEvidence({schemaVersion:1,profileId:'learner',timeOrigin:origin,records},
  {nodes:[node],sourceProfileId:'learner',profileId:'learner',...opts});
const project=(records,opts={})=>projectLearnerProfiles({...profile(),learnerEvidence:evidence(records)},
  {day:30,currentDay:30,now,...opts});
const schedule=(values={})=>({algorithm:'nabu-srs-v1',state:'review',step:0,due:origin+20*DAY,
  interval:3,ease:2.5,reps:4,lapses:1,lastReview:origin+19*DAY,...values});
const scheduleNode=(values={})=>({...node,learnerSchedule:normalizeLearnerSchedule({learningMode:'learning',schedule:schedule(),skills:{},...values},{asOf:now})});

await loadDemoCatalog({loadBytes:url=>readFile(url)});

test('encounters, saves, review counts and semantic vectors cannot create ability evidence',()=>{
  const p=profile();p.nodes=[{...scheduleNode(),vector:[1,0],claimedMastery:1}];
  p.events=[{id:'save',profileId:p.id,nodeId:node.id,day:1,type:'saved',at:origin},
    {id:'seen',profileId:p.id,nodeId:node.id,day:2,type:'encounter'}];
  const value=projectLearnerProfiles(p,{day:30,now}).byNode.get(node.id);
  for(const modality of LEARNER_MODALITIES){assert.equal(value.modalities[modality].state,'unassessed');assert.equal(value.modalities[modality].unaidedTotal,0);}
  assert.equal(value.schedule.reviews,4);assert.equal(value.activity.encounters,1);
  assert.equal(value.summaryLabel,'Not assessed');assert.equal(value.modelInference.estimate,null);
});

test('independent, assisted, unsuccessful, unscored and compound observations stay distinct',()=>{
  const out=project([observation('r',1),observation('a',2,{modality:'recall',assistance:'assisted'}),
    observation('p',3,{modality:'production',result:'incorrect'}),
    observation('c',4,{modality:'production',scope:'compound'}),
    observation('u',5,{modality:'production',result:'unscored'})]).byNode.get(node.id);
  assert.equal(out.modalities.recognition.state,'independent');assert.equal(out.modalities.recall.state,'assisted');
  assert.equal(out.modalities.production.state,'attempted');assert.equal(out.modalities.production.unaidedTotal,1);
  assert.equal(out.modalities.production.unaidedCorrect,0);assert.equal(out.modalities.production.compoundCorrect,1);
  assert.equal(out.modalities.production.unscored,1);assert.equal(out.history.length,5);
});

test('compound participation alone and an unscored response leave the component unassessed',()=>{
  const out=project([observation('compound',1,{scope:'compound'}),observation('unscored',2,{result:'unscored'})]);
  assert.equal(out.byNode.get(node.id).modalities.recognition.state,'unassessed');
  assert.equal(out.summary.assessedNodes,0);assert.equal(out.summary.independentNodes,0);
  assert.equal(out.byNode.get(node.id).badge.hasEvidence,false);
});

test('incorrect independent checks are observed difficulty, not missing evidence',()=>{
  const out=project([observation('wrong',1,{result:'incorrect'})]).byNode.get(node.id);
  assert.equal(out.modalities.recognition.state,'attempted');assert.equal(out.modalities.recognition.unaidedTotal,1);
  assert.equal(out.modalities.recall.state,'unassessed');assert.equal(out.nextAction.kind,'revisit');
});

test('node, owner, language, direction, context and sense bindings cannot be transferred',()=>{
  for(const [field,value] of Object.entries({profileId:'someone-else',nodeId:'other-word',language:'fr',glossLanguage:'es',
    context:'A river bank.',conceptId:'nature.river'})){
    const event=observation('bound',1);event.binding[field]=value;
    assert.throws(()=>evidence([event]),error=>error.code==='INVALID_LEARNER_PROFILE',field);
  }
  const p={...profile(),learnerEvidence:evidence([observation('own',1)])};p.id='another-learner';
  assert.throws(()=>projectLearnerProfiles(p,{day:30,now}),/another profile/);
});

test('duplicate observation IDs reject and cannot inflate the displayed evidence counts',()=>{
  assert.throws(()=>evidence([observation('same',1),observation('same',2)]),/identity/);
  assert.equal(project([observation('once',1)]).byNode.get(node.id).modalities.recognition.unaidedTotal,1);
});

test('malformed results and non-finite, inconsistent or unbounded timestamps reject',()=>{
  for(const patch of [{at:Infinity},{at:-1},{day:1.5},{day:366000},{at:origin+4*DAY},{result:'mastered'},
    {assistance:'maybe'},{scope:'unknown'},{newContext:'yes'}]){
    assert.throws(()=>evidence([observation('bad',1,patch)]),error=>error.code==='INVALID_LEARNER_PROFILE');
  }
});

test('historical views exclude future results, attention and snapshot-only schedules',()=>{
  const p={...profile(),nodes:[scheduleNode()],learnerEvidence:evidence([observation('earlier',3),observation('later',20,{modality:'recall'})])};
  const early=projectLearnerProfiles(p,{day:5,currentDay:30,now}).byNode.get(node.id);
  assert.equal(early.modalities.recognition.unaidedTotal,1);assert.equal(early.modalities.recall.state,'unassessed');
  assert.equal(early.history.length,1);assert.equal(early.schedule.status,'historical-unavailable');
  assert.equal(early.schedule.dueAt,null);assert.deepEqual(early.schedule.modeRows,[]);assert.equal(early.badge.due,false);
  const current=projectLearnerProfiles(p,{day:30,now}).byNode.get(node.id);
  assert.equal(current.modalities.recall.unaidedTotal,1);assert.equal(current.schedule.status,'due');
});

test('current imports never display an observation dated after the supplied current time',()=>{
  const out=project([observation('future',20)],{now:origin+10*DAY}).byNode.get(node.id);
  assert.equal(out.history.length,0);assert.equal(out.modalities.recognition.state,'unassessed');
});

test('retention needs an exact prior independent success and an actual delay of at least a day',()=>{
  const anchor=observation('anchor',1),later=observation('later',3,{retainedFromEventId:'anchor'});
  const out=project([later,anchor]).byNode.get(node.id);
  assert.equal(out.modalities.recognition.delayedTotal,1);assert.equal(out.modalities.recognition.delayedCorrect,1);
  for(const invalid of [
    [anchor,{...later,retainedFromEventId:'missing'}],
    [{...anchor,assistance:'assisted'},later],
    [anchor,{...later,modality:'production'}],
    [anchor,{...later,scope:'compound'}],
    [anchor,{...later,day:1,at:anchor.at+60000}],
  ])assert.throws(()=>evidence(invalid),/delayed check/);
});

test('new-context counters require an explicit isolated unaided scored observation',()=>{
  const out=project([observation('explicit',1,{newContext:true}),
    observation('assisted',2,{newContext:true,assistance:'assisted'}),
    observation('compound',3,{newContext:true,scope:'compound'}),
    observation('unscored',4,{newContext:true,result:'unscored'})]).byNode.get(node.id);
  assert.equal(out.modalities.recognition.newContextTotal,1);assert.equal(out.modalities.recognition.newContextCorrect,1);
});

test('schedule validation does not invent defaults or accept impossible review values',()=>{
  assert.deepEqual(normalizeSchedule(schedule()),schedule());
  for(const patch of [{algorithm:'fsrs'},{ease:Infinity},{reps:-1},{lastReview:now+DAY},{state:'mastered'},
    {interval:36501},{step:11},{due:NaN},{lapses:1.5}])assert.equal(normalizeSchedule(schedule(patch),{asOf:now}),null);
  const missing=schedule();delete missing.lastReview;assert.equal(normalizeSchedule(missing),null);
  assert.equal(normalizeLearnerSchedule({skills:{production:{claimedMastery:1}}}),null);
});

test('legacy production scheduling is Recall a form and is never broad production evidence',()=>{
  const p=profile();p.nodes=[scheduleNode({skills:{recognition:schedule(),production:schedule({reps:2})}})];
  const value=projectLearnerProfiles(p,{day:30,now}).byNode.get(node.id);
  assert.equal(value.schedule.reviews,6);assert.equal(value.schedule.modeRows.find(row=>row.mode==='production').label,'Recall a form');
  assert.equal(value.modalities.production.state,'unassessed');assert.equal(value.modalities.recall.state,'unassessed');
});

test('reference cards and never-reviewed cards are not assigned overdue failure',()=>{
  for(const [mode,status] of [['reference','reference'],['learning','new']]){
    const p=profile();p.nodes=[scheduleNode({learningMode:mode,schedule:schedule({reps:0,lastReview:null,state:'new',due:0})})];
    const value=projectLearnerProfiles(p,{day:30,now}).byNode.get(node.id);
    assert.equal(value.schedule.status,status);assert.equal(value.badge.due,false);
  }
});

test('a missing learning/reference mode does not silently enroll a legacy schedule',()=>{
  const p=profile();p.nodes=[scheduleNode({learningMode:null})];
  const value=projectLearnerProfiles(p,{day:30,now}).byNode.get(node.id);
  assert.equal(value.schedule.learningMode,null);assert.equal(value.schedule.status,'unavailable');
  assert.equal(value.badge.due,false);assert.equal(value.schedule.modeRows.length,1);
});

test('Nabu backup scheduling survives import without turning review totals into outcomes',()=>{
  const input={app:'nabu',version:1,exportedAt:new Date(now).toISOString(),cards:[{id:node.id,front:node.label,back:'ماء',
    sourceLang:node.language,targetLang:node.glossLanguage,context:node.context,conceptId:node.conceptId,createdAt:origin,
    learningMode:'learning',schedule:schedule(),skills:{production:schedule({reps:2}),listening:schedule({reps:1})}}]};
  const p=parseVocabularyImport(JSON.stringify(input),{profileId:'local-one',supportedLanguages:LANGUAGES.map(x=>x.code)});
  assert.equal(p.nodes[0].learnerSchedule.schedule.reps,4);assert.equal(p.nodes[0].learnerSchedule.skills.production.reps,2);
  const value=projectLearnerProfiles(p,{day:p.maxDay,now}).byNode.get(node.id);
  assert.equal(value.schedule.reviews,7);assert.equal(value.modalities.recognition.state,'unassessed');
});

test('explicit evidence imports rebind only to a new local profile and remain unverified',()=>{
  const input={schemaVersion:1,profile:{id:'learner',name:'Imported'},embeddingModel:null,nodes:[node],
    events:[{id:'saved',profileId:'learner',nodeId:node.id,day:1,type:'saved',at:origin}],
    learnerEvidence:{schemaVersion:1,profileId:'learner',timeOrigin:origin,records:[observation('result',5)]}};
  const p=parseVocabularyImport(JSON.stringify(input),{profileId:'local-import',supportedLanguages:LANGUAGES.map(x=>x.code)});
  assert.equal(p.id,'local-import');assert.equal(p.learnerEvidence.profileId,p.id);
  assert.equal(p.learnerEvidence.records[0].binding.profileId,p.id);assert.equal(p.maxDay,5);
  assert.equal(p.learnerEvidence.verifiedAssessment,false);assert.equal(p.source.authenticated,false);
  const out=projectLearnerProfiles(p,{day:p.maxDay,now});assert.equal(out.dataStatus,'imported-unverified');
  assert.equal(out.byNode.get(node.id).modalities.recognition.unaidedCorrect,1);
  const exported={...input,profile:{id:p.id,name:p.label},nodes:p.nodes,events:p.events,learnerEvidence:p.learnerEvidence};
  const restored=parseVocabularyImport(JSON.stringify(exported),{profileId:'local-again',supportedLanguages:LANGUAGES.map(x=>x.code)});
  assert.equal(restored.learnerEvidence.records[0].id,'result');assert.equal(restored.learnerEvidence.records[0].profileId,'local-again');
  input.learnerEvidence.timeOrigin+=DAY;
  assert.throws(()=>parseVocabularyImport(JSON.stringify(input),{profileId:'local-invalid',supportedLanguages:LANGUAGES.map(x=>x.code)}));
});

test('an explicit local save preserves its real timestamp when exported with a relative-day evidence example',()=>{
  const input={schemaVersion:1,profile:{id:'learner',name:'Example'},embeddingModel:null,nodes:[node],
    events:[{id:'save',profileId:'learner',nodeId:node.id,day:6,type:'saved',at:now,
      provenance:'explicit-browser-save',simulation:true}],
    learnerEvidence:{schemaVersion:1,profileId:'learner',timeOrigin:origin,records:[observation('check',5)]}};
  const p=parseVocabularyImport(JSON.stringify(input),{profileId:'restored',supportedLanguages:LANGUAGES.map(x=>x.code)});
  assert.equal(p.events[0].at,now);assert.equal(p.events[0].day,6);
  assert.equal(p.learnerEvidence.records[0].at,origin+4*DAY+3600000);
  const out=projectLearnerProfiles(p,{day:6,currentDay:6,now});
  assert.equal(out.byNode.get(node.id).activity.savedAt,now);
  assert.equal(out.byNode.get(node.id).modalities.recognition.unaidedTotal,1);
});

test('account scheduling extension validates exact binding and remains optional for older snapshots',()=>{
  assert.equal(parseAccountLearnerMetadata(null,{profileId:'learner',nodes:[node]}).size,0);
  const raw={schemaVersion:1,profileId:'learner',asOf:now,source:'canonical-card-scheduling',assessmentEvidence:false,snapshotOnly:true,
    nodes:{word:{binding:binding(),archived:false,learningMode:'learning',schedule:schedule(),skills:{},scheduleStatus:'available',snapshotOnly:true}}};
  const result=parseAccountLearnerMetadata(raw,{profileId:'learner',nodes:[node]});assert.equal(result.get('word').provenance,'canonical-card-scheduling');
  for(const mutate of [value=>value.profileId='other',value=>value.nodes.word.binding.context='Other sense',
    value=>value.assessmentEvidence=true,value=>value.nodes.word.schedule.reps=Infinity,value=>value.nodes.word.archived=true,
    value=>value.nodes.word.scheduleStatus='unavailable',value=>delete value.nodes.word]){
    const bad=structuredClone(raw);mutate(bad);assert.throws(()=>parseAccountLearnerMetadata(bad,{profileId:'learner',nodes:[node]}));
  }
});

function offlineAccountExport(){
  const sourceId='claimed-server-owner';
  const nodes=REGISTRY.map(([code])=>{const word=DEMO_NODES.find(item=>item.language===code&&item.conceptId==='food.water');
    return {id:word.id,label:word.label,language:code,gloss:'Fixture meaning',glossLanguage:code==='en'?'ar':'en',
      context:'Fictional contract check',conceptId:'food.water',archived:false,vector:null};});
  const bound=Object.fromEntries(nodes.map(word=>[word.id,{binding:{profileId:sourceId,nodeId:word.id,
    language:word.language,glossLanguage:word.glossLanguage,context:word.context,conceptId:word.conceptId},
    archived:false,learningMode:'learning',schedule:schedule(),skills:{production:schedule({reps:2})},
    scheduleStatus:'available',snapshotOnly:true}]));
  return {schemaVersion:1,profile:{id:sourceId,name:'Exported account'},embeddingModel:null,nodes,
    events:nodes.map((word,index)=>({id:`saved:${index}`,profileId:sourceId,nodeId:word.id,day:1,type:'saved',at:origin})),
    metadata:{learnerProfiles:{schemaVersion:1,profileId:sourceId,asOf:now,source:'canonical-card-scheduling',
      assessmentEvidence:false,snapshotOnly:true,nodes:bound}}};
}

test('offline account exports retain schedules across all 12 languages without importing account authority',()=>{
  const raw=offlineAccountExport(),options={profileId:'offline-local',supportedLanguages:REGISTRY.map(([code])=>code)};
  const parsed=parseVocabularyImport(JSON.stringify(raw),options);
  assert.equal(parsed.id,options.profileId);assert.equal(parsed.source.authenticated,false);assert.notEqual(parsed.account,true);
  assert.equal(parsed.isDemo,false);assert.equal(parsed.nodes.length,12);assert.equal('metadata' in parsed,false);
  assert.ok(parsed.events.every(event=>event.profileId===options.profileId));
  for(const word of parsed.nodes){
    assert.equal(word.learnerSchedule.provenance,'imported-scheduling');assert.equal(word.learnerSchedule.schedule.reps,4);
    assert.equal(word.learnerSchedule.skills.production.reps,2);assert.equal(word.learnerSchedule.asOf,now);
  }
  const projection=projectLearnerProfiles(parsed,{day:parsed.maxDay,now});
  assert.notEqual(projection.dataStatus,'account-records');assert.equal(projection.summary.assessedNodes,0);
  const exported={schemaVersion:1,profile:{id:parsed.id,name:parsed.label},embeddingModel:null,nodes:parsed.nodes,events:parsed.events};
  const restored=parseVocabularyImport(JSON.stringify(exported),{...options,profileId:'restored-local'});
  assert.deepEqual(restored.nodes.map(word=>word.learnerSchedule),parsed.nodes.map(word=>word.learnerSchedule));
});

test('offline account-export metadata cannot override conflicting schedules or target bindings',()=>{
  const options={profileId:'offline-local',supportedLanguages:REGISTRY.map(([code])=>code)};
  for(const mutate of [
    raw=>{raw.metadata.learnerProfiles.profileId='different-owner';},
    raw=>{raw.metadata.learnerProfiles.nodes[raw.nodes[0].id].binding.glossLanguage='fr';},
    raw=>{raw.metadata.learnerProfiles.nodes[raw.nodes[0].id].binding.context='Another meaning';},
    raw=>{raw.nodes[0].learnerSchedule=normalizeLearnerSchedule({learningMode:'learning',schedule:schedule({reps:9}),skills:{}},{asOf:now});},
  ]){const raw=offlineAccountExport();mutate(raw);assert.throws(()=>parseVocabularyImport(JSON.stringify(raw),options));}
  const consistent=offlineAccountExport(),first=consistent.nodes[0];
  first.learnerSchedule=normalizeLearnerSchedule(consistent.metadata.learnerProfiles.nodes[first.id],{asOf:now});
  assert.equal(parseVocabularyImport(JSON.stringify(consistent),options).nodes[0].learnerSchedule.schedule.reps,4);
});

test('all 12 registry languages and all 3 demo profiles receive bounded explicitly fictional scenarios',()=>{
  assert.deepEqual(LANGUAGES.map(x=>x.code),REGISTRY.map(([code])=>code));
  const workStates=[];
  for(const demo of DEMO_PROFILES){
    const originalEvents=profileEvents(demo.id),original={...demo,nodes:DEMO_NODES,events:originalEvents,maxDay:30};
    const p=enrichDemoProfile(original),out=projectLearnerProfiles(p,{day:30,now});
    assert.equal(p.learnerExamples.length,72);assert.equal(p.learnerEvidence.records.length,180);assert.equal(out.dataStatus,'fictional');
    assert.equal(p.learnerEvidence.verifiedAssessment,false);assert.equal(p.learnerEvidence.masteryUpdated,false);
    assert.equal(p.events,originalEvents);assert.equal(original.nodes,DEMO_NODES);assert.equal('learnerSchedule' in DEMO_NODES[0],false);
    for(const [code] of REGISTRY){
      const ids=p.learnerExamples.filter(id=>p.nodes.find(n=>n.id===id).language===code);assert.equal(ids.length,6);
      assert.equal(p.learnerEvidence.records.filter(event=>event.binding.language===code).length,15);
      for(const event of p.learnerEvidence.records.filter(event=>event.binding.language===code)){
        assert.ok(originalEvents.some(activity=>activity.nodeId===event.nodeId && activity.day<=event.day));
      }
    }
    workStates.push(out.byNode.get('en:work.book').modalities.recall.state+':'+out.byNode.get('en:work.book').modalities.recall.unaidedTotal);
    assert.equal(out.summary.assessedNodes,60);assert.equal(out.summary.unassessedNodes,4260);
    assert.equal(out.summary.dueNodes,24);assert.equal(out.asOf.at,DEMO_LEARNER_TIME_ORIGIN+30*DAY-1);
  }
  assert.equal(new Set(workStates).size,3);
});

test('fictional records cannot leak before their evidence day or into another sample learner',()=>{
  for(const demo of DEMO_PROFILES){
    const p=enrichDemoProfile({...demo,nodes:DEMO_NODES,events:profileEvents(demo.id),maxDay:30});
    const first=projectLearnerProfiles(p,{day:0,now});assert.equal(first.summary.assessedNodes,0);assert.equal(first.summary.dueNodes,0);
    const early=projectLearnerProfiles(p,{day:8,now});
    for(const value of early.byNode.values()){
      assert.ok(value.history.every(event=>event.day<=8 && event.id.startsWith('fixture:'+p.id+':')));
      assert.equal(value.badge.due,false);
    }
  }
});
