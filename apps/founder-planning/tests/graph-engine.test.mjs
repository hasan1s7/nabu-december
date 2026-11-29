import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_LANGUAGES, normalizeVector, cosineSimilarity, cosineToChord,
  validateGraphPayload, buildSimilarityGraph, layoutGraph,
} from '../public/graph-engine.mjs';

const modelId = 'test-authored-space-v1';
const node = (id, vector, language = 'en') => ({id, label: id, language, vector, modelId});
const almost = (a, b, tolerance = 1e-10) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
const code = expected => error => error.code === expected;

test('cosine uses normalized direction and handles extreme finite magnitudes', () => {
  almost(cosineSimilarity([1,0], [5,0]), 1);
  almost(cosineSimilarity([1,0], [0,1]), 0);
  almost(cosineSimilarity([1,0], [-1,0]), -1);
  almost(cosineSimilarity([3,4], [4,3]), 24 / 25);
  almost(cosineSimilarity([1e300, 1e300], [1,1]), 1);
  almost(cosineSimilarity([1e-300, 0], [1,0]), 1);
  almost(cosineToChord(1), 0);
  almost(cosineToChord(0), Math.sqrt(2));
  almost(cosineToChord(-1), 2);
  assert.deepEqual(normalizeVector(new Float32Array([3,4])), [.6,.8]);
});

test('zero, nonfinite, sparse, empty and mismatched embeddings reject explicitly', () => {
  assert.throws(() => normalizeVector([0,0]), code('ZERO_VECTOR'));
  for (const vector of [[], [NaN], [Infinity], ['1'], new Array(2)]) assert.throws(() => normalizeVector(vector), code('INVALID_VECTOR'));
  assert.throws(() => cosineSimilarity([1], [1,0]), code('DIMENSION_MISMATCH'));
  assert.throws(() => cosineToChord(1.1), code('INVALID_SIMILARITY'));
  assert.throws(() => buildSimilarityGraph([node('a',[1,0]),node('b',[1,0,0])]), code('DIMENSION_MISMATCH'));
  assert.throws(() => buildSimilarityGraph([node('a',[1,0]), {...node('b',[1,0]),modelId:'different-space'}]), code('MODEL_MISMATCH'));
  assert.throws(() => buildSimilarityGraph([{id:'a',vector:[1,0]}]), code('MISSING_MODEL_ID'));
});

test('missing embeddings stay unmapped instead of receiving inferred vectors or edges', () => {
  const graph = buildSimilarityGraph([node('a',[1,0]),node('pending',null)]);
  assert.equal(graph.nodes.length,1);
  assert.equal(graph.unmapped.length,1);
  assert.equal(graph.unmapped[0].reason,'embedding-missing');
  assert.deepEqual(graph.edges,[]);
  assert.deepEqual(graph.neighbors.a,[]);
});

test('both model aliases are checked against each other and the common space', () => {
  const contradictory = {...node('a', [1, 0]), embeddingModelId: modelId, modelId: 'foreign-space'};
  assert.throws(() => buildSimilarityGraph([contradictory], {modelId}), code('MODEL_MISMATCH'));
  assert.throws(() => layoutGraph([contradictory]), code('MODEL_MISMATCH'));
  assert.throws(() => validateGraphPayload({schemaVersion: 1,
    embeddingModel: {id: modelId, dimension: 2}, nodes: [contradictory]}), code('MODEL_MISMATCH'));
  const hiddenOnMissing = {...contradictory, vector: null};
  assert.throws(() => buildSimilarityGraph([hiddenOnMissing], {modelId}), code('MODEL_MISMATCH'));
  const matching = {...node('a', [1, 0]), embeddingModelId: modelId};
  const graph = buildSimilarityGraph([matching], {modelId});
  assert.equal(graph.nodes[0].modelId, modelId);
  assert.equal(graph.nodes[0].embeddingModelId, modelId);
});

test('import validation enforces one model, declared dimensions, language and unique identities', () => {
  const payload = {schemaVersion:1,embeddingModel:{id:modelId,dimension:2},nodes:[node('a',[1,0]),node('pending',null,'ar')]};
  const valid = validateGraphPayload(payload);
  assert.equal(valid.mappedCount,1); assert.equal(valid.unmappedCount,1);
  assert.throws(() => validateGraphPayload({...payload,embeddingModel:{id:modelId,dimension:3}}), code('DIMENSION_MISMATCH'));
  assert.throws(() => validateGraphPayload({...payload,nodes:[node('a',[1,0],'xx')]}), code('UNSUPPORTED_LANGUAGE'));
  assert.throws(() => validateGraphPayload({...payload,nodes:[node('a',[1,0]),node('a',[0,1])]}), code('DUPLICATE_NODE_ID'));
  assert.throws(() => validateGraphPayload({...payload,nodes:[{...node('a',[1,0]),addedAt:NaN}]}), code('INVALID_TIMESTAMP'));
});

test('all twelve registered languages participate in one shared cosine space', () => {
  assert.equal(SUPPORTED_LANGUAGES.length,12);
  const input = SUPPORTED_LANGUAGES.flatMap(language => [node(`${language}:water`,[1,0],language),node(`${language}:book`,[0,1],language)]);
  const graph = buildSimilarityGraph(input,{minSimilarity:.9,maxNeighbors:1000});
  assert.equal(graph.nodes.length,24);
  assert.equal(graph.edges.length,12*11);
  for (const edge of graph.edges) { almost(edge.similarity,1); assert.equal(edge.source.split(':')[1],edge.target.split(':')[1]); }
  for (const language of SUPPORTED_LANGUAGES) assert.equal(graph.neighbors[`${language}:water`].length,23);
});

test('edge threshold and k are exact while the neighbor list remains complete and sorted', () => {
  const input = [node('a',[1,0]),node('b',[.9,.1]),node('c',[0,1]),node('__proto__',[-1,0])];
  const graph = buildSimilarityGraph(input,{minSimilarity:.9,maxNeighbors:1});
  assert.equal(graph.edges.length,1); assert.equal(graph.edges[0].source,'a'); assert.equal(graph.edges[0].target,'b');
  assert.equal(graph.neighbors.a.length,3); assert.equal(graph.neighbors.a[0].id,'b');
  assert.equal(graph.neighbors.__proto__.length,3);
  for (const values of Object.values(graph.neighbors)) for (let i=1;i<values.length;i++) assert.ok(values[i-1].similarity>=values[i].similarity);
  const full=buildSimilarityGraph(input,{minSimilarity:-1,maxNeighbors:1000});
  assert.equal(full.edges.length,6); assert.equal(full.maxNeighbors,3);
  assert.equal(buildSimilarityGraph(input,{maxNeighbors:0}).edges.length,0);
});

test('a genuinely two-dimensional embedding recovers chord geometry with negligible stress', () => {
  const nodes=Array.from({length:28},(_,i)=>node(`ring-${String(i).padStart(2,'0')}`,[Math.cos(i*2*Math.PI/28),Math.sin(i*2*Math.PI/28)]));
  const graph=buildSimilarityGraph(nodes);
  const layout=layoutGraph(graph.nodes,graph.edges,{collisionRadius:0,iterations:70});
  assert.ok(layout.quality.weightedNormalizedStress<.0001,JSON.stringify(layout.quality));
  assert.ok(layout.quality.chordDistanceCorrelation>.9999);
  assert.ok(layout.quality.cosineDistanceCorrelation<-.95);
});

test('high-cosine multilingual neighborhoods remain much closer than unrelated words', () => {
  const nodes=[];
  for(let group=0;group<8;group++) for(let language=0;language<12;language++) {
    const vector=Array(20).fill(0); vector[group]=1; vector[8+language]=.025;
    nodes.push(node(`cluster-${group}-${language}`,vector,SUPPORTED_LANGUAGES[language]));
  }
  const graph=buildSimilarityGraph(nodes,{minSimilarity:.85,maxNeighbors:6});
  const layout=layoutGraph(graph.nodes,graph.edges,{width:1200,height:850,collisionRadius:1});
  assert.ok(layout.quality.nearPairCount>500);
  assert.ok(layout.quality.farPairCount>3000);
  assert.ok(layout.quality.nearFarDistanceRatio<.12,JSON.stringify(layout.quality));
  for(const point of Object.values(layout.positions)) assert.ok(Number.isFinite(point.x)&&Number.isFinite(point.y));
});

test('layout is deterministic under input reorder and independent of displayed edge threshold', () => {
  const nodes=Array.from({length:18},(_,i)=>node(`item-${i}`,[Math.cos(i),Math.sin(i),.25*Math.cos(i/2)]));
  const first=buildSimilarityGraph(nodes,{minSimilarity:.8,maxNeighbors:2});
  const second=buildSimilarityGraph([...nodes].reverse(),{minSimilarity:-1,maxNeighbors:1000});
  const a=layoutGraph(first.nodes,first.edges,{collisionRadius:0});
  const b=layoutGraph(second.nodes,second.edges,{collisionRadius:0});
  assert.deepEqual(a.positions,b.positions);
  assert.deepEqual(a.quality,b.quality);
});

test('duplicate translations can co-locate exactly or receive only explicitly requested pixel separation', () => {
  const nodes=[node('english',[1,0]),node('arabic',[1,0],'ar'),node('unrelated',[0,1])];
  const graph=buildSimilarityGraph(nodes,{minSimilarity:0,maxNeighbors:100});
  const exact=layoutGraph(graph.nodes,graph.edges,{collisionRadius:0,iterations:100});
  const dist=positions=>Math.hypot(positions.english.x-positions.arabic.x,positions.english.y-positions.arabic.y);
  assert.ok(dist(exact.positions)<.001);
  const separated=layoutGraph(graph.nodes,graph.edges,{collisionRadius:1,iterations:100});
  assert.ok(dist(separated.positions)<3);
  assert.ok(dist(separated.positions)>1.9);
  assert.equal(separated.stats.collisionRadius,1);
});

test('previous map orientation and anchor are respected without claiming exact incremental pinning', () => {
  const nodes=Array.from({length:12},(_,i)=>node(`item-${i}`,[Math.cos(i*.5),Math.sin(i*.5)]));
  const graph=buildSimilarityGraph(nodes), first=layoutGraph(graph.nodes,graph.edges,{collisionRadius:0});
  const rotated=Object.fromEntries(Object.entries(first.positions).map(([id,p])=>[id,{x:1000-p.x,y:720-p.y}]));
  const second=layoutGraph(graph.nodes,graph.edges,{collisionRadius:0,previousPositions:rotated});
  let alignedError=0,unalignedError=0;
  for(const id of Object.keys(rotated)) {
    alignedError+=(rotated[id].x-second.positions[id].x)**2+(rotated[id].y-second.positions[id].y)**2;
    unalignedError+=(rotated[id].x-first.positions[id].x)**2+(rotated[id].y-first.positions[id].y)**2;
  }
  assert.ok(alignedError<unalignedError*.001);
  const anchored=layoutGraph(graph.nodes,graph.edges,{anchorId:'item-4',collisionRadius:0});
  almost(anchored.positions['item-4'].x,500); almost(anchored.positions['item-4'].y,360);
});

test('350-node bounded high-dimensional layout reports its actual projection distortion', t => {
  let seed=4729; const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const nodes=Array.from({length:350},(_,i)=>{
    const vector=Array.from({length:32},()=>.08*(random()-.5)); vector[i%10]+=1;
    return node(`dense-${String(i).padStart(3,'0')}`,vector,SUPPORTED_LANGUAGES[i%12]);
  });
  const start=performance.now(), graph=buildSimilarityGraph(nodes), layout=layoutGraph(graph.nodes,graph.edges,{iterations:55,collisionRadius:0});
  const elapsed=performance.now()-start;
  assert.equal(layout.nodes.length,350); assert.equal(layout.quality.pairCount,350*349/2);
  assert.ok(layout.quality.weightedNormalizedStress>0&&layout.quality.weightedNormalizedStress<1);
  assert.ok(layout.quality.nearFarDistanceRatio<.15,JSON.stringify(layout.quality));
  assert.ok(layout.quality.chordDistanceCorrelation>.35);
  t.diagnostic(`Observed ${elapsed.toFixed(1)} ms for graph+layout; near/far ratio ${layout.quality.nearFarDistanceRatio.toFixed(4)}; weighted normalized stress ${layout.quality.weightedNormalizedStress.toFixed(4)}. Runtime is a local observation, not a latency guarantee.`);
});

test('empty, singleton and invalid layout inputs have explicit behavior', () => {
  assert.equal(layoutGraph([],[],{modelId}).nodes.length,0);
  const graph=buildSimilarityGraph([node('one',[1,0])]);
  const single=layoutGraph(graph.nodes,graph.edges);
  almost(single.positions.one.x,500);almost(single.positions.one.y,360);
  assert.equal(single.quality.pairCount,0);
  assert.throws(()=>layoutGraph(graph.nodes,[{source:'one',target:'missing'}]),code('INVALID_EDGES'));
  assert.throws(()=>layoutGraph(graph.nodes,[],{width:20,padding:30}),code('INVALID_LAYOUT'));
  assert.throws(()=>layoutGraph(graph.nodes,[],{iterations:201}),code('INVALID_LAYOUT'));
});
