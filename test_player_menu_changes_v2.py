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

    def test_past_days_are_locked(self):
        with self.assertRaisesRegex(ValueError, "menu_change_closed"):
            changes.change_category(self.c, "a1", "u1", "2026-11-27", "dinner", "Peixe magro", "2026-11-28")
        self.assertEqual(self.value("2026-11-27", "dinner"), "Carne branca")

    def test_only_category_menus_and_known_categories(self):
        for meal in ("lunch", "dinner"):
            with self.assertRaisesRegex(ValueError, "menu_not_category"):
                changes.change_category(self.c, "a1", "u1", "2026-11-29", meal, "Peixe magro", "2026-11-28")
        with self.assertRaisesRegex(ValueError, "menu_not_category"):
            changes.change_category(self.c, "a1", "u1", "2026-11-30", "lunch", "Peixe magro", "2026-11-28")
        with self.assertRaisesRegex(ValueError, "invalid_menu_category"):
            changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Sushi", "2026-11-28")
        self.assertEqual(self.value("2026-11-29", "lunch"), "Lasanha")

    def test_later_backoffice_write_wins_over_mark(self):
        changes.change_category(self.c, "a1", "u1", "2026-11-28", "dinner", "Peixe magro", "2026-11-28")
        menus = changes.annotate(self.c, "a1", [{"menu_date": "2026-11-28", "meal": "dinner", "kind": "category", "value": "Carne vermelha"}])
        self.assertNotIn("changed_by_player", menus[0])


if __name__ == "__main__":
    unittest.main()
