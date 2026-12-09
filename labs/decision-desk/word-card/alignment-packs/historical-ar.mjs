import { uniquePiece } from '../alignment.mjs';

// Edition 1 reproduces the authored Nabu Aligned Reader diagram. The spaced
// record below is a different occurrence from a different artifact.
const joinedLines = [
  { id: 'source', kind: 'source', lang: 'ar', dir: 'rtl', text: 'فكلمتلكياهم' },
  { id: 'reading', kind: 'transliteration', lang: 'ar-Latn', dir: 'ltr',
    convention: 'Historical Nabu Levantine Latin reading', text: 'fa kallam t lak yāhon' },
  { id: 'en', kind: 'translation', lang: 'en', text: 'So I spoke to them for you.' }
];

const joinedId = 'ar-historical-joined';
const joinedTarget = joinedId + '-speech';
const joinedUnits = [
  ['ف', 'fa'], ['كلم', 'kallam'], ['ت', 't'], ['لك', 'lak'], ['ياهم', 'yāhon']
];
// Accumulate the five historical group boundaries in original source order.
function joinedPieces(indices, translated) {
  const pieces = [];
  let sourceStart = 0;
  for (const [index, [quote, reading]] of joinedUnits.entries()) {
    const end = sourceStart + Array.from(quote).length;
    if (indices.includes(index)) {
      pieces.push({ line: 'source', start: sourceStart, end, quote, role: 'meaning' });
      pieces.push(uniquePiece(joinedLines, 'reading', reading));
    }
    sourceStart = end;
  }
  pieces.push(uniquePiece(joinedLines, 'en', translated));
  return pieces;
}

const joined = {
  id: joinedId, edition: 1, lang: 'ar', script: 'Arab', dir: 'rtl',
  register: 'Levantine Arabic · provisional authored reading', title: 'فكلمتلكياهم',
  provenance: {
    kind: 'authored example', archive: 'Nabu-Map-and-Aligned-Reader.zip',
    file: 'Nabu/reading/lines.mjs', entry: 'arabicExample',
    sha256: 'c7fe92ceca826365c48d29db19921cceb0d185881f5a54ba345a57b779a3a81a'
  },
  lines: joinedLines,
  targets: [{ id: joinedTarget, type: 'construction', family: 'form/grammar',
    label: 'Levantine speech, addressee and beneficiary' }],
  relations: [
    { id: 'sequence', level: 'context', targets: [joinedTarget], pieces: joinedPieces([0], 'So'),
      explanations: { en: 'The opening ف links this event to the preceding one.',
        ar: 'تصل الفاء هذا الحدث بما قبله.' } },
    { id: 'speaker', level: 'morphology', targets: [joinedTarget], pieces: joinedPieces([1, 2], 'I spoke'),
      explanations: {
        en: 'The historical example reads كلم + ت as “I spoke.” Without vowels or context the ending can also refer to the addressee.',
        ar: 'يقرأ المثال «كلم» مع التاء بصيغة المتكلم. ويمكن أن تعود التاء على المخاطَب أيضًا من دون حركات أو سياق.'
      },
      alternatives: [{ label: 'First-person speaker (“I”).' }, { label: 'Second-person addressee (“you”).' }],
      missing: 'The spelling alone does not distinguish these two readings.' },
    { id: 'addressee', level: 'syntax', targets: [joinedTarget], pieces: joinedPieces([1, 4], 'to them'),
      explanations: { en: 'The archived diagram links the speaking verb and the final pronoun jointly to “to them.” The intended referent depends on context.',
        ar: 'يربط الرسم فعل الكلام والضمير الأخير معًا بعبارة «to them». ويحدد السياق مرجع الضمير.' } },
    { id: 'beneficiary', level: 'syntax', targets: [joinedTarget], pieces: joinedPieces([3], 'for you.'),
      explanations: { en: 'In this proposed reading, لك names the beneficiary. In English “for you” comes after “to them.”',
        ar: 'في هذه القراءة المقترحة، تشير «لك» إلى المستفيد. وتأتي «for you» بعد «to them» في الترجمة الإنجليزية.' } }
  ]
};

const spacedId = 'ar-historical-spaced';
const spacedTarget = spacedId + '-speaker';
const spacedLines = [
  { id: 'source', kind: 'source', lang: 'ar', dir: 'rtl', text: 'فكلمتُ لكيهم' },
  { id: 'gloss', kind: 'literal', lang: 'en', dir: 'ltr',
    text: 'so / then · address / speak to · first person singular' }
];
function labPieces(word, gloss) {
  return [uniquePiece(spacedLines, 'source', word), uniquePiece(spacedLines, 'gloss', gloss)];
}

// Reproduced from the finite MSA candidate generator. These stored observations
// apply to this occurrence only. The analyzer does not run in the reader.
const spaced = {
  id: spacedId, edition: 1, lang: 'ar', script: 'Arab', dir: 'rtl',
  register: 'Written Arabic · MSA analysis profile', title: 'فكلمتُ لكيهم',
  provenance: {
    kind: 'analyzer output', archive: 'Lexa-Arabic-Morphology-Lab.zip',
    file: 'Morphology-Lab/analyzer.py', engine: 'arabic-morphology-lab/1',
    sha256: '4972c79bf806ff4e9592b1c6168980807a8b17177a4657f922f52f96a5a97218',
    profile: 'msa', reviewStatus: 'unreviewed'
  },
  lines: spacedLines,
  targets: [
    { id: spacedId + '-connector', type: 'term', family: 'discourse', label: 'Initial connector ف' },
    { id: spacedId + '-speech', type: 'term', family: 'word/sense', label: 'The lemma كَلَّمَ' },
    { id: spacedTarget, type: 'form', family: 'form/grammar', label: 'Written first-person ending تُ' },
    { id: spacedId + '-unresolved', type: 'term', family: 'word/sense', label: 'لكيهم · unresolved' }
  ],
  relations: [
    { id: 'sequence', level: 'context', targets: [spacedId + '-connector'], pieces: labPieces('ف', 'so / then'),
      explanations: { en: 'The finite MSA grammar proposes a connector on the first word.',
        ar: 'تقترح قواعد التحليل الفصيح أن الفاء في بداية الكلمة حرف عطف.' } },
    { id: 'speech', level: 'morphology', targets: [spacedId + '-speech'], pieces: labPieces('كلم', 'address / speak to'),
      explanations: { en: 'The lab gives the lemma كَلَّمَ. The stem lacks the internal vowel marks that would settle active versus passive voice.',
        ar: 'يقترح المحلّل الفعل «كَلَّمَ». وتغيب الحركات الداخلية اللازمة للتمييز بين المبني للمعلوم والمبني للمجهول.' },
      alternatives: [{ label: 'Active perfect.' }, { label: 'Passive perfect.' }],
      missing: 'Both candidates survive the available spelling.' },
    { id: 'person', level: 'morphology', targets: [spacedTarget], pieces: labPieces('تُ', 'first person singular'),
      explanations: { en: 'Both MSA candidates read the written تُ as first person singular. The ḍamma on ت is visible in this spelling.',
        ar: 'يتفق التحليلان على أنّ التاء المضمومة في «فكلمتُ» تدلّ على المتكلم المفرد.' } },
    { id: 'unresolved', level: 'lexical', targets: [spacedId + '-unresolved'],
      pieces: [uniquePiece(spacedLines, 'source', 'لكيهم')],
      explanations: { en: 'The lab found no compatible analysis for this second word.',
        ar: 'لم يجد المحلّل قراءة موافقة لرسم الكلمة الثانية.' },
      missing: 'No verified gloss, transliteration, or whole-sentence translation.' }
  ]
};

export const historicalArabic = [joined, spaced];
