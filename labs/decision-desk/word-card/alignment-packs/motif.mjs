// The Decision Desk exposes these exact scenes, candidate meanings, cited cue
// lines and keyed fresh probes. They describe context; no word gloss is inferred.
import {scenes,packs,span,cited} from '../../motif/scenes.mjs';
import {retrieve} from '../../motif/retrieve.mjs';
import {scripts} from './archive.mjs';

const readings = {
  guess:{en:'A possible location now',fr:'Un lieu possible au moment présent'},
  later:{en:'A future situation',fr:'Une situation future'},
  organ:{en:'An eye used for sight',fr:'Un œil, organe de la vue'},
  spring:{en:'A natural water source',fr:'Une source d’eau naturelle'}
};
const inference = {en:'An inference about the present',fr:'Une supposition sur le présent'};
function label(pack,key,lang) {
  return (pack.lang==='es' && key==='guess' ? inference : readings[key])[lang];
}
function point(pin,role) {
  return {line:pin.line,start:pin.start,end:pin.end,quote:pin.text,role};
}
function makeScene(s) {
  const pack = packs[s.pack];
  const trace = retrieve(s);
  if (![trace.tap,trace.target,...trace.citations].every(p=>cited(s,p))) throw Error('Unverified scene span '+s.id);
  const lines = s.lines.map(l=>({id:l.id,kind:'source',lang:s.pack,text:l.text}));
  const targets = [{id:pack.family,type:s.pack==='ar'?'term':'construction',
    family:s.pack==='ar'?'word/sense':'discourse',label:pack.candidates.map(k=>label(pack,k,'en')).join(' / ')}];
  // The discourse reading belongs to the reply as a whole. Eyes/springs are
  // the two possible senses of the selected Arabic word itself.
  const carrier = s.pack==='ar' ? trace.tap : trace.target;
  const pieces = [point(carrier,'meaning'),...trace.citations.map(c=>point(c,'cue'))];
  const readingsAvailable = pack.candidates.map(k=>label(pack,k,'en'));
  const explanations = {};
  for (const language of ['en','fr']) {
    explanations[language] = trace.meaning
      ? label(pack,trace.meaning,language)+'. '+(language==='en'?'The highlighted context supplies this reading.':'Le contexte souligné précise cette lecture.')
      : language==='en'?'The available context leaves both readings open.':'Le contexte laisse les deux lectures possibles.';
  }
  const relation = {id:'context',level:'context',targets:trace.meaning?[pack.family]:[],pieces,explanations,
    exposureKeys:trace.meaning?[pack.family+'/reading/'+trace.meaning]:[],
    alternatives:readingsAvailable.map(l=>({label:l})),
    ...(trace.meaning?{}:{missing:'The current edition has no single decisive cue.'})};
  return {id:'motif/'+s.id,edition:s.revision,lang:s.pack,script:scripts[s.pack]??'Latn',
    dir:s.pack==='ar'?'rtl':'ltr',title:s.lines.find(l=>l.id==='tap').text,
    register:'Written · authored context contrast',lines,relations:[relation],targets,
    provenance:{kind:'authored example',source:'labs/decision-desk/motif/scenes.mjs',scene:s.id,
      revision:s.revision,lookup:'motif/retrieve.mjs',stop:trace.stop,targets:trace.candidates}};
}
function freshChecks(pack) {
  const options = pack.candidates.map(k=>label(pack,k,'en'));
  const d = {targetId:pack.family,skill:'recognition',modality:'reading'};
  return pack.fresh.map(([stimulus,key],i)=>({
    id:pack.family+'/probe/'+i,move:'fresh',targetIds:[pack.family],sourceLanguage:pack.lang,
    promptLanguage:'en',responseLanguage:'en',contextId:pack.family+'/probe/'+i,format:'choice',stimulus,
    prompt:pack.lang==='ar'?'Which meaning of عين fits this context?':'Which reading does the context support?',
    options,answer:{status:'authored',accepted:[label(pack,key,'en')]},demands:[d],supports:[d],
    exposureKeys:[pack.family+'/reading/'+key],
    ambiguity:pack.lang==='ar'?'The choice checks the written sense of عين in this context. It does not measure recall or production.'
      :'The choice distinguishes the contextual readings. It cannot establish which particular word or grammatical cue the reader relied on.',
    provenance:{kind:'authored example',source:'labs/decision-desk/motif/scenes.mjs',family:pack.family,probe:i}
  }));
}
export const motif = {documents:scenes.map(makeScene),exercises:Object.values(packs).flatMap(freshChecks)};
