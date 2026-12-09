import test from 'node:test';
import assert from 'node:assert/strict';
import {appendEncounter, encounter, inspect, offerAt, recommend} from './engine.mjs';
import {historyFor, profiles} from './histories.mjs';
import {OCCURRENCES, PROMPTS, SOURCES, resolveOccurrence} from './content.mjs';

const base = Date.UTC(2026,11,1,12);
const target = lang => lang === 'ar' ? 'ar-loan' : 'es-storm';
function attempt(id, response, extra={}) {
  const p = PROMPTS[id];
  return encounter({id:'event/'+id,learnerId:'L',kind:'answer',occurrenceId:p.occurrenceId,
    at:base+500, shownAt:base,helpAt:null,priorExposures:0,promptId:id,response,...extra});
}
function query(events,lang='es',extra={}) {
  return {learnerId:'L',events,goal:'friday',occurrenceId:target(lang),...extra};
}
const reading = (kind,extra={}) => encounter({id:kind,learnerId:'L',kind,occurrenceId:'es-storm',at:base,...extra});
const defaultActions = ['read','retrieve','produce','leave'];
const decisions = ['reteach','rehearse','move','move'];

for (const lang of ['es','ar']) {
  test(lang + ' four histories give four paths and supported instructor decisions', () => {
    for (const [i,p] of profiles.entries()) {
      const q = query(historyFor(p.id,lang),lang,{learnerId:p.id,goal:p.goal});
      const rec = recommend(q);
      assert.equal(rec.action, defaultActions[i]);
      assert.equal(inspect(q).decision, decisions[i]);
      for (const id of [...rec.evidenceIds,...inspect(q).evidenceIds])
        assert.ok(q.events.some(e => e.id === id && e.anchor.spanId && e.prompt.text));
      assert.equal(rec.promptId, i === 1 ? lang+'-recall' : i === 2 ? lang+'-production' : null);
      for (const e of q.events) {
        if (PROMPTS[e.promptId].mode === 'choice') assert.ok(PROMPTS[e.promptId].options.includes(e.response));
        assert.equal(e.priorExposures,0);
        assert.equal(e.synthetic,true);
      }
      assert.equal(recommend({...q,goal:'reading'}).action, i === 3 ? 'leave' : 'read');
    }
  });
}

test('same observed answer before or after help changes interpretation, never production credit', () => {
  const m = attempt('es-meaning','hold out');
  const who = attempt('es-who','we');
  const when = attempt('es-when','future');
  const independent = query([m,who,when]);
  const aided = attempt('es-when','future',{helpAt:base+100});
  assert.equal(aided.status,'assisted_match');
  assert.equal(recommend(independent).action,'produce');
  assert.equal(recommend(query([m,who,aided])).action,'read');
  assert.equal(inspect(query([m,who,aided])).decision,'insufficient');
  assert.equal(recommend(query([m,who,attempt('es-when','future',{helpAt:base+600})])).action,'produce');
  assert.equal(recommend(query([m,who,attempt('es-when','future',{helpAt:undefined})])).action,'read');
  assert.ok(!independent.events.some(e=>e.prompt.skill === 'produce'));
});

test('a logged in-check hint defeats a missing help timestamp on the answer', () => {
  const hint = encounter({id:'hint',kind:'hint',learnerId:'L',occurrenceId:'es-door',promptId:'es-who',
    at:base+150,shownAt:base,helpAt:base+150,priorExposures:0});
  const q = query([attempt('es-meaning','hold out'),hint,attempt('es-who','we'),attempt('es-when','future')]);
  assert.equal(recommend(q).action,'read');
  assert.equal(inspect(q).decision,'insufficient');
});

test('a save never revisited, skip, or lookup does not distinguish skill or change Friday eligibility', () => {
  const events = [reading('view'), reading('open'), reading('save'), reading('build'), reading('translate'), reading('close')];
  const skip = attempt('es-who',null,{kind:'skip'});
  const q = query([...events,skip]);
  assert.deepEqual(recommend(q).evidenceIds,[]);
  assert.deepEqual(inspect(q).evidenceIds,[]);
  assert.equal(inspect(q).decision,'insufficient');
  assert.equal(skip.status,'unassessed');
  const translated = reading('translate',{translationLanguage:'fr'});
  assert.equal(translated.translationLanguage,'fr');
  assert.throws(()=>reading('translate',{translationLanguage:'unk'}),/Unsupported translation/);
  assert.equal(inspect(query([translated])).decision,'insufficient');
  assert.equal(recommend(q).action,'read');
});

test('reruns and a previously abandoned or disclosed item cannot manufacture fresh evidence', () => {
  const m = attempt('es-meaning','hold out');
  const w = attempt('es-who','we'), t = attempt('es-when','future');
  const shown = encounter({id:'shown',kind:'show',learnerId:'L',occurrenceId:'es-door',promptId:'es-who',
    at:base-1,shownAt:base-1,priorExposures:0});
  assert.equal(recommend(query([m,w,t,shown])).action,'read');
  assert.equal(recommend(query([m,w,attempt('es-when','future',{priorExposures:1})])).action,'read');
  const skipFirst = attempt('es-who',null,{kind:'skip',at:base+50,id:'first'});
  assert.equal(inspect(query([m,w,t,skipFirst])).decision,'insufficient');
  const miss = attempt('es-when','past',{id:'first-when',at:base+80});
  assert.equal(inspect(query([m,w,t,miss])).decision,'rehearse');
});

test('surface equivalence gives neither a meaning nor construction equivalence', () => {
  const hold = attempt('es-hold-meaning','hold it in place');
  assert.equal(OCCURRENCES['es-storm'].surface,OCCURRENCES['es-hold'].surface);
  assert.notEqual(OCCURRENCES['es-storm'].senseId,OCCURRENCES['es-hold'].senseId);
  assert.equal(inspect(query([hold])).decision,'insufficient');
  const present = attempt('es-present-when','present'), past = attempt('es-past-when','past');
  assert.equal(present.anchor.surface,'aguantamos');
  assert.equal(past.anchor.surface,present.anchor.surface);
  assert.notEqual(past.anchor.constructionId,present.anchor.constructionId);
  assert.equal(attempt('es-past-when','present').status,'mismatch');
  assert.equal(inspect(query([attempt('es-meaning','hold out'),attempt('es-who','we'),present,past])).decision,'insufficient');
});

test('edits preserve the old source, a missing revision cannot resolve to the new occurrence', () => {
  const original = reading('save').anchor;
  assert.equal(resolveOccurrence(original.ref).quote,original.surface);
  const newerOnly = SOURCES.filter(s => s.id !== original.sourceId || s.version !== original.revision);
  assert.equal(resolveOccurrence(original.ref,newerOnly).status,'revision_unavailable');
  assert.equal(resolveOccurrence({...original.ref,version:2}).status,'unknown_occurrence');
  const old = attempt('es-meaning','hold out');
  assert.equal(inspect(query([{...old,anchor:{...old.anchor,revision:2}}])).decision,'insufficient');
  assert.equal(inspect(query([{...old,prompt:{...old.prompt,text:'A changed prompt'}}])).decision,'insufficient');
});

test('unknown free wording is reserved for review; known, wrong form triggers retrieval', () => {
  const m = attempt('es-meaning','hold out');
  const unknown = attempt('es-recall','aquí nos quedaremos');
  const wrong = attempt('es-recall','aguantamos');
  assert.equal(unknown.status,'needs_review');
  assert.equal(wrong.status,'mismatch');
  assert.equal(recommend(query([m,unknown])).action,'read');
  assert.equal(recommend(query([m,wrong])).action,'retrieve');
  assert.equal(attempt('ar-production','هدى أعارت الكتاب لمريم').status,'match');
  assert.equal(attempt('ar-production','صياغة أخرى').status,'needs_review');
});

test('future evidence, another learner, another language, and forged sense links are excluded', () => {
  const rows = historyFor('demonstrated','es');
  const q = query(rows,'es',{learnerId:'demonstrated'});
  assert.equal(recommend(q).action,'leave');
  assert.equal(recommend({...q,asOf:rows[0].at}).action,'read');
  assert.equal(recommend({...q,learnerId:'someone-else'}).action,'read');
  assert.equal(recommend({...q,occurrenceId:'ar-loan'}).action,'read');
  assert.equal(recommend({...q,occurrenceId:'es-hold'}).action,'read');
  const product = rows.find(e=>e.prompt.skill==='produce');
  assert.equal(recommend({...q,events:rows.map(e=>e===product?{...e,anchor:{...e.anchor,constructionId:'wrong'}}:e)}).action,'produce');
});

test('Arabic role change and rephrasing have different answers on independently authored spans', () => {
  const r = attempt('ar-recipient','Salma');
  const m = attempt('ar-meaning','lent');
  const same = attempt('ar-rephrase-recipient','Salma');
  assert.equal(same.status,'match');
  assert.equal(r.status,'mismatch');
  assert.notEqual(same.anchor.spanId,r.anchor.spanId);
  assert.equal(inspect(query([m,same,{...r,at:r.at+4}],'ar')).decision,'rehearse');
});

test('conflicting event IDs, invalid bindings and missing response timing fail explicitly', () => {
  const e = attempt('es-meaning','hold out');
  const journal = appendEncounter([],e);
  assert.equal(appendEncounter(journal,structuredClone(e)),journal);
  assert.throws(()=>appendEncounter(journal,{...e,at:e.at+1}),/Conflicting receipt/);
  assert.throws(()=>attempt('es-meaning','hold out',{occurrenceId:'es-door'}),/binding/);
  assert.throws(()=>attempt('es-meaning','hold out',{shownAt:e.at+1}),/timing/);
  assert.throws(()=>attempt('es-meaning','hold out',{priorExposures:-1}),/exposures/);
  assert.throws(()=>reading('save',{promptId:'es-meaning',response:'hold out'}),/telemetry/);
});

test('an exposed or failed production candidate is withdrawn rather than offered again as fresh', () => {
  const q = query(historyFor('production','es'),'es',{learnerId:'production'});
  assert.equal(recommend(q).action,'produce');
  const shown = encounter({id:'shown',kind:'show',learnerId:'production',occurrenceId:'es-produce',
    promptId:'es-production',at:base,shownAt:base,priorExposures:0});
  const missed = attempt('es-production','guardamos',{learnerId:'production'});
  const aided = attempt('es-production','guardaremos',{learnerId:'production',helpAt:base+100});
  for (const exposed of [shown,missed,aided]) {
    const next = recommend({...q,events:[...q.events,exposed]});
    assert.equal(next.action,'read');
    assert.equal(next.promptId,null);
    assert.ok(next.evidenceIds.includes(exposed.id));
    assert.equal(recommend({...q,events:[...q.events,exposed],asOf:exposed.at-1}).action,'produce');
  }
});


test('opening pins the actual eligible offer despite a later answer and a changed goal', () => {
  const rows = historyFor('production','es');
  const learnerId = 'production', occurrenceId = 'es-storm';
  const later = attempt('es-production','guardaremos',{learnerId,shownAt:base+300,at:base+800});
  const offer = offerAt({events:[...rows,later],learnerId,goal:'friday',occurrenceId,at:base});
  const open = encounter({id:'open/1',kind:'open',learnerId,occurrenceId,at:base,offer});
  const original = JSON.stringify(open.offer);
  assert.equal(open.offer.action,'produce');
  assert.equal(open.offer.criteria.produce,'unobserved');
  assert.equal(open.offer.criteria.who,'fresh/match');
  assert.equal(open.offer.promptId,'es-production');
  assert.equal(open.offer.observedThrough,open.at);
  assert.equal(open.offer.policy,'word-card/v1');
  assert.ok(!open.offer.evidenceIds.includes(later.id));
  assert.throws(()=>{open.offer.evidenceIds.push('invented');});
  assert.throws(()=>{open.offer.goal='reading';});
  assert.equal(offerAt({events:rows,learnerId,goal:'reading',occurrenceId,at:base+1}).action,'read');
  assert.equal(recommend(query([...rows,open,later],'es',{learnerId})).action,'leave');
  assert.equal(JSON.stringify(open.offer), original);
  const shown = {id:'s',kind:'show',learnerId,occurrenceId:'es-produce',promptId:'es-production',
    at:base+1,shownAt:base+1,priorExposures:0,origin:'card-offer',offerReceiptId:open.id};
  assert.equal(encounter(shown).offerReceiptId,open.id);
  assert.throws(()=>encounter({...shown,offerReceiptId:null}),/origin/);
  assert.equal(encounter({...shown,origin:'manual-probe',offerReceiptId:null}).origin,'manual-probe');
  assert.throws(()=>encounter({...open,occurrenceId:'es-hold'}),/opening/);
});
