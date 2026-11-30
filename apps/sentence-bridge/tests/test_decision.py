import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import decision as d
from packs import select_pack

b = d.Bridge(select_pack())


class SentenceTest(unittest.TestCase):
    def setUp(self):
        self.db = d.connect(":memory:")
        d.initialize(self.db)
        self.addCleanup(self.db.close)

    def bridge(self):
        owner = b.start(self.db, "teacher")
        return owner, {"runId": owner, "anchorId": b.occurrence("s4", "谢谢")["occurrenceId"]}

    def check(self, owner, cmd):
        for step in ("help", "return", "check"):
            view = b.advance(self.db, owner, step, cmd)
        return view["check"]

    def answer(self, owner, cmd, trial, choice):
        body = {
            **cmd,
            "attemptId": trial["id"],
            "optionId": next(o["id"] for o in trial["options"] if o["text"] == choice),
        }
        return b.advance(self.db, owner, "answer", body), body

    def test_three_states_share_one_sentence(self):
        for case, reason in [
            ("teacher", "one-unconfirmed-neighbour"),
            ("neither", "no-demonstrated-neighbour"),
            ("both", "both-demonstrated"),
        ]:
            with self.subTest(case=case):
                owner = b.start(self.db, case)
                view = b.state(self.db, owner)
                rec = view["decision"]
                self.assertEqual(rec["reasonCode"], reason)
                self.assertEqual(rec["unknown"]["recall"], "not assessed")
                self.assertEqual(rec["unknown"]["production"], "not assessed")
                if case == "teacher":
                    suggestion = rec["suggested"]
                    self.assertEqual(suggestion["source"]["text"], "谢谢老师。")
                    self.assertEqual(suggestion["term"]["meaning"], "thank you")
                    self.assertEqual(
                        suggestion["occurrence"]["ranges"], [{"start": 0, "end": 2, "text": "谢谢"}]
                    )
                    self.assertEqual(
                        suggestion["bridgeOccurrence"]["ranges"], [{"start": 2, "end": 4, "text": "老师"}]
                    )
                    self.assertEqual(len(suggestion["evidenceIds"]), 1)
                    self.assertEqual(rec["unknown"]["recognitionWithoutDemonstration"], ["谢谢"])
                else:
                    self.assertIsNone(rec["suggested"])

    def test_help_return_fresh_and_durable_result(self):
        owner, cmd = self.bridge()
        before = b.evidence(self.db, owner)
        h = b.advance(self.db, owner, "help", cmd)
        self.assertEqual(h["gloss"], "thank you")
        r = b.advance(self.db, owner, "return", cmd)
        self.assertEqual(h["anchor"], r["anchor"])
        self.assertEqual(before, b.evidence(self.db, owner))
        trial = b.advance(self.db, owner, "check", cmd)["check"]
        self.assertEqual(trial["sourceText"], "谢谢你的帮助。")
        self.assertNotIn("answerKey", trial)
        self.assertNotIn("decision", b.state(self.db, owner))
        view, command = self.answer(owner, cmd, trial, "thank you")
        result = view["result"]
        self.assertEqual(result["kind"], "contextual-recognition")
        self.assertEqual(result["source"]["sourceId"], "new-help")
        self.assertEqual(result["source"]["ranges"], [{"start": 0, "end": 2, "text": "谢谢"}])
        self.assertEqual(result["target"], b.pack["targets"]["谢谢"])
        self.assertTrue(result["fresh"]["differentSourceText"])
        self.assertFalse(result["fresh"]["previouslyIssuedInScope"])
        self.assertEqual(result["outcome"], "correct")
        self.assertEqual(result["checkHelp"]["receiptIds"], [])
        self.assertEqual({r["kind"] for r in result["practiceHelp"]}, {"gloss", "source-support"})
        self.assertTrue(all(r["protocolStage"] == "training" for r in result["practiceHelp"]))
        self.assertFalse(result["independentCertification"])
        self.assertEqual(view["decision"]["reasonCode"], "both-demonstrated")
        self.assertEqual(b.advance(self.db, owner, "answer", command), view)
        self.assertEqual(len(b.evidence(self.db, owner)), len(before) + 1)

    def test_reverse_evidence_requires_a_matching_followup_item(self):
        owner = b.start(self.db, "both")
        rows = [row for row in b.evidence(self.db, owner) if row["target"] == b.pack["targets"][b.target]]
        result = b.decide(rows, owner)
        self.assertIsNone(result["suggested"])
        self.assertEqual(result["reasonCode"], "no-fresh-item")

    def test_wrong_choice_stays_wrong(self):
        owner, cmd = self.bridge()
        view, _ = self.answer(owner, cmd, self.check(owner, cmd), "goodbye")
        self.assertEqual(view["result"]["outcome"], "incorrect")
        self.assertIsNone(view["decision"]["suggested"])
        self.assertEqual(view["decision"]["reasonCode"], "fresh-item-used")
        self.assertEqual(view["decision"]["unknown"]["recognitionWithoutDemonstration"], ["谢谢"])
        with self.assertRaises(d.Conflict):
            b.advance(self.db, owner, "check", cmd)

    def test_no_carryover_for_same_character_in_different_words(self):
        owner = b.start(self.db, "neither")
        term = "面·noodle"
        ep = b.episode(self.db, owner, term, "noodle-training")
        check = b.issue(self.db, owner, ep, "noodle-training", "noodle-check", term)
        option = next(o["id"] for o in check["options"] if o["text"] == "noodle")
        d.ev.submit_response(
            self.db,
            owner,
            "",
            d.uid(),
            attempt_id=check["id"],
            current_binding=b.binding("noodle-training"),
            response=option,
        )
        rows = b.evidence(self.db, owner)
        a = b.occurrence("noodle", term)
        face = b.occurrence("face", "面·face")
        self.assertEqual(a["ranges"][0]["text"], face["ranges"][0]["text"])
        self.assertEqual(b.pack["sources"]["noodle"]["text"], "面条")
        self.assertEqual(b.pack["sources"]["face"]["text"], "见面")
        self.assertTrue(d.demonstrated(rows, owner, a["target"]))
        self.assertFalse(d.demonstrated(rows, owner, face["target"]))
        self.assertNotEqual(a["target"]["nodeId"], face["target"]["nodeId"])
        self.assertNotEqual(a["occurrenceId"], face["occurrenceId"])

    def test_owner_direction_and_sense_are_part_of_the_join(self):
        owner, _ = self.bridge()
        rows = b.evidence(self.db, owner)
        other = b.start(self.db, "neither")
        target = b.pack["targets"]["老师"]
        self.assertFalse(d.demonstrated(rows, other, target))
        for field, val in [("senseId", "other"), ("outputLanguage", "fr"), ("kind", "root")]:
            self.assertFalse(d.demonstrated(rows, owner, {**target, field: val}))

    def test_skip_stale_actions_and_invalid_choices(self):
        owner, cmd = self.bridge()
        with self.assertRaises(d.Conflict):
            b.advance(self.db, owner, "check", cmd)
        with self.assertRaises(d.Conflict):
            b.advance(self.db, owner, "help", {**cmd, "anchorId": "old-revision"})
        t = self.check(owner, cmd)
        with self.assertRaises(d.ev.EvaluationError):
            b.advance(self.db, owner, "answer", {**cmd, "attemptId": t["id"], "optionId": "thank you"})
        self.assertEqual(b.state(self.db, owner)["phase"], "checking")

    def test_hint_during_check_excluded_from_bridge_support(self):
        owner, cmd = self.bridge()
        t = self.check(owner, cmd)
        row = d.row_for(self.db, owner)
        d.ev.record_assistance(
            self.db,
            owner,
            "",
            d.uid(),
            episode_id=row["episode"],
            attempt_id=t["id"],
            kind="hint",
            current_binding=b.binding("s4"),
            delivered_support={"kind": "hint", "receiptId": "test-only"},
        )
        view, _ = self.answer(owner, cmd, t, "thank you")
        self.assertEqual(view["result"]["checkHelp"]["assistanceCondition"], "assisted")
        self.assertEqual(view["decision"]["known"], ["老师"])

    def test_compound_spans_cannot_become_per_term_support(self):
        owner, _ = self.bridge()
        row = self.db.execute(
            "SELECT id,payload FROM contextual_eval_attempts WHERE owner_user_id=?", (owner,)
        ).fetchone()
        trial = json.loads(row["payload"])
        trial["item"]["targetSpans"].append({"start": 0, "end": 1, "text": "她"})
        self.db.execute(
            "UPDATE contextual_eval_attempts SET payload=? WHERE id=?", (json.dumps(trial), row["id"])
        )
        self.assertEqual(b.evidence(self.db, owner), [])


if __name__ == "__main__":
    unittest.main()
