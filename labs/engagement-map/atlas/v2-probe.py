"""Reproduce the Nabu V2 grammar probe. Python 3.12, NumPy, scikit-learn 1.8,
onnxruntime 1.23.2, tokenizers 0.22.1; run: python v2-probe.py
Fetches pinned public data to a local cache. CPU only; no fine-tuning."""
import argparse, base64, hashlib, json, os, time, urllib.request
from collections import Counter
from pathlib import Path
import numpy as np
import onnxruntime as ort
from sklearn.linear_model import LogisticRegression
from sklearn.decomposition import PCA
from sklearn.metrics import balanced_accuracy_score
from sklearn.feature_extraction.text import TfidfVectorizer
from tokenizers import Tokenizer

HF='https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3/'
GH='https://raw.githubusercontent.com/hasan1s7/nabu-december-pages/8227d9ea7cc5efb195f10fb03af1bbb22d1b8000/engagement-map/'
UD='https://raw.githubusercontent.com/UniversalDependencies/UD_Russian-PUD/r2.16/ru_pud-ud-test.conllu'

def stable(s): return int.from_bytes(hashlib.sha256(s.encode()).digest()[:8],'big')
def corpus(path):
    rows=[]
    for block in path.read_text().strip().split('\n\n'):
        tokens=[]
        for line in block.splitlines():
            if line.startswith('# newdoc id = '): doc=line.split(' = ')[1]
            if line.startswith('# sent_id = '): sid=line.split(' = ')[1]
            if line[:1].isdigit() and line.split('\t')[0].isdigit(): tokens.append(line.split('\t'))
        if not tokens: continue
        sentence=' '.join(t[1] for t in tokens)
        start=0
        for idx,t in enumerate(tokens):
            end=start+len(t[1]); feats=t[5].split('|')
            if t[3]=='NOUN' and any(v in feats for v in ['Number=Sing','Number=Plur']):
                rows.append(dict(doc=doc,sid=sid,s=sentence,a=start,b=end,word=t[1].lower(),lemma=t[2].lower(),
                                 y=int('Number=Plur' in feats),sort=stable(sid+'/'+str(idx))))
            start=end+1
    return rows

def split(rows, test):
    pool=[r for r in rows if (stable('doc'+r['doc'])%3==0)==test
          and (stable('lemma'+r['lemma'])%3==0)==test]
    used=set(); keep=[]; counts=Counter()
    limit=48 if test else 96
    for r in sorted(pool,key=lambda r:r['sort']):
        if r['sid'] not in used and counts[r['y']]<limit:
            keep.append(r); counts[r['y']]+=1; used.add(r['sid'])
    return keep

def pairset(language):
    if language=='es':
        rows=[]
        for word in 'lunes martes miércoles jueves viernes paraguas análisis tórax bíceps tríceps virus campus crisis tesis síntesis hipótesis'.split():
            article='una' if word in ('crisis','tesis','síntesis','hipótesis') else 'un'
            for y,prefix in enumerate(['Hay '+article+' ', 'Hay dos ']):
                rows.append(dict(s=prefix+word+'.',a=len(prefix),b=len(prefix)+len(word),word=word,y=y,doc=word,lemma=word))
        return rows
    words='книги машины школы комнаты газеты карты лампы ручки чашки ложки вилки сумки рубашки куртки тарелки бутылки'.split()
    # Every held-out form occurs in exactly the same spelling under both labels.
    rows=[]
    for w,stem in zip(words,'книга машина школа комната газета карта лампа ручка чашка ложка вилка сумка рубашка куртка тарелка бутылка'.split()):
        for y,(prefix,suffix) in enumerate([('Здесь нет ','.'),('Это новые ','.')]):
            sentence=prefix+w+suffix
            rows.append(dict(s=sentence,a=len(prefix),b=len(prefix)+len(w),word=w,y=y,doc=w,lemma=stem))
    return rows

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--cache',type=Path,default=Path('.nabu-probe-cache'))
    parser.add_argument('--language',choices=['ru','es'],default='ru'); args=parser.parse_args(); cache=args.cache;cache.mkdir(exist_ok=True)
    assets={'v2e5.onnx':(HF+'onnx/model_qint8_avx512_vnni.onnx','dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88'),
            'v2e5-tok.json':(HF+'tokenizer.json','0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'),
            'ru_pud.conllu':(UD,'a37e076d24f0c3cfd5d48a11bbfec36026da5dc46180b7a12dc991dc372de1ea'),
            'v2probe-0.json':(GH+'embedding-data.json',None)}
    datafile='ru_pud.conllu' if args.language=='ru' else 'es_pud.conllu'
    if args.language=='es':
        del assets['ru_pud.conllu']
        assets[datafile]=(UD.replace('Russian','Spanish').replace('/ru_pud-','/es_pud-'),'4c143cbf4ea9debebc94659a1fcee516e0de2ceba342ac943df3582f333f56de')
    for name,(url,digest) in assets.items():
        p=cache/name
        if not p.exists(): urllib.request.urlretrieve(url,p)
        if digest and hashlib.sha256(p.read_bytes()).hexdigest()!=digest: raise ValueError(name)
    d=json.loads((cache/'v2probe-0.json').read_text()); n=d['nodes']; L=len(d['languages'])
    coords=np.frombuffer(base64.b64decode(d['coords']),dtype='<i2').reshape(n,3).astype(float)
    predictions=[]
    for i in range(n):
        distance=((coords-coords[i])**2).sum(1); distance[i%L::L]=np.inf
        predictions.append(np.argmin(distance)//L==i//L)
    rows=corpus(cache/datafile);train,test=split(rows,False),split(rows,True)
    assert not ({r['doc'] for r in train}&{r['doc'] for r in test})
    assert not ({r['lemma'] for r in train}&{r['lemma'] for r in test})
    pairs=pairset(args.language)
    # Exclude challenge words present as lemmas or exact surface forms during training.
    seen={r['lemma'] for r in train}|{r['word'] for r in train}
    pairs=[r for r in pairs if r['word'] not in seen and r['lemma'] not in seen]
    opt=ort.SessionOptions();opt.intra_op_num_threads=2;opt.inter_op_num_threads=1
    model=ort.InferenceSession(str(cache/'v2e5.onnx'),sess_options=opt,providers=['CPUExecutionProvider'])
    tok=Tokenizer.from_file(str(cache/'v2e5-tok.json')); tok.enable_padding(pad_id=1,pad_token='<pad>')
    allrows=train+test+pairs
    def encode(canonical):
        vec=[]
        for offset in range(0,len(allrows),8):
            batch=allrows[offset:offset+8]; strings=[r['word'] if canonical else r['s'] for r in batch]
            encoded=tok.encode_batch(strings)
            inputs={k:np.array([getattr(z,a) for z in encoded],np.int64) for k,a in
                    [('input_ids','ids'),('attention_mask','attention_mask'),('token_type_ids','type_ids')]}
            vals=model.run(None,inputs)[0]
            for r,t,v in zip(batch,encoded,vals):
                a,b=(0,len(r['word'])) if canonical else (r['a'],r['b'])
                mask=[j for j,(x,y) in enumerate(t.offsets) if y>a and x<b and y>x]
                assert mask
                h=v[mask].mean(0);vec.append(h/(np.linalg.norm(h)+1e-12))
        return np.array(vec)
    start=time.perf_counter(); xc=encode(False);xf=encode(True)
    ntr,nte=len(train),len(test); y=np.array([r['y'] for r in allrows]);answer={}
    def score(name,x,yy=None):
        model=LogisticRegression(C=10,max_iter=1000,random_state=4)
        model.fit(x[:ntr],y[:ntr] if yy is None else yy)
        yp=model.predict(x[ntr:]);stop=nte
        answer[name]=[round(balanced_accuracy_score(y[ntr:ntr+stop],yp[:stop]),4),
                      round(balanced_accuracy_score(y[ntr+stop:],yp[stop:]),4)]
    bow=TfidfVectorizer(analyzer='char',ngram_range=(1,4)); bow.fit([r['word'] for r in train])
    score('spelling',bow.transform([r['word'] for r in allrows]));score('isolated',xf);score('context',xc)
    for k in (3,16,64):
        pca=PCA(k,svd_solver='full').fit(xc[:ntr]);score('pca'+str(k),pca.transform(xc))
    score('shuffle',xc,np.random.default_rng(41).permutation(y[:ntr]))
    print(json.dumps(dict(ntrain=ntr,ntest=nte,npairs=len(pairs),test_noun_types=len({r['lemma'] for r in test}),
        test_docs=len({r['doc'] for r in test}),test_plural=int(y[ntr:ntr+nte].sum()),seconds=round(time.perf_counter()-start,1),
        pca3_hits=int(sum(predictions)),pca3_top1=np.mean(predictions),full_top1=d['metrics']['top1'],
        overlapping_challenge_surface_with_training=sorted(seen&{r['word'] for r in pairs}),scores=answer),indent=2))
if __name__=='__main__': main()
