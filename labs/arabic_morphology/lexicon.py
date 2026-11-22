"""Original, deliberately small paradigms. The corpus adds a separate nominal inventory."""
from dataclasses import dataclass
from functools import lru_cache
import unicodedata

VOWELS = frozenset("ًٌٍَُِّْٰ")
CASE = frozenset("ًٌٍَُِ")
SUN = frozenset("تثدذرزسشصضطظلن")


def clusters(form):
    """Canonical letters and marks; the caller keeps the offsets into the source."""
    data = []
    for char in form:
        if char == "ـ" and data:
            data[-1] += char
        elif unicodedata.category(char).startswith("M") and data:
            data[-1] += char
        else:
            data.append(char)
    return data


def shape(cluster):
    value = unicodedata.normalize("NFC", cluster.replace("ـ", ""))
    if not value:
        return "", frozenset()
    return ("ا" if value[0] == "ٱ" else value[0]), frozenset(value[1:])


@lru_cache(maxsize=8192)
def bare(form):
    return "".join(shape(group)[0] for group in clusters(form) if not unicodedata.category(group[0]).startswith("M"))


@dataclass(frozen=True)
class Piece:
    form: str
    kind: str
    label: str


@dataclass(frozen=True)
class Core:
    parts: tuple
    lemma: str
    gloss: str
    pos: str
    number: str
    reading: str
    root: str = ""
    pattern: str = ""
    origin: str = "lab-lexicon"
    attachment: str = "either"
    object_ok: bool = False
    case: str = ""
    radical_slots: tuple = ()


# singular, known plural or '-' (productive -āt is prefixed '+'), English lemma,
# root, singular pattern, plural pattern. A plural receives its own surface pattern.
NOUNS = (
    ("كِتَاب","كُتُب","book","كتب","فِعَال","فُعُل"),
    ("مَكْتَب","مَكَاتِب","office / desk","كتب","مَفْعَل","مَفَاعِل"),
    ("مَكْتَبَة","+ات","library / bookshop","كتب","مَفْعَلَة",""),
    ("دَفْتَر","دَفَاتِر","notebook","دفتر","فَعْلَل","فَعَالِل"),
    ("مُدَرِّسَة","+ات","female teacher","درس","مُفَعِّلَة",""),
    ("مَدْرَسَة","مَدَارِس","school","درس","مَفْعَلَة","مَفَاعِل"),
    ("دَرْس","دُرُوس","lesson","درس","فَعْل","فُعُول"),
    ("قَلَم","أَقْلَام","pen","قلم","فَعَل","أَفْعَال"),
    ("بَيْت","بُيُوت","house","بيت","فَعْل","فُعُول"),
    ("بَاب","أَبْوَاب","door","بوب","","أَفْعَال"),
    ("سَيَّارَة","+ات","car","سير","",""),
    ("حَقِيبَة","حَقَائِب","bag","حقب","فَعِيلَة","فَعَائِل"),
    ("صُورَة","صُوَر","picture","صور","فُعْلَة","فُعَل"),
    ("رِسَالَة","رَسَائِل","letter / message","رسل","فِعَالَة","فَعَائِل"),
    ("كَلِمَة","+ات","word","كلم","فَعِلَة",""),
    ("صَفْحَة","+ات","page","صفح","فَعْلَة",""),
    ("لُغَة","+ات","language","","",""),
    ("شَجَرَة","أَشْجَار","tree","شجر","فَعَلَة","أَفْعَال"),
    ("طَالِب","طُلَّاب","student","طلب","فَاعِل","فُعَّال"),
    ("طَالِبَة","+ات","female student","طلب","فَاعِلَة",""),
    ("مُعَلِّم","+ون","teacher","علم","مُفَعِّل",""),
    ("مُعَلِّمَة","+ات","female teacher","علم","مُفَعِّلَة",""),
    ("عِلْم","عُلُوم","knowledge / field of study","علم","فِعْل","فُعُول"),
    ("عَلَم","أَعْلَام","flag","علم","فَعَل","أَفْعَال"),
    ("بَحْر","بِحَار","sea","بحر","فَعْل","فِعَال"),
    ("طَرِيق","طُرُق","road","طرق","فَعِيل","فُعُل"),
    ("سُؤَال","أَسْئِلَة","question","سأل","",""),
    ("جَوَاب","أَجْوِبَة","answer","جوب","فَعَال","أَفْعِلَة"),
    ("مُهَنْدِس","+ون","engineer","هندس","",""),
    ("مُهَنْدِسَة","+ات","female engineer","هندس","",""),
    ("جَامِعَة","+ات","university","جمع","فَاعِلَة",""),
)
# Sound non-geminate roots only. Every imperfect vowel class is lexical.
# form, root, lexical vowel of the imperfect, lemma gloss, admits a direct object.
VERBS = (
    ("I","كتب","ُ","write",True), ("I","رسم","ُ","draw",True),
    ("I","درس","ُ","study",True), ("I","فتح","َ","open",True),
    ("I","مسح","َ","wipe",True), ("I","طلب","ُ","request",True),
    ("I","جمع","َ","gather",True), ("I","حمل","ِ","carry",True),
    ("I","نشر","ُ","publish / spread",True), ("I","شرح","َ","explain",True),
    ("I","دخل","ُ","enter",True), ("I","جلس","ِ","sit",False),
    ("I","خرج","ُ","go out",False), ("I","ركض","ُ","run",False),
    ("I","لعب","َ","play",False), ("I","سمع","َ","hear",True),
    ("II","كلم","ِ","address / speak to",True), ("II","علم","ِ","teach",True),
    ("II","درس","ِ","teach",True), ("II","رتب","ِ","arrange",True),
    ("II","نظم","ِ","organize",True), ("II","سجل","ِ","record",True),
    ("II","عدل","ِ","revise",True), ("II","كرر","ِ","repeat",True),
)
# Arabic lexicographic citation forms with a lexical kasra in the perfect.
PAST_I_KASRA = {"لعب","سمع"}

# The dialect pack permits only the constructions declared below. No MSA
# vowel/voice paradigm is reused to identify the speaker of a dialectal form.
LEV_NOUNS = (
    ("كتاب","book","كتب"),("دفتر","notebook","دفتر"),("بيت","house","بيت"),
    ("سيارة","car","سير"),("مدرسة","school","درس"),("مكتبة","library","كتب"),
    ("حقيبة","bag","حقب"),("صورة","picture","صور"),("رفيق","friend","رفق"),
)
LEV_VERBS = (
    ("كلم","address / speak to","كلم"),("كتب","write","كتب"),
    ("رسم","draw","رسم"),("جمع","collect","جمع"),
    ("رتب","arrange","رتب"),("ترجم","translate","ترجم"),
)


def noun_cores(lemma, plural, gloss, root, pattern, plural_pattern, origin="lab-lexicon", pos="noun", number="singular"):
    stem = Piece(lemma, "stem", gloss or "Lexical stem")
    def item(parts, n, pat, mode="either", case=""):
        return Core(tuple(parts), lemma, gloss, pos, n, n, root, pat, origin, mode, case=case)
    if lemma.endswith(("ة","ى")):
        yield item([stem], number, pattern, "free")
        yield item([Piece(lemma[:-1]+("ت" if lemma.endswith("ة") else "ا"), "stem", stem.label)], number, pattern, "bound")
    elif bare(lemma).endswith(("اء","أ","ؤ","ئ","ء")):
        yield item([stem], number, pattern, "free")
    else:
        yield item([stem], number, pattern)
    if number=="singular" and not bare(lemma).endswith(("اء","ا","ى","ي","أ","ؤ","ئ","ء")) and origin!="levantine-lab":
        base=lemma[:-1]+"ت" if lemma.endswith("ة") else lemma
        for ending,bound,case in (("َانِ","َا","nominative"),("َيْنِ","َيْ","oblique")):
            for tail,mode in ((ending,"free"),(bound,"bound")):
                yield item([Piece(base,"stem",stem.label),Piece(tail,"number","Dual")],
                           "dual",pattern,mode,case)
    if plural == "+ات":
        base = lemma.removesuffix("ة").removesuffix("َ")
        yield item([Piece(base,"stem",stem.label), Piece("َات","number","Sound feminine plural")], "plural", pattern.removesuffix("َة"))
    elif plural == "+ون":
        for form, attached, case in (("ُونَ","و","nominative"),("ِينَ","ي","oblique")):
            yield item([stem, Piece(form,"number","Sound masculine plural")],"plural",pattern,"free",case)
            yield item([stem, Piece(attached,"number","Construct plural · nūn drops")],"plural",pattern,"bound",case)
    elif plural != "-":
        yield item([Piece(plural,"stem",stem.label)], "broken plural", plural_pattern, case="diptote" if plural_pattern in {"مَفَاعِل","فَعَالِل","فَعَائِل"} else "")


# Latin labels distinguish alternative analyses of identical visible segments.
PAST = (
    ("","َ","third person masculine singular"),("تْ","َ","third person feminine singular"),
    ("تُ","ْ","first person singular"),("تَ","ْ","second person masculine singular"),
    ("تِ","ْ","second person feminine singular"),("نَا","ْ","first person plural"),
    ("تُمَا","ْ","second person dual"),("تُمْ","ْ","second person masculine plural"),
    ("تُنَّ","ْ","second person feminine plural"),("ا","َ","third person masculine dual"),
    ("تَا","َ","third person feminine dual"),("وا","ُ","third person masculine plural"),
    ("نَ","ْ","third person feminine plural"),
)
# Indicative only; final vowels and suffix forms differ in other moods.
PRESENT = (
    ("أ","","first person singular"),("ن","","first person plural"),
    ("ي","","third person masculine singular"),("ت","","third person feminine singular"),
    ("ت","","second person masculine singular"),("ت","ِينَ","second person feminine singular"),
    ("ي","َانِ","third person masculine dual"),("ت","َانِ","third person feminine dual"),
    ("ت","َانِ","second person dual"),("ي","ُونَ","third person masculine plural"),
    ("ت","ُونَ","second person masculine plural"),("ي","ْنَ","third person feminine plural"),
    ("ت","ْنَ","second person feminine plural"),
)


# Each entry gives the active/passive perfect and imperfect stem, followed by
# the active imperfect prefix vowel. Digits stand for lexical radicals. Form I
# takes its perfect and imperfect middle vowels from the lemma entry.
TEMPLATES = {
    "I": ("1َ2P3", "1ُ2ِ3", "1ْ2Q3", "1ْ2َ3","َ"),
    "II": ("1َ2َّ3", "1ُ2ِّ3", "1َ2ِّ3", "1َ2َّ3","ُ"),
    "III": ("1َا2َ3", "1ُو2ِ3", "1َا2ِ3", "1َا2َ3","ُ"),
    "IV": ("أَ1ْ2َ3", "أُ1ْ2ِ3", "1ْ2ِ3", "1ْ2َ3","ُ"),
    "V": ("تَ1َ2َّ3", "تُ1ُ2ِّ3", "تَ1َ2َّ3", "تَ1َ2َّ3","َ"),
    "VI": ("تَ1َا2َ3", "تُ1ُو2ِ3", "تَ1َا2َ3", "تَ1َا2َ3","َ"),
    "VII": ("اِنْ1َ2َ3", "", "نْ1َ2ِ3", "","َ"),
    "VIII": ("اِ1ْتَ2َ3", "اُ1ْتُ2ِ3", "1ْتَ2ِ3", "1ْتَ2َ3","َ"),
    "X": ("اِسْتَ1ْ2َ3", "اُسْتُ1ْ2ِ3", "سْتَ1ْ2ِ3", "سْتَ1ْ2َ3","َ"),
}


def verb_forms(form,root,past_vowel,imperfect_vowel):
    table=str.maketrans(dict(zip("123PQ",[*root,past_vowel,imperfect_vowel])))
    return tuple(item.translate(table) for item in TEMPLATES[form])


def verb_cores(form, root, iv, gloss, takes_object, past_vowel="", origin="lab-lexicon"):
    pv=past_vowel or ("ِ" if root in PAST_I_KASRA else "َ")
    past,passive_past,present,passive_present,active_prefix=verb_forms(form,root,pv,iv)
    lemma=past+"َ"
    for voice in ("active","passive"):
        active=voice=="active"
        if not active and (not takes_object or not passive_past):
            continue
        perfect=past if active else passive_past
        imperfect=present if active else passive_present
        prefix_vowel=active_prefix if active else "ُ"
        templates=TEMPLATES[form]
        masks={tense:bare(templates[idx].replace("P","").replace("Q",""))
               for tense,idx in (("perfect",0 if active else 1),("imperfect indicative",2 if active else 3))}
        slots={tense:tuple(mask.index(i) for i in "123") for tense,mask in masks.items()}
        def item(parts, detail, tense, mode="either"):
            return Core(tuple(parts),lemma,gloss,"verb","",f"{tense} · {voice} · {detail}",root,
                        "Form "+form,origin=origin,attachment=mode,object_ok=active and takes_object,radical_slots=slots[tense])
        for tail, final, person in PAST:
            parts = [Piece(perfect+final,"stem",gloss or "Verb stem")]
            if tail:
                parts.append(Piece(tail,"subject",person))
            if tail in ("وا","تُمْ"):
                yield item(parts,person,"perfect","free")
                yield item([parts[0],Piece("و" if tail=="وا" else "تُمُو","subject",person)],person,"perfect","bound")
            else:
                yield item(parts,person,"perfect")
        for head, tail, person in PRESENT:
            # The first mark of a suffix is written on the preceding stem letter.
            final = tail[0] if tail else "ُ"
            parts = [Piece(head+prefix_vowel,"agreement",person),Piece(imperfect+final,"stem",gloss or "Verb stem")]
            if tail:
                parts.append(Piece(tail[1:],"subject-ending","Agreement ending"))
            yield item(parts,person,"imperfect indicative")
