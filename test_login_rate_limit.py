"""Limite de tentativas de login: por visitante real e por conta, nunca global.

No Render, REMOTE_ADDR é sempre o proxy da plataforma. Antes desta correção,
10 tentativas erradas de qualquer pessoa bloqueavam o login de toda a gente.
"""
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import app

PROXY = "10.30.161.5"


def login(identifier, password, visitor=None, path="/api/login"):
    body = json.dumps({"identifier": identifier, "password": password}).encode()
    env = {
        "REQUEST_METHOD": "POST", "PATH_INFO": path, "QUERY_STRING": "",
        "wsgi.input": io.BytesIO(body), "CONTENT_LENGTH": str(len(body)),
        "REMOTE_ADDR": PROXY, "wsgi.url_scheme": "https",
    }
    if visitor:
        env["HTTP_X_FORWARDED_FOR"] = visitor
    out = {}

    def start(status, headers):
        out["status"] = int(status.split()[0])

    b"".join(app.application(env, start))
    return out["status"]


class LoginRateLimitTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.patches = [mock.patch.object(app, "DATA", Path(self.tmp.name)),
                        mock.patch.object(app, "DATABASE_URL", ""),
                        mock.patch.object(app, "SITE_ROLE", "both")]
        for p in self.patches:
            p.start()
        app.initialize()
        with app.connect() as c:
            c.execute("INSERT INTO users(id,name,email,role,password,active,username) VALUES(?,?,?,?,?,?,?)",
                      ("p1", "Jogador", "p1@example.com", "player",
                       app.password_hash("correct-password-123"), 1, "jogador"))
            c.commit()

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        self.tmp.cleanup()

    def test_client_ip_uses_first_forwarded_address(self):
        self.assertEqual(app.client_ip({"HTTP_X_FORWARDED_FOR": "203.0.113.7, 10.30.161.5",
                                        "REMOTE_ADDR": PROXY}), "203.0.113.7")
        self.assertEqual(app.client_ip({"REMOTE_ADDR": PROXY}), PROXY)
        self.assertEqual(app.client_ip({"HTTP_X_FORWARDED_FOR": "lixo", "REMOTE_ADDR": PROXY}), PROXY)

    def test_one_visitor_failing_does_not_block_others(self):
        for _ in range(10):
            self.assertEqual(login("alguem", "errada-errada", "203.0.113.7"), 401)
        self.assertEqual(login("alguem", "errada-errada", "203.0.113.7"), 429)
        # Outro jogador, noutro sítio, entra normalmente.
        self.assertEqual(login("jogador", "correct-password-123", "198.51.100.20"), 200)

    def test_one_account_is_protected_even_from_many_addresses(self):
        for i in range(10):
            self.assertEqual(login("jogador", "errada-errada", f"198.51.100.{i + 1}"), 401)
        self.assertEqual(login("jogador", "correct-password-123", "198.51.100.99"), 429)

    def test_success_clears_account_counter(self):
        for i in range(5):
            login("jogador", "errada-errada", f"192.0.2.{i + 1}")
        self.assertEqual(login("jogador", "correct-password-123", "192.0.2.50"), 200)
        for i in range(9):
            self.assertEqual(login("jogador", "errada-errada", f"192.0.2.{i + 60}"), 401)
        self.assertEqual(login("jogador", "correct-password-123", "192.0.2.90"), 200)


if __name__ == "__main__":
    unittest.main()
