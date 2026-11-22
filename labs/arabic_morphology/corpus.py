"""Rebuild the optional nominal inventory or measure a document-disjoint holdout."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import time
import statistics
from pathlib import Path
import unicodedata

from lexicon import TEMPLATES, bare, clusters, shape, verb_forms

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / "research/milestones31_40/data/arabic-pud/ar_pud-ud-test.conllu"
if not SOURCE.exists():
    SOURCE = HERE.parent / "Reproduction/ar_pud-ud-test.conllu"
PIN = "befc6dd18b5b8803644ae8208e2e5f52c0957a36437627c05110914ec42281a3"
INDEX = HERE / "data/lexicon.json"


def is_holdout(doc_id):
    return int.from_bytes(hashlib.sha256(doc_id.encode()).digest()[:4],"big") % 5 == 0


def rows(path):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != PIN:
        raise ValueError("Expected the pinned Arabic PUD file. See data/NOTICE.md.")
    doc = None
    for line in data.decode("utf-8").splitlines():
        if line.startswith("# newdoc id = "):
            doc = line.partition(" = ")[2]
        elif line and not line.startswith("#"):
            fields = line.split("\t")
            if fields[0].isdigit():
                if doc is None:
                    raise ValueError("Missing source document ID")
                yield doc, fields


def licensed_verb(lemma, lid):
    base, _, ivowels=lid.partition("-")
    word=bare(base)
    if not base or word!=bare(lemma):
        return
    base_marks=[shape(g)[1] for g in clusters(base)]
    annot=[shape(g)[1] for g in clusters(lemma)]
    for form,(template,*_) in TEMPLATES.items():
        mask=bare(template.replace("P","").replace("Q",""))
        if len(mask)!=len(word) or any(x not in "123" and x!=w for x,w in zip(mask,word)):
            continue
        root="".join(word[mask.index(i)] for i in "123")
        if len(set(root))!=3 or set(root)&set("ويىاأإآءؤئ"):
            continue
        if form in ("II","V") and "ّ" not in base_marks[mask.index("2")]|annot[mask.index("2")]:
            continue
        if form=="I":
            vowels=base_marks[1]&set("َُِ")
            if len(vowels)!=1 or not ivowels or set(ivowels)-set("َُِ"):
                continue
            pv=next(iter(vowels))
        else:
            if ivowels:
                continue
            pv="َ"
        for iv in (sorted(set(ivowels)) if form=="I" else ["ِ"]):
            perfect=verb_forms(form,root,pv,iv)[0]
            expected=[shape(g)[1] for g in clusters(perfect+"َ")]
            if all((a|b)<=v for a,b,v in zip(annot,base_marks,expected)):
                yield form,root,pv,iv


def lemma_id(f):
    return next((v[4:].split("_")[0] for v in f[9].split("|") if v.startswith("LId=")),"")


def direct_objects(training):
    # Token IDs restart for each sentence. Only a directly observed object or
    # passive licenses optional object/passive generation for that lemma.
    licensed=set()
    sentence=[]
    def record():
        heads={f[6] for f in sentence if f[7]=="obj"}
        for f in sentence:
            if f[3]=="VERB" and (f[0] in heads or "Voice=Pass" in f[5].split("|")):
                licensed.add((f[2],lemma_id(f)))
    for _,f in training:
        if f[0]=="1":
            record()
            sentence=[]
        sentence.append(f)
    record()
    return licensed


def derive(records):
    training=[(d,f) for d,f in records if not is_holdout(d)]
    transitive=direct_objects(training)
    vocabulary, observed, verb_paradigms, plural_stems = set(), set(), {}, set()
    for _,f in training:
        pos={"NOUN":"noun","ADJ":"adjective","VERB":"verb"}.get(f[3])
        if not pos:
            continue
        lemma=f[2]
        key=bare(lemma)
        if len(key)<2 or not all("ARABIC LETTER" in unicodedata.name(c,"") for c in key+bare(f[1])):
            continue
        observed.add((f[1],lemma,pos))
        if pos=="verb":
            lid=lemma_id(f)
            for spec in licensed_verb(lemma,lid):
                verb_paradigms[spec]=verb_paradigms.get(spec,False) or (lemma,lid) in transitive
        else:
            feats=set(f[5].split("|"))
            if "Number=Sing" in feats and bare(f[1]) in (key,"ال"+key):
                vocabulary.add((lemma,pos))
            if "Number=Plur" in feats:
                surface=f[1]
                if "Definite=Def" in feats and surface.startswith("ال") and not key.startswith("ال"):
                    surface=surface[2:]
                # -ūn/-īn and dual-looking spellings change under attachment.
                # No rule here licenses stripping the nūn from an unknown stem.
                if len(bare(surface))>=3 and not bare(surface).endswith(("ون","ين","ان","ا","ي")):
                    plural_stems.add((surface,lemma,pos))
    return {"nominals":sorted(vocabulary),"pluralStems":sorted(plural_stems),"observed":sorted(observed),
            "verbs":sorted([*spec,tr] for spec,tr in verb_paradigms.items())}


def evaluate(records):
    from analyzer import analyze_word
    seen, training, test = set(), set(), set()
    for doc,f in records:
        (test if is_holdout(doc) else training).add(doc)
        if not is_holdout(doc):
            seen.add(f[1])
    counts = defaultdict(Counter)
    for doc,f in records:
        if doc not in test or f[3] not in ("NOUN","ADJ","VERB"):
            continue
        if not all(unicodedata.category(c)[0] in "LM" and "ARABIC" in unicodedata.name(c,"") for c in f[1]):
            continue
        token = analyze_word(f[1])
        expected_pos = {"NOUN":"noun", "ADJ":"adjective", "VERB":"verb"}[f[3]]
        matches=[c for c in token["candidates"] if c["pos"]==expected_pos and bare(c["lemma"])==bare(f[2])]
        found=bool(matches)
        for group in ("all",f[3], "unseenSurface" if f[1] not in seen else "seenSurface"):
            counts[group]["tokens"] += 1
            counts[group]["offeredAny"] += bool(token["candidates"])
            counts[group]["offeredReferenceLemmaAndPOS"] += found
            counts[group]["withReferenceFromProductiveGrammar"] += any(c["analysisLevel"]=="productive" for c in matches)
    return {"source":"UD Arabic PUD", "sha256":PIN,
            "protocol":"Fixed document split by SHA-256. Syntactic word forms, including decliticized units. Unvocalized lemma and POS candidate inclusion, with no context ranking.",
            "trainingDocuments":len(training),"holdoutDocuments":len(test),"overlapDocuments":len(test & training),
            "counts":dict(counts)}


def benchmark(records):
    from analyzer import analyze_word, inventory
    start=time.perf_counter_ns()
    inventory("msa")
    cold=(time.perf_counter_ns()-start)/1e6
    words=sorted({f[1] for doc,f in records if is_holdout(doc) and f[3] in ("NOUN","ADJ","VERB")})
    elapsed=[]
    for _ in range(3):
        for word in words:
            t=time.perf_counter_ns()
            analyze_word(word)
            elapsed.append((time.perf_counter_ns()-t)/1e6)
    elapsed.sort()
    return {"clock":"perf_counter_ns","scope":"One local Python process. Wall time of each full token projection after index construction.",
            "distinctHeldoutForms":len(words),"passes":3,"samples":len(elapsed),"indexBuildMs":round(cold,3),
            "medianMs":round(statistics.median(elapsed),4),"p95Ms":round(elapsed[(95*len(elapsed)-1)//100],4)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=["build","check","evaluate","benchmark"])
    parser.add_argument("--source",type=Path,default=SOURCE)
    args=parser.parse_args()
    records=list(rows(args.source))
    if args.operation in ("evaluate","benchmark"):
        fn=evaluate if args.operation=="evaluate" else benchmark
        print(json.dumps(fn(records),indent=2))
    else:
        output=json.dumps(derive(records),ensure_ascii=False,separators=(",",":"))+"\n"
        if args.operation=="build":
            INDEX.write_text(output,encoding="utf8")
        elif INDEX.read_text(encoding="utf8")!=output:
            raise SystemExit("Nominal inventory differs from the reproducible build")
        print({k:len(v) for k,v in json.loads(output).items()})
