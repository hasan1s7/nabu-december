// The same exercise validation, selector and evidence path serve every voice.
import {oralScenes} from './oral-scenes.mjs';
import {voiceAssets} from './voice-assets.mjs';

function oralExercises(pack, scene) {
  const {language,target}=pack;
  const id=language+'/'+scene.id;
  const sound=scene.listening;
  const speech=scene.speaking;
  const asset=voiceAssets[language+'-'+scene.id];
  const shared={sourceLanguage:language,promptLanguage:'en',targetIds:[target],
    provenance:{kind:'authored example',source:'alignment-packs/oral-scenes.mjs',target:pack.label,revision:1}};
  const listening={targetId:target,skill:'recognition',modality:'listening'};
  const speaking={targetId:target,skill:'production',modality:'speaking'};
  return [
    {...shared,id:'sound/'+id,contextId:'sound/'+id,move:'fresh',format:'choice',
      stimulusLanguage:language,stimulus:scene.caption,prompt:sound.question,responseLanguage:'en',
      audio:{...asset,id:'audio/'+asset.sha256,src:'./audio/'+language+'-'+scene.id+'.mp3',
        voice:'eSpeak NG synthetic · '+asset.voice,transcript:sound.transcript},
      options:sound.options,answer:{status:'authored',accepted:[sound.options[sound.correct]]},
      demands:[listening],supports:[listening],
      ambiguity:'A choice shows comprehension in this recording. It does not isolate which audible cue the listener used.'},
    {...shared,id:'voice/'+id,contextId:'voice/'+id,move:'use',format:'recording',
      stimulusLanguage:'en',stimulus:speech.situation,prompt:speech.instruction,responseLanguage:language,
      answer:{status:'authored',method:'human-rubric',accepted:[],
        rubric:{id:'oral-rubric/'+id,version:1,criteria:speech.criteria}},
      demands:[speaking],supports:[speaking],
      ambiguity:'A recording requires independent human review of the spoken response against this task’s criteria.'}
  ];
}

export const oral={documents:[],exercises:oralScenes.flatMap(pack=>
  pack.scenes.flatMap(scene=>oralExercises(pack,scene)))};
