(() => {
'use strict';
const h=document.getElementById('vocabulary-sky');if(!h)return;
const e=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=x=>Number(x).toFixed(3),pct=x=>(100*x).toFixed(1)+'%';
const colors=['#e5ca8b','#c9abdf','#88d4cd','#81aadb','#e39c86','#8fc698','#e8b0c3','#aec6df','#d2db8b','#a2c6b0','#bcb5e3','#d2a477'];
h.innerHTML='<div class="es-intro"><div><div class="vsky-kicker">REAL EMBEDDING DATA · 360 × 12</div><h2>The language universe</h2><p>Every star is a language-specific lexical form encoded by multilingual E5. Follow a word across languages. Each form drifts around its fixed place in the projection.</p></div><div class="es-links"><a href="./night-sky.html">Yesterday’s night sky ↗</a><a href="https://nabu-vocabulary-map-1128.workspace-490678.chatgpt.site/">Full 3D map ↗</a></div></div><div class="vsky-controls"><input id="es-search" type="search" aria-label="Search real embedding vocabulary" placeholder="Find a word · run, cold, كتاب, 水…"></div><div id="es-results" class="vsky-results"></div><div id="es-view-home"><div class="es-stage"><div class="es-tools" role="group" aria-label="Map controls"><div class="es-zoom"><button type="button" data-es-zoom="0.8" aria-label="Zoom out">−</button><output id="es-scale" aria-label="Zoom level" aria-live="off">100%</output><button type="button" data-es-zoom="1.25" aria-label="Zoom in">+</button></div><button type="button" data-es-zoom="reset">Reset view</button><button type="button" id="es-motion">Pause drift</button><button type="button" id="es-expand">Expand sky</button></div><canvas id="es-canvas" width="760" height="500" tabindex="0" aria-label="Interactive vocabulary map" aria-describedby="es-instructions"></canvas><div class="es-selection" id="es-selection" role="status"></div><div class="es-caption" id="es-instructions">Tap a word to follow its links. Drag to turn, scroll or pinch to zoom. Arrow keys explore related forms.</div><div class="es-key"><span>━ Shared concept</span><span>┄ Nearest vector</span><span>○ Fixed projection · drift illustrates uncertainty</span></div></div></div><dialog id="es-dialog" aria-label="Expanded vocabulary universe"></dialog><p id="es-status" role="status">Loading verified projection and vocabulary…</p><div id="es-languages" class="es-languages"></div><div class="es-metrics" id="es-metrics"></div><div id="es-profile" class="vsky-inspect" aria-live="polite"></div><details class="es-more"><summary>What did this experiment actually find?</summary><div id="es-audit"></div></details><div class="es-links"><a href="./routes.html#guide-3">Meet the syntax researcher ↗</a><a href="./routes.html#guide-5">Meet the graph identity guide ↗</a><a href="./routes.html#goals">The five workstreams ↗</a></div><details class="es-more"><summary>Explore the complete 1,035-concept catalog (including entries not embedded yet)</summary><div id="catalog-sky" class="vsky"></div></details>';
let d,cat,L,C,N,coords,top,scores,within,ranks,entries=[],chosen=0, zoom=1, yaw=.25,pitch=-.18, screen=[], raf=0;
const $=id=>document.getElementById(id),canvas=$('es-canvas'),ctx=canvas.getContext('2d');
const decode=(s,signed=false)=>{const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0)),view=new DataView(b.buffer);const a=signed?new Int16Array(b.length/2):new Uint16Array(b.length/2);for(let i=0;i<a.length;i++)a[i]=signed?view.getInt16(i*2,true):view.getUint16(i*2,true);return a};
const cos=q=>q/32767.5-1;
function sameCos(c,l,k){if(l===k)return 1;const a=Math.min(l,k),b=Math.max(l,k);return cos(within[c*L*(L-1)/2+a*(2*L-a-1)/2+b-a-1]);}
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
function storedMotion() {
  try { return sessionStorage.getItem('nabu-sky-motion'); } catch { return null; }
}
let moving = storedMotion() ? storedMotion() === 'playing' : !motionPreference.matches;
let visible = true, dirty = true, previousTime = 0, elapsed = 0;
let layers = [], highlights = [], nearest = [], labelHits = [], frameWidth = 0, frameHeight = 0;
const offsets = Array.from({length: 12}, () => [0, 0]);
function camera() {
  dirty = true;
  schedule();
}
function schedule() {
  if (d && visible && !document.hidden && !raf) raf = requestAnimationFrame(draw);
}
function prepare() {
  const box = canvas.getBoundingClientRect();
  frameWidth = box.width;
  frameHeight = box.height;
  if (!frameWidth || !frameHeight) return;
  const ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(frameWidth * ratio);
  canvas.height = Math.round(frameHeight * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch);
  const selectedConcept = Math.floor(chosen / L);
  nearest = Array.from(top.slice(chosen * 3, chosen * 3 + 3));
  highlights = [...new Set([chosen, ...nearest, ...Array.from({length:L}, (_,k) => selectedConcept * L + k)])];
  const highlighted = new Set(highlights);
  layers = Array.from({length: L * offsets.length}, () => new Path2D());
  const projected = new Array(N);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < N; i++) {
    const x = coords[i*3], y = coords[i*3+1], z = coords[i*3+2];
    const px = x * ca + z * sa, py = y * cb - (z * ca - x * sa) * sb;
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    // Coincident projections of identical vectors share one drift phase.
    const phase = Math.abs(x * 31 + y * 17 + z * 7) % offsets.length;
    projected[i] = [px, py, phase];
  }
  const scale = zoom * Math.min((frameWidth - 48) / (maxX - minX || 1), (frameHeight - 48) / (maxY - minY || 1));
  const focus = Math.min(1, Math.max(0, zoom - 1));
  const cx = (maxX + minX) * (1-focus)/2 + projected[chosen][0] * focus;
  const cy = (maxY + minY) * (1-focus)/2 + projected[chosen][1] * focus;
  const radius = zoom > 2 ? 2 : 1.5;
  screen = projected.map(([px, py, phase], i) => {
    const x = frameWidth / 2 + (px - cx) * scale;
    const y = frameHeight / 2 - (py - cy) * scale;
    if (!highlighted.has(i) && x > -8 && y > -8 && x < frameWidth+8 && y < frameHeight+8) {
      const path = layers[(i % L) * offsets.length + phase];
      path.moveTo(x + radius, y);
      path.arc(x, y, radius, 0, 2 * Math.PI);
    }
    return [x, y, phase];
  });
  $('es-scale').textContent = Math.round(zoom * 100) + '%';
  dirty = false;
}
function star(i) {
  const [x, y, phase] = screen[i];
  return [x + offsets[phase][0], y + offsets[phase][1]];
}
function draw(now) {
  raf = 0;
  const interval = previousTime ? now - previousTime : 40;
  if (!dirty && interval < 36) { schedule(); return; }
  if (moving) elapsed += Math.min(90, interval) / 1000;
  previousTime = now;
  if (dirty) prepare();
  if (!frameWidth || !frameHeight) return;
  ctx.clearRect(0, 0, frameWidth, frameHeight);
  offsets.forEach((v, i) => {
    v[0] = elapsed ? Math.sin(elapsed * .84 + i * 2.17) * 4.8 : 0;
    v[1] = elapsed ? Math.cos(elapsed * .73 + i * 1.59) * 3.9 : 0;
  });
  ctx.globalAlpha = .57;
  layers.forEach((path, i) => {
    const [dx, dy] = offsets[i % offsets.length];
    ctx.fillStyle = colors[Math.floor(i / offsets.length)];
    ctx.save(); ctx.translate(dx, dy); ctx.fill(path); ctx.restore();
  });
  ctx.globalAlpha = 1;
  const [sx, sy] = star(chosen);
  labelHits = [];
  for (const i of highlights) {
    const [x, y] = star(i);
    const sameConcept = Math.floor(i/L) === Math.floor(chosen/L);
    ctx.strokeStyle = sameConcept ? '#e0b9759c' : '#b6e2e09c';
    ctx.setLineDash(sameConcept ? [] : [3,4]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(x, y); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const i of highlights) {
    const [x, y] = star(i), selected = i === chosen;
    ctx.strokeStyle = '#b8c4be8a';
    ctx.beginPath(); ctx.arc(screen[i][0], screen[i][1], selected ? 11 : 6.5, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = selected ? '#ffde92' : colors[i % L];
    ctx.beginPath(); ctx.arc(x, y, selected ? 5.5 : 3.8, 0, Math.PI*2); ctx.fill();
  }
  const count = frameWidth < 500 ? 4 : 7;
  for (const i of highlights) {
    if (labelHits.length >= count) break;
    const [x, y] = star(i);
    if (x < 0 || y < 0 || x > frameWidth || y > frameHeight) continue;
    const label = entries[i].word, selected = i === chosen;
    ctx.font = selected ? '600 18px Georgia, serif' : '13px system-ui';
    const width = ctx.measureText(label).width + 12;
    const left = Math.max(3, Math.min(frameWidth-width-3,x+8)), bottom = Math.max(26,Math.min(frameHeight-3,y-6));
    const bounds = [left-3, bottom-23, left+width+5, bottom+5];
    if (labelHits.some(({bounds:b}) => b[2] > bounds[0] && b[0] < bounds[2] && b[3] > bounds[1] && b[1] < bounds[3])) continue;
    labelHits.push({i,bounds});
    ctx.fillStyle = '#0c2128dd'; ctx.fillRect(left,bottom-20,width,23);
    ctx.fillStyle = selected ? '#ffdda0' : '#dfefe7'; ctx.fillText(label,left+6,bottom-3);
  }
  if (moving) schedule();
}
function select(i,focus=false){if(!entries[i])return;chosen=i;if(focus){zoom=1.65;}const row=entries[i],c=i/L|0,l=i%L,rank=ranks[i];const neighbors=Array.from(top.slice(i*3,i*3+3));
 $('es-profile').innerHTML='<div class="vsky-inspect-title"><div><div class="vsky-kicker">'+e(row.lang)+' · '+e(row.id)+'</div><h3 dir="auto">'+e(row.word)+'</h3><p>'+e(row.sense)+'</p></div><span class="vsky-badge">Best matching concept rank '+rank+'</span></div><p class="vsky-status">Gold connections preserve the authored concept. Dashed connections follow the nearest other-language vectors, which may point to another concept.</p><div class="es-subtitle">Same meaning · exact 384-dimensional cosine</div><div class="es-term-grid">'+Array.from({length:L},(_,k)=>{const r=entries[c*L+k],v=sameCos(c,l,k);return '<button data-es-term="'+(c*L+k)+'" style="--accent:'+colors[k]+'"><small>'+e(r.lang)+'</small><strong dir="auto">'+e(r.word)+'</strong><span>'+(k===l?'selected':fmt(v))+'</span></button>'}).join('')+'</div><div class="es-subtitle">Nearest other-language vectors · actual retrieval</div><div class="es-near">'+neighbors.map((j,k)=>'<button data-es-term="'+j+'"><span><b dir="auto">'+e(entries[j].word)+'</b> · '+e(entries[j].lang)+'<small>'+e(entries[j].sense)+'</small></span><span>'+fmt(cos(scores[i*3+k]))+'<small>'+((j/L|0)===c?'same concept':'other concept')+'</small></span></button>').join('')+'</div><p class="vsky-status">Vector similarity is neither translation identity nor evidence of recall. Canonical labels do not contain the surrounding grammar.</p>';
 $('es-selection').replaceChildren();
 const term = document.createElement('strong');
 term.dir = 'auto';
 term.textContent = row.word;
 $('es-selection').append(term, document.createTextNode('  ·  ' + row.lang + '  ·  ' + row.sense));
 camera();
}
function find(){if(!d)return;const q=$('es-search').value.trim().toLowerCase().normalize('NFC');if(!q){$('es-results').innerHTML='';return}const hits=entries.map((r,i)=>({i,r})).filter(({r})=>r.word.toLowerCase().normalize('NFC').includes(q)||r.sense.toLowerCase().includes(q)).sort((a,b)=>Number(b.r.word.toLowerCase()===q)-Number(a.r.word.toLowerCase()===q));
 $('es-results').innerHTML=hits.length?hits.slice(0,8).map(({i,r})=>'<button data-es-term="'+i+'"><b dir="auto">'+e(r.word)+'</b> · '+e(r.lang)+' · '+e(r.sense)+'</button>').join(''):'<small>No match in embedded subset; try the complete catalog below.</small>';
 $('es-search').onkeydown=ev=>{if(ev.key==='Enter'&&hits.length){ev.preventDefault();select(hits[0].i,true);$('es-results').innerHTML='';}};
}
const stage = h.querySelector('.es-stage');
const dialog = $('es-dialog');
const expand = $('es-expand');
const motion = $('es-motion');
function syncMotion() {
  motion.textContent = moving ? 'Pause drift' : 'Play drift';
  previousTime = 0;
  schedule();
}
function toggleDrift() {
  moving = !moving;
  try { sessionStorage.setItem('nabu-sky-motion', moving ? 'playing' : 'paused'); } catch {}
  syncMotion();
}
motion.addEventListener('click', toggleDrift);
motionPreference.addEventListener('change', () => {
  if (!storedMotion()) { moving = !motionPreference.matches; syncMotion(); }
});
syncMotion();
function setZoom(value) {
  zoom = Math.max(.65, Math.min(8, value));
  camera();
}
function resetView() {
  yaw = .25; pitch = -.18;
  setZoom(1);
}
function toggleExpanded() {
  if (dialog.open) { dialog.close(); return; }
  dialog.append(stage);
  dialog.showModal();
  expand.textContent = 'Close expanded sky';
  canvas.focus({preventScroll:true});
  camera();
}
expand.addEventListener('click', toggleExpanded);
dialog.addEventListener('close', () => {
  $('es-view-home').append(stage);
  expand.textContent = 'Expand sky';
  expand.focus({preventScroll:true});
  camera();
});
h.addEventListener('click', ev => {
  const term = ev.target.closest('[data-es-term]');
  if (term) {
    select(Number(term.dataset.esTerm), Boolean(term.closest('#es-results')));
    $('es-results').replaceChildren();
    if (!term.isConnected) canvas.focus({preventScroll:true});
  }
  const control = ev.target.closest('[data-es-zoom]');
  if (!control) return;
  if (control.dataset.esZoom === 'reset') resetView();
  else setZoom(zoom * Number(control.dataset.esZoom));
});
$('es-search').oninput=find;
canvas.addEventListener('keydown', ev => {
  if (!d) return;
  const group = Math.floor(chosen / L) * L;
  switch (ev.key) {
    case 'ArrowLeft': select(group + (chosen % L + L - 1) % L); break;
    case 'ArrowRight': select(group + (chosen % L + 1) % L); break;
    case 'ArrowDown': select((chosen + L) % N); break;
    case 'ArrowUp': select((chosen - L + N) % N); break;
    case '+': case '=': setZoom(zoom * 1.25); break;
    case '-': setZoom(zoom / 1.25); break;
    case 'Home': resetView(); break;
    case ' ': toggleDrift(); break;
    default: return;
  }
  ev.preventDefault();
});
canvas.addEventListener('wheel', ev => {
  if (ev.shiftKey) return;
  ev.preventDefault();
  const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? frameHeight : 1;
  setZoom(zoom * Math.exp(-Math.max(-150, Math.min(150, ev.deltaY * unit)) * .002));
}, {passive:false});
const pointers = new Map();
let multiTouch = false;
function separation() {
  const [a,b] = pointers.values();
  return Math.hypot(a.x-b.x, a.y-b.y);
}
canvas.addEventListener('pointerdown', ev => {
  if (ev.button !== 0) return;
  canvas.setPointerCapture(ev.pointerId);
  pointers.set(ev.pointerId, {x:ev.clientX,y:ev.clientY,startX:ev.clientX,startY:ev.clientY,moved:false});
  if (pointers.size > 1) multiTouch = true;
});
canvas.addEventListener('pointermove', ev => {
  const p = pointers.get(ev.pointerId);
  if (!p) return;
  const pinch = pointers.size === 2;
  const oldDistance = pinch ? separation() : 0;
  const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
  p.x = ev.clientX; p.y = ev.clientY;
  p.moved = p.moved || Math.hypot(p.x - p.startX, p.y - p.startY) > 4;
  if (pinch && oldDistance > 2) { setZoom(zoom * separation()/oldDistance); return; }
  if (pointers.size !== 1 || !p.moved) return;
  yaw += dx * .008;
  pitch = Math.max(-Math.PI/2, Math.min(Math.PI/2,pitch + dy * .008));
  camera();
});
function finishGesture(ev) {
  const p = pointers.get(ev.pointerId);
  if (!p) return;
  pointers.delete(ev.pointerId);
  const tap = ev.type === 'pointerup' && !p.moved && !multiTouch && screen.length;
  if (!pointers.size) multiTouch = false;
  if (!tap) return;
  const box = canvas.getBoundingClientRect();
  const x = ev.clientX-box.left, y = ev.clientY-box.top;
  const label = labelHits.find(({bounds:b}) => b[0] <= x && b[2] >= x && b[1] <= y && b[3] >= y);
  if (label) { select(label.i); return; }
  const nearestHit = (indices, threshold) => {
    let best = -1;
    for (const i of indices) {
      const [px,py] = star(i), distance = Math.hypot(px-x,py-y);
      if (distance < threshold) { best=i; threshold=distance; }
    }
    return best;
  };
  const highlighted = nearestHit(highlights, 9);
  const id = highlighted < 0 ? nearestHit(screen.keys(), 12) : highlighted;
  if (id >= 0) select(id);
}
for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event,finishGesture);
new ResizeObserver(camera).observe(canvas);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  previousTime = 0;
  if (visible) camera();
}).observe(canvas);
document.addEventListener('visibilitychange', () => { previousTime = 0; if (!document.hidden) camera(); });
Promise.all([fetch('./embedding-data.json?v=1').then(r=>{if(!r.ok)throw Error('Projection unavailable');return r.json()}),fetch('../vocabulary/catalog.json').then(r=>{if(!r.ok)throw Error('Catalog unavailable');return r.json()})]).then(([data,catalog])=>{
 d=data;cat=catalog;L=d.languages.length;C=d.concepts.length;N=d.nodes;coords=decode(d.coords,true);top=decode(d.top);scores=decode(d.scores);within=decode(d.within);ranks=decode(d.ranks);
 const lookup=new Map(cat.rows.map(r=>[r[0],r]));for(const id of d.concepts){const r=lookup.get(id);if(!r)throw Error('Catalog mismatch');for(const lg of d.languages)entries.push({id,word:r[4][lg.code],lang:lg.name,code:lg.code,sense:r[1]})}
 const v=d.pcaVariance.reduce((a,b)=>a+b,0),m=d.metrics;$('es-status').textContent=N.toLocaleString()+' encoded lexical forms · '+C+' concepts · '+L+' languages · '+d.dimensions+' dimensions → 3 PCs';
 $('es-languages').innerHTML=d.languages.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+e(l.name)+'</span>').join('');
 $('es-metrics').innerHTML='<div><b>'+pct(m.top1)+'</b><small>Top-1 cross-language concept match</small></div><div><b>'+pct(m.top3)+'</b><small>Top-3 concept match</small></div><div><b>'+pct(v)+'</b><small>Variance visible in 3 PCs</small></div>';
 $('es-audit').innerHTML='<p>Same-concept mean cosine <b>'+fmt(m.sameConcept[0])+'</b>; unrelated cross-language mean <b>'+fmt(m.unrelated[0])+'</b>. The overlap matters: a high cosine is common even when concepts differ. PCA distance vs full cosine distance correlation: '+fmt(m.projectionCorrelation)+'.</p><div class="es-bars">'+m.byLanguage.map((r,i)=>'<div><span>'+e(d.languages[i].name)+'</span><i style="--value:'+pct(r.top1)+';--accent:'+colors[i]+'"></i><b>'+pct(r.top1)+'</b></div>').join('')+'</div><p><b>'+m.duplicates+' repeated-form groups.</b> Identical labels can have identical vector representations yet distinct identities. For example:</p><div class="vsky-results">'+m.duplicateExamples.slice(0,8).map(r=>'<button data-es-term="'+(d.concepts.indexOf(r.concepts[0])*L+d.languages.findIndex(l=>l.code===r.language))+'">'+e(r.form)+' · cosine '+fmt(r.cos)+'</button>').join('')+'</div><p>'+e(d.notes)+'</p><p class="vsky-status">Source: '+e(d.model)+'<br>Vector SHA-256: '+e(d.sourceSha256)+'</p>';
 select(Math.max(0,d.concepts.indexOf('movement.run')*L));
}).catch(err=>{$('es-status').textContent='Could not load verified embeddings. '+err.message+'. The complete catalog is still available below.'});
})();
