import {authorMove, authorRelation, demand, line, target} from './authored.mjs';

const books = 'ru/книги/case-number';
const booksNumber = 'ru.reading.knigi-number';
const bookLemma = 'ru/книга/book';
const read = 'ru/читать/read';
const none = 'ru/ни-одной/emphasis';
const nothing = 'ru/ничего/nothing';
const original = '…ничего не читала, ни одной книги…';
const doc = {
  id:'ru/books',edition:1,lang:'ru',script:'Cyrl',register:'literary Russian',dir:'ltr',title:'Ни одной книги',
  provenance:{kind:'authentic excerpt with authored analysis',author:'Fyodor Dostoevsky',work:'Poor Folk',url:'https://rvb.ru/dostoevski/01text/vol1/01.htm',sourceId:'rvb-poor-folk-bookshelf',revision:'rvb-excerpt-20261127-v1',anchor:'knigi-excerpt-one',source:'Nabu/reading/lines.mjs · ru-poor-folk-books (Aligned Reader)',note:'Original excerpt, pronunciation and editorial English rendering retained from the historical edition.'},
  lines:[
    line('source','source','ru',original),
    line('roman','transliteration','ru-Latn','nichevó ne chitála ni odnóy knígi',{convention:'Historical Aligned Reader stress-marked Latin reading aid',dir:'ltr'}),
    line('literal','literal','en','nothing · did not read · not one · book'),
    line('translation','translation','en','…had read nothing, not a single book…'),
    line('grammar','grammar','en','In this negative phrase, not a single book calls for genitive singular.'),
    line('grammar-fr','grammar','fr','Dans ce groupe négatif, le nom est au génitif singulier.')
  ],
  targets:[target(books,'form','form/grammar','книги · choose case and number from context'),
    target(booksNumber,'form','form/grammar','книги · choose singular or plural'),target(bookLemma,'term','word/sense','книга · book'),target(read,'term','word/sense','читать · read'),
    target(none,'construction','discourse','ни одной · emphasize that the number was zero'),target(nothing,'term','word/sense','ничего · nothing')],
  edges:[{from:books,to:bookLemma,type:'inflection_of'}],
  relations:[]
};
const rel = authorRelation(doc);
doc.relations = [
  rel('knigi','morphology',[books,booksNumber,bookLemma],[['source','книги'],['roman','knígi'],['literal','book'],['translation','book'],
    ['source','ни одной','cue'],['source','не читала','cue'],['grammar','genitive singular'],['grammar-fr','génitif singulier']],
    'Книги is genitive singular here. Ни одной means “not a single” in this negative reading context. The letters книги alone also allow nominative or accusative plural.',
    'Ici, книги est au génitif singulier. Ни одной signifie « pas un seul » dans cette phrase négative. Isolée, la forme книги peut aussi être un nominatif ou un accusatif pluriel.',
    {exposureKeys:['ru/knigi/ambiguity','ru/knigi/subject-plural'],alternatives:[{label:'Genitive singular in this passage',cue:'The negative clause and ни одной specify not a single book.'},
      {label:'Nominative plural in a different context',cue:'Книги лежат. The books are the subject of a plural verb.'},
      {label:'Accusative plural in a different context',cue:'Я вижу книги. The books are the direct object of вижу.'}],
    missing:'English book has no overt genitive ending matching this Russian case feature.'}),
  rel('not-a-single','context',[none],[['source','ни одной'],['roman','ni odnóy'],['literal','not one'],['translation','not a single'],['source','не читала','cue']],
    'Ни одной adds emphasis after the negative clause: not even one book.',
    'Ни одной renforce la négation qui précède : pas même un seul livre.'),
  rel('did-not-read','phrase',[read],[['source','не читала'],['roman','ne chitála'],['literal','did not read'],['translation','had read'],['translation','nothing','cue']],
    'Не читала is the negated past form with feminine singular agreement. In the English rendering, nothing carries the negation.',
    'Не читала est une forme négative au passé, au féminin singulier. Dans la traduction anglaise, nothing porte la négation.',
    {missing:'The English verb does not independently mark feminine gender.'}),
  rel('nothing','lexical',[nothing],[['source','ничего'],['roman','nichevó'],['literal','nothing'],['translation','nothing'],['source','не','cue']],
    'Ничего combines with не here to mean “nothing”. The two negatives describe one absence.',
    'Ничего s’emploie ici avec не pour signifier « rien ». Les deux marques expriment une seule négation.')
];
const task = authorMove(doc,books);
const readings = ['Genitive singular','Nominative plural','Accusative plural','The form alone is ambiguous'];
const exercises = [
  task('reveal','reveal',{stimulus:original,prompt:doc.relations[0].explanations.en,discloses:['ru/knigi/ambiguity'],ambiguity:'The explanation supplies the case and number.'}),
  task('contrast','contrast',{stimulus:'A. Нет книги.   B. Книги лежат.',prompt:'Which reading does книги have in sentence B?',
    options:readings,accepted:['Nominative plural'],exposureKeys:['ru/knigi/subject-plural'],hint:'Which word controls the number of лежат?',
    ambiguity:'The choice concerns one context. It does not show that the learner can produce either paradigm.'}),
  task('alone','contrast',{stimulus:'книги',prompt:'The surrounding sentence is unavailable. Which analysis can you justify?',
    options:readings,accepted:['The form alone is ambiguous'],exposureKeys:['ru/knigi/ambiguity'],hint:'Several grammatical roles share this exact spelling.',
    ambiguity:'Recognizing uncertainty in isolation gives no evidence for a particular case in another sentence.'}),
  task('shelf','fresh',{stimulus:'Я ставлю книги на полку.',prompt:'Which reading of книги fits what is being placed?',
    options:['Several books are being put on the shelf.','One book is being put on the shelf.','Several books are doing the placing.'],accepted:['Several books are being put on the shelf.'],hint:'Identify who is placing something and what is being placed.',
    ambiguity:'The response supports recognizing an object reading in this item. Selecting a label does not test generation.'}),
  task('disappeared','fresh',{stimulus:'Со стола исчезли книги.',prompt:'What does the sentence say disappeared?',
    options:['A single book','Several books','The table'],accepted:['Several books'],hint:'Ask what disappeared and look at the verb ending.',
    ambiguity:'A correct reading uses the plural verb and its subject in this new word order.'}),
  task('archived-table','fresh',{stimulus:'Книги лежали на столе.',prompt:'What does книги mean here?',
    options:['The books — more than one book.','Of one book — a single book.'],accepted:['The books — more than one book.'],
    hint:'Look at лежали. This verb is plural.',demands:[demand(booksNumber,'recognition','reading')],
    provenance:{item:'ru-knigi-context-1',revision:'authored-20261127-v1',key:'plural'},
    ambiguity:'The original two-way check distinguishes number. It cannot distinguish nominative plural from accusative plural.'}),
  task('write','use',{stimulusLanguage:'en',stimulus:'A list says that there is not a single book in the bag.',prompt:'Write the complete Russian sentence. Begin «В сумке нет» and use ни одной with книга.',
    accepted:['В сумке нет ни одной книги.','В сумке нет ни одной книги'],wrong:['В сумке нет ни одной книга.'],
    hint:'The noun and the agreeing form must fit the negative absence construction.',
    ambiguity:'The requested noun phrase and frame constrain the response. It supports this written construction only.'}),
  task('plural','use',{stimulusLanguage:'en',stimulus:'There are books lying on the chair.',prompt:'Write a Russian sentence beginning «На стуле» using лежать and книга. Put the subject last.',
    accepted:['На стуле лежат книги.','На стуле лежат книги'],wrong:['На стуле лежит книги.'],
    hint:'The number of the verb must agree with its subject.',
    ambiguity:'The written sentence combines subject case with plural agreement. It cannot isolate which cue the learner relied on.'})
];
export default {documents:[doc],exercises};
