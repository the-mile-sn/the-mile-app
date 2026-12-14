"""Both directions of changing the consumed colour, without calendar writes."""
import sqlite3
import unittest
from contextlib import ExitStack
from unittest.mock import patch
import consumption_source_v2 as source
import consumption_records_v2 as records
import free_consumption_service_v2 as service


class FreeColorSwitchTests(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory=sqlite3.Row
        records.initialize(self.c)
        self.day="2026-12-25"
        self.stack=ExitStack()
        self.addCleanup(self.stack.close)
        self.stack.enter_context(patch("free_plan_v2.ENABLED",True))
        self.stack.enter_context(patch.dict("os.environ",{"MILE_FREE_CONSUMPTION_ENABLED":"1","MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1","MILE_FREE_COLOR_SWITCH_ENABLED":"1"}))
        self.stack.enter_context(patch("microcycles_v2.get_model",return_value={"classifications":[]}))
        self.stack.enter_context(patch("microcycles_v2.list_matches",return_value=[]))
        self.stack.enter_context(patch("calendar_v2.classify_range",return_value=[]))
        self.stack.enter_context(patch("calendar_v2.effective_days",return_value=[]))
        self.assignment={self.day:{"lunch":{"color":"free"}}}
        self.stack.enter_context(patch("calendar_v2.effective_colors",return_value=self.assignment))
        self.free=self.stack.enter_context(patch.object(source.plans,"free_plan",return_value={
            "draft_id":"free-plan","meals":{"lunch":{"nutrition":{"kcal":1200,"protein_g":50,"carbs_g":None,"fat_g":None},
            "show_nutrition":False,"reference_options":[{"secret":"not consumed"}]}}}))
        self.option={"title":"Almoço","foods":[{"id":"rice","grams":100}]}
        self.stack.enter_context(patch.object(source.plans,"_approved",return_value={
            "Plano azul":{"draft_id":"blue-plan","content":{"meals":[{"name":"Almoço","options":[self.option]}]}}}))
        self.library={"rice":{"id":"rice","active":1,"display_name":"Arroz","variant":"edible","kcal":100,"protein_g":2,"carbs_g":20,"fat_g":1}}
        self.stack.enter_context(patch.object(source.plans,"_library",return_value=self.library))
        self.stack.enter_context(patch.object(source.plans,"_option_items",return_value=[]))
        self.stack.enter_context(patch.object(service.nutrition,"active_library",return_value=self.library))

    def test_free_to_blue_uses_only_blue_option_and_keeps_plan(self):
        self.assertIsNone(source.current_source(self.c,"a",self.day,"lunch"))
        item=source.current_source(self.c,"a",self.day,"lunch",consumed_color="blue")
        self.assertEqual(item["planned_color"],"free")
        self.assertEqual(item["color"],"blue")
        self.assertEqual(item["options"][0]["foods"][0]["id"],"rice")
        self.assertEqual(source.available_alternative_colors(self.c,"a",self.day,"lunch"),["blue"])
        self.assertEqual(self.assignment[self.day]["lunch"]["color"],"free")

    def test_blue_to_free_confirm_and_replace(self):
        self.assignment[self.day]["lunch"]["color"]="blue"
        self.assertEqual(source.available_alternative_colors(self.c,"a",self.day,"lunch"),["free"])
        body={"free_meal":True,"date":self.day,"meal":"lunch","status":"all","consumed_color":"free"}
        self.assertIsNone(service.preview(self.c,"a",body)["nutrition"])
        self.assertEqual(service.preview(self.c,"a",body)["planned"]["kcal"],100)
        service.save(self.c,"a",body)
        row,=records.read_range(self.c,"a",self.day,self.day)
        self.assertEqual(row["prescription"]["planned_color"],"blue")
        self.assertEqual(row["prescription"]["color"],"free")
        self.assertEqual(row["nutrition"]["kcal"],1200)
        self.assertEqual(row["consumed_foods"],[])
        service.save(self.c,"a",{**body,"status":"partial","additional":[{"id":"rice","grams":200}]})
        row,=records.read_range(self.c,"a",self.day,self.day)
        self.assertEqual(row["nutrition"]["kcal"],200)
        self.assertEqual(row["prescription"]["planned_color"],"blue")
        self.assertEqual(self.assignment[self.day]["lunch"]["color"],"blue")

    def test_disabled_gate_missing_publication_and_peri_are_excluded(self):
        with patch.dict("os.environ",{"MILE_FREE_COLOR_SWITCH_ENABLED":"0"}):
            self.assertIsNone(source.current_source(self.c,"a",self.day,"lunch",consumed_color="blue"))
            self.assertEqual(source.available_alternative_colors(self.c,"a",self.day,"lunch"),[])
        self.assignment[self.day]["lunch"]["color"]="blue"
        self.free.return_value=None
        self.assertEqual(source.available_alternative_colors(self.c,"a",self.day,"lunch"),[])
        self.assertEqual(source.available_alternative_colors(self.c,"a",self.day,"pre_training","event"),[])
        self.assertIsNone(source.free_actual_source(self.c,"a",self.day,"lunch",consumed_color="free"))


if __name__=="__main__":
    unittest.main()
