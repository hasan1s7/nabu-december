#!/usr/bin/env node
/** Single bounded JSON request on stdin; one JSON result on stdout. No I/O,
 * network access, eval, command execution, or client-supplied module paths. */
import { runCircuitOperation } from '../public/nabu-circuit-core.js';
import { runResearchOperation } from '../public/nabu-research-core.js';
const MAX_BYTES=2*1024*1024;
let size=0,chunks=[];
try {
  for await(const chunk of process.stdin){
    size+=chunk.length;
    if(size>MAX_BYTES) throw Error('input-limit');
    chunks.push(chunk);
  }
  let input;
  try {input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch {throw Error('Invalid JSON request.');}
  const result=input?.op==='research'?runResearchOperation(input):runCircuitOperation(input);
  process.stdout.write(JSON.stringify(result)+'\n');
} catch(error){
  // Error strings contain contract labels only, never a stack or rejected body.
  process.stdout.write(JSON.stringify({error:'invalid-circuit-request',detail:error.message==='input-limit'?'Circuit request exceeds the byte limit.':error.message})+'\n');
  process.exitCode=2;
}
