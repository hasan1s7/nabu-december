import json
import http.client
import threading
from http.server import ThreadingHTTPServer
import subprocess
import sys
import unittest
import unicodedata
from itertools import product
from pathlib import Path

from analyzer import DATA, analyze_text, analyze_word, project_occurrence, utf16
from lexa_adapter import as_lexa_structure
from lab import Preview
from corpus import INDEX, SOURCE, derive, is_holdout, rows

HERE=Path(__file__).resolve().parent


def readings(word, profile="msa"):
    return analyze_word(word,profile)["candidates"]


def pieces(c):
    return [p["text"] for p in c["units"]]


def slice16(source, start, end):
    return source.encode("utf-16-le")[2*start:2*end].decode("utf-16-le")


class Morphology(unittest.TestCase):
    def test_novel_inflected_word_and_corpus_learned_verb(self):
        observed={s for s,_,_ in json.loads(DATA.read_text(encoding="utf8"))["observed"]}
        for w,stem,origin in (("فسيكتبونها","كتب","lab-lexicon"),("فسيستخدمونها","ستخدم","pud-paradigm")):
            self.assertNotIn(w,observed)
            cs=readings(w)
            self.assertEqual(len(cs),1)
            self.assertEqual(pieces(cs[0]),["ف","س","ي",stem,"ون","ها"])
            self.assertEqual(cs[0]["origin"],origin)
            self.assertIn("third person masculine plural",cs[0]["reading"])

    def test_generates_120_unlisted_combinations(self):
        observed={s for s,_,_ in json.loads(DATA.read_text(encoding="utf8"))["observed"]}
        count=0
        for conj,prep,stem,pron in product(("و","ف"),("ب","ل"),("دفتر","قلم","كتاب","مدرست","سيارت","شجرت"),("هما","كم","نا","ها","هن")):
            word=conj+prep+stem+pron
            self.assertTrue(any(pieces(c)==[conj,prep,stem,pron] for c in readings(word)),word)
            count+=word not in observed
        self.assertEqual(count,120)

    def test_diacritics_restrict_person_and_voice(self):
        persons={c["reading"].split(" · ")[-1] for c in readings("كتبت")}
        self.assertTrue({"first person singular","second person masculine singular","second person feminine singular","third person feminine singular"}<=persons)
        for w,wording in (("كَتَبْتُ","active · first person singular"),("كَتَبْتَ","active · second person masculine singular"),
                           ("كَتَبْتِ","active · second person feminine singular"),("كَتَبَتْ","active · third person feminine singular"),
                           ("كُتِبَتْ","passive · third person feminine singular")):
            self.assertEqual([c["reading"] for c in readings(w)],["perfect · "+wording])
        self.assertEqual({c["reading"].split(" · ")[-1] for c in readings("كتبتُ")},{"first person singular"})
        self.assertEqual({c["pos"] for c in readings("كُتُب")},{"noun"})
        self.assertTrue({"noun","verb"}<={c["pos"] for c in readings("كتب")})

    def test_nominal_case_article_and_irregular_number(self):
        word="وللمعلّمات"
        self.assertTrue(any(pieces(c)==["و","ل","ل","معلّم","ات"] for c in readings(word)))
        self.assertTrue(any(c["reading"]=="dual" and pieces(c)==["و","مدرست","ي","هما"] for c in readings("ومدرستيهما")))
        self.assertTrue(any(c["reading"]=="broken plural" for c in readings("بِمَدَارِسَ")))
        for w in ("الكتابهم","للمعلّمون","بِمَدَارِسٍ","كِتَابٌهم","بِكِتَابِهُ","كتابَُ"):
            self.assertEqual(readings(w),[],w)
        self.assertTrue(any(c["pos"]=="noun" for c in readings("بِمَدْرَسَتِهَا")))
        self.assertTrue(any(pieces(c)==["ف","مستشفا","هم"] for c in readings("فمستشفاهم")))

    def test_whole_word_rules_and_valency(self):
        for w in ("ستجلسني","كتبتمها","سيكتبوها","مستشفىهم","مكتبةهم","الكتاباتهم"):
            self.assertFalse(readings(w),w)
        self.assertTrue(readings("كتبتموها"))
        self.assertTrue(readings("كتبوها"))
        self.assertFalse(readings("كتبواها"))
        self.assertTrue(readings("فَسَيَكْتُبُونَهَا"))

    def test_two_orthographies_and_varieties(self):
        cs=readings("فكلمتلكياهم","levantine")
        self.assertEqual({c["reading"] for c in cs},{"perfect · speaker","perfect · addressee"})
        self.assertTrue(all(pieces(c)==["ف","كلم","ت","لك","ياهم"] for c in cs))
        self.assertFalse(readings("فكلمتلكياهم","msa"))
        result=analyze_text("فكلمتُ لكيهم")
        left,right=result["tokens"]
        self.assertEqual([left["text"],right["text"]],["فكلمتُ","لكيهم"])
        self.assertTrue(left["candidates"])
        self.assertTrue(all("first person singular" in c["reading"] for c in left["candidates"]))
        self.assertEqual(right["status"],"unresolved")
        self.assertEqual(readings("فرسمتلكياهن"),[])
        self.assertEqual(pieces(readings("فرسمتلكياهن","levantine")[0]),["ف","رسم","ت","لك","ياهن"])
        self.assertEqual(pieces(readings("وترجمتلكياها","levantine")[0]),["و","ترجم","ت","لك","ياها"])

    def test_utf16_marks_repetition_and_actual_radical_positions(self):
        source="🪴\r\nفـكَلَّمْتُ، فاستسلمتُ فـكَلَّمْتُ"
        result=analyze_text(source)
        self.assertEqual(len(result["tokens"]),3)
        for token in result["tokens"]:
            self.assertTrue(token["candidates"])
            self.assertEqual(slice16(source,token["start"],token["end"]),token["text"])
            for c in token["candidates"]:
                self.assertEqual("".join(pieces(c)),token["text"])
                cursor=token["start"]
                for u in c["units"]:
                    self.assertEqual(u["start"],cursor)
                    self.assertEqual(slice16(source,u["start"],u["end"]),u["text"])
                    cursor=u["end"]
                self.assertEqual(cursor,token["end"])
        t=result["tokens"][1]
        radicals=t["candidates"][0]["rootAndPattern"]["radicalSpans"]
        self.assertEqual([r["letter"] for r in radicals],list("سلم"))
        self.assertEqual(radicals[0]["start"]-t["start"],4)
        self.assertEqual([t["start"] for t in result["tokens"]][0],4)
        self.assertNotEqual(result["tokens"][0]["start"],result["tokens"][2]["start"])

    def test_unknown_mixed_and_unmodeled_forms_abstain(self):
        for s in ("فغغغتلكياهم", "123كتب", "abcكتب", "ك\u200dتب", "ﻻ", "ــكتب","ك"*65):
            tok=analyze_text(s)["tokens"][0]
            self.assertEqual(tok["status"],"unresolved",s)
        self.assertTrue(all(c["rootAndPattern"] is None for c in readings("كان")))
        self.assertTrue(any(c["analysisLevel"]=="attested-form" for c in readings("كان")))

    def test_lexa_projection_only_accepts_whole_source_bound_occurrence(self):
        doc={"language":"Arabic","text":"🌿 كتب ثم كتب","variety":"learner-supplied"}
        end=utf16(doc["text"])
        candidate=as_lexa_structure(doc,end-3,end)
        self.assertEqual(candidate["selection"]["start"],end-3)
        self.assertGreater(candidate["morphology"]["candidateCount"],1)
        self.assertIsNone(candidate["rootAndPattern"])
        self.assertEqual(len(candidate["alternatives"]),candidate["morphology"]["candidateCount"])
        chosen=as_lexa_structure(doc,end-3,end,choice=0)
        self.assertNotEqual(candidate["artifactId"],chosen["artifactId"])
        self.assertFalse(chosen["learningEvidenceCreated"])
        self.assertEqual(chosen["providerCalls"],0)
        self.assertIsNone(project_occurrence(doc,end-2,end))
        self.assertIsNone(project_occurrence(doc,1,2))
        self.assertIsNone(project_occurrence({**doc,"language":"French"},end-3,end))
        self.assertIsNone(as_lexa_structure({"language":"ar","text":"غغغ"},0,3))
        with self.assertRaises(ValueError):
            as_lexa_structure(doc,end-3,end,choice=9999)

    def test_literal_surface_preserved_under_canonical_equivalence(self):
        for s in ("دَرَّسْتُ",unicodedata.normalize("NFD","أَعْلَنَ"),"وَكُتُبٌ"):
            self.assertTrue(readings(s))
            for c in readings(s):
                self.assertEqual("".join(pieces(c)),s)
        s="و"+"ا\u0654"+"قلامهم"
        self.assertTrue(readings(s))
        self.assertTrue(all("".join(pieces(c))==s for c in readings(s)))

    def test_bounds_and_start_offset(self):
        for s in ("a"*4097, "ب "*129, "\ud800"):
            with self.assertRaises(ValueError): analyze_text(s)
        with self.assertRaises(ValueError): analyze_text("كتب","automatic")
        self.assertEqual(analyze_word("كَتَبَ",start=50)["candidates"][0]["units"][0]["start"],50)
        self.assertEqual(analyze_text("؟…")["tokens"],[])

    def test_corpus_pin_split_and_regeneration(self):
        records=list(rows(SOURCE))
        train={d for d,_ in records if not is_holdout(d)}
        evaluation={d for d,_ in records if is_holdout(d)}
        self.assertEqual((len(train),len(evaluation),len(train & evaluation)),(331,66,0))
        self.assertEqual(json.loads(INDEX.read_text(encoding="utf8")),json.loads(json.dumps(derive(records))))

    def test_real_loopback_server_assets_and_analysis(self):
        with ThreadingHTTPServer(("127.0.0.1",0),Preview) as server:
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            port=server.server_port
            def request(method,path,body=None,**headers):
                connection=http.client.HTTPConnection("127.0.0.1",port,timeout=3)
                try:
                    connection.request(method,path,body=body,headers=headers)
                    response=connection.getresponse()
                    return response.status,response.read()
                finally:
                    connection.close()
            try:
                for url in ("/","/preview.css","/preview.js"):
                    code,data=request("GET",url)
                    self.assertEqual(code,200)
                    self.assertTrue(data)
                headers={"Content-Type":"application/json","Origin":f"http://127.0.0.1:{port}"}
                payload=json.dumps({"text":"فكلمتُ لكيهم"})
                code,data=request("POST","/analyze",payload,**headers)
                self.assertEqual(code,200)
                self.assertEqual(json.loads(data),analyze_text("فكلمتُ لكيهم"))
                self.assertEqual(request("POST","/analyze",payload,**{**headers,"Origin":"https://other.invalid"})[0],403)
                self.assertEqual(request("POST","/analyze",payload,**{"Content-Type":"text/plain"})[0],415)
                self.assertEqual(request("POST","/analyze","{",**headers)[0],422)
                self.assertEqual(request("POST","/analyze","a"*32769,**headers)[0],413)
                self.assertEqual(request("GET","/data/lexicon.json")[0],404)
            finally:
                server.shutdown()
                thread.join(3)

    def test_cli_stdin_is_the_same_analyzer(self):
        s="فكلمتُ لكيهم"
        out=subprocess.run([sys.executable,str(HERE/"lab.py"),"analyze"],input=s.encode(),capture_output=True,check=True)
        self.assertEqual(json.loads(out.stdout),analyze_text(s))


if __name__=="__main__":
    unittest.main()
