const readerRun={step:1,first:{},supports:{},showGloss:false,order:coin()?[1,0]:[0,1]};
function showReaderAnchor(focusQuote=false){
 const excerpt=data("catalogue-excerpt"), item=excerpt.item, ann=item.annotations[0];
 const anchor=window.NabuAnchor.locateOccurrence(item,{contentId:item.id,version:item.version,annotationId:ann.id});
 const b=modal(item.titleTranslation+" · Nabu reader");
 if(anchor.status!=="located"){lab(b,"receipt","This passage has changed. Reopen its source version.");return;}
 const step=readerRun.step, second=step===2, first=readerRun.first[step];
 const event=(type,extra={})=>log(type,{language:item.language,register:item.register,contentId:item.id,contentVersion:item.version,segmentId:second?anchor.segmentId:"s4",...extra});
 lab(b,"eyebrow",item.register+" · reading · "+item.creator);
 let token=null;
 for(const [k,segment] of item.segments.entries()){
  if(k===1&&!second)continue;
  const line=el(b,"p","readingline");line.dir="auto";line.lang=item.language;
  if(k===0)line.textContent=segment.text;
  else {
    const [start,end]=anchor.utf16;
    line.append(document.createTextNode(segment.text.slice(0,start)));
    token=button(line,anchor.quote,()=>{
      readerRun.showGloss=true;readerRun.supports[step]=true;event("catalogue_lens",{annotation:anchor.annotationId,scalar:anchor.scalar,utf16:anchor.utf16});showReaderAnchor();
    },"catalogue-token");
    line.append(document.createTextNode(segment.text.slice(end)));
  }
 }
 if(second&&readerRun.showGloss){
   const box=el(b,"div","insert");el(box,"strong",null,ann.meaning);lab(box,"fine",ann.usage);
   button(box,"Return to the source words",()=>{readerRun.showGloss=false;event("catalogue_return",{annotation:anchor.annotationId,scalar:anchor.scalar,utf16:anchor.utf16});showReaderAnchor(true);},"quiet");
 }
 el(b,"h3",null,second?"Which direction distinguishes the intended café?":"Could you direct a visitor to one particular café yet?");
 const yes=second?"Use its position opposite the landmark.":"Ask which café the sender means.";
 const no=second?"Use its proximity to the station.":"Send the visitor to the café near the station.";
 if(!first){
  const choices=el(b,"div","controls");for(const idx of readerRun.order){
   button(choices,idx?yes:no,()=>{readerRun.first[step]={ok:Boolean(idx),assisted:Boolean(readerRun.supports[step])};event("catalogue_first_response",{operation:"recognition",modality:"reading",choice:idx?"distinguishes":"insufficient_landmark",matched:Boolean(idx),assisted:Boolean(readerRun.supports[step])});showReaderAnchor();},"quiet");
  }
 }else{
  const box=el(b,"div","insert");el(box,"strong",null,first.ok?"That follows from the message.":"That direction leaves two possibilities.");
  lab(box,"fine",second?"Both cafés are near the station. Only the café opposite the specified landmark is selected.":"Samer says there are two cafés near the station and asks which one Layla means.");
  if(!second)button(box,"Read Layla’s reply",()=>{readerRun.step=2;event("catalogue_next");showReaderAnchor();},"primary");
  else button(box,"Return to the desk",()=>{closeModal();go("desk");},"quiet");
 }
 const detail=el(b,"details");el(detail,"summary",null,"Source and annotation");lab(detail,"fine",item.id+" · version "+item.version+" · "+item.editorialStatus);
 lab(detail,"fine","Anchor "+anchor.segmentId+"/"+anchor.annotationId+" · Unicode scalar offsets "+anchor.scalar.join("–")+" · DOM UTF-16 offsets "+anchor.utf16.join("–")+". These questions were written for Decision Desk.");
 if(second)button(detail,"Download source location",()=>download(JSON.stringify(anchor,null,2),"application/json","nabu-source-location.json"),"quiet small");
 if(focusQuote&&token){token.focus({preventScroll:true});if(token.scrollIntoView)token.scrollIntoView({block:"nearest"});}
}
