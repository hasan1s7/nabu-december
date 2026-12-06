"""Read-only release preflight. Consult README.md for installation and staging gates."""
import argparse
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
REPO = "hasan1s7/nabu-december"
RC = "release/nabu-audit-candidate"

def require(value, message):
    if not value:
        raise ValueError(message)

def verify_ledger():
    ledger = json.loads((ROOT / "ledger.json").read_text(encoding="utf-8"))
    ids = set()
    for row in ledger["gates"]:
        require(row["id"] not in ids, "duplicate gate")
        ids.add(row["id"])
        require(row["status"] in {"PASS", "FAIL", "BLOCKED"}, "invalid status")
        require(all(row[k] for k in ("environment", "assertion", "observed", "receipt", "scope")), "incomplete gate")
        for key, length in (("tested_sha", 40), ("package_sha256", 64)):
            value = row[key]
            require(value is None or re.fullmatch("[0-9a-f]{%s}" % length, value), f"invalid {key}")
        if row["scope"] == "release" and row["status"] == "PASS":
            require(ledger["release_candidate_sha"] and row["tested_sha"] == ledger["release_candidate_sha"], "cross-build pass")
            if row["id"] == "chrome":
                require(ledger["release_package_sha256"] and row["package_sha256"] == ledger["release_package_sha256"], "package mismatch")
    mandatory = {"reconciliation", "locked-software", "executed-ci", "chrome", "live-supabase", "integrated-rerun"}
    release = {row["id"]: row for row in ledger["gates"] if row["scope"] == "release"}
    require(mandatory <= set(release), "missing release gate")
    ready = all(release[g]["status"] == "PASS" for g in release)
    require(ledger["verdict"] == ("RELEASE-READY FOR REVIEW" if ready else "NOT RELEASE-READY"), "verdict/ledger mismatch")
    print(f"{len(ids)} distinct gate and diagnostic rows. {ledger['verdict']}")
    return ledger

def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()

def api(path, pages=False):
    command = ["gh", "api"]
    if pages:
        command.extend(["--paginate", "--slurp"])
    command.append(f"/repos/{REPO}{path}")
    return json.loads(subprocess.check_output(command, text=True))

def preflight(ledger, sha):
    require(re.fullmatch("[0-9a-f]{40}", sha), "supply a full lowercase Git SHA")
    require(sha not in ledger["historical_and_checkpoint_shas"], "supplied historical or evidence-only SHA")
    repo = api("")
    require(repo["full_name"] == REPO and repo["private"] and repo["permissions"]["push"], "private write-enabled repository mismatch")
    require(api("/git/ref/heads/" + RC)["object"]["sha"] == sha, "candidate branch differs")
    require(git("rev-parse","HEAD") == sha and not git("status","--porcelain"), "need clean candidate checkout")
    print(f"Private ref and clean checkout agree at {sha}. Confirm Patrick's chosen editable runtime in the source provenance.")

def ci(sha):
    require(re.fullmatch("[0-9a-f]{40}", sha), "supply a full lowercase Git SHA")
    runs = [run for page in api(f"/actions/runs?head_sha={sha}&per_page=100", True) for run in page["workflow_runs"] if run["head_sha"] == sha]
    acceptable = []
    for run in runs:
        jobs = [job for page in api(f"/actions/runs/{run['id']}/jobs?per_page=100", True) for job in page["jobs"]]
        for job in jobs:
            steps = [step["name"] for step in job.get("steps", []) if step.get("conclusion") == "success" and step.get("started_at") and step.get("completed_at")]
            print(json.dumps({"sha": sha, "workflow": run["name"], "run": run["id"], "job": job["id"], "conclusion": job.get("conclusion"), "successful_steps": steps}))
            required = {"Install pinned project dependencies", "Build shared application and extension", "Verify the integrated source"}
            if run["path"].split("@")[0] == ".github/workflows/nabu-release-quality.yml" and run.get("conclusion") == "success" and job["name"] == "software" and job.get("conclusion") == "success" and required.issubset(steps):
                acceptable.append((run["id"], job["id"]))
        if not jobs:
            print(json.dumps({"sha": sha, "run": run["id"], "jobs": 0, "conclusion": run.get("conclusion")}))
    require(acceptable, "no qualifying executed software job on supplied SHA")
    print("Matching executed workflow/job pairs:", acceptable)
    print("Inspect the checkout step and test artifact for this run before entering a CI PASS.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--candidate", metavar="FULL_SHA", help="verify the newly nominated private ref and local checkout")
    group.add_argument("--ci", metavar="FULL_SHA", help="list executed CI jobs and reject a missing or zero-job gate")
    args = parser.parse_args()
    ledger = verify_ledger()
    if args.candidate:
        preflight(ledger, args.candidate)
    if args.ci:
        ci(args.ci)

if __name__ == "__main__":
    try:
        main()
    except (ValueError, subprocess.CalledProcessError, OSError) as error:
        sys.exit(f"Gate open: {error}")
