"""Print all three recommendations and one help → exact return → fresh response trace."""

import argparse
import json
from contextlib import closing

import decision as d
from packs import select_pack


def replay(pack=None):
    b = d.Bridge(pack or select_pack())
    cases = {}
    with closing(d.connect(":memory:")) as db:
        d.initialize(db)
        for scenario in d.SCENARIOS:
            owner = b.start(db, scenario)
            cases[scenario] = b.state(db, owner)["decision"]
            if scenario == "teacher":
                cmd = {"runId": owner, "anchorId": b.occurrence(b.source, b.target)["occurrenceId"]}
                help_view = b.advance(db, owner, "help", cmd)
                returned = b.advance(db, owner, "return", cmd)
                check = b.advance(db, owner, "check", cmd)["check"]
                option = next(
                    v for v in check["options"] if v["text"] == b.pack["targets"][b.target]["meaning"]
                )
                done = b.advance(
                    db, owner, "answer", {**cmd, "attemptId": check["id"], "optionId": option["id"]}
                )
        return {
            "states": cases,
            "walkthrough": {
                "earlierGloss": help_view["gloss"],
                "returnedTo": returned["anchor"],
                "check": check,
                "observed": done["result"],
                "nextDecision": done["decision"],
            },
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--language", default="zh-CN")
    group.add_argument("--pack")
    args = parser.parse_args()
    try:
        pack = select_pack(args.language, args.pack)
    except (ValueError, TypeError, KeyError, OSError, RecursionError) as error:
        parser.error("Cannot read authored pack: " + str(error))
    print(json.dumps(replay(pack), ensure_ascii=False, indent=2))
