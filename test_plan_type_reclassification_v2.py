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
            CREATE TABLE v2_food_library(id TEXT PRIMARY KEY, active INTEGER, display_name TEXT);
            CREATE TABLE v2_plan_publications(id TEXT PRIMARY KEY);
            CREATE TABLE v2_food_plan_editor_publications(
                draft_id TEXT PRIMARY KEY, athlete_id TEXT, plan_type TEXT,
                snapshot_json TEXT, published_at INTEGER, state TEXT);
            CREATE UNIQUE INDEX pub_owner_type ON v2_food_plan_editor_publications(athlete_id,plan_type);
            INSERT INTO users VALUES('p','player');
            INSERT INTO v2_athletes VALUES('a','Synthetic',NULL);
            INSERT INTO v2_player_links VALUES('p','a');
            INSERT INTO v2_food_library VALUES('food',1,'Food');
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

    def test_unchanged_daily_translation_remains_approved(self):
        import content_translations_v2 as store
        import app_translation_plans_v2 as translations
        store.initialize(self.c)
        publications.publish(self.c,self.ident)
        before=publications.publication_for_draft(self.c,self.ident)["snapshot_json"]
        key={"entity_kind":"plan","entity_id":"pub:"+translations._ref(self.ident,before),
             "field_path":"meals/0/options/0/title","source_text":"Example"}
        store.submit(self.c,**key,translated_text="Sample",actor_id="admin")
        store.approve(self.c,**key,reviewer_id="admin",
                      expected_candidate_hash=translations._hash("Sample"))
        drafts.save(self.c,{**drafts.get(self.c,self.ident),"plan_type":"Plano amarelo"})
        publications.publish(self.c,self.ident)
        after=publications.publication_for_draft(self.c,self.ident)["snapshot_json"]
        row=translations._existing(self.c,translations._ref(self.ident,after))[key["field_path"]]
        self.assertEqual((row["status"],row["translated_text"]),("approved","Sample"))
        self.assertEqual(translations._existing(self.c,translations._ref(self.ident,before))[key["field_path"]]["status"],"approved")

    def test_peri_match_timings_cannot_be_silently_removed(self):
        timed={**self.plan,"plan_type":"Plano Peri-jogo","id":"","meals":[
            {"name":"Intra jogo","options":[{"foods":[{"id":"food","grams":100,"timing":"half_time"}],"notes":[]}]}]}
        ident=drafts.save(self.c,timed)
        with self.assertRaisesRegex(ValueError,"plan_type_has_timings"):
            drafts.save(self.c,{**drafts.get(self.c,ident),"plan_type":"Plano azul"})

if __name__=="__main__":
    unittest.main()
