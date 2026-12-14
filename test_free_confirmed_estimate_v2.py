"""Confirmed estimates preserve provenance and unknown macros without food claims."""
import sqlite3
import unittest
from unittest.mock import patch
import free_consumption_service_v2 as service
import consumption_records_v2 as records


class ConfirmedEstimateTests(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory=sqlite3.Row
        records.initialize(self.c)
        self.day="2026-12-25"
        self.body={"free_meal":True,"date":self.day,"meal":"lunch","status":"all"}
        self.current={"draft_id":"free-plan","show_nutrition":False,
                      "nutrition":{"kcal":1200,"protein_g":50,"carbs_g":None,"fat_g":None}}
        flag=patch.dict("os.environ",{"MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"1"})
        flag.start()
        self.addCleanup(flag.stop)
        lookup=patch.object(service.source,"free_actual_source",return_value=self.current)
        self.lookup=lookup.start()
        self.addCleanup(lookup.stop)

    def rows(self, athlete="a"):
        return records.read_range(self.c,athlete,self.day,self.day)

    def test_confirm_without_foods_or_visible_values(self):
        with patch.object(service.nutrition,"active_library",side_effect=AssertionError("not a food log")):
            self.assertEqual(service.preview(self.c,"a",self.body),
                             {"nutrition":None,"planned":None,"estimated":True})
            self.assertEqual(self.rows(),[])
            self.assertEqual(service.save(self.c,"a",self.body),
                             {"saved":True,"estimated":True,"nutrition":None})
        row,=self.rows()
        self.assertEqual(row["nutrition"],self.current["nutrition"])
        self.assertEqual(row["status"],"all")
        self.assertEqual(row["consumed_foods"],[])
        self.assertIsNone(row["option_ref"])
        self.assertEqual(row["prescription"]["origin"],"free_estimate_confirmed")
        self.assertEqual(self.rows("b"),[])
        self.current["nutrition"]["kcal"]=1500
        self.assertEqual(self.rows()[0]["nutrition"]["kcal"],1200)

    def test_visible_estimate_and_replacement_by_actual_foods(self):
        self.current["show_nutrition"]=True
        self.assertEqual(service.save(self.c,"a",self.body)["nutrition"]["kcal"],1200)
        library={"rice":{"active":1,"display_name":"Arroz","kcal":100,"protein_g":2,"carbs_g":20,"fat_g":1}}
        with patch.object(service.nutrition,"active_library",return_value=library):
            service.save(self.c,"a",{**self.body,"status":"partial","additional":[{"id":"rice","grams":150}]})
        row,=self.rows()
        self.assertEqual(row["nutrition"]["kcal"],150)
        self.assertEqual(row["nutrition"]["carbs_g"],30)
        self.assertEqual(row["prescription"]["origin"],"free_actual")
        service.save(self.c,"a",self.body)
        row,=self.rows()
        self.assertEqual(row["nutrition"]["kcal"],1200)
        self.assertEqual(row["consumed_foods"],[])
        with patch.object(service.nutrition,"active_library",return_value={}):
            service.save(self.c,"a",{**self.body,"status":"none","skipped":True})
        row,=self.rows()
        self.assertEqual(row["nutrition"]["kcal"],0)
        self.assertEqual(row["nutrition"]["carbs_g"],0)
        self.assertTrue(row["prescription"]["skipped"])
        records.delete_record(self.c,athlete_id="a",meal_date=self.day,meal_key="lunch")
        self.assertEqual(self.rows(),[])

    def test_gates_and_invalid_values(self):
        with patch.dict("os.environ",{"MILE_FREE_ESTIMATE_CONFIRM_ENABLED":"0"}):
            self.assertIsNone(service.save(self.c,"a",self.body))
            self.lookup.assert_not_called()
        for extra in ({"additional":[{"id":"rice","grams":100}]},{"nutrition":{"kcal":999}},
                      {"skipped":True},{"option_ref":"fake"}):
            with self.subTest(extra=extra),self.assertRaises(ValueError):
                service.save(self.c,"a",{**self.body,**extra})
        self.current["provisional"]=True
        with self.assertRaisesRegex(ValueError,"invalid_free_estimate"):
            service.save(self.c,"a",self.body)
        self.current["provisional"]=False
        self.current["nutrition"]["kcal"]=None
        with self.assertRaisesRegex(ValueError,"invalid_free_estimate"):
            service.save(self.c,"a",self.body)
        self.assertEqual(self.rows(),[])

    def test_nullable_macros_are_not_permitted_for_ordinary_records(self):
        with self.assertRaisesRegex(ValueError,"invalid_nutrition"):
            records.save_record(self.c,athlete_id="a",meal_date=self.day,meal_key="lunch",
                status="all",option_ref="old",source_draft_id="old",
                prescription={"option":{}},consumed_foods=[],nutrition=self.current["nutrition"])
        self.assertEqual(self.rows(),[])


if __name__=="__main__":
    unittest.main()
