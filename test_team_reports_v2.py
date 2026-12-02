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
