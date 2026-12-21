"""Equipas · Hidratação: testes, registo por jogador, cálculos e pontos de corte da equipa."""
import unittest

import test_app as fixtures


class TeamHydrationTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        made = self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-19"})
        self.tid = made["body"]["id"]
        self.base = "/api/v2/team-reports/" + self.tid + "/hydration"
        self.a = self.player("Tomás Reis", "GR")
        self.b = self.player("João Correia", "MED")

    def player(self, name, position):
        r = self.admin.request("/api/v2/team-reports/" + self.tid + "/new-player", "POST",
                               {"name": name, "sex": "M", "ethnicity": "none", "birth_date": "2008-03-01",
                                "height_cm": 178, "position": position, "started_on": "2026-07-01"})
        self.assertEqual(r["status"], 201, r)
        return r["body"]["id"]

    def make_test(self, day="2026-12-10", moment="Pré-treino", minutes=95):
        r = self.admin.request(self.base + "/tests", "POST", {"tested_on": day, "moment": moment, "session_minutes": minutes})
        self.assertEqual(r["status"], 201, r)
        return r["body"]["id"]

    def save(self, test_id, rows):
        r = self.admin.request(self.base + "/tests/" + test_id + "/results", "PUT", {"results": rows})
        self.assertEqual(r["status"], 200, r)

    def test_suggested_cutoff_and_calculations(self):
        t = self.make_test()
        self.save(t, [{"athlete_id": self.a, "usg": "1,018", "urine_color": 2, "weight_pre": 72.6, "weight_post": 71.3, "fluids_l": 1.0},
                      {"athlete_id": self.b, "usg": 1.024, "urine_color": 5}])
        d = self.admin.request(self.base)["body"]
        self.assertEqual(d["settings"]["usg_max"], 1.020)
        self.assertEqual(d["current"], t)
        rows = {p["athlete_id"]: p for p in d["players"]}
        a = rows[self.a]["values"]
        self.assertEqual(a["status"], "hydrated")
        self.assertAlmostEqual(a["loss_pct"], 1.79, places=2)
        self.assertAlmostEqual(a["sweat_lph"], round((1.3 + 1.0) / (95 / 60), 2), places=2)
        self.assertAlmostEqual(a["replace_l"], 1.95, places=2)
        self.assertEqual(rows[self.b]["values"]["status"], "dehydrated")
        first = a["recorded_at"]
        self.assertIsInstance(first, int)
        self.save(t, [{"athlete_id": self.a, "usg": 1.019, "urine_color": 2, "weight_pre": 72.6, "weight_post": 71.3, "fluids_l": 1.0}])
        again = next(p for p in self.admin.request(self.base)["body"]["players"] if p["athlete_id"] == self.a)["values"]
        self.assertEqual(again["recorded_at"], first)
        self.assertFalse(rows[self.b]["values"]["color_ok"])
        test = d["tests"][0]
        self.assertEqual((test["eligible"], test["tested"], test["hydrated"], test["dehydrated"]), (2, 2, 1, 1))

    def test_cutoff_is_inclusive_and_editable_per_team(self):
        t = self.make_test()
        self.save(t, [{"athlete_id": self.a, "usg": 1.020}])
        rows = self.admin.request(self.base)["body"]["players"]
        self.assertEqual(next(p for p in rows if p["athlete_id"] == self.a)["values"]["status"], "hydrated")
        r = self.admin.request(self.base + "/settings", "PUT", {"usg_max": 1.015, "usg_severe": 1.030, "color_max": 3,
                                                               "loss_max": 2, "replace_pct": 150, "watch_runs": 2})
        self.assertEqual(r["status"], 200, r)
        rows = self.admin.request(self.base)["body"]["players"]
        self.assertEqual(next(p for p in rows if p["athlete_id"] == self.a)["values"]["status"], "dehydrated")
        bad = self.admin.request(self.base + "/settings", "PUT", {"usg_max": 1.020, "usg_severe": 1.010, "color_max": 3,
                                                                 "loss_max": 2, "replace_pct": 150, "watch_runs": 2})
        self.assertEqual((bad["status"], bad["body"]["error"]), (400, "invalid_hydration_settings"))

    def test_morning_test_without_session_ignores_weights(self):
        t = self.make_test("2026-11-19", "Manhã em jejum", None)
        self.save(t, [{"athlete_id": self.a, "usg": 1.012, "weight_pre": 70, "weight_post": 69}])
        a = next(p for p in self.admin.request(self.base)["body"]["players"] if p["athlete_id"] == self.a)["values"]
        self.assertIsNone(a["weight_pre"])
        self.assertIsNone(a["loss_pct"])

    def test_validation_duplicates_and_empty_rows(self):
        t = self.make_test()
        dup = self.admin.request(self.base + "/tests", "POST", {"tested_on": "2026-12-10", "moment": "Pré-treino"})
        self.assertEqual((dup["status"], dup["body"]["error"]), (400, "duplicate_hydration_test"))
        bad = self.admin.request(self.base + "/tests/" + t + "/results", "PUT", {"results": [{"athlete_id": self.a, "usg": 1.2}]})
        self.assertEqual((bad["status"], bad["body"]["error"]), (400, "invalid_usg"))
        self.save(t, [{"athlete_id": self.a, "usg": 1.010}])
        self.save(t, [{"athlete_id": self.a, "usg": ""}])
        d = self.admin.request(self.base)["body"]
        self.assertEqual(d["tests"][0]["tested"], 0)

    def test_compare_run_history_and_note(self):
        t1 = self.make_test("2026-10-22")
        t2 = self.make_test("2026-12-10")
        self.save(t1, [{"athlete_id": self.b, "usg": 1.026}])
        self.save(t2, [{"athlete_id": self.b, "usg": 1.022}])
        d = self.admin.request(self.base + "?test=" + t2)["body"]
        b = next(p for p in d["players"] if p["athlete_id"] == self.b)
        self.assertEqual(d["compare"], t1)
        self.assertEqual(b["previous"]["usg"], 1.026)
        self.assertEqual(b["run"], 2)
        r = self.admin.request(self.base + "/players/" + self.b + "/note", "PUT", {"note": "Reforçar água ao acordar."})
        self.assertEqual(r["status"], 200, r)
        h = self.admin.request(self.base + "/players/" + self.b)["body"]
        self.assertEqual([x["values"]["usg"] for x in h["history"]], [1.026, 1.022])
        self.assertEqual(h["note"], "Reforçar água ao acordar.")
        gone = self.admin.request(self.base + "/tests/" + t1, "DELETE")
        self.assertEqual(gone["status"], 200)
        self.assertEqual(len(self.admin.request(self.base + "/players/" + self.b)["body"]["history"]), 1)


    def test_team_agenda_lists_tests_and_birthdays(self):
        self.make_test("2026-12-10")
        r = self.admin.request("/api/v2/team-reports/" + self.tid + "/agenda?date=2026-12-09&days=3")
        self.assertEqual(r["status"], 200, r)
        self.assertEqual([(i["date"], i["kind"]) for i in r["body"]["items"]], [("2026-12-10", "hydration")])
        b = self.admin.request("/api/v2/team-reports/" + self.tid + "/agenda?date=2027-03-01&days=1")["body"]["items"]
        self.assertEqual(sorted(i["detail"] for i in b if i["kind"] == "birthday"), ["João Correia", "Tomás Reis"])
        self.assertEqual(self.admin.request("/api/v2/team-reports/" + self.tid + "/agenda?date=x")["status"], 400)


if __name__ == "__main__":
    unittest.main()
