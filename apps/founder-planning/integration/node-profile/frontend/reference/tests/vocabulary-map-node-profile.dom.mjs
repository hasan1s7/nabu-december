/** Controlled DOM integration of the account entrypoint; not browser/GPU QA. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate as tick} from 'node:timers/promises';
import {JSDOM, VirtualConsole} from 'jsdom';
import {LANGUAGES} from '../public/nabu-core.js';
import {VOCABULARY_LIMITS} from '../public/vocabulary-map/graph-state.mjs';

const DAY=86400000, owner='fictional-profile-account';
function snapshot(){
  const asOf=Date.now()-1000, origin=Math.floor((asOf-20*DAY)/DAY)*DAY;
  const schedule={algorithm:'nabu-srs-v1',state:'review',step:0,due:asOf-1000,
    interval:3,ease:2.5,reps:4,lapses:1,lastReview:asOf-DAY};
  const nodes=LANGUAGES.map(([language],index)=>({
    id:`private-card-${index}`,label:`PRIVATE_NODE_LABEL_${index}`,gloss:`Meaning ${index}`,
    language,glossLanguage:language==='en'?'es':'en',conceptId:'food.water',
    context:'Fictional isolated integration fixture',archived:false,vector:null,modelId:null,
    createdAt:origin+index*DAY,savedAt:origin+index*DAY,sourceTimestamp:origin+index*DAY,
    firstEncounterAt:null,owned:true,embeddingStatus:'awaiting-embedding',
    embeddingUnavailableReason:'model-not-configured',
  }));
  const events=nodes.map((node,index)=>({id:`card-created:${node.id}`,profileId:owner,nodeId:node.id,
    type:'saved',at:node.createdAt,day:index+1,provenance:'fictional-schema-fixture',simulation:false}));
  return {schemaVersion:1,profile:{id:owner,name:'Fictional account fixture'},embeddingModel:null,nodes,events,
    metadata:{schemaVersion:1,source:'nabu-authenticated-library-and-content-progress',profileId:owner,
      ownership:'authenticated-account-library',totalWords:nodes.length,maxNodes:VOCABULARY_LIMITS.maxNodes,
      truncated:false,ownedNodeIds:nodes.map(n=>n.id),missingSavedTimestampNodeIds:[],missingSavedTimestampCount:0,
      growthBasis:'attested-saved-timestamps-only',dayBoundary:'UTC',timeOrigin:origin,maxDay:nodes.length,
      cards:Object.fromEntries(nodes.map(n=>[n.id,{createdAt:n.createdAt,updatedAt:asOf,savedAt:n.savedAt,
        firstEncounterAt:null,sourceOccurrences:[]}])),
      embedding:{status:'awaiting-embeddings',input:'canonical-label-only-v1',manifest:null,
        encodedNodeCount:0,awaitingNodeCount:nodes.length,similarityIsLearningEvidence:false},
      learnerProfiles:{schemaVersion:1,profileId:owner,asOf,source:'canonical-card-scheduling',
        assessmentEvidence:false,snapshotOnly:true,nodes:Object.fromEntries(nodes.map(n=>[n.id,{
          binding:{profileId:owner,nodeId:n.id,language:n.language,glossLanguage:n.glossLanguage,
            context:n.context,conceptId:n.conceptId},learningMode:'learning',archived:false,
          schedule:{...schedule},skills:{production:{...schedule,reps:2}},scheduleStatus:'available',snapshotOnly:true,
        }]))},masteryUpdated:false,automaticEvidenceTransfer:false},
    masteryUpdated:false,automaticEvidenceTransfer:false};
}

test('account page mounts learner controls without demo fetch or local storage, then clears hidden private rows',async()=>{
  const html=await readFile(new URL('../public/vocabulary-map/index.html',import.meta.url),'utf8');
  assert.match(html,/data-nabu-source="account"/);
  assert.doesNotMatch(html,/href="\/plan"/);
  const dom=new JSDOM(html,{url:'https://nabu.invalid/vocabulary-map/',pretendToBeVisual:true,
    virtualConsole:new VirtualConsole()});
  const {window}=dom, preserved=new Map(), requests=[],timers=[],frames=new Map();
  const raw=snapshot(), session={user:{id:owner},csrf:'fictional-integration-session'};
  const originalTimeout=globalThis.setTimeout;
  let storageReads=0, storageWrites=0, frameId=0;
  const install=(name,value)=>{preserved.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});};
  try{
    for(const name of ['window','document','navigator'])install(name,window[name]);
    install('localStorage',{getItem(){storageReads++;throw Error('Account storage read');},
      setItem(){storageWrites++;throw Error('Account storage write');}});
    install('matchMedia',()=>({matches:false}));
    install('ResizeObserver',class{observe(){}disconnect(){}});
    install('BroadcastChannel',class{postMessage(){}close(){}});
    install('requestAnimationFrame',fn=>{const id=++frameId;frames.set(id,fn);return id;});
    install('cancelAnimationFrame',id=>frames.delete(id));install('devicePixelRatio',1);
    install('setTimeout',(fn,delay,...args)=>{const id=originalTimeout(fn,delay,...args);timers.push(id);return id;});
    window.HTMLElement.prototype.scrollIntoView=function(){};
    window.HTMLCanvasElement.prototype.getContext=kind=>kind==='2d'?{
      setTransform(){},clearRect(){},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},
      arc(){},stroke(){},fill(){},setLineDash(){},closePath(){},
    }:null;
    install('Worker',class{postMessage(){}terminate(){}});
    install('fetch',async path=>{
      requests.push(path);
      if(path==='/api/session')return new Response(JSON.stringify(session));
      if(path==='/api/vocabulary-map')return new Response(JSON.stringify(raw));
      assert.fail(`Account mode requested an unexpected resource: ${path}`);
    });
    await import(new URL('../public/vocabulary-map/app.mjs',import.meta.url));
    for(let i=0;i<100&&!window.document.getElementById('accountStatus').textContent.startsWith('Connected');i++)await tick();
    const byId=id=>window.document.getElementById(id);
    assert.match(byId('accountStatus').textContent,/Connected to your Nabu library/);
    assert.equal(byId('totalVocabulary').textContent,String(LANGUAGES.length));
    assert.equal(byId('profileSelect').options.length,1);
    assert.equal(byId('profileSelect').disabled,true);
    assert.equal(byId('mobileProfileSelect').disabled,true);
    assert.equal(byId('mobileProfileSelect').options.length,1);
    assert.equal(byId('fileInput').disabled,true);
    assert.equal(byId('downloadExample').hidden,true);
    assert.equal(byId('importButton').getAttribute('aria-label'),'Refresh account vocabulary');
    assert.equal(byId('summaryAssessed').textContent,'0');
    assert.equal(byId('summaryIndependentCount').textContent,'0');
    assert.equal(byId('summaryUnassessedCount').textContent,String(LANGUAGES.length));
    assert.equal(byId('summaryDueCount').textContent,String(LANGUAGES.length));
    assert.match(byId('selectedContent').textContent,/Not yet assessed/);
    assert.match(byId('selectedContent').textContent,/Review due/);
    assert.doesNotMatch(byId('selectedContent').textContent,/Fictional learner example|Imported records/);
    assert.deepEqual(requests,['/api/session','/api/vocabulary-map','/api/session']);
    assert.equal(storageReads,0);assert.equal(storageWrites,0);
    byId('inspectWord').click();
    assert.equal(window.document.activeElement.id,'wordInspector');
    byId('listToggle').click();
    assert.equal(byId('wordListPanel').hidden,false);
    assert.equal(byId('wordListRows').querySelectorAll('.word-list-row').length,LANGUAGES.length);
    byId('listToggle').click();
    assert.equal(byId('wordListPanel').hidden,true);
    assert.match(byId('wordListRows').textContent,/PRIVATE_NODE_LABEL_0/);
    // This is intentionally synchronous. A hidden page cannot depend on RAF
    // to clear an inactive list or the newly added evidence inspector.
    window.dispatchEvent(new window.Event('pagehide'));
    assert.doesNotMatch(window.document.body.textContent,/PRIVATE_NODE_LABEL_/);
    assert.equal(byId('selectedContent').querySelector('.node-profile'),null);
    assert.equal(byId('wordListRows').textContent,'');
    assert.equal(byId('summaryAssessed').textContent,'0');
    assert.equal(byId('summaryDueCount').textContent,'0');
    assert.equal(byId('summaryUnassessedCount').textContent,'0');
    assert.equal(byId('exportButton').disabled,true);
    assert.equal(window.nabuGraphDiagnostics.visibleVocabulary,0);
    assert.equal(window.nabuGraphDiagnostics.learnerProfile,null);
    assert.equal(storageReads,0);assert.equal(storageWrites,0);
  }finally{
    for(const id of timers)clearTimeout(id);
    dom.window.close();
    for(const [name,descriptor] of preserved){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
    }
  }
});
