// The three skills are independent. A cell describes a task, never a proficiency level.
export const modes=['Read','Listen','Speak','Write'];
export const bands=[
 {key:'recognize',label:'Recognize',detail:'Know it when it appears',cells:['Read a new line','Hear it in a line','Identify it aloud','Identify it in writing']},
 {key:'recall',label:'Recall',detail:'Bring it back from memory',cells:['Cover the word','Recall after listening','Say it from memory','Write it from memory']},
 {key:'use',label:'Use',detail:'Make a sentence of your own',cells:['Read for a model','Listen for a model','Say a new sentence','Write a new sentence']}
];
export function available(skill,mode){
 return (skill==='recognize'&&mode==='Read')||(skill==='recall'&&['Read','Write'].includes(mode))||(skill==='use'&&mode==='Write');
}
// Only authored analyses of the actual selected span. Sentence material outside the span stays outside.
export const lenses={
 es:{parts:[['Estar','to be','word'],['á','he, she or usted · future form','ending']]},
 ar:{parts:[['ال','the','prefix'],['عين','eye or spring','word']],reading:'al-ʿayn'},
 zh:{parts:[['工作','work','word'],['室','room','ending']],reading:'gōngzuòshì'},
 ru:{parts:[['студи','studio · stem','word'],['и','location after в here','ending']],reading:'studii'},
 tr:{parts:[['Atölye','studio','word'],['de','in or at','ending']]},
 ja:{parts:[['仕事','work','word'],['場','place','ending']],reading:'shigotoba'},
 ko:{parts:[['작업','work','word'],['실','room','ending']],reading:'jageopsil'}
};
export function matchesForm(input,form,lang){
 const clean=s=>s.trim().normalize('NFC').toLocaleLowerCase(lang);
 return clean(input)===clean(form);
}
export function writingPrompt(meaning,lang){
 if(lang==='es'&&meaning==='guess')return 'A friend asks where Pablo might be. Use the word from the passage to give your own guess in Spanish.';
 if(lang==='es'&&meaning==='later')return 'Tell a friend where Pablo will be tomorrow. Use the word from the passage in your reply.';
 if(lang==='ar'&&meaning==='spring')return 'Tell a friend in Arabic where you found a spring. Use the word from the passage.';
 if(lang==='ar'&&meaning==='organ')return 'Describe an eye in a new Arabic sentence. Use the word from the passage.';
 return 'Use the expression in a new situation. Write a sentence a friend could understand without this passage.';
}
