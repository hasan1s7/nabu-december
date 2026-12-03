import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import * as K from './core.mjs';
import {createIncidenceIndex,GRAPH_KERNEL_VERSION} from './kernel.mjs';
const here=name=>new URL(name,import.meta.url), load=name=>JSON.parse(readFileSync(here(name)));
const packs=load('packs.json'), sectors=load('sectors.json'), locales=load('ui.json');
let languageTrials=0, institutionChecks=0, bagCollisions=0, freshFields=0, reusedFields=0;
const sectorResults=[],graphResults=[], regressions=[];
function test(name,run){run();regressions.push(name);}
const englishBag=t=>t.toLowerCase().match(/[a-z]+/g).sort().join('|');
for(const c of sectors){
 const a=K.versionForCase(c,1),b=K.versionForCase(c,2),u=K.versionForCase(c,3);
 const commit=(src,target,more={})=>({sourceId:src.sourceId,version:src.version,kind:'answer',fields:{target,scope:'limited'},...more});
 assert.equal(c.copy.en.length,3);assert.equal(c.copy[c.local].length,3);
 assert.notEqual(c.copy.en[0],c.copy.en[1]);
 assert.equal(englishBag(c.copy.en[0]),englishBag(c.copy.en[1]));bagCollisions++;
 const checks=[
  [a,commit(a,'a'),'match'],
  [a,commit(a,'b'),'mismatch'],
  [b,commit(a,'a'),'stale'],
  [b,commit(b,'a'),'mismatch'],
  [b,commit(b,'b'),'match'],
  [b,commit(b,'b',{assisted:true}),'assisted_match'],
  [b,commit(b,'b',{fields:{target:'b',scope:'unlimited'}}),'mismatch'],
  [u,commit(u,'a'),'source_incomplete'],
  [u,{sourceId:c.id,version:3,kind:'ask'},'appropriate_clarification'],
  [a,{sourceId:c.id,version:1,kind:'ask'},'clarification_requested'],
  [b,{kind:'skip'},'unassessed'],
  [b,{kind:'save'},'unassessed'],
  [b,commit(b,'b',{sourceId:'elsewhere'}),'different_source'],
  [b,commit(b,'b',{fields:{target:'b',scope:'limited',authorization:'approve'}}),'mismatch']
 ];
 for(const [src,reply,expected] of checks){assert.equal(K.assess(src,reply).status,expected,c.id+' '+expected);institutionChecks++;}
 const wording=K.versionForCase(c,2,'wording');
 assert.ok(c.restatement.en!==c.copy.en[0]&&c.restatement[c.local]);
 assert.deepEqual(K.reviewDelta(a,wording,commit(a,'a')).preserved,['target','scope']);
 assert.equal(K.assess(wording,commit(b,'b')).status,'stale');
 const delta=K.reviewDelta(a,b,commit(a,'a'));assert.deepEqual(delta,{preserved:['scope'],recheck:['target'],unresolved:[]});
 assert.deepEqual(K.reviewDelta(b,u,commit(b,'b')).unresolved,['target']);assert.deepEqual(K.reviewDelta(a,b,commit(a,'b')).preserved,[]);
 reusedFields+=delta.preserved.length;freshFields+=delta.recheck.length;
 sectorResults.push({sector:c.sector,sourceLocales:['en',c.local],snapshots:4,englishV1V2SameWordInventory:true,statusChecks:checks.length,responsesToReenter:delta.recheck.length,unchangedFieldsCarried:delta.preserved.length});
}
for(const pack of packs){
 K.validatePack(pack);const index=createIncidenceIndex(K.graphFixture(pack));
 const text=index.queryNeighborhood({seedIds:['transfer'],relationTypes:['scene association'],maxDepth:1,includeFixtures:true});
 assert.equal(text.answers.length,5);assert.equal(index.getNode('key').text,pack.terms.key);
 assert.deepEqual(Object.keys(locales[pack.id]).sort(),Object.keys(locales.en).sort());
 graphResults.push({pack:pack.id,neighbors:text.answers.length,version:GRAPH_KERNEL_VERSION});
 for(const pair of [false,true])for(const g of [0,1])for(const f of ['give','receive']){
  const item=K.scene(f,g,pair),parts=K.segments(pack,item),line=K.sentence(pack,item);
  assert.equal(parts.map(x=>x.text).join(''),line);
  for(const s of parts)assert.equal(line.slice(s.start,s.end),s.text);
  assert.equal(K.sceneAssessment(item,item.r).status,'match');
  assert.equal(K.sceneAssessment(item,item.g).status,'mismatch');
  assert.equal(K.sceneAssessment(item,item.r,true).status,'assisted_match');
  assert.equal(K.sceneAssessment(item,'ask').status,'clarification_requested');
  if(pack.roman)assert.ok(K.sentence(pack,item,true).length);
  languageTrials++;
 }
 const gap=K.scene('open',0);
 assert.equal(K.sceneAssessment(gap,gap.r).status,'source_incomplete');assert.equal(K.sceneAssessment(gap,'ask').status,'appropriate_clarification');
 assert.equal(K.sceneAssessment(gap,gap.r,true,true).status,'assisted_match');languageTrials++;
}
test('Retries are idempotent; conflicting payload under same ID is rejected',()=>{const l=K.createLedger();assert.equal(l.commit('a',{fields:{recipient:'Nora',scope:'limited'}}),true);assert.equal(l.commit('a',{fields:{scope:'limited',recipient:'Nora'}}),false);assert.throws(()=>l.commit('a',{fields:{recipient:'Maya',scope:'limited'}}));assert.equal(l.size(),1);});
test('A practiced or assisted answer cannot eliminate a shortcut',()=>{const item=K.scene('give',0),u={item,operation:'recognition',choice:1,cues:{lastName:1,left:0,repeat:null},fresh:false,assisted:false};assert(K.shortcuts([u,{...u,fresh:true,assisted:true}]).every(h=>h.n===0));});
test('Receiver-first retelling disrupts a last-mentioned-recipient heuristic',()=>{const p=packs.find(p=>p.id==='ja');const first=K.cues(p,K.scene('give',0),[0,1],null),retell=K.cues(p,K.scene('receive',0),[0,1],1);assert.equal(first.lastName,1);assert.equal(retell.lastName,0);});
test('The recommendation excludes every previously exposed wording and abstains when exhausted',()=>{const it=K.nextItem(packs[0],new Set(['give-0','receive-0','give-1']),[],null,()=>0);assert.equal(it.id,'receive-1');assert.equal(K.nextItem(packs[0],new Set(['give-0','give-1','receive-0','receive-1']),[],null),null);});
test('Only unchanged, previously matched fields can be carried; stale sources remain stale',()=>{const prev={sourceId:'x',version:1,expected:{target:'b',scope:'limited'}},next={...prev,version:2,expected:{target:'b',scope:'new'}};const r={sourceId:'x',version:1,kind:'answer',fields:{target:'b',scope:'limited'}};assert.deepEqual(K.reviewDelta(prev,next,r).preserved,['target']);assert.equal(K.assess(next,r).status,'stale');assert.deepEqual(K.reviewDelta(prev,{...next,sourceId:'other'},r).preserved,[]);});
test('Input adapters reject malformed name forms and unsupported node IDs',()=>{const p=structuredClone(packs[0]);p.frames.give='{g.unknown} gives {r} the key.';assert.throws(()=>K.validatePack(p));p.frames.give='{g} gives {r} [mystery|the key].';assert.throws(()=>K.validatePack(p));});
test('A new data pack can add a variety without registering a grader',()=>{const p=structuredClone(packs.find(p=>p.id==='en'));p.id='en-x-studio';p.title='Studio English';K.validatePack(p);assert.equal(K.sceneAssessment(K.scene('receive',1),0).status,'match');assert.equal(createIncidenceIndex(K.graphFixture(p)).stats().nodeCount,6);});
test('Multiple readings of a case do not share source IDs across institutions',()=>{const a=K.versionForCase(sectors[0],1),b=K.versionForCase(sectors[1],1);assert.equal(K.assess(a,{sourceId:b.sourceId,version:1,kind:'answer',fields:b.expected}).status,'different_source');});
test('The browser decision record can be consumed directly by the machine CLI',()=>{
 const c=sectors[5];const record=K.decisionRecord(c,2,'assignment',[{sourceId:c.id,step:1,version:1,id:'first',kind:'answer',fields:{target:'a',scope:'limited'},assisted:false}]);
 const proc=spawnSync(process.execPath,[fileURLToPath(here('check-handoff.mjs'))],{input:JSON.stringify(record),encoding:'utf8'});assert.equal(proc.status,0,proc.stderr);const out=JSON.parse(proc.stdout);assert.equal(out.judgment.status,'stale');assert.deepEqual(out.nextReview.recheck,['target']);assert.equal(out.authorizationGranted,false);
});
const result={dataset:'authored contract fixtures, no human users',method:'Checks known structured meanings; no automatic open-text extraction or independent linguistic validation.',languages:packs.length,languageSceneConfigurations:languageTrials,sectorCount:sectors.length,sourceLanguageTracks:sectors.length*2,versionedInstitutionalTexts:sectors.length*2*4,institutionalStatusChecks:institutionChecks,identicalEnglishWordInventoryPairs:bagCollisions,amendmentReplay:{fullFieldReentry:reusedFields+freshFields,selectiveFieldReentry:freshFields,carriedFields:reusedFields,wordingOnlyControls:{cases:sectors.length,reenteredFields:0,explicitConfirmations:sectors.length},balancedSuite:{amendments:2*sectors.length,fullFieldReentry:2*(reusedFields+freshFields),selectiveFieldReentry:freshFields,confirmationsRequired:2*sectors.length},unit:'structured answer fields for the eight v1-to-v2 amendments; human time unmeasured'},otherRegressionGroups:regressions,sectorResults,graphResults};
if(process.argv.includes('--write'))writeFileSync(here('executed-results.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
