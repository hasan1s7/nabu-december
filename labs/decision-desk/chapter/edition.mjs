// Coordinates are offsets in the imported text, after CRLF → LF. Never search for a replacement occurrence.
export const chapterSchema='nabu.chapter/1';
export const languages=['ar','zh','en','fr','de','it','ja','ko','pt','ru','es','tr'];
export const maxChapter=90000;
export function canonical(text){
 if(typeof text!=='string')throw Error('Choose a text chapter.');
 const result=text.replace(/\r\n?/g,'\n');
 if(!result.trim()||result.length>maxChapter)throw Error('Choose a chapter of 1–90,000 characters.');
 if(result.includes('\0'))throw Error('Choose a plain-text chapter.');
 return result;
}
export async function revision(text,language){
 if(!languages.includes(language))throw Error('Choose a supported chapter language.');
 const bytes=new TextEncoder().encode(JSON.stringify([chapterSchema,language,canonical(text)]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
const splitsPair=(s,i)=>i>0&&i<s.length&&/[\uD800-\uDBFF]/.test(s[i-1])&&/[\uDC00-\uDFFF]/.test(s[i]);
export function pin(text,rev,start,end){
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>text.length||
  splitsPair(text,start)||splitsPair(text,end))throw Error('The original passage is unavailable.');
 return {rev,start,end,unit:'utf16',quote:text.slice(start,end)};
}
export function verify(text,rev,p){
 if(!p||p.rev!==rev||p.unit!=='utf16')return false;
 try{return pin(text,rev,p.start,p.end).quote===p.quote;}catch{return false;}
}
export function lines(text,rev){
 let offset=0;return text.split('\n').map((value,i)=>{
  const line={number:i+1,start:offset,end:offset+value.length,text:value};offset=line.end+1;
  if(value.length)line.pin=pin(text,rev,line.start,line.end);
  return line;
 });
}
