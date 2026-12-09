// Actor ports and surface boundaries come directly from the original Desk
// grammar. Its roman frames mark names, but do not mark the verb or object.
import rawPacks from '../../packs.json' with {type:'json'};
import {validatePack,scene,segments,sentence,sceneAssessment} from '../../core.mjs';
import {scripts} from './archive.mjs';

const packs = rawPacks.map(validatePack);
const english = packs.find(p=>p.id==='en');
function ranges(tokens,line) {
  let offset = 0;
  return tokens.map(t=>{
    const start=offset;
    offset+=Array.from(t.text).length;
    return {...t,piece:{line,start,end:offset,quote:t.text,role:'meaning'}};
  });
}
const sourceScene=scene('give',0);
const checkScenes=[scene('receive',0,true),scene('give',1,true)];
function keyroom(pack) {
  const lang = pack.id;
  const targetId = 'keyroom/'+lang+'/recipient';
  const src = ranges(segments(pack,sourceScene),'source');
  const en = ranges(segments(english,sourceScene),'en');
  const lines = [{id:'source',kind:'source',lang,text:sentence(pack,sourceScene)}];
  let reading=[];
  if (pack.roman) {
    const convention = ({'zh-Hans':'Hanyu Pinyin',ko:'Nabu Key Room · Korean Latin reading',
      ja:'Nabu Key Room · Japanese Latin reading','ar-LB':'Nabu Key Room · Lebanese Latin reading',ru:'Nabu Key Room · Russian Latin reading'})[lang];
    if (convention) {
      reading=ranges(segments(pack,sourceScene,true),'reading');
      lines.push({id:'reading',kind:'transliteration',lang:lang.split('-')[0]+'-Latn',
        convention,text:sentence(pack,sourceScene,true),dir:'ltr'});
    }
  }
  lines.push({id:'en',kind:'translation',lang:'en',text:sentence(english,sourceScene)});
  const actorTarget = stream=>stream.find(t=>t.person===sourceScene.r);
  const predicate = stream=>stream.find(t=>t.node==='give');
  const framePieces = [actorTarget(src).piece,actorTarget(en).piece];
  if (reading.length) framePieces.push(actorTarget(reading).piece);
  for (const t of [predicate(src),predicate(en)]) framePieces.push({...t.piece,role:'cue'});
  const relations = [{
    id:'recipient',level:'syntax',targets:[targetId],pieces:framePieces,
    explanations:{en:'In this handoff, '+pack.actors[sourceScene.r].base+' receives the key from '+pack.actors[sourceScene.g].base+'.',
      fr:'Dans cet échange, '+pack.actors[sourceScene.r].base+' reçoit la clé de '+pack.actors[sourceScene.g].base+'.'}
  }];
  for (const t of src.filter(t=>t.node)) {
    const other = en.find(e=>e.node===t.node && e.person===t.person);
    if (!other) continue;
    const pieces = [t.piece,other.piece];
    const nameReading = t.person===null ? null : reading.find(r=>r.person===t.person);
    if (nameReading) pieces.push(nameReading.piece);
    // Marked actor / verb / noun slots license phrase-level links only. In
    // particular, changing the language can move articles, particles and names.
    const body = t.node==='people'
      ? {en:'This name identifies a participant in the handoff.',fr:'Ce nom désigne une personne qui participe à cet échange.'}
      : {en:'In this sentence “'+t.text+'” corresponds to “'+other.text+'”.',
        fr:'Dans cette phrase, « '+t.text+' » correspond à « '+other.text+' » en anglais.'};
    relations.push({id:'slot-'+(t.person??t.node),level:'phrase',targets:[],pieces,explanations:body});
  }
  const target = {id:targetId,type:'construction',family:'sentence structure',label:'Who receives the key?'};
  const doc = {id:'keyroom/'+lang+'/give-0',edition:1,lang,
    script:scripts[lang.split('-')[0]]??'Latn',dir:pack.dir,title:lines[0].text,
    register:'Key Room · '+pack.title,lines,targets:[target],relations,
    provenance:{kind:'authored example',source:'labs/decision-desk/packs.json',format:pack.format,scene:sourceScene.id}};
  const demand={targetId,skill:'recognition',modality:'reading'};
  const exercises=checkScenes.map(item=>{
    const actors=[item.g,item.r].sort((a,b)=>a-b);
    const choices = actors.map(i=>pack.actors[i].base);
    const accepts = actors.filter(i=>sceneAssessment(item,i).status==='match').map(i=>pack.actors[i].base);
    return {id:'keyroom/'+lang+'/'+item.id,move:'fresh',targetIds:[targetId],sourceLanguage:lang,
      promptLanguage:'en',responseLanguage:lang,contextId:'keyroom/'+lang+'/'+item.id,
      format:'choice',stimulus:sentence(pack,item),prompt:'Who receives the key in this sentence?',
      options:choices,answer:{status:'authored',accepted:accepts},demands:[demand],supports:[demand],
      ambiguity:'Choosing a recipient in this written scene cannot isolate which words or word-order cues determined the choice.',
      provenance:{kind:'authored example',source:'labs/decision-desk/core.mjs#sceneAssessment',pack:lang,scene:item.id}};
  });
  return {doc,exercises};
}
const authored=packs.map(keyroom);
export const keyrooms={documents:authored.map(p=>p.doc),exercises:authored.flatMap(p=>p.exercises)};
