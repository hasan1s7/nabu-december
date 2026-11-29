/** Authored fictional observations for reading the learner-profile interface.
 * These are not learner outcomes, model evaluations or new language exercises.
 * Exactly six existing words per language are illustrated per sample learner.
 * The original catalog, saved history and semantic geometry are not changed.
 */
import {normalizeLearnerEvidence,normalizeLearnerSchedule} from './learner-profile.mjs';
export const DEMO_LEARNER_NOTICE='Fictional learning records · interface demonstration';
export const DEMO_LEARNER_TIME_ORIGIN=Date.UTC(2026,9,1);
const DAY=86400000;
const profileOrder=['sample-maya','sample-samir','sample-elena'];

export function enrichDemoProfile(profile){
  if(!profile?.isDemo || !profileOrder.includes(profile.id))return profile;
  const firstSeen=new Map();
  for(const event of profile.events||[])firstSeen.set(event.nodeId,Math.min(firstSeen.get(event.nodeId)??Infinity,event.day));
  const codes=[...new Set(profile.nodes.map(node=>node.language))];
  const records=[],schedules=new Map(),selected=[];
  const profileIndex=profileOrder.indexOf(profile.id),asOf=DEMO_LEARNER_TIME_ORIGIN+30*DAY-1;
  const makeSchedule=(reps,lastReview,dueDay,state='review')=>({algorithm:'nabu-srs-v1',state:reps?state:'new',
    step:0,due:DEMO_LEARNER_TIME_ORIGIN+(dueDay-1)*DAY+12*3600000,
    interval:reps?4:0,ease:2.5,reps,lapses:state==='relearning'?1:0,lastReview:reps?lastReview:null});
  for(const language of codes){
    const eligible=profile.nodes.filter(node=>node.language===language && firstSeen.has(node.id));
    const book=eligible.find(node=>node.conceptId==='work.book');
    const remaining=eligible.filter(node=>node!==book && firstSeen.get(node.id)<=24)
      .sort((a,b)=>firstSeen.get(a.id)-firstSeen.get(b.id)||a.id.localeCompare(b.id,'en'));
    const targets=[...(book?[book]:[]),...remaining].slice(0,6);
    for(const [index,node] of targets.entries()){
      const scenario=(index+2+profileIndex)%6,start=firstSeen.get(node.id);
      const binding={profileId:profile.id,nodeId:node.id,language:node.language,
        glossLanguage:node.glossLanguage??null,conceptId:node.conceptId??null,context:node.context||''};
      const local=[];
      function add(modality,offset,result='correct',assistance='unaided',options={}){
        const day=Math.min(30,start+offset),at=DEMO_LEARNER_TIME_ORIGIN+(day-1)*DAY+12*3600000+local.length*60000;
        const event={id:`fixture:${profile.id}:${node.id}:${local.length}`,binding,modality,day,at,result,assistance,
          scope:options.scope||'isolated',newContext:!!options.newContext,
          retainedFromEventId:options.retainedFromEventId||null,
          taskId:`fixture-task:${node.id}:${modality}`,taskLabel:'Fictional example check'};
        local.push(event);records.push(event);return event;
      }
      if(scenario===1)add('recognition',0,'correct','assisted');
      if(scenario===2){add('recognition',0);add('recognition',1);add('recall',2,'correct','assisted');}
      if(scenario===3){add('recognition',0);add('recall',1);add('production',2,'unscored');}
      if(scenario===4){
        const anchor=add('recognition',0);add('recognition',2,'correct','unaided',{retainedFromEventId:anchor.id});
        add('recall',1);add('recall',3,'incorrect');add('production',3,'correct','assisted');
      }
      if(scenario===5){
        add('recognition',0,'correct','unaided',{scope:'compound'});
        add('recall',1,'correct','unaided',{newContext:true});add('production',2,'correct','unaided',{newContext:true});
      }
      const recognition=local.filter(event=>event.modality==='recognition'&&event.scope==='isolated'&&event.result!=='unscored');
      const recall=local.filter(event=>event.modality==='recall'&&event.scope==='isolated'&&event.result!=='unscored');
      const dueDay=[33,32,29,35,30,34][scenario],schedule=makeSchedule(recognition.length,recognition.at(-1)?.at||null,dueDay);
      const skills=recall.length?{production:makeSchedule(recall.length,recall.at(-1).at,dueDay,scenario===4?'relearning':'review')}:{};
      schedules.set(node.id,normalizeLearnerSchedule({learningMode:scenario===0?'reference':'learning',schedule,skills},
        {asOf,provenance:'fictional-scheduling'}));
      selected.push(node.id);
    }
  }
  const learnerEvidence=normalizeLearnerEvidence({schemaVersion:1,profileId:profile.id,timeOrigin:DEMO_LEARNER_TIME_ORIGIN,records},
    {nodes:profile.nodes,sourceProfileId:profile.id,profileId:profile.id,provenance:'fictional'});
  return {...profile,nodes:profile.nodes.map(node=>schedules.has(node.id)?{...node,learnerSchedule:schedules.get(node.id)}:node),
    learnerEvidence,learnerExamples:Object.freeze(selected),learnerNotice:DEMO_LEARNER_NOTICE};
}
