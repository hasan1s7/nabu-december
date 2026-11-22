/** Compare exact linguistic outputs against the delivered implementation. */
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {analyzeSourceText,scriptOf} from '../public/lexa-core.js';
import {LANGUAGES} from '../public/nabu-core.js';
import {samples} from '../tests/lexa-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),baseline='83461347374002d1c35f110f5c3be8e5cc759667';
const output=process.argv[2];if(!output)throw Error('Supply a new evidence JSON path.');
const original=execFileSync('git',['show',baseline+':public/lexa-core.js'],{cwd:root,encoding:'utf8'});
const rewritten=original.replace(/from '(\.\/[^']+)'/g,(_,path)=>"from '"+new URL(path,pathToFileURL(join(root,'public/lexa-core.js'))).href+"'");
const directory=mkdtempSync(join(tmpdir(),'nabu-segments-'));
try{
 const path=join(directory,'baseline.mjs');writeFileSync(path,rewritten);const prior=await import(pathToFileURL(path));
 const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
 const cases=[];
 for(const [code] of LANGUAGES){
  const text=Array(90).fill(samples[code]).join('\r\n'),script=scriptOf(code,text);
  assert.deepEqual(analyzeSourceText(text,script,code),prior.analyzeSourceText(text,script,code));
  const measure=fn=>{const result=[];for(let i=0;i<9;i++){const at=performance.now();fn(text,script,code);result.push(performance.now()-at);}return median(result);};
  const before=measure(prior.analyzeSourceText),after=measure(analyzeSourceText);
  cases.push({language:code,utf16Units:text.length,lines:text.split(/\r\n|\r|\n/).length,baselineMedianMs:before,currentMedianMs:after,speedup:before/after,exactOutputsEqual:true});
 }
 writeFileSync(output,JSON.stringify({baseline,baselineSourceSHA256:createHash('sha256').update(original).digest('hex'),currentSourceSHA256:createHash('sha256').update(readFileSync(join(root,'public/lexa-core.js'))).digest('hex'),node:process.version,iterations:9,statistic:'median',cases,boundary:'Local CPU benchmark. Locale rules and exact outputs are compared; no learner outcome or hosted latency claim.'},null,2)+'\n');
 console.log(JSON.stringify({languages:cases.length,exactOutputsEqual:true,medianSpeedup:median(cases.map(c=>c.speedup))}));
}finally{rmSync(directory,{recursive:true,force:true});}
