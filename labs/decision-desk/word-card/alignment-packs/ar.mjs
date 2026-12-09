import {OCCURRENCES, PROMPTS, resolveOccurrence} from '../content.mjs';
import {authorMove, authorRelation, demand, line, target} from './authored.mjs';

// These are the exact edition, occurrence, and answer fixtures used by the
// existing word card, including Maryam's and the book's original case marks.
const anchor = OCCURRENCES['ar-loan'];
const established = resolveOccurrence(anchor.ref);
if (established.status !== 'located') throw new Error('Verified Arabic loan edition unavailable');
const original = established.source.segments.find(segment => segment.id === anchor.segmentId).text;
const roles = anchor.constructionId;
const lend = anchor.senseId;
const form = 'ar/form/أعارت';
const lemma = 'ar/lemma/أعار';
const agreement = 'ar/أعارت/feminine-agreement';
const book = 'ar/كتاب/book';
const doc = {
  id:anchor.sourceId,edition:anchor.revision,lang:anchor.lang,script:'Arab',register:'Modern Standard Arabic',dir:'rtl',title:anchor.title,
  provenance:{kind:'authored example',source:'word-card/content.mjs · ar/shelf, edition 1, segment loan, occurrence ar-loan',ref:anchor.ref,
    note:'Reuses the existing passage, transfer prompts and accepted Arabic production variants. The Latin rendering and grammar ranges are authored for this slice.'},
  lines:[
    line('source','source','ar',original,{dir:'rtl'}),
    line('roman','transliteration','ar-Latn','ʾaʿārat Maryamu Salmā al-kitāba.',{convention:'Nabu MSA scholarly transliteration with long vowels and written case endings; article shown as al-',dir:'ltr'}),
    line('literal','literal','en','lent · Maryam · Salma · the book'),
    line('translation','translation','en',anchor.meaning),
    line('grammar','grammar','en','The lender is the subject. The recipient receives the book. The verb agrees in gender.'),
    line('grammar-fr','grammar','fr','Le sujet prête le livre. La destinataire le reçoit. Le verbe porte un accord en genre.')
  ],
  targets:[target(roles,'construction','sentence structure','Loan roles · who receives the book'),target(lend,'term','word/sense','أعار · lend'),
    target(form,'form','form/grammar','أعارت · feminine singular past'),target(lemma,'term','word/sense','أعار · lemma'),
    target(agreement,'form','form/grammar','Feminine singular agreement'),target(book,'term','word/sense','كتاب · book')],
  edges:[{from:form,to:lemma,type:'inflection_of'}],
  relations:[]
};
const rel = authorRelation(doc);
doc.relations = [
  rel('recipient','syntax',[roles],[['source','سلمى'],['roman','Salmā'],['literal','Salma'],['translation','Salma'],
    ['source','أعارت','cue'],['source','مريمُ','cue'],['grammar','recipient'],['grammar-fr','destinataire']],
    'Salma receives the book. The lending verb establishes the event, and the marked subject Maryam is the lender.',
    'Salma reçoit le livre. Le verbe indique un prêt et مريمُ, sujet marqué au nominatif, désigne la personne qui prête.',{exposureKeys:['ar/loan/recipient-salma']}),
  rel('verb','lexical',[lend,form],[['source',anchor.surface],['roman','ʾaʿārat'],['literal','lent'],['translation','lent']],
    'أعارت means “lent” here. Its subject follows the verb in the Arabic line and precedes lent in English.',
    'أعارت signifie ici « a prêté ». Le sujet suit le verbe dans cette phrase arabe et le précède en anglais.',{exposureKeys:['ar/lend/feminine-verb']}),
  rel('lender','syntax',[roles],[['source','مريمُ'],['roman','Maryamu'],['literal','Maryam'],['translation','Maryam'],['grammar','lender'],['grammar-fr','sujet']],
    'Maryam is the lender. The final ḍamma on her name marks the nominative subject in this edition.',
    'Maryam prête le livre. La ḍamma finale de مريمُ marque le nominatif du sujet dans cette édition.'),
  rel('agreement','morphology',[agreement,form],[
    {line:'source',start:4,end:5,quote:'ت',role:'meaning'}, {line:'roman',start:6,end:7,quote:'t',role:'meaning'},
    ['source','مريمُ','cue'],['grammar','agrees in gender'],['grammar-fr','accord en genre']],
    'Final ت marks feminine singular agreement with Maryam in this past verb. There is no separate “she” in the natural translation.',
    'Le ت final marque ici l’accord au féminin singulier avec Maryam dans ce verbe au passé. La traduction naturelle ne comporte pas de pronom distinct.',
    {missing:'No separate pronoun or gender suffix appears in the English lines.'}),
  rel('book','lexical',[book],[['source','الكتابَ'],['roman','al-kitāba'],['literal','the book'],['translation','the book']],
    'الكتابَ is the item being lent. Its final fatḥa marks the accusative in this edition.',
    'الكتابَ désigne ce qui est prêté. La fatḥa finale marque ici l’accusatif.')
];
function fromExisting(id) {
  const p = PROMPTS[id];
  return {contextId:p.anchor.sourceId + '/v' + p.anchor.revision + '/' + p.anchor.segmentId,stimulus:p.stimulus,prompt:p.question,
    ...(p.options && {options:p.options}),accepted:p.mode === 'choice' ? [p.key] : p.accepted,wrong:p.wrong};
}
const task = authorMove(doc,roles);
const exercises = [
  task('reveal','reveal',{stimulus:original,prompt:doc.relations[0].explanations.en,discloses:doc.relations[0].exposureKeys,ambiguity:'The reader is shown who received the book. This cannot establish independent role tracking.'}),
  task('reverse','contrast',{...fromExisting('ar-recipient'),
    hint:'Compare the names after the lending verb. Which is the lender in this version?',
    ambiguity:'This is the original role-swap prompt. A name choice tests recipient recognition in the reversed event.'}),
  task('notebook','fresh',{...fromExisting('ar-prior-recipient'),hint:'Find the lender and trace the notebook to the other person.',
    ambiguity:'The answer concerns the recipient in a fresh notebook loan. It does not demonstrate production of the verb.'}),
  task('borrowing','fresh',{...fromExisting('ar-rephrase-recipient'),exposureKeys:['ar/loan/recipient-salma'],hint:'The person after من provided the book.',
    ambiguity:'The answer checks who received the book when the event is described as borrowing.'}),
  task('recall-verb','contrast',{...fromExisting('ar-recall'),exposureKeys:['ar/lend/feminine-verb'],responseLanguage:'ar',demands:[demand(lend,'recall','writing')],hint:'Supply the past feminine singular verb for lending.',
    ambiguity:'A supplied sentence frame narrows what is being tested to written retrieval of the verb.'}),
  task('write','use',{...fromExisting('ar-production'),demands:[demand(roles,'production','writing'),demand(lend,'production','writing')],
    supports:[demand(roles,'production','writing')],hint:'Name the person who lends and the person who ends up with the book.',
    ambiguity:'The prompt supplies أعارت, so the sentence can support role assignment and cannot show independent retrieval of that verb.'}),
  task('pen','use',{...fromExisting('ar-prior-production'),demands:[demand(roles,'production','writing'),demand(lend,'production','writing')],
    supports:[demand(roles,'production','writing')],hint:'Rana starts with the pen. Where does it end up?',
    ambiguity:'The lending verb is given. Alternative Arabic word orders outside the authored contracts need review.'})
];
export default {documents:[doc],exercises};
