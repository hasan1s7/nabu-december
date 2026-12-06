"""Local ASGI + SQLite + actual Circuit client. Only temporary local app instances are accepted."""
import argparse
import contextlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import secrets
import sqlite3
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

ORIGIN = "http://testserver"
AUTHORED = "Mira lent Jo the blue atlas. Jo returned the blue atlas."
HERE = Path(__file__).resolve().parent

def git(root, *args):
    return subprocess.check_output(["git", "-C", root, *args], text=True).strip()

def uid():
    return str(uuid4())

def ok(response, status=200):
    if response.status_code != status:
        raise AssertionError(f"{response.request.url.path} gave {response.status_code}, expected {status}")
    return response.json()

def run(root, db_path, record):
    sys.path.insert(0, str(root))
    os.environ.update(NABU_BACKUP_ENABLED="false", NABU_DB=str(db_path), NABU_ORIGIN=ORIGIN)
    from fastapi.testclient import TestClient
    from server import create_app
    make_app = lambda: create_app(db_path, ORIGIN, invite="", translation_key="")
    app = make_app()
    handles = ["fixture_a", "fixture_b"]
    passwords = [secrets.token_urlsafe(32) for _ in handles]
    with contextlib.ExitStack() as scope:
        def open_client(app):
            return scope.enter_context(TestClient(app, headers={"Origin": ORIGIN}))

        def identify(client, path, i):
            result = ok(client.post(path, json={"handle":handles[i], "password":passwords[i]}), 201 if path.endswith("register") else 200)
            client.headers.update({"X-CSRF-Token":result["csrf"], "X-Nabu-Account":result["user"]["id"]})
            return result["user"]["id"]

        clients = [open_client(app), open_client(app)]
        owners = [identify(client, "/api/register", i) for i,client in enumerate(clients)]
        def rows(table, key):
            with sqlite3.connect(db_path) as db:
                return [db.execute(f"SELECT count(*) FROM {table} WHERE {key}=?", (owner,)).fetchone()[0] for owner in owners]

        def intake(client, start, length):
            return ok(client.post("/api/circuit/intake", json={"requestId":uid(), "language":"en", "text":AUTHORED,
                "title":"The borrowed atlas", "selectionStart":start, "selectionEnd":start+length}))["source"]

        def keep_request(source, request_id):
            return {"requestId":request_id, "contentId":source["contentId"], "mode":"reference"}

        def concurrent_keep(commands):
            barrier = Barrier(2, timeout=10)
            def deliver(i):
                barrier.wait()
                return ok(clients[i].post("/api/circuit/keep", json=commands[i]))
            with ThreadPoolExecutor(max_workers=2) as pool:
                return list(pool.map(deliver, [0,1]))

        def observations(client):
            saved = ok(client.get("/api/circuit/saved"))["items"]
            events = ok(client.get("/api/content-progress"))["events"]
            return sorted(item["contentId"] for item in saved), sorted((e["contentId"],e["version"],e["id"]) for e in events)

        shared = [intake(c, AUTHORED.index("blue atlas"),len("blue atlas")) for c in clients]
        record("Both accounts intake the same anchored source", True,
               shared[0]["contentId"] == shared[1]["contentId"] and shared[0]["offset"] == shared[1]["offset"])
        shared_command = keep_request(shared[0],uid())
        receipts = concurrent_keep([shared_command, shared_command])
        record("Concurrent shared occurrence, same idempotency ID scoped per owner", [1,1], rows("content_events","user_id"))
        distinct = [intake(clients[0],0,4),intake(clients[1], AUTHORED.rindex("blue atlas"),len("blue atlas"))]
        record("Different selected occurrences have different IDs", 3, len({source["contentId"] for source in [shared[0], *distinct]}))
        distinct_commands = [keep_request(s,uid()) for s in distinct]
        concurrent_keep(distinct_commands)
        record("Retry returns original save receipt", True, ok(clients[0].post("/api/circuit/keep",json=shared_command)) == receipts[0])
        readings = [observations(c) for c in clients]
        expected_ids = [sorted([shared[0]["contentId"],s["contentId"]]) for s in distinct]
        expected_events = [sorted([(shared[0]["contentId"],1,shared_command["requestId"]),(s["contentId"],1,cmd["requestId"])])
                           for s,cmd in zip(distinct,distinct_commands)]
        record("Saved view matches each account's two exact occurrence IDs", [True,True], [v[0] == ids for v,ids in zip(readings,expected_ids)])
        record("Event stream matches exact version and command once per account", [True,True], [v[1] == events for v,events in zip(readings,expected_events)])
        record("Persisted keep rows by account after different saves and retry", [2,2], rows("content_events","user_id"))
        record("Two private source rows per account", [2,2], rows("circuit_inputs","owner_user_id"))

        body = {"requestId":uid(), "sourceRef":{k:distinct[0][k] for k in ("contentId","version","language")},
                "text":"Mira gave Mira the atlas.", "reason":"Two occurrences now match"}
        record("B cannot revise A's private source through the app API",404,
               clients[1].post("/api/circuit/sources/revise",json=body).status_code)
        revised = ok(clients[0].post("/api/circuit/sources/revise",json=body))
        record("Ambiguous revised selection requires review", ["needs-review",2,True],
               [revised["revision"]["anchor"]["status"],revised["source"]["revisionNumber"],revised["contentId"] != distinct[0]["contentId"]])
        record("Keeping the unresolved revision is rejected",422,clients[0].post("/api/circuit/keep",json=keep_request(revised["source"],uid())).status_code)
        record("Old source version and evidence identity preserved", True, observations(clients[0])==readings[0])
        with sqlite3.connect(db_path) as db:
            schema_version = db.execute("PRAGMA user_version").fetchone()[0]
        record("Logout invalidates both local sessions", [0,0], logout(clients,rows))
        record("Signed-out app read denied", 401,clients[0].get("/api/circuit/saved").status_code)
        reopened = make_app()
        clients = [open_client(reopened), open_client(reopened)]
        for i,client in enumerate(clients):
            identify(client, "/api/login",i)
        record("Fresh app instance and re-login recover exact saved records and events", [True,True],
               [observations(client)==prior for client,prior in zip(clients,readings)])

        def b_projection():
            export=ok(clients[1].get("/api/circuit/export"))
            return {k:v for k,v in export.items() if k!="exportedAt"}
        b_before=b_projection()
        child = subprocess.Popen(["node", str(HERE / "hold-read.mjs"), str(root)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        try:
            def send(value):
                child.stdin.write(json.dumps(value) + "\n")
                child.stdin.flush()
            send({"actor":{"userId":owners[0],"tenantId":None}, "contentId":distinct[0]["contentId"]})
            request = json.loads(child.stdout.readline())
            if request["path"]!="/snapshot":
                raise AssertionError("unexpected client route")
            reply = ok(clients[0].post("/api/circuit/snapshot",json=request["body"]))
            cleared = ok(clients[0].request("DELETE","/api/circuit/history",json={"confirm":"delete-circuit-history"}))
            send({"reply": reply})
            late = json.loads(child.stdout.readline())
            child.stdin.close()
            if child.wait(timeout=10) != 0:
                raise AssertionError("client reset probe failed")
            record("Client explicitly reset before delayed real snapshot is delivered", {"aborted":True,"callbackApplied":False,"outcome":"CIRCUIT_STALE"},late)
        finally:
            if child.poll() is None:
                child.kill()
                child.wait()
        record("A cleared sources while B retained both", [0,2], rows("circuit_inputs","owner_user_id"))
        record("Circuit reset intentionally retained both owners' saved events", [True,[2,2]], [cleared["retainsEvidence"],rows("content_events","user_id")])
        record("B export, visible items and event IDs unchanged across A reset", True, b_projection()==b_before and observations(clients[1])==readings[1])
        record("Cleanup revokes re-opened sessions", [0,0], logout(clients,rows))
        return schema_version

def logout(clients,rows):
    for client in clients:
        ok(client.post("/api/logout",json={}))
    return rows("sessions","user_id")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("checkout", type=Path)
    parser.add_argument("--sha",required=True)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    root=args.checkout.resolve()
    actual=git(root,"rev-parse","HEAD")
    if len(args.sha)!=40 or actual!=args.sha or git(root,"status","--porcelain","--untracked-files=no"):
        parser.error("Supply a clean tracked source checkout at the exact 40-character test SHA")
    receipt={"environment":"local in-process ASGI, SQLite temporary file, controlled delayed Node transport",
             "testedSha":actual,"packageHash":None,"python":platform.python_version(),"sqlite":sqlite3.sqlite_version,
             "node":subprocess.check_output(["node","--version"],text=True).strip(),
             "packages":{p:importlib.metadata.version(p) for p in ["fastapi","starlette","httpx"]},"matrix":[]}
    def record(assertion,expected,actual):
        passed=expected==actual
        receipt["matrix"].append({"assertion":assertion,"expected":expected,"observed":actual,"status":"PASS" if passed else "FAIL"})
        if not passed:
            raise AssertionError(assertion)
    try:
        with tempfile.TemporaryDirectory() as folder:
            receipt["localSchemaPragmaUserVersion"]=run(root,Path(folder)/"fixture.db",record)
        receipt["status"]="PASS"
    except Exception as e:
        receipt["status"]="FAIL"
        receipt["errorType"]=type(e).__name__
        raise
    finally:
        args.output.write_text(json.dumps(receipt, indent=2)+"\n")

if __name__=="__main__":
    main()
