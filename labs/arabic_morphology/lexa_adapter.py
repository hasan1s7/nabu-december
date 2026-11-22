"""Lexa structure projection, including reuse of a request-local analysis."""
import hashlib
import json

if __package__:
    from .analyzer import VERSION, project_occurrence
else:
    from analyzer import VERSION, project_occurrence


def description(candidate):
    bits = [candidate["lemma"], candidate["gloss"], candidate["pos"], candidate["reading"]]
    return " · ".join(x for x in bits if x)


def as_lexa_structure(document, start, end, profile="msa", choice=None, *, occurrence=None):
    """A caller may present a specific alternative or preserve all interpretations."""
    # occurrence is supplied only by the internal engine after source validation.
    # It is not accepted from an HTTP request and is never cached across requests.
    result=occurrence if occurrence is not None else project_occurrence(document,start,end,profile)
    if result is None or not result["selection"]["candidates"]:
        return None
    token=result["selection"]
    candidates=token["candidates"]
    if choice is not None and (type(choice) is not int or not 0<=choice<len(candidates)):
        raise ValueError("Unknown analysis choice")
    chosen=candidates[0 if choice is None else choice]
    selection={k:token[k] for k in ("text","start","end")}
    selection["offsetUnit"]="utf16"
    ambiguity=choice is None and len(candidates)>1
    if ambiguity:
        units=[dict(id="selection",text=token["text"],start=start,end=end,label="Possible readings",
                    detail="Select a candidate to inspect its own morpheme boundaries.")]
        alternatives=[dict(unit="selection",reading=description(c),condition="Compatible with this spelling; the occurrence needs context.") for c in candidates]
        root,meaning=None,None
    else:
        units=[dict(id=f"{u['role']}-{i}",text=u["text"],start=u["start"],end=u["end"],label=u["label"],detail=u["role"]) for i,u in enumerate(chosen["units"])]
        r=chosen["rootAndPattern"]
        root={"root":r["letters"],"pattern":r["pattern"],"status":"candidate","spansOverlapStem":True} if r else None
        meaning=chosen["gloss"]
        alternatives=[]
    identity=json.dumps([VERSION,profile,token["text"],choice],ensure_ascii=False,separators=(",",":")).encode()
    return {"schemaVersion":1,"language":"ar","variety":document.get("variety"),"selection":selection,
            "scope":{**selection,"reason":None},"units":units,"status":"analysis-candidates" if ambiguity else chosen["analysisLevel"],
            "artifactId":"morph-lab-"+hashlib.sha256(identity).hexdigest()[:24],"catalogVersion":1,"outputLanguage":"en",
            "lexical":None,"lexicalId":None,"meaning":meaning,"mnemonic":None,"rootAndPattern":root,"alignment":[],
            "interpretation":None if ambiguity else description(chosen),"alternatives":alternatives,
            "uncertainty":["Unreviewed. Other analyses may be available outside this grammar."],"reviewStatus":"unreviewed",
            "morphology":{"engine":VERSION,"profile":profile,"candidateCount":len(candidates),"choice":choice},
            "learningEvidenceCreated":False,"providerCalls":0}
