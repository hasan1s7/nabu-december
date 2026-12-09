import {test} from "node:test";
import assert from "node:assert/strict";
import {SOURCES, OCCURRENCES, PROMPTS, SUPPORT_LANGUAGES, GRAPH_ROUTES, resolveOccurrence} from "./content.mjs";

test("every authored occurrence points to a unique exact span in one immutable edition", () => {
  assert.ok(Object.isFrozen(SOURCES[0].segments[0]));
  for (const occurrence of Object.values(OCCURRENCES)) {
    const result = resolveOccurrence(occurrence.ref);
    assert.equal(result.status, "located", occurrence.id);
    assert.deepEqual(result.scalar, [occurrence.start, occurrence.end]);
    assert.equal(result.version, occurrence.revision);
    const line = result.source.segments.find(s => s.id === result.segmentId).text;
    assert.equal(line.slice(...result.utf16), occurrence.surface);
    assert.equal(result.quote, occurrence.surface);
  }
});

test("identical words in one passage resolve to distinct senses, paragraphs and translations", () => {
  const first = OCCURRENCES["es-storm"], second = OCCURRENCES["es-hold"];
  assert.equal(first.surface, second.surface);
  assert.equal(first.lemma, second.lemma);
  assert.equal(first.constructionId, second.constructionId);
  assert.notEqual(first.segmentId, second.segmentId);
  assert.notEqual(first.senseId, second.senseId);
  for (const {id} of SUPPORT_LANGUAGES.filter(l => l.id !== "es")) {
    assert.ok(first.translations[id]);
    assert.ok(second.translations[id]);
    assert.notEqual(first.translations[id], second.translations[id]);
  }
});

test("an old save reopens its archive and never resolves against an edited line", () => {
  const saved = {...OCCURRENCES["es-storm"].ref};
  const newRevision = OCCURRENCES["es-hold-v2"];
  assert.equal(saved.contentId, newRevision.sourceId);
  assert.notEqual(saved.version, newRevision.revision);
  assert.equal(resolveOccurrence(saved).segmentId, "storm");
  const latestOnly = SOURCES.filter(s => s.id !== saved.contentId || s.version === newRevision.revision);
  assert.equal(resolveOccurrence(saved, latestOnly).status, "revision_unavailable");
  assert.equal(resolveOccurrence({...saved, version: newRevision.revision}).status, "unknown_occurrence");
  const altered = structuredClone(SOURCES.find(s => s.id === saved.contentId && s.version === saved.version));
  altered.segments.find(s => s.id === "storm").text = "Aquí aguantaremos.";
  assert.equal(resolveOccurrence(saved, [altered]).status, "invalid_span");
});

test("aguantamos gets its time from cada noche or anoche; surface types cannot select a tense", () => {
  const habitual = PROMPTS["es-present-when"], finished = PROMPTS["es-past-when"];
  assert.equal(habitual.anchor.surface, finished.anchor.surface);
  assert.notEqual(habitual.key, finished.key);
  assert.notEqual(habitual.anchor.constructionId, finished.anchor.constructionId);
  assert.match(habitual.stimulus, /Cada noche/);
  assert.match(finished.stimulus, /Anoche/);
});

test("fresh Spanish interpretation has separate who and when answers and no displayed key", () => {
  const who = PROMPTS["es-who"], when = PROMPTS["es-when"];
  assert.equal(who.stimulus, "Abriremos la puerta.");
  assert.equal(who.stimulus, when.stimulus);
  assert.deepEqual([who.skill, when.skill], ["who", "when"]);
  assert.deepEqual([who.key, when.key], ["we", "future"]);
  assert.notEqual(who.anchor.sourceId, PROMPTS["es-prior-who"].anchor.sourceId);
  assert.notEqual(who.anchor.lemma, OCCURRENCES["es-storm"].lemma);
  for (const check of [who, when]) {
    assert.ok(!check.question.toLowerCase().includes(check.key));
    assert.ok(!check.stimulus.toLowerCase().includes(check.key));
  }
});

test("retrieval and composition hide their authored target forms", () => {
  for (const p of Object.values(PROMPTS)) {
    assert.equal(resolveOccurrence(p.anchor.ref).status, "located");
    if (p.options) assert.ok(p.options.includes(p.expected));
    if (!["retrieve", "produce"].includes(p.skill)) continue;
    const rendered = p.question + " " + p.stimulus;
    assert.ok(!rendered.includes(p.expected), p.id);
    assert.equal(p.mode, "text");
    assert.ok(p.wrong.length > 0, p.id);
  }
  assert.notEqual(PROMPTS["es-production"].anchor.lemma, PROMPTS["es-recall"].anchor.lemma);
});

test("Arabic role reversal changes recipient and a rephrase preserves it", () => {
  const original = PROMPTS["ar-loan-recipient"], rephrase = PROMPTS["ar-rephrase-recipient"], reverse = PROMPTS["ar-recipient"];
  assert.equal(original.key, rephrase.key);
  assert.notEqual(original.key, reverse.key);
  assert.notEqual(original.anchor.lemma, rephrase.anchor.lemma);
  assert.equal(original.anchor.lemma, reverse.anchor.lemma);
  assert.ok([original, rephrase, reverse].every(p => p.skill === "recipient"));
});

test("typed routes connect only shared constructions or attested sentence neighbors", () => {
  for (const [lang, freshId] of [["es", "es-door"], ["ar", "ar-reverse"]]) {
    const route = GRAPH_ROUTES[lang];
    const construction = route.find(e => e.kind === "instantiates");
    const fresh = route.find(e => e.kind === "exemplified_by");
    assert.equal(construction.toId, fresh.fromId);
    assert.equal(fresh.toId, freshId);
    assert.equal(OCCURRENCES[freshId].constructionId, construction.toId);
    assert.ok(route.every(e => e.relation && e.purpose));
  }
  const [morphology, occurrence, bridge] = GRAPH_ROUTES.bridge;
  assert.equal(morphology.kind, "inflection_of");
  assert.equal(occurrence.toId, bridge.fromId);
  assert.ok(occurrence.to.includes("Corrí") && occurrence.to.includes("zapatos"));
  assert.equal(bridge.kind, "contains_form");
});
