import json
import sqlite3
import unittest
import assessments_v2
import team_reports_v2 as teams


class TeamReportsTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        self.c.execute("PRAGMA foreign_keys=ON")
        self.c.execute("CREATE TABLE v2_athletes(id TEXT PRIMARY KEY,name TEXT)")
        self.c.executemany("INSERT INTO v2_athletes VALUES(?,?)",[("a","A"),("b","B")])
        assessments_v2.initialize(self.c)
        teams.initialize(self.c)
        self.team = teams.create_team(self.c,"Club","Principal")
        teams.add_membership(self.c,self.team,"a","2026-07-01","DC")
        teams.add_membership(self.c,self.team,"b","2026-07-01","GR","2026-10-01")

    def tearDown(self):
        self.c.close()

    def assessment(self,aid,day,value,status="published",note=""):
        self.c.execute("""INSERT INTO v2_body_assessments
            (id,athlete_id,assessed_on,measurements,formula_note,status,created_at)
            VALUES(?,?,?,?,?,?,?)""",
            (aid+day,aid,day,json.dumps({"sum_8":value}),note,status,0))

    def test_history_and_current(self):
        self.assessment("a","2026-08-01",40)
        self.assessment("b","2026-08-01",60)
        self.assessment("a","2026-11-01",35)
        self.assessment("b","2026-11-01",90)
        self.assessment("a","2026-12-01",99,"draft")
        result=teams.report(self.c,self.team,"sum_8","2026-07-01","2026-12-02")
        self.assertEqual(result["current"]["statistics"]["squad"]["mean"],35)
        self.assertEqual(result["current"]["eligible"],1)
        self.assertEqual(result["history"][0]["statistics"]["squad"]["mean"],50)
        self.assertEqual(result["overview"]["athlete_means"]["mean"],48.75)

    def test_reference_history(self):
        teams.save_reference(self.c,self.team,"sum_8","FIELD","2026-07-01",[30,40,50])
        teams.save_reference(self.c,self.team,"sum_8","FIELD","2026-10-01",[40,50,60])
        self.assessment("a","2026-08-01",45)
        self.assessment("a","2026-11-01",45)
        result=teams.report(self.c,self.team,"sum_8","2026-07-01","2026-12-02")
        self.assertEqual(result["history"][0]["rows"][0]["reference_band"],3)
        self.assertEqual(result["history"][1]["rows"][0]["reference_band"],2)

    def test_collective_window(self):
        teams.create_moment(self.c,self.team,"Avaliação 1","2026-08-01","2026-08-04")
        self.assessment("a","2026-08-01",40)
        self.assessment("a","2026-08-02",42)
        self.assessment("b","2026-08-03",60)
        result=teams.report(self.c,self.team,"sum_8","2026-07-01","2026-12-02")
        m=result["moments"][0]
        self.assertEqual(m["statistics"]["squad"]["n"],2)
        self.assertEqual(m["statistics"]["squad"]["mean"],51)
        with self.assertRaises(ValueError):
            teams.create_moment(self.c,self.team,"Overlap","2026-08-04","2026-08-05")

    def test_individual_context(self):
        self.assessment("a","2026-08-01",40)
        self.assessment("b","2026-08-01",60)
        self.assessment("a","2026-11-01",35)
        data=teams.report(self.c,self.team,"sum_8","2026-07-01","2026-12-02")
        result=teams.contextualize(data,"a")
        self.assertEqual(result["current"]["value"],35)
        self.assertEqual(result["history"][0]["comparison"]["squad"]["mean"],50)
        self.assertEqual(result["history"][0]["comparison"]["squad_percentile"],25)
        self.assertEqual(result["individual_history"]["mean"],37.5)
        self.assertIsNone(teams.contextualize(data,"unknown")["current"])

    def test_summary_missing_values(self):
        self.assessment("a","2026-11-01",35)
        result=teams.anthropometric_summary(self.c,self.team,"2026-07-01","2026-12-02")
        fields={r["indicator"]:r for group in result.values() for r in group}
        self.assertEqual(fields["sum_8"]["statistics"]["mean"],35)
        self.assertIsNone(fields["weight"]["statistics"]["mean"])

    def test_service_visibility_is_explicit_and_independent(self):
        self.assertEqual(teams.exclusive_team_ids(self.c),set())
        teams.set_client_services(self.c,"a",False,False)
        self.assertEqual(teams.exclusive_team_ids(self.c),{"a"})
        self.assertEqual(len(teams.client_team_context(self.c,"a")["memberships"]),1)
        teams.set_client_services(self.c,"a",True,False)
        self.assertEqual(teams.exclusive_team_ids(self.c),set())
        teams.set_client_services(self.c,"a",False,True)
        self.assertEqual(teams.exclusive_team_ids(self.c),set())
        self.assertIsNone(teams.client_services(self.c,"b"))
        with self.assertRaises(ValueError):
            teams.set_client_services(self.c,"a","false",False)

    def test_overlap(self):
        with self.assertRaises(ValueError):
            teams.add_membership(self.c,self.team,"a","2026-08-01","MED")

    def test_formula_scope(self):
        self.assessment("a","2026-08-01",40,note="method A")
        self.assessment("a","2026-09-01",80,note="method B")
        result=teams.report(self.c,self.team,"sum_8","2026-07-01","2026-12-02","method A")
        self.assertEqual(result["current"]["statistics"]["squad"]["mean"],40)
        self.assertEqual(result["available_formula_notes"],["method A","method B"])


if __name__ == "__main__":
    unittest.main()
