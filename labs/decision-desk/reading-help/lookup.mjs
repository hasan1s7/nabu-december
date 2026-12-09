import {SOURCES, OCCURRENCES} from '../word-card/content.mjs';
import {locateOccurrence} from '../source-anchor.mjs';

const edition = SOURCES.find(s => s.id === 'es/refugio' && s.version === 1);
function span(id, quote) {
  const segment = edition.segments.find(s => s.id === 'storm');
  const index = segment.text.indexOf(quote);
  if (index < 0 || index !== segment.text.lastIndexOf(quote)) throw Error('Ambiguous authoring span');
  const prefix = segment.text.slice(0, index);
  const start = Array.from(prefix).length;
  return {id, segmentId:segment.id, start, end:start + Array.from(quote).length, quote,
    prefix, suffix:segment.text.slice(index + quote.length)};
}
export const passage = {...edition, annotations:[...edition.annotations, span('wind-eases','amaine'), span('gust','ráfaga')]};
const sense = 'es/amainar/weather-eases';
export const profiles = {new:'No prior record', returning:'Prior independent recognition'};
export const prior = Object.freeze({id:'prior-weather-01', source:'es/puerto', revision:1, span:'viento',
  quote:'Al anochecer amainó el viento.', prompt:'What happened to the wind?', response:'It eased.',
  key:'It eased.', sense, skill:'recognition', first:true, helpAt:null, at:'2026-12-01T13:00:00Z'});
export const notes = {
  'wind-eases':{sense, gloss:'Until the wind lets up.', detail:'They plan to stay in the shelter until the gusts ease.'},
  gust:{sense:'es/ráfaga/gust',gloss:'A sudden gust of wind.',detail:'Another gust would keep them in the shelter.'}
};
export function anchor(id) {
  const ref = {contentId:passage.id,version:passage.version,annotationId:id};
  const hit = locateOccurrence(passage, ref);
  if (hit.status !== 'located') throw Error('Original occurrence unavailable');
  return {source:hit.contentId,revision:hit.version,segment:hit.segmentId,span:id,range:hit.scalar,quote:hit.quote};
}
export function resolve(ref, history, fail = false) {
  const pinned = anchor(ref.span);
  if (pinned.source !== ref.source || pinned.revision !== ref.revision) throw Error('Original revision unavailable');
  const base = {anchor:pinned, practice:null, evidenceIds:[]};
  if (fail) return {...base,status:'failed',message:'Help didn’t load. Your place is here.'};
  const card = OCCURRENCES[ref.span];
  if (card) return {...base,status:'card',gloss:card.meaning,detail:card.build};
  const note = notes[ref.span];
  const evidence = history.find(e => e.sense === note.sense && e.skill === 'recognition' && e.first &&
    e.helpAt === null && e.response === e.key);
  return {...base,status:'source-note',gloss:note.gloss,detail:note.detail,expanded:!evidence,
    evidenceIds:evidence ? [evidence.id] : [], previous:evidence ?? null};
}
export function performLookup({reader,ref,previousAttempts,requestId,at}) {
  const history = reader === 'returning' ? [prior] : [];
  const failed = ref.span === 'gust' && !previousAttempts.some(e => e.anchor.span === ref.span);
  const result = resolve(ref,history,failed);
  const receipt = {id:requestId,reader,at,anchor:result.anchor,status:result.status,
    evidenceIds:result.evidenceIds,practice:null,synthetic:true};
  return {result,receipt};
}
