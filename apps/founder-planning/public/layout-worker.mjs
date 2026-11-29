import {createGeometrySession} from './graph-engine-3d.mjs';

let active = null;
self.onmessage = ({data}) => {
  const payload = data && typeof data === 'object' ? data : {};
  const {requestId, queryId, nodeId, type = 'layout'} = payload;
  try {
    if (type === 'clear') {active = null; self.postMessage({type: 'cleared', requestId}); return;}
    if (type === 'neighbors') {
      if (!active || active.requestId !== requestId)
        throw Object.assign(new Error('The embedding snapshot changed. Select the word again.'), {code: 'STALE_LAYOUT'});
      const start = performance.now();
      const neighbors = active.query(nodeId, {limit: payload.limit ?? 64, eligibleIds: payload.eligibleIds ?? null});
      self.postMessage({type, requestId, queryId, nodeId, neighbors, exact: true, elapsedMs: performance.now() - start});
      return;
    }
    if (type !== 'layout') throw Object.assign(new Error('Unsupported geometry request.'), {code: 'INVALID_REQUEST'});
    active = null;
    const session = createGeometrySession(payload.nodes, {modelId: payload.modelId ?? null});
    // Retain the normalized matrix/query closure, not raw vocabulary objects
    // or an ever-growing collection of selected-node neighbor lists.
    active = {requestId, query: session.exactNeighbors};
    self.postMessage({type: 'layout', requestId, ...session.geometry});
  } catch (error) {
    self.postMessage({type, requestId, queryId, nodeId,
      error: {code: error.code || 'LAYOUT_ERROR', message: error.message || 'The 3D layout could not be computed.'}});
  }
};
