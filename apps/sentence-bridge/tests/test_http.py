from concurrent.futures import ThreadPoolExecutor
import json
import sys
import unittest
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from run import serve


class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.server = serve(Path(cls.temp.name) / "runs.sqlite", 0)
        cls.addClassCleanup(cls.server.server_close)
        th = Thread(target=cls.server.serve_forever, daemon=True)
        th.start()
        cls.addClassCleanup(th.join)
        cls.addClassCleanup(cls.server.shutdown)

    def request(self, path, payload=None, cookie=None, **headers):
        conn = HTTPConnection(self.server.authority, timeout=5)
        try:
            if payload is not None:
                headers = {
                    "Content-Type": "application/json",
                    "Origin": "http://" + self.server.authority,
                    **headers,
                }
            if cookie:
                headers["Cookie"] = cookie
            conn.request(
                "GET" if payload is None else "POST",
                path,
                body=json.dumps(payload) if payload is not None else None,
                headers=headers,
            )
            res = conn.getresponse()
            raw = res.read()
            body = json.loads(raw) if "application/json" in res.getheader("Content-Type") else raw
            return res.status, dict(res.getheaders()), body
        finally:
            conn.close()

    def session(self):
        code, headers, state = self.request("/api/replay", {"scenario": "teacher"})
        self.assertEqual(code, 200)
        cookie = headers["Set-Cookie"]
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        cookie = cookie.split(";")[0]
        self.assertNotIn(cookie.split("=")[1], json.dumps(state))
        return cookie, state

    def test_loopback_host_origin_and_minimal_assets(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        status, headers, html = self.request("/")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertIn("script-src 'self';", headers["Content-Security-Policy"])
        self.assertNotIn(b"<script>", html)
        self.assertNotIn(b"fonts.googleapis.com", html)
        self.assertEqual(self.request("/fixture.json")[0], 404)
        self.assertEqual(self.request("/api/state", Host="example.invalid")[0], 403)
        for origin in ("null", "http://example.invalid", ""):
            self.assertEqual(self.request("/api/replay", {"scenario": "both"}, Origin=origin)[0], 403)
        self.assertEqual(
            self.request("/api/replay", {"scenario": "both"}, **{"Content-Type": "text/plain"})[0], 400
        )
        self.assertEqual(self.request("/api/replay", {"scenario": "x" * 4050})[0], 400)

    def test_no_session_substitution_or_stale_commands(self):
        a, one = self.session()
        b, two = self.session()
        cmd = {"runId": one["runId"], "anchorId": one["anchor"]["occurrenceId"]}
        self.assertEqual(self.request("/api/help", cmd, b)[0], 409)
        self.assertEqual(self.request("/api/help", cmd)[0], 403)
        self.assertEqual(self.request("/api/help", cmd, a)[0], 200)
        self.assertEqual(self.request("/api/state", cookie=b)[2]["phase"], "offer")
        self.assertEqual(self.request("/api/state", cookie=a)[2]["phase"], "help")
        self.assertEqual(self.request("/api/replay", {"scenario": "both", "runId": two["runId"]}, b)[0], 200)
        self.assertEqual(self.request("/api/state", cookie=b)[2], {"phase": "unstarted"})
        self.assertEqual(self.request("/api/replay", {"scenario": "both", "runId": two["runId"]}, b)[0], 409)

    def test_check_payload_and_immutable_response(self):
        cookie, state = self.session()
        cmd = {"runId": state["runId"], "anchorId": state["anchor"]["occurrenceId"]}
        for action in ("help", "return", "check"):
            code, _, checking = self.request("/api/" + action, cmd, cookie)
            self.assertEqual(code, 200)
        self.assertEqual(self.request("/api/state", cookie=cookie)[2], checking)
        self.assertEqual(set(checking["check"]), {"id", "prompt", "options", "targetSpans", "sourceText"})
        self.assertNotIn("decision", checking)
        trial = checking["check"]
        option, other, _ = trial["options"]
        answer = {**cmd, "attemptId": trial["id"], "optionId": option["id"]}
        ok, _, done = self.request("/api/answer", answer, cookie)
        self.assertEqual(ok, 200)
        self.assertEqual(self.request("/api/answer", answer, cookie)[2], done)
        self.assertEqual(self.request("/api/answer", {**answer, "optionId": other["id"]}, cookie)[0], 409)
        self.assertEqual(self.request("/api/state", cookie=cookie)[2], done)


    def test_pack_selection_abstention_and_isolation(self):
        cookie, chinese = self.session()
        self.assertIn(b"sw", self.request("/packs")[2])
        sw = "?source=SW&output=en"
        self.assertEqual(self.request("/api/state" + sw, cookie=cookie)[2], {"phase": "unstarted"})
        code, headers, state = self.request("/api/replay" + sw, {"scenario": "teacher"}, cookie)
        self.assertEqual(code, 200)
        self.assertEqual(state["language"], "sw")
        all_cookies = cookie + "; " + headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.request("/api/state", cookie=all_cookies)[2]["runId"], chinese["runId"])
        self.assertEqual(self.request("/api/state" + sw, cookie=all_cookies)[2]["runId"], state["runId"])
        cmd = {"runId": chinese["runId"], "anchorId": chinese["anchor"]["occurrenceId"]}
        self.assertEqual(self.request("/api/help" + sw, cmd, all_cookies)[0], 409)
        missing = "?source=sw&output=fr"
        self.assertEqual(self.request("/api/state" + missing)[2]["decision"]["reasonCode"], "content-unavailable")
        self.assertIn(b"No suggestion", self.request("/" + missing)[2])
        self.assertEqual(self.request("/api/replay" + missing, {"scenario": "teacher"})[0], 409)
        self.assertEqual(self.request("/api/state?source=sw")[0], 400)
        self.assertEqual(self.request("/api/state", Origin="http://other.invalid", cookie=all_cookies)[0], 403)

    def test_command_validation_and_concurrent_delivery(self):
        cookie, state = self.session()
        cmd = {"runId": state["runId"], "anchorId": state["anchor"]["occurrenceId"]}
        self.assertEqual(self.request("/api/help", {**cmd, "score": "correct"}, cookie)[0], 400)
        self.assertEqual(self.request("/api/help", {**cmd, "anchorId": []}, cookie)[0], 400)
        for action in ("help", "return", "check"):
            with ThreadPoolExecutor(2) as workers:
                responses = list(workers.map(lambda _: self.request("/api/" + action, cmd, cookie), range(2)))
            self.assertEqual([r[0] for r in responses], [200, 200])
            self.assertEqual(responses[0][2], responses[1][2])
        trial = responses[0][2]["check"]
        wrong = next(o["id"] for o in trial["options"] if o["text"] == "goodbye")
        answer = {**cmd, "attemptId": trial["id"], "optionId": wrong}
        with ThreadPoolExecutor(2) as workers:
            responses = list(workers.map(lambda _: self.request("/api/answer", answer, cookie), range(2)))
        self.assertEqual([r[0] for r in responses], [200, 200])
        self.assertEqual(responses[0][2], responses[1][2])
        self.assertEqual(responses[0][2]["result"]["outcome"], "incorrect")
