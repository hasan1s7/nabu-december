import { createExerciseEvent, dueQueue, readExerciseEvents, recordExerciseEvent } from './aligned-exercises.mjs';

import { choiceResponse, typedResponse } from './simulator-response.mjs';

export const MOVE_LABELS = Object.freeze({
  reveal: 'In-context reveal', contrast: 'Focused contrast', fresh: 'Fresh check', use: 'Use it'
});

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function action(label, callback, className = 'quiet') {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', callback);
  return node;
}

const replayStreams = new Map();
export function simulatorReplay(learnerId) {
  if (!replayStreams.has(learnerId)) replayStreams.set(learnerId, []);
  const events = replayStreams.get(learnerId);
  return {
    read: () => events.slice(),
    record: input => {
      const receipt = createExerciseEvent({...input, learnerId, stream:'replay'}, events);
      events.push(receipt);
      return receipt;
    }
  };
}

export function dueDescription(row, now = Date.now()) {
  const ability = row.skill + ' · ' + row.modality;
  const when = row.dueAt <= now ? 'due now' : 'due ' + new Intl.DateTimeFormat(undefined, {
    month:'short', day:'numeric', hour:'numeric', minute:'2-digit'
  }).format(new Date(row.dueAt));
  return ability + ' · ' + when;
}

const statusLabels = {
  match: 'Your answer fits.', mismatch: 'Your answer differs from the authored answer.',
  assisted_match: 'Your answer fits with support.', needs_review: 'Saved for review.',
  draft: 'Saved as an unreviewed draft.', revised: 'Revision recorded.'
};

function visibleText(node, language) {
  node.lang = language;
  node.dir = 'auto';
  return node;
}

// Mounted in the existing Simulator or the reader’s practice sheet. One presentation is one
// attempt. Feedback, later hints and revisions cannot replace the learner’s first answer.
export function presentExercise(container, {
  exercise, learnerId, anchor, selection, origin = 'card', synthetic = false,
  onReturn = () => {}, onUpdate = () => {}, headingElement, helpControl, record, read,
  returnLabel = 'Keep reading'
}) {
  const stream = synthetic ? 'replay' : 'learner';
  const journal = synthetic ? simulatorReplay(learnerId) : {read:readExerciseEvents, record:recordExerciseEvent};
  const write = record ?? journal.record;
  const rows = read ?? journal.read;
  const send = (kind, extras = {}) => write({kind, learnerId, stream, anchor, exercise, ...extras});
  const label = MOVE_LABELS[exercise.move];
  container.replaceChildren();
  if (headingElement) headingElement.textContent = label;
  else container.append(element('h2', label));
  if (synthetic) container.append(element('p', 'Rule replay · synthetic session', 'passage-note'));

  container.append(visibleText(element('p', exercise.stimulus, 'stimulus'), exercise.stimulusLanguage ?? exercise.sourceLanguage));
  const prompt = visibleText(element('p', exercise.prompt, 'sim-prompt'), exercise.promptLanguage);
  container.append(prompt);
  const seen = {stimulus:exercise.stimulus, prompt:exercise.prompt, options:exercise.options?.slice() ?? [],
    responseLanguage:exercise.responseLanguage, promptLanguage:exercise.promptLanguage,
    stimulusLanguage:exercise.stimulusLanguage ?? exercise.sourceLanguage, demands:exercise.demands,
    exposureKeys:exercise.discloses ?? [],
    origin, recommendation:selection?.next?.id ?? null, why:selection?.why ?? null};
  if (exercise.answer.status === 'draft') container.append(element('p', 'Unreviewed draft · responses are saved for review.', 'passage-note'));
  const demands = [...new Set(exercise.demands.map(d => d.skill + ' · ' + d.modality))];
  if (demands.length) container.append(element('p', demands.join(' / '), 'aligned-meta'));
  const firstShow = send('show', {shown:seen});
  const attemptId = firstShow.id;
  if (helpControl) container.append(helpControl(shown => send('hint', {attemptId, shown})));
  const expectsAnswer = exercise.format === 'choice' || exercise.format === 'text';
  let answered = false, closed = false;
  const responseHost = visibleText(element('div', null, 'sim-response'), exercise.responseLanguage);
  responseHost.setAttribute('aria-label',exercise.prompt);
  container.append(responseHost);
  const feedback = element('div', null, 'sim-feedback');
  feedback.setAttribute('role','status');
  const controls = element('div', null, 'practice-actions');
  const close = () => {
    if (closed) return;
    closed = true;
    if (expectsAnswer && !answered) send('skip', {attemptId});
    onUpdate();
    onReturn();
  };
  if (exercise.hint && expectsAnswer) {
    const hint = visibleText(element('p', '', 'gloss'), exercise.promptLanguage);
    hint.hidden = true;
    const show = action('Show a hint', () => {
      hint.textContent = exercise.hint;
      hint.hidden = false;
      show.disabled = true;
      send('hint', {attemptId, shown:{text:exercise.hint}});
    }, 'text-button');
    container.append(show,hint);
  }
  container.append(feedback, controls);
  const back = action(expectsAnswer ? 'Skip and return' : returnLabel, close, expectsAnswer ? 'text-button' : 'primary');
  const revise = action('Revise answer', () => {
    revise.hidden = true;
    mountResponse().focus();
  });
  revise.hidden = true;
  controls.append(back, revise);
  let activeResponse;
  function saveAnswer(response) {
    if (closed || typeof response !== 'string' || !response.trim()) return;
    const receipt = send(answered ? 'revision' : 'answer', {attemptId, response});
    answered = true;
    activeResponse.disable();
    feedback.replaceChildren(element('strong', statusLabels[receipt.status] ?? 'Response recorded.'),
      visibleText(element('p', 'Your response · ' + response), exercise.responseLanguage));
    if (receipt.evidenceReason) feedback.append(element('p', receipt.evidenceReason));
    if (exercise.ambiguity) feedback.append(element('p', exercise.ambiguity));
    const due = dueQueue(rows(learnerId), learnerId, Date.now(), stream)
      .filter(r => r.sourceLanguage === exercise.sourceLanguage && exercise.targetIds.includes(r.targetId));
    for (const d of due) feedback.append(element('p', dueDescription(d), 'aligned-meta'));
    const credited = ['match','assisted_match'].includes(receipt.grade) && receipt.kind !== 'revision';
    // An A/B button identifies an option only within its own question.
    const localOption = exercise.format === 'choice' && /^[A-Z0-9]$/u.test(response);
    send('feedback',{attemptId, shown:{text:feedback.textContent,
      exposureKeys:credited ? exercise.exposureKeys ?? [] : [],
      exposes:credited && !localOption ? [response] : []}});
    back.textContent = returnLabel;
    back.className = 'primary';
    revise.hidden = false;
    onUpdate(receipt);
  }
  function mountResponse() {
    responseHost.replaceChildren();
    const opts = {options:exercise.options,language:exercise.responseLanguage};
    activeResponse = exercise.format === 'choice'
      ? choiceResponse(responseHost,opts,saveAnswer)
      : typedResponse(responseHost,opts,saveAnswer);
    return activeResponse;
  }
  if (expectsAnswer) mountResponse();
  return {close, attemptId};
}
