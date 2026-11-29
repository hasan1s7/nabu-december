import test from 'node:test';
import assert from 'node:assert/strict';
import {projectLearnerProfiles,normalizeLearnerEvidence} from '../public/vocabulary-map/learner-profile.mjs';
import {renderLearnerPanel,matchesLearningFilter,learnerSummaryText,learningBadge} from '../public/vocabulary-map/learner-profile-view.mjs';

const origin=Date.UTC(2026,0,1),node={id:'word-water',language:'en',glossLanguage:'es',conceptId:'water',context:'A glass of water'};
const binding={profileId:'test-learner',nodeId:node.id,language:'en',glossLanguage:'es',conceptId:'water',context:node.context};
function profile(records=[]){
  const raw={id:'test-learner',nodes:[node],events:[],maxDay:10};
  if(records.length)raw.learnerEvidence=normalizeLearnerEvidence({schemaVersion:1,profileId:raw.id,timeOrigin:origin,records:records.map((r,i)=>({id:`check-${i}`,binding,day:1,at:origin+1000+i,modality:'recognition',result:'correct',assistance:'unaided',scope:'isolated',newContext:false,...r}))},{nodes:[node],sourceProfileId:raw.id,profileId:raw.id});
  return projectLearnerProfiles(raw,{day:10,currentDay:10,now:origin+10*86400000}).byNode.get(node.id);
}

test('unassessed display does not convert unknown into a numerical knowledge score',()=>{
  const value=profile(),html=renderLearnerPanel(value);
  assert.match(html,/Not yet assessed/);assert.match(html,/does not mean the learner cannot/);
  assert.doesNotMatch(html,/0%|mastery score|0 of 0/);
  assert.equal(matchesLearningFilter(value,'unassessed'),true);
  assert.equal(matchesLearningFilter(value,'assessed'),false);
});

test('review timing can be due while every skill remains unassessed',()=>{
  const value={...profile(),schedule:{status:'due',dueAt:origin,lastReviewAt:origin,reviews:80,lapses:5,modeRows:[]}};
  assert.equal(learningBadge(value).due,true);assert.equal(learningBadge(value).hasEvidence,false);
  assert.equal(matchesLearningFilter(value,'due'),true);assert.equal(matchesLearningFilter(value,'independent'),false);
  assert.match(renderLearnerPanel(value),/not a knowledge score/);
});

test('skill-specific filtering cannot borrow success from another modality',()=>{
  const value=profile([{modality:'recognition'},{modality:'recall',assistance:'assisted'}]);
  assert.equal(matchesLearningFilter(value,'independent','recognition'),true);
  assert.equal(matchesLearningFilter(value,'independent','recall'),false);
  assert.equal(matchesLearningFilter(value,'assisted','recall'),true);
  assert.equal(matchesLearningFilter(value,'unassessed','production'),true);
  assert.equal(learnerSummaryText(value,'recall'),'Recall: with help so far');
});

test('a compound success remains visible in history without lighting independent evidence',()=>{
  const value=profile([{scope:'compound'}]);
  assert.equal(learningBadge(value).recognition,'unassessed');
  assert.match(renderLearnerPanel(value),/1 joint-task participation counted separately/);
  assert.match(renderLearnerPanel(value,{tab:'history'}),/Joint task/);
  assert.equal(matchesLearningFilter(value,'assessed'),false);
});

test('rendering escapes untrusted learner, task and recommendation text',()=>{
  const value=profile([{taskLabel:'<img src=x onerror=alert(1)>'}]);
  const history=renderLearnerPanel(value,{tab:'history',learnerName:'<script>bad()</script>'});
  assert.doesNotMatch(history,/<script>|<img /);assert.match(history,/&lt;script&gt;/);assert.match(history,/&lt;img/);
  const changed={...value,nextAction:{title:'<b>unsafe</b>',reason:'<svg onload=x>'}};
  assert.doesNotMatch(renderLearnerPanel(changed),/<svg onload|<b>unsafe/);
});

test('history shows only the requested skill and retains the assistance condition',()=>{
  const value=profile([{modality:'recognition'},{modality:'recall',result:'incorrect',assistance:'assisted'}]);
  const html=renderLearnerPanel(value,{tab:'history',modality:'recall'});
  assert.match(html,/Recall history/);assert.match(html,/Incorrect response/);assert.match(html,/With assistance/);
  assert.doesNotMatch(html,/class="history-correct"/);assert.match(html,/1 record</);
});

test('fictional examples and imported reports receive distinct visible provenance',()=>{
  const value=profile([{modality:'recognition'}]);
  assert.match(renderLearnerPanel(value),/Imported records · unverified/);
  const fictional={...value,dataStatus:'fictional'};
  assert.match(renderLearnerPanel(fictional),/Fictional learner example/);
  assert.match(renderLearnerPanel(fictional),/not measurements of an actual person/);
});
