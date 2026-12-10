"""Adversário e casa/fora nos jogos: campos opcionais, aditivos e preservados quando não enviados."""
import sqlite3
import unittest

import microcycles_v2


class MatchContextTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        microcycles_v2.initialize(self.c)
        self.c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('a','A',1)")

    def tearDown(self):
        self.c.close()

    def test_old_calls_still_work_and_fields_default_to_null(self):
        match = microcycles_v2.add_match(self.c, "a", "2026-12-13", "15:00")
        self.assertIsNone(match["opponent"])
        self.assertIsNone(match["venue"])
        row = microcycles_v2.list_matches(self.c, "a", with_context=True)[0]
        self.assertEqual((row["opponent"], row["venue"]), (None, None))

    def test_player_listing_is_unchanged(self):
        microcycles_v2.add_match(self.c, "a", "2026-12-13", None, "Braga", "home")
        self.assertEqual(set(microcycles_v2.list_matches(self.c, "a")[0]), {"id", "match_date", "match_time"})

    def test_create_and_update_keep_unsent_fields(self):
        match = microcycles_v2.add_match(self.c, "a", "2026-12-13", None, "  Vitória   SC ", "away")
        self.assertEqual((match["opponent"], match["venue"]), ("Vitória SC", "away"))
        moved = microcycles_v2.update_match(self.c, "a", match["id"], "2026-12-14", "18:00")
        self.assertEqual((moved["opponent"], moved["venue"]), ("Vitória SC", "away"))
        cleared = microcycles_v2.update_match(self.c, "a", match["id"], "2026-12-14", "18:00", "", None)
        self.assertEqual((cleared["opponent"], cleared["venue"]), (None, None))

    def test_invalid_values_are_rejected(self):
        with self.assertRaises(ValueError):
            microcycles_v2.add_match(self.c, "a", "2026-12-13", None, "x" * 81)
        with self.assertRaises(ValueError):
            microcycles_v2.add_match(self.c, "a", "2026-12-13", None, "Braga", "neutral")

    def test_initialize_is_idempotent_on_existing_tables(self):
        microcycles_v2.add_match(self.c, "a", "2026-12-13")
        microcycles_v2.initialize(self.c)
        cols = {r["name"] for r in self.c.execute("PRAGMA table_info(v2_match_events)")}
        self.assertTrue({"opponent", "venue"} <= cols)


if __name__ == "__main__":
    unittest.main()
