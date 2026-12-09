// Research adapter: transfer only a source-attested note with matching sense AND construction.
import {notes} from './lookup.mjs';
const direct=new Map(Object.entries(notes).map(([id,n])=>[id,n.gloss]));
const construction='until-weather-eases';
const evidence=[{id:'wind-eases',sense:notes['wind-eases'].sense,construction}];
export function chooseClue(target,useGraph=false) {
  if(direct.has(target.id))return {clue:direct.get(target.id),via:target.id};
  if(useGraph){const donor=evidence.find(n=>n.sense===target.sense&&n.construction===target.construction);
    if(donor)return {clue:direct.get(donor.id),via:donor.id};}
  return {clue:null,via:null};
}
// Equal-information flat control. Store the same author judgments under a composite key.
const flat=new Map(evidence.map(e=>[JSON.stringify([e.sense,e.construction]),e.id]));
export function chooseFlat(target) {
  if(direct.has(target.id))return {clue:direct.get(target.id),via:target.id};
  const id=flat.get(JSON.stringify([target.sense,target.construction]));
  return id ? {clue:direct.get(id),via:id} : {clue:null,via:null};
}
export const probes=[
  {id:'wind-eases',text:'Si viene otra ráfaga, aguantaremos aquí hasta que amaine.',sense:notes['wind-eases'].sense,construction,allow:true},
  {id:'boat',text:'Esperaremos hasta que amaine el viento.',sense:notes['wind-eases'].sense,construction,allow:true},
  {id:'anger',text:'Esperaremos hasta que amaine su indignación.',sense:'indignation-subsides',construction:'until-emotion-subsides',allow:false},
  {id:'already',text:'El viento ya ha amainado.',sense:notes['wind-eases'].sense,construction:'already-completed',allow:false},
];
if(import.meta.url===new URL('file:'+process.argv[1]).href){
 for(const p of probes)console.log(JSON.stringify({synthetic:true,text:p.text,direct:chooseClue(p),flat:chooseFlat(p),graph:chooseClue(p,true)}));
}
