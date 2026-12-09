// Invoked by acceptance.py --media in an isolated browser with a mock microphone.
// The same media controls, browser codecs, bank and evidence policy serve real readers.
const host = document.createElement('main');
document.querySelector('#app').replaceWith(host);
const checks = [], report = {passed:false, checks};
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
function check(value, description) {
  if (!value) throw Error(description);
  checks.push(description);
}
async function until(predicate,timeout=15000) {
  const deadline = performance.now()+timeout;
  while (!predicate()) {
    if (performance.now()>deadline) throw Error('Timed out: '+host.textContent);
    await sleep(40);
  }
}
function click(text) {
  const button = [...host.querySelectorAll('button')].find(b=>b.textContent === text && !b.hidden);
  if (!button) throw Error('Missing button '+text);
  button.click();
}
try {
  const {exercises,documents,alignmentGraph} = await import('/word-card/alignment-packs/index.mjs');
  const {presentExercise,simulatorReplay} = await import('/word-card/aligned-simulator-ui.mjs');
  const {listeningControl,recordingControl} = await import('/word-card/simulator-media.mjs');
  const {makePin} = await import('/word-card/alignment.mjs');
  function open(exercise) {
    const ref = alignmentGraph.relationsFor(exercise.targetIds[0]).find(r=>documents.some(d=>d.id===r.docId && d.lang===exercise.sourceLanguage));
    const doc = documents.find(d=>d.id===ref.docId && d.edition===ref.edition);
    const piece = doc.relations.find(r=>r.id===ref.relationId).pieces.find(p=>p.role==='meaning' && doc.lines.find(l=>l.id===p.line)?.kind==='source');
    const anchor = makePin(doc,piece.line,piece.start);
    const learnerId = 'synthetic/media-browser/'+crypto.randomUUID();
    const attempt = presentExercise(host,{exercise,learnerId,anchor,synthetic:true});
    return {...attempt,events:simulatorReplay(learnerId).read};
  }
  const listen = exercises.find(e=>e.audio && e.sourceLanguage==='fr');
  const speaking = exercises.find(e=>e.format==='recording' && e.sourceLanguage==='fr');
  check(listen && speaking,'real authored listening and speaking items loaded from the French pack');
  const first = open(listen);
  const choice = () => [...host.querySelectorAll('.choice')].find(b=>b.textContent===listen.answer.accepted[0]);
  choice().click();
  check(!first.events().some(e=>e.kind==='answer') && !host.textContent.includes(listen.audio.transcript),
    'before playback the prompt conceals the transcript and the answer is disabled');
  await until(()=>!host.querySelector('.play-stimulus').disabled);
  click('Play audio');
  await until(()=>first.events().some(e=>e.kind==='playback'));
  const playback = first.events().find(e=>e.kind==='playback');
  check(playback.shown.assetId===listen.audio.id && playback.shown.playedMs>=.95*listen.audio.durationMs,
    'the browser decoded and played the authored audio through its end');
  choice().click();
  check(first.events().find(e=>e.kind==='answer')?.independent,'unaided first listening response supports an independent observation');
  report.listening = playback.shown;
  first.close();
  const hinted = open(listen);
  click('Show transcript as a hint');
  check(host.textContent.includes(listen.audio.transcript) && hinted.events().some(e=>e.kind==='hint'),
    'explicit transcript disclosure logs its timing and text');
  await until(()=>!host.querySelector('.play-stimulus').disabled);
  click('Play audio');
  await until(()=>hinted.events().some(e=>e.kind==='playback'));
  choice().click();
  check(hinted.events().find(e=>e.kind==='answer')?.independent===false,'transcript-assisted answer stays assisted');
  hinted.close();
  host.replaceChildren();
  const mismatch = listeningControl(host,{...listen.audio,sha256:'0'.repeat(64)},{});
  await until(()=>host.textContent.includes('The recording differs from this edition.'));
  check(!host.querySelector('audio').hasAttribute('src') && host.querySelector('.play-stimulus').textContent==='Retry audio',
    'a same-duration recording with a mismatched SHA-256 cannot play or support evidence');
  mismatch.dispose();

  const media = navigator.mediaDevices, capture = media.getUserMedia.bind(media);
  let stream;
  media.getUserMedia = async options => (stream = await capture(options));
  const spoken = open(speaking);
  click('Record my answer');
  await until(()=>host.textContent.includes('Recording · up to'));
  await sleep(950);
  click('Stop recording');
  const preview = host.querySelector('audio');
  await until(()=>!preview.hidden);
  check(stream.getAudioTracks().length && stream.getTracks().every(t=>t.readyState==='ended'),'stopping releases every browser capture track');
  await preview.play();
  await until(()=>preview.ended);
  const bytes = await (await fetch(preview.src)).arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  click('Use this recording');
  await until(()=>spoken.events().some(e=>e.kind==='answer'));
  const answer = spoken.events().find(e=>e.kind==='answer');
  const recording = answer.shown.recording;
  check(recording.bytes===bytes.byteLength && bytes.byteLength>200 && recording.durationMs>=900 &&
    answer.response==='sha256:'+digest && recording.sha256===digest,'native MediaRecorder output played to completion and the submitted digest matches the encoded bytes');
  check(answer.grade==='pending_review' && !answer.independent && spoken.events().every(e=>e.synthetic),
    'submitting the recording leaves speaking evidence pending and the synthetic stream isolated');
  report.recording = recording;
  spoken.close();

  let resolvePermission;
  stream = await capture({audio:true});
  media.getUserMedia = () => new Promise(resolve=>{resolvePermission=resolve;});
  const dismissed = recordingControl(host,()=>{});
  click('Record my answer');
  dismissed.dispose();
  resolvePermission(stream);
  await until(()=>stream.getTracks().every(t=>t.readyState==='ended'));
  check(true,'permission resolving after dismissal releases every late track');
  host.replaceChildren();
  media.getUserMedia = () => Promise.reject(new DOMException('Denied','NotAllowedError'));
  const denied = recordingControl(host,()=>{});
  click('Record my answer');
  await until(()=>host.textContent.includes('access was declined'));
  check(!host.querySelector('button').disabled,'declined permission allows a retry');
  denied.dispose();
  report.passed = true;
} catch (error) {
  report.error = String(error);
  report.stack = error.stack;
}
document.querySelector('#report').textContent = JSON.stringify(report,null,2);
await fetch('/__result',{method:'POST',body:JSON.stringify(report)});
