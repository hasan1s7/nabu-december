/* Small reference implementation shared by the local desk and replay tests. */
export const NODES = ["transfer","give","receive","key","people","question"];
export function scene(frame, giver, otherPair=false) {
  if (!["give","receive","open"].includes(frame) || ![0,1].includes(giver)) throw Error("Unknown scene.");
  const offset = otherPair ? 2 : 0;
  const id=(otherPair?"recall-":"")+(frame==="open"?"open":frame+"-"+giver);
  return {id,frame,g:giver+offset,r:1-giver+offset,otherPair};
}
export function segments(pack,item,roman=false) {
  const source=roman?pack.roman:pack;
  if (!source) return [];
  const template=source.frames[item.frame], tokens=[];
  const re=/\{([gr])(?:\.([a-z]+))?\}|\[([a-z]+)\|([^\[\]]+)\]/g;
  let m, head=0, pos=0;
  function push(text,node=null,person=null) {
    tokens.push({text,node,person,start:pos,end:pos+text.length});pos+=text.length;
  }
  while ((m=re.exec(template))) {
    if(m.index>head)push(template.slice(head,m.index));
    if(m[1]) {
      const person=item[m[1]], forms=source.actors[person];
      const value=forms[m[2]||"base"];
      if(typeof value!=="string")throw Error("Missing name form.");
      push(value,"people",person);
    } else push(m[4],m[3]);
    head=re.lastIndex;
  }
  if(head<template.length)push(template.slice(head));
  return tokens;
}
export function sentence(p,item,roman=false){return segments(p,item,roman).map(x=>x.text).join("");}
export function validatePack(p){
  const bounded=(v,n)=>typeof v==="string" && v.length>0 && v.length<=n;
  if(!p||p.format!=="nabu.keyroom/1" || !bounded(p.id,48)||!/^[A-Za-z0-9-]+$/.test(p.id)||!["rtl","ltr"].includes(p.dir)||!bounded(p.title,70))throw Error("Check the pack format, language ID, name and direction.");
  for(const n of NODES)if(!bounded(p.terms?.[n],80))throw Error("Missing node label: "+n);
  for(const group of p.roman?[p,p.roman]:[p]){
    if(!Array.isArray(group.actors)||group.actors.length!==4)throw Error("This scene requires four named characters.");
    for(const f of group.actors){if(!bounded(f.base,65)||Object.entries(f).some(([k,v])=>!/^[a-z]+$/.test(k)||!bounded(v,65)))throw Error("Invalid character form.");}
    if(new Set(group.actors.map(a=>a.base)).size!==4)throw Error("Character names must be distinguishable.");
    for(const f of ["give","receive","open"]){
      const t=group.frames?.[f];if(!bounded(t,800))throw Error("Missing or long frame: "+f);
      if(!/\{g(?:\.[a-z]+)?\}/.test(t)||!/\{r(?:\.[a-z]+)?\}/.test(t))throw Error("Both role placeholders are required in this two-person fixture.");
      const stripped=t.replace(/\{[gr](?:\.[a-z]+)?\}|\[([a-z]+)\|([^\[\]]+)\]/g,"");
      if(/[{}\[\]]/.test(stripped))throw Error("Invalid template marker.");
      for(const pair of [false,true])for(const g of [0,1]){
        const seg=segments(p,scene(f,g,pair),group!==p);
        if(seg.some(x=>x.node&&!NODES.includes(x.node)))throw Error("Unknown node in frame.");
      }
    }
  }
  return p;
}
export function versionForCase(c,v,branch="assignment") {
  if(![1,2,3].includes(v))throw Error("Unknown source revision.");
  return {sourceId:c.id,version:v===2&&branch==="wording"?"2w":v,expected:{target:v===3?null:v===1||branch==="wording"?"a":"b",scope:"limited"}};
}
export function assess(source,answer) {
  if(!source||typeof source.sourceId!=="string"||!source.sourceId||source.version===undefined||!source.expected||Array.isArray(source.expected)||typeof source.expected!=="object"||!Object.keys(source.expected).length)throw Error("Source requires an identity, revision and at least one explicit field.");
  if(!answer || answer.kind==="skip" || answer.kind==="save")return {status:"unassessed",diff:[]};
  if(answer.sourceId!==source.sourceId)return {status:"different_source",diff:[]};
  if(answer.version!==source.version)return {status:"stale",diff:[]};
  const needs=Object.keys(source.expected).filter(k=>source.expected[k]===null);
  if(needs.length)return {status:answer.kind==="ask"?"appropriate_clarification":"source_incomplete",diff:needs};
  if(answer.kind==="ask")return {status:"clarification_requested",diff:[]};
  if(answer.kind!=="answer")return {status:"unassessed",diff:[]};
  const fields=answer.fields||{};
  const diff=[...new Set([...Object.keys(source.expected),...Object.keys(fields)])].filter(k=>fields[k]!==source.expected[k]);
  return {status:diff.length?"mismatch":answer.assisted?"assisted_match":"match",diff};
}
export function sceneAssessment(item,choice,assisted=false,reply=false){
  const source={sourceId:item.id,version:reply?2:1,expected:{recipient:item.frame==="open"&&!reply?null:item.r}};
  return assess(source,{sourceId:item.id,version:source.version,kind:choice==="ask"?"ask":"answer",fields:{recipient:choice},assisted});
}
export function reviewDelta(previous,current,readback){
  const before=assess(previous,readback);
  const fields=Object.keys(current.expected);
  if(previous.sourceId!==current.sourceId||!["match","assisted_match"].includes(before.status)){
    return {preserved:[],recheck:fields,unresolved:fields.filter(k=>current.expected[k]===null)};
  }
  const preserved=fields.filter(k=>current.expected[k]!==null && previous.expected[k]===current.expected[k] && readback.fields[k]===current.expected[k]);
  return {preserved,recheck:fields.filter(k=>!preserved.includes(k)),unresolved:fields.filter(k=>current.expected[k]===null)};
}
export function createLedger(){
  const byId=new Map();
  return {commit(id,event){
      function stable(v){if(v===null||typeof v!=="object")return JSON.stringify(v);if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+stable(v[k])).join(",")+"}";}
      const fingerprint=stable(event);
      if(byId.has(id)){if(byId.get(id)!==fingerprint)throw Error("Conflicting receipt ID.");return false;}
      byId.set(id,fingerprint);return true;},size(){return byId.size;}};
}
export function cues(pack,item,layout,last) {
  const names=segments(pack,item).filter(t=>t.person!==null).map(t=>t.person);
  return {lastName:names[names.length-1]??null,left:layout[0],repeat:last??null};
}
export function shortcuts(rows) {
  return ["lastName","left","repeat"].map(id=>{
    const evidence=rows.filter(r=>r.fresh&&!r.assisted&&r.operation==="recognition"&&r.item.frame!=="open"&&typeof r.choice==="number"&&r.cues[id]!==null);
    return {id,n:evidence.length,matches:evidence.filter(r=>r.choice===r.cues[id]).length};
  });
}
export function nextItem(pack,seen,rows,last,rng=Math.random) {
  const pool=["give","receive"].flatMap(f=>[scene(f,0),scene(f,1)]).filter(i=>!seen.has(i.id));
  if(!pool.length)return null;
  const fit=shortcuts(rows).filter(h=>h.n===0||h.n===h.matches);
  const ranked=pool.map(item=>{
    const k=cues(pack,item,[0,1],last);
    // Side is randomized at presentation. It has no content-specific ranking value.
    const votes=[item.r,...fit.filter(h=>h.id!=="left"&&k[h.id]!==null).map(h=>k[h.id])];
    const one=votes.filter(v=>v===1).length;
    return {item,split:one*(votes.length-one),tie:rng()};
  });
  ranked.sort((a,b)=>b.split-a.split||a.tie-b.tie);return ranked[0].item;
}
export function graphFixture(p){
  const sourceId="keyroom:"+p.id,edges=[["transfer","give"],["transfer","receive"],["transfer","key"],["transfer","people"],["transfer","question"]];
  return {schemaVersion:1,id:"desk:"+p.id,version:"1",sources:[{sourceId,lineageId:null,locator:"Authored practice pack",kind:"illustration"}],
  nodes:NODES.map(id=>({id,type:id==="transfer"?"relation":"concept",text:p.terms[id],language:p.id,provenanceRefs:[sourceId]})),
  factors:edges.map(([a,b],i)=>({id:"f"+i,type:"scene association",semantics:"association",status:"authored-unreviewed",fixtureOnly:true,provenanceRefs:[sourceId],members:[{nodeId:a,role:"scene"},{nodeId:b,role:"associated concept"}]}))};
}

export function decisionRecord(c,step,branch,history){
  const current=versionForCase(c,step,branch);
  const last=history[history.length-1]||null;
  const previous=last?versionForCase(c,last.step,last.version==="2w"?"wording":"assignment"):null;
  return {schema:"nabu.handoff/v1",illustrative:true,caseId:c.id,sourceVersion:step,sourceRevision:current.version,sourceVariants:c.copy,wordingControl:c.restatement,question:c.question,optionVocabulary:{a:c.targets[0],b:c.targets[1],limited:c.limit,overreach:c.bad},history:history.map(r=>({...r,currentStatus:assess(current,r).status})),machineCheck:{schema:"nabu.handoff-check/v1",current,previous,receipt:last},authorization:"Human-owned. No action executed."};
}
