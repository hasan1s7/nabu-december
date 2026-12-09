// Reviewed-span fixtures. Gold labels live exclusively in the audition module.
export const languages=['en','ar','zh','fr','ru','tr','de','ko','ja','it','pt','es'];
const gloss=(items)=>Object.fromEntries(languages.map((l,i)=>[l,items[i]]));
export const meanings={
 guess:gloss(['probably there now','ربما يكون هناك الآن','现在大概在那里','probablement là en ce moment','вероятно, сейчас там','herhalde şu anda orada','wahrscheinlich jetzt dort','지금 아마 그곳에 있다','今そこにいるのだろう','probabilmente è lì adesso','provavelmente está lá agora','probablemente está allí ahora']),
 later:gloss(['will be there later','سيكون هناك لاحقًا','之后会在那里','y sera plus tard','будет там позже','daha sonra orada olacak','wird später dort sein','나중에 그곳에 있을 것이다','あとでそこにいる','sarà lì più tardi','estará lá mais tarde','estará allí más tarde']),
 organ:gloss(['an eye','عضو البصر','眼睛','un œil','глаз','göz','ein Auge','눈','目','un occhio','um olho','un ojo']),
 spring:gloss(['a water spring','نبع ماء','泉眼','une source d’eau','родник','su kaynağı','eine Wasserquelle','샘','泉','una sorgente','uma nascente','un manantial'])
};
export const packs={
 es:{lang:'es',form:'Estará',family:'es/future-estimate-or-prediction',candidates:['guess','later'],
  morphology:'estar · third-person singular, future indicative. Both readings fit.',
  cues:{guess:['ahora','en este momento'],later:['mañana','el jueves','la próxima semana']},
  fresh:[['Nadie localiza al conserje en este momento. Tendrá el móvil apagado.','guess'],['El jueves comienza su turno. Tendrá la llave de la sala.','later']]},
 ar:{lang:'ar',form:'العين',family:'ar/ayn-eye-or-spring',candidates:['organ','spring'],
  morphology:'Definite noun · العين. The article leaves both lexical senses available.',
  cues:{organ:['الجفن','الطبيب'],spring:['ماء','الصخر']},
  fresh:[['فحص الطبيب عين الطفل.','organ'],['تدفّق ماء بارد من عين الجبل.','spring']]}
};
const line=(id,text)=>({id,text});
function scene(id,pack,lines,extra={}){return {id,revision:1,pack,lines:lines.map(([k,t])=>line(k,t)),...extra};}
const tap='Estará en el estudio.',arTap='وجدتُ العين.';
export const scenes=[
 scene('el-timbre','es',[['cue','—¿Dónde está Inés ahora? Nadie la ha visto salir.'],['tap',tap]],{friend:{credit:'Luz · fictional reader',note:'Listen to the question before the reply.',pin:'cue'}}),
 scene('la-cita','es',[['cue','—¿Dónde trabajará Inés mañana? Le reservaron una mesa.'],['tap',tap]]),
 scene('el-indice','es',[['wrong','Estudio de radio. ¿Quién está ahora en el estudio?'],['cue','A-17 · Mañana, sesión confirmada.'],['f1','Al pie de la página había dos sellos.'],['f2','El papel llevaba una mancha azul.'],['lead','Leyó la entrada A-17 de Inés.'],['tap',tap]],{entry:'A-17',links:[{to:'wrong',entry:'B-02',rev:1},{to:'cue',entry:'A-17',rev:1}]}),
 scene('la-copia','es',[['wrong','C-4 · Mañana estará en el estudio.'],['f1','Se borró la fecha de la copia nueva.'],['f2','Quedaba una hoja suelta.'],['lead','Leyó la entrada C-4 de Inés.'],['tap',tap]],{entry:'C-4',links:[{to:'wrong',entry:'C-4',rev:0}],friend:{credit:'Luz · fictional reader',note:'I think she booked it for tomorrow.',pin:'tap'}}),
 scene('sin-marco','es',[['tap',tap]]),
 scene('dos-preguntas','es',[['first','—¿Dónde estará ahora?'],['tap',tap],['second','—¿O querías saber dónde estará mañana?']]),
 scene('el-portal','es',[['cue','—¿Dónde está Pablo en este momento? Se oye su piano.'],['tap',tap]]),
 scene('el-turno','es',[['cue','—¿Dónde pasará Pablo la próxima semana? Acaban de asignarle plaza.'],['tap',tap]]),
 scene('ar-consultation','ar',[['cue','أشار الطبيب إلى الجفن المصاب.'],['tap',arTap]]),
 scene('ar-hillside','ar',[['cue','بين الشجيرات كان ماء بارد ينبع من الصخر.'],['tap',arTap]]),
 scene('ar-alone','ar',[['tap',arTap]])
];
export function span(scene,id,quote){
 const line=scene.lines.find(x=>x.id===id);if(!line)throw Error('Unknown source line');
 const chars=Array.from(line.text),start=quote===undefined?0:Array.from(line.text.slice(0,line.text.indexOf(quote))).length;
 if(quote!==undefined&&(!line.text.includes(quote)||line.text.indexOf(quote)!==line.text.lastIndexOf(quote)))throw Error('Ambiguous source span');
 const end=start+Array.from(quote??line.text).length;
 return {work:scene.id,rev:scene.revision,line:id,start,end,unit:'Unicode scalar',text:chars.slice(start,end).join('')};
}
export function cited(s,p){const l=s.lines.find(x=>x.id===p.line);return p.work===s.id&&p.rev===s.revision&&!!l&&Array.from(l.text).slice(p.start,p.end).join('')===p.text;}
// The same discourse contrast can be expressed by an elliptical reply. No future morphology is claimed.
// Each tuple supplies authored source-language text, local cues, and fresh practice contexts.
const parallels=[
 ['en','In the studio.','studio','Where might she be now?','Where will she work tomorrow?','now','tomorrow','Where could Leo be right now? At the station.','Where will Leo start on Monday? At the station.'],
 ['zh','在工作室。','工作室','她现在可能在哪儿？','她明天会在哪儿工作？','现在','明天','他眼下可能在哪里？在车站。','他下周在哪里上班？在车站。'],
 ['fr','Dans l’atelier.','atelier','Où peut-elle bien être maintenant ?','Où travaillera-t-elle demain ?','maintenant','demain','Où peut être Paul à cette heure-ci ? À la gare.','Où Paul sera-t-il lundi ? À la gare.'],
 ['ru','В студии.','студии','Где она может быть сейчас?','Где она будет работать завтра?','сейчас','завтра','Где же он в эту минуту? На вокзале.','Где он будет в понедельник? На вокзале.'],
 ['tr','Atölyede.','Atölyede','Şimdi nerede olabilir?','Yarın nerede çalışacak?','şimdi','yarın','Bu saatte nerede olabilir? İstasyonda.','Pazartesi nerede çalışacak? İstasyonda.'],
 ['de','Im Atelier.','Atelier','Wo könnte sie jetzt sein?','Wo arbeitet sie morgen?','jetzt','morgen','Wo könnte er gerade sein? Am Bahnhof.','Wo arbeitet er am Montag? Am Bahnhof.'],
 ['ko','작업실에요.','작업실','지금 어디에 있을까요?','내일 어디에서 일할 건가요?','지금','내일','이 시간에 그는 어디에 있을까요? 역에요.','월요일에 그는 어디에서 일할 건가요? 역에서요.'],
 ['ja','仕事場です。','仕事場','今どこにいるのでしょうか。','明日はどこで働きますか。','今','明日','この時間、彼はどこにいるのでしょう。駅です。','月曜日はどこで働きますか。駅です。'],
 ['it','Nello studio.','studio','Dove potrebbe essere adesso?','Dove lavorerà domani?','adesso','domani','Dove potrebbe essere a quest’ora? In stazione.','Dove lavorerà lunedì? In stazione.'],
 ['pt','No estúdio.','estúdio','Onde será que ela está agora?','Onde ela vai trabalhar amanhã?','agora','amanhã','Onde ele pode estar neste instante? Na estação.','Onde ele vai trabalhar na segunda-feira? Na estação.']
];
for(const [lang,target,form,now,future,cueNow,cueFuture,probeNow,probeFuture] of parallels){
 packs[lang]={lang,form,family:lang+'/elliptical-location',candidates:['guess','later'],
 morphology:'Elliptical location reply. The neighboring question supplies its time and degree of certainty.',
 cues:{guess:[cueNow],later:[cueFuture]},fresh:[[probeNow,'guess'],[probeFuture,'later']]};
 scenes.push(scene(lang+'-where-now',lang,[['cue',now],['tap',target]]),scene(lang+'-where-later',lang,[['cue',future],['tap',target]]));
}

function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))freeze(child);}return value;}
freeze(scenes);freeze(packs);freeze(meanings);
