'use strict';

const byId = id => document.getElementById(id);
const canvas = byId('pad');
const context = canvas.getContext('2d');
const colors = {Forest: '#163e34', Clay: '#d35832', Blue: '#416cb5', Ochre: '#977239'};
const cacheKey = 'nabu-whiteboard-draft-v1';
let draft, revision, stroke, pointer, timer;
let color = colors.Forest;
let undone = [];
let dirty = false;
let sending = false;
let conflict = false;
let saving = Promise.resolve();

function status(message) {
  byId('status').textContent = message;
  byId('delivery').textContent = sending && message !== 'Report sent' ? message : '';
}

function buttons() {
  const locked = !draft || sending || conflict;
  byId('undo').disabled = locked || !draft.strokes.length;
  byId('redo').disabled = locked || !undone.length;
  const empty = !draft || !(draft.title.trim() || draft.note.trim() || draft.strokes.length || draft.cards?.length);
  byId('submit').disabled = byId('preview').disabled = locked || empty;
  byId('add').disabled = locked || (draft?.cards?.length || 0) >= 48;
  byId('ideas').inert = locked;
  byId('fields').hidden = !draft;
  for (const field of ['title', 'note']) byId(field).setAttribute('aria-readonly', String(locked));
  byId('resolve').hidden = !conflict;
}

function renderStroke(line) {
  const [x, y] = line.points[0];
  context.beginPath();
  if (line.points.length === 1) {
    context.fillStyle = line.color;
    context.arc(x, y, line.width / 2, 0, Math.PI * 2);
    context.fill();
    return;
  }
  context.strokeStyle = line.color;
  context.lineWidth = line.width;
  context.lineCap = context.lineJoin = 'round';
  context.moveTo(x, y);
  for (const point of line.points.slice(1)) context.lineTo(...point);
  context.stroke();
}

function redraw() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  draft.strokes.forEach(renderStroke);
  if (stroke) renderStroke(stroke);
  buttons();
}

function remember() {
  try { localStorage.setItem(cacheKey, JSON.stringify({revision, draft})); } catch {}
}

function forget() {
  try { localStorage.removeItem(cacheKey); } catch {}
}

async function api(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body)
  };
  const response = await fetch('/api/' + path, options);
  if (!response.ok) {
    if (response.status === 409) { conflict = true; buttons(); }
    throw Error((await response.json()).error || 'Could not save this draft.');
  }
  return response.json();
}

async function save() {
  if (conflict) throw Error('Another tab saved a newer version. Keep a copy before opening it.');
  if (!dirty) return;
  const copy = JSON.stringify(draft);
  const result = await api('draft', {rev: revision, doc: JSON.parse(copy)});
  revision = result.rev;
  dirty = JSON.stringify(draft) !== copy;
  if (dirty) remember();
  else { forget(); status('Draft saved'); }
}

function queueSave() {
  saving = saving.catch(() => {}).then(save);
  return saving;
}

function edited() {
  dirty = true;
  remember();
  status('Saving…');
  byId('receipt').replaceChildren();
  byId('new').hidden = true;
  clearTimeout(timer);
  timer = setTimeout(() => queueSave().catch(error => status(error.message)), 250);
  redraw();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && dirty && !conflict) {
    clearTimeout(timer);
    queueSave().catch(error => status(error.message));
  }
});

function point(event) {
  const box = canvas.getBoundingClientRect();
  return [
    Math.max(0, Math.min(canvas.width, Math.round(canvas.width * (event.clientX - box.left) / box.width))),
    Math.max(0, Math.min(canvas.height, Math.round(canvas.height * (event.clientY - box.top) / box.height)))
  ];
}

let startPoint, drawingTool;
function updateStroke(next) {
  const [x, y] = startPoint;
  const [endX, endY] = next;
  const dx = endX - x, dy = endY - y;
  if (drawingTool === 'Pen') {
    const last = stroke.points.at(-1);
    if (endX !== last[0] || endY !== last[1]) stroke.points.push(next);
  } else if (drawingTool === 'Rectangle') {
    stroke.points = [startPoint, [endX, y], next, [x, endY], startPoint];
  } else if (drawingTool === 'Ellipse') {
    stroke.points = Array.from({length: 65}, (_, i) => {
      const angle = i * Math.PI / 32;
      return [Math.round(x + dx * (1 + Math.cos(angle)) / 2), Math.round(y + dy * (1 + Math.sin(angle)) / 2)];
    });
  } else {
    const angle = Math.atan2(dy, dx);
    const size = Math.min(28, Math.hypot(dx, dy) * .35);
    function wing(turn) {
      return [Math.max(0, Math.min(1200, Math.round(endX - size * Math.cos(angle + turn)))),
              Math.max(0, Math.min(720, Math.round(endY - size * Math.sin(angle + turn))))];
    }
    stroke.points = [startPoint, next, wing(.55), next, wing(-.55)];
  }
}
canvas.onpointerdown = event => {
  if (!draft || sending || conflict || stroke || event.button !== 0) return;
  pointer = event.pointerId;
  canvas.setPointerCapture(pointer);
  startPoint = point(event);
  drawingTool = byId('tool').value;
  stroke = {color, width: Number(byId('width').value), points: [startPoint]};
  redraw();
};
canvas.onpointermove = event => {
  if (!stroke || pointer !== event.pointerId) return;
  updateStroke(point(event));
  redraw();
};
function finishStroke(event) {
  if (!stroke || pointer !== event.pointerId) return;
  if (event.type === 'pointerup') updateStroke(point(event));
  draft.strokes.push(stroke);
  stroke = pointer = null;
  undone = [];
  edited();
}
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = finishStroke;
byId('undo').onclick = () => { undone.push(draft.strokes.pop()); edited(); };
byId('redo').onclick = () => { draft.strokes.push(undone.pop()); edited(); };

for (const [name, value] of Object.entries(colors)) {
  const button = document.createElement('button');
  button.className = 'swatch';
  button.setAttribute('aria-label', name);
  button.setAttribute('aria-pressed', String(value === color));
  button.onclick = () => {
    color = value;
    for (const swatch of byId('colors').children) swatch.setAttribute('aria-pressed', String(swatch === button));
  };
  byId('colors').append(button);
}
for (const key of ['title', 'note']) {
  byId(key).onbeforeinput = event => {
    if (!draft || sending || conflict) event.preventDefault();
  };
  byId(key).oninput = () => {
    if (!draft) return;
    if (sending || conflict) { byId(key).value = draft[key]; return; }
    draft[key] = byId(key).value;
    edited();
  };
}

function renderCards(focusIndex) {
  const list = byId('cards');
  const cards = draft.cards || [];
  list.replaceChildren();
  byId('empty').hidden = cards.length > 0;
  cards.forEach((card, index) => {
    const item = document.createElement('li');
    item.className = 'card';
    item.dataset.kind = card.kind;
    const top = document.createElement('div');
    top.className = 'card-top';
    const label = document.createElement('label');
    label.append((index + 1) + '. ' + card.kind);
    const state = document.createElement('select');
    state.setAttribute('aria-label', 'Status for card ' + (index + 1));
    for (const value of ['Open', 'Try next', 'Done']) state.add(new Option(value, value));
    state.value = card.status;
    state.onchange = () => { card.status = state.value; edited(); };
    label.append(state);
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    function action(name, disabled, run) {
      const button = document.createElement('button');
      button.textContent = name;
      button.disabled = disabled;
      button.setAttribute('aria-label', name + ' card ' + (index + 1));
      button.onclick = () => { run(); renderCards(); edited(); };
      actions.append(button);
    }
    function move(offset) { [cards[index], cards[index + offset]] = [cards[index + offset], cards[index]]; }
    action('Move up', index === 0, () => move(-1));
    action('Move down', index === cards.length - 1, () => move(1));
    action('Remove', false, () => cards.splice(index, 1));
    top.append(label, actions);
    const text = document.createElement('textarea');
    text.setAttribute('aria-label', card.kind + ' card ' + (index + 1));
    text.rows = 2;
    text.dir = 'auto';
    text.maxLength = 2000;
    text.value = card.text;
    text.oninput = () => { card.text = text.value; edited(); };
    item.append(top, text);
    list.append(item);
    if (index === focusIndex) text.focus();
  });
}
byId('add').onclick = () => {
  (draft.cards ??= []).push({kind: byId('kind').value, status: 'Open', text: ''});
  renderCards(draft.cards.length - 1);
  edited();
};

function download(url, name) {
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
}
byId('download').onclick = () => {
  if (!draft) return;
  const image = document.createElement('canvas');
  image.width = canvas.width;
  image.height = canvas.height;
  const ctx = image.getContext('2d');
  ctx.fillStyle = '#fffefa';
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(canvas, 0, 0);
  download(image.toDataURL('image/png'), 'nabu-sketch.png');
};
byId('resolve').onclick = async () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], {type: 'application/json'}));
  download(url, 'nabu-drawing-and-brief.json');
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  try {
    const saved = await api('draft');
    forget();
    dirty = conflict = false;
    undone = [];
    adopt(saved);
    redraw();
    status(saved.receipt ? 'Report sent' : 'Draft saved');
  } catch (error) { status(error.message); }
};

function showReceipt(report) {
  const link = document.createElement('a');
  link.href = report.url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'Open report #' + report.number;
  byId('receipt').replaceChildren('Received by GitHub. ', link);
  if (report.pdf_url) {
    const pdf = link.cloneNode();
    pdf.href = report.pdf_url;
    pdf.textContent = 'Open submitted PDF';
    byId('receipt').append(pdf);
  }
  byId('new').hidden = false;
}

async function handoff(preview) {
  if (sending || stroke) return;
  sending = true;
  clearTimeout(timer);
  buttons();
  try {
    await queueSave();
    if (preview) {
      status('Preparing PDF…');
      const response = await fetch('/api/pdf', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({rev: revision})});
      if (!response.ok) {
        if (response.status === 409) conflict = true;
        throw Error((await response.json()).error);
      }
      const url = URL.createObjectURL(await response.blob());
      download(url, 'Nabu-workspace.pdf');
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      status('PDF downloaded');
    } else {
      status('Sending PDF to Hasan…');
      showReceipt(await api('report', {rev: revision}));
      status('Report sent');
    }
  } catch (error) {
    status(error.message);
  } finally {
    sending = false;
    buttons();
  }
}
byId('submit').onclick = () => handoff(false);
byId('preview').onclick = () => handoff(true);

byId('new').onclick = () => {
  if (sending || conflict) return;
  draft = {title: '', note: '', strokes: [], cards: []};
  renderCards();
  undone = [];
  byId('title').value = byId('note').value = '';
  edited();
  byId('title').focus();
};

function adopt(saved) {
  revision = saved.rev;
  draft = saved.doc;
  renderCards();
  byId('title').value = draft.title;
  byId('note').value = draft.note;
  byId('receipt').replaceChildren();
  byId('new').hidden = true;
  if (saved.receipt) showReceipt(saved.receipt);
}

async function openBoard() {
  const saved = await api('draft');
  adopt(saved);
  let cached;
  try { cached = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
  const same = cached && cached.draft.title === draft.title && cached.draft.note === draft.note
    && JSON.stringify(cached.draft.strokes) === JSON.stringify(draft.strokes)
    && JSON.stringify((cached.draft.cards || []).map(c => [c.kind,c.status,c.text])) === JSON.stringify((draft.cards || []).map(c => [c.kind,c.status,c.text]));
  if (cached && !same) {
    byId('receipt').replaceChildren();
    byId('new').hidden = true;
    draft = cached.draft;
    renderCards();
    if (cached.revision === revision) dirty = true;
    else conflict = true;
  }
  byId('title').value = draft.title;
  byId('note').value = draft.note;
  redraw();
  if (conflict) status('A newer draft exists. Download this copy and open the saved board.');
  else if (dirty) await queueSave();
  else if (saved.receipt) status('Report sent');
  else status('Draft saved');
}
buttons();
openBoard().catch(error => status(error.message));
