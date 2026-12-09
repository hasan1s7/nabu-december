// Receipts live in the current reader only. Each pin retains its native coordinate system.
export function startTap({pin,sourceLanguage,helpLanguage,goal,mode,build}){
 const id=crypto.randomUUID();
 return {id,schema:'nabu.tap-display/1',build,mode,sourceLanguage,helpLanguage,goal,pin,
  events:[{id:id+'/tap',kind:'tap',at:0,pin}],started:performance.now()};
}
export function record(t,kind,fields,parent=t.events.at(-1).id){
 const row={...fields,id:t.id+'/'+t.events.length,kind,parent,at:Math.max(0,performance.now()-t.started)};
 t.events.push(row);return row;
}
export function acknowledge(t,retrieval,node,{origin,offered=null,controls=[],context=[]}){
 if(!node.isConnected||node.closest('[hidden]'))return null;
 return record(t,'display',{pin:t.pin,clue:node.textContent,language:node.lang||t.helpLanguage,
  origin,offered,displayed:controls.filter(n=>n.isConnected&&!n.closest('[hidden]')).map(n=>n.textContent),
  context:[...context],evidenceWrites:[]},retrieval.id);
}
export function outcome(attempt){
 if(attempt.choice===null)return 'unobserved';
 if(attempt.helpAt!==null&&attempt.helpAt<=attempt.answeredAt)return attempt.choice===attempt.key?'assisted-match':'assisted-miss';
 return attempt.choice===attempt.key?'independent-recognition':'independent-miss';
}
export function route(goal,options,shown,last,stage='answer'){
 if(goal==='read')return {action:'return',label:'Continue reading',reason:'The reader chose to stay in the passage.'};
 const next=options.find(p=>!shown.has(p.id));
 if(!next)return {action:'return',label:'Continue reading',reason:'Both authored checks have already been shown.'};
 if(!last)return {action:'probe',label:'Try a fresh line',reason:'Practice is selected. A fresh reading can show what the reader understands.',prompt:next};
 if(stage==='answer'&&last.outcome.startsWith('assisted'))return {action:'defer',label:'Return to reading',reason:'A hint preceded this answer. Leave a fresh unaided check for the next deliberate practice tap.'};
 if(stage==='answer'&&last.outcome==='unobserved')return {action:'return',label:'Continue reading',reason:'The reader skipped. Their answer is unobserved.'};
 if(last.outcome==='unobserved')return {action:'probe',label:'Try a fresh line',reason:'This new tap requests practice. The skipped prompt supplies no evidence.',prompt:next};
 if(last.outcome==='independent-recognition')return {action:'contrast',label:'Try the other reading',reason:'One fresh written interpretation was independently correct.',prompt:next};
 return {action:'revisit',label:'Try another line unaided',reason:last.outcome.startsWith('assisted')?'A hint preceded the answer. Independent recognition is still open.':'The first independent answer missed. Another context is available.',prompt:next};
}
export function hintFork(attempt,goal,options,shown){
 return [null,attempt.shownAt].map(helpAt=>{
  const result=outcome({...attempt,helpAt});
  return {result,next:route(goal,options,shown,{outcome:result})};
 });
}
