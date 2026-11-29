"""Regression checks for reclassification, using synthetic in-memory rows."""
import sqlite3
import unittest
import food_plan_drafts_v2 as drafts
import food_plan_publications_v2 as publications

class PlanTypeEditTests(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:")
        self.c.row_factory=sqlite3.Row
        self.c.executescript("""
            CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT);
            CREATE TABLE v2_athletes(id TEXT PRIMARY KEY, name TEXT, archived_at INTEGER);
            CREATE TABLE v2_player_links(user_id TEXT, athlete_id TEXT);
            CREATE TABLE v2_food_library(id TEXT PRIMARY KEY, active INTEGER);
            CREATE TABLE v2_plan_publications(id TEXT PRIMARY KEY);
            CREATE TABLE v2_food_plan_editor_publications(
                draft_id TEXT PRIMARY KEY, athlete_id TEXT, plan_type TEXT,
                snapshot_json TEXT, published_at INTEGER, state TEXT);
            CREATE UNIQUE INDEX pub_owner_type ON v2_food_plan_editor_publications(athlete_id,plan_type);
            INSERT INTO users VALUES('p','player');
            INSERT INTO v2_athletes VALUES('a','Synthetic',NULL);
            INSERT INTO v2_player_links VALUES('p','a');
            INSERT INTO v2_food_library VALUES('food',1);
        """)
        drafts.initialize(self.c)
        self.plan={"name":"Synthetic","athlete_id":"a","player_id":"p",
                   "plan_type":"Plano geral","meals":[{"name":"Lanche","options":[
                       {"title":"Example","foods":[{"id":"food","grams":100}],"notes":["Note"]}]}]}
        self.ident=drafts.save(self.c,self.plan)
        self.plan=drafts.get(self.c,self.ident)

    def tearDown(self):
        self.c.close()

    def test_reclassification_keeps_id_meals_and_previous_publication(self):
        publications.publish(self.c,self.ident)
        old=drafts.get(self.c,self.ident)
        updated={**old,"plan_type":"Plano amarelo"}
        self.assertEqual(drafts.save(self.c,updated),self.ident)
        saved=drafts.get(self.c,self.ident)
        self.assertEqual(saved["meals"],old["meals"])
        self.assertEqual(saved["plan_type"],"Plano amarelo")
        self.assertTrue(saved["publication"]["pending_changes"])
        self.assertIn("Plano geral",publications.published_for_athlete(self.c,"a"))
        self.assertNotIn("Plano amarelo",publications.published_for_athlete(self.c,"a"))
        publications.publish(self.c,self.ident)
        self.assertIn("Plano amarelo",publications.published_for_athlete(self.c,"a"))
        self.assertNotIn("Plano geral",publications.published_for_athlete(self.c,"a"))

    def test_existing_target_draft_is_not_overwritten(self):
        other=drafts.save(self.c,{**self.plan,"id":"","plan_type":"Plano amarelo"})
        with self.assertRaisesRegex(ValueError,"plan_type_exists"):
            drafts.save(self.c,{**self.plan,"plan_type":"Plano amarelo"})
        self.assertEqual(drafts.get(self.c,self.ident)["plan_type"],"Plano geral")
        self.assertEqual(drafts.get(self.c,other)["plan_type"],"Plano amarelo")

    def test_published_target_reserved_even_after_other_draft_changes(self):
        other=drafts.save(self.c,{**self.plan,"id":"","plan_type":"Plano amarelo"})
        publications.publish(self.c,other)
        drafts.save(self.c,{**drafts.get(self.c,other),"plan_type":"Plano azul"})
        with self.assertRaisesRegex(ValueError,"plan_type_exists"):
            drafts.save(self.c,{**self.plan,"plan_type":"Plano amarelo"})

if __name__=="__main__":
    unittest.main()
