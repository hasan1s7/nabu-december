import {authorMove, authorRelation, demand, line, target} from './authored.mjs';

const measure = 'zh/measure/cupful';
const location = 'zh/locative/tabletop';
const existence = 'zh/existential/you';
const water = 'zh/水/water';
const order = 'zh/order-by-the-glass';
const original = '桌上有一杯水。';
const doc = {
  id:'zh/water', edition:1, lang:'zh', script:'Hans', register:'modern standard Mandarin', dir:'ltr',
  title:original,
  provenance:{kind:'authored example',sourceId:'authored-picture-water',revision:'authored-2026-11-27-v1',anchor:'occurrence-picture-water',source:'Nabu/reading/lines.mjs · picture-water (Aligned Reader)',note:'Original, pronunciation and reordered translation recovered from the historical reader.'},
  lines:[
    line('source','source','zh',original),
    line('roman','transliteration','zh-Latn','zhuō shang yǒu yì bēi shuǐ',{convention:'Hanyu Pinyin with tone marks (spoken tone on 一)',dir:'ltr'}),
    line('literal','literal','en','tabletop · exists · one cupful of · water'),
    line('translation','translation','en','There is a glass of water on the table.'),
    line('grammar','grammar','en','A measure phrase gives the amount. The location comes first in Mandarin.'),
    line('grammar-fr','grammar','fr','Un groupe de mesure indique la quantité. Le lieu vient en tête en mandarin.')
  ],
  targets:[target(measure,'construction','form/grammar','Numeral + 杯 · count cupfuls'),
    target(location,'construction','sentence structure','桌上 · location'),target(existence,'form','sentence structure','有 · existence at a place'),
    target(water,'term','word/sense','水 · water'),target(order,'construction','situated use','Specify a drink order by the glass')],
  relations:[]
};
const rel = authorRelation(doc);
doc.relations = [
  rel('cupful','phrase',[measure],[['source','一杯'],['roman','yì bēi'],['literal','one cupful of'],['translation','a glass of'],
    ['grammar','measure phrase'],['grammar-fr','groupe de mesure']],
    '一杯 gives the quantity of water as one cupful or glassful. Tap either character to see the whole measure phrase.',
    '一杯 indique une quantité d’eau correspondant à une tasse ou à un verre. Les deux caractères forment ici un groupe de mesure.',
    {exposureKeys:['zh/answer/cup-measure'],missing:'The natural English phrase is aligned as a unit. Mandarin does not specify what material the vessel is made of.'}),
  rel('tabletop','phrase',[location],[['source','桌上'],['roman','zhuō shang'],['literal','tabletop'],['translation','on the table'],
    ['grammar','location'],['grammar-fr','lieu']],
    '桌上 sets the location before the thing that is there. English places “on the table” last in this translation.',
    '桌上 situe la scène avant de présenter ce qui s’y trouve. Dans cette traduction anglaise, le lieu vient à la fin.'),
  rel('exists','syntax',[existence],[['source','有'],['roman','yǒu'],['literal','exists'],['translation','There is'],['source','桌上','cue']],
    'After a location, 有 introduces something present there. The table is the location, and the glass of water is what is there.',
    'Après un lieu, 有 introduit ce qui s’y trouve. Il s’agit ici d’un verre d’eau posé sur la table.'),
  rel('water','lexical',[water],[['source','水'],['roman','shuǐ'],['literal','water'],['translation','water']],
    '水 names the water being measured.', '水 désigne l’eau dont on indique la quantité.',{exposureKeys:['zh/answer/water']})
];
const task = authorMove(doc,measure);
const exercises = [
  task('reveal','reveal',{stimulus:original,prompt:doc.relations[0].explanations.en,discloses:doc.relations[0].exposureKeys,ambiguity:'A displayed measure phrase does not establish independent recognition.'}),
  task('contrast','contrast',{stimulus:'A. 两杯茶   B. 两瓶茶',prompt:'Which phrase counts tea by the bottle?',
    options:['A','B','Both phrases'],accepted:['B'],hint:'杯 counts glassfuls or cupfuls. 瓶 counts bottles.',
    ambiguity:'A choice distinguishes the two supplied measures. It cannot show independent written production.'}),
  task('counter','fresh',{stimulus:'她点了三杯牛奶。',prompt:'What should arrive with her order?',
    options:['Three glasses of milk','Three bottles of milk','One glass of milk'],accepted:['Three glasses of milk'],hint:'Read the number and its measure together.',
    ambiguity:'The item checks how quantity and measure combine in this written order.'}),
  task('juice','fresh',{stimulus:'桌边放着四杯果汁。',prompt:'Which quantity does the line specify?',
    options:['Four cartons of juice','Four glasses of juice','One glass of juice'],accepted:['Four glasses of juice'],hint:'The character after 四 gives the unit.',
    ambiguity:'The response supports recognition of a written numeral–measure phrase.'}),
  task('recall','contrast',{stimulus:'菜单：一___咖啡',prompt:'Supply the single missing Mandarin character for one cupful of coffee.',
    exposureKeys:['zh/answer/cup-measure'],responseLanguage:'zh',skill:'recall',modality:'writing',accepted:['杯'],wrong:['瓶','碗'],
    hint:'The menu counts drinks by the cup, not by the bottle.',
    ambiguity:'Single-character recall tests the written measure in a supplied frame.'}),
  task('archived-water','fresh',{stimulus:'请给我一点水。',prompt:'What is the speaker asking for?',
    options:['tea','water'],accepted:['water'],hint:'A cup of water.',demands:[demand(water,'recognition','reading')],exposureKeys:['zh/answer/water'],
    provenance:{item:'check-picture-water',revision:'authored-2026-11-27-v1',key:'meaning'},
    ambiguity:'The keyed answer tests recognizing the drink, without measuring the serving size.'}),
  task('order','use',{stimulusLanguage:'en',stimulus:'A server asks what to bring. You want two glasses of water.',prompt:'Write just the drink order in simplified Chinese. Use a Chinese numeral.',
    accepted:['两杯水','两杯水。','两杯水，谢谢。','两杯水，谢谢'],wrong:['两瓶水','一杯水'],
    demands:[demand(measure,'production','writing'),demand(water,'production','writing'),demand(order,'production','writing')],
    supports:[demand(measure,'production','writing')],
    combinationReason:'The order requires both the intended serving unit and the correct drink noun in the same phrase.',
    hint:'Write the number first, the serving measure second, and the drink last.',
    ambiguity:'The response tests producing a measured quantity in a service context. This short order does not establish politeness, register or speaking ability.'}),
  task('tray','use',{stimulusLanguage:'en',stimulus:'You are labelling a tray holding three cups of tea.',prompt:'Write the quantity and drink in simplified Chinese. Use a Chinese numeral.',
    accepted:['三杯茶','三杯茶。'],wrong:['三瓶茶','一杯茶'],hint:'Give the numeral, the cup measure and the drink.',
    ambiguity:'This short label tests written form only.'})
];
export default {documents:[doc],exercises};
