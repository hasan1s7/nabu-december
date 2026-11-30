"""A single-sentence policy over exact, synthetic contextual-recognition records."""

import json
import sqlite3
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parents[1]))
from backend import contextual_evaluation as ev

SCENARIOS = ("teacher", "neither", "both")
STUDY = "local-sentence-bridge-v1"
SCOPE = ""
POLICY = "one-demonstrated-neighbour-v1"


class Conflict(ValueError):
    pass


def uid():
    return str(uuid.uuid4())


def connect(path):
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize(db):
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS pilot_runs (
          owner TEXT PRIMARY KEY REFERENCES users(id), scenario TEXT NOT NULL,
          phase TEXT NOT NULL DEFAULT 'offer', episode TEXT, attempt TEXT);
    """
        + ev.SCHEMA
    )


def row_for(db, owner):
    row = db.execute("SELECT * FROM pilot_runs WHERE owner=?", (owner,)).fetchone()
    if row is None:
        raise Conflict("This fictional run has expired. Start a new replay.")
    return row


def demonstrated(rows, owner, target):
    return [
        r
        for r in rows
        if r["owner"] == owner
        and r["target"] == target
        and r["kind"] == "contextual-recognition"
        and r["outcome"] == "correct"
        and r["fresh"]["differentSourceText"] is True
        and r["fresh"]["previouslyIssuedInScope"] is False
        and r["checkHelp"]["assistanceCondition"] == "no-recorded-assistance"
    ]


class Bridge:
    def __init__(self, pack):
        self.pack = pack
        self.source = pack["bridge"]
        self.anchor = pack["anchor"]
        self.target = pack["target"]
        self.fresh = pack["fresh"]
        self.language = pack["targets"][self.target]["language"]
        self.help_language = pack["targets"][self.target]["outputLanguage"]
        self.by_node = {v["nodeId"]: k for k, v in pack["targets"].items()}

    def occurrence(self, source, term):
        return self.pack["occurrences"][source + "|" + term]

    def binding(self, source):
        s = self.pack["sources"][source]
        return {
            "documentId": source,
            "revision": 1,
            "sourceHash": s["sourceHash"],
            "sourceRef": {"contentId": s["revisionId"], "version": 1, "language": s["language"]},
        }

    def episode(self, db, owner, term, source):
        o = self.occurrence(source, term)
        return ev.begin_episode(
            db,
            owner,
            SCOPE,
            uid(),
            binding=self.binding(source),
            language=self.language,
            output_language=self.help_language,
            construction_id=o["target"]["nodeId"],
            modality="reading",
            source_text=self.pack["sources"][source]["text"],
            target_spans=o["ranges"],
            study_id=STUDY,
            assessment_mode="synthetic-fixture",
        )["episode"]["id"]

    def issue(self, db, owner, ep, training, source, term):
        o = self.occurrence(source, term)
        target = o["target"]
        distractors = self.pack["choices"][term]
        item = {
            "id": source,
            "version": 1,
            "language": self.language,
            "outputLanguage": self.help_language,
            "modality": "reading",
            "constructionId": target["nodeId"],
            "target": target,
            "occurrence": o,
            "sourceId": source,
            "text": self.pack["sources"][source]["text"],
            "targetSpans": o["ranges"],
            "responseType": "choice",
            "prompt": self.pack.get("prompt") or "What does the highlighted part mean here?",
            "reviewStatus": "synthetic-fixture",
            "options": [{"id": str(i), "text": v} for i, v in enumerate([target["meaning"], *distractors])],
            "answerKey": ["0"],
            "provenance": {
                "policy": POLICY,
                "pack": self.pack["pack"],
                "source": self.pack["sources"][source]["provenance"],
            },
        }
        return ev.issue_assessment(
            db,
            owner,
            SCOPE,
            uid(),
            episode_id=ep,
            phase="immediate",
            current_binding=self.binding(training),
            item_bank=[item],
        )["attempt"]

    def start(self, db, scenario):
        if not isinstance(scenario, str) or scenario not in SCENARIOS:
            raise Conflict("Choose a fixture state.")
        owner = uid()
        db.execute("INSERT INTO users VALUES(?)", (owner,))
        db.execute("INSERT INTO pilot_runs(owner,scenario) VALUES(?,?)", (owner, scenario))
        for term in {"teacher": [self.anchor], "neither": [], "both": [self.anchor, self.target]}[scenario]:
            ep = self.episode(db, owner, term, self.source)
            source = self.pack["seeds"][term]
            check = self.issue(db, owner, ep, self.source, source, term)
            option = next(o for o in check["options"] if o["text"] == self.pack["targets"][term]["meaning"])
            ev.submit_response(
                db,
                owner,
                SCOPE,
                uid(),
                attempt_id=check["id"],
                current_binding=self.binding(self.source),
                response=option["id"],
            )
        # The sentence card includes its translation before the optional term gloss.
        if scenario == "teacher":
            ep = self.episode(db, owner, self.target, self.source)
            db.execute("UPDATE pilot_runs SET episode=? WHERE owner=?", (ep, owner))
            self.help_receipt(db, owner, ep, "source-support")
        return owner

    def help_receipt(self, db, owner, ep, kind):
        request = str(uuid.uuid5(uuid.UUID(ep), kind))
        return ev.record_assistance(
            db,
            owner,
            SCOPE,
            request,
            episode_id=ep,
            current_binding=self.binding(self.source),
            kind=kind,
            delivered_support={
                "kind": kind,
                "receiptId": request,
                "basis": "server-delivered-support",
                "occurrenceId": self.occurrence(self.source, self.target)["occurrenceId"],
            },
        )["receipt"]

    def evidence(self, db, owner):
        rows = db.execute(
            """SELECT a.payload AS trial, a.episode_id, r.payload FROM contextual_eval_responses r
             JOIN contextual_eval_attempts a ON a.owner_user_id=r.owner_user_id AND a.scope=r.scope AND a.id=r.attempt_id
             JOIN contextual_eval_episodes e ON e.owner_user_id=a.owner_user_id AND e.scope=a.scope AND e.id=a.episode_id
             WHERE r.owner_user_id=? AND r.scope=? AND e.study_id=? ORDER BY r.received_at, r.rowid""",
            (owner, SCOPE, STUDY),
        )
        observations = []
        for row in rows:
            trial = json.loads(row["trial"])
            response = json.loads(row["payload"])
            item = trial["item"]
            o = item["occurrence"]
            result = response["result"]
            # Admit only the item bank's exact occurrence, sense, direction, and single highlighted span.
            canonical = self.pack["occurrences"].get(
                item["sourceId"] + "|" + self.by_node.get(item["constructionId"], "")
            )
            if (
                canonical != o
                or item["target"] != o["target"]
                or item["constructionId"] != o["target"]["nodeId"]
                or item["language"] != o["language"]
                or item["outputLanguage"] != o["target"]["outputLanguage"]
                or item["responseType"] != "choice"
                or item["modality"] != "reading"
                or len(item["targetSpans"]) != 1
                or item["targetSpans"][0]["text"] != o["ranges"][0]["text"]
                or any(item["targetSpans"][0][k] != o["ranges"][0][k] for k in ("start", "end"))
                or self.pack["sources"][o["sourceId"]]["sourceHash"] != response["itemSourceHash"]
                or item["text"] != self.pack["sources"][o["sourceId"]]["text"]
                or item["provenance"]["pack"] != self.pack["pack"]
                or result["synthetic"] is not True
            ):
                continue
            prior = [
                json.loads(r[0])
                for r in db.execute(
                    """SELECT payload FROM contextual_eval_receipts
              WHERE owner_user_id=? AND episode_id=? AND attempt_id IS NULL ORDER BY recorded_at,rowid""",
                    (owner, row["episode_id"]),
                )
            ]
            observations.append(
                {
                    "owner": owner,
                    "id": response["id"],
                    "target": item["target"],
                    "source": o,
                    "kind": "contextual-recognition",
                    "outcome": result["outcome"],
                    "at": response["receivedAt"],
                    "choice": next(
                        (v["text"] for v in item["options"] if v["id"] == response["response"]), None
                    ),
                    "itemKey": response["itemKey"],
                    "provenance": {
                        **item["provenance"],
                        "scorer": result["scorer"],
                        "evaluationPolicy": ev.POLICY_VERSION,
                        "sourceHash": response["itemSourceHash"],
                    },
                    "practiceHelp": prior,
                    "checkHelp": result["assistance"],
                    "fresh": trial["freshness"],
                    "independentCertification": False,
                    "synthetic": True,
                }
            )
        return observations

    def decide(self, rows, owner):
        terms = self.pack["indexedTerms"]
        support = {t: demonstrated(rows, owner, self.pack["targets"][t]) for t in terms}
        known = [t for t in terms if support[t]]
        pending = [t for t in terms if not support[t]]
        result = {
            "policy": POLICY,
            "suggested": None,
            "reasonCode": None,
            "why": "",
            "known": [self.pack["targets"][t]["form"] for t in known],
            "unknown": {
                "recognitionWithoutDemonstration": [self.pack["targets"][t]["form"] for t in pending],
                "recall": "not assessed",
                "production": "not assessed",
            },
        }
        if not pending:
            result.update(
                reasonCode="both-demonstrated",
                why="Both indexed senses already have a correct contextual recognition response.",
            )
        elif not known:
            result.update(
                reasonCode="no-demonstrated-neighbour",
                why="Neither indexed term has a recognition anchor in this sentence.",
            )
        elif len(pending) != 1:
            result.update(
                reasonCode="multiple-unknowns", why="This sentence has more than one untested neighbour."
            )
        elif pending[0] != self.target:
            result.update(
                reasonCode="no-fresh-item",
                why="The remaining term has no authored follow-up check in this pack.",
            )
        else:
            t = pending[0]
            already_tried = any(
                r["owner"] == owner
                and r["target"] == self.pack["targets"][t]
                and r["itemKey"] == self.fresh + "@1"
                for r in rows
            )
            if already_tried:
                result.update(
                    reasonCode="fresh-item-used",
                    why="Recognition of "
                    + self.pack["targets"][t]["form"]
                    + " remains uncertain. This replay has used its fresh item.",
                )
                return result
            result.update(
                reasonCode="one-unconfirmed-neighbour",
                why=f"Susan recognized {self.pack['targets'][known[0]]['form']} in a reading check. {self.pack['targets'][t]['form']} is the other indexed term and lacks a successful check.",
                suggested={
                    "term": self.pack["targets"][t],
                    "source": self.pack["sources"][self.source],
                    "occurrence": self.occurrence(self.source, t),
                    "bridgeOccurrence": self.occurrence(self.source, known[0]),
                    "evidenceIds": [r["id"] for r in support[known[0]]],
                },
            )
        return result

    def state(self, db, owner):
        run = row_for(db, owner)
        view = {
            "scenario": run["scenario"],
            "phase": run["phase"],
            "runId": owner,
            "language": self.language,
            "helpLanguage": self.help_language,
        }
        if run["phase"] == "checking":
            attempt = ev.get_attempt(db, owner, SCOPE, run["attempt"])["attempt"]
            view["anchorId"] = self.occurrence(self.source, self.target)["occurrenceId"]
            view["promptLanguage"] = self.help_language if self.pack.get("prompt") else "en"
            view["check"] = {k: attempt[k] for k in ("id", "prompt", "options", "targetSpans", "sourceText")}
            return view
        rows = self.evidence(db, owner)
        view["decision"] = self.decide(rows, owner)
        view["anchor"] = self.occurrence(self.source, self.target)
        view.update(
            text=self.pack["sources"][self.source]["text"],
            sourceId=self.source,
            translation=self.pack["translation"],
            knownLabel=self.pack["targets"][self.anchor]["form"],
        )
        if run["phase"] == "help":
            view["gloss"] = self.pack["targets"][self.target]["meaning"]
        if run["phase"] == "done":
            view["checkText"] = self.pack["sources"][self.fresh]["text"]
            view["result"] = next(r for r in rows if r["itemKey"] == self.fresh + "@1")
        return view

    def advance(self, db, owner, action, body):
        run = row_for(db, owner)
        current = run["phase"]
        phases = {
            "help": ("offer", "help"),
            "return": ("help", "returned"),
            "check": ("returned", "checking"),
            "answer": ("checking", "done"),
        }
        if action not in phases or run["episode"] is None or body.get("runId") != owner:
            raise Conflict("This action has no active recommendation.")
        before, after = phases[action]
        if current not in (before, after):
            raise Conflict("The run has changed. Reload the current step.")
        if body.get("anchorId") != self.occurrence(self.source, self.target)["occurrenceId"]:
            raise Conflict("This occurrence belongs to another source or revision.")
        if action == "answer":
            if body.get("attemptId") != run["attempt"]:
                raise Conflict("The response belongs to another check.")
            # The same immutable response can be safely acknowledged a second time.
            ev.submit_response(
                db,
                owner,
                SCOPE,
                str(uuid.uuid5(uuid.UUID(run["attempt"]), "answer")),
                attempt_id=run["attempt"],
                current_binding=self.binding(self.source),
                response=body.get("optionId"),
            )
        elif current == after:
            return self.state(db, owner)
        elif action == "help":
            self.help_receipt(db, owner, run["episode"], "gloss")
        elif action == "check":
            attempt = self.issue(db, owner, run["episode"], self.source, self.fresh, self.target)
            db.execute("UPDATE pilot_runs SET attempt=? WHERE owner=?", (attempt["id"], owner))
        db.execute("UPDATE pilot_runs SET phase=? WHERE owner=?", (after, owner))
        return self.state(db, owner)
