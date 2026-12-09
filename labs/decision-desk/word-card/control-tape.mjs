// Execute only the real reader controls on this explicitly synthetic tape.
export const tape=[
 ['read','Open passage','renderPassage'],
 ['open','Tap aguantaremos','openCard'],
 ['save','Save this occurrence','save.onclick'],
 ['accept','Accept the card’s offer','try-action.onclick → present'],
 ['hint','Hint timing','present → Show a hint'],
 ['answer','Submit or skip recall','finishPractice'],
 ['back','Return to passage','closePractice / closeCard'],
 ['tools','Open reader replay','openReplay'],
 ['fresh','Start fresh check','fresh.onclick → present'],
 ['pair','Answer who and when','finishPractice'],
 ['return','Keep reading','closePractice'],
 ['again','Tap the word again','openCard → offerAt'],
 ['weather','Tap amaine · no card','openHelp → performLookup']
];
export function control(doc,step,config){
 const q=s=>doc.querySelector(s);
 switch(step){
 case 'open':case 'again':return q('#word-es-storm');
 case 'save':return q('#save');
 case 'accept':return q('#card[open] #suggestion:not([hidden]) #try-action');
 case 'hint':return config.help==='before'?q('#practice[open] form .text-button:not(.practice-actions button)'):null;
 case 'answer':return q(config.answer==='skip'?'#practice[open] .practice-actions .text-button':'#practice[open] .practice-actions .primary');
 case 'back':return q('#practice[open] #exercise > button')??q('#card[open] #return-to-source');
 case 'return':return q('#practice[open] #exercise > button');
 case 'tools':return q('#open-replay');
 case 'fresh':return q('#fresh');
 case 'pair':return q('#practice[open] .practice-actions .primary');
 case 'weather':return q('[data-span="wind-eases"]');
 default:return null;
 }
}
export function fill(doc,step,config){
 if(step==='answer'&&config.answer==='submit'){
  const input=doc.querySelector('[name="es-recall"]');if(input)input.value='aguantaremos';
 }
 if(step==='pair')for(const [id,value] of [['es-who','we'],['es-when','future']])doc.querySelector('[name="'+id+'"]').value=value;
}
