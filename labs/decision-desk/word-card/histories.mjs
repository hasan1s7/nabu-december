import {encounter} from './engine.mjs';
import {PROMPTS} from './content.mjs';

// Synthetic rehearsal timelines. These profiles describe the fixture, never a real person.
export const profiles = [
  {id:'meaning', label:'Meaning now', goal:'reading'},
  {id:'retrieval', label:'Understands, cannot retrieve', goal:'friday'},
  {id:'production', label:'Ready to try producing', goal:'friday'},
  {id:'demonstrated', label:'Already demonstrated', goal:'friday'}
];

export function historyFor(profileId,lang='es') {
  if (!['es','ar'].includes(lang) || !profiles.some(p => p.id === profileId))
    throw Error('Unknown synthetic learner or language.');
  const events = [];
  const start = Date.UTC(2026,10,16,15);
  // Fields on a single fresh passage share one presentation time. There is no answer feedback in between.
  function answer(short, minute, response, delay=1500) {
    const prompt = PROMPTS[lang+'-'+short];
    const shownAt = start + minute * 60_000;
    events.push(encounter({id:[lang,profileId,short].join('/'), learnerId:profileId, kind:'answer',
      occurrenceId:prompt.occurrenceId,promptId:prompt.id,shownAt,at:shownAt+delay,helpAt:null,
      priorExposures:0,response:response ?? prompt.key}));
  }
  answer('meaning',0,profileId === 'meaning' ? (lang === 'es' ? 'hold the door in place' : 'sold') : undefined);
  if (profileId === 'meaning') return events;
  const retrieving = profileId === 'retrieval';
  if (lang === 'es') {
    answer('prior-who',30,undefined);
    answer('prior-when',30,retrieving ? 'past' : undefined,3100);
  } else {
    answer('prior-recipient',30,retrieving ? oppositeRecipient(PROMPTS['ar-prior-recipient']) : undefined);
  }
  if (retrieving) answer('recall',60,lang === 'es' ? 'aguantamos' : 'باع');
  if (profileId === 'demonstrated') answer('prior-production',90);
  return events;
}

function oppositeRecipient(prompt) {
  // Use an actual distractor if the authored question provides one.
  return prompt.options.find(value => value !== prompt.key);
}
