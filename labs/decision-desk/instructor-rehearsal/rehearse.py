"""Run the blind founder rehearsal or verify the shipped materials."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from time import monotonic

ROOT = Path(__file__).resolve().parent
CHOICES = {"1": "review_verb", "2": "review_roles", "3": "keep_reading"}


def load(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def require(condition, description):
    if not condition:
        raise SystemExit("Check failed: " + description)


def classify_card(item, events):
    """Return the recorded disposition and optional named-recipient score."""
    kinds = [event["type"] for event in events]
    if kinds == ["visit_missed"]:
        return "not_offered", None
    require(kinds in (["shown", "skip"], ["shown", "item_closed"], ["shown", "first_response"]),
            "one presentation followed by a single terminal event")
    if kinds[-1] == "skip":
        return "skip", None
    if kinds[-1] == "item_closed":
        return "no_response", None
    answer = events[-1]["answer"]
    if item["key"] is None:
        return "ambiguous", None
    return "answered", answer == item["key"]


def check(desk, assignment, replay):
    require(desk.is_file(), f"expected the existing Desk at {desk}")
    require(hashlib.sha256(desk.read_bytes()).hexdigest() == replay["desk_sha256"], "pinned Decision Desk bytes")
    practice = assignment["practice"]
    clue = practice["clue"]
    encoded = practice["text"].encode("utf-16-le")
    span = encoded[2 * clue["start"]:2 * clue["end"]].decode("utf-16-le")
    require(span == clue["text"], "exact practice occurrence")
    require(replay["source_revision"] == assignment["revision"] and replay["assignment_id"] == assignment["id"], "source binding")
    rephrase, reversal = assignment["held_out"]
    words = lambda item: Counter(item["text"].strip(".").split())
    require(rephrase["key"] == practice["key"] and words(reversal) == words(practice) and reversal["key"] != practice["key"], "contrast pair")
    events = replay["events"]
    require([e["t"] for e in events] == sorted(e["t"] for e in events), "event order")
    first = [e for e in events if e["type"] == "first_response"]
    require([e["item"] for e in first] == [practice["id"], rephrase["id"], reversal["id"]], "three first responses")
    shown = {e["item"]: e for e in events if e["type"] == "shown"}
    end = next(e["t"] for e in events if e["type"] == "practice_ended")
    require(shown[rephrase["id"]]["t"] - end == 48 * 3600, "simulated delay")
    for response, item in zip(first, [practice, rephrase, reversal]):
        aided = any(e["type"] == "lens_opened" and e["item"] == item["id"] and e["t"] < response["t"] for e in events)
        expected = ("assisted_match" if aided else "match") if response["answer"] == item["key"] else "mismatch"
        require(shown[item["id"]]["earlier_item_exposures"] == 0 and response["assisted"] == aided and response["status"] == expected, item["id"])
    cards = {item["id"]: item for item in [rephrase, reversal, assignment["ambiguity"]]}
    dispositions = []
    for attempt in replay["alternative_attempts"]:
        disposition, named_recipient_score = classify_card(cards[attempt["item"]], attempt["events"])
        require(disposition == attempt["expected"] and named_recipient_score is None, attempt["expected"])
        dispositions.append(disposition)
    require(Counter(dispositions) == Counter(["skip", "no_response", "not_offered", "ambiguous"]),
            "four distinct unscored alternatives")
    require(assignment["ambiguity"]["key"] is None and replay["founder_response"] is None and replay["student_outcomes"] is None, "unresolved and unobserved states")


def choice():
    print("1  Review the verb     2  Review who did what     3  Keep reading")
    while True:
        value = input("Your next five minutes [1/2/3]: ").strip()
        if value in CHOICES:
            return CHOICES[value]


def record(stream, phase, **fields):
    stream.write(json.dumps({"phase": phase, **fields}, ensure_ascii=False) + "\n")
    stream.flush()


def rehearse(desk, assignment, replay, stream):
    print("Founder rehearsal using a fictional assignment. Set aside the key and trace until prompted.")
    input("Press Enter when ready to see the ordinary marked assignment. ")
    before = monotonic()
    practice = assignment["practice"]
    print(assignment["context"], practice["text"], assignment["question"], sep="\n")
    print("Returned worksheet: Nora. Marked correct.")
    pre_choice = choice()
    pre_seconds = round(monotonic() - before, 2)
    record(stream, "ordinary", choice=pre_choice, seconds=pre_seconds)
    print("Ordinary-materials choice recorded.")
    after = monotonic()
    print(f"Open {desk} in a fresh browser tab. Leave the default Lebanese Arabic and English menus.")
    print("On the first note, click عطت. Inspect the gloss and English meaning line. Click Save this moment,")
    print("Back to the note, then نورا. Read the receipt. Stop before opening Another note or Word map.")
    input("Press Enter to reveal the authored follow-up and make your second decision. ")
    reveal = monotonic()
    print("SYNTHETIC REPLAY. The first correct answer followed Lens help. Saving expressed interest.")
    print("At simulated +48 h, each of the following notes was first seen, without a hint or feedback.")
    for item, response in zip(assignment["held_out"], [e for e in replay["events"] if e["type"] == "first_response"][1:]):
        print(item["text"], item["gloss"], f'First answer: {response["answer"]}. Answer key: {item["key"]}.', sep="\n")
    post_choice = choice()
    finished = monotonic()
    print("Did the trace make it faster for you to decide? y = yes, n = no, u = unsure.")
    speed = input("[y/n/u]: ").strip().lower()
    while speed not in {"y", "n", "u"}:
        speed = input("Enter y, n, or u: ").strip().lower()
    record(stream, "with_trace", choice=post_choice, changed=(post_choice != pre_choice),
           seconds_including_desk=round(finished - after, 2), seconds_from_delayed_reveal=round(finished - reveal, 2),
           self_reported_faster={"y": True, "n": False, "u": None}[speed])
    print("Your two decisions have been recorded. Repetition and order affect times.")
    print("Author's teaching choice for this replay:", replay["decision_for_this_fixture"])
    print("Nora fits the rephrasing. Choosing Nora again after the roles switch misses the new recipient.")
    print("Test that interpretation with another unseen role change; a single response can also be a guess.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--desk", type=Path, default=ROOT.parent / "Nabu-Decision-Desk.html")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--out", type=Path, help="new private JSONL file for two founder decisions; keep it outside the repository")
    args = parser.parse_args()
    assignment, replay = load("assignment.json"), load("replay.json")
    check(args.desk, assignment, replay)
    if args.check:
        print("Verified pinned Desk, exact clue, source binding, contrast pair, first responses, simulated 48-hour delay, four unscored alternatives and missing outcomes.")
        return
    try:
        with args.out.open("x", encoding="utf-8") as stream:
            rehearse(args.desk.resolve(), assignment, replay, stream)
    except FileExistsError:
        parser.error("Choose a new output filename to preserve the earlier decision.")


if __name__ == "__main__":
    main()
