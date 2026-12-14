"""Isolated Free-consumption integration; no production DB."""
import sqlite3
import unittest
from contextlib import ExitStack
from unittest.mock import patch
import free_consumption_service_v2 as service
import consumption_records_v2 as records


class FreeServiceTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory = sqlite3.Row
        records.initialize(self.c)
        self.day = "2026-12-25"
        self.body = {"free_meal": True, "date": self.day, "meal": "lunch",
                     "status": "partial", "additional": [{"id":"rice","grams":150}]}
        self.current = {"draft_id":"free-plan", "show_nutrition":False,
                        "nutrition":{"kcal":1200,"protein_g":50,"carbs_g":None,"fat_g":None}}
        self.library = {"rice":{"active":1,"display_name":"Arroz","kcal":100,
                                "protein_g":2,"carbs_g":20,"fat_g":1}}
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.lookup = self.stack.enter_context(patch.object(service.source,"free_actual_source",return_value=self.current))
        self.stack.enter_context(patch.object(service.nutrition,"active_library",return_value=self.library))

    def test_preview_has_no_write_and_respects_hidden_estimate(self):
        result=service.preview(self.c,"a",self.body)
        self.assertEqual(result["nutrition"]["kcal"],150)
        self.assertIsNone(result["planned"])
        self.assertEqual(records.read_range(self.c,"a",self.day,self.day),[])
        self.current["show_nutrition"]=True
        self.assertEqual(service.preview(self.c,"a",self.body)["planned"]["kcal"],1200)

    def test_actual_record_only_replace_skip_and_delete(self):
        service.save(self.c,"a",self.body)
        row,=records.read_range(self.c,"a",self.day,self.day)
        self.assertEqual(row["nutrition"]["kcal"],150)
        self.assertEqual(row["prescription"]["origin"],"free_actual")
        self.assertIsNone(row["option_ref"])
        self.assertIsNone(row["prescription"]["option"])
        self.assertNotIn("1200",row["prescription_json"])
        self.assertEqual(row["consumed_foods"][0]["display_name"],"Arroz")
        self.assertEqual(records.read_range(self.c,"b",self.day,self.day),[])
        self.body["additional"][0]["grams"]=200
        service.save(self.c,"a",self.body)
        row,=records.read_range(self.c,"a",self.day,self.day)
        self.assertEqual(row["nutrition"]["kcal"],200)
        service.save(self.c,"a",{"free_meal":True,"date":self.day,"meal":"lunch","status":"none","skipped":True})
        row,=records.read_range(self.c,"a",self.day,self.day)
        self.assertTrue(row["prescription"]["skipped"])
        self.assertEqual(row["nutrition"]["kcal"],0)
        self.assertTrue(records.delete_record(self.c,athlete_id="a",meal_date=self.day,meal_key="lunch"))
        self.assertEqual(records.read_range(self.c,"a",self.day,self.day),[])

    def test_unavailable_or_invalid_requests_do_not_write(self):
        self.lookup.return_value=None
        self.assertIsNone(service.save(self.c,"a",self.body))
        for extra in ({"athlete_id":"b"},{"option_ref":"ref"},{"nutrition":{"kcal":1200}},
                      {"consumed_color":"blue"},{"event_id":"e"},{"edits":[]}):
            with self.subTest(extra=extra),self.assertRaises(ValueError):
                service.save(self.c,"a",{**self.body,**extra})
        self.assertEqual(records.read_range(self.c,"a",self.day,self.day),[])


class FreeSourceTests(unittest.TestCase):
    def test_gate_and_current_calendar_assignment(self):
        from consumption_source_v2 import free_actual_source
        with ExitStack() as stack:
            flag=stack.enter_context(patch("free_plan_v2.ENABLED",False))
            stack.enter_context(patch.dict("os.environ",{"MILE_FREE_CONSUMPTION_ENABLED":"1"}))
            model=stack.enter_context(patch("microcycles_v2.get_model",return_value={"classifications":[]}))
            stack.enter_context(patch("microcycles_v2.list_matches",return_value=[]))
            stack.enter_context(patch("calendar_v2.classify_range",return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_days",return_value=[]))
            colors=stack.enter_context(patch("calendar_v2.effective_colors",return_value={"2026-12-25":{"lunch":{"color":"blue"}}}))
            plan=stack.enter_context(patch("food_plan_player_v2.free_plan",return_value={"draft_id":"free","meals":{"lunch":{"nutrition":{"kcal":1200},"show_nutrition":False,"reference_options":[{"secret":"not returned"}]}}}))
            self.assertIsNone(free_actual_source(None,"a","2026-12-25","lunch"))
            model.assert_not_called()
            with patch("free_plan_v2.ENABLED",True):
                self.assertIsNone(free_actual_source(None,"a","2026-12-25","lunch"))
                plan.assert_not_called()
                colors.return_value={"2026-12-25":{"lunch":{"color":"free"}}}
                result=free_actual_source(None,"a","2026-12-25","lunch")
                self.assertEqual(result,{"draft_id":"free","nutrition":{"kcal":1200},"show_nutrition":False,"provisional":False,"planned_color":"free"})
                plan.assert_called_once_with(None,"a")
                plan.return_value=None
                self.assertIsNone(free_actual_source(None,"a","2026-12-25","lunch"))
                with patch.dict("os.environ",{"MILE_FREE_CONSUMPTION_ENABLED":"0"}):
                    self.assertIsNone(free_actual_source(None,"a","2026-12-25","lunch"))


if __name__=="__main__":
    unittest.main()
