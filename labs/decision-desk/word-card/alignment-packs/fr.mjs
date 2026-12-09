import {authorMove, authorRelation, line, target} from './authored.mjs';

const negation = 'fr/ne-pas/negation';
const drink = 'fr/boire/drink';
const coffee = 'fr/café/coffee';
const paul = 'fr/paul/name';
const original = 'Paul ne boit pas de café.';
const doc = {
  id: 'fr/negation', edition: 1, lang: 'fr', script: 'Latn', register: 'standard written French', dir: 'ltr',
  title: 'Paul ne boit pas de café.',
  provenance: {kind:'authored example', sourceId:'authored-fr-negation', revision:'authored-2026-11-27-v1',anchor:'occurrence-fr-negation',source:'Nabu/reading/lines.mjs · fr-negation (Aligned Reader)', note:'Original and natural translation recovered. Additional glosses, explanations and tasks are authored for this edition.'},
  lines: [
    line('source','source','fr',original),
    line('literal','literal','en','Paul · NEG · drinks · NEG · coffee'),
    line('translation','translation','en','Paul does not drink coffee.'),
    line('grammar','grammar','en','The two negative markers surround the finite verb.'),
    line('grammar-fr','grammar','fr','Les deux marques de négation encadrent le verbe conjugué.')
  ],
  targets: [target(negation,'construction','form/grammar','Standard ne … pas negation'),
    target(drink,'term','word/sense','boire · drink'), target(coffee,'term','word/sense','café · coffee'),
    target(paul,'term','word/sense','Paul')],
  relations: []
};
const rel = authorRelation(doc);
doc.relations = [
  rel('ne-pas','syntax',[negation],[
    ['source','ne'],['source','pas'],
    {line:'literal',start:7,end:10,quote:'NEG',role:'meaning'}, {line:'literal',start:22,end:25,quote:'NEG',role:'meaning'},
    ['translation','does not'],['grammar','two negative markers'],['grammar-fr','deux marques de négation']
  ],'Ne and pas work together around boit. They negate the drinking. The English words “does not” translate the pair.',
  'Ne et pas encadrent boit et forment ensemble la négation. Les deux éléments se traduisent ici par « does not ».',{exposureKeys:['fr/negative-markers']}),
  rel('boit','morphology',[drink],[['source','boit'],['literal','drinks'],['translation','drink'],['grammar','finite verb'],['grammar-fr','verbe conjugué']],
    'Boit is the present form of boire with Paul as subject. The natural English line uses drink after does.',
    'Boit est la forme de boire au présent avec Paul pour sujet. En anglais, après does, le verbe reste à la base verbale.'),
  rel('de-cafe','phrase',[coffee],[['source','de café'],['literal','coffee'],['translation','coffee']],
    'De café is the complete noun phrase here. English uses bare coffee after the negated verb.',
    'De café est ici le groupe nominal entier. La traduction anglaise emploie coffee sans déterminant.',
    {missing:'There is no independently aligned English word for de in this sentence.'}),
  rel('paul','lexical',[paul],[['source','Paul'],['literal','Paul'],['translation','Paul']],
    'Paul is the person who does not drink coffee.', 'Paul est la personne qui ne boit pas de café.')
];
const task = authorMove(doc,negation);
const exercises = [
  task('reveal','reveal',{stimulus:original,prompt:doc.relations[0].explanations.en,discloses:doc.relations[0].exposureKeys,ambiguity:'Reading a supplied explanation gives no evidence of independent recognition.'}),
  task('contrast','contrast',{stimulus:'A. Léa ferme la porte.   B. Léa ne ferme pas la porte.',prompt:'Which sentence denies that Léa closes the door?',
    options:['A','B','Both'],accepted:['B'],hint:'Find the two pieces around ferme.',
    ambiguity:'A forced choice identifies polarity in this contrast. It does not test spelling or production.'}),
  task('train','fresh',{stimulus:'Le train ne part pas ce soir.',prompt:'Which message agrees with the notice?',
    options:['The train departs tonight.','There is no departure tonight.','The train will never depart again.'],accepted:['There is no departure tonight.'],
    hint:'Look for what ne and pas put in the negative.',
    ambiguity:'This answer identifies the negated event in one timetable sentence.'}),
  task('door','fresh',{stimulus:'La porte ne reste pas ouverte.',prompt:'Which statement agrees with the sign?',
    options:['The door stays open.','The door does not stay open.','The door will never open.'],accepted:['The door does not stay open.'],
    hint:'Read reste ouverte together and check its polarity.',
    ambiguity:'This is another written polarity check. It does not show oral comprehension.'}),
  task('archived-meat','fresh',{stimulus:'Léa ne mange pas de viande.',prompt:'What does this sentence say about Léa?',
    options:['She eats meat.','She does not eat meat.'],accepted:['She does not eat meat.'],hint:'The verb mange is between ne and pas.',
    provenance:{item:'check-fr-negation',revision:'authored-2026-11-27-v1',key:'not-eats'},
    ambiguity:'The archived answer key identifies the polarity of this one statement.'}),
  task('second-marker','contrast',{stimulus:'Le musée ne ferme ___ ce soir.',prompt:'Complete the ordinary written negation meaning that the museum does not close tonight.',
    responseLanguage:'fr',skill:'recall',modality:'writing',accepted:['pas'],wrong:['ne'],hint:'Supply the negative marker that follows the finite verb.',
    exposureKeys:['fr/negative-markers'],
    ambiguity:'This is retrieval of one marker in a supplied frame.'}),
  task('message','use',{stimulus:'Je travaille dimanche.',prompt:'Write the negative version of this message in standard French. Keep the same words and add ne and pas.',
    accepted:['Je ne travaille pas dimanche.','Je ne travaille pas dimanche'],wrong:['Je travaille dimanche.','Je pas travaille dimanche.'],
    hint:'Place one marker on either side of the conjugated verb.',
    ambiguity:'This constrained edit tests written placement on a new verb, with both marker names supplied.'}),
  task('shop','use',{stimulus:'La boutique livre ici.',prompt:'Write a full French sentence denying that the shop delivers here. Keep the given subject, verb and location.',
    accepted:['La boutique ne livre pas ici.','La boutique ne livre pas ici'],wrong:['La boutique livre ici.'],
    hint:'Standard written French uses two negative markers.',
    ambiguity:'The frame supplies the vocabulary. A match supports written negation in this sentence.'})
];
export default {documents:[doc],exercises};
