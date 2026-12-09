export const dostoyevsky = {
  id:'dostoyevsky/crime-1/v1',title:'Преступление и наказание',author:'Fyodor Dostoyevsky',language:'ru',
  reference:'Crime and Punishment · Part I, chapter I · two excerpts',
  url:'https://ru.wikisource.org/wiki/Преступление_и_наказание_(Достоевский)/Часть_I/Глава_I',
  pages:['…один молодой человек вышел из своей каморки…',
    'Каморка его приходилась под самою кровлей высокого пятиэтажного дома и походила более на шкаф, чем на квартиру.'],
  clues:{'каморки':'He stepped out of his cramped little room. Из своей каморки tells you where he came from.',
    'каморка':'His cramped little room. Here the room itself is the subject.',
    'шкаф':'A cupboard or wardrobe. Dostoyevsky compares the room to one to show how cramped it is.',
    'квартиру':'An apartment. It is the other side of the comparison.',
    'вышел':'He stepped out.'}
};
export const voltaire = {
  id:'voltaire/candide-1/v1',title:'Candide, ou l’Optimisme',author:'Voltaire',language:'fr',
  reference:'Chapter I · Beuchot edition, 1829 · two excerpts',
  url:'https://fr.wikisource.org/wiki/Candide,_ou_l’Optimisme/Beuchot_1829/Chapitre_1',
  pages:['…un jeune garçon à qui la nature avait donné les mœurs les plus douces.','Sa physionomie annonçait son âme.'],
  clues:{'mœurs':'His disposition and ways of behaving. Voltaire describes the boy as unusually gentle.',
    'douces':'Gentle. The adjective describes the boy’s manners.','physionomie':'His countenance or facial expression.',
    'âme':'His soul or inner character.'}
};
export const lessons={
  recognize:{goal:'Follow the story',skill:'recognition',prompt:'In this new line, «Его каморка была тёмной», what was dark?',
    choices:['His small room','His wardrobe','His coat'],key:'His small room'},
  recall:{goal:'Recall the word',skill:'recall',prompt:'What Russian dictionary form means “a cramped little room”? Type the word.',key:'каморка'},
  produce:{goal:'Retell in Russian',skill:'production',prompt:'In your own Russian sentence, say someone came out of a cramped little room. Do not look back at the passage.'}
};
export function outcome(task,raw){
  if(!raw.trim())return null;
  return task.key ? (raw.trim().normalize('NFC').toLocaleLowerCase('ru')===task.key.toLocaleLowerCase('ru')?'correct':'needs review') : 'awaiting review';
}
export function linkFrom(page,term){
 if(page===0 && term==='каморки')return {page:1,term:'каморка',label:'Find каморка in the next excerpt',relation:'Same noun, different form'};
 if(page===1 && term==='каморка')return {page:1,term:'шкаф',label:'See what he compares the room to',relation:'Literary comparison in this sentence'};
 return null;
}
export function validSharedNote(book,page,w,note){
  if(!note||note.format!=='nabu.source-note/1'||note.work!==book.id||note.page!==page||
      note.start!==w.start||note.end!==w.end||note.word!==w.word||book.pages[page]?.slice(w.start,w.end)!==w.word||
      typeof note.text!=='string'||!note.text.trim()||note.text.length>1500||
      typeof note.by!=='string'||!note.by.trim()||note.by.length>80)throw Error('This note does not match the selected word and edition.');
  return {format:note.format,work:book.id,page,start:w.start,end:w.end,word:w.word,by:note.by.trim(),text:note.text.trim()};
}
