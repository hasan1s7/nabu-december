import { resolveLanguage } from './alignment-packs/index.mjs';
import { restorePin } from './alignment.mjs';

const savedPosition = 'nabu.aligned.review-return.v1';

// The pages exchange a content edition and a tab-local pin, never a navigation URL.
export function reviewUrl(doc, {help,exerciseId,position} = {}) {
  const url = new URL('./review.html', import.meta.url);
  url.searchParams.set('aligned',doc.lang);
  url.searchParams.set('occurrence',doc.id);
  url.searchParams.set('edition',doc.edition);
  if (help) url.searchParams.set('help',help);
  if (exerciseId) url.searchParams.set('exercise',exerciseId);
  if (position) {
    const token = crypto.randomUUID();
    url.searchParams.set('resume',token);
    try {
      const {pin,x,y} = position;
      sessionStorage.setItem(savedPosition,JSON.stringify({token,pin,x,y}));
    } catch { /* The reader reports when an exact return is unavailable. */ }
  }
  return url;
}

export function readerReturnUrl(params) {
  const row = resolveLanguage(params.get('aligned'));
  const doc = row?.documents.find(d => d.id === params.get('occurrence') && String(d.edition) === params.get('edition'));
  if (!doc) return null;
  const url = new URL('./index.html', import.meta.url);
  url.searchParams.set('aligned',doc.lang);
  url.searchParams.set('occurrence',doc.id);
  url.searchParams.set('edition',doc.edition);
  const help = params.get('help');
  if (help && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(help)) url.searchParams.set('help',help);
  if (params.has('resume')) url.searchParams.set('resume',params.get('resume').slice(0,64));
  return url;
}

export function reviewPosition(doc,token) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(savedPosition));
    if (!token || token !== saved?.token || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return null;
    const result = restorePin(doc,saved.pin);
    return result.status === 'located' ? {pin:result.pin,x:saved.x,y:saved.y} : null;
  } catch { return null; }
}
