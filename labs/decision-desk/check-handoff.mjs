#!/usr/bin/env node
// Usage: node check-handoff.mjs < example-handoff.json
import {assess,reviewDelta} from './core.mjs';
const SAFE_KEY=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const scalar=x=>x===null||typeof x==='string'&&x.length<=240||Number.isFinite(x)||typeof x==='boolean';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function fields(x){return plain(x)&&Object.keys(x).length>=1&&Object.keys(x).length<=32&&Object.entries(x).every(([k,v])=>SAFE_KEY.test(k)&&!['constructor','prototype','__proto__'].includes(k)&&scalar(v));}
function reference(x){return plain(x)&&typeof x.sourceId==='string'&&x.sourceId.trim().length>0&&x.sourceId.length<=120&&(Number.isSafeInteger(x.version)&&x.version>0||typeof x.version==='string'&&x.version.length>0&&x.version.length<=64);}
function source(x){if(!reference(x)||!fields(x.expected))throw Error('A source requires sourceId, version and bounded expected fields. A null field means the source is unresolved.');}
function receipt(x){if(x===null)return;if(!reference(x)||!['answer','ask','save','skip'].includes(x.kind))throw Error('Invalid receipt.');if(x.kind==='answer'&&!fields(x.fields))throw Error('An answer requires explicit fields.');if(x.assisted!==undefined&&typeof x.assisted!=='boolean')throw Error('assisted must be boolean.');}
try{
 const chunks=[];let length=0;
 for await(const chunk of process.stdin){length+=chunk.length;if(length>65536)throw Error('Maximum input is 64 KiB.');chunks.push(chunk);}
 const wire=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 const request=wire.schema==='nabu.handoff/v1'?wire.machineCheck:wire;
 if(wire.schema==='nabu.handoff/v1'&&(wire.caseId!==request?.current?.sourceId||wire.sourceRevision!==request?.current?.version))throw Error('Export and current source disagree.');
 if(request.schema!=='nabu.handoff-check/v1')throw Error('Unknown request schema.');
 source(request.current);receipt(request.receipt);
 const output={schema:'nabu.handoff-result/v1',sourceId:request.current.sourceId,version:request.current.version,judgment:assess(request.current,request.receipt),authorizationGranted:false};
 if(request.previous){source(request.previous);output.nextReview=reviewDelta(request.previous,request.current,request.receipt);}
 console.log(JSON.stringify(output,null,2));
}catch(e){console.error(e.message);process.exitCode=2;}
