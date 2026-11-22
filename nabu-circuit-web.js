/** Cookie-session transport for the shared reader and practice client.
 * Check the live session around each operation; private responses never cross
 * an account switch, including a sign-out and sign-in to the same account.
 */
import {accountSession} from './nabu-auth-contract.js';
export function createWebCircuitTransport({getSession, onSessionChanged = () => {}, fetcher = globalThis.fetch, baseURL = globalThis.location?.href} = {}) {
  if (typeof getSession !== 'function' || typeof fetcher !== 'function') throw Error('A session and HTTP transport are required.');
  const base = new URL(baseURL);
  const failure = (message, status, code) => Object.assign(new Error(message), {status, code});
  const stale = expected => {
    // A newer local account is already authoritative. Discard this old result
    // without asking the host to sign that newer account out.
    if (sameSession(expected)) onSessionChanged();
    return failure('Your account changed. Sign in again before continuing.', 409, 'CIRCUIT_STALE_ACCOUNT');
  };
  function sameSession(expected) {
    const latest = getSession();
    return latest?.user?.id === expected.user.id && latest.csrf === expected.csrf;
  }
  async function confirm(expected, signal) {
    if (!sameSession(expected)) throw stale(expected);
    const response = await fetcher(new URL('/api/session', base), {credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json'}});
    let actual;
    try {actual = await response.json();} catch {throw failure('Your Nabu server could not be reached. Please try again.',503,'CIRCUIT_UNAVAILABLE');}
    if (!response.ok) throw failure('Your Nabu session could not be checked. Please try again.',response.status,'CIRCUIT_SESSION_UNAVAILABLE');
    try {accountSession(actual);} catch {throw failure('Your Nabu session response could not be verified. Please try again.',503,'CIRCUIT_SESSION_UNAVAILABLE');}
    if (!sameSession(expected) || actual.user?.id !== expected.user.id || actual.csrf !== expected.csrf) throw stale(expected);
  }
  return async function transport({path,method='GET',body,signal,actor}) {
    let decodedPath='';
    try {decodedPath=decodeURIComponent(String(path).split('?')[0]);} catch {decodedPath='..';}
    if (typeof path !== 'string' || !/^\/[A-Za-z0-9_%/-]+(?:\?[A-Za-z0-9_=%&.-]+)?$/.test(path) || decodedPath.includes('..') || decodedPath.includes('//'))
      throw failure('That reading action is unavailable.',422,'CIRCUIT_INVALID_PATH');
    if (!['GET','POST','PUT','DELETE'].includes(method)) throw failure('That reading action is unavailable.',422,'CIRCUIT_INVALID_METHOD');
    const current = getSession();
    if (!current?.user?.id || !current.csrf || actor?.userId !== current.user.id)
      throw failure('Sign in to open your reading space.',401,'CIRCUIT_SIGN_IN_REQUIRED');
    const expected = {user:{id:current.user.id},csrf:current.csrf};
    await confirm(expected,signal);
    const response = await fetcher(new URL('/api/circuit'+path,base), {
      method,signal,credentials:'same-origin',cache:'no-store',
      headers:{Accept:'application/json','X-Nabu-Account':expected.user.id,
        ...(body !== undefined?{'Content-Type':'application/json'}:{}),
        ...(method !== 'GET'?{'X-CSRF-Token':expected.csrf}:{})},
      ...(body !== undefined?{body:JSON.stringify(body)}:{}),
    });
    let data;
    try {data=await response.json();} catch {throw failure('Your Nabu server could not complete this action. Please try again.',503,'CIRCUIT_UNAVAILABLE');}
    await confirm(expected,signal);
    if (!response.ok) {
      if(response.status===401) throw stale(expected);
      // API details are not rendered: an upstream provider or malformed body
      // may contain private source text. Stable status-specific copy is enough.
      const messages={403:'This action is no longer permitted. Refresh your connection.',404:'This item is no longer available in your account.',409:'This item changed. Refresh it before trying again.',410:'This item is no longer available.',413:'Choose a shorter passage.',422:'Check the passage, selection and answer, then try again.',429:'Give Nabu a moment, then try again.',503:'Reading help is temporarily unavailable. Your saved items are intact.'};
      throw failure(messages[response.status] || 'This action could not be completed. Please try again.',response.status,'CIRCUIT_REQUEST_FAILED');
    }
    return data;
  };
}
