"""Reproduce with Python 3 and the Harvard Dataverse file 3091087, DOI 10.7910/DVN/N8XJME."""
import bisect, collections, csv, gzip, hashlib, itertools, json, math, random, statistics, sys

def run(path):
    digest = hashlib.md5()
    with open(path, 'rb') as raw:
        for block in iter(lambda: raw.read(1048576), b''):
            digest.update(block)
    assert digest.hexdigest() == '0a1cae5eb7ad4b0bd9c0de91d74fcced', 'Dataset checksum mismatch'
    train = [collections.defaultdict(lambda:[0,0]) for _ in range(2)]
    train_users=set()
    test=collections.defaultdict(list)
    split={}
    langs=collections.Counter()
    with gzip.open(path,'rt') as f:
        for r in itertools.islice(csv.DictReader(f), 1000000):
            user=r['user_id']
            if user not in split:
                split[user]=int.from_bytes(hashlib.sha256(user.encode()).digest()[:4],'big')%5==0
            seen=int(r['history_seen'])
            hist=int(r['history_correct'])
            success=int(r['session_correct'])
            count=int(r['session_seen'])
            if not count: continue
            lang=r['learning_language']
            langs[lang]+=1
            k=(lang, bisect.bisect([3600,86400,3*86400,7*86400,30*86400],int(r['delta'])), bisect.bisect([1,3,8,20],seen))
            kh=(k, min(4,int(5*(hist+1)/(seen+2))))
            if split[user]:
                test[user].append((k,kh,success,count))
            else:
                train_users.add(user)
                for table,key in zip(train,(k,kh)):
                    a=table[key];a[0]+=success;a[1]+=count
    hits=sum(v[0] for v in train[0].values()); total=sum(v[1] for v in train[0].values())
    prior=hits/total
    metrics=[[],[]]
    tally=0
    for rows in test.values():
        s=[0.,0.];n=0
        for k,kh,y,m in rows:
            a,b=train[0].get(k,(0,0));p=(a+20*prior)/(b+20)
            c,d=train[1].get(kh,(0,0));q=(c+20*p)/(d+20)
            for i,v in enumerate((p,q)):s[i]+=y*(1-v)**2+(m-y)*v*v
            n+=m
        for i in range(2):metrics[i].append(s[i]/n)
        tally+=n
    diff=[a-b for a,b in zip(*metrics)]
    rng=random.Random(47); boot=sorted(statistics.mean(rng.choices(diff,k=len(diff))) for _ in range(600))
    return dict(rows=sum(langs.values()),trainLearners=len(train_users),testLearners=len(test),testResponses=tally,languages=dict(langs),brier=[statistics.mean(x) for x in metrics],gain=statistics.mean(diff),pairedLearnerBootstrap95=[boot[15],boot[584]])
if __name__=='__main__':print(json.dumps(run(sys.argv[1]),indent=2))
