// Export pinned Pilot nodes using Patrick's actual model and occurrence contracts.
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createSource,createOccurrence,prototypeNodeId,CONTRACT_VERSION} from './view-contracts.mjs';
import {LANGUAGES} from '../../../public/nabu-core.js';

const file=new URL('../pilot/chinese-pilot.html',import.meta.url);
const html=await readFile(file,'utf8'), pack=createHash('sha256').update(html).digest('hex');
assert.equal(pack,'9f3d4858743b70874c1e794ee598dee6b4690d61d8c053bd36f4843dbf7580ff');
const input=html.match(/<script>([\s\S]+?)<\/script>/)[1].split('/* ============================== GRAPH')[0];
const data=vm.runInNewContext(input+`
  const model=buildModel(), sentence=SENTBY.s4;
  ({sentence, words:sentence.terms.map(w=>model.byId.get(w)),
    memberships:sentence.terms.map(w=>model.sentOf.get(w)),
    roots:['面条','见面'].map(w=>model.m.get(w).units.find(u=>u.l.u==='面'))});
`);
assert.ok(data.memberships.every(ids=>ids.includes('s4')));
const targets={},occurrences={},sources={};
async function target(key,kind,legacyId,form,meaning){
  const nodeId=await prototypeNodeId({artifactSha256:pack,language:'zh-CN',kind,legacyId});
  targets[key]={nodeId,senseId:legacyId+'|'+meaning,kind,form,meaning,language:'zh-CN',outputLanguage:'en'};
}
for(const w of data.words)await target(w.id,'term',w.id,w.hz,w.en);
for(const root of data.roots)await target(root.rid,'root',root.rid,root.l.u,root.l.sense);
async function source(id,text,ranges,provenance){
  const src=await createSource({sourceId:id,language:'zh-CN',text},LANGUAGES.map(l=>l[0]));
  sources[id]={...src,sourceHash:createHash('sha256').update(text).digest('hex'),provenance};
  for(const [key,start,end] of ranges){
    const occ=await createOccurrence(src,[{start,end}]);
    assert.equal(occ.ranges[0].text,targets[key].form);
    occurrences[id+'|'+key]={...occ,target:targets[key]};
  }
}
await source('s4',data.sentence.zh,[['谢谢',0,2],['老师',2,4]],'Patrick · Chinese Pilot 0.8 / SENT.s4');
await source('new-help','谢谢你的帮助。',[['谢谢',0,2]],'Local authored fresh check v1');
await source('seed-teacher','她是老师。',[['老师',2,4]],'Synthetic baseline item v1');
await source('seed-thanks','谢谢大家。',[['谢谢',0,2]],'Synthetic baseline item v1');
await source('noodle','面条',[['面·noodle',0,1]],'Pilot 0.8 term 面条 / labelled root');
await source('noodle-training','面条很好吃。',[['面·noodle',0,1]],'Synthetic root training context v1');
await source('noodle-check','我爱吃面条。',[['面·noodle',3,4]],'Synthetic root-in-word check v1');
await source('face','见面',[['面·face',1,2]],'Pilot 0.8 term 见面 / labelled root');
const result={schemaVersion:1,contract:CONTRACT_VERSION,pack,direction:'zh-CN→en',bridge:'s4',
  indexedTerms:[...data.sentence.terms],targets,sources,occurrences};
const out=JSON.stringify(result,null,2)+'\n', destination=new URL('../fixture.json',import.meta.url);
if(process.argv.includes('--check'))assert.equal(out,await readFile(destination,'utf8'));
else await writeFile(destination,out);
console.log('Pilot pack, 4 typed nodes and 9 occurrence bindings verified.');
