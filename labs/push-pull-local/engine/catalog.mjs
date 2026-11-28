/**
 * Standalone reading catalog, not the production language registry.
 *
 * There are two authored reading checks per explicit language below. All passages
 * except the identified Poor Folk excerpt are authored examples. All questions,
 * choices, glosses and explanations are authored; independent language review is
 * pending. A correct choice is evidence for that item, not language proficiency.
 * The legacy Poor Folk source/item content is preserved for session continuity.
 */
export const CATALOG_VERSION = 'nabu-reading-catalog-2026-11-27-v1';

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

export const LANGUAGE_REGISTRY = freeze([
  { id: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
  { id: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl' },
  { id: 'zh', name: 'Mandarin Chinese', nativeName: '中文', dir: 'ltr' },
  { id: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr' },
  { id: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr' },
  { id: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr' },
  { id: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr' },
  { id: 'de', name: 'German', nativeName: 'Deutsch', dir: 'ltr' },
  { id: 'ko', name: 'Korean', nativeName: '한국어', dir: 'ltr' },
  { id: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr' },
  { id: 'it', name: 'Italian', nativeName: 'Italiano', dir: 'ltr' },
  { id: 'pt', name: 'Portuguese', nativeName: 'Português', dir: 'ltr' }
]);

const AUTHORED_REVISION = 'authored-2026-11-27-v1';
const AUTHORED_LABEL = 'Authored example. Independent language review pending.';
const choice = (id, label) => ({ id, label });

function passageAt(text, target) {
  const start = text.indexOf(target);
  if (!target || start < 0 || text.indexOf(target, start + target.length) >= 0) {
    throw new Error('Catalog passage must contain one exact target occurrence');
  }
  return { before: text.slice(0, start), target, after: text.slice(start + target.length) };
}

function authoredCase({ id, language, title, text, target, gloss, cue, explanation,
  skill, exercise, choices, answerKey }) {
  const source = {
    language,
    sourceId: `authored-${id}`,
    revision: AUTHORED_REVISION,
    anchor: `occurrence-${id}`
  };
  return {
    id, language, title, source, passage: passageAt(text, target), gloss, cue,
    explanation, sourceLabel: AUTHORED_LABEL,
    item: {
      id: `check-${id}`, revision: AUTHORED_REVISION, source,
      modality: 'reading', skill,
      prompt: `${exercise.sentence} ${exercise.question}`,
      choices, answerKey, authored: true
    },
    exercise
  };
}

// Exact delivered UI identity and item content; do not silently revise these.
const LEGACY_SOURCE = {
  language: 'ru', sourceId: 'rvb-poor-folk-bookshelf',
  revision: 'rvb-excerpt-20261127-v1', anchor: 'knigi-excerpt-one'
};
const LEGACY_ITEM = {
  id: 'ru-knigi-context-1', revision: 'authored-20261127-v1', source: LEGACY_SOURCE,
  modality: 'reading', skill: 'ru.reading.knigi-number',
  prompt: 'Книги лежали на столе. What does книги mean here?',
  choices: [
    choice('plural', 'The books — more than one book.'),
    choice('singular', 'Of one book — a single book.')
  ],
  answerKey: 'plural', authored: true
};

export const CASES = freeze([
  authoredCase({
    id: 'en-river-bank', language: 'en', title: 'A word, two meanings',
    text: 'We sat on the bank beside the river.', target: 'bank',
    gloss: 'The edge of a river.', cue: 'beside the river',
    explanation: 'The river supplies the context: bank names the land at its edge here.',
    skill: 'en.reading.bank-in-context',
    exercise: {
      sentence: 'After the rain, the river overflowed its bank.', target: 'bank',
      question: 'What does bank mean in this sentence?',
      hint: 'Look at what overflowed: the river.',
      explanation: 'Here bank means the edge of the river. The water rose beyond it.'
    },
    choices: [choice('river-edge', 'The edge of a river.'), choice('financial-bank', 'A financial institution.')],
    answerKey: 'river-edge'
  }),
  authoredCase({
    id: 'en-left-direction', language: 'en', title: 'Find the direction',
    text: 'At the next street, turn left.', target: 'left',
    gloss: 'Toward the side opposite right.', cue: 'turn',
    explanation: 'Turn introduces a direction. Left names the direction in this instruction.',
    skill: 'en.reading.left-in-context',
    exercise: {
      sentence: 'Please use the door on the left.', target: 'left',
      question: 'What does left mean here?',
      hint: 'The phrase on the left tells you where the door is.',
      explanation: 'Left names a side, opposite right. It does not describe someone departing.'
    },
    choices: [choice('departed', 'Went away.'), choice('direction', 'The side opposite right.')],
    answerKey: 'direction'
  }),
  authoredCase({
    id: 'ar-she-pronoun', language: 'ar', title: 'Follow the pronoun',
    text: 'ليلى طبيبة. هي تعمل هنا.', target: 'هي',
    gloss: 'She.', cue: 'ليلى',
    explanation: 'هي is the feminine singular pronoun. It refers to Layla in this passage.',
    skill: 'ar.reading.feminine-pronoun',
    exercise: {
      sentence: 'هذه أختي. هي تدرس العربية.', target: 'هي',
      question: 'Which English pronoun matches هي here?',
      hint: 'أختي means my sister.',
      explanation: 'هي means she and refers to the sister introduced in the first sentence.'
    },
    choices: [choice('he', 'He.'), choice('she', 'She.')], answerKey: 'she'
  }),
  authoredCase({
    id: 'ar-books-number', language: 'ar', title: 'Count the books',
    text: 'على الطاولة ثلاثة كتب.', target: 'كتب',
    gloss: 'Books.', cue: 'ثلاثة',
    explanation: 'ثلاثة means three. In this phrase, كتب is the plural noun books.',
    skill: 'ar.reading.books-number',
    exercise: {
      sentence: 'اشتريت خمسة كتب.', target: 'كتب',
      question: 'Does كتب refer to one book or multiple books here?',
      hint: 'خمسة means five.',
      explanation: 'The sentence says five books were bought, so كتب refers to multiple books.'
    },
    choices: [choice('multiple', 'Multiple books.'), choice('one', 'One book.')], answerKey: 'multiple'
  }),
  authoredCase({
    id: 'zh-two-volumes', language: 'zh', title: 'Read the quantity',
    text: '我买了两本书。', target: '两本',
    gloss: 'Two, counting books.', cue: '两 + 本',
    explanation: '两 gives the number two; 本 is the measure word used with books in this phrase.',
    skill: 'zh.reading.two-books',
    exercise: {
      sentence: '他借了两本词典。', target: '两本',
      question: 'How many dictionaries did he borrow?',
      hint: '两 supplies the number; 词典 means dictionary.',
      explanation: '两 means two here. The sentence says he borrowed two dictionaries.'
    },
    choices: [choice('two', 'Two dictionaries.'), choice('one', 'One dictionary.')], answerKey: 'two'
  }),
  authoredCase({
    id: 'zh-yesterday', language: 'zh', title: 'Place the event in time',
    text: '我昨天去了图书馆。', target: '昨天',
    gloss: 'Yesterday.', cue: '昨天',
    explanation: '昨天 places the library visit on the day before today.',
    skill: 'zh.reading.yesterday',
    exercise: {
      sentence: '昨天她在家看书。', target: '昨天',
      question: 'When was she reading at home?',
      hint: '昨天 is the time expression at the start of the sentence.',
      explanation: '昨天 means yesterday. It places the reading on the day before today.'
    },
    choices: [choice('tomorrow', 'Tomorrow.'), choice('yesterday', 'Yesterday.')], answerKey: 'yesterday'
  }),
  authoredCase({
    id: 'fr-tomorrow', language: 'fr', title: 'The next day',
    text: 'Nous allons au marché demain.', target: 'demain',
    gloss: 'Tomorrow.', cue: 'demain',
    explanation: 'Demain places the trip to the market on the day after today.',
    skill: 'fr.reading.tomorrow',
    exercise: {
      sentence: 'Le train part demain matin.', target: 'demain',
      question: 'When does the train leave?',
      hint: 'Matin means morning; demain tells you which day.',
      explanation: 'Demain matin means tomorrow morning.'
    },
    choices: [choice('tomorrow', 'Tomorrow morning.'), choice('yesterday', 'Yesterday morning.')], answerKey: 'tomorrow'
  }),
  authoredCase({
    id: 'fr-negation', language: 'fr', title: 'Notice the negative',
    text: 'Paul ne boit pas de café.', target: 'ne boit pas',
    gloss: 'Does not drink.', cue: 'ne … pas',
    explanation: 'Ne and pas surround the verb here and make the statement negative.',
    skill: 'fr.reading.ne-pas',
    exercise: {
      sentence: 'Léa ne mange pas de viande.', target: 'ne mange pas',
      question: 'What does this sentence say about Léa?',
      hint: 'The verb mange is between ne and pas.',
      explanation: 'Ne mange pas means does not eat. The sentence says Léa does not eat meat.'
    },
    choices: [choice('eats', 'She eats meat.'), choice('not-eats', 'She does not eat meat.')], answerKey: 'not-eats'
  }),
  {
    id: 'ru-poor-folk-books', language: 'ru', title: 'Dostoevsky · Poor Folk',
    source: LEGACY_SOURCE,
    passage: { before: '…ничего не читала, ни одной ', target: 'книги', after: '…' },
    gloss: '“not a single book”', cue: 'ни одной',
    explanation: 'These surrounding words supply the clue. Here книги is genitive singular. The same spelling can mean plural “books” in another sentence.',
    sourceLabel: 'Authentic excerpt from Poor Folk. Authored reading check and explanations; independent language review pending.',
    sourceUrl: 'https://rvb.ru/dostoevski/01text/vol1/01.htm',
    item: LEGACY_ITEM,
    exercise: {
      sentence: 'Книги лежали на столе.', target: 'Книги',
      question: 'What does книги mean here?',
      hint: 'Look at лежали. This verb is plural.',
      explanation: 'The books are the subject: “The books lay on the table.” Книги is plural here.'
    }
  },
  authoredCase({
    id: 'ru-tomorrow', language: 'ru', title: 'Read the time word',
    text: 'Мы вернёмся завтра.', target: 'завтра',
    gloss: 'Tomorrow.', cue: 'завтра',
    explanation: 'Завтра says the return will happen on the day after today.',
    skill: 'ru.reading.tomorrow',
    exercise: {
      sentence: 'Завтра Анна поедет в город.', target: 'Завтра',
      question: 'When will Anna go to the city?',
      hint: 'Завтра is the time word at the start of the sentence.',
      explanation: 'Завтра means tomorrow. Anna will go to the city tomorrow.'
    },
    choices: [choice('today', 'Today.'), choice('tomorrow', 'Tomorrow.')], answerKey: 'tomorrow'
  }),
  authoredCase({
    id: 'es-letter', language: 'es', title: 'Choose the contextual meaning',
    text: 'Marta recibió una carta de su hermana.', target: 'carta',
    gloss: 'A letter.', cue: 'recibió … de su hermana',
    explanation: 'Marta received it from her sister. Carta means a letter in this context.',
    skill: 'es.reading.carta-in-context',
    exercise: {
      sentence: 'El cartero entregó una carta para Luis.', target: 'carta',
      question: 'What did the mail carrier deliver for Luis?',
      hint: 'Cartero means mail carrier; entregó means delivered.',
      explanation: 'Here carta means a letter delivered by the mail carrier.'
    },
    choices: [choice('letter', 'A letter.'), choice('menu', 'A restaurant menu.')], answerKey: 'letter'
  }),
  authoredCase({
    id: 'es-no-hay', language: 'es', title: 'What is missing?',
    text: 'No hay pan en la cocina.', target: 'No hay',
    gloss: 'There is no.', cue: 'No + hay',
    explanation: 'Hay introduces what is present. No makes this statement negative: there is no bread.',
    skill: 'es.reading.no-hay',
    exercise: {
      sentence: 'No hay leche en la nevera.', target: 'No hay',
      question: 'What does the sentence say about the milk?',
      hint: 'Leche means milk; no hay says it is absent.',
      explanation: 'There is no milk in the refrigerator.'
    },
    choices: [choice('present', 'There is milk in the refrigerator.'), choice('absent', 'There is no milk in the refrigerator.')], answerKey: 'absent'
  }),
  authoredCase({
    id: 'tr-yesterday', language: 'tr', title: 'Find the day',
    text: 'Dün parka gittim.', target: 'Dün',
    gloss: 'Yesterday.', cue: 'Dün',
    explanation: 'Dün places the trip to the park on the day before today.',
    skill: 'tr.reading.yesterday',
    exercise: {
      sentence: 'Dün Ayşe kitap okudu.', target: 'Dün',
      question: 'When did Ayşe read?',
      hint: 'Dün supplies the time at the start of the sentence.',
      explanation: 'Dün means yesterday. Ayşe read yesterday.'
    },
    choices: [choice('tomorrow', 'Tomorrow.'), choice('yesterday', 'Yesterday.')], answerKey: 'yesterday'
  }),
  authoredCase({
    id: 'tr-three', language: 'tr', title: 'The number gives the quantity',
    text: 'Masada üç kitap var.', target: 'üç kitap',
    gloss: 'Three books.', cue: 'üç',
    explanation: 'Üç means three. The numeral gives the quantity even though kitap has no plural suffix here.',
    skill: 'tr.reading.three-objects',
    exercise: {
      sentence: 'Çantada üç defter var.', target: 'üç defter',
      question: 'How many notebooks are in the bag?',
      hint: 'Üç gives the number; defter means notebook.',
      explanation: 'Üç defter means three notebooks.'
    },
    choices: [choice('three', 'Three notebooks.'), choice('one', 'One notebook.')], answerKey: 'three'
  }),
  authoredCase({
    id: 'de-without', language: 'de', title: 'One word changes the relation',
    text: 'Ich trinke Tee ohne Zucker.', target: 'ohne',
    gloss: 'Without.', cue: 'ohne Zucker',
    explanation: 'Ohne Zucker means without sugar. Ohne marks what is absent.',
    skill: 'de.reading.ohne',
    exercise: {
      sentence: 'Er geht ohne Jacke nach draußen.', target: 'ohne',
      question: 'How does he go outside?',
      hint: 'Jacke means jacket; ohne says it is absent.',
      explanation: 'Ohne Jacke means without a jacket.'
    },
    choices: [choice('with-jacket', 'With a jacket.'), choice('without-jacket', 'Without a jacket.')], answerKey: 'without-jacket'
  }),
  authoredCase({
    id: 'de-tomorrow', language: 'de', title: 'When does it happen?',
    text: 'Morgen besuchen wir das Museum.', target: 'Morgen',
    gloss: 'Tomorrow.', cue: 'Morgen besuchen wir',
    explanation: 'Morgen is a time adverb here. It places the museum visit on the day after today.',
    skill: 'de.reading.tomorrow',
    exercise: {
      sentence: 'Der Kurs beginnt morgen.', target: 'morgen',
      question: 'When does the course begin?',
      hint: 'Morgen supplies the time for beginnt, begins.',
      explanation: 'Morgen means tomorrow in this sentence.'
    },
    choices: [choice('tomorrow', 'Tomorrow.'), choice('yesterday', 'Yesterday.')], answerKey: 'tomorrow'
  }),
  authoredCase({
    id: 'ko-two-books', language: 'ko', title: 'Count with the book counter',
    text: '가방에 책이 두 권 있어요.', target: '두 권',
    gloss: 'Two books, counted as volumes.', cue: '두 + 권',
    explanation: '두 gives the number two. 권 is the counter used for books in this sentence.',
    skill: 'ko.reading.two-books',
    exercise: {
      sentence: '저는 책을 두 권 빌렸어요.', target: '두 권',
      question: 'How many books did the speaker borrow?',
      hint: '두 gives the number; 권 counts the books.',
      explanation: '두 권 means two volumes. The speaker borrowed two books.'
    },
    choices: [choice('one', 'One book.'), choice('two', 'Two books.')], answerKey: 'two'
  }),
  authoredCase({
    id: 'ko-yesterday', language: 'ko', title: 'Locate the event in time',
    text: '어제 친구를 만났어요.', target: '어제',
    gloss: 'Yesterday.', cue: '어제',
    explanation: '어제 places the meeting with a friend on the day before today.',
    skill: 'ko.reading.yesterday',
    exercise: {
      sentence: '어제 비가 왔어요.', target: '어제',
      question: 'When did it rain?',
      hint: '어제 is the time word at the start of the sentence.',
      explanation: '어제 means yesterday. It rained yesterday.'
    },
    choices: [choice('yesterday', 'Yesterday.'), choice('tomorrow', 'Tomorrow.')], answerKey: 'yesterday'
  }),
  authoredCase({
    id: 'ja-yesterday', language: 'ja', title: 'Read the time expression',
    text: '昨日、図書館に行きました。', target: '昨日',
    gloss: 'Yesterday.', cue: '昨日',
    explanation: '昨日 places the library visit on the day before today.',
    skill: 'ja.reading.yesterday',
    exercise: {
      sentence: '昨日、友だちと映画を見ました。', target: '昨日',
      question: 'When did the speaker watch a film with a friend?',
      hint: '昨日 supplies the time for the sentence.',
      explanation: '昨日 means yesterday. The film was watched yesterday.'
    },
    choices: [choice('yesterday', 'Yesterday.'), choice('tomorrow', 'Tomorrow.')], answerKey: 'yesterday'
  }),
  authoredCase({
    id: 'ja-three-books', language: 'ja', title: 'Read a book quantity',
    text: '机の上に本が三冊あります。', target: '三冊',
    gloss: 'Three books, counted as volumes.', cue: '三 + 冊',
    explanation: '三 gives the number three. 冊 is the counter used for books here.',
    skill: 'ja.reading.three-books',
    exercise: {
      sentence: '本を三冊借りました。', target: '三冊',
      question: 'How many books were borrowed?',
      hint: '三 gives the number; 冊 counts the books.',
      explanation: '三冊 means three volumes. Three books were borrowed.'
    },
    choices: [choice('one', 'One book.'), choice('three', 'Three books.')], answerKey: 'three'
  }),
  authoredCase({
    id: 'it-negation', language: 'it', title: 'Read the negative statement',
    text: 'Non bevo caffè.', target: 'Non bevo',
    gloss: 'I do not drink.', cue: 'Non',
    explanation: 'Non before bevo makes the statement negative: I do not drink coffee.',
    skill: 'it.reading.non',
    exercise: {
      sentence: 'Non mangio carne.', target: 'Non mangio',
      question: 'What does the speaker say?',
      hint: 'Non makes the statement negative; carne means meat.',
      explanation: 'Non mangio carne means I do not eat meat.'
    },
    choices: [choice('not-eat', 'I do not eat meat.'), choice('eat', 'I eat meat.')], answerKey: 'not-eat'
  }),
  authoredCase({
    id: 'it-tomorrow', language: 'it', title: 'Read the next-day plan',
    text: 'Partiamo domani.', target: 'domani',
    gloss: 'Tomorrow.', cue: 'domani',
    explanation: 'Domani places the departure on the day after today.',
    skill: 'it.reading.tomorrow',
    exercise: {
      sentence: 'Il negozio apre domani.', target: 'domani',
      question: 'When does the shop open?',
      hint: 'Domani gives the day when the shop opens.',
      explanation: 'Domani means tomorrow. The shop opens tomorrow.'
    },
    choices: [choice('yesterday', 'Yesterday.'), choice('tomorrow', 'Tomorrow.')], answerKey: 'tomorrow'
  }),
  authoredCase({
    id: 'pt-three', language: 'pt', title: 'Read a quantity',
    text: 'Ela comprou três livros.', target: 'três livros',
    gloss: 'Three books.', cue: 'três',
    explanation: 'Três means three. Livros is the plural noun books.',
    skill: 'pt.reading.three-objects',
    exercise: {
      sentence: 'Há três cadeiras na sala.', target: 'três cadeiras',
      question: 'How many chairs are in the room?',
      hint: 'Três gives the number; cadeiras means chairs.',
      explanation: 'Três cadeiras means three chairs.'
    },
    choices: [choice('one', 'One chair.'), choice('three', 'Three chairs.')], answerKey: 'three'
  }),
  authoredCase({
    id: 'pt-negation', language: 'pt', title: 'Follow the negative word',
    text: 'Eu não bebo café.', target: 'não bebo',
    gloss: 'Do not drink.', cue: 'não',
    explanation: 'Não makes the statement negative: the speaker does not drink coffee.',
    skill: 'pt.reading.nao',
    exercise: {
      sentence: 'Ela não come carne.', target: 'não come',
      question: 'What does the sentence say about her?',
      hint: 'Não makes the statement negative; carne means meat.',
      explanation: 'Não come carne means does not eat meat.'
    },
    choices: [choice('not-eat', 'She does not eat meat.'), choice('eat', 'She eats meat.')], answerKey: 'not-eat'
  })
]);

const SOURCE_FIELDS = ['language', 'sourceId', 'revision', 'anchor'];
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const RESERVED_IDS = new Set(['__proto__', 'prototype', 'constructor']);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const safeId = value => nonempty(value) && ID_PATTERN.test(value) && !RESERVED_IDS.has(value);
const sameSource = (a, b) => SOURCE_FIELDS.every(key => a?.[key] === b?.[key]);
const sourceIdentity = source => JSON.stringify(SOURCE_FIELDS.map(key => source[key]));
const occurrences = (text, target) => target ? text.split(target).length - 1 : 0;
const normalized = text => text.normalize('NFC').replace(/\s+/gu, ' ').trim();

/**
 * Validate coverage and the bindings that let a response return to one occurrence.
 * A new registry language without a case is an error, never implicit coverage.
 * This checks the explicit standalone catalog only; it is not linguistic review.
 */
export function assertCatalogCoverage(registry = LANGUAGE_REGISTRY, cases = CASES) {
  const fail = message => { throw new Error(`Catalog validation: ${message}`); };
  if (!Array.isArray(registry) || registry.length === 0) fail('registry must be a nonempty array');
  if (!Array.isArray(cases) || cases.length === 0) fail('cases must be a nonempty array');
  const languages = new Map();
  for (const language of registry) {
    if (!language || !safeId(language.id)) fail('invalid registry language id');
    if (languages.has(language.id)) fail(`duplicate registry language ${language.id}`);
    if (!nonempty(language.name) || !nonempty(language.nativeName)) fail(`missing language label for ${language.id}`);
    if (!['ltr', 'rtl'].includes(language.dir)) fail(`invalid direction for ${language.id}`);
    languages.set(language.id, 0);
  }
  const caseIds = new Set();
  const sourceIds = new Set();
  const itemIds = new Set();
  for (const entry of cases) {
    if (!entry || !safeId(entry.id)) fail('invalid case id');
    if (caseIds.has(entry.id)) fail(`duplicate case identity ${entry.id}`);
    caseIds.add(entry.id);
    if (!languages.has(entry.language)) fail(`unregistered language for ${entry.id}`);
    languages.set(entry.language, languages.get(entry.language) + 1);
    for (const field of ['title', 'gloss', 'cue', 'explanation', 'sourceLabel']) {
      if (!nonempty(entry[field])) fail(`missing ${field} for ${entry.id}`);
    }
    if (!entry.source || !SOURCE_FIELDS.every(field => safeId(entry.source[field]))) {
      fail(`invalid source binding or anchor for ${entry.id}`);
    }
    if (entry.source.language !== entry.language) fail(`source language mismatch for ${entry.id}`);
    const sourceId = sourceIdentity(entry.source);
    if (sourceIds.has(sourceId)) fail(`duplicate source identity for ${entry.id}`);
    sourceIds.add(sourceId);
    if (entry.sourceUrl !== undefined) {
      let url;
      try { url = new URL(entry.sourceUrl); } catch { fail(`invalid source URL for ${entry.id}`); }
      if (!['https:', 'http:'].includes(url.protocol)) fail(`invalid source URL protocol for ${entry.id}`);
    }
    const passage = entry.passage;
    if (!passage || typeof passage.before !== 'string' || typeof passage.after !== 'string' || !nonempty(passage.target)) {
      fail(`invalid passage span for ${entry.id}`);
    }
    const text = passage.before + passage.target + passage.after;
    if (occurrences(text, passage.target) !== 1) fail(`ambiguous passage target for ${entry.id}`);
    const exercise = entry.exercise;
    if (!exercise || !['sentence', 'target', 'question', 'hint', 'explanation'].every(field => nonempty(exercise[field]))) {
      fail(`invalid exercise content for ${entry.id}`);
    }
    if (occurrences(exercise.sentence, exercise.target) !== 1) fail(`missing or ambiguous exercise target for ${entry.id}`);
    if (normalized(exercise.sentence) === normalized(text)) fail(`exercise must use a different sentence for ${entry.id}`);
    const item = entry.item;
    if (!item || !safeId(item.id) || !safeId(item.revision)) fail(`invalid item identity for ${entry.id}`);
    const itemId = JSON.stringify([item.id, item.revision]);
    if (itemIds.has(itemId)) fail(`duplicate item identity for ${entry.id}`);
    itemIds.add(itemId);
    if (!sameSource(item.source, entry.source)) fail(`item source binding mismatch for ${entry.id}`);
    if (item.modality !== 'reading' || item.authored !== true) fail(`item must be an authored reading check for ${entry.id}`);
    if (!nonempty(item.skill) || !nonempty(item.prompt)) fail(`missing item skill or prompt for ${entry.id}`);
    if (!item.prompt.includes(exercise.sentence) || !item.prompt.includes(exercise.question)) {
      fail(`item prompt must bind the displayed sentence and question for ${entry.id}`);
    }
    if (!Array.isArray(item.choices) || item.choices.length < 2 || item.choices.length > 3) {
      fail(`item must have two or three choices for ${entry.id}`);
    }
    const choiceIds = new Set();
    const choiceLabels = new Set();
    for (const answer of item.choices) {
      if (!answer || !safeId(answer.id) || !nonempty(answer.label)) fail(`invalid choice for ${entry.id}`);
      if (choiceIds.has(answer.id)) fail(`duplicate choice key for ${entry.id}`);
      if (choiceLabels.has(normalized(answer.label))) fail(`duplicate choice label for ${entry.id}`);
      choiceIds.add(answer.id);
      choiceLabels.add(normalized(answer.label));
    }
    if (!choiceIds.has(item.answerKey)) fail(`answer key does not identify one choice for ${entry.id}`);
  }
  const missing = [...languages].filter(([, count]) => count === 0).map(([id]) => id);
  if (missing.length) fail(`missing fixtures for registry languages: ${missing.join(', ')}`);
  return {
    version: CATALOG_VERSION,
    scope: 'standalone-explicit-language-registry',
    languages: languages.size,
    cases: cases.length,
    perLanguage: Object.fromEntries(languages)
  };
}

// Stop early if an edited catalog cannot safely bind its visible checks.
assertCatalogCoverage();
