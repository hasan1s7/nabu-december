// Exercise the isolated adapter against the actual Council reader's validator.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const reader = resolve(process.argv[2] || resolve(here, '../..'));
const {checkStructure, structureMarkup} = await import(pathToFileURL(resolve(reader, 'public/lexa-structure-view.js')));
const {LANGUAGES} = await import(pathToFileURL(resolve(reader, 'public/nabu-core.js')));
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const cases = `
from lexa_adapter import as_lexa_structure
from analyzer import utf16
import json, sys
sources=['فسيكتبونها','كتب','وبمدرستهم','فرسمتلكياهن','كان','🌿 فاستسلمتُ']
rows=[]
for source in sources:
    word=source.split()[-1]
    end=utf16(source)
    start=end-utf16(word)
    doc={'text':source,'language':'ar'}
    profile='levantine' if 'ياهن' in word else 'msa'
    view=as_lexa_structure(doc,start,end,profile)
    for choice in [None,*range(view['morphology']['candidateCount'])]:
        rows.append([doc,as_lexa_structure(doc,start,end,profile,choice)])
for language in json.load(sys.stdin):
    if language!='ar':
        assert as_lexa_structure({'text':'كتب','language':language},0,3) is None
print(json.dumps(rows))
`;
const response = spawnSync(python, ['-c', cases], {
  cwd: here, input: JSON.stringify(LANGUAGES.map(([code])=>code)), encoding: 'utf8'
});
assert.equal(response.status, 0, response.stderr);
const examples = JSON.parse(response.stdout);
for (const [doc, value] of examples) {
  doc._nabu = {documentId:'fixture', revision:2, sourceHash:'fixture',
    sourceRef:{contentId:'fixture',version:2,language:'ar'}};
  value.binding = doc._nabu;
  assert.equal(checkStructure(value, doc, value.selection), value);
  assert.ok(structureMarkup(value).includes('nabu-structure'));
  assert.throws(()=>checkStructure({...value,binding:{...value.binding,revision:1}}, doc, value.selection));
}
console.log(examples.length+' projections passed the existing Lexa validator and renderer. Checked '+LANGUAGES.length+' language-registry entries.');
