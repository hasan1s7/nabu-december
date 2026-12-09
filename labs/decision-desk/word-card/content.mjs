import { locateOccurrence } from "../source-anchor.mjs";

// Published revisions use Unicode scalar offsets, zero-based and end-exclusive.
// The delimiters are authoring marks. They never appear in a displayed sentence.
function edition(id, version, lang, title, lines) {
  const segments = [];
  const annotations = [];
  for (const [segmentId, markedText, annotationId] of lines) {
    const [before, quote, after] = markedText.split("|");
    if (annotationId && (!quote || after === undefined || markedText.split("|").length !== 3)) {
      throw new Error(`Invalid authored span: ${annotationId}`);
    }
    segments.push({ id: segmentId, text: annotationId ? before + quote + after : markedText });
    if (annotationId) {
      const start = Array.from(before).length;
      annotations.push({ id: annotationId, segmentId, start, end: start + Array.from(quote).length,
        quote, prefix: before, suffix: after });
    }
  }
  return { id, version, lang, title, segments, annotations };
}

function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

export const SOURCES = freeze([
  edition("es/refugio", 1, "es", "Hasta que amaine", [
    ["rain", "La lluvia borró el camino de vuelta. Desde la ventana del refugio, Inés contaba los segundos entre un trueno y el siguiente."],
    ["storm", "Le pasé la última manta. «Si viene otra ráfaga, |aguantaremos| aquí hasta que amaine»." , "es-storm"],
    ["door", "La puerta volvió a ceder. «Entonces |aguantaremos| la puerta entre los dos», dijo Inés.", "es-hold"],
    ["quiet", "Un rato después oímos el agua caer del tejado, gota a gota."],
  ]),
  // A later edit uses the same word in another paragraph. Old refs stay on v1.
  edition("es/refugio", 2, "es", "Hasta que amaine", [
    ["rain", "La lluvia borró el camino de vuelta."],
    ["storm", "Le pasé la última manta. «Podemos esperar aquí», le dije."],
    ["door", "Inés señaló el pestillo. «Entonces |aguantaremos| la puerta entre los dos»." , "es-hold-v2"],
  ]),
  edition("es/turnos", 1, "es", "Los dos turnos", [
    ["today", "Cada noche |aguantamos| el frío hasta el amanecer.", "es-present"],
    ["yesterday", "Anoche |aguantamos| el frío hasta el amanecer.", "es-past"],
  ]),
  edition("es/llegada", 1, "es", "El último tren", [
    ["train", "|Llegaremos| con el último tren.", "es-train"],
  ]),
  edition("es/umbral", 1, "es", "El umbral", [
    ["threshold", "|Abriremos| la puerta.", "es-door"],
  ]),
  edition("es/recuerdo", 1, "es", "La espera", [
    ["recall", "Si el viento vuelve, |aguantaremos| hasta el alba.", "es-recall"],
  ]),
  edition("es/cocina", 1, "es", "Al amanecer", [
    ["bake", "Al amanecer |hornearemos| pan.", "es-produced-before"],
  ]),
  edition("es/cartas", 1, "es", "La caja de cartas", [
    ["letters", "Mañana |guardaremos| las cartas.", "es-produce"],
  ]),
  edition("es/camino", 1, "es", "El camino a casa", [
    ["run", "|Corrí| a casa con los zapatos mojados.", "es-ran"],
  ]),
  edition("ar/shelf", 1, "ar", "على رفّ المكتبة", [
    ["at-library", "في المكتبة بقيت نسخة واحدة من الرواية."],
    ["loan", "|أعارت| مريمُ سلمى الكتابَ.", "ar-loan"],
    ["closing", "جلستا قليلاً قرب النافذة قبل إغلاق المكتبة."],
  ]),
  edition("ar/returned", 1, "ar", "بعد القراءة", [
    ["reverse", "|أعارت| سلمى مريمَ الكتابَ.", "ar-reverse"],
  ]),
  edition("ar/from", 1, "ar", "كتاب من مريم", [
    ["borrower", "|استعارت| سلمى الكتابَ من مريم.", "ar-rephrase"],
  ]),
  edition("ar/notebook", 1, "ar", "دفتر ليلى", [
    ["notebook", "|أعارت| ليلى هدى الدفترَ.", "ar-prior"],
  ]),
  edition("ar/pencil", 1, "ar", "قلم رنا", [
    ["pencil", "|أعارت| رنا هدى القلمَ.", "ar-recall"],
  ]),
  edition("ar/pen", 1, "ar", "في الدرس", [
    ["pen", "|أعارت رنا سلمى القلم|.", "ar-produced-before"],
  ]),
  edition("ar/book", 1, "ar", "دور مريم", [
    ["book", "|أعارت هدى مريم الكتاب|.", "ar-produce"],
  ]),
]);

export function resolveOccurrence(ref, sources = SOURCES) {
  const editions = sources.filter(s => s.id === ref?.contentId && s.version === ref?.version);
  if (editions.length !== 1) {
    return { status: editions.length ? "ambiguous_revision" : "revision_unavailable" };
  }
  const source = editions[0];
  const located = locateOccurrence(source, ref);
  return located.status === "located" ? { ...located, source } : located;
}

// Patrick's translation selector uses endonyms, a single selected sense and RTL text.
export const SUPPORT_LANGUAGES = freeze([
  ["en", "English"], ["ar", "العربية"], ["zh", "中文"], ["fr", "Français"],
  ["ru", "Русский"], ["tr", "Türkçe"], ["de", "Deutsch"], ["ko", "한국어"],
  ["ja", "日本語"], ["it", "Italiano"], ["pt", "Português"], ["es", "Español"],
].map(([id, label]) => ({id, label, dir: id === "ar" ? "rtl" : "ltr"})));

const endure = "es/aguantar/endure";
const support = "es/aguantar/support";
const futureWe = "es/future-indicative-1pl";
const loan = "ar/أعار/lend";
const roles = "ar/loan-recipient";
const esBuild = "aguantar + -emos. Here the infinitive aguantar takes -emos to mark first-person plural future: we will.";
const arBuild = "أعارت means “she lent.” In this sentence مريمُ is the lender and سلمى receives the book. The question is who ended up with it.";
const endureTranslations = {
  en: "we’ll hold out", ar: "سنصمد", zh: "我们会撑下去", fr: "nous tiendrons bon",
  ru: "мы продержимся", tr: "dayanacağız", de: "wir werden durchhalten", ko: "우리는 버틸 거예요",
  ja: "私たちは持ちこたえるだろう", it: "resisteremo", pt: "vamos aguentar",
};
const supportTranslations = {
  en: "we’ll hold the door in place", ar: "سنُمسك الباب في مكانه", zh: "我们会扶住门",
  fr: "nous maintiendrons la porte en place", ru: "мы удержим дверь", tr: "kapıyı tutacağız",
  de: "wir werden die Tür festhalten", ko: "우리가 문을 잡고 있을 거예요", ja: "私たちがドアを支えます",
  it: "terremo ferma la porta", pt: "vamos segurar a porta",
};
const lendTranslations = {
  en: "she lent", es: "ella prestó", zh: "她借给了", fr: "elle a prêté", ru: "она дала взаймы",
  tr: "ödünç verdi", de: "sie verlieh", ko: "그녀가 빌려주었어요", ja: "彼女が貸した",
  it: "lei ha prestato", pt: "ela emprestou",
};

function term(id, lemma, senseId, constructionId, meaning, build = "", translations = {}) {
  const source = SOURCES.find(s => s.annotations.some(a => a.id === id));
  const annotation = source.annotations.find(a => a.id === id);
  const ref = { contentId: source.id, version: source.version, annotationId: id };
  return { id, ref, lang: source.lang, sourceId: source.id, revision: source.version, spanId: id,
    segmentId: annotation.segmentId, start: annotation.start, end: annotation.end,
    surface: annotation.quote, title: source.title, lemma, senseId, constructionId, meaning, build, translations };
}

const items = [
  term("es-storm", "aguantar", endure, futureWe, "We’ll hold out here until the storm lets up.", esBuild, endureTranslations),
  term("es-hold", "aguantar", support, futureWe, "We’ll hold the door in place together.", esBuild, supportTranslations),
  term("es-hold-v2", "aguantar", support, futureWe, "We’ll hold the door in place together.", esBuild, supportTranslations),
  term("es-present", "aguantar", endure, "es/present-indicative-1pl", "We put up with the cold every night.", "Cada noche gives a habitual present reading. Aguantamos can also be simple past."),
  term("es-past", "aguantar", endure, "es/preterite-indicative-1pl", "We put up with the cold last night.", "Anoche locates this event last night. Aguantamos has the same spelling in present and simple past."),
  term("es-train", "llegar", "es/llegar/arrive", futureWe, "We’ll arrive on the last train.", "llegar + -emos carries the same who and when."),
  term("es-door", "abrir", "es/abrir/open", futureWe, "We’ll open the door.", "abrir + -emos marks first-person plural future in this sentence."),
  term("es-recall", "aguantar", endure, futureWe, "We’ll hold out until dawn.", esBuild, endureTranslations),
  term("es-produced-before", "hornear", "es/hornear/bake", futureWe, "We’ll bake bread at dawn."),
  term("es-produce", "guardar", "es/guardar/keep", futureWe, "We’ll keep the letters tomorrow."),
  term("es-ran", "correr", "es/correr/run", "es/preterite-indicative-1sg", "I ran home with wet shoes."),
  term("ar-loan", "أعار", loan, roles, "Maryam lent Salma the book.", arBuild, lendTranslations),
  term("ar-reverse", "أعار", loan, roles, "Salma lent Maryam the book.", "سلمى is the lender in this sentence. مريمَ receives the book.", lendTranslations),
  term("ar-rephrase", "استعار", "ar/استعار/borrow", roles, "Salma borrowed the book from Maryam.", "استعارت names borrowing. سلمى is the borrower and من مريم names the lender."),
  term("ar-prior", "أعار", loan, roles, "Layla lent Huda the notebook."),
  term("ar-recall", "أعار", loan, roles, "Rana lent Huda the pen."),
  term("ar-produced-before", "أعار", loan, roles, "Rana lent Salma the pen."),
  term("ar-produce", "أعار", loan, roles, "Huda lent Maryam the book."),
];
export const OCCURRENCES = freeze(Object.fromEntries(items.map(o => [o.id, o])));

function prompt(id, occurrenceId, skill, question, key, {stimulus, options, accepted = [], wrong = []} = {}) {
  const anchor = OCCURRENCES[occurrenceId];
  const source = resolveOccurrence(anchor.ref).source;
  const line = source.segments.find(s => s.id === anchor.segmentId).text;
  return {id, occurrenceId, anchor, skill, question, text: question, stimulus: stimulus ?? line,
    key, expected: key, accepted: [key, ...accepted], wrong, mode: options ? "choice" : "text",
    ...(options ? {options} : {})};
}

const whoOptions = ["I", "you", "we", "they"];
const whenOptions = ["past", "present", "future"];
const questions = [
  prompt("es-meaning", "es-storm", "meaning", "What do the speakers intend to do?", "hold out", {
    options: ["leave now", "hold out", "hold the door in place"], accepted: ["endure", "wait it out"],
  }),
  prompt("es-hold-meaning", "es-hold", "meaning", "What will they do to the door?", "hold it in place", {
    options: ["hold it in place", "wait it out", "unlock it"],
  }),
  prompt("es-recall", "es-recall", "retrieve", "Recall the Spanish word for “we’ll hold out.”", "aguantaremos", {
    stimulus: "Si el viento vuelve, ___ hasta el alba.", wrong: ["aguantamos", "aguantaré"],
  }),
  prompt("es-prior-who", "es-train", "who", "Who is arriving in this sentence?", "we", {options: whoOptions}),
  prompt("es-prior-when", "es-train", "when", "When does the arrival happen relative to now?", "future", {options: whenOptions}),
  prompt("es-prior-production", "es-produced-before", "produce", "Use hornear to say “we will bake.” Type the missing word.", "hornearemos", {
    stimulus: "Al amanecer ___ pan.", wrong: ["horneamos", "hornearán"],
  }),
  prompt("es-who", "es-door", "who", "Who opens the door?", "we", {options: whoOptions}),
  prompt("es-when", "es-door", "when", "When does the opening happen relative to now?", "future", {options: whenOptions}),
  prompt("es-production", "es-produce", "produce", "Use guardar to say “we will keep.” Type the missing word.", "guardaremos", {
    stimulus: "Mañana ___ las cartas.", wrong: ["guardamos", "guardarán"],
  }),
  prompt("es-present-when", "es-present", "when", "Which time reading fits this sentence?", "present", {options: whenOptions}),
  prompt("es-past-when", "es-past", "when", "Which time reading fits this sentence?", "past", {options: whenOptions}),
  prompt("ar-meaning", "ar-loan", "meaning", "What kind of exchange does أعارت describe?", "lent", {
    options: ["lent", "borrowed", "sold"], accepted: ["she lent", "lending"],
  }),
  prompt("ar-recall", "ar-recall", "retrieve", "Recall the Arabic verb meaning “she lent.” Type the missing word.", "أعارت", {
    stimulus: "___ رنا هدى القلمَ.", wrong: ["باع", "باعت", "استعارت"],
  }),
  prompt("ar-loan-recipient", "ar-loan", "recipient", "Who received the book?", "Salma", {
    options: ["Maryam", "Salma"], accepted: ["سلمى"],
  }),
  prompt("ar-prior-recipient", "ar-prior", "recipient", "Who received the notebook?", "Huda", {
    options: ["Huda", "Layla"], accepted: ["هدى", "Houda"],
  }),
  prompt("ar-prior-production", "ar-produced-before", "produce", "Write a sentence using أعارت: Rana lent Salma the pen.", "أعارت رنا سلمى القلم", {
    stimulus: "رنا · سلمى · القلم", wrong: ["أعارت سلمى رنا القلم"], accepted: ["رنا أعارت سلمى القلم", "أعارت رنا القلم لسلمى", "رنا أعارت القلم لسلمى"],
  }),
  prompt("ar-recipient", "ar-reverse", "recipient", "Who received the book?", "Maryam", {
    options: ["Maryam", "Salma"], accepted: ["مريم", "Mariam"],
  }),
  prompt("ar-rephrase-recipient", "ar-rephrase", "recipient", "Who received the book?", "Salma", {
    options: ["Maryam", "Salma"], accepted: ["سلمى"],
  }),
  prompt("ar-production", "ar-produce", "produce", "Write a sentence using أعارت: Huda lent Maryam the book.", "أعارت هدى مريم الكتاب", {
    stimulus: "مريم · هدى · الكتاب", wrong: ["أعارت مريم هدى الكتاب"], accepted: ["هدى أعارت مريم الكتاب", "أعارت هدى الكتاب لمريم", "هدى أعارت الكتاب لمريم"],
  }),
];
export const PROMPTS = freeze(Object.fromEntries(questions.map(p => [p.id, p])));

// Only the construction, never the Spanish lemma or sense, leads to the fresh verb.
function edge(fromId, from, kind, relation, toId, to, purpose) {
  return {fromId, from, kind, relation, toId, to, purpose};
}
export const GRAPH_ROUTES = freeze({
  es: [
    edge("es-storm", "The refuge · paragraph 2", "realizes_form", "contains this form", "es/form/aguantaremos", "aguantaremos", "Return to this exact mention."),
    edge("es/form/aguantaremos", "aguantaremos", "inflection_of", "is an inflection of", "es/lemma/aguantar", "aguantar", "Recover the dictionary entry."),
    edge("es-storm", "The refuge · paragraph 2", "uses_sense", "uses the sense", endure, "hold out", "Read the promise to endure the storm."),
    edge("es-storm", "aguantaremos in the refuge", "instantiates", "uses this construction", futureWe, "infinitive + -emos", "Identify who and when."),
    edge(futureWe, "infinitive + -emos", "exemplified_by", "also occurs in", "es-door", "Abriremos la puerta.", "Check person and time on a different verb."),
  ],
  ar: [
    edge("ar-loan", "The library · paragraph 2", "realizes_form", "contains this form", "ar/form/أعارت", "أعارت", "Return to the original loan."),
    edge("ar/form/أعارت", "أعارت", "inflection_of", "is an inflection of", "ar/lemma/أعار", "أعار", "Recover the verb for lending."),
    edge("ar-loan", "The library · paragraph 2", "uses_sense", "describes", loan, "lending a book", "Identify the exchange."),
    edge("ar-loan", "Maryam lent Salma the book", "instantiates", "assigns the roles", roles, "lender and recipient", "Track where the book ends up."),
    edge(roles, "lender and recipient", "exemplified_by", "also occur in", "ar-reverse", "أعارت سلمى مريمَ الكتابَ.", "Swapping the people changes who gets the book."),
  ],
  bridge: [
    edge("es/form/corrí", "Corrí", "inflection_of", "is an inflection of", "es/lemma/correr", "correr", "Recover the lemma."),
    edge("es/lemma/correr", "correr", "attested_in", "occurs as Corrí in", "es-ran", "Corrí a casa con los zapatos mojados.", "Retrieve the sentence where the words met."),
    edge("es-ran", "Corrí a casa con los zapatos mojados.", "contains_form", "also contains", "es/form/zapatos", "zapatos", "Find the other word in that same sentence."),
  ],
});
