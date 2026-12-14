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


class PublicationHistoryTests(unittest.TestCase):
    def setUp(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        import food_plan_history_v2 as history
        self.history = history
        self.c = sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory = sqlite3.Row
        history.initialize(self.c)
        self.stamp = lambda day, hour=12: int(datetime(
            2026, 12, day, hour, tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())

    def row(self, day, kcal, kind="Plano livre", athlete="a", state="published",
            draft="free", hour=12):
        import json
        return {"draft_id": draft, "athlete_id": athlete, "plan_type": kind,
                "published_at": self.stamp(day, hour), "state": state,
                "snapshot_json": json.dumps({"kcal": kcal})}

    def as_of(self, day, kind="Plano livre", athlete="a"):
        return self.history.as_of(self.c, athlete, kind, day)

    def test_previous_version_is_preserved_and_no_dates_are_invented(self):
        first, second = self.row(13, 1200), self.row(15, 1500)
        self.history.record_transition(self.c, first, second)
        self.assertIsNone(self.as_of("2026-12-12"))
        self.assertEqual(self.as_of("2026-12-13")["snapshot_json"], first["snapshot_json"])
        self.assertEqual(self.as_of("2026-12-14")["snapshot_json"], first["snapshot_json"])
        self.assertEqual(self.as_of("2026-12-15")["snapshot_json"], second["snapshot_json"])
        self.assertIsNone(self.as_of("2026-12-15", athlete="b"))

    def test_same_day_latest_revision_and_independent_types(self):
        first, second = self.row(13, 1200), self.row(13, 1500)
        self.history.record_transition(self.c, None, first)
        self.history.record_transition(self.c, first, second)
        general = self.row(13, 600, kind="Plano geral", draft="general")
        self.history.record_transition(self.c, None, general)
        self.assertEqual(self.as_of("2026-12-13")["revision"], 2)
        self.assertEqual(self.as_of("2026-12-13")["snapshot_json"], second["snapshot_json"])
        self.assertEqual(self.as_of("2026-12-13", kind="Plano geral")["snapshot_json"],
                         general["snapshot_json"])

    def test_reclassification_closes_old_type_without_erasing_history(self):
        free = self.row(13, 1200)
        general = self.row(15, 600, kind="Plano geral")
        self.history.record_transition(self.c, None, free)
        self.history.record_transition(self.c, free, general)
        self.assertEqual(self.as_of("2026-12-14")["snapshot_json"], free["snapshot_json"])
        self.assertIsNone(self.as_of("2026-12-15"))
        self.assertIsNone(self.as_of("2026-12-14", kind="Plano geral"))
        self.assertEqual(self.as_of("2026-12-15", kind="Plano geral")["snapshot_json"],
                         general["snapshot_json"])

    def test_ordinary_and_transitional_plans_do_not_create_history(self):
        ordinary = self.row(13, 400, kind="Plano azul")
        self.history.record_transition(self.c, None, ordinary)
        transitional = self.row(13, 1200, state="transitional")
        current = self.row(15, 1500)
        self.history.record_transition(self.c, transitional, current)
        self.assertIsNone(self.as_of("2026-12-14"))
        self.assertEqual(self.as_of("2026-12-15")["revision"], 1)
        self.assertEqual(self.c.execute(
            "SELECT COUNT(*) FROM v2_general_free_publication_history").fetchone()[0], 1)

    def test_mismatch_and_rollback_do_not_replace_history(self):
        first, second = self.row(13, 1200), self.row(15, 1500)
        self.history.record_transition(self.c, None, first)
        self.c.commit()
        with self.assertRaisesRegex(ValueError, "publication_history_mismatch"):
            self.history.record_transition(self.c, self.row(13, 999), second)
        self.history.record_transition(self.c, first, second)
        self.c.rollback()
        self.assertEqual(self.as_of("2026-12-15")["snapshot_json"], first["snapshot_json"])


class PublicationHistoryWriterTests(unittest.TestCase):
    def setUp(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        import food_plan_history_v2 as history
        self.history = history
        fixture = PlanTypeEditTests()
        fixture.setUp()
        self.addCleanup(fixture.tearDown)
        self.c, self.ident = fixture.c, fixture.ident
        self.stamp = lambda day: int(datetime(
            2026, 12, day, 12, tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())
        self.history.initialize(self.c)
        self.c.commit()
        flag = patch.dict("os.environ", {"MILE_GENERAL_FREE_HISTORY_ENABLED": "1"})
        flag.start()
        self.addCleanup(flag.stop)

    def publish(self, day):
        with patch.object(publications.time, "time", return_value=self.stamp(day)):
            return publications.publish(self.c, self.ident)

    def history_at(self, day):
        return self.history.as_of(self.c, "a", "Plano geral", day)

    def test_real_publish_and_draft_save_have_distinct_history(self):
        self.publish(13)
        original = self.history_at("2026-12-13")
        self.assertEqual(original["snapshot_json"],
                         publications.publication_for_draft(self.c, self.ident)["snapshot_json"])
        data = drafts.get(self.c, self.ident)
        data["meals"][0]["options"][0]["foods"][0]["grams"] = 150
        drafts.save(self.c, data)
        self.assertEqual(self.history_at("2026-12-15"), original)
        self.publish(15)
        self.assertEqual(self.history_at("2026-12-14"), original)
        self.assertEqual(self.history_at("2026-12-15")["revision"], 2)
        self.assertNotEqual(self.history_at("2026-12-15")["snapshot_json"],
                            original["snapshot_json"])
        self.assertEqual(self.history_at("2026-12-15")["snapshot_json"],
                         publications.publication_for_draft(self.c, self.ident)["snapshot_json"])

    def test_disabled_gate_keeps_previous_behavior_and_livre_still_blocked(self):
        with patch.dict("os.environ", {"MILE_GENERAL_FREE_HISTORY_ENABLED": "0"}):
            self.publish(13)
        self.assertIsNone(self.history_at("2026-12-13"))
        data = drafts.get(self.c, self.ident)
        data["plan_type"] = "Plano livre"
        drafts.save(self.c, data)
        with self.assertRaisesRegex(ValueError, "free_plan_rollout_pending"):
            self.publish(15)
        self.assertIsNone(self.history_at("2026-12-15"))
        self.assertEqual(publications.publication_for_draft(self.c, self.ident)["plan_type"],
                         "Plano geral")

    def test_free_publication_requires_all_gates_and_preserves_history(self):
        import json
        for column, value in (("variant","TEXT DEFAULT 'plain'"),
                              ("edible_fraction","REAL DEFAULT 1"),
                              ("kcal","REAL DEFAULT 250"),
                              ("protein_g","REAL DEFAULT 10"),
                              ("carbs_g","REAL DEFAULT 50"),
                              ("fat_g","REAL DEFAULT 2")):
            self.c.execute("ALTER TABLE v2_food_library ADD COLUMN "+column+" "+value)
        data = drafts.get(self.c, self.ident)
        data["plan_type"] = "Plano livre"
        data["meals"] = [{"name":"Almoço","options":[{"foods":[],"notes":[]}],
                          "free_meal":{"mode":"manual","manual_nutrition":{"kcal":1200},
                                       "show_foods":False,"show_nutrition":False}}]
        drafts.save(self.c, data)
        flags = {"MILE_FREE_PLAN_ENABLED":"1","MILE_GENERAL_FREE_HISTORY_ENABLED":"1",
                 "MILE_FREE_PUBLICATION_ENABLED":"1"}
        for key in flags:
            with patch.dict("os.environ",{**flags,key:"0"}):
                self.assertFalse(publications.free_publication_enabled())
                with self.assertRaisesRegex(ValueError,"free_plan_rollout_pending"):
                    self.publish(13)
                self.assertIsNone(publications.publication_for_draft(self.c,self.ident))
        with patch.dict("os.environ",flags):
            self.assertTrue(publications.free_publication_enabled())
            self.publish(13)
            first = self.history.as_of(self.c,"a","Plano livre","2026-12-13")
            self.assertEqual(json.loads(first["snapshot_json"])["meals"][0]["free_meal"]["manual_nutrition"]["kcal"],1200)
            self.assertIsNone(self.history.as_of(self.c,"a","Plano livre","2026-12-12"))
            updated = drafts.get(self.c,self.ident)
            updated["meals"][0]["free_meal"]["manual_nutrition"]["kcal"] = 1500
            drafts.save(self.c,updated)
            self.assertEqual(self.history.as_of(self.c,"a","Plano livre","2026-12-15"),first)
            self.publish(15)
            self.assertEqual(self.history.as_of(self.c,"a","Plano livre","2026-12-14"),first)
            second = self.history.as_of(self.c,"a","Plano livre","2026-12-15")
            self.assertEqual(second["revision"],2)
            self.assertEqual(json.loads(second["snapshot_json"])["meals"][0]["free_meal"]["manual_nutrition"]["kcal"],1500)
            self.assertEqual(publications.publication_for_draft(self.c,self.ident)["snapshot_json"],second["snapshot_json"])
            updated = drafts.get(self.c,self.ident)
            updated["meals"][0]["free_meal"]={"mode":"foods"}
            drafts.save(self.c,updated)
            with self.assertRaisesRegex(ValueError,"missing_free_estimate"):
                self.publish(16)
            self.assertEqual(self.history.as_of(self.c,"a","Plano livre","2026-12-16"),second)
            self.assertEqual(publications.publication_for_draft(self.c,self.ident)["snapshot_json"],second["snapshot_json"])

    def test_history_failure_rolls_back_publication_in_caller_transaction(self):
        self.publish(13)
        before = dict(publications.publication_for_draft(self.c, self.ident))
        original = self.history_at("2026-12-13")
        data = drafts.get(self.c, self.ident)
        data["meals"][0]["options"][0]["foods"][0]["grams"] = 200
        drafts.save(self.c, data)
        self.c.commit()
        with patch.object(self.history, "record_transition", side_effect=ValueError("test_history_failure")):
            with self.assertRaisesRegex(ValueError, "test_history_failure"):
                with self.c:
                    self.publish(15)
        self.assertEqual(dict(publications.publication_for_draft(self.c, self.ident)), before)
        self.assertEqual(self.history_at("2026-12-15"), original)
        self.assertTrue(drafts.get(self.c, self.ident)["publication"]["pending_changes"])


class FreeGuidanceTranslationTests(unittest.TestCase):
    def test_guidance_is_private_version_bound_text_not_a_shared_suggestion(self):
        import app_translation_plans_v2 as translations
        import app_translation_recovery_v2 as recovery
        plan = {"plan_type":"Plano livre","meals":[{"name":"Almoço",
                "free_meal":{"guidance":"Desfruta da refeição.","mode":"manual",
                             "manual_nutrition":{"kcal":1200}},
                "options":[]}]}
        fields, _, _ = translations._fields(plan,{})
        self.assertEqual(len(fields),1)
        field = fields[0]
        self.assertEqual(field["field_path"],"meals/0/free_meal/guidance")
        self.assertTrue(translations._PATH.fullmatch(field["field_path"]))
        self.assertEqual(field["source_text"],"Desfruta da refeição.")
        self.assertTrue(field["sensitive"])
        self.assertEqual(field["field_kind"],"free_guidance")
        self.assertIsNone(translations._group_identity(field,plan))
        self.assertEqual(recovery._candidate(None,field,plan),(None,False))
        plan["plan_type"]="Plano azul"
        self.assertEqual(translations._fields(plan,{})[0],[])


if __name__=="__main__":
    unittest.main()
