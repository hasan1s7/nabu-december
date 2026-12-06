import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const {createCircuitClient} = await import(pathToFileURL(resolve(process.argv[2], 'public/nabu-circuit-client.js')));
const emit = value => process.stdout.write(JSON.stringify(value) + '\n');
let finish, aborted;
const transport = request => {
  aborted = request.signal;
  emit({path:request.path, body:request.body});
  return new Promise(resolve => { finish = resolve; });
};
const input = createInterface({input:process.stdin})[Symbol.asyncIterator]();
const {value:first} = await input.next();
const {actor, contentId} = JSON.parse(first);
const client = createCircuitClient({getActor:() => actor, transport});
let visible = 'original';
const pending = client.snapshot({language:'en',contentId}).then(
  () => { visible = 'stale'; return 'fulfilled'; },
  error => error.code
);
const {value:second} = await input.next();
const {reply} = JSON.parse(second);
client.reset('history-cleared');
visible = 'empty';
assert.equal(aborted.aborted, true);
finish(reply);
const outcome = await pending;
assert.equal(outcome, 'CIRCUIT_STALE');
assert.equal(visible, 'empty');
emit({callbackApplied:false, outcome, aborted:aborted.aborted});
client.dispose();
