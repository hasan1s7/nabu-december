// The server binds each journal to an HttpOnly device session. Only actions
// generated while using that account enter its outbox. Guest receipts stay local.
import {createExerciseEvent, readExerciseEvents, recordExerciseEvent} from './aligned-exercises.mjs';

export const DEVICE_CHANGE = 'nabu.aligned.device-change.v1';
const prefix = id => 'nabu.aligned.outbox.v1/' + encodeURIComponent(id) + '/';
const guest = {read:readExerciseEvents,record:recordExerciseEvent};
const order = (a,b) => a.at - b.at || a.sequence - b.sequence || a.id.localeCompare(b.id);

export async function journalRequest(resource, method = 'GET', data) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch('/api/aligned/' + resource, {
      method, credentials:'same-origin', cache:'no-store', signal:controller.signal,
      ...(data !== undefined && {headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)})
    });
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Sync service unavailable.');
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || 'The sync request could not finish.');
      error.status = response.status;
      throw error;
    }
    return result;
  } finally { clearTimeout(timeout); }
}

function toAction(receipt, input) {
  const {id,at,kind,anchor,shown} = receipt;
  const action = {id,at,kind,anchor,shown};
  if (kind !== 'show' && receipt.attemptId) action.attemptId = receipt.attemptId;
  if ('response' in receipt) action.response = receipt.response;
  if (input.exercise) {
    action.exerciseId = input.exercise.id;
    action.stimulusVersion = receipt.exercise?.stimulusVersion ?? input.exercise.stimulusVersion ?? 1;
  }
  return action;
}

export function accountJournal(learnerId, {
  request = journalRequest, storage = globalThis.localStorage, onState = () => {}, onPull = () => {}, onIdentityChange = () => {}
} = {}) {
  if (!learnerId?.startsWith('account:')) throw Error('A linked account is required.');
  let cursor = 0, running, stopped = false, timer, latestError, hydrated = false, memoryOnly = false;
  const committed = new Map(), memory = new Map();
  const key = prefix(learnerId);
  function queued() {
    const combined = new Map(memory);
    if (storage) for (let i=0; i<storage.length; i++) {
      const k = storage.key(i);
      if (!k?.startsWith(key)) continue;
      const raw = storage.getItem(k);
      if (!raw) continue;
      const row = JSON.parse(raw);
      if (row.receipt.learnerId !== learnerId || k !== key + row.action.id) throw Error('Cannot read the queued practice for this account.');
      combined.set(row.action.id,row);
    }
    return [...combined.values()].sort((a,b) => order(a.receipt,b.receipt));
  }
  function read(id = learnerId) {
    if (id !== learnerId || stopped) return [];
    const merged = new Map(queued().map(row => [row.receipt.id,row.receipt]));
    for (const [id,receipt] of committed) merged.set(id,receipt);
    return [...merged.values()].sort(order);
  }
  const hasPending = () => queued().length > 0;
  function status() {
    if (stopped) return 'Signed out.';
    if (latestError) return latestError;
    const backlog = queued().length;
    if (backlog) return backlog + (backlog === 1 ? ' action' : ' actions') + (memoryOnly ? ' waiting in this tab. Keep it open to sync.' : ' waiting to sync.');
    return hydrated ? 'History synced.' : 'Loading account history…';
  }
  function cancel() { stopped = true; clearTimeout(timer); }
  function plan(delay) {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => { flush().catch(() => {}); }, delay);
  }
  function checkOwner(result) {
    if (result.learnerId !== learnerId) throw Object.assign(Error('The linked account changed.'),{status:401});
    if (!Array.isArray(result.events) || result.events.some(e => e.learnerId !== learnerId || e.stream !== 'learner' || e.synthetic !== false)) {
      throw Error('Unexpected account history.');
    }
    if (stopped) throw Error('This account session has ended.');
  }
  async function pull() {
    let page, changed = false;
    do {
      page = await request('events?after=' + cursor);
      checkOwner(page);
      if (!Number.isSafeInteger(page.cursor) || page.cursor < cursor || (page.more && page.cursor === cursor)) throw Error('Invalid history cursor.');
      for (const e of page.events) {
        if (!committed.has(e.id)) changed = true;
        committed.set(e.id,e);
      }
      cursor = page.cursor;
    } while (page.more);
    hydrated = true;
    return changed;
  }
  async function run() {
    let changed = await pull();
    while (!stopped) {
      const items = queued().slice(0,50);
      if (!items.length) break;
      const reply = await request('events','POST',{learnerId,actions:items.map(row => row.action)});
      checkOwner(reply);
      const ack = new Set(reply.events.map(e => e.id));
      if (items.some(row => !ack.has(row.action.id))) throw Error('The server did not confirm every queued action.');
      for (const e of reply.events) committed.set(e.id,e);
      changed = true;
      for (const row of items) {
        memory.delete(row.action.id);
        storage?.removeItem(key + row.action.id);
      }
    }
    latestError = '';
    if (changed) onPull();
    onState(status());
  }
  function flush() {
    if (stopped) return Promise.reject(Error('This account session has ended.'));
    if (running) return running;
    clearTimeout(timer);
    running = run().catch(error => {
      if (!stopped && error.status === 401) {cancel();onIdentityChange();}
      else if (!stopped) {
        latestError = error.status === 422 || error.status === 409
          ? 'Sync needs attention. ' + error.message
          : 'Sync interrupted. Queued actions will retry.';
        onState(status());
        if (error.status !== 409 && error.status !== 422) plan(15000);
      }
      throw error;
    }).finally(() => {running = undefined;});
    return running;
  }
  function record(input) {
    if (stopped || !hydrated || input.learnerId !== learnerId || input.synthetic || input.stream === 'replay') throw Error('Invalid account journal for this exercise.');
    const receipt = createExerciseEvent({...input,learnerId,stream:'learner'},read());
    const row = {receipt,action:toAction(receipt,input)};
    try {
      if (!storage) throw Error('Device storage unavailable');
      storage.setItem(key + receipt.id,JSON.stringify(row));
    } catch {
      memory.set(receipt.id,row);
      memoryOnly = true;
    }
    onState(status());
    plan(80);
    return receipt;
  }
  return {read,record,flush,status,cancel,hasPending,isHydrated:() => hydrated};
}

function changedDevice() {
  try { localStorage.setItem(DEVICE_CHANGE,globalThis.crypto.randomUUID()); } catch {}
}

// Open from the existing word card on every learner device. Rehearsals never call this.
export async function connectJournal(localId, host, {onPull = () => {}} = {}) {
  let service, linked, serviceReady = false;
  const update = message => { host.querySelector('[data-sync-status]').textContent = message; };
  const reload = () => location.reload();
  host.hidden = false;
  const dialog = host.querySelector('dialog'), form = host.querySelector('form');
  const remote = host.querySelector('[data-account]');
  const local = host.querySelector('[data-guest]');
  const note = host.querySelector('[data-key-note]');
  function showCurrent() {
    remote.hidden = !linked; local.hidden = Boolean(linked);
    form.querySelector('input').value = '';
    host.querySelector('[data-create]').disabled = !serviceReady;
    form.querySelector('button').disabled = !serviceReady;
  }
  function command(which, callback) {
    const b = host.querySelector(which);
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { await callback(); }
      catch (error) { update(error.message || 'The request could not finish.'); }
      finally { b.disabled = false; }
    });
  }
  host.querySelector('[data-open]').onclick = () => dialog.showModal();
  host.querySelector('[data-close]').onclick = () => dialog.close();
  command('[data-create]',async () => {
    const result = await journalRequest('account','POST',{});
    if (!result.pairingKey || !result.learnerId) throw Error('The service returned an incomplete device key.');
    changedDevice();
    note.hidden = false;
    host.querySelector('output').textContent = result.pairingKey;
    local.hidden = remote.hidden = true;
    update('New history created. Save your device key.');
    dialog.addEventListener('close', reload,{once:true});
  });
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button'), input = form.querySelector('input');
    if (!input.value.trim() || button.disabled) return;
    button.disabled = true;
    try {
      const result = await journalRequest('session','POST',{pairingKey:input.value.trim()});
      if (!result.learnerId) throw Error('This device could not be linked.');
      input.value = ''; changedDevice(); reload();
    } catch (error) {update(error.message);button.disabled = false;}
  };
  command('[data-refresh]',async () => {if (service) await service.flush().catch(() => update(service.status())); else reload();});
  command('[data-signout]',async () => {
    if (service?.hasPending()) await service.flush();
    await journalRequest('session','DELETE',{});
    service?.cancel();
    window.dispatchEvent(new CustomEvent('nabu:journal-signout',{detail:{learnerId:linked}}));
    changedDevice();
    reload();
  });
  try {
    const response = await journalRequest('session');
    if (!Object.hasOwn(response,'learnerId')) throw Error('Journal service unavailable.');
    linked = response.learnerId;
    serviceReady = true;
    if (linked) {
      let deviceStorage;
      try { deviceStorage = globalThis.localStorage; } catch { deviceStorage = null; }
      service = accountJournal(linked,{storage:deviceStorage,onPull,onState:update,onIdentityChange:reload});
      await service.flush();
    } else update('This device is using local history.');
  } catch {
    if (linked) {
      if (!service?.isHydrated()) {
        service?.cancel(); service = null;
        update('Account history could not be loaded. Practice is local until you refresh.');
      } else update(service.status());
    } else update('Local history. Start the Nabu journal service to link devices.');
  }
  showCurrent();
  window.addEventListener('storage',event => {
    if (event.key === DEVICE_CHANGE) reload();
    else if (service && event.key?.startsWith(prefix(linked)) && event.newValue) service.flush().catch(() => {});
  });
  if (service) {
    const sync = () => service.flush().catch(() => {});
    window.addEventListener('online',sync);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',() => {if (!document.hidden) sync();});
    const clock = setInterval(() => {if (!document.hidden) sync();},15000);
    window.addEventListener('pagehide',() => clearInterval(clock),{once:true});
    window.addEventListener('pageshow',event => {if (event.persisted) reload();});
  }
  return service ? {learnerId:linked,journal:service} : {learnerId:localId,journal:guest};
}
