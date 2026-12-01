"""Modo do cliente na app: /api/v2/player/me diz se é acompanhamento ou
wellness. Por defeito todos são acompanhamento e nada mais muda."""
import sqlite3
import unittest

import test_app as fixtures
import app
import microcycles_v2


class ServiceModeSchemaTests(unittest.TestCase):
    def test_default_and_normalization(self):
        c = sqlite3.connect(":memory:")
        c.row_factory = sqlite3.Row
        microcycles_v2.initialize(c)
        c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('a','A',1)")
        microcycles_v2.initialize(c)
        self.assertEqual(c.execute("SELECT service_mode FROM v2_athletes").fetchone()[0], "acompanhamento")
        self.assertEqual(microcycles_v2.normalize_service_mode("wellness"), "wellness")
        self.assertEqual(microcycles_v2.normalize_service_mode(None), "acompanhamento")
        self.assertEqual(microcycles_v2.normalize_service_mode("outro"), "acompanhamento")
        c.close()


class PlayerServiceModeTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.fixture.setUp()
        created = self.fixture.admin.request("/api/v2/athletes", "POST", {"name": "Cliente modo"})
        self.assertEqual(created["status"], 201, created)
        self.athlete_id = created["body"]["athlete"]["id"]
        access = self.fixture.admin.request("/api/v2/athletes/"+self.athlete_id+"/access", "POST",
                                            {"username": "modotest", "password": "password-for-mode-123"})
        self.assertEqual(access["status"], 201, access)
        self.player = fixtures.Client()
        login = self.player.request("/api/login", "POST", {"identifier": "modotest", "password": "password-for-mode-123"})
        self.assertEqual(login["status"], 200, login)
        self.player.request("/api/me")

    def tearDown(self):
        self.fixture.tearDown()

    def test_me_reports_mode(self):
        me = self.player.request("/api/v2/player/me")
        self.assertEqual(me["status"], 200, me)
        self.assertEqual(me["body"]["player"]["service_mode"], "acompanhamento")
        with app.connect() as c:
            c.execute("UPDATE v2_athletes SET service_mode='wellness' WHERE id=?", (self.athlete_id,))
            c.commit()
        self.assertEqual(self.player.request("/api/v2/player/me")["body"]["player"]["service_mode"], "wellness")
        with app.connect() as c:
            c.execute("UPDATE v2_athletes SET service_mode='desconhecido' WHERE id=?", (self.athlete_id,))
            c.commit()
        self.assertEqual(self.player.request("/api/v2/player/me")["body"]["player"]["service_mode"], "acompanhamento")


if __name__ == "__main__":
    unittest.main()
