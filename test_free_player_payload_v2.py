"""Real in-memory published snapshots: free meals never become consumption options."""
import json
import unittest
from unittest.mock import patch
from tests.test_food_plan_player_v2 import PlayerPlanPublicationTests, plan, meal, opt, f
import food_plan_player_v2 as player


class FreePlayerPayloadTests(unittest.TestCase):
    def setUp(self):
        # Reuse the existing production-reader fixture without inheriting its tests.
        fixture=PlayerPlanPublicationTests()
        fixture.setUp()
        self.c=fixture.c
        self.add=fixture.add
        self.addCleanup(self.c.close)
        free=meal("Almoço",opt(f("bread",100)))
        free["free_meal"]={"mode":"manual","manual_nutrition":{"kcal":1200,"protein_g":50},
                           "show_foods":False,"show_nutrition":False,"guidance":"Desfruta da refeição."}
        self.add(plan("Plano livre",[free]),"free")

    def payload(self, enabled=True, athlete="a1"):
        with patch("free_plan_v2.ENABLED",enabled):
            return player.player_plans(self.c,athlete)

    def test_opt_in_payload_hides_foods_but_retains_planned_energy(self):
        result=self.payload()
        value=result["free_meals"]["lunch"]
        self.assertEqual(value["nutrition"]["kcal"],1200.0)
        self.assertIsNone(value["nutrition"]["carbs_g"])
        self.assertFalse(value["show_nutrition"])
        self.assertNotIn("reference_options",value)
        self.assertNotIn("bread",json.dumps(value))
        self.assertNotIn("free",player.COLORS)
        self.assertFalse(any(result["options_by_color"].get("free",{}).values()))

    def test_confirmation_ui_requires_all_three_gates(self):
        flags={"MILE_FREE_CONSUMPTION_ENABLED":"1","MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1",
               "MILE_FREE_CONFIRM_UI_ENABLED":"1"}
        with patch.dict("os.environ",flags):
            self.assertTrue(self.payload()["free_meals"]["lunch"]["confirm_enabled"])
            for name in flags:
                with self.subTest(flag=name),patch.dict("os.environ",{name:"0"}):
                    self.assertFalse(self.payload()["free_meals"]["lunch"]["confirm_enabled"])

    def test_free_menu_and_switch_ui_have_independent_gates(self):
        flags={"MILE_FREE_CONSUMPTION_ENABLED":"1","MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1",
               "MILE_FREE_CONFIRM_UI_ENABLED":"1","MILE_FREE_MEAL_MENU_UI_ENABLED":"1",
               "MILE_FREE_COLOR_SWITCH_ENABLED":"1"}
        with patch.dict("os.environ",flags):
            meal=self.payload()["free_meals"]["lunch"]
            self.assertTrue(meal["meal_menu_enabled"])
            self.assertTrue(meal["color_switch_enabled"])
            with patch.dict("os.environ",{"MILE_FREE_COLOR_SWITCH_ENABLED":"0"}):
                meal=self.payload()["free_meals"]["lunch"]
                self.assertTrue(meal["meal_menu_enabled"])
                self.assertFalse(meal["color_switch_enabled"])
            with patch.dict("os.environ",{"MILE_FREE_MEAL_MENU_UI_ENABLED":"0"}):
                meal=self.payload()["free_meals"]["lunch"]
                self.assertTrue(meal["confirm_enabled"])
                self.assertFalse(meal["meal_menu_enabled"])
                self.assertFalse(meal["color_switch_enabled"])

    def test_food_edit_ui_is_opt_in(self):
        flags={"MILE_FREE_CONSUMPTION_ENABLED":"1","MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1",
               "MILE_FREE_CONFIRM_UI_ENABLED":"1","MILE_FREE_EDIT_UI_ENABLED":"1"}
        with patch.dict("os.environ",flags):
            self.assertTrue(self.payload()["free_meals"]["lunch"]["edit_enabled"])
            with patch.dict("os.environ",{"MILE_FREE_EDIT_UI_ENABLED":"0"}):
                self.assertFalse(self.payload()["free_meals"]["lunch"]["edit_enabled"])

    def test_no_other_athlete_or_disabled_flag(self):
        self.assertNotIn("free_meals",self.payload(athlete="a2"))
        self.assertNotIn("free_meals",self.payload(enabled=False))

    def test_republication_does_not_recalculate_confirmed_consumption(self):
        # Exercise the actual publication reader, Free service and record
        # storage together. Only the unrelated calendar assignment is mocked.
        from contextlib import ExitStack
        import consumption_records_v2 as records
        import free_consumption_service_v2 as service
        records.initialize(self.c)
        first_day, second_day = "2026-12-25", "2026-12-26"
        flags = {"MILE_FREE_CONSUMPTION_ENABLED": "1",
                 "MILE_FREE_ESTIMATE_CONFIRM_ENABLED": "1"}
        body = {"free_meal": True, "date": first_day,
                "meal": "lunch", "status": "all"}
        with ExitStack() as stack:
            stack.enter_context(patch("free_plan_v2.ENABLED", True))
            stack.enter_context(patch.dict("os.environ", flags))
            stack.enter_context(patch("microcycles_v2.get_model",
                                      return_value={"classifications": []}))
            stack.enter_context(patch("microcycles_v2.list_matches", return_value=[]))
            stack.enter_context(patch("calendar_v2.classify_range", return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_days", return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_colors", return_value={
                day: {"lunch": {"color": "free"}}
                for day in (first_day, second_day)}))
            self.assertTrue(service.save(self.c, "a1", body)["saved"])
            before, = records.read_range(self.c, "a1", first_day, first_day)
            self.assertEqual(before["nutrition"]["kcal"], 1200)
            self.assertIsNone(before["nutrition"]["carbs_g"])
            self.assertEqual(before["prescription"]["origin"], "free_estimate_confirmed")
            self.assertEqual(before["consumed_foods"], [])
            raw = self.c.execute(
                "SELECT snapshot_json FROM v2_food_plan_editor_publications "
                "WHERE draft_id='free'").fetchone()["snapshot_json"]
            updated = json.loads(raw)
            updated["meals"][0]["free_meal"]["manual_nutrition"]["kcal"] = 1500
            self.c.execute(
                "UPDATE v2_food_plan_editor_publications SET snapshot_json=?, published_at=? "
                "WHERE draft_id='free'", (json.dumps(updated), 200))
            self.assertEqual(player.free_plan(self.c, "a1")["meals"]["lunch"]["nutrition"]["kcal"], 1500)
            self.assertEqual(records.read_range(self.c, "a1", first_day, first_day), [before])
            self.assertTrue(service.save(self.c, "a1", {**body, "date": second_day})["saved"])
            old, new = records.read_range(self.c, "a1", first_day, second_day)
            self.assertEqual(old, before)
            self.assertEqual(new["nutrition"]["kcal"], 1500)
            self.assertIsNone(new["nutrition"]["carbs_g"])
            self.assertEqual(new["consumed_foods"], [])
            self.assertEqual(records.read_range(self.c, "a2", first_day, second_day), [])

    def test_dated_reader_and_consumption_use_same_historical_version(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        from contextlib import ExitStack
        import food_plan_history_v2 as history
        import consumption_records_v2 as records
        import free_consumption_service_v2 as service
        history.initialize(self.c)
        records.initialize(self.c)
        def stamp(day):
            return int(datetime(2026, 12, day, 12,
                tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())
        raw = self.c.execute("SELECT * FROM v2_food_plan_editor_publications "
                             "WHERE draft_id='free'").fetchone()
        first = dict(raw)
        first["published_at"] = stamp(24)
        second = dict(first, published_at=stamp(26))
        updated = json.loads(first["snapshot_json"])
        updated["meals"][0]["free_meal"]["manual_nutrition"]["kcal"] = 1500
        second["snapshot_json"] = json.dumps(updated)
        history.record_transition(self.c, None, first)
        history.record_transition(self.c, first, second)
        self.c.execute("UPDATE v2_food_plan_editor_publications SET snapshot_json=?, published_at=? "
                       "WHERE draft_id='free'", (second["snapshot_json"], second["published_at"]))
        days = ("2026-12-23", "2026-12-25", "2026-12-26")
        flags = {"MILE_GENERAL_FREE_HISTORY_ENABLED":"1",
                 "MILE_FREE_CONSUMPTION_ENABLED":"1",
                 "MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1"}
        with ExitStack() as stack:
            stack.enter_context(patch.dict("os.environ", flags))
            stack.enter_context(patch("free_plan_v2.ENABLED", True))
            stack.enter_context(patch("microcycles_v2.get_model",
                                      return_value={"classifications":[]}))
            stack.enter_context(patch("microcycles_v2.list_matches", return_value=[]))
            stack.enter_context(patch("calendar_v2.classify_range", return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_days", return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_colors", return_value={
                day:{"lunch":{"color":"free"}} for day in days}))
            self.assertIsNone(player.free_plan(self.c, "a1", day=days[0]))
            self.assertIsNone(player.free_plan(self.c, "a2", day=days[1]))
            for day, expected in zip(days[1:], (1200, 1500)):
                value = player.free_plan(self.c, "a1", day=day)["meals"]["lunch"]
                self.assertEqual(value["nutrition"]["kcal"], expected)
                self.assertIsNone(value["nutrition"]["carbs_g"])
                self.assertNotIn("reference_options", value)
                body={"free_meal":True,"date":day,"meal":"lunch","status":"all"}
                self.assertTrue(service.save(self.c, "a1", body)["saved"])
                row, = records.read_range(self.c, "a1", day, day)
                self.assertEqual(row["nutrition"]["kcal"], expected)
                self.assertEqual(row["consumed_foods"], [])
            body={"free_meal":True,"date":days[0],"meal":"lunch","status":"all"}
            self.assertIsNone(service.save(self.c, "a1", body))
            self.assertEqual(records.read_range(self.c, "a1", days[0], days[0]), [])
        self.assertEqual(player.free_plan(self.c,"a1",day=days[1])["meals"]["lunch"]["nutrition"]["kcal"],1500)

    def test_untracked_publication_has_no_invented_history(self):
        import food_plan_history_v2 as history
        from datetime import datetime
        from zoneinfo import ZoneInfo
        history.initialize(self.c)
        stamp=int(datetime(2026,12,26,12,tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())
        self.c.execute("UPDATE v2_food_plan_editor_publications SET published_at=? WHERE draft_id='free'",(stamp,))
        with patch.dict("os.environ",{"MILE_GENERAL_FREE_HISTORY_ENABLED":"1"}):
            self.assertIsNone(player.free_plan(self.c,"a1",day="2026-12-25"))
            self.assertIsNotNone(player.free_plan(self.c,"a1",day="2026-12-26"))

    def test_calendar_payload_keeps_explicit_empty_days_and_ui_permissions(self):
        import food_plan_history_v2 as history
        from datetime import datetime
        from zoneinfo import ZoneInfo
        history.initialize(self.c)
        stamp = int(datetime(2026,12,26,12,tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())
        self.c.execute("UPDATE v2_food_plan_editor_publications SET published_at=? WHERE draft_id='free'",(stamp,))
        days = ["2026-12-25","2026-12-26"]
        flags = {"MILE_GENERAL_FREE_HISTORY_ENABLED":"1","MILE_FREE_CONSUMPTION_ENABLED":"1",
                 "MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1","MILE_FREE_CONFIRM_UI_ENABLED":"1"}
        with patch.dict("os.environ",flags), patch("free_plan_v2.ENABLED",True), \
                patch.object(player,"GENERAL_PLAN_ENABLED",True):
            result = player.dated_special_plans(self.c,"a1",days)
            self.assertEqual(result[days[0]], {"general_options":{},"free_meals":{}})
            meal = result[days[1]]["free_meals"]["lunch"]
            self.assertEqual(meal["nutrition"]["kcal"],1200)
            self.assertTrue(meal["confirm_enabled"])
            self.assertNotIn("reference_options",meal)
            with patch.dict("os.environ",{"MILE_GENERAL_FREE_HISTORY_ENABLED":"0"}):
                self.assertIsNone(player.dated_special_plans(self.c,"a1",days))

    def test_free_guidance_uses_only_approved_version_bound_translation(self):
        import hashlib
        raw=self.c.execute("SELECT snapshot_json FROM v2_food_plan_editor_publications "
                           "WHERE draft_id='free'").fetchone()["snapshot_json"]
        ref="pub:"+hashlib.sha256(("free\0"+raw).encode()).hexdigest()
        source="Desfruta da refeição."
        self.c.execute("""CREATE TABLE v2_content_translations (
            entity_kind TEXT,entity_id TEXT,field_path TEXT,language TEXT,
            source_hash TEXT,translated_text TEXT,status TEXT)""")
        self.c.execute("INSERT INTO v2_content_translations VALUES(?,?,?,?,?,?,?)",
                       ("plan",ref,"meals/0/free_meal/guidance","en",
                        hashlib.sha256(source.encode()).hexdigest(),"Enjoy your meal.","pending"))
        with patch.dict("os.environ",{"MILE_APP_TRANSLATIONS_ENABLED":"1"}):
            pt=player.free_plan(self.c,"a1","pt")["meals"]["lunch"]
            pending=player.free_plan(self.c,"a1","en")["meals"]["lunch"]
            self.assertEqual(pending["guidance"],source)
            self.c.execute("UPDATE v2_content_translations SET status='approved'")
            en=player.free_plan(self.c,"a1","en")["meals"]["lunch"]
            self.assertEqual(en["guidance"],"Enjoy your meal.")
            self.assertEqual(en["nutrition"],pt["nutrition"])
            self.assertNotIn("reference_options",en)
            self.c.execute("UPDATE v2_content_translations SET source_hash='stale'")
            stale=player.free_plan(self.c,"a1","en")["meals"]["lunch"]
            self.assertEqual(stale["guidance"],source)
        self.assertEqual(self.c.execute("SELECT snapshot_json FROM v2_food_plan_editor_publications "
                                        "WHERE draft_id='free'").fetchone()["snapshot_json"],raw)

    def test_startup_audit_accepts_empty_manual_option_but_rejects_bad_free_estimate(self):
        raw = self.c.execute("SELECT snapshot_json FROM v2_food_plan_editor_publications "
                             "WHERE draft_id='free'").fetchone()["snapshot_json"]
        value = json.loads(raw)
        value["meals"][0]["options"] = [{"foods":[],"notes":[]}]
        self.c.execute("UPDATE v2_food_plan_editor_publications SET snapshot_json=? "
                       "WHERE draft_id='free'", (json.dumps(value),))
        result = player.audit_published_options(self.c)
        self.assertEqual(result["bad_options"],0)
        self.assertEqual(result["options"],0)
        value["meals"][0]["free_meal"]={"mode":"foods"}
        self.c.execute("UPDATE v2_food_plan_editor_publications SET snapshot_json=? "
                       "WHERE draft_id='free'", (json.dumps(value),))
        self.assertEqual(player.audit_published_options(self.c)["bad_options"],1)

    def test_draft_is_not_returned(self):
        self.c.execute("UPDATE v2_food_plan_editor_publications SET state='transitional' WHERE draft_id='free'")
        self.assertNotIn("free_meals",self.payload())


if __name__=="__main__":
    unittest.main()
