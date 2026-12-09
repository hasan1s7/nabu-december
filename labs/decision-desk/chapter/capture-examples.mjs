// Both example apps supply the same last sentence. Only the web example supplies a selection and its context.
import {scenes,packs} from '../motif/scenes.mjs';

export function exampleCapture(kind,lang='es'){
 const language=new Intl.Locale(lang).language;
 const id=language==='es'?'la-cita':language==='ar'?'ar-hillside':language+'-where-later';
 const scene=scenes.find(item=>item.id===id);
 if(!scene||!['web','message'].includes(kind))throw Error('This example is unavailable.');
 const reply=scene.lines.find(line=>line.id==='tap').text;
 const context=scene.lines.filter(line=>line.id!=='tap').map(line=>line.text).join('\n');
 const common={schema:'nabu.app-capture/1',kind,lang:language,title:kind==='web'?'Example · selected on a page':'Example · copied from a message'};
 if(kind==='message')return {...common,text:reply};
 const text=context+'\n'+reply;
 const quote=packs[language].form,start=context.length+1+reply.indexOf(quote);
 return {...common,text,selection:{unit:'utf16',start,end:start+quote.length,quote}};
}
