import unittest
import nutrition_preview_v2 as preview


class NutritionPreviewTests(unittest.TestCase):
    def test_average_multiple_options_and_peri(self):
        plans={"green":{"breakfast":[{"totals":{"kcal":200,"protein_g":10,"carbs_g":30,"fat_g":5}},{"totals":{"kcal":300,"protein_g":20,"carbs_g":40,"fat_g":10}}]}}
        peri=[{"event_date":"2026-11-09","event_id":"training","phase":"post","options":[{"totals":{"kcal":100,"protein_g":5,"carbs_g":10,"fat_g":2}}]}]
        result=preview.totals({"breakfast":"green"},plans,peri,"2026-11-09",["breakfast"])
        self.assertTrue(result["complete"])
        self.assertEqual(result["totals"],{"kcal":350,"protein_g":20,"carbs_g":45,"fat_g":9.5})

    def test_missing_publication_never_creates_false_total(self):
        result=preview.totals({"breakfast":"blue"},{},[],"2026-11-09",["breakfast"])
        self.assertFalse(result["complete"])
        self.assertIsNone(result["totals"])
        self.assertEqual(result["missing"],["breakfast"])

    def test_free_estimate_preserves_unknown_macros_and_deltas(self):
        day="2026-11-09"
        plans={"general":{"breakfast":[{"totals":{"kcal":400,"protein_g":25,"carbs_g":50,"fat_g":10}}],
                          "lunch":[{"totals":{"kcal":600,"protein_g":30,"carbs_g":60,"fat_g":15}}]}}
        free={"lunch":{"nutrition":{"kcal":1200,"protein_g":50,"carbs_g":None,"fat_g":None},
                       "show_nutrition":False}}
        meals=["breakfast","lunch"]
        normal=preview.totals({"breakfast":"general","lunch":"general"},plans,[],day,meals,free)
        mixed=preview.totals({"breakfast":"general","lunch":"free"},plans,[],day,meals,free)
        self.assertTrue(mixed["complete"])
        self.assertEqual(mixed["totals"],{"kcal":1600,"protein_g":75,"carbs_g":None,"fat_g":None})
        self.assertEqual(preview.delta(normal,mixed),{"kcal":600,"protein_g":20,"carbs_g":None,"fat_g":None})
        self.assertFalse(preview.totals({"lunch":"free"},plans,[],day,meals)["complete"])
        self.assertEqual(preview.delta(mixed,normal)["kcal"],-600)

    def test_dated_simulation_uses_historical_general_and_free_without_current_fallback(self):
        def option(kcal):
            return {"totals":{"kcal":kcal,"protein_g":20,"carbs_g":40,"fat_g":10}}
        def free(kcal):
            return {"nutrition":{"kcal":kcal,"protein_g":50,"carbs_g":None,"fat_g":None}}
        plans={"general":{"breakfast":[option(9999)]},"blue":{"lunch":[option(400)]}}
        current_free={"lunch":free(9999)}
        dated={
            "2026-12-24":{"general_options":{},"free_meals":{}},
            "2026-12-25":{"general_options":{"breakfast":[option(300)]},"free_meals":{"lunch":free(1200)}},
            "2026-12-26":{"general_options":{"breakfast":[option(500)]},"free_meals":{"lunch":free(1500)}},
        }
        colors={"breakfast":"general","lunch":"free"}
        meals=["breakfast","lunch"]
        def total(day, selected=colors):
            return preview.totals(selected,plans,[],day,meals,current_free,dated)
        self.assertFalse(total("2026-12-24")["complete"])
        self.assertFalse(total("2026-12-23")["complete"])
        old=total("2026-12-25")
        new=total("2026-12-26")
        self.assertEqual(old["totals"],{"kcal":1500,"protein_g":70,"carbs_g":None,"fat_g":None})
        self.assertEqual(new["totals"]["kcal"],2000)
        alternate=total("2026-12-25",{"breakfast":"general","lunch":"blue"})
        self.assertEqual(alternate["totals"]["kcal"],700)
        self.assertEqual(preview.delta(old,alternate)["kcal"],-800)
        self.assertIsNone(preview.delta(old,alternate)["carbs_g"])
        self.assertEqual(plans["general"]["breakfast"][0]["totals"]["kcal"],9999)

    def test_manual_none_excludes_meal(self):
        result=preview.totals({"breakfast":None},{},[{"event_date":"2026-11-09","event_id":"m","phase":"pre","options":[{"totals":{"kcal":50,"protein_g":0,"carbs_g":12,"fat_g":0}}]}],"2026-11-09",["breakfast"])
        self.assertTrue(result["complete"])
        self.assertEqual(result["totals"]["kcal"],50)


if __name__=="__main__":
    unittest.main()
