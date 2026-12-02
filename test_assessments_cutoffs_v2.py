"""App: pontos de corte das pregas ajustados no Backoffice chegam à app; sem ajuste fica a sugestão."""
import json
import sqlite3
import unittest

import assessments_v2


class SkinfoldCutoffsTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("CREATE TABLE v2_athletes (id TEXT PRIMARY KEY, name TEXT)")
        self.db.execute("INSERT INTO v2_athletes VALUES ('a1','Rui')")

    def test_without_backoffice_column_uses_suggestion(self):
        self.assertIsNone(assessments_v2.skinfold_cutoffs(self.db, "a1"))

    def test_adjusted_cutoffs_and_invalid_values(self):
        self.db.execute("ALTER TABLE v2_athletes ADD COLUMN skinfold_cutoffs TEXT")
        self.assertIsNone(assessments_v2.skinfold_cutoffs(self.db, "a1"))
        self.db.execute("UPDATE v2_athletes SET skinfold_cutoffs=?",
                        (json.dumps({"dark_max": 48, "yellow_min": 58, "red_min": 66}),))
        self.assertEqual(assessments_v2.skinfold_cutoffs(self.db, "a1"),
                         {"dark_max": 48.0, "yellow_min": 58.0, "red_min": 66.0})
        for bad in ('{"dark_max": 60, "yellow_min": 55, "red_min": 70}', '{"dark_max": true}', "x"):
            self.db.execute("UPDATE v2_athletes SET skinfold_cutoffs=?", (bad,))
            self.assertIsNone(assessments_v2.skinfold_cutoffs(self.db, "a1"))


if __name__ == "__main__":
    unittest.main()
