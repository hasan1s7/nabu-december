(() => {
'use strict';
const $ = id => document.getElementById(id);
const catalogue = JSON.parse($('data').textContent);
const defaults = catalogue.rows;
const byId = new Map(defaults.map(row => [row.id,row]));
const clone = value => JSON.parse(JSON.stringify(value));
const fields = ['position','range','x','y','reason','status','positionKind','cueRoles','responseRoles','order'];
const statuses = {'defined':['task'],'conditional':['task','example'],'format-dependent':['example','unresolved-marker'],'support':['workflow-marker']};
const modes = ['reading','listening','writing','speaking'];
const stateLabels = {'defined':'Specified turn','conditional':'Depends on prompt','format-dependent':'Example turn','support':'Workflow'};
const eq = (a,b) => JSON.stringify(a)===JSON.stringify(b);
let rows=clone(defaults), currentId='dictation', dirty=false, returnY=0, drag=null;
const history=[];
const marker = r => ['workflow-marker','unresolved-marker'].includes(r.positionKind);
function sortRows(input) {
  return input.slice().sort((a,b)=>Number(marker(a))-Number(marker(b))||a.position-b.position||a.order-b.order||a.id.localeCompare(b.id));
}
function msg(text,error=false) {
  $('message').textContent=text;
  $('message').classList.toggle('error',error);
}
function labelRole(roles) {
  return Object.entries(roles).filter(pair=>pair[1]>0).map(pair=>pair[0][0].toUpperCase()+pair[0].slice(1)).join(' + ')||'—';
}
function badge(r) {
  if(r.positionKind==='workflow-marker')return ['Support','Workflow'];
  if(r.positionKind==='unresolved-marker')return ['Open','Child task unknown'];
  return [r.position,stateLabels[r.status]+(r.range[0]===r.range[1]?'':' · '+r.range.join('–'))];
}
function extraHeight(){
  const counts=new Map();
  for(const r of rows)if(!marker(r))counts.set(r.position,(counts.get(r.position)||0)+1);
  return Math.max(0,...Array.from(counts.values(),n=>n-23))*6;
}
function positions(plane) {
  const coordinates=new Map(),taken=[],counts=new Map();
  const outside=rows.filter(marker).length,extra=plane?0:extraHeight();
  let outsideIndex=0;
  for(const r of sortRows(rows)){
    let x,y;
    if(plane){
      const rx=38+r.x*3.64,ry=38+r.y*1.86;
      for(let step=0;step<2000;step++){
        const rad=2.8*Math.sqrt(step),a=step*2.39996323;
        x=Math.max(22,Math.min(418,rx+rad*Math.cos(a)));y=Math.max(30,Math.min(230,ry+rad*Math.sin(a)));
        if(taken.every(([u,v])=>(u-x)**2+(v-y)**2>=54))break;
      }
      taken.push([x,y]);
    }else if(marker(r)){
      x=38+outsideIndex*Math.min(11,350/Math.max(1,outside-1));y=235+extra;outsideIndex++;
    }else{
      const k=counts.get(r.position)||0;counts.set(r.position,k+1);
      x=38+r.position*3.64;y=166+extra-k*6;
    }
    coordinates.set(r.id,[Math.round(x*100)/100,Math.round(y*100)/100]);
  }
  return coordinates;
}
const svgNS='http://www.w3.org/2000/svg';
function svgEl(name,attrs,content){
  const node=document.createElementNS(svgNS,name);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  if(content!==undefined)node.textContent=content;
  return node;
}
// Static shapes and editable overlays share the authored chart's viewBox and packed centers.
const scaffold={};
for(const [key,id] of [['plane','plane'],['line','spectrum']]){
  const original=$(id).querySelector('svg'),copy=original.cloneNode(false);
  for(const element of original.children){if(element.classList.contains('bank-point'))break;copy.append(element.cloneNode(true));}
  scaffold[key]=copy;
}
function paint(id,plane,author=false){
  const el=$(id),svg=scaffold[plane?'plane':'line'].cloneNode(true),xy=positions(plane);
  const focus=author?currentId:'dictation';
  if(!plane){const extra=extraHeight();svg.setAttribute('viewBox','0 0 440 '+(261+extra));svg.querySelector('.axis-baseline').setAttribute('transform','translate(0 '+extra+')');}
  for(const r of sortRows(rows)){
    const [x,y]=xy.get(r.id),chosen=r.id===focus;
    const color=chosen?'#edbd82':marker(r)?'#a9c4b8':'#8dd9bf';
    const dot=svgEl('circle',{class:'bank-point','data-id':r.id,cx:x,cy:y,r:chosen?3:2.5,fill:r.status==='defined'?'#8dd9bf':'#173c39',stroke:color,'stroke-width':1});
    dot.append(svgEl('title',{},r.label));svg.append(dot);
    if(marker(r))svg.append(svgEl('path',{d:'M'+(x-3.5)+' '+y+'l3.5 -3.5 3.5 3.5 -3.5 3.5Z',fill:'none',stroke:'#a9c4b8','pointer-events':'none'}));
  }
  const [x,y]=xy.get(focus),ink='#edbd82';
  const ring=svgEl('circle',{cx:x,cy:y,r:author?9:6.5,fill:'transparent',stroke:ink,'stroke-width':1.6,'data-selected':focus});
  svg.append(ring);
  if(!author){
    const tx=x>=210?161:315,ty=plane?51:58;
    svg.append(svgEl('path',{d:'M'+x+' '+(y-7)+' L'+tx+' '+(ty+7),fill:'none',stroke:ink}));
    svg.append(svgEl('text',{x:tx,y:ty,fill:ink,'font-size':13,'text-anchor':'middle'},'Dictation'));
  }
  el.textContent='';el.append(svg);
}
function table(){
  const body=$('catalogue').tBodies[0],index=new Map([...body.rows].map(node=>[node.dataset.id,node]));
  for(const row of sortRows(rows)){
    const tr=index.get(row.id),bad=badge(row),cells=tr.cells;
    cells[0].firstElementChild.textContent=bad[0];cells[0].lastElementChild.textContent=bad[1];
    cells[2].textContent=labelRole(row.cueRoles)+' → '+labelRole(row.responseRoles);cells[3].textContent=row.reason;
    body.append(tr);
  }
}
function list(){
  const q=$('author-id').value.trim().toLowerCase(),li=$('matches');li.textContent='';
  const subset=sortRows(rows).filter(r=>(r.label+' '+r.id).toLowerCase().includes(q));
  for(const r of subset){
    const item=document.createElement('li'),b=document.createElement('button');b.type='button';b.dataset.id=r.id;b.setAttribute('aria-current',String(r.id===currentId));b.textContent=badge(r)[0]+' · '+r.label;item.append(b);li.append(item);
  }
  if(!subset.length){const n=document.createElement('li');n.textContent='No matching exercise.';li.append(n);}
}
const selected=()=>rows.find(r=>r.id===currentId);
function form(){
  const r=selected();
  $('eid').textContent=r.id;$('ename').textContent=r.label;$('eroles').textContent=labelRole(r.cueRoles)+' → '+labelRole(r.responseRoles);
  $('estate').textContent=r.description+' '+(marker(r)?'This item has a reserved registry marker. Edit the reason or its plane coordinates here.':'');
  const values={position:r.position,low:r.range[0],high:r.range[1],'coord-x':r.x,'coord-y':r.y,reason:r.reason};
  for(const [key,value] of Object.entries(values))$(key).value=value;
  ['position','low','high'].forEach(id=>$(id).disabled=marker(r));
  dirty=false;setButtons();
}
function setButtons(){
  $('apply').disabled=!dirty;$('discard').disabled=!dirty;$('export').disabled=dirty;$('undo').disabled=dirty||!history.length;
}
function renderEditor(){form();list();paint('edit-plane',true,true);}
function pick(id){
  if(!byId.has(id))return;
  if(dirty){msg('Apply or discard this draft before opening another exercise.',true);return;}
  currentId=id;renderEditor();msg('');
}
function remember(){history.push(clone(rows));if(history.length>100)history.shift();}
function require(value,text){if(!value)throw Error(text);}
const within=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function validate(r){
  require(Number.isInteger(r.position)&&within(r.position,0,100),'Position must be a whole number from 0 to 100.');
  require(Array.isArray(r.range)&&r.range.length===2&&r.range.every(n=>Number.isInteger(n)&&within(n,0,100))&&r.range[0]<=r.position&&r.position<=r.range[1],'The range must include the new position.');
  require([r.x,r.y].every(n=>within(n,0,100)),'Coordinates must be between 0 and 100.');
  require(typeof r.reason==='string'&&r.reason.trim()&&r.reason.length<=2000,'A short reason is required.');
  require(Object.prototype.hasOwnProperty.call(statuses,r.status)&&statuses[r.status].includes(r.positionKind),'Status and turn kind disagree.');
  if(marker(r)){
    const flow=r.positionKind==='workflow-marker';
    require(r.position===(flow?0:50)&&eq(r.range,flow?[0,0]:[0,100]),'Administrative and unresolved markers have reserved coordinates.');
  }
  require(Number.isInteger(r.order)&&r.order>=1&&r.order<=defaults.length,'Invalid tie order.');
  for(const roles of [r.cueRoles,r.responseRoles]){
    require(object(roles)&&Object.keys(roles).every(k=>modes.includes(k)),'Unknown language channel.');
    const vals=Object.values(roles);
    require(vals.every(n=>within(n,0,1))&&(!vals.length||Math.abs(vals.reduce((a,b)=>a+b,0)-1)<=1e-7),'Channel shares must sum to one or be empty.');
  }
}
function proposal(doc){
  require(object(doc)&&Object.keys(doc).length===3&&Object.keys(doc).every(k=>['schemaVersion','baseRevision','edits'].includes(k))&&doc.schemaVersion==='nabu.consume-produce.overrides.v1','This file must be a Nabu map revision.');
  require(doc.baseRevision===catalogue.revision,'The revision belongs to another published catalogue.');
  require(Array.isArray(doc.edits)&&doc.edits.length<=defaults.length,'Invalid edit count.');
  const next=clone(defaults),map=new Map(next.map(r=>[r.id,r])),seen=new Set();
  for(const patch of doc.edits){
    require(object(patch)&&map.has(patch.id)&&!seen.has(patch.id),'Unknown or duplicated exercise ID.');
    seen.add(patch.id);require(Object.keys(patch).every(k=>k==='id'||fields.includes(k)),'An edit attempted to replace a fixed exercise field.');
    const row=map.get(patch.id);
    for(const k of fields)if(Object.prototype.hasOwnProperty.call(patch,k))row[k]=clone(patch[k]);
    validate(row);
  }
  require(new Set(next.map(r=>r.order)).size===next.length,'The tie order repeats a position.');
  return next;
}
function exported(){
  const edits=[];
  for(const row of rows){
    const base=byId.get(row.id),patch={id:row.id};
    for(const field of fields)if(!eq(row[field],base[field]))patch[field]=row[field];
    if(Object.keys(patch).length>1)edits.push(patch);
  }
  return {schemaVersion:'nabu.consume-produce.overrides.v1',baseRevision:catalogue.revision,edits};
}
$('author-id').addEventListener('input',list);
$('matches').addEventListener('click',e=>{const b=e.target.closest('button[data-id]');if(b)pick(b.dataset.id);});
$('edit-form').addEventListener('input',()=>{dirty=true;setButtons();});
$('edit-form').addEventListener('submit',e=>{
  e.preventDefault();const row=selected();
  const patch={position:Number($('position').value),range:[Number($('low').value),Number($('high').value)],x:Number($('coord-x').value),y:Number($('coord-y').value),reason:$('reason').value.trim()};
  try{validate({...row,...patch});remember();Object.assign(row,patch);renderEditor();msg('Applied the placement to this copy.');}catch(error){msg(error.message,true);}
});
$('discard').onclick=()=>{renderEditor();msg('Discarded the draft.');};
$('undo').onclick=()=>{if(dirty||!history.length)return;rows=history.pop();renderEditor();msg('Undid the last applied change.');};
$('export').onclick=()=>{
  if(dirty)return;
  const blob=new Blob([JSON.stringify(exported(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='nabu-consume-produce-edits.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);msg('Exported the revisions to this catalogue.');
};
$('import').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    require(!dirty,'Apply or discard the draft before importing.');
    require(file.size<=500000,'The selected file is too large for a revision.');
    const next=proposal(JSON.parse(await file.text()));
    remember();rows=next;renderEditor();msg('Imported the saved revision against the published catalogue. Undo is available.');
  }catch(error){msg('Import failed. '+error.message,true);}finally{e.target.value='';}
};
const editPlot=$('edit-plane');
editPlot.onpointerdown=e=>{
  if(!e.target.closest('[data-selected]')){const dot=e.target.closest('.bank-point');if(dot)pick(dot.dataset.id);return;}
  const svg=editPlot.querySelector('svg'),point=svg.createSVGPoint(),matrix=svg.getScreenCTM().inverse(),at=event=>{
    point.x=event.clientX;point.y=event.clientY;return point.matrixTransform(matrix);
  };
  const start=at(e),x0=Number($('coord-x').value),y0=Number($('coord-y').value),ring=e.target.closest('[data-selected]');
  drag={at,start,x0,y0,ring,center:[Number(ring.getAttribute('cx')),Number(ring.getAttribute('cy'))]};editPlot.setPointerCapture(e.pointerId);
};
editPlot.onpointermove=e=>{
  if(!drag)return;
  const cur=drag.at(e),dx=cur.x-drag.start.x,dy=cur.y-drag.start.y,clamp=n=>Math.max(0,Math.min(100,Math.round(n*100)/100));
  $('coord-x').value=clamp(drag.x0+dx/3.64);$('coord-y').value=clamp(drag.y0+dy/1.86);
  drag.ring.setAttribute('cx',drag.center[0]+dx);drag.ring.setAttribute('cy',drag.center[1]+dy);dirty=true;setButtons();
};
editPlot.onpointerup=editPlot.onpointercancel=()=>{drag=null;};
function enter(){
  returnY=window.scrollY;$('reader').hidden=true;$('editor').hidden=false;renderEditor();window.scrollTo(0,0);$('author-id').focus();
}
$('open-editor').hidden=false;
$('open-editor').onclick=enter;
$('leave-editor').onclick=()=>{
  if(dirty){msg('Apply or discard the current draft before returning.',true);return;}
  table();paint('plane',true);paint('spectrum',false);$('editor').hidden=true;$('reader').hidden=false;
  window.scrollTo(0,returnY);$('open-editor').focus({preventScroll:true});msg('');
};
if(location.hash==='#author')enter();
})();
