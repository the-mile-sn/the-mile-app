"""Tipo de cliente na app e regra de acesso dos clientes de Consulta.

/api/v2/player/me diz se o cliente é de acompanhamento ou de consulta. Um
cliente de Consulta só entra na app enquanto tiver uma próxima consulta
agendada; os de acompanhamento não são afetados."""
import sqlite3
import unittest
from datetime import timedelta

import test_app as fixtures
import app
import microcycles_v2


def consult_tables(c):
    # Mínimo das tabelas do backoffice (no serviço da app são só lidas).
    c.executescript("""
    CREATE TABLE IF NOT EXISTS consult_clients (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'confirmed', merged_into TEXT, athlete_id TEXT);
    CREATE TABLE IF NOT EXISTS consult_client_bookings (org_id TEXT NOT NULL, booking_kind TEXT NOT NULL,
        booking_id TEXT NOT NULL, client_id TEXT NOT NULL, PRIMARY KEY(org_id,booking_kind,booking_id));
    CREATE TABLE IF NOT EXISTS appt_bookings (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, day TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'scheduled');
    CREATE TABLE IF NOT EXISTS appt_checkout_holds (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, day TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS appt_shopify_confirmations (org_id TEXT NOT NULL, hold_id TEXT NOT NULL);
    """)


class ServiceModeSchemaTests(unittest.TestCase):
    def test_default_rename_and_normalization(self):
        c = sqlite3.connect(":memory:")
        c.row_factory = sqlite3.Row
        microcycles_v2.initialize(c)
        c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('a','A',1)")
        c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('b','B',1)")
        c.execute("UPDATE v2_athletes SET service_mode='wellness' WHERE id='b'")
        microcycles_v2.initialize(c)
        self.assertEqual(dict(c.execute("SELECT id,service_mode FROM v2_athletes").fetchall()),
                         {"a": "acompanhamento", "b": "consulta"})
        self.assertEqual(microcycles_v2.normalize_service_mode("wellness"), "consulta")
        self.assertEqual(microcycles_v2.normalize_service_mode(None), "acompanhamento")
        c.close()


class PlayerConsultaAccessTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.fixture.setUp()
        created = self.fixture.admin.request("/api/v2/athletes", "POST", {"name": "Cliente modo"})
        self.assertEqual(created["status"], 201, created)
        self.athlete_id = created["body"]["athlete"]["id"]
        access = self.fixture.admin.request("/api/v2/athletes/"+self.athlete_id+"/access", "POST",
                                            {"username": "modotest", "password": "password-for-mode-123"})
        self.assertEqual(access["status"], 201, access)
        self.player = self.login()
        self.today = app.datetime.now(app.ZoneInfo('Europe/Lisbon')).date()

    def tearDown(self):
        self.fixture.tearDown()

    def login(self, expected=200):
        player = fixtures.Client()
        result = player.request("/api/login", "POST", {"identifier": "modotest", "password": "password-for-mode-123"})
        self.assertEqual(result["status"], expected, result)
        if expected == 200:
            player.request("/api/me")
            return player
        return result

    def set_mode(self, mode):
        with app.connect() as c:
            c.execute("UPDATE v2_athletes SET service_mode=? WHERE id=?", (mode, self.athlete_id))
            c.commit()

    def book(self, kind, day, status="scheduled"):
        with app.connect() as c:
            consult_tables(c)
            if not c.execute("SELECT 1 FROM consult_clients WHERE id='k1'").fetchone():
                c.execute("INSERT INTO consult_clients(id,org_id,name,athlete_id) VALUES('k1','org','Cliente modo',?)", (self.athlete_id,))
            bid = kind+day+status
            if kind == "manual":
                c.execute("INSERT INTO appt_bookings(id,org_id,day,status) VALUES(?,?,?,?)", (bid, "org", day, status))
            else:
                c.execute("INSERT INTO appt_checkout_holds(id,org_id,day) VALUES(?,?,?)", (bid, "org", day))
                c.execute("INSERT INTO appt_shopify_confirmations(org_id,hold_id) VALUES('org',?)", (bid,))
            c.execute("INSERT INTO consult_client_bookings(org_id,booking_kind,booking_id,client_id) VALUES('org',?,?,'k1')", (kind, bid))
            c.commit()

    def test_me_reports_mode_and_acompanhamento_is_unaffected(self):
        me = self.player.request("/api/v2/player/me")
        self.assertEqual(me["status"], 200, me)
        self.assertEqual(me["body"]["player"]["service_mode"], "acompanhamento")
        self.assertNotIn("next_consultation", me["body"]["player"])

    def test_consulta_needs_an_upcoming_consultation(self):
        self.set_mode("consulta")
        # Sem consulta: a sessão aberta deixa de valer e o login explica porquê.
        self.assertEqual(self.player.request("/api/v2/player/me")["status"], 401)
        self.assertEqual(self.login(403)["body"]["error"], "consult_access_ended")
        # Consultas passadas ou canceladas não contam.
        self.book("manual", (self.today - timedelta(days=1)).isoformat())
        self.book("manual", (self.today + timedelta(days=3)).isoformat(), "cancelled")
        self.login(403)
        # Uma consulta marcada para hoje ou depois dá acesso.
        self.book("manual", self.today.isoformat())
        me = self.login().request("/api/v2/player/me")
        self.assertEqual(me["status"], 200, me)
        self.assertEqual(me["body"]["player"]["service_mode"], "consulta")
        self.assertEqual(me["body"]["player"]["next_consultation"], self.today.isoformat())

    def test_paid_online_booking_also_counts(self):
        self.set_mode("consulta")
        self.book("shopify", (self.today + timedelta(days=10)).isoformat())
        self.assertEqual(self.login().request("/api/v2/player/me")["status"], 200)

    def test_back_to_acompanhamento_restores_access(self):
        self.set_mode("consulta")
        self.login(403)
        self.set_mode("acompanhamento")
        self.assertEqual(self.login().request("/api/v2/player/me")["status"], 200)


if __name__ == "__main__":
    unittest.main()
