/* Explore the same diagram at different scales while keeping the source geometry intact. */
(function () {
  'use strict';

  const descriptions = {
    1: {
      Read: 'The word was visible while the learner read the sentence. That records an encounter.',
      Recall: 'A learner can bring a word to mind silently. The moving cloud stands for what Nabu still has to infer.',
      Reply: 'A first response with the target hidden gives Nabu one observation under this cue.'
    },
    2: {
      Read: 'Read the term in a new sentence. Nabu can record which occurrence the learner opened.',
      Listen: 'Hear the term in context. A listening response can show whether the learner distinguished the sound.',
      Recall: 'Supply the hidden word. The cue and any help stay attached to the first response.',
      Speak: 'Use the term in a fresh spoken message. This tests whether the learner can choose it for a new purpose.'
    },
    4: {
      Read: 'Start from the exact word the learner encountered in the passage.',
      Help: 'Reveal the meaning in this sentence. Nabu records the help alongside the occurrence.',
      Try: 'Give the learner a fresh cue. Keep their first answer and whether they saw a hint.',
      Use: 'After 48 hours, give a new passage with the target hidden during the response. Score it with the instructor’s answer key.'
    }
  };
  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

  window.mountJourneyScene = function (container, stage, languages, cases) {
    const svg = container.querySelector('svg');
    const tools = document.createElement('div');
    const note = document.createElement('p');
    const original = {width:640, height:390};
    let zoom = 1, x = 0, y = 0;
    let activeTopic;
    let held = null;
    let dragged = false;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let motionSetting;
    try { motionSetting = sessionStorage.getItem('nabu-sky-motion'); } catch {}
    let paused = motionSetting ? motionSetting === 'paused' : media.matches;
    const registered = [];
    function listen(element, type, fn, options) {
      element.addEventListener(type, fn, options);
      registered.push(() => element.removeEventListener(type, fn, options));
    }

    tools.className = 'scene-tools';
    tools.setAttribute('role','group');
    tools.setAttribute('aria-label','Diagram view');
    function button(label, text, fn) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = text;
      control.setAttribute('aria-label', label);
      control.title = label;
      tools.append(control);
      listen(control,'click',fn);
      return control;
    }
    const minus = button('Zoom out', '−', () => scale(zoom / 1.35));
    const readout = document.createElement('output');
    readout.setAttribute('aria-label','Diagram zoom');
    tools.append(readout);
    const plus = button('Zoom in', '+', () => scale(zoom * 1.35));
    button('Reset diagram view', 'Reset', () => scale(1));
    let motion;
    function syncMotion() {
      svg.classList.toggle('scene-still', paused);
      svg.classList.toggle('scene-playing', !paused);
      if (motion) {
        motion.textContent = paused ? 'Resume drift' : 'Pause drift';
        motion.setAttribute('aria-label', motion.textContent);
        motion.title = motion.textContent;
      }
    }
    if (stage === 1) {
      motion = button('Pause drift', 'Pause drift', () => {
        paused = !paused;
        motionSetting = paused ? 'paused' : 'playing';
        try { sessionStorage.setItem('nabu-sky-motion', motionSetting); } catch {}
        syncMotion();
      });
      listen(media,'change', () => { if (!motionSetting) { paused = media.matches; syncMotion(); } });
      syncMotion();
    }
    note.className = 'scene-note';
    note.setAttribute('aria-live','polite');
    note.textContent = stage === 3 ? 'Tap a language to read the two sentences.' : 'Tap a waypoint to see what happens there.';
    container.prepend(tools);
    container.append(note);
    svg.style.touchAction = 'pan-y';

    function draw() {
      const w = original.width / zoom, h = original.height / zoom;
      x = clamp(x, 0, original.width - w);
      y = clamp(y, 0, original.height - h);
      svg.setAttribute('viewBox', [x, y, w, h].join(' '));
      svg.style.touchAction = zoom === 1 ? 'pan-y' : 'none';
      readout.textContent = Math.round(zoom * 100) + '%';
      plus.disabled = zoom >= 4;
      minus.disabled = zoom <= 1;
    }
    function scale(next, anchor) {
      next = clamp(next, 1, 4);
      const center = anchor || {x:x+320/zoom, y:y+195/zoom};
      x = center.x - (center.x - x) * zoom / next;
      y = center.y - (center.y - y) * zoom / next;
      zoom = next;
      draw();
    }
    function point(event) {
      const p = svg.createSVGPoint();
      p.x = event.clientX; p.y = event.clientY;
      return p.matrixTransform(svg.getScreenCTM().inverse());
    }
    listen(svg,'wheel', event => {
      const next = clamp(zoom * Math.exp(-event.deltaY * .002), 1, 4);
      if (next === zoom) return;
      event.preventDefault();
      scale(next, point(event));
    }, {passive:false});

    listen(svg, 'pointerdown', event => {
      dragged = false;
      if (zoom > 1 && event.isPrimary && event.button === 0) {
        held = {start:point(event), id:event.pointerId, screenX:event.clientX, screenY:event.clientY};
      }
    });
    listen(svg, 'pointermove', event => {
      if (!held || held.id !== event.pointerId) return;
      if (!dragged && Math.hypot(event.clientX - held.screenX, event.clientY - held.screenY) <= 5) return;
      dragged = true;
      svg.setPointerCapture(event.pointerId);
      const now = point(event);
      x += held.start.x - now.x;
      y += held.start.y - now.y;
      draw();
    });
    listen(svg, 'pointerup', () => { held = null; });
    listen(svg, 'pointercancel', () => { held = null; });
    listen(svg, 'pointerleave', () => { if (!dragged) held = null; });
    svg.setAttribute('tabindex','0');
    listen(svg, 'keydown', ev => {
      if (ev.target !== svg) return;
      const keys = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','=','-','Home'];
      if (!keys.includes(ev.key)) return;
      ev.preventDefault();
      if (ev.key === 'Home') return scale(1);
      if (ev.key === '+' || ev.key === '=') return scale(zoom * 1.35);
      if (ev.key === '-') return scale(zoom / 1.35);
      if (ev.key === 'ArrowUp') y -= 30 / zoom;
      if (ev.key === 'ArrowDown') y += 30 / zoom;
      if (ev.key === 'ArrowLeft') x -= 30 / zoom;
      if (ev.key === 'ArrowRight') x += 30 / zoom;
      draw();
    });
    for (const target of svg.querySelectorAll('[data-topic]')) {
      const name = target.dataset.topic;
      target.classList.add('scene-target');
      target.setAttribute('role','button');
      target.setAttribute('tabindex','0');
      target.setAttribute('aria-label','Explore ' + name);
      function select() {
        if (activeTopic) activeTopic.removeAttribute('aria-pressed');
        activeTopic = target;
        activeTopic.setAttribute('aria-pressed','true');
        if (stage === 3) {
          const code = languages.find(l => l.name === name)?.code;
          const pair = cases.find(c => c.lang === code);
          if (pair) {
            note.replaceChildren();
            for (const text of [name, pair.illness.text, pair.temperature.text]) {
              const span = document.createElement('bdi');
              span.textContent = text;
              note.append(span, document.createTextNode('  '));
            }
          }
        } else {
          note.textContent = descriptions[stage][name];
        }
      }
      listen(target,'click', () => { if (!dragged) select(); });
      listen(target,'keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(); }
      });
    }
    draw();
    return () => { for (const off of registered) off(); };
  };
})();
