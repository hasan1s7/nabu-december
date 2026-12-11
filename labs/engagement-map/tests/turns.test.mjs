import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGUAGES } from '../../../public/nabu-core.js';
import { projectTurn } from '../turns.mjs';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const samples = {
  en: 'pride', ar: 'فخور', 'zh-CN': '猫', fr: 'gare', ru: 'кот', es: 'gato',
  de: 'Bahnhof', it: 'gatto', ja: '猫', ko: '고양이', pt: 'gato', tr: 'kedi'
};
const ctx = (id, kind) => ({ id, kind, basis: 'recorded' });
const act = (id, kind, channel, lang, more = {}) => ({
  id, kind, channel, language: lang, termMatch: 'aligned', basis: 'authored-example', ...more
});
const sample = (lang, actions, bankId = null) => ({
  id: 'demo/' + lang, termId: lang + '/' + samples[lang], targetLanguage: lang, bankId, actions
});

test('every language in the product registry carries its own text and scoped channel', () => {
  assert.deepEqual(Object.keys(samples).sort(), LANGUAGES.map(([code]) => code).sort());
  const anchors = catalog.axis.anchors.map(a => a.position);
  for (const [code] of LANGUAGES) {
    const row = projectTurn(catalog, sample(code, [
      ctx('card', 'offer'),
      act('access', 'access', 'reading', code, { termSource: 'source' }),
      act('own', 'create-message', 'writing', code, { termSource: 'learner' })
    ]));
    assert.equal(row.termId, code + '/' + samples[code]);
    assert.deepEqual(row.targetPoints.map(p => p.position), [0, 100]);
    assert.ok(row.targetPoints.every(p => anchors.includes(p.position)));
    assert.deepEqual(row.byChannel, { reading:['access'], listening:[], speaking:[], writing:['own'] });
  }
});

test('an offer, silent mark or unusable input supplies no position; observed access supplies zero', () => {
  const turn = sample('es', [ctx('a','offer'),ctx('b','silent'),ctx('c','input-unavailable'),ctx('d','skip')], 'dictation');
  const empty = projectTurn(catalog, turn);
  assert.equal(empty.design.position, 45);
  assert.deepEqual(empty.targetPoints, []);
  assert.ok(empty.actions.every(a => a.position === null));
  const heard = act('e', 'access', 'listening', 'es', { termSource:'source' });
  const interrupted = projectTurn(catalog, { ...turn, actions: [...turn.actions, heard] });
  assert.deepEqual(interrupted.targetPoints.map(a => a.position), [0]);
  assert.deepEqual(interrupted.byChannel.writing, []);
  const full = projectTurn(catalog, { ...turn, actions: [heard, act('f','reproduce-model','writing','es',{termSource:'source'})] });
  assert.deepEqual(full.targetPoints.map(a => a.position), [0,45]);
});

test('lookup to speak preserves intention, separate languages, supplied word, and message authorship', () => {
  const result = projectTurn(catalog, sample('ar', [
    ctx('g','intent'), ctx('q','lookup-request'),
    act('request','create-message','speaking','en',{termMatch:'other'}),
    act('supplied','access','listening','ar',{termSource:'partner',basis:'witness-report'}),
    act('joke','create-message','speaking','ar',{termSource:'partner',basis:'witness-report'})
  ]));
  assert.deepEqual(result.targetPoints,[{actionId:'supplied',position:0,scope:'material'},{actionId:'joke',position:100,scope:'message'}]);
  assert.equal(result.actions.at(-1).termSource,'partner');
  assert.equal(result.actions.at(-1).basis,'witness-report');
  assert.deepEqual(result.byChannel.speaking,['joke']);
});

test('choose vs type, copy vs compose, original-language reading vs translated output', () => {
  const rows = projectTurn(catalog, sample('zh-CN', [
    act('source','access','reading','zh-CN'),
    act('visible-key','choose',null,'zh-CN',{termSource:'system'}),
    act('independent-entry','supply-word','writing','zh-CN'),
    act('copied','reproduce-model','writing','zh-CN',{termSource:'source'}),
    act('paraphrase','create-message','speaking','zh-CN',{termMatch:'unknown'}),
    act('english','rephrase-message','writing','en')
  ], 'cloze_type'));
  assert.deepEqual(rows.targetPoints.map(a=>a.position),[0,15,65,45]);
  assert.deepEqual(rows.byChannel.writing,['independent-entry','copied']);
  assert.equal(rows.actions.at(-1).language,'en');
  assert.equal(rows.actions.at(-1).position,85);
  assert.throws(()=>projectTurn(catalog,sample('es',[act('x','choose','writing','es')])),/channel/);
});

test('replay tolerates duplicate identity, rejects a conflicting action or unknown bank route', () => {
  const a = act('a','access','reading','es');
  assert.deepEqual(projectTurn(catalog,sample('es',[a,a])),projectTurn(catalog,sample('es',[a])));
  assert.throws(()=>projectTurn(catalog,sample('es',[a,{...a,language:'fr'}])),/Conflicting/);
  assert.throws(()=>projectTurn(catalog,sample('es',[],'absent')),/Unknown Bank/);
});

test('all observed operation anchors follow the published V1 ladder', () => {
  const actions = [
    ['access', 'listening'], ['choose', null], ['assemble', null],
    ['reproduce-model', 'speaking'], ['supply-word', 'speaking'],
    ['rephrase-message', 'writing'], ['create-message', 'speaking']
  ].map(([kind, channel]) => act(kind, kind, channel, 'ja'));
  const turn = projectTurn(catalog, sample('ja', actions));
  assert.deepEqual(turn.targetPoints.map(p => p.position), catalog.axis.anchors.map(a => a.position));
});

test('workflow and unspecified design markers expose no estimated position', () => {
  const workflow = projectTurn(catalog, sample('ja', [], 'ladder'));
  assert.equal(workflow.design.positionKind, 'workflow-marker');
  assert.equal(workflow.design.position, null);
  assert.equal(workflow.design.range, null);
  const timed = projectTurn(catalog, sample('ja', [act('read', 'access', 'reading', 'ja')], 'timed_na'));
  assert.equal(timed.design.positionKind, 'unresolved-marker');
  assert.equal(timed.design.position, null);
  assert.deepEqual(timed.design.range, [0, 100]);
  assert.deepEqual(timed.targetPoints, [{ actionId: 'read', position: 0, scope: 'material' }]);
});

test('replay compares canonical language tags and retains the provenance of an observation', () => {
  const original = act('a', 'access', 'listening', 'zh-CN', { basis: 'self-report' });
  const same = { ...original, language: 'ZH-cn' };
  const broader = { ...original, id: 'b', language: 'zh' };
  const result = projectTurn(catalog, sample('zh-CN', [original, same, broader]));
  assert.equal(result.actions.length, 2);
  assert.deepEqual(result.byChannel.listening, ['a']);
  assert.equal(result.actions[0].basis, 'self-report');
  assert.throws(() => projectTurn(catalog, sample('zh-CN', [original, { ...same, basis: 'recorded' }])), /Conflicting/);
});
