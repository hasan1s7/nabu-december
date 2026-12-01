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
}

function buttons() {
  const locked = !draft || sending || conflict;
  byId('undo').disabled = locked || !draft.strokes.length;
  byId('redo').disabled = locked || !undone.length;
  byId('submit').disabled = locked || (!draft.strokes.length && !draft.note.trim());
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

canvas.onpointerdown = event => {
  if (!draft || sending || conflict || stroke || event.button !== 0) return;
  pointer = event.pointerId;
  canvas.setPointerCapture(pointer);
  stroke = {color, width: Number(byId('width').value), points: [point(event)]};
  redraw();
};
canvas.onpointermove = event => {
  if (!stroke || pointer !== event.pointerId) return;
  const next = point(event);
  const last = stroke.points.at(-1);
  if (next[0] === last[0] && next[1] === last[1]) return;
  stroke.points.push(next);
  redraw();
};
function finishStroke(event) {
  if (!stroke || pointer !== event.pointerId) return;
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
  byId('new').hidden = false;
}

byId('submit').onclick = async () => {
  if (sending || stroke) return;
  sending = true;
  clearTimeout(timer);
  buttons();
  try {
    await queueSave();
    status('Sending to Hasan…');
    showReceipt(await api('report', {rev: revision}));
    status('Report sent');
  } catch (error) {
    status(error.message);
  } finally {
    sending = false;
    buttons();
  }
};
byId('new').onclick = () => {
  if (sending || conflict) return;
  draft = {title: '', note: '', strokes: []};
  undone = [];
  byId('title').value = byId('note').value = '';
  edited();
  byId('title').focus();
};

function adopt(saved) {
  revision = saved.rev;
  draft = saved.doc;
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
    && JSON.stringify(cached.draft.strokes) === JSON.stringify(draft.strokes);
  if (cached && !same) {
    byId('receipt').replaceChildren();
    byId('new').hidden = true;
    draft = cached.draft;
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
