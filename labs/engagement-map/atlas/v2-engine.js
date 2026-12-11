/* The rungs and decision weights are authored V2 defaults. Fit and calibrate them with delayed learner responses. */
(function install(root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.NabuV2 = engine;
})(typeof globalThis === 'undefined' ? this : globalThis, function createNabu() {
  'use strict';
  const bank = [
    ['continue','Keep reading',0,'reading',0,null],
    ['meaning','See the meaning here',5,'reading',6,null],
    ['distinguish','Recognize the meaning in context',15,'reading',14,'meaning'],
    ['listen','Recognize the word by ear',18,'listening',18,'listen'],
    ['chooseForm','Recognize the form in context',30,'reading',24,'form'],
    ['supply','Supply the hidden word',62,'writing',35,'retrieve'],
    ['write','Write an original message',94,'writing',50,'write'],
    ['speak','Say it in a new scene',100,'speaking',55,'speak']
  ].map(([id,title,rung,channel,seconds,skill])=>Object.freeze({id,title,rung,channel,seconds,skill}));
  Object.freeze(bank);
  const byId = Object.fromEntries(bank.map(x=>[x.id,x]));
  const skills = ['meaning','listen','form','retrieve','write','speak'];
  const DAY = 86400000;
  const clamp = (x,a,b)=>Math.min(b,Math.max(a,x));
  const last = arr => arr[arr.length-1];
  const stamp = value=>typeof value==='number'?value:Date.parse(value);
  const H = p=>p<=0||p>=1?0:-p*Math.log2(p)-(1-p)*Math.log2(1-p);

  function collect(input,now) {
    const occurrence=input.occurrence||{}, ids=new Set(), records=[];
    for (const event of input.history||[]) {
      if (!event || !event.id || ids.has(event.id)) continue;
      const when=stamp(event.at), action=byId[event.actionId];
      if (!Number.isFinite(when)||when>now||!action||!event.occurrenceId) continue;
      if (!occurrence.termId||!occurrence.language||!occurrence.senseId||
        event.termId!==occurrence.termId||event.language!==occurrence.language||event.senseId!==occurrence.senseId) continue;
      if (action.skill && !['meaning','listen'].includes(action.skill) &&
          (!occurrence.formId||event.formId!==occurrence.formId)) continue;
      if (event.channel && event.channel!==action.channel) continue;
      ids.add(event.id);
      records.push({event,action,when,same:event.occurrenceId===occurrence.id,age:(now-when)/DAY});
    }
    return records.sort((a,b)=>a.when-b.when);
  }

  function summarize(records) {
    const state=Object.fromEntries(skills.map(s=>[s,{positive:0,negative:0,p:.5,weight:0,evidenceIds:[]}]));
    const best = [], lastCue = new Map(), revealed = new Map();
    for (const record of records) {
      const {event,action,when,age}=record;
      const episode=event.occurrenceId;
      if (event.outcome==='hint' || action.id==='meaning' && event.outcome==='seen') {
        revealed.set(episode,when); continue;
      }
      if (!action.skill || event.assisted || when-(revealed.get(episode)??-Infinity)<DAY ||
          !['accepted','missed'].includes(event.outcome)) continue;
      // Keep the first scored response in this source/skill/day; repeating one prompt adds little independent evidence.
      const key=episode+'|'+action.skill;
      if (when-(lastCue.get(key)??-Infinity)>=DAY) {
        best.push({skill:action.skill,positive:event.outcome==='accepted',weight:Math.pow(.5,age/21),id:event.id});
        lastCue.set(key,when);
      }
    }
    for (const {skill,positive,weight,id} of best) {
      const cell=state[skill];
      cell[positive?'positive':'negative']+=weight;
      cell.weight+=weight; cell.evidenceIds.push(id);
    }
    for (const cell of Object.values(state)) cell.p=(1+cell.positive)/(2+cell.weight);
    return state;
  }

  function information(p, action) {
    if (!action.skill) return 0;
    // Illustrative binary response model. A selected response permits more guessing than a supplied word.
    const q=action.rung<50?.33:.1, hit=.88;
    const success=p*hit+(1-p)*q;
    return H(success)-p*H(hit)-(1-p)*H(q);
  }

  function recommend(input={}) {
    const now=stamp(input.now??Date.now());
    if (!Number.isFinite(now)) throw TypeError('Supply a valid current time');
    const records=collect(input,now), state=summarize(records);
    const budget=Number.isFinite(input.budgetSeconds)?Math.max(0,input.budgetSeconds):60;
    const friction=Number.isFinite(input.friction)?clamp(input.friction,0,1):.25;
    const channels=input.availableChannels || ['reading','listening','writing','speaking'];
    const policy=input.policy==='fixed'?'fixed':'history';
    const goal=input.goal||'understand', intent=input.intent||'practice';
    const feasible=bank.filter(a=>a.id==='continue'||a.seconds<=budget && channels.includes(a.channel) &&
      (!input.availableActionIds || input.availableActionIds.includes(a.id)));
    const current=records.filter(r=>r.same&&r.age<1);
    const skip=last(current.filter(r=>r.event.outcome==='skipped'));
    const hasReveal=current.some(r=>r.event.outcome==='hint'||r.action.id==='meaning'&&r.event.outcome==='seen');
    const counts=records.filter(r=>r.action.skill && ['accepted','missed','hint','unresolved'].includes(r.event.outcome));
    function returnAction(id,reason,used=[],ranked=null) {
      return {policy,action:byId[id],reason,state,evidenceIds:[...new Set(used)],ranked:ranked||
        [{id,score:0,seconds:byId[id].seconds}],feasibleIds:feasible.map(a=>a.id)};
    }
    if (intent==='consume') return returnAction('continue','The learner is reading. Keep their place and wait for a request.');
    if (skip && input.resumePractice!==true) return returnAction('continue','The learner skipped practice at this occurrence. Return to the passage.',[skip.event.id]);
    if (intent==='lookup') {
      if (hasReveal) return returnAction('continue','The meaning has been shown. Return to the source sentence.');
      return feasible.includes(byId.meaning)?returnAction('meaning','The learner asked for help with this occurrence.'):
        returnAction('continue','The requested help is outside the current budget or available channels.');
    }
    const candidates=feasible.filter(a=>a.skill);
    if (!candidates.length) return returnAction('continue','The available time and channels favor continuing the passage.');
    if (friction>=.9 && intent!=='produce') return returnAction('continue','Interruption cost is high. Keep reading.');
    const mode=input.objective||'balanced';
    const production=input.productionChannel==='writing'?'write':channels.includes('speaking')?'speak':'write';
    const focus=input.focus==='form'?'form':input.focus==='listening'?'listen':'meaning';
    const goalSkill=intent==='produce'||goal==='produce'?production:goal==='retrieve'?'retrieve':focus;
    const path=goalSkill==='meaning'?[focus]:[...new Set([focus,'retrieve',goalSkill])];
    const evidenceIds=path.flatMap(s=>state[s].evidenceIds);
    const recommendedSkill=path.find(s=>state[s].p<.61)||goalSkill;
    const previous=last(current.filter(r=>r.action.skill && r.event.outcome!=='seen'));
    const fixedIndex=Math.min(counts.length,candidates.length-1);
    const ranked=candidates.map((a,i)=>{
      const info=information(state[a.skill].p,a);
      let score;
      if (policy==='fixed') score=1-Math.abs(fixedIndex-i);
      else if (mode==='fastest') score=(a.skill===goalSkill?3:path.includes(a.skill)?1:0)-a.seconds/180;
      else if (mode==='information') score=info*(path.includes(a.skill)?1:.35)/(1+friction*a.seconds/35);
      else {
        score=(a.skill===recommendedSkill?2:0)+(a.skill===goalSkill?.45:0)+(path.includes(a.skill)?.5:0)
          +(1-state[a.skill].p)*.4-friction*a.seconds/80;
        if (previous?.action.id===a.id) score-=1.9;
      }
      return {id:a.id,score,informationBits:info,seconds:a.seconds};
    }).sort((a,b)=>b.score-a.score||a.seconds-b.seconds);
    const chosen=ranked[0].id;
    const fixedReason='The fixed ladder uses '+counts.length+' prior practice opportunities and the available exercises.';
    const reasons={balanced:'The next skill to check is '+recommendedSkill+'. The time budget, recent attempts and available channels favor this exercise.',
      fastest:'Prioritize a first attempt at the requested goal within the time budget.',
      information:'This check has the highest estimated information value after adjusting for its time and relevance to the goal.'};
    return returnAction(chosen,policy==='fixed'?fixedReason:reasons[mode]||reasons.balanced,
      policy==='fixed'?counts.map(r=>r.event.id):mode==='balanced'?[...evidenceIds,...(previous?[previous.event.id]:[])]:mode==='information'?skills.flatMap(s=>state[s].evidenceIds):[],ranked);
  }
  function compare(input={}) {
    const fixed=recommend({...input,policy:'fixed'}), history=recommend({...input,policy:'history'});
    return {fixed,history,changed:fixed.action.id!==history.action.id};
  }
  function explain(input={}) {
    const result=recommend(input);
    const decisiveEvidenceIds=result.evidenceIds.filter(id=>recommend({...input,history:(input.history||[]).filter(e=>e.id!==id)}).action.id!==result.action.id);
    return {...result,decisiveEvidenceIds};
  }
  return Object.freeze({bank,recommend,compare,explain});
});
