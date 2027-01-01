"""Verificação em dois passos da equipa do backoffice."""
import io
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import app
import staff_2fa_v2 as f2


def call(method, path, body=None, cookie="", csrf="", visitor="203.0.113.9"):
    raw = json.dumps(body or {}).encode()
    env = {"REQUEST_METHOD": method, "PATH_INFO": path, "QUERY_STRING": "",
           "wsgi.input": io.BytesIO(raw), "CONTENT_LENGTH": str(len(raw)),
           "CONTENT_TYPE": "application/json", "REMOTE_ADDR": "10.0.0.1",
           "HTTP_X_FORWARDED_FOR": visitor, "wsgi.url_scheme": "https"}
    if cookie:
        env["HTTP_COOKIE"] = cookie
    if csrf:
        env["HTTP_X_CSRF_TOKEN"] = csrf
    out = {}

    def start(status, headers):
        out["status"] = int(status.split()[0])
        out["cookies"] = [v for k, v in headers if k.lower() == "set-cookie"]

    data = b"".join(app.application(env, start))
    try:
        out["json"] = json.loads(data or b"{}")
    except ValueError:
        out["json"] = {}
    return out


def cookie_value(resp, name):
    for c in resp["cookies"]:
        if c.startswith(name + "="):
            return c.split(";")[0].split("=", 1)[1]
    return ""


class TotpTests(unittest.TestCase):
    def test_rfc6238_vector(self):
        # RFC 6238, SHA1, segredo "12345678901234567890", T=59 → 94287082 (8 dígitos) → 287082
        secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
        self.assertEqual(f2.code_now(secret, 59), "287082")

    def test_window_and_replay(self):
        secret = f2.new_secret()
        now = 1_800_000_000
        step = f2.match_step(secret, f2.code_now(secret, now - 30), now)
        self.assertEqual(step, now // 30 - 1)
        self.assertIsNone(f2.match_step(secret, f2.code_now(secret, now), now, last_step=now // 30))
        self.assertIsNone(f2.match_step(secret, f2.code_now(secret, now - 120), now))
        self.assertIsNone(f2.match_step(secret, "12", now))


class StaffTwoFactorFlowTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.patches = [mock.patch.object(app, "DATA", Path(self.tmp.name)),
                        mock.patch.object(app, "DATABASE_URL", ""),
                        mock.patch.object(app, "SITE_ROLE", "admin"),
                        mock.patch.dict(os.environ, {"MILE_STAFF_2FA_KEY": "chave-de-teste",
                                                     "MILE_STAFF_2FA_REQUIRED": "1"})]
        for p in self.patches:
            p.start()
        app.initialize()
        with app.connect() as c:
            for uid, email, role in (("a1", "ana@themile.pt", "admin"), ("a2", "rui@themile.pt", "admin"),
                                     ("n1", "nutri@themile.pt", "nutritionist")):
                c.execute("INSERT INTO users(id,name,email,role,password,active) VALUES(?,?,?,?,?,1)",
                          (uid, uid, email, role, app.password_hash("palavra-passe-certa")))
            c.execute("INSERT INTO users(id,name,email,role,password,active,username) VALUES('p1','p1','p1@x.pt','player',?,1,'jogador')",
                      (app.password_hash("palavra-passe-certa"),))
            c.commit()

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        self.tmp.cleanup()

    def login(self, email, cookie=""):
        return call("POST", "/api/login", {"identifier": email, "password": "palavra-passe-certa"}, cookie=cookie)

    def enrol(self, email):
        r = self.login(email)
        self.assertEqual(r["json"].get("two_factor"), "setup")
        ticket = r["json"]["ticket"]
        setup = call("POST", "/api/login/2fa/setup", {"ticket": ticket})
        self.assertEqual(setup["status"], 200)
        self.assertIn("<svg", setup["json"]["qr_svg"])
        secret = setup["json"]["secret"].replace(" ", "")
        bad = call("POST", "/api/login/2fa/enable", {"ticket": ticket, "code": "000000"})
        self.assertEqual(bad["status"], 401)
        done = call("POST", "/api/login/2fa/enable", {"ticket": ticket, "code": f2.code_now(secret)})
        self.assertEqual(done["status"], 200)
        self.assertEqual(len(done["json"]["recovery_codes"]), 8)
        self.assertTrue(cookie_value(done, "mile_session"))
        return secret, done["json"]["recovery_codes"]

    def test_required_staff_must_set_up_and_gets_no_session_before(self):
        r = self.login("ana@themile.pt")
        self.assertEqual(r["status"], 200)
        self.assertEqual(r["json"]["two_factor"], "setup")
        self.assertEqual(cookie_value(r, "mile_session"), "")

    def test_players_are_never_affected(self):
        with mock.patch.object(app, "SITE_ROLE", "both"):
            r = call("POST", "/api/login", {"identifier": "jogador", "password": "palavra-passe-certa"})
        self.assertEqual(r["json"], {"ok": True})
        self.assertTrue(cookie_value(r, "mile_session"))

    def test_verify_with_code_then_remember_device(self):
        secret, _ = self.enrol("ana@themile.pt")
        r = self.login("ana@themile.pt")
        self.assertEqual(r["json"]["two_factor"], "verify")
        wrong = call("POST", "/api/login/2fa", {"ticket": r["json"]["ticket"], "code": "123456"})
        self.assertEqual(wrong["status"], 401)
        # o código já usado na ativação não volta a valer no mesmo intervalo
        with mock.patch("time.time", return_value=time.time() + 30):
            ok = call("POST", "/api/login/2fa", {"ticket": r["json"]["ticket"],
                                                  "code": f2.code_now(secret, time.time() + 30), "remember": True})
        self.assertEqual(ok["status"], 200)
        trusted = cookie_value(ok, f2.TRUSTED_COOKIE)
        self.assertTrue(trusted)
        again = self.login("ana@themile.pt", cookie=f"{f2.TRUSTED_COOKIE}={trusted}")
        self.assertEqual(again["json"], {"ok": True})
        # o mesmo computador não serve para outra pessoa
        other = self.login("rui@themile.pt", cookie=f"{f2.TRUSTED_COOKIE}={trusted}")
        self.assertEqual(other["json"]["two_factor"], "setup")

    def test_recovery_code_works_once(self):
        _, codes = self.enrol("ana@themile.pt")
        r = self.login("ana@themile.pt")
        ok = call("POST", "/api/login/2fa", {"ticket": r["json"]["ticket"], "code": codes[0].lower()})
        self.assertEqual(ok["status"], 200)
        r2 = self.login("ana@themile.pt")
        reused = call("POST", "/api/login/2fa", {"ticket": r2["json"]["ticket"], "code": codes[0]})
        self.assertEqual(reused["status"], 401)

    def test_ticket_stops_after_five_wrong_codes(self):
        secret, _ = self.enrol("ana@themile.pt")
        r = self.login("ana@themile.pt")
        for _ in range(5):
            call("POST", "/api/login/2fa", {"ticket": r["json"]["ticket"], "code": "000000"},
                 visitor="198.51.100.%d" % _)
        late = call("POST", "/api/login/2fa", {"ticket": r["json"]["ticket"], "code": f2.code_now(secret, time.time() + 30)},
                    visitor="198.51.100.77")
        self.assertEqual(late["status"], 401)
        self.assertEqual(late["json"].get("error"), "two_factor_ticket")

    def test_switch_off_returns_to_password_only(self):
        r = self.login("ana@themile.pt")
        self.assertEqual(r["json"]["two_factor"], "setup")
        with mock.patch.dict(os.environ, {"MILE_STAFF_2FA_REQUIRED": "0"}):
            self.assertEqual(self.login("ana@themile.pt")["json"], {"ok": True})
        with mock.patch.dict(os.environ, {"MILE_STAFF_2FA_KEY": ""}):
            self.assertEqual(self.login("ana@themile.pt")["json"], {"ok": True})

    def test_admin_can_reset_colleague_but_not_self(self):
        self.enrol("rui@themile.pt")
        done = None
        r = self.login("ana@themile.pt")
        ticket = r["json"]["ticket"]
        secret = call("POST", "/api/login/2fa/setup", {"ticket": ticket})["json"]["secret"].replace(" ", "")
        done = call("POST", "/api/login/2fa/enable", {"ticket": ticket, "code": f2.code_now(secret)})
        session = cookie_value(done, "mile_session")
        me = call("GET", "/api/me", cookie=f"mile_session={session}")
        csrf = me["json"]["csrf"]
        team = call("GET", "/api/admin/staff-2fa", cookie=f"mile_session={session}")
        states = {m["id"]: m["enabled"] for m in team["json"]["team"]}
        self.assertEqual({k: states[k] for k in ("a1", "a2", "n1")}, {"a1": True, "a2": True, "n1": False})
        self.assertEqual(call("POST", "/api/admin/staff-2fa/a1/reset", cookie=f"mile_session={session}", csrf=csrf)["status"], 400)
        self.assertEqual(call("POST", "/api/admin/staff-2fa/a2/reset", cookie=f"mile_session={session}", csrf=csrf)["status"], 200)
        self.assertEqual(self.login("rui@themile.pt")["json"]["two_factor"], "setup")

    def test_nutritionist_cannot_use_admin_reset(self):
        r = self.login("nutri@themile.pt")
        self.assertEqual(r["json"]["two_factor"], "setup")

    def test_optional_mode_account_page_enable_and_disable(self):
        with mock.patch.dict(os.environ, {"MILE_STAFF_2FA_REQUIRED": "0"}):
            r = self.login("ana@themile.pt")
            session = cookie_value(r, "mile_session")
            csrf = call("GET", "/api/me", cookie=f"mile_session={session}")["json"]["csrf"]
            st = call("GET", "/api/me/2fa", cookie=f"mile_session={session}")
            self.assertEqual(st["json"], {"available": True, "required": False, "enabled": False})
            setup = call("POST", "/api/me/2fa/setup", cookie=f"mile_session={session}", csrf=csrf)
            secret = setup["json"]["secret"].replace(" ", "")
            en = call("POST", "/api/me/2fa/enable", {"code": f2.code_now(secret)}, cookie=f"mile_session={session}", csrf=csrf)
            self.assertEqual(len(en["json"]["recovery_codes"]), 8)
            self.assertEqual(self.login("ana@themile.pt")["json"]["two_factor"], "verify")
            off = call("POST", "/api/me/2fa/disable", {"code": en["json"]["recovery_codes"][1]},
                       cookie=f"mile_session={session}", csrf=csrf)
            self.assertEqual(off["status"], 200)
            self.assertEqual(self.login("ana@themile.pt")["json"], {"ok": True})

    def test_secret_is_stored_encrypted(self):
        secret, _ = self.enrol("ana@themile.pt")
        with app.connect() as c:
            row = c.execute("SELECT secret_enc, recovery FROM v2_staff_2fa WHERE user_id='a1'").fetchone()
        self.assertNotIn(secret, row["secret_enc"])
        self.assertNotIn("-", row["recovery"].replace('", "', ""))

    def test_emergency_reset_command(self):
        self.enrol("ana@themile.pt")
        # _main faz «import app»: garante que usa o mesmo módulo (e a base temporária) deste teste,
        # mesmo que outro teste da mesma execução tenha recarregado o módulo app.
        with mock.patch("sys.stdout", io.StringIO()), mock.patch.dict(sys.modules, {"app": app}):
            self.assertEqual(f2._main(["staff_2fa_v2.py", "reset", "ANA@themile.pt"]), 0)
        self.assertEqual(self.login("ana@themile.pt")["json"]["two_factor"], "setup")


if __name__ == "__main__":
    unittest.main()
