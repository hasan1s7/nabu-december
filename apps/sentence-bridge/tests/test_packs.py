import hashlib
import json
import sys
import unittest
from contextlib import closing
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lexa_contracts import language_registry, utf16_slice

import decision
from packs import compile_pack, examples, select_pack
from replay import replay


class PackTests(unittest.TestCase):
    def test_registered_and_additional_directions_run_the_full_contract(self):
        tags = ["zh-CN", *(p["sourceLanguage"] for p in examples())]
        self.assertEqual(len(tags), len(set(tags)))
        self.assertTrue({p["code"] for p in language_registry()} | {"sw", "he"} <= set(tags))
        for tag in tags:
            with self.subTest(tag=tag):
                self.assert_bridge(select_pack(tag))

    def assert_bridge(self, pack):
        trace = replay(pack)
        offer, neither, both = (trace["states"][key] for key in ("teacher", "neither", "both"))
        self.assertEqual(offer["reasonCode"], "one-unconfirmed-neighbour")
        self.assertEqual(neither["reasonCode"], "no-demonstrated-neighbour")
        self.assertEqual(both["reasonCode"], "both-demonstrated")
        self.assertIsNone(neither["suggested"])
        self.assertIsNone(both["suggested"])
        suggestion = offer["suggested"]
        walk = trace["walkthrough"]
        self.assertEqual(suggestion["term"], pack["targets"][pack["target"]])
        self.assertEqual(suggestion["occurrence"], walk["returnedTo"])
        for occurrence in (
            suggestion["occurrence"],
            suggestion["bridgeOccurrence"],
            walk["observed"]["source"],
        ):
            source = pack["sources"][occurrence["sourceId"]]
            self.assertEqual(source["revisionId"], occurrence["revisionId"])
            self.assertEqual(source["sourceHash"], hashlib.sha256(source["text"].encode()).hexdigest())
            (span,) = occurrence["ranges"]
            self.assertEqual(utf16_slice(source["text"], span["start"], span["end"]), span["text"])
        observed = walk["observed"]
        self.assertEqual(suggestion["term"], observed["target"])
        self.assertCountEqual([r["kind"] for r in observed["practiceHelp"]], ["source-support", "gloss"])
        self.assertEqual(observed["checkHelp"]["receiptIds"], [])
        self.assertEqual(observed["kind"], "contextual-recognition")
        self.assertEqual(observed["outcome"], "correct")
        self.assertNotEqual(observed["source"]["revisionId"], suggestion["occurrence"]["revisionId"])
        self.assertEqual(
            walk["nextDecision"]["unknown"],
            {"recall": "not assessed", "production": "not assessed", "recognitionWithoutDemonstration": []},
        )

    def test_custom_direction_and_original_unicode_offsets(self):
        data = next(p for p in examples() if p["sourceLanguage"] == "sw")
        data.update(sourceLanguage="sw-KE", helpLanguage="en-KE")
        data["sentences"]["bridge"] = "☕️ 🫖 " + data["sentences"]["bridge"].replace(" ", "\u202f", 1)
        data["sentences"]["fresh"] = "🫖 " + data["sentences"]["fresh"]
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "pack.json"
            path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            pack = select_pack(path=path)
        self.assert_bridge(pack)
        (span,) = pack["occurrences"]["fresh|b"]["ranges"]
        self.assertGreater(span["start"], pack["sources"]["fresh"]["text"].index(span["text"]))

    def test_same_text_different_direction_or_revision_keeps_distinct_evidence(self):
        data = next(p for p in examples() if p["sourceLanguage"] == "sw")
        original = decision.Bridge(compile_pack(data))
        with closing(decision.connect(":memory:")) as db:
            decision.initialize(db)
            owner = original.start(db, "teacher")
            for update in ({"helpLanguage": "en-KE"}, {"id": "another-edition"}):
                other = decision.Bridge(compile_pack({**data, **update}))
                self.assertEqual(other.evidence(db, owner), [])
                self.assertNotEqual(other.occurrence("bridge", "a"), original.occurrence("bridge", "a"))

    def test_unavailable_pack_and_incomplete_or_reused_content(self):
        with self.assertRaisesRegex(ValueError, "No authored pack"):
            select_pack("und")
        data = examples()[0]
        for field, value in [
            ("bridge", "missing target [[a|a]]"),
            ("fresh", data["sentences"]["seed-target"]),
            ("fresh", "[[b| ]]"),
        ]:
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                compile_pack({**data, "sentences": {**data["sentences"], field: value}})

    def test_same_written_form_has_authored_roles(self):
        data = deepcopy(examples()[0])
        data["sentences"]["bridge"] = "🫖 [[a|X]] / [[b|X]]"
        pack = compile_pack(data)
        first, second = [pack["occurrences"]["bridge|" + role] for role in "ab"]
        self.assertNotEqual(first["occurrenceId"], second["occurrenceId"])
        self.assertNotEqual(first["target"]["nodeId"], second["target"]["nodeId"])
        self.assertNotEqual(first["ranges"][0]["start"], second["ranges"][0]["start"])
        self.assertEqual(first["ranges"][0]["text"], second["ranges"][0]["text"])
