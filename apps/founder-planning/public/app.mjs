import {LANGUAGES, DEMO_MODEL, DEMO_NODES, DEMO_PROFILES, DEMO_TOPICS, profileEvents, loadDemoCatalog} from './demo-data.mjs';
import {parseVocabularyImport, projectVocabulary, VOCABULARY_LIMITS} from './graph-state.mjs';
import {createMapRenderer3D} from './map-renderer-3d.mjs';
import {projectLearnerProfiles} from './learner-profile.mjs';
import {enrichDemoProfile} from './demo-learner-profile.mjs';
import {renderLearnerPanel, learningBadge, matchesLearningFilter, learnerSummaryText, PROFILE_MODALITIES} from './learner-profile-view.mjs';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colors = ['#5c85b7','#bd8b49','#6caa98','#a686b8','#6babc2','#c87975','#849753','#ba9180','#729cc0','#958ab8','#7da383','#bd95b0'];
const languageMap = new Map(LANGUAGES.map((lang, i) => [lang.code, {...lang, color: colors[i]}]));
const languageCodes = LANGUAGES.map(l => l.code);
const graphCanvas = $('graph');
const accountMode = document.documentElement.dataset.nabuSource === 'account';
let createAccountMapClient, projectAccountVocabulary;
if(accountMode)({createAccountMapClient,projectAccountVocabulary}=await import('./account-client.mjs'));
if (!accountMode) {
  try { await loadDemoCatalog(); }
  catch (error) {
    $('loadingState').querySelector('strong').textContent='The vocabulary catalog could not load.';
    $('loadingState').querySelector('span').textContent='Reload this page to retry. No vocabulary has been changed.';
    $('loadingState').querySelector('.loader')?.remove();
    throw error;
  }
}
let accountClient = null, accountChannel = null;
const emptyAccount = () => ({id: 'account-pending', name: 'Nabu account', label: 'Nabu account',
  nodes: [], events: [], model: null, maxDay: 1, account: true,
  accountMetadata: {ownedNodeIds: [], missingSavedTimestampNodeIds: []}});
const STORAGE = 'nabu-vocabulary-map:v1';
let stored = {imports: [], extras: [], activeProfile: 'sample-maya'};
try {
  const raw = accountMode ? null : localStorage.getItem(STORAGE);
  if (raw && raw.length <= 20_000_000) {
    const value = JSON.parse(raw);
    if (value && Array.isArray(value.imports) && Array.isArray(value.extras)) stored = value;
  }
} catch { /* Browser-local storage is optional; the live status reports save errors. */ }

const profiles = accountMode ? [emptyAccount()] : DEMO_PROFILES.map(p => ({...p, nodes: DEMO_NODES, model: DEMO_MODEL, events: profileEvents(p.id), maxDay: 30, source: {kind: 'authored-catalog-trained-vectors'}})).map(enrichDemoProfile);
const goodImports = [];
for (const item of stored.imports.slice(0, 8)) {
  try {
    if (typeof item.id !== 'string' || !item.id.startsWith('local-') || profiles.some(p => p.id === item.id)) continue;
    const profile = parseVocabularyImport(item.text, {profileId: item.id, supportedLanguages: languageCodes});
    profiles.push(profile); goodImports.push(item);
  } catch { /* Invalid cached imports never become active data. */ }
}
stored.imports = goodImports;
stored.extras = stored.extras.filter(e => e && profiles.some(p => p.id === e.profileId)).slice(0, 5000);
let ignoredCachedAdditions = false;
for (const p of profiles) {
  try {
    // Validate the full bundle before its day values can reach timeline arithmetic.
    projectVocabulary({profileId:p.id, nodes:p.nodes,
      events:[...p.events,...stored.extras.filter(e=>e.profileId===p.id)], day:0});
  } catch {
    stored.extras = stored.extras.filter(e=>e.profileId!==p.id);
    ignoredCachedAdditions = true;
  }
}

const state = {
  profileId: profiles.some(p => p.id === stored.activeProfile) ? stored.activeProfile : profiles[0].id,
  day: 30, languages: new Set(languageCodes), selectedId: null, minCosine: 0.84,
  neighbors: 6, savedOnly: false, showNearby: false, allCatalog: false, listView: false, listPage: 0, query: '', geometry: null, layoutError: null,
  learningLens: 'overview', learningFilter: 'all', profileTab: 'evidence', profileModality: 'recognition',
  playing: false, timer: null, box: {x: 0, y: 0, width: 1200, height: 790},
};
let requestId = 0, worker = null, timeout = null, toastTimer, frame = null;
const geometryCache = new Map();
let currentLearningProjection = null, learnerProjectionCache = null;
let currentProjection = null, workerKey = null, neighborQuery = 0, pendingNeighborId = null;
const exactNeighborCache = new Map();
const profile = () => profiles.find(p => p.id === state.profileId);
const nodeMap = () => new Map(profile().nodes.map(n => [n.id, n]));
const modelIsDemo = p => /authored-demonstration|illustrative|semantic-features/i.test(p.model?.provenance || p.model?.id || '');
const color = code => languageMap.get(code)?.color || '#8a9bb0';
const languageName = code => languageMap.get(code)?.name || code;
const embeddingNote = node => node.embeddingUnavailableReason === 'embedding_input_token_limit'
  ? 'Awaiting embedding: exceeds the model token limit'
  : node.embeddingUnavailableReason === 'embedding_input_character_limit'
  ? 'Awaiting embedding: exceeds the model text limit' : 'Awaiting embedding';
const eventsFor = p => [...p.events, ...stored.extras.filter(e => e.profileId === p.id)];
const maxDay = p => Math.max(p.maxDay, ...stored.extras.filter(e => e.profileId === p.id).map(e => e.day));

function toast(message) {
  clearTimeout(toastTimer); $('toast').textContent = message; $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5500);
}
function persist() {
  if (accountMode) return false;
  stored.activeProfile = state.profileId;
  try { localStorage.setItem(STORAGE, JSON.stringify(stored)); return true; }
  catch { toast('Kept for this session. Browser storage is full or unavailable; export your vocabulary to keep a copy.'); return false; }
}
function projection(p = profile(), day = state.day) {
  if (p.account) return projectAccountVocabulary(p, day);
  return projectVocabulary({profileId: p.id, nodes: p.nodes, events: eventsFor(p), day});
}
function learnerProjection() {
  const p=profile(),now=Date.now(),key=`${p.id}:${state.day}:${maxDay(p)}:${stored.extras.length}:${Math.floor(now/60000)}`;
  if(learnerProjectionCache?.profile===p && learnerProjectionCache.key===key)return learnerProjectionCache.value;
  const value=projectLearnerProfiles({...p,events:eventsFor(p)},{day:state.day,currentDay:maxDay(p),now});
  learnerProjectionCache={profile:p,key,value};return value;
}
function learnerFor(id){return currentLearningProjection?.byNode.get(id);}
function setLearningFilter(value){
  state.learningFilter=value;$('learningFilter').value=value;state.listPage=0;render();
}
function renderLearningOverview(owned){
  const nodes=owned.filter(n=>state.languages.has(n.language)),records=nodes.map(n=>learnerFor(n.id));
  const assessed=records.filter(p=>learningBadge(p).hasEvidence).length;
  $('summaryAssessed').textContent=assessed.toLocaleString();
  $('summaryIndependentCount').textContent=records.filter(p=>matchesLearningFilter(p,'independent')).length.toLocaleString();
  $('summaryDueCount').textContent=records.filter(p=>matchesLearningFilter(p,'due')).length.toLocaleString();
  $('summaryUnassessedCount').textContent=(nodes.length-assessed).toLocaleString();
  $('learningAsOf').textContent=`${currentLearningProjection.asOf.label} · selected languages`;
  $('learningDataStatus').textContent=({fictional:'Fictional example records','imported-unverified':'Imported records · unverified','account-records':'Account records',unconnected:'Assessment not connected'})[currentLearningProjection.dataStatus];
  for(const button of document.querySelectorAll('.learning-summary [data-learning-filter]'))button.setAttribute('aria-pressed',String(button.dataset.learningFilter===state.learningFilter));
  const labels={overview:'Three equal segments: recognition, recall, production. Center color = language.',recognition:'Recognition: identifying meaning. The other two skill segments stay visible but quieter.',recall:'Recall: retrieving the answer without seeing it. Help used stays attached to each result.',production:'Production: using a word in a response. Unscored responses do not establish a result.',schedule:'Amber clock = a due review. Review timing does not measure how well a word is known.'};
  $('learningLensNote').textContent=labels[state.learningLens]+(currentLearningProjection.asOf.historical?' Evidence stops at this day; current review schedules are hidden.':'');
}
function queueRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = null; render(); });
}
function stopPlayback() {
  clearInterval(state.timer); state.timer = null; state.playing = false;
  $('playLabel').textContent = 'Play growth'; $('playButton').querySelector('.play-icon').textContent = '▶';
}
function setProfile(id) {
  stopPlayback(); state.profileId = id; state.day = maxDay(profile()); state.selectedId = null;
  learnerProjectionCache=null;currentLearningProjection=null;state.learningFilter='all';$('learningFilter').value='all';state.profileTab='evidence';
  state.query = ''; $('searchInput').value = ''; $('searchResults').hidden = true;
  mapRenderer.reset(); state.listPage = 0;
  persist(); refreshProfileControl(); loadGeometry();
}
function refreshProfileControl() {
  $('profileSelect').innerHTML = profiles.map(p => `<option value="${esc(p.id)}">${esc(p.label || p.name)}</option>`).join('');
  $('profileSelect').value = state.profileId;
  $('mobileProfileSelect').innerHTML=$('profileSelect').innerHTML;$('mobileProfileSelect').value=state.profileId;
  const p = profile(); $('avatar').textContent = (p.name || p.label || 'V').trim().slice(0,1).toUpperCase();
  $('profileNote').textContent = p.isDemo ? 'Fictional learner · demo' : 'Imported profile · local';
  $('sourceBadge').textContent = modelIsDemo(p) ? 'Illustrative vectors' : p.isDemo ? 'Trained multilingual vectors' : p.model ? 'Imported vectors' : 'Awaiting embeddings';
  $('catalogCount').textContent = p.nodes.length.toLocaleString();
  $('viewScope').hidden = !p.isDemo;
  $('viewScope').value = state.allCatalog ? 'catalog' : 'vocabulary';
  $('timelineNote').textContent = p.isDemo ? 'Replay an illustrative learning history.' : p.source?.kind === 'nabu-backup' ? 'Growth from your saved-card dates.' : 'Growth from the imported chronology.';
  $('dataExplanation').textContent = p.isDemo
    ? `${p.nodes.length.toLocaleString()} vocabulary entries across all 12 languages use trained multilingual E5 embeddings. Labels come from Nabu’s existing authored catalog and await linguistic review. The three learner histories and assessment examples are fictional simulations; saves and evidence remain separate for each profile.`
    : modelIsDemo(p)
    ? 'This view uses authored illustrative vectors, not pretrained embeddings. Sample histories are fictional; vocabulary labels reuse Nabu’s existing catalog and still need linguistic review.'
    : p.model ? `The vectors were supplied with model ${p.model.id}. Their cosine scores are computed exactly. Model quality, cross-language alignment and imported history have not been independently verified.`
    : 'This Nabu backup contains saved vocabulary but no embedding vectors. Dates describe saves. It does not establish first exposure or mastery, and no semantic distances have been invented.';
  if (accountMode) {
    $('profileNote').textContent = accountClient?.connected ? 'Signed-in Nabu account' : 'Account connection required';
    $('sourceBadge').textContent = p.model ? 'Local trained embeddings' : 'Awaiting embeddings';
    const undated = p.accountMetadata.missingSavedTimestampNodeIds.length;
    $('timelineNote').textContent = 'Growth from recorded saved-card dates; not first exposure or mastery.'
      + (undated ? ` ${undated} saved words have no date and appear only in the current snapshot.` : '');
    $('dataExplanation').textContent = p.model
      ? `Vectors are computed locally with ${p.model.id}. Saved history comes from this Nabu account. Similarity does not establish mastery; short labels can have several meanings.`
      : 'Saved vocabulary comes from this Nabu account. No embedding model is configured, so words remain awaiting embeddings. No semantic distances or encounters are invented.';
  }
}

function neighborsFor(id) { return exactNeighborCache.get(id) || state.geometry?.neighbors[id] || []; }
function ensureSelectedNeighbors() {
  if (!worker || !state.geometry || !state.selectedId || exactNeighborCache.has(state.selectedId)
      || pendingNeighborId === state.selectedId || !state.geometry.positions[state.selectedId]) return;
  pendingNeighborId=state.selectedId;
  worker.postMessage({type:'neighbors',requestId,queryId:++neighborQuery,nodeId:state.selectedId,limit:4999});
}
function initialSelection(p) {
  const full=projection(p,maxDay(p)),owned=new Set(full.ownedIds);
  return p.nodes.find(n=>owned.has(n.id)&&n.conceptId==='work.book')?.id || full.ownedIds[0] || p.nodes[0]?.id || null;
}
function loadGeometry() {
  const p=profile(),key=p.isDemo?'shared-demo-catalog':p.id;
  state.layoutError=null;
  if (workerKey===key && geometryCache.has(key) && worker) {
    state.geometry=geometryCache.get(key);$('loadingState').hidden=true;
    state.selectedId=initialSelection(p);render();return;
  }
  requestId++;worker?.terminate();worker=null;workerKey=key;clearTimeout(timeout);
  geometryCache.clear();exactNeighborCache.clear();pendingNeighborId=null;
  state.geometry=null;$('loadingState').hidden=false;render();
  const currentRequest=requestId;
  worker=new Worker(new URL('./layout-worker.mjs',import.meta.url),{type:'module'});
  timeout=setTimeout(()=>{
    if(requestId!==currentRequest)return;
    worker?.terminate();worker=null;$('loadingState').hidden=true;
    state.layoutError='The 3D calculation timed out. Your vocabulary is retained; refresh to retry.';
    toast(state.layoutError);render();
  },60000);
  worker.onmessage=({data})=>{
    if(data.requestId!==requestId)return;
    if(data.type==='neighbors'){
      if(data.queryId!==neighborQuery||data.nodeId!==state.selectedId)return;
      pendingNeighborId=null;
      if(!data.error){exactNeighborCache.set(data.nodeId,data.neighbors);if(exactNeighborCache.size>4)exactNeighborCache.delete(exactNeighborCache.keys().next().value);queueRender();}
      return;
    }
    clearTimeout(timeout);$('loadingState').hidden=true;
    if(data.error){state.layoutError=data.error.message;toast(state.layoutError);state.geometry=null;render();return;}
    const geometry={...data,displayPositions:data.positions};
    geometryCache.set(key,geometry);state.geometry=geometry;state.selectedId=initialSelection(p);render();
  };
  worker.onerror=()=>{
    if(currentRequest!==requestId)return;
    clearTimeout(timeout);worker?.terminate();worker=null;$('loadingState').hidden=true;
    state.layoutError='The 3D worker could not finish. Your vocabulary is retained.';toast(state.layoutError);render();
  };
  worker.postMessage({type:'layout',requestId:currentRequest,nodes:p.nodes.filter(n=>!n.archived),modelId:p.model?.id||null});
}

function filteredView() {
  const p = profile(), byId = nodeMap(), proj = currentProjection;
  const owned = new Set(proj.ownedIds), saved = new Set(proj.savedIds);
  const nodes = p.nodes.filter(n => (owned.has(n.id) || state.allCatalog && p.isDemo) && !n.archived && state.languages.has(n.language) && (!state.savedOnly || saved.has(n.id)) && matchesLearningFilter(learnerFor(n.id),state.learningFilter,state.learningLens));
  const catalogGhostIds = new Set(nodes.filter(n=>!owned.has(n.id)).map(n=>n.id));
  const visible = new Set(nodes.map(n => n.id));
  const ghosts = [];
  if (state.showNearby && !state.allCatalog && state.geometry && state.selectedId && byId.has(state.selectedId)
      && state.languages.has(byId.get(state.selectedId).language)) {
    if (!owned.has(state.selectedId) && matchesLearningFilter(learnerFor(state.selectedId),state.learningFilter,state.learningLens)) { ghosts.push(byId.get(state.selectedId)); visible.add(state.selectedId); }
    const candidates = neighborsFor(state.selectedId).filter(x => !owned.has(x.id) && state.languages.has(byId.get(x.id)?.language) && matchesLearningFilter(learnerFor(x.id),state.learningFilter,state.learningLens));
    const senseCount = new Map();
    for (const entry of candidates) {
      const n = byId.get(entry.id), sense = n.conceptId || n.id;
      if ((senseCount.get(sense)||0) >= 2) continue;
      senseCount.set(sense,(senseCount.get(sense)||0)+1); ghosts.push(n); visible.add(n.id);
      if (ghosts.length >= 10) break;
    }
  }
  return {nodes: [...nodes, ...ghosts], owned, saved, ghostIds: new Set([...catalogGhostIds,...ghosts.map(n => n.id)]), visible, byId};
}

function render() {
  const p = profile();
  try { currentProjection = projection(); }
  catch { stored.extras = stored.extras.filter(e => e.profileId !== p.id); state.day = p.maxDay; currentProjection = projection(); toast('Invalid local additions were ignored. The original profile is intact.'); }
  currentLearningProjection=learnerProjection();
  const ownedSet=new Set(currentProjection.ownedIds);
  const visibleOwned = p.nodes.filter(n => ownedSet.has(n.id) && !n.archived);
  $('totalVocabulary').textContent = visibleOwned.length.toLocaleString();
  $('totalLanguages').textContent = new Set(visibleOwned.map(n => n.language)).size;
  renderLanguages(visibleOwned);renderLearningOverview(visibleOwned);
  let view = filteredView();
  if (!state.selectedId || !view.byId.has(state.selectedId) || !view.visible.has(state.selectedId)) {
    state.selectedId = view.nodes.find(n=>n.vector)?.id || view.nodes[0]?.id || null;
    view = filteredView();
  }
  ensureSelectedNeighbors();renderMap(view);renderInspector(view);renderTimeline();renderSearch();renderWordList(view);
  if (accountMode && !accountClient?.connected) {
    $('loadingState').hidden = true; $('emptyState').hidden = false;
    $('emptyTitle').textContent = 'Connect your Nabu vocabulary';
    $('emptyMessage').textContent = $('accountStatus')?.textContent || 'Sign in to Nabu and refresh this map.';
    $('resetFilters').hidden = true;
  } else $('resetFilters').hidden = false;
}

function renderLanguages(owned) {
  const counts = new Map(); owned.forEach(n => counts.set(n.language,(counts.get(n.language)||0)+1));
  $('languageList').innerHTML = LANGUAGES.map(l => `<label class="language-row ${state.languages.has(l.code)?'selected':''}" style="--language-color:${color(l.code)}"><input type="checkbox" value="${esc(l.code)}" ${state.languages.has(l.code)?'checked':''} aria-label="${esc(l.name)}"><span class="language-name">${esc(l.name)}</span><span class="language-count">${counts.get(l.code)||0}</span></label>`).join('');
  $('languageTotal').textContent = `${state.languages.size} selected`;
  $('similarityValue').textContent = state.minCosine.toFixed(2);
}

const mapRenderer=createMapRenderer3D({canvas:graphCanvas,labels:$('spatialLabels'),onSelect:chooseNode,onHover:(node,point)=>{
  if(!node){$('hoverTip').hidden=true;return;}
  $('hoverTip').textContent='';
  const name=document.createElement('strong');name.textContent=node.label;
  const detail=document.createElement('small');detail.textContent=`${node.languageName} · ${learnerSummaryText(learnerFor(node.id),state.learningLens)}`;
  $('hoverTip').append(name,detail);
  const r=$('mapCard').getBoundingClientRect();
  $('hoverTip').style.left=`${Math.min(r.width-230,Math.max(10,point.x+13))}px`;
  $('hoverTip').style.top=`${Math.min(r.height-95,Math.max(55,point.y+12))}px`;
  $('hoverTip').hidden=false;
}});
function renderMap(view) {
  const geometry=state.geometry,positions=geometry?.positions||{};
  const mapped=view.nodes.filter(n=>positions[n.id]);
  const mappedSet=new Set(mapped.map(n=>n.id));
  const edges=new Map();
  for(const n of mapped){
    const list=(geometry.neighbors[n.id]||[]).filter(e=>mappedSet.has(e.id)&&e.similarity>=state.minCosine).slice(0,state.neighbors);
    for(const entry of list){const pair=[n.id,entry.id].sort(),key=pair.join('|');if(!edges.has(key))edges.set(key,{a:pair[0],b:pair[1],similarity:entry.similarity});}
  }
  const selectedList=neighborsFor(state.selectedId).filter(e=>mappedSet.has(e.id)&&e.similarity>=state.minCosine).slice(0,12);
  for(const e of selectedList){const pair=[state.selectedId,e.id].sort();edges.set(pair.join('|'),{a:pair[0],b:pair[1],similarity:e.similarity});}
  const selectedNeighbors=new Set(selectedList.map(e=>e.id));
  const shownEdges=[...edges.values()].sort((a,b)=>Number(b.a===state.selectedId||b.b===state.selectedId)-Number(a.a===state.selectedId||a.b===state.selectedId)||b.similarity-a.similarity).slice(0,12000);
  mapRenderer.setScene({nodes:mapped.map(n=>({...n,position:positions[n.id],color:color(n.language),languageName:languageName(n.language),
    ghost:view.ghostIds.has(n.id),saved:view.saved.has(n.id),learningBadge:learningBadge(learnerFor(n.id)),dimmed:!!state.query&&!matches(n,state.query)&&n.id!==state.selectedId})),
    edges:shownEdges,selectedId:state.selectedId,neighbors:selectedNeighbors,query:state.query,learningLens:state.learningLens});
  $('visibleCount').textContent=`${mapped.length.toLocaleString()} words`;
  $('edgeCount').textContent=`${shownEdges.length.toLocaleString()} candidate links`;
  $('edgeCount').title='Overview neighbors are approximate candidates with exact cosine scores. At most 12,000 strongest qualifying links are drawn.';
  $('emptyState').hidden=mapped.length>0||!$('loadingState').hidden;
  const waiting=view.nodes.filter(n=>!n.vector).length;
  $('emptyTitle').textContent=state.layoutError?'Map unavailable':'No words in this view';
  $('emptyMessage').textContent=state.layoutError||(waiting?`${waiting} saved words are awaiting embeddings. Their labels and recorded history are retained.`:state.languages.size===0?'Choose at least one language to reveal its vocabulary.':state.learningFilter!=='all'?'No words match this learning filter. Choose All words or another skill.':'Select another language or move forward on the timeline.');
  if(geometry){
    const ms=Number(geometry.stats?.elapsedMs||0);
    const mode=geometry.stats?.projectionMode==='pca-structure-preserving-fallback'?'The map uses a 3D PCA projection. Sparse refinement was rejected because it weakened measured neighbor structure.':'The map uses a regularized 3D approximation of cosine chord distance.';
    $('qualityText').textContent=`${geometry.mappedIds.length.toLocaleString()} nodes in three spatial dimensions. ${mode} Language sets color only. Nearest-word scores in the inspector are exhaustively compared with the selected vector. The overview uses approximate neighbor candidates and draws up to 12,000 strongest qualifying links; their displayed cosine scores are exact. Geometry calculated in ${(ms/1000).toFixed(2)} seconds. Small duplicate offsets keep coincident words selectable. This measures rendering and geometry, not linguistic accuracy.`;
  }
}
function renderWordList(view){
  $('wordListPanel').hidden=!state.listView;$('spatialLabels').inert=state.listView;graphCanvas.tabIndex=state.listView?-1:0;$('listToggle').setAttribute('aria-pressed',String(state.listView));
  $('listToggle').textContent=state.listView?'3D map':'Word list';if(!state.listView)return;
  const words=view.nodes.filter(n=>matches(n,state.query)).sort((a,b)=>a.label.localeCompare(b.label)||a.id.localeCompare(b.id));
  const pages=Math.max(1,Math.ceil(words.length/60));state.listPage=Math.min(state.listPage,pages-1);
  $('wordListCount').textContent=`${words.length.toLocaleString()} matching words · page ${state.listPage+1} of ${pages}`;
  $('wordListRows').innerHTML=words.slice(state.listPage*60,(state.listPage+1)*60).map(n=>`<button class="word-list-row ${n.id===state.selectedId?'selected':''}" data-select="${esc(n.id)}"><span class="color-dot" style="--language-color:${color(n.language)}"></span><strong dir="auto">${esc(n.label)}</strong><span>${esc(languageName(n.language))}</span><small>${esc(n.gloss||n.sense||'')}</small><span class="list-evidence" aria-label="${esc(learnerSummaryText(learnerFor(n.id),state.learningLens))}">${PROFILE_MODALITIES.map(key=>`<span class="list-state-chip is-${esc(learnerFor(n.id)?.modalities[key]?.state||'unassessed')}"><i aria-hidden="true"></i>${esc(key.slice(0,1).toUpperCase()+key.slice(1))}: ${esc(({independent:'unaided',assisted:'with help',attempted:'checked',unassessed:'unassessed'})[learnerFor(n.id)?.modalities[key]?.state||'unassessed'])}</span>`).join('')}${learnerFor(n.id)?.schedule.status==='due'?'<span> · Review due</span>':''}</span></button>`).join('')||'<p>No matching words. Try another search or language.</p>';
  $('listPrevious').disabled=state.listPage===0;$('listNext').disabled=state.listPage>=pages-1;
}

function renderInspector(view) {
  const p=profile(),n=view.byId.get(state.selectedId),proj=currentProjection;
  if(!n){$('selectedContent').innerHTML='<div class="inspector-empty">Choose a word to explore its learning profile and closest connections.</div>';$('selectedStatus').textContent='Select a word';$('unmappedBox').hidden=true;return;}
  const owned=view.owned.has(n.id),saved=view.saved.has(n.id)||(p.account&&p.accountMetadata.ownedNodeIds.includes(n.id)),encounters=proj.encounterCounts[n.id]||0;
  $('selectedStatus').textContent=saved?'Saved':owned?'Encountered':'Nearby';
  const all=exactNeighborCache.get(n.id)||[];
  const closest=all.filter(e=>view.owned.has(e.id)&&state.languages.has(view.byId.get(e.id)?.language)&&!view.byId.get(e.id)?.archived).slice(0,7);
  const suggestionSenses=new Set();
  const suggestions=all.filter(e=>!view.owned.has(e.id)&&state.languages.has(view.byId.get(e.id)?.language)).filter(e=>{const other=view.byId.get(e.id),key=other.conceptId||other.id;if(suggestionSenses.has(key))return false;suggestionSenses.add(key);return true;}).slice(0,3);
  const day=proj.firstSeenDay[n.id],lp=learnerFor(n.id),learnerName=p.name||p.label||'This learner';
  const header=`<section class="selected-word"><div class="word-language"><span class="color-dot" style="--language-color:${color(n.language)}"></span>${esc(languageName(n.language))}${n.topicLabel?' · '+esc(n.topicLabel):''}</div><h2 dir="${n.language==='ar'?'rtl':'auto'}">${esc(n.label)}</h2><p class="gloss" dir="auto">${esc(n.gloss||n.sense||'Vocabulary item')}</p>${n.sense&&n.sense!==n.gloss?`<p class="sense" dir="auto">${esc(n.sense)}</p>`:''}${n.context?`<details class="profile-details"><summary>Saved context</summary><p dir="auto">${esc(n.context)}</p></details>`:''}<div class="word-meta">${day?`<span>Added day ${day}</span>`:p.account&&saved?'<span>Saved; date unavailable</span>':'<span>Not in this vocabulary</span>'}${encounters?`<span>${encounters} encounter${encounters===1?'':'s'}</span>`:''}${n.vector?'':`<span>${esc(embeddingNote(n))}</span>`}</div><button class="save-word ${saved?'saved':''}" data-save="${esc(n.id)}" ${saved?'disabled':''}>${saved?'Saved to this vocabulary':'Save word'}</button></section>`;
  const connections=`<section class="neighbors-section"><div class="section-label"><span>Closest in vocabulary</span><span class="sub-label">COSINE</span></div><p class="history-explainer">Semantic closeness connects meanings. Learning evidence stays with the exact word and task.</p>${closest.length?closest.map(e=>neighborRow(view.byId.get(e.id),e.similarity)).join(''):`<p class="inspector-empty">${n.vector?(pendingNeighborId===n.id?'Comparing this word with the full catalog…':'No other visible vocabulary yet.'):'This word needs an embedding before similarities can be computed.'}</p>`}</section>${suggestions.length?`<section class="suggestions-section"><div class="section-label"><span>Grow from here</span><span class="sub-label">NEARBY WORDS</span></div>${suggestions.map(e=>{const other=view.byId.get(e.id);return `<div class="suggestion-row"><button data-select="${esc(other.id)}"><span dir="auto">${esc(other.label)}</span><small>${esc(languageName(other.language))} · ${e.similarity.toFixed(3)}</small></button><button class="add-button" data-save="${esc(other.id)}" aria-label="Save ${esc(other.label)}">+</button></div>`;}).join('')}</section>`:''}`;
  const focused=document.activeElement,focusTab=focused?.dataset?.profileTab,focusMode=focused?.dataset?.profileModality;
  $('selectedContent').innerHTML=header+renderLearnerPanel(lp,{tab:state.profileTab,modality:state.profileModality,learnerName})+(state.profileTab==='connections'?connections:'');
  if(focusTab)$('selectedContent').querySelector(`[data-profile-tab="${focusTab}"]`)?.focus({preventScroll:true});
  if(focusMode)$('selectedContent').querySelector(`[data-profile-modality="${focusMode}"]`)?.focus({preventScroll:true});
  const unmapped=p.nodes.filter(node=>view.owned.has(node.id)&&!node.vector&&!node.archived);
  $('unmappedBox').hidden=unmapped.length===0;
  $('unmappedBox').innerHTML=unmapped.length?`<strong>${unmapped.length} words awaiting embeddings</strong>${unmapped.slice(0,8).map(node=>`<button data-select="${esc(node.id)}">${esc(node.label)} · ${esc(languageName(node.language))}</button>`).join('')}`:'';
}
function neighborRow(node,similarity){return `<button class="neighbor-row" data-select="${esc(node.id)}" aria-label="${esc(node.label)}, ${esc(languageName(node.language))}, cosine ${similarity.toFixed(3)}"><span class="color-dot" style="--language-color:${color(node.language)}"></span><span class="neighbor-word"><strong dir="auto">${esc(node.label)}</strong><small>${esc(languageName(node.language))} · ${esc(node.gloss||'')}</small></span><span class="similarity-number">${similarity.toFixed(3)}<span class="similarity-bar"><i style="width:${Math.max(0,similarity)*100}%"></i></span></span></button>`;}

function renderTimeline(){
  const p=profile(),end=maxDay(p);$('dayInput').max=end;$('dayInput').value=state.day;
  $('dayLabel').textContent=`Day ${state.day}`;$('timelineEnd').textContent=`Day ${end}`;
  const events=eventsFor(p),first=new Map();
  for(const e of events){if(!first.has(e.nodeId)||e.day<first.get(e.nodeId))first.set(e.nodeId,e.day);}
  $('newWordCount').textContent='+'+[...first.values()].filter(d=>d===state.day).length;
  const bins=Math.min(40,end),heights=[];
  for(let i=0;i<bins;i++){const d=Math.ceil((i+1)*end/bins);const count=[...first.values()].filter(x=>x<=d).length;heights.push({d,count});}
  const max=Math.max(1,...heights.map(x=>x.count));
  $('growthBars').innerHTML=heights.map(x=>`<span class="${x.d>state.day?'future':''}" style="height:${Math.max(2,26*x.count/max)}px"></span>`).join('');
}
function matches(node,query){const value=query.trim().toLocaleLowerCase();return !value||[node.label,node.gloss,node.sense,node.languageName,languageName(node.language)].some(x=>String(x||'').toLocaleLowerCase().includes(value));}
function renderSearch(){
  const q=state.query.trim();$('searchResults').hidden=!q;if(!q)return;
  const owned=new Set(currentProjection.ownedIds);
  const found=profile().nodes.filter(n=>!n.archived&&matches(n,q)).sort((a,b)=>Number(owned.has(b.id))-Number(owned.has(a.id))).slice(0,8);
  $('searchResults').innerHTML=found.length?found.map(n=>`<button class="search-result" data-select="${esc(n.id)}"><span><b dir="auto">${esc(n.label)}</b><small>${esc(languageName(n.language))} · ${esc(n.gloss||'')}</small></span><small>${owned.has(n.id)?'In vocabulary':'Nearby'}</small></button>`).join(''):'<div class="inspector-empty">No matching word in this catalog.</div>';
}
function chooseNode(id){
  const node=nodeMap().get(id);if(!node)return;
  state.selectedId=id;state.languages.add(node.language);
  if(!matchesLearningFilter(learnerFor(id),state.learningFilter,state.learningLens)){state.learningFilter='all';$('learningFilter').value='all';}
  const future=projection(profile(),maxDay(profile()));
  if(future.firstSeenDay[id]>state.day){stopPlayback();state.day=future.firstSeenDay[id];}
  if(!currentProjection.ownedIds.includes(id)){state.showNearby=true;$('nearbyToggle').checked=true;}
  state.query='';$('searchInput').value='';$('searchResults').hidden=true;
  render();
}
function saveWord(id){
  if(accountMode){toast('This word is already in your Nabu library. Save new words through Nabu; this view refreshes from that library.');return;}
  const p=profile(),node=p.nodes.find(n=>n.id===id);if(!node)return;
  const full=projection(p,maxDay(p));if(full.savedIds.includes(id)){toast('Already saved in this vocabulary.');return;}
  const day=Math.max(p.maxDay+1,maxDay(p));
  const addition={id:`local-save-${crypto.randomUUID()}`,profileId:p.id,nodeId:id,day,type:'saved',at:Date.now(),provenance:'explicit-browser-save',simulation:!!p.isDemo,masteryUpdated:false,automaticEvidenceTransfer:false};
  try{projectVocabulary({profileId:p.id,nodes:p.nodes,events:[...eventsFor(p),addition],day});}
  catch{toast('This local history has reached the map’s limit. Export it before starting a new profile.');return;}
  stored.extras.push(addition);
  stopPlayback();state.day=day;state.selectedId=id;state.languages.add(node.language);
  if(!matchesLearningFilter(learnerFor(id),state.learningFilter,state.learningLens)){state.learningFilter='all';$('learningFilter').value='all';}
  if(persist())toast(`Saved ${node.label} to ${p.name||p.label}.`);
  render();
}

$('profileSelect').addEventListener('change',e=>setProfile(e.target.value));
$('mobileProfileSelect').addEventListener('change',e=>setProfile(e.target.value));
$('languageList').addEventListener('change',e=>{if(e.target.type!=='checkbox')return;if(e.target.checked)state.languages.add(e.target.value);else state.languages.delete(e.target.value);render();});
$('allLanguages').onclick=()=>{state.languages=new Set(languageCodes);render();};
$('clearLanguages').onclick=()=>{state.languages.clear();render();};
$('resetFilters').onclick=()=>{state.languages=new Set(languageCodes);state.savedOnly=false;$('savedOnly').checked=false;state.learningFilter='all';$('learningFilter').value='all';state.day=maxDay(profile());render();};
$('learningLens').onchange=e=>{state.learningLens=e.target.value;if(PROFILE_MODALITIES.includes(state.learningLens))state.profileModality=state.learningLens;state.listPage=0;render();};
$('learningFilter').onchange=e=>setLearningFilter(e.target.value);
$('inspectWord').onclick=()=>{$('wordInspector').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});$('wordInspector').focus({preventScroll:true});};
$('similarityInput').oninput=e=>{state.minCosine=Number(e.target.value);queueRender();};
$('neighborCount').onchange=e=>{state.neighbors=Number(e.target.value);render();};
$('savedOnly').onchange=e=>{state.savedOnly=e.target.checked;render();};
$('nearbyToggle').onchange=e=>{state.showNearby=e.target.checked;render();};
$('searchInput').oninput=e=>{state.query=e.target.value;state.listPage=0;queueRender();};
$('dayInput').oninput=e=>{stopPlayback();state.day=Number(e.target.value);queueRender();};
$('playButton').onclick=()=>{
  if(state.playing){stopPlayback();return;}
  const end=maxDay(profile());if(state.day>=end)state.day=0;
  state.playing=true;$('playLabel').textContent='Pause';$('playButton').querySelector('.play-icon').textContent='Ⅱ';
  state.timer=setInterval(()=>{state.day=Math.min(end,state.day+Math.max(1,Math.floor(end/45)));render();if(state.day>=end)stopPlayback();},450);render();
};
$('zoomIn').onclick=()=>mapRenderer.zoom(1.3);$('zoomOut').onclick=()=>mapRenderer.zoom(1/1.3);$('fitView').onclick=()=>mapRenderer.reset();
$('rotateToggle').onclick=()=>{const on=mapRenderer.setSpinning($('rotateToggle').getAttribute('aria-pressed')!=='true');$('rotateToggle').setAttribute('aria-pressed',String(on));$('rotateToggle').textContent=on?'Pause rotation':'Rotate slowly';};
$('focusWord').onclick=()=>mapRenderer.focus(state.selectedId);
$('viewScope').onchange=e=>{state.allCatalog=e.target.value==='catalog';state.listPage=0;render();};
$('listToggle').onclick=()=>{state.listView=!state.listView;render();};
$('listPrevious').onclick=()=>{state.listPage=Math.max(0,state.listPage-1);render();};
$('listNext').onclick=()=>{state.listPage++;render();};
document.addEventListener('click',event=>{
  const filter=event.target.closest('[data-learning-filter]');if(filter){state.learningLens='overview';$('learningLens').value='overview';setLearningFilter(filter.dataset.learningFilter);return;}
  const tab=event.target.closest('[data-profile-tab]');if(tab){state.profileTab=tab.dataset.profileTab;renderInspector(filteredView());return;}
  const modality=event.target.closest('[data-profile-modality]');if(modality){state.profileModality=modality.dataset.profileModality;renderInspector(filteredView());return;}
  if(event.target.closest('[data-next-profile]')){
    const visible=filteredView().nodes.filter(n=>currentProjection.ownedIds.includes(n.id));
    const queue=visible.filter(n=>learnerFor(n.id)?.attention || learningBadge(learnerFor(n.id)).hasEvidence);
    const candidates=queue.length?queue:visible,index=candidates.findIndex(n=>n.id===state.selectedId);
    const next=candidates[(index+1)%candidates.length];if(next){chooseNode(next.id);mapRenderer.focus(next.id);}return;
  }
  const save=event.target.closest('[data-save]');if(save&&!save.disabled)saveWord(save.dataset.save);const select=event.target.closest('[data-select]');if(select)chooseNode(select.dataset.select);});
document.addEventListener('keydown',event=>{if(event.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){event.preventDefault();$('searchInput').focus();}if(event.key==='Escape'){$('searchResults').hidden=true;$('hoverTip').hidden=true;}});
const showAbout=()=>$('aboutDialog').showModal();$('aboutButton').onclick=showAbout;$('mobileAbout').onclick=showAbout;$('closeAbout').onclick=()=>$('aboutDialog').close();
$('aboutDialog').addEventListener('click',e=>{if(e.target===$('aboutDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});

function download(name,data){const blob=new Blob([JSON.stringify(data)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('exportButton').onclick=async()=>{
  if(accountMode){
    try{download('nabu-account-vocabulary.json',await accountClient.exportSnapshot());toast('Account vocabulary exported with saved dates and embedding provenance.');}
    catch(error){toast(error.message);}
    return;
  }
  const p=profile(),proj=projection(p,maxDay(p)),owned=new Set(proj.ownedIds);
  const nodes=p.nodes.filter(n=>owned.has(n.id)).map(n=>({...n,firstSeenDay:proj.firstSeenDay[n.id]}));
  const embeddingModel=p.model?{...p.model,id:p.model.id,dimension:p.model.dimension||p.model.dimensions,provenance:p.model.provenance||(p.isDemo?'pinned-local-trained-multilingual-e5':'user-supplied')}:null;
  download('nabu-vocabulary-'+p.id+'.json',{schemaVersion:1,profile:{id:p.id,name:p.name||p.label,scope:'browser-local',isDemo:p.isDemo},embeddingModel,nodes,events:eventsFor(p),...(p.learnerEvidence?{learnerEvidence:{...p.learnerEvidence,records:p.learnerEvidence.records.filter(e=>owned.has(e.nodeId))}}:{}),masteryUpdated:false,automaticEvidenceTransfer:false});
  toast('Vocabulary exported with its vector provenance.');
};
$('downloadExample').onclick=()=>{const subset=DEMO_NODES.filter(n=>['en','ar','zh-CN'].includes(n.language)&&['work.book','actions.read','food.water'].includes(n.conceptId));download('nabu-vocabulary-embedding-example.json',{schemaVersion:1,profile:{id:'nabu-trained-example-v1',name:'Trained embedding example · fictional history'},embeddingModel:{id:DEMO_MODEL.id,dimension:DEMO_MODEL.dimension||DEMO_MODEL.dimensions,provenance:DEMO_MODEL.provenance},nodes:subset.map(n=>({...n})),events:subset.map((n,i)=>({id:`example:${n.id}`,profileId:'nabu-trained-example-v1',nodeId:n.id,day:Math.floor(i/3)+1,type:'encounter',simulation:true,provenance:'authored-example-history',masteryUpdated:false,automaticEvidenceTransfer:false}))});};
$('importButton').onclick=()=>$('fileInput').click();
$('fileInput').onchange=async event=>{
  if(accountMode)return;
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  if(file.size>VOCABULARY_LIMITS.maxBytes){toast('Choose a JSON file smaller than 64 MiB.');return;}
  try{
    if(stored.imports.length>=8)throw new Error('This preview supports eight imported local profiles. Export existing profiles before starting a fresh browser workspace.');
    const text=await file.text(),id='local-'+crypto.randomUUID();
    const imported=parseVocabularyImport(text,{profileId:id,supportedLanguages:languageCodes,maxNodes:VOCABULARY_LIMITS.maxNodes});
    profiles.push(imported);stored.imports.push({id,text});setProfile(id);
    toast(`${imported.nodes.length} words imported${imported.model?' with supplied vectors.':'; waiting for embeddings.'}`);
  }catch(error){toast(error.message||'The vocabulary file could not be imported.');}
};

if(matchMedia('(max-width:680px)').matches)$('languageDetails').open=false;
new ResizeObserver(()=>queueRender()).observe($('mapCard'));
if(accountMode){
  $('profileSelect').disabled=true;$('mobileProfileSelect').disabled=true;
  $('importButton').querySelector('span').textContent='Refresh vocabulary';
  $('importButton').setAttribute('aria-label','Refresh account vocabulary');
  $('downloadExample').hidden=true;
  $('fileInput').disabled=true;
  const clearAccount = message => {
    stopPlayback(); requestId++; worker?.terminate(); worker=null; clearTimeout(timeout);
    geometryCache.clear();exactNeighborCache.clear();learnerProjectionCache=null;currentLearningProjection=null;pendingNeighborId=null;workerKey=null; profiles.splice(0,profiles.length,emptyAccount());
    stored={imports:[],extras:[],activeProfile:'account-pending'};
    state.profileId='account-pending';state.day=1;state.geometry=null;state.layoutError=null;
    state.selectedId=null;state.query='';state.showNearby=false;state.savedOnly=false;state.learningFilter='all';state.profileTab='evidence';$('learningFilter').value='all';
    state.languages=new Set(languageCodes);state.allCatalog=false;state.listPage=0;mapRenderer.setSpinning(false);mapRenderer.reset();
    $('rotateToggle').setAttribute('aria-pressed','false');$('rotateToggle').textContent='Rotate slowly';
    $('searchInput').value='';$('searchResults').replaceChildren();$('searchResults').hidden=true;
    $('hoverTip').textContent='';$('hoverTip').hidden=true;$('toast').textContent='';$('toast').hidden=true;
    $('unmappedBox').replaceChildren();$('unmappedBox').hidden=true;
    // Closed list views still contain prior account text. Clear before any RAF.
    $('wordListRows').replaceChildren();$('wordListCount').textContent='';
    $('nearbyToggle').checked=false;$('savedOnly').checked=false;
    $('exportButton').disabled=true;$('playButton').disabled=true;
    $('accountStatus').textContent=message;refreshProfileControl();render();
  };
  accountClient=createAccountMapClient({onClear:clearAccount,onSnapshot:({profile:p})=>{
    profiles.splice(0,profiles.length,p);state.profileId=p.id;state.day=maxDay(p);
    const mapped=p.nodes.filter(node=>node.vector).length,awaiting=p.nodes.length-mapped;
    $('accountStatus').textContent=`Connected to your Nabu library. ${p.nodes.length} saved cards; ${mapped} mapped${awaiting?`; ${awaiting} awaiting embeddings`:''}.`;
    $('exportButton').disabled=false;$('playButton').disabled=p.events.length===0;
    refreshProfileControl();loadGeometry();
  }});
  const refreshAccount=()=>accountClient.refresh().catch(()=>{});
  $('importButton').onclick=refreshAccount;
  window.addEventListener('nabu-account-change',()=>{accountClient.clear('Your Nabu account changed. Checking the connection…');refreshAccount();});
  try{accountChannel=new BroadcastChannel('nabu-words-changed');accountChannel.onmessage=event=>{
    if(event.data?.accountChanged||event.data?.changed){accountClient.clear('Your Nabu session or vocabulary changed. Refreshing…');if(!document.hidden)refreshAccount();}
  };}catch{}
  window.addEventListener('focus',refreshAccount);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)accountClient.clear('Refresh your Nabu connection.');else refreshAccount();
  });
  window.addEventListener('pagehide',()=>accountClient.clear('Refresh your Nabu connection.'));
  window.addEventListener('pageshow',event=>{if(event.persisted)refreshAccount();});
  refreshAccount();
}else{refreshProfileControl();state.day=maxDay(profile());loadGeometry();}
$('learningFilter').value=state.learningFilter;$('learningLens').value=state.learningLens;
if (ignoredCachedAdditions) toast('Invalid local additions were ignored. The original profiles are intact.');

// Read-only diagnostics for verification; no user text or vectors are exposed.
Object.defineProperty(window,'nabuGraphDiagnostics',{get:()=>({profileId:state.profileId,day:state.day,
  visibleVocabulary:currentProjection?.ownedIds.length||0,languageCount:Number($('totalLanguages').textContent),
  selectedId:state.selectedId,modelId:profile().model?.id||null,illustrativeVectors:modelIsDemo(profile()),
  quality:state.geometry?.quality||null,mappedCount:state.geometry?.mappedIds.length||0,
  unmappedCount:state.geometry?.unmappedIds.length||0,playing:state.playing,catalogCount:profile().nodes.length,
  dimensions:state.geometry?.dimensions||0,layoutStats:state.geometry?.stats||null,selectedPosition:state.geometry?.positions[state.selectedId]||null,
  learningLens:state.learningLens,learningFilter:state.learningFilter,learnerProfile:learnerFor(state.selectedId)?{dataStatus:learnerFor(state.selectedId).dataStatus,badge:learningBadge(learnerFor(state.selectedId)),historyCount:learnerFor(state.selectedId).historyTotal,scheduleStatus:learnerFor(state.selectedId).schedule.status}:null,
  exactNeighborCount:exactNeighborCache.get(state.selectedId)?.length||0,rendering:mapRenderer.diagnostics()}),configurable:false});
