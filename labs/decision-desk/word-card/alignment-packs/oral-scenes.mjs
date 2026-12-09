// Two independent held-out contexts per ability. The recording is the listening
// stimulus; the speaking problem uses a different event and a human-scored rubric.
// spokenText is an optional pronunciation script for the specified synthetic voice.
const listen = (transcript, question, options, correct, spokenText) => ({transcript, question, options, correct, spokenText});
const speak = (situation, instruction, criteria) => ({situation, instruction, criteria});
const scene = (id, caption, listening, speaking) => ({id, caption, listening, speaking});
const pack = (language, voice, target, label, scenes) => ({language, voice, target, label, scenes});

export const oralScenes = [
  pack('fr','roa/fr','fr/ne-pas/negation','French negation',[
    scene('pool','A message about swimming lessons',
      listen('La piscine ouvre ce matin, mais les enfants ne nagent pas aujourd’hui.', 'What did the message say?', ['The pool stays closed this morning.','The children are not swimming today.','The children are swimming today.'],1),
      speak('A swimmer asks whether you swim on Fridays. You never swim on Fridays.', 'Answer in one French sentence using ne … pas.', ['Deny swimming on Fridays in the first person.','Place the two negative markers around the finite verb in an intelligible spoken sentence.'])),
    scene('bus','An update from the bus stop',
      listen('Le bus ne passe pas par la gare. Il passe par le marché.', 'Which stop does this bus skip?', ['The station.','The market.','Both stops.'],0),
      speak('A classmate thinks the museum closes on Tuesday. It stays open.', 'Correct the claim aloud in French. Use ne … pas with fermer.', ['Say that the museum does not close on Tuesday.','Place ne and pas around the finite form of fermer; accept normal elision.'])),
  ]),
  pack('zh','sit/cmn','zh/measure/cupful','Mandarin cup measures',[
    scene('guests','The guest table',
      listen('小林给客人倒了五杯茶。', 'How much tea did Xiaolin pour?', ['Five bottles.','One cup.','Five cups.'],2),
      speak('You are ordering four cups of black tea.', 'Give the drink and quantity aloud in Mandarin.', ['Name four cupfuls using 四杯.','Identify black tea, 红茶, in the same order; either a full sentence or a natural order is acceptable.'])),
    scene('counter','The serving counter',
      listen('柜台上有两杯热水和一瓶冷水。', 'Which water is in cups?', ['The two servings of hot water.','The cold water.','All three servings.'],0),
      speak('Your table needs six cups of hot water.', 'Tell the server what to bring in Mandarin.', ['Use 六杯 to specify six cupfuls.','Name hot water, 热水, as the requested drink; accept a natural service phrase.'])),
  ]),
  pack('ru','zle/ru','ru/книги/case-number','Russian case and number',[
    scene('catalogue','A library catalogue update',
      listen('В нашем каталоге нет этой книги.', 'Which reading fits the recorded statement?', ['Several books are in the catalogue.','One particular book is absent.','Several books were removed today.'],1),
      speak('A particular book is missing from the display.', 'Say in Russian that this book is absent. Use нет and the noun книга.', ['Describe the absence of one book with нет.','Produce the genitive singular книги with a compatible singular modifier or other clear singular context.'])),
    scene('parcel','The parcel delivery',
      listen('Новые книги приехали в двух коробках.', 'What arrived?', ['One new book.','An empty box for a book.','More than one new book.'],2),
      speak('Several old books lie beside a window.', 'Describe them in Russian using книга as the subject and a plural verb.', ['Describe more than one book beside the window.','Use nominative plural книги as subject with plural agreement; accept natural Russian word order.'])),
  ]),
  pack('ar','sem/ar','ar/loan-recipient','Modern Standard Arabic loan roles',[
    scene('pencil','A pencil loan',
      listen('أعار سامي نورًا قلمًا أزرق.', 'Who receives the pencil?', ['Sami.','Nour.','Nobody.'],1,'أَعَارَ سَامِي نُورًا قَلَمًا أَزْرَقَ.'),
      speak('Rima has a bag. She lends it to Huda.', 'Describe the loan in Arabic using a form of أعار.', ['Identify Rima as the lender and Huda as the recipient.','Make the bag and direction of the loan intelligible; optional spoken case endings do not determine the grade.'])),
    scene('chair','A borrowed chair',
      listen('استعارت مها كرسيًا من رانيا.', 'Who receives the chair?', ['Maha.','Rania.','Nobody.'],0,'اِسْتَعَارَتْ مَهَا كُرْسِيًّا مِنْ رَانْيَا.'),
      speak('Khalid owned a camera. Ali borrowed it from him.', 'Describe the event in Arabic using a form of استعار.', ['Identify Ali as borrower and Khalid as the source.','Identify the camera in an intelligible account of borrowing; accept alternate word orders.'])),
  ]),
  pack('es','roa/es','es/future-indicative-1pl','Spanish first-person plural future',[
    scene('harbor','A call from the harbor',
      listen('En julio visitaremos el puerto con la escuela.', 'Who will visit the harbor?', ['The speaker alone.','The speaker and others.','Other people without the speaker.'],1),
      speak('Your group plans to explore a cave next Saturday.', 'Tell a friend in Spanish what you will do. Use explorar in the simple future.', ['Include the speaker and group as the subject.','Produce exploraremos and make the cave visit and future time intelligible.'])),
    scene('lunch','The community lunch',
      listen('Esta tarde prepararemos la comida. Los vecinos traerán las bebidas.', 'Who will prepare the food?', ['The neighbors alone.','Nobody has decided yet.','The speaker and others.'],2),
      speak('Your group promises to call back tomorrow.', 'Leave that promise aloud in Spanish using llamar in the simple future.', ['Include the speaker and group as the people making the call.','Produce llamaremos and express that the call will happen tomorrow.'])),
  ]),
  pack('en','gmw/en-US','en.reading.bank-in-context','English bank in context',[
    scene('heron','A lunchtime walk',
      listen('After lunch a heron stood on the bank while fish swam past.', 'Where did the heron stand?', ['At the edge of the river.','Inside a bank building.','In the speaker’s boat.'],0),
      speak('A heron lands by the edge of the stream.', 'Describe where the bird landed in one English sentence containing bank.', ['Use bank for the edge of the stream.','Supply a cue involving water, the stream or its edge to disambiguate the sense.'])),
    scene('willows','A message from the footpath',
      listen('We sat on the bank and watched the boats pass under the bridge.', 'Where did they sit?', ['Inside a financial institution.','On the shore beside the water.','In one of the boats.'],1),
      speak('You want to meet beside the river, among the reeds.', 'Suggest a meeting place aloud using the English word bank.', ['Use bank to mean the land beside the water.','Provide an unambiguous clue such as the river or reeds.'])),
  ]),
  pack('de','gmw/de','de.reading.ohne','German ohne',[
    scene('coffee','A café order',
      listen('Für mich bitte einen Kaffee ohne Zucker, aber mit Milch.', 'What should be left out?', ['Coffee.','Milk.','Sugar.'],2),
      speak('You want a salad with cheese and no onions.', 'Place the order aloud in German, using ohne.', ['Explicitly exclude onions using ohne.','Keep cheese in the order and make clear that the item is a salad.'])),
    scene('coat','Before the walk',
      listen('Anna ging ohne Mantel los, nahm aber ihren Schirm mit.', 'What did Anna leave behind?', ['Her coat.','Her umbrella.','Both items.'],0),
      speak('Ben took a hat when he left, but no gloves.', 'Describe Ben’s departure in German using ohne.', ['Use ohne to exclude the gloves.','Include the hat as something Ben took; accept natural alternatives to the sample wording.'])),
  ]),
  pack('it','roa/it','it.reading.non','Italian negation',[
    scene('terrace','On a terrace',
      listen('Io non bevo vino la sera. Bevo acqua.', 'Which drink does the speaker avoid in the evening?', ['Water.','Wine.','Both drinks.'],1),
      speak('You drink tea. You do not drink coffee.', 'Explain your coffee preference in Italian using non and bere.', ['Deny that you drink coffee.','Use non bevo in a clear first-person statement.'])),
    scene('breakfast','A breakfast order',
      listen('A colazione non bevo latte. Mio fratello invece lo beve.', 'Who drinks milk at breakfast?', ['Only the speaker.','Both people.','The speaker’s brother.'],2),
      speak('You do not drink orange juice at breakfast.', 'Say what you do at breakfast in Italian using non and bere.', ['Produce a first-person negative drinking clause.','Identify orange juice and breakfast in an intelligible utterance.'])),
  ]),
  pack('pt','roa/pt','pt.reading.nao','Portuguese negation',[
    scene('milk','At a friend’s house',
      listen('Não bebo leite, mas bebo chá.', 'Which drink does the speaker avoid?', ['Milk.','Tea.','Both drinks.'],0),
      speak('You do not drink wine at dinner.', 'Tell a host your preference in Portuguese using não and beber.', ['Use não bebo to deny drinking wine.','Make the dinner context intelligible.'])),
    scene('night','Evening drinks',
      listen('À noite não bebo café. Bebo água.', 'What does the speaker avoid at night?', ['Water.','Coffee.','Both drinks.'],1),
      speak('Someone offers you juice, but you do not drink juice.', 'Explain why you decline in Portuguese using não and beber.', ['Use a first-person negative drinking clause.','Identify juice as the drink you decline. Accept sumo or suco.'])),
  ]),
  pack('tr','trk/tr','tr.reading.yesterday','Turkish dün',[
    scene('letter','A letter from home',
      listen('Mektubu dün yazdım. Bugün postaya verdim.', 'What happened yesterday?', ['Posting the letter.','Receiving a reply.','Writing the letter.'],2),
      speak('Yesterday you painted a door.', 'Tell a neighbor when you painted it in Turkish. Use dün.', ['Use dün for yesterday.','Make the completed action of painting the door intelligible.'])),
    scene('museum','A trip to the museum',
      listen('Dün müzeyi gezdik. Bugün parka gidiyoruz.', 'Where did the group go yesterday?', ['The museum.','The park.','Both places.'],0),
      speak('Your group swam yesterday and rested today.', 'Describe yesterday’s activity in Turkish using dün.', ['Connect dün to yesterday’s event.','Identify swimming as something the group did.'])),
  ]),
  pack('ja','jpx/ja','ja.reading.yesterday','Japanese 昨日',[
    scene('vegetables','A shopping note',
      listen('昨日、野菜を買いました。今日は魚を買います。', 'What did the speaker buy yesterday?', ['Fish.','Vegetables.','Both.'],1,'きのー、やさいをかいました。きょーわさかなをかいます。'),
      speak('You drank tea yesterday.', 'Say when you drank tea in Japanese, using きのう.', ['Use きのう for yesterday.','Communicate that drinking tea was a completed event.'])),
    scene('library','At the library',
      listen('昨日は図書館で勉強しました。明日は家で勉強します。', 'Where did the speaker study yesterday?', ['At home.','At school.','At the library.'],2,'きのーわとしょかんでべんきょーしました。あしたわいえでべんきょーします。'),
      speak('You cleaned your room yesterday morning.', 'Say when you cleaned the room in Japanese.', ['Use きのう and indicate morning.','Express a completed event of cleaning the room.'])),
  ]),
  pack('ko','ko','ko.reading.two-books','Korean book quantities',[
    scene('order','A book order',
      listen('책 두 권을 주문했어요. 공책은 한 권만 샀어요.', 'How many books did the speaker order?', ['Two books.','One book.','Three books.'],0),
      speak('You want to borrow two books.', 'Ask to borrow the two books aloud in Korean.', ['Ask to borrow books.','Produce 두 권 for the two books.'])),
    scene('bag','Inside a school bag',
      listen('가방에 공책 한 권과 책 두 권이 있어요.', 'Which items in the bag come as a pair?', ['The notebooks.','The books.','Both sets of items.'],1),
      speak('You put two books in a box.', 'Describe the quantity aloud in Korean using the book counter.', ['Indicate books in the box.','Produce 두 권 for the two books.'])),
  ]),
  pack('he','sem/he','he.reading.tea','Hebrew tea in context',[
    scene('kettle','By the kettle',
      listen('יש פה תה ומים.', 'Which two drinks are available?', ['Coffee and water.','Coffee and tea.','Tea and water.'],2,'יֵשׁ פּוֹ תֵ וּמַיִם.'),
      speak('You want tea with lemon at a café.', 'Order it aloud in Hebrew.', ['Request tea using תה.','Include lemon as part of the request.'])),
    scene('coffee','Two drinks',
      listen('לדנה יש תה. ליוסי יש מים.', 'Who has tea?', ['Dana.','Yossi.','Both people.'],0,'לֵדָנָ יֵשׁ תֵ. לֵיוֹסִי יֵשׁ מַיִם.'),
      speak('Ruth is drinking hot tea.', 'Describe what Ruth is drinking in Hebrew.', ['Name Ruth as the person drinking.','Use תה and make clear that it is hot.'])),
  ]),
  pack('sw','bnt/sw','sw.reading.tea','Swahili tea in context',[
    scene('morning','A morning drink',
      listen('Asubuhi Asha alikunywa chai bila sukari.', 'What did Asha drink?', ['Sweetened coffee.','Tea without sugar.','Water.'],1),
      speak('You want tea with milk.', 'Order the drink aloud in Swahili.', ['Use chai to request tea.','Include milk in the requested drink.'])),
    scene('cups','Two cups',
      listen('Juma alileta vikombe viwili vya chai na glasi moja ya maji.', 'Which drink was in the cups?', ['Water.','Coffee.','Tea.'],2),
      speak('Juma brought you hot tea.', 'Describe aloud in Swahili what Juma brought.', ['Identify Juma as bringing the drink.','Use chai and make clear that it was hot.'])),
  ]),
];
