// Media controls report observations. Grading and scheduling belong to the journal.
function node(tag, text) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  return n;
}
function button(text, handler) {
  const n = node('button', text);
  n.type = 'button';
  n.className = 'quiet';
  n.onclick = handler;
  return n;
}
function status() {
  const n = node('p');
  n.className = 'aligned-meta';
  n.setAttribute('role', 'status');
  return n;
}

async function sha256(buffer) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
  return Array.from(bytes,b => b.toString(16).padStart(2,'0')).join('');
}

export function listeningControl(host, audio, {onStart, onPlayed, onTranscript, onReplay}) {
  const message = status();
  const player = node('audio');
  player.preload = 'none';
  player.setAttribute('aria-label', 'Listening stimulus');
  const sourceURL = new URL(audio.src,import.meta.url);
  const controller = new AbortController();
  let verifiedURL;
  let closed = false, frozen = false, invalid = false, started = false, completed = 0;
  // Resolve and verify the exact bytes before enabling the native play gesture.
  // A cached or replaced file of the same duration is a different stimulus.
  async function prepare() {
    play.disabled = true;
    message.textContent = 'Loading audio…';
    try {
      const response = await fetch(sourceURL,{signal:controller.signal,cache:'reload'});
      if (!response.ok) throw Error('Audio unavailable.');
      const blob = await response.blob();
      if (await sha256(await blob.arrayBuffer()) !== audio.sha256) throw Error('The recording differs from this edition.');
      if (closed) return;
      verifiedURL = URL.createObjectURL(blob);
      player.src = verifiedURL;
      play.textContent = 'Play audio';
      message.textContent = 'Audio ready.';
    } catch (error) {
      if (closed) return;
      play.textContent = 'Retry audio';
      message.textContent = error.message === 'The recording differs from this edition.' ? error.message :
        'Audio could not be verified. Retry on HTTPS or localhost, or return to the passage.';
    } finally { if (!closed) play.disabled = false; }
  }
  const play = button('Play audio', async () => {
    if (audio.sha256 && !verifiedURL) { await prepare(); return; }
    if (!player.paused) { player.pause(); return; }
    try {
      if (player.ended) { started = false; invalid = false; player.load(); }
      await player.play();
    } catch {
      if (!closed) message.textContent = 'Audio could not play. Try again or return to the passage.';
    }
  });
  play.classList.add('play-stimulus');
  player.onplaying = () => {
    if (closed || frozen) return;
    if (!started) {
      onStart({assetId:audio.id});
      if (completed) onReplay();
    }
    started = true;
    play.textContent = 'Pause audio';
    message.textContent = 'Playing the listening prompt.';
  };
  player.onpause = () => {
    if (!player.ended && !closed) { play.textContent = 'Continue audio'; message.textContent = 'Audio paused.'; }
  };
  player.onseeking = () => { if (started) invalid = true; };
  player.onratechange = player.onvolumechange = () => {
    if (started && (player.playbackRate !== 1 || player.muted || player.volume === 0)) invalid = true;
  };
  player.onended = () => {
    if (closed || frozen) return;
    const ranges = player.played;
    const durationMs = Math.round(player.duration * 1000);
    const playedMs = ranges.length === 1 ? Math.round((ranges.end(0) - ranges.start(0)) * 1000) : 0;
    play.textContent = 'Replay audio';
    const complete = started && !invalid && player.playbackRate === 1 && !player.muted && player.volume > 0 &&
      playedMs >= audio.durationMs * .95 && Math.abs(durationMs - audio.durationMs) <= Math.max(150,audio.durationMs*.05);
    if (complete) {
      try {
        onPlayed({assetId:audio.id, playedMs, durationMs, completed:true, playbackRate:player.playbackRate});
        completed++;
        message.textContent = completed === 1 ? 'Audio complete. You can answer now.' : 'Replay recorded.';
      } catch {
        message.textContent = 'Playback evidence could not be recorded. Replay the audio or return.';
      }
    } else {
      message.textContent = 'Playback was incomplete. Play the full clip to answer.';
    }
  };
  player.onerror = () => { if (!closed) message.textContent = 'Audio unavailable. Retry playback or return to the passage.'; };
  const transcript = node('p');
  transcript.lang = audio.language;
  transcript.dir = 'auto';
  transcript.hidden = true;
  const reveal = button('Show transcript as a hint', () => {
    onTranscript(audio.transcript);
    transcript.textContent = audio.transcript;
    transcript.hidden = false;
    reveal.disabled = true;
  });
  const source = node('small',audio.voice);
  host.append(player,play,source,message,reveal,transcript);
  if (audio.sha256) prepare();
  else player.src = sourceURL.href;
  return {
    disable() { frozen = true; play.disabled = reveal.disabled = true; player.pause(); },
    dispose() {
      closed = true;
      controller.abort();
      player.onplaying = player.onpause = player.onended = player.onerror = null;
      player.pause();
      player.removeAttribute('src');
      player.load();
      if (verifiedURL) URL.revokeObjectURL(verifiedURL);
    }
  };
}

const maxSeconds = 30, maxBytes = 2 * 1024 * 1024;
const formats = ['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4','audio/webm','audio/ogg'];
const extension = mime => mime.startsWith('audio/mp4') ? 'm4a' : mime.startsWith('audio/ogg') ? 'ogg' : 'webm';
function stopTracks(stream) { for (const t of stream?.getTracks() ?? []) t.stop(); }

export function recordingControl(host, onSubmit) {
  let stream, recorder, url, blob, timer, durationMs = 0, started = 0, closed = false, frozen = false, pending = false;
  const note = status(), preview = node('audio');
  const api = typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia && globalThis.crypto?.subtle;
  preview.controls = true;
  preview.setAttribute('aria-label','Listen to your recording');
  preview.hidden = true;
  const download = node('a','Download my recording');
  download.hidden = true;
  function clearTake() {
    preview.pause();
    if (url) URL.revokeObjectURL(url);
    preview.removeAttribute('src');
    download.removeAttribute('href');
    preview.hidden = download.hidden = true;
    url = blob = null;
    submit.hidden = true;
  }
  function stop() {
    if (!recorder || recorder.state === 'inactive') return;
    stopButton.disabled = true;
    durationMs = Math.max(1,Math.round(performance.now() - started));
    recorder.stop();
    stopTracks(stream);
    clearTimeout(timer);
  }
  function finishRecorder() {
    stopTracks(stream); stream = null;
    clearTimeout(timer);
    recorder = null;
    stopButton.hidden = true;
    record.disabled = frozen || closed;
  }
  const record = button('Record my answer', async () => {
    if (closed || pending || frozen || recorder) return;
    pending = true;
    record.disabled = true;
    submit.disabled = true;
    note.textContent = 'Waiting for microphone permission…';
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if (closed || frozen) { stopTracks(acquired); return; }
      stream = acquired;
      const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream,mimeType ? {mimeType} : undefined);
      const active = recorder;
      let chunks = [], size = 0, failed = false;
      active.ondataavailable = e => {
        if (closed || failed || !e.data.size) return;
        size += e.data.size;
        if (size <= maxBytes) chunks.push(e.data);
        else { failed = true; chunks = []; stop(); }
      };
      active.onerror = () => {
        failed = true;
        stop();
        stopTracks(stream);
        // A recorder error is followed by dataavailable/stop. Only that stop
        // may unlock a new take, so a late callback cannot stop its microphone.
      };
      active.onstop = () => {
        finishRecorder();
        if (closed || frozen) return;
        if (!durationMs) durationMs = Math.max(1,Math.round(performance.now() - started));
        if (failed || !size || durationMs < 200 || size > maxBytes) {
          note.textContent = 'No usable recording. Record another take.'; return;
        }
        blob = new Blob(chunks,{type:active.mimeType || chunks[0].type});
        if (!/^audio\/(?:mp4|ogg|webm)/i.test(blob.type)) {
          blob = null; note.textContent = 'The browser produced an unsupported recording format.'; return;
        }
        url = URL.createObjectURL(blob);
        preview.src = url; download.href = url;
        download.download = 'nabu-recording.'+extension(blob.type);
        preview.hidden = download.hidden = submit.hidden = false;
        submit.disabled = false;
        record.textContent = 'Record another take';
        note.textContent = 'Listen to your take or use it as your answer.';
      };
      clearTake();
      durationMs = 0;
      started = performance.now();
      active.start(500);
      stopButton.hidden = stopButton.disabled = false;
      stopButton.focus({preventScroll:true});
      note.textContent = 'Recording · up to 30 seconds.';
      timer = setTimeout(stop,maxSeconds * 1000);
    } catch (error) {
      finishRecorder();
      if (!closed) {
        submit.disabled = !blob;
        note.textContent = error?.name === 'NotAllowedError' ? 'Microphone access was declined. You can retry or return.' : 'Microphone unavailable. You can retry or return.';
      }
    } finally { pending = false; }
  });
  const stopButton = button('Stop recording',stop);
  const submit = button('Use this recording',async () => {
    if (!blob || closed || frozen || pending) return;
    pending = true; record.disabled = submit.disabled = true;
    try {
      const digest = await sha256(await blob.arrayBuffer());
      if (closed || frozen) return;
      const id = 'sha256:' + digest;
      await onSubmit(blob,{id,sha256:digest,mimeType:blob.type,bytes:blob.size,durationMs});
      note.textContent = 'Recording submitted as your answer.';
    } catch {
      if (!closed) {
        submit.disabled = record.disabled = false;
        note.textContent = 'The answer could not be saved. You can retry or download your take.';
      }
    } finally { pending = false; }
  });
  submit.hidden = stopButton.hidden = true;
  if (!api) {
    record.disabled = true;
    note.textContent = 'Microphone capture needs a supported browser on HTTPS or localhost. You can return to the passage.';
  } else note.textContent = 'The microphone starts when you select Record. Your audio stays in this tab until you choose to share or download it.';
  host.append(record,stopButton,note,preview,submit,download);
  function dispose() {
    closed = true;
    if (recorder?.state === 'recording') stop();
    stopTracks(stream); clearTimeout(timer); clearTake();
    window.removeEventListener('pagehide',dispose);
  }
  window.addEventListener('pagehide',dispose,{once:true});
  return {
    focus:() => record.focus({preventScroll:true}),
    disable() { frozen = true; record.disabled = submit.disabled = true; },
    dispose
  };
}
