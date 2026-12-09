// One key per encounter keeps simultaneous writing tabs from replacing one another's actions.
const PREFIX = 'nabu.word-card.replay.v1/';
const pending = new Map();
let warning = '';

function prefix(lang, learner) {
  return PREFIX + encodeURIComponent(lang) + '/' + encodeURIComponent(learner) + '/';
}

export function readJournal(lang, learner) {
  const scope = prefix(lang, learner);
  const events = new Map();
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(scope)) continue;
      try {
        const event = JSON.parse(localStorage.getItem(key));
        if (event?.learnerId === learner && event.anchor?.lang === lang && event.synthetic === true) {
          events.set(event.id, event);
        }
      } catch {
        warning = 'One saved replay entry could not be read.';
      }
    }
  } catch {
    warning = 'Browser storage is unavailable. New actions last for this tab.';
  }
  for (const [key, event] of pending) if (key.startsWith(scope)) events.set(event.id, event);
  return [...events.values()].sort((a, b) => a.at - b.at);
}

export function appendJournal(lang, learner, event) {
  const key = prefix(lang, learner) + encodeURIComponent(event.id);
  try {
    localStorage.setItem(key, JSON.stringify(event));
    pending.delete(key);
  } catch {
    warning = 'Browser storage is unavailable. New actions last for this tab.';
    pending.set(key, event);
  }
}

export function journalWarning() {
  return warning;
}
