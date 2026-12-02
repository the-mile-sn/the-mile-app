import sqlite3
import unittest

import player_menu_changes_v2 as changes


class PlayerMenuCategoryChangeTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        self.c.executescript("""
            CREATE TABLE users(id TEXT PRIMARY KEY);
            CREATE TABLE v2_athletes(id TEXT PRIMARY KEY);
            CREATE TABLE v2_weekly_menus(athlete_id TEXT,menu_date TEXT,meal TEXT,kind TEXT,
                value TEXT,dish_id TEXT,PRIMARY KEY(athlete_id,menu_date,meal));
            INSERT INTO users VALUES('u1');
            INSERT INTO v2_athletes VALUES('a1');
            INSERT INTO v2_weekly_menus VALUES('a1','2026-11-28','dinner','category','Carne branca',NULL);
            INSERT INTO v2_weekly_menus VALUES('a1','2026-11-27','dinner','category','Carne branca',NULL);
            INSERT INTO v2_weekly_menus VALUES('a1','2026-11-29','lunch','dish','Lasanha','d1');
            INSERT INTO v2_weekly_menus VALUES('a1','2026-11-29','dinner','text','Estágio',NULL);
        """)
        changes.initialize(self.c)
        changes.initialize(self.c)  # idempotent, including the original_kind column

    def value(self, day, meal):
        return self.c.execute("SELECT value FROM v2_weekly_menus WHERE athlete_id='a1' AND menu_date=? AND meal=?",
                              (day, meal)).fetchone()["value"]

    def test_category_is_replaced_and_marked(self):
        saved = changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Peixe magro", "2026-11-28")
        self.assertEqual(saved["value"], "Peixe magro")
        self.assertEqual(self.value("2026-11-28", "dinner"), "Peixe magro")
        menus = changes.annotate(self.c, "a1", [{"menu_date": "2026-11-28", "meal": "dinner", "kind": "category", "value": "Peixe magro"}])
        self.assertTrue(menus[0]["changed_by_player"])
        self.assertEqual(menus[0]["original_value"], "Carne branca")

    def test_back_to_original_clears_mark(self):
        changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Peixe magro", "2026-11-28")
        changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Mix", "2026-11-28")
        row = self.c.execute("SELECT original_value FROM v2_player_menu_changes").fetchone()
        self.assertEqual(row["original_value"], "Carne branca")
        changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Carne branca", "2026-11-28")
        self.assertIsNone(self.c.execute("SELECT 1 FROM v2_player_menu_changes").fetchone())

    def test_player_adds_a_menu_where_there_was_none(self):
        changes.change_category(self.c, "a1", "u1", "2026-11-30", "lunch", "Peixe magro", "2026-11-28")
        row = self.c.execute("SELECT kind,value FROM v2_weekly_menus WHERE menu_date='2026-11-30' AND meal='lunch'").fetchone()
        self.assertEqual((row["kind"], row["value"]), ("category", "Peixe magro"))
        menus = changes.annotate(self.c, "a1", [{"menu_date": "2026-11-30", "meal": "lunch", "kind": "category", "value": "Peixe magro"}])
        self.assertTrue(menus[0]["added_by_player"])
        changes.change_category(self.c, "a1", "u1", "2026-11-30", "dinner", "Jantar fora", "2026-11-28", "text")
        self.assertEqual(self.value("2026-11-30", "dinner"), "Jantar fora")
        with self.assertRaisesRegex(ValueError, "menu_change_closed"):
            changes.change_category(self.c, "a1", "u1", "2026-11-26", "lunch", "Mix", "2026-11-28")

    def test_past_days_are_locked(self):
        with self.assertRaisesRegex(ValueError, "menu_change_closed"):
            changes.change_category(self.c, "a1", "u1", "2026-11-27", "dinner", "Peixe magro", "2026-11-28")
        self.assertEqual(self.value("2026-11-27", "dinner"), "Carne branca")

    def test_free_text_becomes_a_category_and_keeps_original(self):
        changes.change_category(self.c, "a1", "u1", "2026-11-29", "dinner", "Peixe magro", "2026-11-28")
        row = self.c.execute("SELECT kind,value FROM v2_weekly_menus WHERE menu_date='2026-11-29' AND meal='dinner'").fetchone()
        self.assertEqual((row["kind"], row["value"]), ("category", "Peixe magro"))
        change = self.c.execute("SELECT original_value,original_kind FROM v2_player_menu_changes").fetchone()
        self.assertEqual((change["original_value"], change["original_kind"]), ("Estágio", "text"))
        # A later swap keeps the original free text as the reference.
        changes.change_category(self.c, "a1", "u1", "2026-11-29", "dinner", "Mix", "2026-11-28")
        change = self.c.execute("SELECT original_value,original_kind,new_value FROM v2_player_menu_changes").fetchone()
        self.assertEqual((change["original_value"], change["original_kind"], change["new_value"]), ("Estágio", "text", "Mix"))

    def test_player_can_write_own_text_and_back(self):
        saved = changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "  Sushi com arroz  ", "2026-11-28", "text")
        self.assertEqual((saved["kind"], saved["value"]), ("text", "Sushi com arroz"))
        row = self.c.execute("SELECT kind,value FROM v2_weekly_menus WHERE menu_date='2026-11-28' AND meal='dinner'").fetchone()
        self.assertEqual((row["kind"], row["value"]), ("text", "Sushi com arroz"))
        menus = changes.annotate(self.c, "a1", [{"menu_date": "2026-11-28", "meal": "dinner", "kind": "text", "value": "Sushi com arroz"}])
        self.assertTrue(menus[0]["changed_by_player"])
        with self.assertRaisesRegex(ValueError, "invalid_menu_text"):
            changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "x" * 201, "2026-11-28", "text")
        with self.assertRaisesRegex(ValueError, "invalid_menu_kind"):
            changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Lasanha", "2026-11-28", "dish")
        changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Carne branca", "2026-11-28")
        self.assertIsNone(self.c.execute("SELECT 1 FROM v2_player_menu_changes").fetchone())

    def test_only_category_or_text_menus_and_known_categories(self):
        with self.assertRaisesRegex(ValueError, "menu_not_category"):
            changes.change_category(self.c, "a1", "u1", "2026-11-29", "lunch", "Peixe magro", "2026-11-28")
        with self.assertRaisesRegex(ValueError, "menu_not_category"):
            changes.change_category(self.c, "zz", "u1", "2026-11-30", "lunch", "Peixe magro", "2026-11-28")
        with self.assertRaisesRegex(ValueError, "invalid_menu_category"):
            changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Sushi", "2026-11-28")
        self.assertEqual(self.value("2026-11-29", "lunch"), "Lasanha")

    def test_later_backoffice_write_wins_over_mark(self):
        changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Peixe magro", "2026-11-28")
        menus = changes.annotate(self.c, "a1", [{"menu_date": "2026-11-28", "meal": "dinner", "kind": "category", "value": "Carne vermelha"}])
        self.assertNotIn("changed_by_player", menus[0])


if __name__ == "__main__":
    unittest.main()
