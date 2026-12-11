(() => {
  'use strict';

  const TAU = 2 * Math.PI;
  const gold = '#ffdc9d';
  const mint = '#8ce5cd';
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  let catalogPromise;

  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch('../vocabulary/catalog.json').then(async response => {
        if (!response.ok) throw Error('Word catalog unavailable');
        const catalog = await response.json();
        return new Map(catalog.rows.map(row => [row[0], row]));
      }).catch(error => {
        catalogPromise = undefined;
        throw error;
      });
    }
    return catalogPromise;
  }

  function decodeUnsigned(encoded) {
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    return Uint16Array.from({length: bytes.length / 2}, (_, i) => view.getUint16(i * 2, true));
  }

  window.mountJourneyField = function mountJourneyField(container, emb, coords, colors) {
    container.innerHTML = `
      <div class="field-shell">
        <div class="field-toolbar" role="group" aria-label="Word map controls">
          <button type="button" data-action="out" aria-label="Zoom out">−</button>
          <output class="field-zoom" aria-label="Map zoom">100%</output>
          <button type="button" data-action="in" aria-label="Zoom in">+</button>
          <button type="button" data-action="fit">Fit sky</button>
          <button type="button" data-action="expand" aria-expanded="false" aria-controls="field-dialog">Expand sky</button>
          <button type="button" data-action="motion" aria-pressed="true">Pause drift</button>
        </div>
        <div class="field-viewport">
          <canvas id="universe" tabindex="0" role="group" aria-roledescription="interactive word map"
            aria-label="Vocabulary sky. Arrow keys explore nearby words. Plus and minus zoom. Home fits the sky."
            aria-describedby="field-gesture">Interactive vocabulary map</canvas>
        </div>
        <div class="field-detail"><div role="status"><strong dir="auto"></strong> <span></span></div>
          <button type="button" data-action="follow">Follow nearest word →</button></div>
        <p class="field-hint" id="field-gesture">Tap a star or its name. Drag to turn. Scroll or pinch to zoom. Each pin marks a measured position. Drift illustrates uncertainty.</p>
      </div>
      <dialog class="field-dialog" id="field-dialog" aria-label="Expanded vocabulary sky"></dialog>`;
    const shell = container.querySelector('.field-shell');
    const dialog = container.querySelector('.field-dialog');
    const canvas = container.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const zoomOutput = container.querySelector('.field-zoom');
    const action = name => container.querySelector('[data-action="' + name + '"]');
    const controller = new AbortController();
    const options = {signal: controller.signal};
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const languages = emb.languages, L = languages.length, N = emb.nodes;
    const health = emb.concepts.indexOf('health.cold'), quality = emb.concepts.indexOf('qualities.cold');
    const home = health * L + languages.findIndex(lang => lang.code === 'en');
    const neighbors = decodeUnsigned(emb.top);
    const scores = decodeUnsigned(emb.scores);
    const projection = new Float32Array(2 * N);
    const visible = new Float32Array(2 * N);
    const driftX = new Float32Array(2 * N), driftY = new Float32Array(2 * N);
    const labels = [];
    const mirroredIds = new Map();
    // Phase comes solely from projected positions. Two coincident senses trace exactly the same orbit.
    for (let i = 0; i < N; i++) {
      const x = coords[3*i], y = coords[3*i+1], z = coords[3*i+2];
      const phase = (x*13 + y*29 + z*53) * 0.0137;
      driftX[2*i] = 3.7 * Math.cos(phase); driftX[2*i+1] = 3.7 * Math.sin(phase);
      driftY[2*i] = 2.6 * Math.sin(phase * 1.9); driftY[2*i+1] = 2.6 * Math.cos(phase * 1.9);
    }
    for (const example of emb.metrics.duplicateExamples) {
      const languageIndex = languages.findIndex(lang => lang.code === example.language);
      for (const sense of example.concepts) {
        mirroredIds.set(emb.concepts.indexOf(sense)*L + languageIndex, example);
      }
    }

    let chosen = home, catalog, disposed = false, following = '', labelBoxes = [];
    let width = 1, height = 1, yaw = 0.34, pitch = -0.25;
    let scale = 1, baseX = 0, baseY = 0, zoom = 1, offsetX = 0, offsetY = 0;
    let elapsed = 0, previousTime = null, frame = 0, nearViewport = true;
    let preference;
    try { preference = sessionStorage.getItem('nabu-sky-motion'); } catch { /* Storage can be disabled. */ }
    let running = preference ? preference === 'playing' : !reduced.matches;
    let renderDirty = true, geometryDirty = true;
    let selectedGroup, coldScene, stars, candidateLabels;
    let hovered = -1, gesture, pointers = new Map();
    let expanded = false, bodyOverflow = '';

    function entry(index) {
      const lang = languages[index % L];
      const id = emb.concepts[Math.floor(index / L)];
      const row = catalog?.get(id);
      const fallback = id.split('.').pop().replace(/_/g, ' ');
      const duplicate = mirroredIds.get(index);
      const form = row?.[4]?.[lang.code] || duplicate?.form || (lang.code === 'en' ? fallback : lang.short);
      return {form, lang, sense: row?.[1] || id.replace('.', ' / ').replace(/_/g, ' ')};
    }
    const recentlyFollowed = [];
    function nextNeighborOffset() {
      const start = chosen * 3;
      for (let rank = 0; rank < 3; rank++) {
        if (!recentlyFollowed.includes(neighbors[start + rank])) return start + rank;
      }
      return start;
    }
    function describe() {
      const {form, lang, sense} = entry(chosen), other = mirroredIds.get(chosen);
      container.querySelector('.field-detail strong').textContent = form;
      container.querySelector('.field-detail span').textContent = following ||
        (lang.name + ' · ' + (other ? other.concepts.map(id => catalog?.get(id)?.[1] || id.split('.')[0]).join(' / ') + ' · shared position' : sense));
      const nearest = entry(neighbors[nextNeighborOffset()]);
      const button = action('follow');
      button.textContent = nearest.form === form && nearest.lang.code === lang.code
        ? 'Explore the other meaning →' : 'Follow ' + nearest.form + ' →';
      button.setAttribute('aria-label', 'Follow related word, ' + nearest.form + ' in ' + nearest.lang.name);
    }

    function choose(index, note = '') {
      if (!note) recentlyFollowed.length = 0;
      chosen = index; following = note; hovered = -1;
      selectedGroup = Math.floor(chosen / L);
      coldScene = selectedGroup === health || selectedGroup === quality;
      const legend = container.closest('.sky')?.querySelector('#legend');
      const keys = legend?.querySelectorAll('span');
      if (keys?.length >= 2) {
        keys[0].textContent = coldScene ? '━ Illness' : '━ Shared catalog concept';
        keys[1].textContent = coldScene ? '┄ Temperature' : '┄ Nearest other-language vectors';
      }
      const groups = coldScene ? [health,quality] : [selectedGroup];
      stars = groups.flatMap(group => languages.map((_, i) => group*L+i));
      if (!coldScene) stars.push(...neighbors.slice(3*chosen, 3*chosen+3));
      stars = [...new Set([chosen, ...stars])];
      // Interleave languages so a close-knit language family cannot occupy all labels.
      const langOrder = [0,1,5,2,4,8,11,9,3,6,7,10].filter(i => i < L);
      candidateLabels = [...new Set([chosen, ...langOrder.flatMap((lang, rank) =>
        groups.map((_, k) => groups[(rank+k) % groups.length]*L + lang)), ...stars])];
      describe();
      requestDraw();
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = rect.width; height = rect.height;
      canvas.width = Math.round(width*ratio); canvas.height = Math.round(height*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
      geometryDirty = true;
      requestDraw();
    }

    function project() {
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (let i = 0; i < N; i++) {
        const a = coords[3*i], b = coords[3*i+1], c = coords[3*i+2];
        const x = a*cosY + c*sinY, y = -(b*cosP - (-a*sinY+c*cosY)*sinP);
        projection[2*i] = x; projection[2*i+1] = y;
        left = Math.min(left,x); right = Math.max(right,x); top = Math.min(top,y); bottom = Math.max(bottom,y);
      }
      scale = Math.min((width-34)/(right-left), (height-42)/(bottom-top));
      baseX = (left+right)/2; baseY = (top+bottom)/2;
      geometryDirty = false;
    }

    function anchorX(i) { return width/2 + (projection[2*i]-baseX)*scale*zoom + offsetX; }
    function anchorY(i) { return height/2 + (projection[2*i+1]-baseY)*scale*zoom + offsetY; }
    function setZoom(next,x = width/2,y = height/2) {
      const newZoom = clamp(next,0.65,8), factor = newZoom/zoom;
      offsetX = (x-width/2)*(1-factor) + offsetX*factor;
      offsetY = (y-height/2)*(1-factor) + offsetY*factor;
      zoom = newZoom;
      zoomOutput.textContent = Math.round(zoom*100) + '%';
      action('in').disabled = zoom >= 8;
      action('out').disabled = zoom <= 0.65;
      requestDraw();
    }

    function colorOf(i) {
      if (!coldScene) return Math.floor(i/L) === selectedGroup ? gold : mint;
      return Math.floor(i/L) === health ? gold : mint;
    }
    function pin(i) {
      const x = visible[2*i], y = visible[2*i+1];
      if (x < -20 || x > width+20 || y < -20 || y > height+20) return;
      const ax = anchorX(i), ay = anchorY(i);
      ctx.strokeStyle = '#aecabb92'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(ax-2.2,ay);ctx.lineTo(ax+2.2,ay);
      ctx.moveTo(ax,ay-2.2);ctx.lineTo(ax,ay+2.2);ctx.moveTo(ax,ay);ctx.lineTo(x,y);ctx.stroke();
      const color = colorOf(i);
      ctx.fillStyle = color+'24';
      ctx.beginPath(); ctx.arc(x,y,i===chosen?15:8,0,TAU);ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x,y,i===chosen?5.2:3,0,TAU);ctx.fill();
      if (i === chosen || i === hovered) {
        ctx.strokeStyle = '#fff3cc';ctx.lineWidth = 1.3;
        ctx.beginPath();ctx.arc(x,y,9,0,TAU);ctx.stroke();
      }
    }

    function drawLabels() {
      labels.length = 0;
      const quota = width < 480 ? 6 : 11;
      const order = hovered >= 0 && !candidateLabels.includes(hovered) ? [hovered,...candidateLabels] : candidateLabels;
      const usedWords = new Set();
      for (const i of order) {
        if (labels.length >= quota) break;
        const x = visible[2*i], y = visible[2*i+1];
        if (x < 6 || x > width-6 || y < 6 || y > height-6) continue;
        const {form,lang} = entry(i);
        if (usedWords.has(form) || (!catalog && lang.code !== 'en' && !mirroredIds.has(i))) continue;
        const label = form + ' · ' + lang.short, w = ctx.measureText(label).width+14, h = 25;
        const positions = [[11,-27],[-11-w,-27],[11,9],[-11-w,9],[14,-10],[-14-w,-10]];
        for (const [dx,dy] of positions) {
          const ax = x+dx, ay = y+dy;
          if (ax < 3 || ax+w > width-3 || ay < 3 || ay+h > height-3) continue;
          if (labels.some(b => ax < b.x+b.w+5 && ax+w > b.x-5 && ay < b.y+b.h+3 && ay+h > b.y-3)) continue;
          const color = colorOf(i);
          ctx.fillStyle = '#0b1b20e8';ctx.strokeStyle = color+'6b';ctx.lineWidth=1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(ax,ay,w,h,6);
          else ctx.rect(ax,ay,w,h);
          ctx.fill();ctx.stroke();
          ctx.fillStyle = i===chosen ? '#fff1c9' : '#e3e9df';
          ctx.fillText(label,ax+7,ay+16.5);
          labels.push({i,x:ax,y:ay,w,h});usedWords.add(form);
          break;
        }
      }
      labelBoxes = labels.slice();
    }

    function draw() {
      if (geometryDirty) project();
      ctx.clearRect(0,0,width,height);
      const t = elapsed*0.0007, a = Math.sin(t), b = Math.cos(t), c = Math.cos(t*0.83), d = Math.sin(t*0.83);
      const hasDrift = !reduced.matches || running || elapsed > 0;
      for (let i=0;i<N;i++) {
        const j=2*i;
        visible[j] = anchorX(i) + (hasDrift ? driftX[j]*a+driftX[j+1]*b : 0);
        visible[j+1] = anchorY(i) + (hasDrift ? driftY[j]*c+driftY[j+1]*d : 0);
      }
      const r = zoom > 2 ? 1.8 : 1.35;
      ctx.globalAlpha = .63;
      for (let lang=0;lang<L;lang++) {
        ctx.fillStyle = colors[lang % colors.length];
        for (let i=lang;i<N;i+=L) {
          const x=visible[2*i], y=visible[2*i+1];
          if(x>=0 && x<width && y>=0 && y<height) ctx.fillRect(x-r/2,y-r/2,r,r);
        }
      }
      ctx.globalAlpha = 1;
      // Render edges between measured pins; their identities persist through camera moves and illustrative drift.
      const sx = anchorX(chosen), sy = anchorY(chosen);
      for (const i of stars) {
        if (i===chosen) continue;
        const color = colorOf(i);
        ctx.setLineDash(color===mint ? [4,5] : []);
        ctx.strokeStyle = color+'62';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(anchorX(i),anchorY(i));ctx.stroke();
      }
      ctx.setLineDash([]);
      stars.forEach(pin);
      if (hovered >= 0 && !stars.includes(hovered)) pin(hovered);
      pin(chosen);
      ctx.font = '600 12px system-ui, sans-serif';
      drawLabels();
    }

    function frameTick(now) {
      frame = 0;
      if (disposed || document.hidden || !nearViewport) { previousTime=null;return; }
      if (renderDirty || previousTime === null || now-previousTime>=40) {
        if (running && previousTime !== null) elapsed += Math.min(90,now-previousTime);
        previousTime=now;
        draw();renderDirty=false;
      }
      if (running) frame=requestAnimationFrame(frameTick);
    }
    function requestDraw() {
      renderDirty=true;
      if (!disposed && !frame && !document.hidden && nearViewport) frame=requestAnimationFrame(frameTick);
    }
    function motion(value) {
      running=value;
      action('motion').textContent=running?'Pause drift':'Resume drift';
      action('motion').setAttribute('aria-pressed',String(running));
      previousTime=null;
      requestDraw();
    }
    function reset() {
      yaw=.34;pitch=-.25;geometryDirty=true;
      setZoom(1);offsetX=0;offsetY=0;choose(home);
    }
    function reveal(index) {
      if (geometryDirty) project();
      const x=anchorX(index),y=anchorY(index);
      if(x<15 || x>width-15 || y<18 || y>height-18) {
        offsetX+=width/2-x;offsetY+=height/2-y;
      }
    }
    function follow() {
      const offset = nextNeighborOffset();
      const neighbor = neighbors[offset], sim = (scores[offset] / 32767.5 - 1).toFixed(3);
      recentlyFollowed.push(chosen);
      if (recentlyFollowed.length > 8) recentlyFollowed.shift();
      const before=entry(chosen), after=entry(neighbor);
      choose(neighbor, after.lang.name+' · '+after.sense+' · cosine '+sim+' to '+before.form);
      reveal(neighbor);
    }
    function hit(x,y,radius) {
      const box=labelBoxes.find(b=>x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h);
      if(box)return box.i;
      let best=-1,dist=radius*radius;
      for(let i=0;i<N;i++) {
        const dx=x-visible[2*i],dy=y-visible[2*i+1];
        const distance=dx*dx+dy*dy;
        if(distance<dist){dist=distance;best=i;}
      }
      return best;
    }
    function point(event) {
      const rect=canvas.getBoundingClientRect();
      return {x:event.clientX-rect.left,y:event.clientY-rect.top};
    }
    const gap=([a,b])=>Math.hypot(a.x-b.x,a.y-b.y);
    const mid=([a,b])=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
    canvas.addEventListener('pointerdown',ev=>{
      if (ev.pointerType==='mouse' && ev.button!==0) return;
      const p=point(ev);pointers.set(ev.pointerId,p);
      canvas.setPointerCapture(ev.pointerId);
      if(pointers.size===1) gesture={start:p,last:p,dragged:false};
      else {gesture.dragged=true;gesture.pinched=true;}
      hovered=-1;
    },options);
    canvas.addEventListener('pointermove',ev=>{
      const p=point(ev);
      if(!pointers.has(ev.pointerId)) {
        if (pointers.size || ev.pointerType!=='mouse') return;
        // Holding the pointer over a text plate before clicking keeps its intended word easy to target.
        const next=hit(p.x,p.y,6);
        if(next!==hovered){hovered=next;requestDraw();}
        canvas.style.cursor=next>=0?'pointer':'grab';
        return;
      }
      const before=[...pointers.values()];pointers.set(ev.pointerId,p);
      const after=[...pointers.values()];
      if(before.length===2) {
        const old=mid(before),now=mid(after),distance=gap(before);
        setZoom(zoom*gap(after)/Math.max(1,distance),old.x,old.y);
        offsetX+=now.x-old.x;offsetY+=now.y-old.y;
      } else if(before.length===1 && !gesture.pinched) {
        gesture.dragged = gesture.dragged || Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)>4;
        if(gesture.dragged) {
          canvas.style.cursor='grabbing';yaw+=(p.x-gesture.last.x)*.007;
          pitch=clamp(pitch+(p.y-gesture.last.y)*.007,-1.5,1.5);
          geometryDirty=true;requestDraw();
        }
      }
      gesture.last=p;
    },options);
    function release(ev,cancel) {
      if(!pointers.has(ev.pointerId)) return;
      if(!cancel && gesture && !gesture.dragged && pointers.size===1) {
        const p=point(ev),i=hit(p.x,p.y,ev.pointerType==='touch'?19:12);
        if(i>=0)choose(i);
      }
      pointers.delete(ev.pointerId);
      if(!pointers.size){gesture=null;canvas.style.cursor='grab';}
    }
    canvas.addEventListener('pointerup',ev=>release(ev,false),options);
    canvas.addEventListener('pointercancel',ev=>release(ev,true),options);
    canvas.addEventListener('lostpointercapture',ev=>release(ev,true),options);
    canvas.addEventListener('pointerleave',()=>{hovered=-1;requestDraw();},options);
    canvas.addEventListener('wheel',ev=>{
      ev.preventDefault();
      const p=point(ev),delta=ev.deltaY*(ev.deltaMode===1?16:ev.deltaMode===2?height:1);
      setZoom(zoom*Math.exp(-clamp(delta,-400,400)*.002),p.x,p.y);
    },{passive:false,signal:controller.signal});
    canvas.addEventListener('keydown',ev=>{
      const dir={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
      if(dir) {
        let best=-1,bestCost=Infinity;
        for(let i=0;i<N;i++) {
          const dx=projection[2*i]-projection[2*chosen],dy=projection[2*i+1]-projection[2*chosen+1];
          const forward=dx*dir[0]+dy*dir[1],side=Math.abs(dx*dir[1]-dy*dir[0]);
          if(forward<=0 || side>forward)continue;
          const cost=forward+side*3;
          if(cost<bestCost){best=i;bestCost=cost;}
        }
        if(best>=0){choose(best);reveal(best);}
      } else if(ev.key==='+'||ev.key==='=')setZoom(zoom*1.4);
      else if(ev.key==='-')setZoom(zoom/1.4);
      else if(ev.key==='Home')reset();
      else return;
      ev.preventDefault();
    },options);
    action('in').onclick=()=>setZoom(zoom*1.4);
    action('out').onclick=()=>setZoom(zoom/1.4);
    action('fit').onclick=reset;
    const expandButton=action('expand');
    function restoreField() {
      if (!expanded) return;
      expanded=false;
      if (dialog.open && typeof dialog.close==='function') dialog.close();
      else dialog.removeAttribute('open');
      container.insertBefore(shell,dialog);
      document.body.style.overflow=bodyOverflow;
      expandButton.textContent='Expand sky';expandButton.setAttribute('aria-expanded','false');
      if (!disposed) { expandButton.focus({preventScroll:true});resize(); }
    }
    function expandField() {
      if (expanded) {restoreField();return;}
      expanded=true;dialog.append(shell);
      bodyOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
      if (typeof dialog.showModal==='function') dialog.showModal();
      else {dialog.setAttribute('open','');dialog.setAttribute('aria-modal','true');}
      expandButton.textContent='Return to journey';expandButton.setAttribute('aria-expanded','true');
      expandButton.focus({preventScroll:true});resize();
    }
    expandButton.onclick=expandField;
    dialog.addEventListener('close',restoreField,options);
    dialog.addEventListener('cancel',ev=>{ev.preventDefault();restoreField();},options);
    dialog.addEventListener('keydown',ev=>{
      if (ev.key==='Escape') {ev.preventDefault();restoreField();}
    },options);
    action('motion').onclick=()=>{
      preference=running?'paused':'playing';
      try {sessionStorage.setItem('nabu-sky-motion',preference);} catch { /* The current scene still honors this choice. */ }
      motion(!running);
    };
    action('follow').onclick=follow;
    reduced.addEventListener('change',()=>{
      if (preference) return;
      if(reduced.matches)elapsed=0;
      motion(!reduced.matches);
    },options);
    document.addEventListener('visibilitychange',()=>{previousTime=null;requestDraw();},options);
    const observer=new ResizeObserver(resize);
    observer.observe(canvas);
    const viewport=new IntersectionObserver(entries=>{
      nearViewport=entries[0].isIntersecting;previousTime=null;requestDraw();
    });
    viewport.observe(canvas);
    choose(home);
    motion(running);
    resize();
    loadCatalog().then(rows=>{
      if(disposed)return;
      catalog=rows;describe();requestDraw();
    }).catch(()=>{ /* Encoded stars, language IDs and the shared cold label remain inspectable offline. */ });
    return ()=>{
      disposed=true;restoreField();cancelAnimationFrame(frame);controller.abort();
      observer.disconnect();viewport.disconnect();pointers.clear();
      container.querySelectorAll('[data-action]').forEach(button=>{button.onclick=null;});
    };
  };
})();
