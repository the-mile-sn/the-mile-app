"""Integration of mixed planned nutrition; no production DB or writes."""
import sqlite3
import unittest
from unittest.mock import patch
import food_plan_calendar_bridge_v2 as bridge


class FreeCalendarBridgeTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory = sqlite3.Row
        self.c.executescript("""
            CREATE TABLE v2_food_library(id TEXT,display_name TEXT,variant TEXT,edible_fraction REAL,
                kcal REAL,protein_g REAL,carbs_g REAL,fat_g REAL,active INTEGER);
            INSERT INTO v2_food_library VALUES ('bread','Pão','plain',1,250,10,50,2,1);
        """)
        def entry(ident, meal, state="published"):
            return {"id":ident,"draft":{"meals":[meal]},"updated_at":100,"publication_state":state}
        self.drafts={
            "Plano azul":[entry("blue",{"name":"Pequeno almoço","options":[{"foods":[{"id":"bread","grams":100}]}]})],
            "Plano livre":[entry("free",{"name":"Almoço","options":[{"foods":[{"id":"bread","grams":100}]}],
                "free_meal":{"mode":"manual","manual_nutrition":{"kcal":1200,"protein_g":50},"show_nutrition":False}})]
        }
        self.colors={"2026-12-25":{"breakfast":{"color":"blue"},"lunch":{"color":"free"}}}

    def resolve(self, enabled):
        mapping={**bridge.COLOR_TYPES}
        if enabled:
            mapping["free"]="Plano livre"
        else:
            mapping.pop("free",None)
        with patch.object(bridge,"COLOR_TYPES",mapping), patch.object(bridge,"available_drafts",return_value=self.drafts), patch("plan_recipe_links_v2.recipe_catalog",return_value={}):
            return bridge.resolve(self.c,"a",self.colors,include_color_previews=True)

    def test_mixed_day_uses_estimate_once_and_preserves_unknown_macros(self):
        data=self.resolve(True)
        day=data["days"]["2026-12-25"]
        self.assertEqual(day["nutrition"],{"kcal":1450.0,"protein_g":60.0,"carbs_g":None,"fat_g":None})
        self.assertEqual(day["meals"]["lunch"]["nutrition"]["kcal"],1200.0)
        self.assertTrue(day["meals"]["lunch"]["estimated"])
        self.assertNotIn("options",day["meals"]["lunch"])
        self.assertEqual(data["color_previews"]["free"]["lunch"]["nutrition"],day["meals"]["lunch"]["nutrition"])

    def test_food_estimate_uses_library(self):
        self.drafts["Plano livre"][0]["draft"]["meals"][0]["free_meal"]={"mode":"foods"}
        result=self.resolve(True)["days"]["2026-12-25"]
        self.assertEqual(result["nutrition"],{"kcal":500.0,"protein_g":20.0,"carbs_g":100.0,"fat_g":4.0})

    def test_feature_off_and_unpublished_plan_are_not_resolved(self):
        day=self.resolve(False)["days"]["2026-12-25"]
        self.assertEqual(day["meals"]["lunch"]["status"],"unsupported_color")
        self.drafts["Plano livre"][0]["publication_state"]="transitional"
        self.assertEqual(self.resolve(True)["days"]["2026-12-25"]["meals"]["lunch"]["status"],"missing_plan")

    def test_invalid_manual_estimate_fails_closed(self):
        self.drafts["Plano livre"][0]["draft"]["meals"][0]["free_meal"]["manual_nutrition"]["kcal"]=-1
        day=self.resolve(True)["days"]["2026-12-25"]
        self.assertEqual(day["meals"]["lunch"]["status"],"invalid_free_estimate")
        self.assertEqual(day["state"],"partial")


if __name__=="__main__":
    unittest.main()
