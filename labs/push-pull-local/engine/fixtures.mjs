/** Authentic source excerpt; authored item/scoring illustration, independently unreviewed. */
export const RUSSIAN_SOURCE = Object.freeze({ language: 'ru', sourceId: 'rvb-dostoevsky-poor-folk', revision: 'rvb-p56-57-observed-2026-11-27', anchor: 'bookshelf-negated-book' });
export const RUSSIAN_ITEM = Object.freeze({
  id: 'ru-knigi-negated-cue', revision: 'authored-2026-11-27-v1', source: RUSSIAN_SOURCE, modality: 'reading',
  skill: 'identify-case-cue-in-this-occurrence', prompt: 'In «ни одной книги», which analysis does the cue support?',
  choices: [{ id: 'genitive-singular', label: 'Genitive singular' }, { id: 'plural-subject', label: 'Plural subject' }],
  answerKey: 'genitive-singular', authored: true,
  dataLabel: 'Authored reading/scoring illustration. Authentic excerpt; independent language review pending.'
});
export const RUSSIAN_TEXT = 'ничего не читала, ни одной книги...';
export const RUSSIAN_SOURCE_URL = 'https://rvb.ru/dostoevski/01text/vol1/01.htm';
