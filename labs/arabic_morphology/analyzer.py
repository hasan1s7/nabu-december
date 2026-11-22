"""Local Arabic morphology candidate generator. Offsets address unmodified UTF-16 text."""
from collections import defaultdict
from dataclasses import replace
from functools import lru_cache
from pathlib import Path
import json
import unicodedata

if __package__:
    from .lexicon import (CASE, SUN, VOWELS, Core, Piece, LEV_NOUNS, LEV_VERBS,
                          NOUNS, VERBS, bare, clusters, noun_cores, shape, verb_cores)
else:
    from lexicon import (CASE, SUN, VOWELS, Core, Piece, LEV_NOUNS, LEV_VERBS,
                         NOUNS, VERBS, bare, clusters, noun_cores, shape, verb_cores)

VERSION = "arabic-morphology-lab/1"
PROFILES = ("msa", "levantine")
MAX_TEXT_UNITS = 4096
MAX_TOKENS = 128
MAX_WORD = 64
DATA = Path(__file__).resolve().parent/"data/lexicon.json"

CONJ = ((), (Piece("وَ","conjunction","and"),), (Piece("فَ","conjunction","so / then"),))
PREP = ((), (Piece("بِ","preposition","with / by / in"),),
        (Piece("لِ","preposition","to / for"),), (Piece("كَ","preposition","like / as"),))
MSA_PRONOUNS = (
    ("هُ","third person masculine singular"),("هِ","third person masculine singular"),
    ("هَا","third person feminine singular"),("هُمَا","third person dual"),("هِمَا","third person dual"),
    ("هُمْ","third person masculine plural"),("هِمْ","third person masculine plural"),
    ("هُنَّ","third person feminine plural"),("هِنَّ","third person feminine plural"),
    ("كَ","second person masculine singular"),("كِ","second person feminine singular"),
    ("كُمَا","second person dual"),("كُمْ","second person masculine plural"),
    ("كُنَّ","second person feminine plural"),("نَا","first person plural"),
)
LEV_PRONOUNS = (("ها","third person feminine singular"),("هن","third person plural"),
                ("هم","third person plural"),("نا","first person plural"),("كن","second person plural"),
                ("ك","second person singular"),("ي","first person singular"))


def utf16(text):
    return sum(2 if ord(c)>0xffff else 1 for c in text)


def lemma_compatible(reference,full):
    a,b=letters(reference),letters(full)
    return len(a)==len(b) and all(x==y and m<=n for (x,m),(y,n) in zip(a,b))


@lru_cache(maxsize=2)
def inventory(profile):
    index = defaultdict(list)
    def add(family, core):
        key = (family, "".join(bare(p.form) for p in core.parts))
        if core not in index[key]:
            index[key].append(core)
    if profile == "msa":
        for row in NOUNS:
            for core in noun_cores(*row):
                add("nominal",core)
        for row in VERBS:
            for core in verb_cores(*row):
                add("verb",core)
        data=json.loads(DATA.read_text(encoding="utf8"))
        by_shape=defaultdict(list)
        for row in NOUNS:
            by_shape[bare(row[0]),"noun"].append(row[0])
        for lemma,pos in data["nominals"]:
            if any(lemma_compatible(lemma,full) for full in by_shape.get((bare(lemma),pos),())):
                continue
            for core in noun_cores(lemma,"-","","","","",origin="pud-lexicon",pos=pos):
                add("nominal",core)
        for surface,lemma,pos in data["pluralStems"]:
            existing=index.get(("nominal",bare(surface)),())
            if any(c.origin=="lab-lexicon" and c.pos==pos and "plural" in c.number and lemma_compatible(lemma,c.lemma) for c in existing):
                continue
            for core in noun_cores(surface,"-","","","","",pos=pos,number="plural"):
                add("nominal",replace(core,lemma=lemma,origin="pud-plural"))
        manual_classes={(f,r,("ِ" if r in ("سمع","لعب") else "َ"),iv) for f,r,iv,_,_ in VERBS}
        for form,root,pv,iv,transitive in data["verbs"]:
            if (form,root,pv,iv) in manual_classes:
                continue
            for core in verb_cores(form,root,iv,"",transitive,pv,"pud-paradigm"):
                add("verb",core)
        for surface,lemma,pos in data["observed"]:
            part=Piece(surface,"surface","Attested form · internal boundaries unresolved")
            add("observed",Core((part,),lemma,"",pos,"","attested surface",origin="pud-observation",attachment="free"))
    else:
        for lemma,gloss,root in LEV_NOUNS:
            for core in noun_cores(lemma,"-",gloss,root,"","",origin="levantine-lab"):
                add("nominal",core)
        for stem,gloss,root in LEV_VERBS:
            for actor in ("speaker","addressee"):
                pieces = (Piece(stem,"stem",gloss),Piece("ت","subject",actor))
                add("dialect-verb",Core(pieces,stem,gloss,"verb","","perfect · "+actor,root,
                                      origin="levantine-lab",object_ok=True))
    return index


def candidates_affixed(word, profile):
    index = inventory(profile)
    def match(family, left, right, future=False):
        head = "".join(bare(p.form) for p in left)
        tail = "".join(bare(p.form) for p in right)
        if not word.startswith(head) or not word.endswith(tail) or len(head)+len(tail)>=len(word):
            return
        stem = word[len(head):len(word)-len(tail)]
        for core in index.get((family,stem),()):
            if core.attachment == ("free" if right else "bound"):
                continue
            if family=="verb" and (right and not core.object_ok or future and not core.reading.startswith("imperfect")):
                continue
            if right and right[0].form=="ي" and core.parts[-1].kind=="number" and bare(core.parts[-1].form) in ("ي","و"):
                continue
            if core.case=="nominative" and any(p.kind=="preposition" for p in left):
                continue
            yield left,core,right
    # Precompute plausible edges before consulting the lexical index.
    for conjunction in CONJ:
        if conjunction and not word.startswith(bare(conjunction[0].form)):
            continue
        items = MSA_PRONOUNS if profile=="msa" else LEV_PRONOUNS
        poss = [(Piece(form,"possessor",label),) for form,label in items if word.endswith(bare(form))]
        if profile=="msa" and word.endswith("ي"):
            poss.append((Piece("ي","possessor","first person singular"),))
        for prep in PREP:
            left = conjunction+prep
            head = "".join(bare(p.form) for p in left)
            if not word.startswith(head):
                continue
            yield from match("nominal",left,())
            for ending in poss:
                yield from match("nominal",left,ending)
            article = "لْ" if prep and prep[0].form=="لِ" else "الْ"
            yield from match("nominal",left+(Piece(article,"article","the"),),())
        if profile=="levantine":
            yield from match("dialect-verb",conjunction,())
            for form,label in (("ياهم","them"),("ياهن","them"),("ياها","her / it"),("ياه","him / it")):
                tail = (Piece("لك","beneficiary","for / to you"),Piece(form,"object",label))
                yield from match("dialect-verb",conjunction,tail)
        else:
            yield from match("observed",conjunction,())
            objects = [(Piece(form,"object",label),) for form,label in items if word.endswith(bare(form))]
            if word.endswith("ني"):
                objects.append((Piece("نِي","object","first person singular"),))
            for future in (False,True):
                left = conjunction+((Piece("سَ","future","future"),) if future else ())
                yield from match("verb",left,(),future)
                for ending in objects:
                    yield from match("verb",left,ending,future)


# Only rule/lexicon strings enter this table. User text is never cached globally.
@lru_cache(maxsize=4096)
def letters(form):
    return tuple(shape(g) for g in clusters(form))


def compatibility(observed,expected,parts,core,profile):
    if len(observed)!=len(expected):
        return False
    prep = any(p.kind=="preposition" for p in parts)
    definite = any(p.kind in ("article","possessor") for p in parts)
    article_end, nominal_end = -1, -1
    offset = 0
    for part in parts:
        offset += len(bare(part.form))
        if part.kind=="article":
            article_end=offset
        if part.kind in ("stem","number"):
            nominal_end=offset-1
    # The vowel on third-person hāʾ tracks a preceding kasra or quiescent yāʾ.
    if parts[-1].kind in ("possessor","object") and parts[-1].form.startswith(("هُ","هِ")):
        boundary=len(expected)-len(bare(parts[-1].form))
        previous,marks=observed[boundary-1]
        vowel=parts[-1].form[1]
        if ("ِ" in marks or previous=="ي" and not marks & set("َُِ")) and vowel!="ِ":
            return False
        if marks & set("َُ") and vowel=="ِ":
            return False
    for i,((letter,marks),(want,allowed)) in enumerate(zip(observed,expected)):
        if letter!=want or marks-VOWELS or len(marks & set("ًٌٍَُِْ"))>1:
            return False
        if not marks:
            continue
        # A dialect spelling does not establish an MSA paradigm. Unmodeled
        # written vowels are intentionally referred back for human analysis.
        if profile=="levantine":
            return False
        if i==article_end and letter in SUN:
            allowed=allowed|{"ّ"}
        if i==article_end-1 and article_end<len(expected) and expected[article_end][0] in SUN:
            allowed=allowed-{"ْ"}
        if core.pos in ("noun","adjective") and i==nominal_end and core.case=="diptote":
            cases=({"ِ"} if definite else {"َ"}) if prep else ({"َ","ُ","ِ"} if definite else {"َ","ُ"})
            allowed=allowed|cases
        elif core.pos in ("noun","adjective") and i==nominal_end and not core.case:
            cases = {"ِ"} if prep else set("َُِ")
            if any(p.kind=="number" and "feminine" in p.label for p in parts):
                cases.discard("َ")
            if not definite:
                if "ِ" in cases: cases.add("ٍ")
                if "ُ" in cases: cases.add("ٌ")
                if "َ" in cases: cases.add("ً")
            allowed=allowed|cases
        if not marks<=allowed:
            return False
    return True


def project(groups,bounds,left,core,right,profile):
    parts = left+core.parts+right
    expected = letters("".join(p.form for p in parts))
    if not compatibility(groups,expected,parts,core,profile):
        return None
    units,stem_range,cursor = [],None,0
    for part in parts:
        width = len(bare(part.form))
        if not width:
            raise ValueError("Invalid zero-width grammar segment")
        unit = {"role":part.kind,"label":part.label,"start":bounds[cursor][0],"end":bounds[cursor+width-1][1],
                "text":"".join(row[2] for row in bounds[cursor:cursor+width])}
        units.append(unit)
        if part.kind=="stem":
            stem_range=(cursor,cursor+width)
        cursor+=width
    if cursor!=len(groups):
        raise AssertionError("Grammar did not consume the whole word")
    root_info = None
    if core.root and stem_range:
        start,end=stem_range
        forms = "".join(g[0] for g in groups[start:end])
        slots=core.radical_slots
        if not slots:
            # Only highlight a unique written alignment. A derivational letter
            # can have the same spelling as a radical, especially in Form X.
            earliest,latest=[],[]
            cursor=0
            for letter in core.root:
                loc=forms.find(letter,cursor)
                if loc<0: break
                earliest.append(loc)
                cursor=loc+1
            cursor=len(forms)
            for letter in reversed(core.root):
                loc=forms.rfind(letter,0,cursor)
                if loc<0: break
                latest.append(loc)
                cursor=loc
            if len(earliest)==len(core.root) and earliest==latest[::-1]:
                slots=earliest
        radicals=None
        if slots and "".join(forms[k] for k in slots)==core.root:
            radicals=[{"letter":letter,"start":bounds[start+k][0],"end":bounds[start+k][1],"text":bounds[start+k][2]}
                      for k,letter in zip(slots,core.root)]
        root_info={"letters":list(core.root),"pattern":core.pattern or None,"basis":"corpus-lemma pattern hypothesis" if core.origin=="pud-paradigm" else "lab lexical entry",
                   "stemStart":bounds[start][0],"stemEnd":bounds[end-1][1],"radicalSpans":radicals}
    return {"lemma":core.lemma,"gloss":core.gloss or None,"pos":core.pos,"reading":core.reading,
            "origin":core.origin,"profile":profile,"units":units,"rootAndPattern":root_info,
            "analysisLevel":"attested-form" if core.origin=="pud-observation" else "productive"}


def analyze_word(word,profile="msa",start=0):
    if profile not in PROFILES:
        raise ValueError("Unknown Arabic profile")
    if not isinstance(word,str) or type(start) is not int or start<0 or any(0xd800<=ord(c)<=0xdfff for c in word):
        raise ValueError("Expected a source word and a nonnegative UTF-16 offset")
    outcome={"text":word,"start":start,"end":start+utf16(word),"status":"unresolved","candidates":[]}
    if not word or len(word)>MAX_WORD:
        return {**outcome,"reason":"empty-or-long-word"}
    bounds,groups=[],[]
    cursor=start
    for raw in clusters(word):
        group=shape(raw)
        if not group[0] or "ARABIC LETTER" not in unicodedata.name(group[0],"") or group[1]-VOWELS:
            return {**outcome,"reason":"outside-orthography"}
        bounds.append((cursor,cursor+utf16(raw),raw))
        cursor=bounds[-1][1]
        groups.append(group)
    bare_word="".join(g[0] for g in groups)
    found={}
    for left,core,right in candidates_affixed(bare_word,profile):
        result=project(groups,bounds,left,core,right,profile)
        if result:
            # Pronoun vowel allomorphs can encode the same analysis. Preserve
            # grammatical alternatives and distinct lexical/segmental hypotheses.
            key=(result["lemma"],result["pos"],result["reading"],tuple((u["role"],u["label"],u["start"],u["end"]) for u in result["units"]))
            found.setdefault(key,result)
    if not found:
        return {**outcome,"reason":"no-compatible-analysis"}
    items=list(found.values())
    detailed=[c for c in items if c["analysisLevel"]=="productive"]
    opaque=[c for c in items if c["analysisLevel"]=="attested-form" and
            not any(d["pos"]==c["pos"] and lemma_compatible(c["lemma"],d["lemma"]) for d in detailed)]
    return {**outcome,"status":"candidates","candidates":detailed+opaque}


def word_ranges(text):
    start=0
    while start<len(text):
        if not (text[start].isalnum() or unicodedata.category(text[start]).startswith("M")):
            start+=1
            continue
        end=start+1
        while end<len(text) and (text[end].isalnum() or text[end] in ("\u200c","\u200d") or unicodedata.category(text[end]).startswith("M")):
            end+=1
        yield start,end
        start=end


def analyze_text(text,profile="msa"):
    if not isinstance(text,str) or utf16(text)>MAX_TEXT_UNITS or any(0xd800<=ord(c)<=0xdfff for c in text):
        raise ValueError(f"Supply valid text within {MAX_TEXT_UNITS} UTF-16 units")
    if profile not in PROFILES:
        raise ValueError("Unknown Arabic profile")
    cursor,previous=0,0
    tokens=[]
    for a,b in word_ranges(text):
        if len(tokens)==MAX_TOKENS:
            raise ValueError(f"Use at most {MAX_TOKENS} words at a time")
        cursor+=utf16(text[previous:a])
        result=analyze_word(text[a:b],profile,cursor)
        tokens.append(result)
        previous,cursor=b,result["end"]
    return {"schemaVersion":1,"engine":VERSION,"profile":profile,"text":text,"offsetUnit":"utf16",
            "reviewStatus":"unreviewed","providerCalls":0,"learningEvidenceCreated":False,"tokens":tokens}


def project_occurrence(document,start,end,profile="msa"):
    """Read-only seam for Lexa. Return the exact whole token or explicit unavailability."""
    if document.get("language") not in ("ar","Arabic","العربية"):
        return None
    text=document["text"]
    if type(start) is not int or type(end) is not int or start<0 or start>=end:
        raise ValueError("Select a nonempty UTF-16 range")
    # Decode the selected UTF-16 range directly instead of visiting every earlier
    # token. This preserves word_ranges' exact boundary rules. surrogatepass lets
    # a split surrogate fail the token-character check without silently moving it.
    raw=text.encode("utf-16-le",errors="surrogatepass")
    if end*2>len(raw):
        return None
    selected=raw[start*2:end*2].decode("utf-16-le",errors="surrogatepass")
    def starter(char):
        return char.isalnum() or unicodedata.category(char).startswith("M")
    def continuation(char):
        return starter(char) or char in ("\u200c","\u200d")
    if not selected or not starter(selected[0]) or any(not continuation(c) for c in selected):
        return None
    # Joiners can continue an existing token, but a run of leading orphan joiners
    # does not itself start a token. Inspect the character before such a run.
    before=raw[:start*2].decode("utf-16-le",errors="surrogatepass").rstrip("\u200c\u200d")
    after=raw[end*2:].decode("utf-16-le",errors="surrogatepass")
    if before and starter(before[-1]) or after and continuation(after[0]):
        return None
    result=analyze_word(selected,profile,start)
    return {"engine":VERSION,"offsetUnit":"utf16","reviewStatus":"unreviewed","selection":result,
            "providerCalls":0,"learningEvidenceCreated":False}
