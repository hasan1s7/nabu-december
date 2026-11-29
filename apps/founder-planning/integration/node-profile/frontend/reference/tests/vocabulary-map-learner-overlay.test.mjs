import test from 'node:test';
import assert from 'node:assert/strict';
import {planLearningOverlay, drawLearningOverlay, normalizeLearningBadge, learningBadgeDescription,
  LEARNING_OVERLAY_LIMITS} from '../public/vocabulary-map/learner-overlay.mjs';

const options = {width: 1200, height: 800, cameraDistance: 3.15};
const badge = Object.freeze({recognition: 'independent', recall: 'assisted', production: 'unassessed', due: true});
const point = (id, x = 400, y = 300, learningBadge = badge) => ({x, y, depth: 3, scale: 200, radius: 5, visible: true,
  node: {id, color: '#79adcd', position: {x: .2, y: .3, z: .4}, learningBadge}});
const recordingContext = () => {
  const calls = [];
  return {calls, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, fill() {},
    setLineDash(value) { this.dash = [...value]; },
    arc(x, y, radius, start, end) { this.arcValue = {x, y, radius, start, end}; },
    stroke() { calls.push({...this.arcValue, color: this.strokeStyle, alpha: this.globalAlpha, dash: [...(this.dash || [])], width: this.lineWidth}); }};
};

test('unknown evidence remains unassessed rather than inheriting a supplied total or score', () => {
  const input = {recognition: 'mastered', recall: .8, production: null, hasEvidence: true, due: 'true', score: 100};
  assert.deepEqual(normalizeLearningBadge(input), {due: false, recognition: 'unassessed', recall: 'unassessed', production: 'unassessed', hasEvidence: false});
  assert.match(learningBadgeDescription(input), /Recognition: unassessed/);
  assert.doesNotMatch(learningBadgeDescription(input), /100|%|mastered|review due/);
});

test('selected word gets equal three-way evidence detail without altering world coordinates or language color', () => {
  const source = point('selected');
  Object.freeze(source.node.position); Object.freeze(source.node); Object.freeze(source);
  const original = JSON.stringify(source);
  const plan = planLearningOverlay([source], {...options, selectedId: 'selected'});
  assert.equal(plan.rings.length, 1); assert.equal(plan.compact.length, 0);
  assert.equal(plan.rings[0].radius, 17);
  assert.equal(JSON.stringify(source), original);
  const ctx = recordingContext(); drawLearningOverlay(ctx, plan);
  const segments = ctx.calls.filter(call => call.radius === 17 && call.end - call.start < Math.PI * 2);
  assert.equal(segments.length, 3);
  for (const segment of segments) assert.ok(Math.abs(segment.end - segment.start - (Math.PI * 2 / 3 - .32)) < 1e-12);
  assert.deepEqual(segments.map(segment => segment.color), ['#8ddbb5', '#e4ba72', '#7792a8']);
  assert.deepEqual(segments[0].dash, []); assert.deepEqual(segments[1].dash, [2.3, 3]);
});

test('an unassessed overview stays quiet while selection and zoom reveal empty evidence slots', () => {
  const source = point('unknown', 300, 300, {});
  assert.equal(planLearningOverlay([source], options).rings.length, 0);
  assert.equal(planLearningOverlay([source], options).compact.length, 0);
  assert.equal(planLearningOverlay([source], {...options, selectedId: source.node.id}).rings.length, 1);
  assert.equal(planLearningOverlay([source], {...options, cameraDistance: 1.5}).rings.length, 1);
});

test('dense 5,000-word views are bounded and reserve space around the selected word', () => {
  const points = Array.from({length: 5000}, (_, i) => point(String(i), 40 + i % 100 * 40, 80 + Math.floor(i / 100) * 40));
  points.push(point('selection', 40, 80));
  const plan = planLearningOverlay(points, {width: 4100, height: 2200, cameraDistance: 1.5, selectedId: 'selection'});
  assert.equal(plan.rings[0].id, 'selection');
  assert.ok(plan.rings.length <= LEARNING_OVERLAY_LIMITS.rings);
  assert.ok(plan.compact.length <= LEARNING_OVERLAY_LIMITS.compact);
  assert.ok(![...plan.rings, ...plan.compact].some(p => p.id === '0'));
  const narrow = planLearningOverlay(points, {...options, width: 450, cameraDistance: 1.5});
  assert.ok(narrow.rings.length <= LEARNING_OVERLAY_LIMITS.narrowRings);
});

test('offscreen, background and non-finite projections cannot create evidence glyphs', () => {
  const points = [point('off', -30), point('toolbar', 200, 30), {...point('hidden'), visible: false},
    {...point('nan'), x: NaN}, {...point('dim'), node: {...point('dim').node, dimmed: true}}];
  const plan = planLearningOverlay(points, {...options, cameraDistance: 1.5});
  assert.equal(plan.rings.length, 0); assert.equal(plan.compact.length, 0);
  assert.deepEqual(planLearningOverlay([point('valid')], {...options, width: Infinity}).rings, []);
});

test('a modality lens emphasizes its evidence while due timing remains a separate clock', () => {
  const plan = planLearningOverlay([point('word')], {...options, selectedId: 'word', lens: 'recall'});
  const ctx = recordingContext(); drawLearningOverlay(ctx, plan);
  const segments = ctx.calls.filter(call => call.radius === 17 && call.end - call.start < Math.PI * 2);
  assert.equal(segments[1].alpha, 1); assert.equal(segments[0].alpha, .27);
  assert.ok(segments[1].width > segments[0].width);
  assert.ok(ctx.calls.some(call => call.radius === 5.3 && call.color === '#e4ba72'));
  assert.match(learningBadgeDescription(badge), /review due$/);
  assert.doesNotMatch(learningBadgeDescription({...badge, due: false}), /review due/);
});

test('schedule overview draws compact timing only for due words and never derives due from evidence', () => {
  const plan = planLearningOverlay([point('due', 300, 300), point('independent', 600, 300, {...badge, due: false})], {...options, lens: 'schedule'});
  assert.deepEqual(plan.compact.map(entry => entry.id), ['due']);
  assert.equal(planLearningOverlay([point('word')], {...options, lens: 'injected'}).lens, 'overview');
});
