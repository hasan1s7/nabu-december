/** Diagnostic measurements, not a browser/mobile performance acceptance gate.
 * Run from the repository root with a NEW output path:
 * node docs/lexa-integration/measure-performance.mjs docs/lexa-integration/performance.json
 * Full regression work may be running concurrently; timings are environment-specific.
 */
import {performance} from 'node:perf_hooks';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {platform,arch,release} from 'node:os';
import {analyzeSourceText,scriptOf,languages} from '../../public/lexa-core.js';
import {backend,document,page,samples} from '../../tests/lexa-fixture.mjs';
const target=process.argv[2];if(!target)throw Error('Provide a new output JSON path.');
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const fingerprint=()=>JSON.parse(execFileSync(process.env.NABU_PYTHON||'python',['-c','import json; from tools.release_verify import source_manifest; print(json.dumps(source_manifest()))'],{encoding:'utf8'})).sha256;
const before=fingerprint(),rows=[];
for(const {code,name} of languages){
  const text=samples[code].repeat(Math.ceil(20000/samples[code].length)).slice(0,20000),parse=[];
  let analysis;
  for(let i=0;i<5;i++){const start=performance.now();analysis=analyzeSourceText(text,scriptOf(name,text),name);parse.push(performance.now()-start);}
  const row={code,sourceUtf16Units:text.length,wordOccurrences:analysis.total,parseIterations:parse.length,parseMilliseconds:parse,parseMedianMilliseconds:median(parse)};
  if(['fr','ar','zh-CN'].includes(code)){
    const api=backend([document(code,0,{text})],{available:false}),start=performance.now();
    const ui=await page(api);row.jsdomInitialRenderMilliseconds=performance.now()-start;
    try{
      const tokens=[...ui.w.document.querySelectorAll('#sheet .t')],clicks=[];
      for(let i=0;i<20;i++){
        const el=tokens[Math.floor((tokens.length-1)*i/19)],began=performance.now();el.click();clicks.push(performance.now()-began);
        const selection=ui.w.NabuLexa.selection();if(!selection||selection.end<=selection.start)throw Error('Selection failed at declared source limit.');
      }
      await ui.w.NabuLexa.flush();
      row.jsdomSelectionIterations=clicks.length;row.jsdomSelectionMilliseconds=clicks;row.jsdomSelectionMedianMilliseconds=median(clicks);
      row.jsdomErrors=ui.errors.map(e=>String(e));if(row.jsdomErrors.length)throw Error('DOM error at declared source limit.');
    }finally{ui.close();}
  }
  rows.push(row);
}
const receipt={schemaVersion:1,generatedAt:new Date().toISOString(),sourceHeadAtRun:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceManifestSha256:before,sourceUnchangedDuringRun:before===fingerprint(),measurementScriptSha256:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),environment:{node:process.version,platform:platform(),arch:arch(),kernel:release(),concurrentVerificationLoad:true},synthetic:true,providerNetworkCalls:0,browserPerformanceVerified:false,physicalDeviceVerified:false,comparisonOrImprovementClaim:false,interpretation:'Diagnostic CPU timings for the exact source limit in Node and JSDOM; no layout, painting, network latency, assistive-technology or real-device measurement. No performance target is asserted.',rows};
writeFileSync(target,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({languages:rows.length,jsdomLanguages:rows.filter(r=>r.jsdomInitialRenderMilliseconds!==undefined).map(r=>r.code),sourceUnchangedDuringRun:receipt.sourceUnchangedDuringRun,output:target}));
