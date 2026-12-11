import json, hashlib, base64, argparse
from pathlib import Path
import numpy as np
from sklearn.decomposition import PCA
parser=argparse.ArgumentParser(description='Build Nabu PCA and exact cross-language cosine audit from source catalog vectors')
parser.add_argument('--source',type=Path,required=True,help='Directory containing catalog manifest, metadata and binary vectors')
parser.add_argument('--out',type=Path,required=True)
args=parser.parse_args(); P=args.source
meta=json.loads((P/'catalog-metadata.json').read_text())
manifest=json.loads((P/'catalog-manifest.json').read_text())
raw=(P/'catalog-vectors.f32.bin').read_bytes()
assert hashlib.sha256(raw).hexdigest()==manifest['assets']['catalog-vectors.f32.bin']['sha256']
assert hashlib.sha256((P/'catalog-metadata.json').read_bytes()).hexdigest()==manifest['assets']['catalog-metadata.json']['sha256']
X=np.frombuffer(raw,dtype='<f4').reshape(manifest['nodes'],manifest['dimension'])
n,d=X.shape; L=len(meta['languages']); C=len(meta['concepts'])
assert n==L*C and np.allclose(np.linalg.norm(X,axis=1),1)
pca=PCA(n_components=3,svd_solver='full').fit(X); z=pca.transform(X)
# Isotropic scale preserves relative projected distances. Quantized to 16 bits for transport.
scale=float(np.max(np.abs(z)))/32760
coords=np.rint(z/scale).astype('<i2')
sim=X@X.T
idx=np.arange(n);lang=idx%L;concept=idx//L
# Cross-language candidate retrieval; no same-language nodes in ranking.
cross=sim.copy();cross[lang[:,None]==lang[None,:]]=-np.inf
top=np.argsort(-cross,axis=1,kind='stable')[:,:3].astype('<u2')
scores=np.take_along_axis(sim,top,axis=1)
# All 12x12 same-concept cosine values, triangular excluding diagonal.
pairs=np.triu_indices(L,1)
within=np.stack([sim[c*L+pairs[0],c*L+pairs[1]] for c in range(C)])
same_rank=[]
for i in range(n):
 targets=(concept==concept[i])&(lang!=lang[i]); same_rank.append(1+int(np.sum(cross[i]>np.max(cross[i,targets]))))
same_rank=np.array(same_rank,dtype='<u2')
correct=(top[:,0]//L==concept);hit3=np.any(top//L==concept[:,None],axis=1)
rng=np.random.default_rng(19); a=rng.integers(n,size=50000);b=rng.integers(n,size=50000)
mask=(concept[a]!=concept[b])&(lang[a]!=lang[b])
random_cos=sim[a[mask],b[mask]]
def stats(a):return [round(float(np.mean(a)),4),round(float(np.quantile(a,.1)),4),round(float(np.quantile(a,.9)),4)]
# Compare PCA distance projection to full vector cosine on independent pair sample
corr=float(np.corrcoef(np.linalg.norm(z[a[mask]]-z[b[mask]],axis=1),1-random_cos)[0,1])
# Genuine ambiguity: duplicate normalized form within a language but different catalog IDs
duplicates=[]
for l,lg in enumerate(meta['languages']):
 lookup={}
 for c,row in enumerate(meta['concepts']):lookup.setdefault(row['terms'][lg['code']].casefold(),[]).append(c)
 for form,cs in lookup.items():
  if len(cs)>1:duplicates.append({'language':lg['code'],'form':form,'concepts':[meta['concepts'][c]['id'] for c in cs],'cos':round(float(sim[cs[0]*L+l,cs[1]*L+l]),5)})
def pack(x,dtype):return base64.b64encode(np.asarray(x,dtype=dtype).tobytes()).decode()
def qcos(x):return np.rint((np.clip(x,-1,1)+1)*32767.5).astype('<u2')
# ids and labels separately; original source identities are retained.
result={'schema':1,'catalogId':manifest['catalogId'],'model':manifest['modelId'],'sourceSha256':manifest['assets']['catalog-vectors.f32.bin']['sha256'],'sourceMetadataSha256':manifest['assets']['catalog-metadata.json']['sha256'],'nodes':n,'dimensions':d,'languages':meta['languages'],'concepts':[c['id'] for c in meta['concepts']], 'scale':scale,'pcaVariance':pca.explained_variance_ratio_.tolist(),'coords':pack(coords,'<i2'),'top':pack(top,'<u2'),'scores':pack(qcos(scores),'<u2'),'within':pack(qcos(within),'<u2'),'ranks':pack(same_rank,'<u2'),'metrics':{'top1':float(correct.mean()),'top3':float(hit3.mean()),'medianRank':float(np.median(same_rank)),'sameConcept':stats(within),'unrelated':stats(random_cos),'projectionCorrelation':corr,'byLanguage':[{'language':lg['code'],'top1':float(correct[l::L].mean()),'top3':float(hit3[l::L].mean()),'medianRank':float(np.median(same_rank[l::L]))}for l,lg in enumerate(meta['languages'])],'duplicateExamples':duplicates[:12],'duplicates':len(duplicates)},'notes':'Canonical-label-only, quantized multilingual-e5-small encoder. Exact full-dimensional cosine before transport quantization; scores decoded within 0.000016. PCA is descriptive, not proof of grammar or learning. Same-concept labels are authored, not independent ground truth.'}
out=args.out;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')))
print(json.dumps({k:v for k,v in result.items() if k in ['nodes','dimensions','pcaVariance','metrics']},ensure_ascii=False,indent=2));print(out.stat().st_size)
