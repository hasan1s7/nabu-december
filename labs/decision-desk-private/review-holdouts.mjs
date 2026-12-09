// Server-only materials. Keep outside the Decision Desk static document root.
// A study version is single-use per participant and language.
export const studyVersion = 'delayed-reading-1';
export const delayMs = 48 * 60 * 60 * 1000;
export const holdouts = {
  fr: {target:'fr/ne-pas/negation', stimulus:'Le guichet ne vend pas de billets le lundi. Il ouvre le mardi matin.',
    prompt:'Can you buy a ticket at this counter on Monday?', options:['Yes, before noon.','No, tickets are unavailable there on Monday.','Only with a reservation.'], answer:1},
  zh: {target:'zh/measure/cupful', stimulus:'小李要了五杯豆浆，另买了一瓶水。',
    prompt:'What amount of soy milk did Xiao Li order?', options:['Five bottles','One glass','Five cups'], answer:2},
  ru: {target:'ru/книги/case-number', stimulus:'У соседа не было этой книги, поэтому я пошла в библиотеку.',
    prompt:'What was missing at the neighbor’s home?', options:['One particular book','Several books','The library'], answer:0},
  ar: {target:'ar/loan-recipient', stimulus:'أعارت ندى رنا المعجمَ، ثم عادت ندى إلى البيت.',
    prompt:'Who received the dictionary on loan?', options:['Nada','Rana','Both women'], answer:1}
};
