/** A display-only projection of already admitted learner evidence.
 * Equal ring segments identify modalities; neither angle nor radius is a score.
 * No event, model, learner state, source coordinate or language color is changed.
 */
export const LEARNING_MODALITIES = Object.freeze(['recognition', 'recall', 'production']);
export const LEARNING_OVERLAY_LIMITS = Object.freeze({rings: 48, narrowRings: 24, compact: 320});
export const LEARNING_EVIDENCE_STYLES = Object.freeze({
  independent: Object.freeze({color: '#8ddbb5', label: 'independent evidence', dash: Object.freeze([]), width: 2.5}),
  assisted: Object.freeze({color: '#e4ba72', label: 'assisted evidence', dash: Object.freeze([2.3, 3]), width: 2.5}),
  attempted: Object.freeze({color: '#d7959c', label: 'attempted; no independent success recorded', dash: Object.freeze([]), width: 2}),
  unassessed: Object.freeze({color: '#7792a8', label: 'unassessed', dash: Object.freeze([]), width: 1.2}),
});
const TAU = Math.PI * 2;
const clamp = (x, minimum, maximum) => Math.max(minimum, Math.min(maximum, x));
const acceptedLenses = new Set(['overview', ...LEARNING_MODALITIES, 'schedule']);

export function normalizeLearningLens(value) { return acceptedLenses.has(value) ? value : 'overview'; }

export function normalizeLearningBadge(value) {
  const result = {due: value?.due === true};
  for (const modality of LEARNING_MODALITIES) {
    const state = value?.[modality];
    result[modality] = Object.hasOwn(LEARNING_EVIDENCE_STYLES, state) ? state : 'unassessed';
  }
  result.hasEvidence = LEARNING_MODALITIES.some(modality => result[modality] !== 'unassessed');
  return result;
}

export function learningBadgeDescription(value) {
  const badge = normalizeLearningBadge(value);
  return LEARNING_MODALITIES.map(modality => `${modality[0].toUpperCase() + modality.slice(1)}: ${LEARNING_EVIDENCE_STYLES[badge[modality]].label}`)
    .join('; ') + (badge.due ? '; review due' : '');
}

/** Select spatially separated glyphs, keeping the selected word first.
 * A bounded Canvas layer is shared by the WebGL and fallback renderers. Nodes
 * outside this screen still retain their complete profile in the word list.
 */
export function planLearningOverlay(projected, {width, height, selectedId = null, neighbors = new Set(),
  cameraDistance = 3.15, lens: proposedLens = 'overview'} = {}) {
  const lens = normalizeLearningLens(proposedLens);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return {rings: [], compact: [], lens};
  }
  const ringMaximum = width < 480 ? LEARNING_OVERLAY_LIMITS.narrowRings : LEARNING_OVERLAY_LIMITS.rings;
  const candidates = projected.filter(p => p.node?.learningBadge && p.visible && Number.isFinite(p.x) && Number.isFinite(p.y)
      && Number.isFinite(p.depth) && p.x > 18 && p.x < width - 18 && p.y > 60 && p.y < height - 64
      && (!p.node.dimmed || p.node.id === selectedId))
    .map(p => {
      const badge = normalizeLearningBadge(p.node.learningBadge), selected = p.node.id === selectedId;
      const related = neighbors.has(p.node.id), focused = LEARNING_MODALITIES.includes(lens) && badge[lens] !== 'unassessed';
      return {id: p.node.id, x: p.x, y: p.y, depth: p.depth, nodeRadius: Number.isFinite(p.radius) ? p.radius : 3,
        badge, selected, related, priority: (selected ? 100000 : 0) + (related ? 10000 : 0)
          + (lens === 'schedule' && badge.due ? 2000 : focused ? 1000 : 0) + (badge.hasEvidence ? 50 : 0)};
    }).sort((a, b) => b.priority - a.priority || a.depth - b.depth || String(a.id).localeCompare(String(b.id)));
  const rings = [], compact = [], occupied = [];
  for (const candidate of candidates) {
    const {badge, selected, related, nodeRadius} = candidate;
    const inFocus = lens === 'schedule' ? badge.due : lens === 'overview' ? badge.hasEvidence : badge[lens] !== 'unassessed';
    // Unknown is never a low score. The selected word can show its empty slots;
    // an overview of unassessed words is left visually quiet until zoomed in.
    const detail = selected || related || cameraDistance <= 2.3 && (inFocus || cameraDistance <= 1.65);
    const radius = selected ? Math.max(17, nodeRadius + 10) : Math.max(10, nodeRadius + 5.5);
    const reserve = radius + (badge.due ? 10 : 4);
    if (detail && rings.length < ringMaximum && (selected || !occupied.some(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) < p.reserve + reserve + 5))) {
      rings.push({...candidate, radius, lens});
      occupied.push({...candidate, reserve});
      continue;
    }
    if (!inFocus || compact.length >= LEARNING_OVERLAY_LIMITS.compact) continue;
    const compactRadius = clamp(nodeRadius + 2.7, 4.5, 10);
    if (occupied.some(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) < p.reserve + compactRadius + 3)) continue;
    compact.push({...candidate, radius: compactRadius, lens});
    // Compact marks need only a small exclusion zone; the geometric dot remains
    // in its original position even when a crowded evidence glyph is skipped.
    occupied.push({...candidate, reserve: compactRadius + 1});
  }
  return {rings, compact, lens};
}

function strokeArc(ctx, entry, modality, index, compact) {
  const style = LEARNING_EVIDENCE_STYLES[entry.badge[modality]], emphasis = entry.lens === modality;
  const background = entry.lens !== 'overview' && !emphasis;
  const gap = compact ? .55 : .16, start = -Math.PI / 2 + index * TAU / 3 + gap;
  const end = -Math.PI / 2 + (index + 1) * TAU / 3 - gap;
  ctx.globalAlpha = background ? .27 : entry.selected ? 1 : compact ? .8 : .9;
  ctx.strokeStyle = style.color;
  ctx.lineWidth = compact ? emphasis ? 1.8 : 1.3 : style.width + (emphasis ? .8 : 0);
  ctx.setLineDash(compact ? [] : style.dash);
  ctx.beginPath(); ctx.arc(entry.x, entry.y, entry.radius, start, end); ctx.stroke();
}

function clock(ctx, entry, compact) {
  const x = entry.x + entry.radius * .82, y = entry.y + entry.radius * .82;
  const radius = compact ? 2.2 : entry.selected ? 5.3 : 4.4;
  ctx.globalAlpha = 1; ctx.setLineDash([]);
  ctx.fillStyle = '#10293b'; ctx.strokeStyle = '#e4ba72'; ctx.lineWidth = compact ? 1.2 : 1.5;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill(); ctx.stroke();
  if (compact) return;
  ctx.beginPath(); ctx.moveTo(x, y - radius * .52); ctx.lineTo(x, y); ctx.lineTo(x + radius * .44, y + radius * .18); ctx.stroke();
}

/** The caller provides the DPR-scaled context, clearing it before each frame. */
export function drawLearningOverlay(ctx, plan) {
  if (!ctx) return;
  ctx.save(); ctx.lineCap = 'round';
  for (const [entries, compact] of [[plan.compact, true], [plan.rings, false]]) {
    for (const entry of entries) {
      if (!compact) {
        ctx.globalAlpha = .9; ctx.strokeStyle = '#0d2334'; ctx.lineWidth = 5.5; ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(entry.x, entry.y, entry.radius, 0, TAU); ctx.stroke();
      }
      for (const [index, modality] of LEARNING_MODALITIES.entries()) strokeArc(ctx, entry, modality, index, compact);
      if (entry.badge.due) clock(ctx, entry, compact);
    }
  }
  ctx.restore();
}
