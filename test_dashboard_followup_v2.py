"""Início › Microciclo semanal (19/12/2026): só aparecem clientes de acompanhamento,
sem os de Consulta nem os que só existem numa Equipa."""
import unittest
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import app
import microcycles_v2
import test_app as fixtures


class DashboardFollowupTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin

    def test_week_shows_only_followup_clients(self):
        with app.connect() as c:
            follow = microcycles_v2.create_athlete(c, "Ana Acompanhamento", weight_kg=60)["id"]
            consult = microcycles_v2.create_athlete(c, "Rita Consulta", weight_kg=60)["id"]
            c.execute("UPDATE v2_athletes SET service_mode='consulta' WHERE id=?", (consult,))
            c.commit()
        team = self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-19"})["body"]["id"]
        only_team = self.admin.request("/api/v2/team-reports/" + team + "/new-player", "POST", {
            "name": "Tomás Equipa", "sex": "M", "ethnicity": "none", "birth_date": "2008-03-01",
            "height_cm": 178, "position": "MED", "started_on": "2026-07-01",
            "arm_distance": 33, "thigh_distance": 41.4})["body"]["id"]
        today = datetime.now(ZoneInfo("Europe/Lisbon")).date()
        monday = (today - timedelta(days=today.weekday())).isoformat()
        r = self.admin.request("/api/v2/admin/dashboard?week=" + monday)
        self.assertEqual(r["status"], 200, r)
        ids = {p["id"] for p in r["body"]["players"]}
        self.assertIn(follow, ids)
        self.assertNotIn(consult, ids)
        self.assertNotIn(only_team, ids)
        # Os clientes continuam todos guardados.
        with app.connect() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) n FROM v2_athletes WHERE id IN (?,?,?)",
                                       (follow, consult, only_team)).fetchone()["n"], 3)


if __name__ == "__main__":
    unittest.main()
