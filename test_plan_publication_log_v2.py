"""Resumo automático das publicações (29/12/2026)."""
import sqlite3
import unittest

import food_plan_drafts_v2 as drafts
import food_plan_publications_v2 as publications
import plan_publication_log_v2 as log

LIB = {"f1": {"id": "f1", "display_name": "Pão", "variant": "edible", "edible_fraction": 1,
              "kcal": 250, "protein_g": 8, "carbs_g": 48, "fat_g": 2},
       "f2": {"id": "f2", "display_name": "Banana", "variant": "edible", "edible_fraction": 1,
              "kcal": 90, "protein_g": 1, "carbs_g": 21, "fat_g": 0}}


def plan(*options, meals=None):
    return {"meals": meals if meals is not None else [{"name": "Lanche", "options": list(options)}]}


class SummaryTests(unittest.TestCase):
    def test_first_publication(self):
        text = log.summarize(None, plan({"title": "A", "foods": [{"id": "f1", "grams": 100}]}), LIB)
        self.assertEqual(text, "plano criado · 1 refeição, 1 opção · 250 kcal")

    def test_changes(self):
        before = plan({"title": "A", "foods": [{"id": "f1", "grams": 100}]})
        after = plan({"title": "A", "foods": [{"id": "f1", "grams": 80}, {"id": "f2", "grams": 100}]},
                     {"title": "Bowl", "foods": [{"id": "f2", "grams": 100}]})
        text = log.summarize(before, after, LIB)
        self.assertIn("+1 opção em lanche (Bowl)", text)
        self.assertIn("+1 alimento em lanche (Banana)", text)
        self.assertIn("1 quantidade alterada", text)
        self.assertIn("kcal (antes 250)", text)

    def test_no_structural_change(self):
        same = plan({"title": "A", "foods": [{"id": "f1", "grams": 100}], "notes": ["x"]})
        self.assertEqual(log.summarize(same, same, LIB), "pequenos ajustes (notas ou nomes) · 250 kcal")


class PublishRecordsTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        self.c.executescript("""
            CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT);
            CREATE TABLE v2_athletes(id TEXT PRIMARY KEY, name TEXT, archived_at INTEGER);
            CREATE TABLE v2_player_links(user_id TEXT, athlete_id TEXT);
            CREATE TABLE v2_food_library(id TEXT PRIMARY KEY, active INTEGER, display_name TEXT, variant TEXT,
                edible_fraction REAL, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL);
            CREATE TABLE v2_plan_publications(id TEXT PRIMARY KEY);
            CREATE TABLE v2_food_plan_editor_publications(
                draft_id TEXT PRIMARY KEY, athlete_id TEXT, plan_type TEXT,
                snapshot_json TEXT, published_at INTEGER, state TEXT);
            INSERT INTO users VALUES('p','player');
            INSERT INTO v2_athletes VALUES('a','Synthetic',NULL);
            INSERT INTO v2_player_links VALUES('p','a');
            INSERT INTO v2_food_library VALUES('food',1,'Food','edible',1,100,5,10,2);
        """)
        drafts.initialize(self.c)
        log.initialize(self.c)

    def test_each_publication_adds_a_line(self):
        base = {"name": "S", "athlete_id": "a", "player_id": "p", "plan_type": "Plano geral",
                "meals": [{"name": "Lanche", "options": [{"title": "A", "foods": [{"id": "food", "grams": 100}], "notes": []}]}]}
        ident = drafts.save(self.c, base)
        publications.publish(self.c, ident)
        saved = drafts.get(self.c, ident)
        saved["meals"][0]["options"][0]["foods"][0]["grams"] = 150
        drafts.save(self.c, saved)
        publications.publish(self.c, ident)
        rows = log.for_athlete(self.c, "a")
        self.assertEqual(len(rows), 2)
        self.assertIn("1 quantidade alterada", rows[0]["summary"])
        self.assertTrue(rows[1]["summary"].startswith("plano criado"))


if __name__ == "__main__":
    unittest.main()
