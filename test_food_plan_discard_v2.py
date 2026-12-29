"""Descartar alterações: o rascunho volta à versão publicada (linhas sintéticas em memória)."""
import sqlite3
import unittest
import food_plan_drafts_v2 as drafts
import food_plan_publications_v2 as publications

class DiscardChangesTests(unittest.TestCase):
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

    def test_discard_restores_published_version_without_touching_publication(self):
        publications.publish(self.c,self.ident)
        published=publications.publication_for_draft(self.c,self.ident)["snapshot_json"]
        changed={**drafts.get(self.c,self.ident)}
        changed["meals"]=[{"name":"Lanche","options":[{"title":"Outra","foods":[{"id":"food","grams":50}],"notes":[]}]}]
        drafts.save(self.c,changed)
        self.assertTrue(drafts.get(self.c,self.ident)["publication"]["pending_changes"])
        before=drafts.get(self.c,self.ident)["updated_at"]
        result=publications.discard_changes(self.c,self.ident,before)
        self.assertFalse(result["publication"]["pending_changes"])
        self.assertGreater(result["updated_at"],before)
        restored=drafts.get(self.c,self.ident)
        self.assertEqual(restored["meals"][0]["options"][0]["title"],"Example")
        self.assertFalse(restored["publication"]["pending_changes"])
        self.assertEqual(publications.publication_for_draft(self.c,self.ident)["snapshot_json"],published)

    def test_discard_refuses_unpublished_stale_and_unknown(self):
        with self.assertRaisesRegex(ValueError,"not_published"):
            publications.discard_changes(self.c,self.ident)
        publications.publish(self.c,self.ident)
        with self.assertRaisesRegex(ValueError,"stale_draft"):
            publications.discard_changes(self.c,self.ident,1)
        with self.assertRaises(LookupError):
            publications.discard_changes(self.c,"missing")

if __name__=="__main__":
    unittest.main()
