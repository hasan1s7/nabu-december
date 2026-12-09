// A capture is a copy of supplied text. Opening/validating an external app is outside this contract.
import {canonical,languages,maxChapter,pin as makePin,revision,verify} from './edition.mjs';

export const captureSchema='nabu.app-capture/1';
const titles=new Map([
 ['text','Text selection'], ['web','Web passage'], ['document','Document excerpt'],
 ['message','Message excerpt'], ['caption','Caption excerpt']
]);
const invalidText=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\uD800-\uDFFF]/u;

function plain(value,limit){
 return typeof value==='string'&&value.length<=limit&&!invalidText.test(value);
}

function language(tag){
 if(typeof tag!=='string'||tag.length>80)throw Error('Choose the language of the captured text.');
 let base;
 try{base=new Intl.Locale(tag).language;}catch{}
 if(!languages.includes(base))throw Error('Choose a supported language for the captured text.');
 return base;
}

// Shared links sometimes arrive as the entire text/plain payload. A colon in ordinary prose is fine.
const linkOnly=/^(?:[a-z][a-z\d+.-]*:\/\/|(?:mailto|tel|sms|geo|magnet|blob|data|about|urn):)\S+$/i;

function safeURL(value){
 // Removing a query can change which document opens. Discard the locator as a whole.
 if(typeof value!=='string'||value.length>2000||!/^https?:\/\//i.test(value)||
    /[\s\\?#]|[\x00-\x1f\x7f]/u.test(value))return null;
 try{
  const url=new URL(value);
  return url.hostname&&!url.username&&!url.password?url.href:null;
 }catch{return null;}
}

function coordinate(value,min,label){
 if(value==null)return null;
 if(!Number.isSafeInteger(value)||value<min)throw Error('Invalid '+label+' in the captured source.');
 return value;
}

function metadata(input){
 const kind=input.kind;
 const page=coordinate(input.page,1,'page number');
 const startMs=coordinate(input.startMs,0,'caption start');
 const endMs=coordinate(input.endMs,0,'caption end');
 if(page!==null&&kind!=='document')throw Error('Only document captures can specify a page.');
 if((startMs!==null||endMs!==null)&&kind!=='caption')throw Error('Only caption captures can specify cue times.');
 if(endMs!==null&&(startMs===null||endMs<=startMs))throw Error('The caption must end after its start.');
 return {kind,url:['web','document','caption'].includes(kind)?safeURL(input.url):null,page,startMs,endMs};
}

function rawSelection(text,selection){
 const {unit,start,end,quote}=selection;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>text.length)return null;
 let a=start,b=end;
 if(unit==='scalar'){
  const chars=Array.from(text);
  if(end>chars.length)return null;
  a=chars.slice(0,start).join('').length;
  b=a+chars.slice(start,end).join('').length;
 }else if(unit!=='utf16')return null;
 // A raw range must match its quote before converting newline coordinates to the chapter edition.
 if(text.slice(a,b)!==quote)return null;
 const splitsNewline=i=>text[i-1]==='\r'&&text[i]==='\n';
 if(splitsNewline(a)||splitsNewline(b))return null;
 return [text.slice(0,a).replace(/\r\n?/g,'\n').length,text.slice(0,b).replace(/\r\n?/g,'\n').length];
}

function locate(raw,text,rev,selection){
 if(selection==null)return {pin:null,selectionStatus:'none'};
 const unfound={pin:null,selectionStatus:'not-found'};
 if(typeof selection!=='object'||!plain(selection.quote,maxChapter)||!selection.quote.trim())return unfound;
 let range;
 if(['start','end','unit'].some(k=>Object.hasOwn(selection,k))){
  range=rawSelection(raw,selection);
  if(!range)return unfound;
 }else{
  const quote=selection.quote.replace(/\r\n?/g,'\n');
  const first=text.indexOf(quote);
  if(first<0)return unfound;
  if(text.indexOf(quote,first+1)>=0)return {pin:null,selectionStatus:'ambiguous'};
  range=[first,first+quote.length];
 }
 try{return {pin:makePin(text,rev,...range),selectionStatus:'pinned'};}catch{return unfound;}
}

export async function normalizeCapture(input,fallbackLanguage){
 if(!input||input.schema!==captureSchema)throw Error('This capture format is unsupported. Paste its text instead.');
 if(!titles.has(input.kind))throw Error('Unknown source type. Paste its text instead.');
 if(!plain(input.text,maxChapter)||!input.text.trim())throw Error('Include the excerpt as plain text (up to 90,000 UTF-16 units).');
 if(linkOnly.test(input.text.trim()))throw Error('A link has no passage text. Paste the excerpt from the source.');
 const lang=language(input.lang??fallbackLanguage);
 if(input.title!=null&&!plain(input.title,180))throw Error('Use a source title of at most 180 characters.');
 const title=input.title?.trim()||titles.get(input.kind);
 const origin=metadata(input),text=canonical(input.text);
 const rev=await revision(text,lang);
 return {schema:captureSchema,title,text,lang,rev,origin,...locate(input.text,text,rev,input.selection)};
}

export async function restoreCapture(capture,edition){
 const unavailable={status:'unavailable',pin:null,scope:'captured-copy'};
 if(!capture||capture.schema!==captureSchema||!capture.pin||!edition)return unavailable;
 try{
  const text=canonical(edition.text),lang=language(edition.lang),rev=await revision(text,lang);
  if(lang!==capture.lang||rev!==capture.rev||!verify(text,rev,capture.pin))return unavailable;
  return {status:'located',pin:makePin(text,rev,capture.pin.start,capture.pin.end),scope:'captured-copy'};
 }catch{return unavailable;}
}
