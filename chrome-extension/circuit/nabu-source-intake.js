/** Bounded, exact UTF-8 intake. Timings are supplied annotations, never evidence. */
export const MAX_UPLOAD_BYTES=100000;
export const MAX_SOURCE_UNITS=20000;
export const MAX_CUES=80;
const badText=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
const fail=message=>{throw new Error(message);};
export function checkSourceText(text,{empty=false}={}){
  if(typeof text!=='string'||badText.test(text))fail('Use valid Unicode text without unsupported control characters.');
  if(text.length>MAX_SOURCE_UNITS)fail('The passage exceeds 20,000 UTF-16 units. Nothing was truncated.');
  if(!empty&&!text.trim())fail('Load a file or paste some text first.');
  return text;
}
export function decodeTextUpload(buffer){
  if(!buffer||buffer.byteLength>MAX_UPLOAD_BYTES)fail('Choose a UTF-8 TXT, SRT or VTT file of at most 100 KB.');
  try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buffer);}
  catch{fail('The file is not valid UTF-8. Keep the original and export a UTF-8 text copy.');}
}
export function textareaText(text){return text.replace(/\r\n?/g,'\n');}
export function sourceOffsetFromTextarea(text,offset){
  if(!Number.isSafeInteger(offset)||offset<0)fail('The text selection is invalid.');
  let source=0,view=0;
  while(source<text.length&&view<offset){if(text[source]==='\r'&&text[source+1]==='\n')source++;source++;view++;}
  if(view!==offset)fail('The text selection is outside this source.');
  return source;
}
function rowsOf(raw){
  const rows=[];let start=0;
  for(const match of raw.matchAll(/\r\n|\r|\n/g)){rows.push({text:raw.slice(start,match.index),start,end:match.index});start=match.index+match[0].length;}
  rows.push({text:raw.slice(start),start,end:raw.length});return rows;
}
function seconds(value){
  const match=value.match(/^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{3})$/);
  if(!match||+match[2]>=60||+match[3]>=60)fail('Subtitle timestamps need valid hours, minutes and seconds.');
  return (+match[1]||0)*3600+(+match[2])*60+(+match[3])+(+match[4])/1000;
}
export function parseTextImport(raw,fileName){
  if(typeof raw!=='string'||badText.test(raw)||new TextEncoder().encode(raw).length>MAX_UPLOAD_BYTES)fail('Choose valid UTF-8 text of at most 100 KB; the original is unchanged.');
  if(typeof fileName!=='string'||!fileName||fileName.length>255||badText.test(fileName))fail('Use a file name of at most 255 UTF-16 units.');
  const format=fileName.match(/\.(txt|srt|vtt)$/i)?.[1].toLowerCase();
  if(!format)fail('Choose a TXT, SRT or VTT file. Other formats were not imported.');
  const sourceImport={schemaVersion:1,format,fileName,rawText:raw,textStatus:'original',cues:[]};
  if(format==='txt')return {text:checkSourceText(raw),segments:null,sourceImport};
  const rows=rowsOf(raw),blocks=[];let block=[];
  for(const row of rows){if(/^[ \t]*$/.test(row.text)){if(block.length){blocks.push(block);block=[];}}else block.push(row);}
  if(block.length)blocks.push(block);
  let header=false,text='';const segments=[];
  for(const lines of blocks){
    const first=lines[0].text.replace(/^\uFEFF/,'');
    if(format==='vtt'&&!header){if(!/^WEBVTT(?:[ \t].*)?$/.test(first))fail('A VTT file must begin with its WEBVTT header.');if(lines.some(row=>row.text.includes('-->')))fail('Separate the WEBVTT header and its first cue with a blank line.');header=true;continue;}
    if(format==='vtt'&&/^(NOTE|STYLE|REGION)(?:[ \t]|$)/.test(first))continue;
    const timing=lines.findIndex(row=>row.text.includes('-->'));
    if(timing<0||timing>1||timing===lines.length-1)fail('A subtitle cue needs its timing line and text.');
    const timingText=lines[timing].start===0?lines[timing].text.replace(/^\uFEFF/,''):lines[timing].text;
    const match=timingText.match(/^[ \t]*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3})[ \t]+-->[ \t]+((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3})(?:[ \t].*)?$/);
    if(!match)fail('The subtitle timing could not be read. The original is unchanged.');
    const startSeconds=seconds(match[1]),endSeconds=seconds(match[2]);
    if(endSeconds<=startSeconds||endSeconds>86400)fail('Subtitle timing needs a later end within 24 hours.');
    const sourceStart=lines[timing+1].start,sourceEnd=lines.at(-1).end,payload=raw.slice(sourceStart,sourceEnd);
    if(!payload.trim())fail('A subtitle cue needs nonempty text.');
    if(segments.length>=MAX_CUES)fail('The subtitle file exceeds 80 cues. Nothing was truncated.');
    if(segments.length)text+='\n';const start=text.length;text+=payload;const end=text.length,id='cue-'+(segments.length+1);
    sourceImport.cues.push({id,sourceStart,sourceEnd,start,end});
    segments.push({id,start,end,startSeconds,endSeconds,timingStatus:'provided'});
  }
  if(!segments.length)fail('No subtitle cues were found. The original is unchanged.');
  return {text:checkSourceText(text),segments,sourceImport};
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validateSourceSegments(text,segments){
  if(segments==null)return null;
  if(!Array.isArray(segments)||segments.length>MAX_CUES)fail('Use at most 80 source segments.');
  const seen=new Set();let lastEnd=0;
  for(const s of segments){
    if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).some(k=>!['id','start','end','startSeconds','endSeconds','timingStatus'].includes(k)))fail('A source segment has unsupported fields.');
    if(typeof s.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(s.id)||seen.has(s.id))fail('Source segments need distinct bounded identifiers.');
    const split=i=>i>0&&i<text.length&&/[\uD800-\uDBFF]/.test(text[i-1])&&/[\uDC00-\uDFFF]/.test(text[i]);
    if(!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<lastEnd||s.end<=s.start||s.end>text.length||split(s.start)||split(s.end))fail('Source ranges must be exact, ordered and nonoverlapping.');
    const start=s.startSeconds??null,end=s.endSeconds??null,status=s.timingStatus??'none';
    if(!['provided','estimated','none'].includes(status)||(start===null)!==(end===null)||(start===null)!==(status==='none')||start!==null&&(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>86400))fail('Source timings need paired finite bounds within 24 hours and a supplied timing status.');
    seen.add(s.id);lastEnd=s.end;
  }
  return segments;
}
export function validateSourceImport(text,sourceImport,segments=null){
  validateSourceSegments(text,segments);
  if(sourceImport==null)return null;
  if(typeof sourceImport!=='object'||Array.isArray(sourceImport)||sourceImport.schemaVersion!==1||!['original','edited'].includes(sourceImport.textStatus))fail('The original-file provenance has an unsupported shape.');
  if(Object.keys(sourceImport).some(key=>!['schemaVersion','format','fileName','rawText','textStatus','cues','timingStatus'].includes(key))||sourceImport.timingStatus!==undefined&&sourceImport.timingStatus!=='edited')fail('The original-file provenance has unsupported fields.');
  const parsed=parseTextImport(sourceImport.rawText,sourceImport.fileName);
  if(sourceImport.timingStatus==='edited'&&!parsed.segments)fail('A timing correction needs an original subtitle file.');
  const cues=Array.isArray(sourceImport.cues)?sourceImport.cues.map(c=>c&&({id:c.id,sourceStart:c.sourceStart,sourceEnd:c.sourceEnd,start:c.start,end:c.end})):null;
  if(sourceImport.format!==parsed.sourceImport.format||!equal(cues,parsed.sourceImport.cues)||sourceImport.cues.some(c=>Object.keys(c).length!==5))fail('The original subtitle cue mapping does not match the retained file.');
  if(sourceImport.textStatus==='original'){
    if(text!==parsed.text)fail('The active passage differs from the retained original; mark it as edited before saving.');
    if(parsed.segments){
      const timed=Array.isArray(segments)?segments.map(s=>s&&({id:s.id,start:s.start,end:s.end,startSeconds:s.startSeconds,endSeconds:s.endSeconds,timingStatus:s.timingStatus})):null;
      const rangeOnly=values=>Array.isArray(values)?values.map(s=>({id:s.id,start:s.start,end:s.end})):null;
      if(sourceImport.timingStatus==='edited'?!equal(rangeOnly(timed),rangeOnly(parsed.segments)):!equal(timed,parsed.segments))fail('Subtitle ranges or timings do not match the retained original file; explicit timing corrections keep their original text ranges.');
    }
  }else if(segments?.length)fail('An edited transcript cannot inherit the original file’s active cue timings.');
  return sourceImport;
}
export function intakeDraft(parsed,displayed){
  if(!parsed)return {text:checkSourceText(displayed),segments:null,sourceImport:null};
  if(displayed===textareaText(parsed.text))return {text:parsed.text,segments:parsed.segments,sourceImport:parsed.sourceImport};
  return {text:checkSourceText(displayed),segments:null,sourceImport:parsed.sourceImport?{...parsed.sourceImport,textStatus:'edited'}:null};
}
