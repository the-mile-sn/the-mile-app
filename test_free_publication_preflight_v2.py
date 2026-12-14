"""Publication preflight and draft isolation for Free plans."""
import sqlite3
import unittest
from unittest.mock import patch
import food_plan_publications_v2 as publications
import food_plan_drafts_v2 as drafts
from test_plan_type_reclassification_v2 import PlanTypeEditTests


class FreePublicationPreflightTests(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory=sqlite3.Row
        self.c.executescript("""
            CREATE TABLE v2_food_library(id TEXT,variant TEXT,edible_fraction REAL,
                kcal REAL,protein_g REAL,carbs_g REAL,fat_g REAL,active INTEGER);
            INSERT INTO v2_food_library VALUES('food','plain',1,250,10,50,2,1);
        """)

    def plan(self, mode="manual", foods=None):
        value={"name":"Test","plan_type":"Plano livre","meals":[
            {"name":"Almoço","options":[{"foods":foods or [],"notes":[]}],
             "free_meal":{"mode":mode,**({"manual_nutrition":{"kcal":1200}} if mode=="manual" else {})}}]}
        return drafts.validate(value)

    def test_manual_without_foods_and_library_estimate_are_valid(self):
        self.assertTrue(publications.validate_free_publication(self.c,self.plan()))
        self.assertTrue(publications.validate_free_publication(self.c,self.plan("foods",[{"id":"food","grams":100}])))
        self.assertEqual(self.c.total_changes,1)

    def test_incomplete_or_ambiguous_estimates_are_not_publishable(self):
        with self.assertRaisesRegex(ValueError,"missing_free_estimate"):
            publications.validate_free_publication(self.c,self.plan("foods"))
        with self.assertRaisesRegex(ValueError,"missing_quantity"):
            publications.validate_free_publication(self.c,self.plan("foods",[{"id":"food"}]))
        with self.assertRaisesRegex(ValueError,"missing_food"):
            publications.validate_free_publication(self.c,self.plan("foods",[{"id":"unknown","grams":100}]))
        data=self.plan()
        data["meals"].append(dict(data["meals"][0]))
        with self.assertRaisesRegex(ValueError,"ambiguous_free_meal"):
            publications.validate_free_publication(self.c,data)

    def test_publication_guard_keeps_current_published_plan_unchanged(self):
        fixture=PlanTypeEditTests()
        fixture.setUp()
        self.addCleanup(fixture.tearDown)
        c=fixture.c
        publications.publish(c,fixture.ident)
        original=dict(publications.publication_for_draft(c,fixture.ident))
        value=drafts.get(c,fixture.ident)
        value["plan_type"]="Plano livre"
        drafts.save(c,value)
        with self.assertRaisesRegex(ValueError,"free_plan_rollout_pending"):
            publications.publish(c,fixture.ident)
        self.assertEqual(dict(publications.publication_for_draft(c,fixture.ident)),original)
        self.assertIn("Plano geral",publications.published_for_athlete(c,"a"))
        self.assertNotIn("Plano livre",publications.published_for_athlete(c,"a"))


if __name__=="__main__":
    unittest.main()
