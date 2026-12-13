import unittest
from unittest.mock import Mock
from free_plan_v2 import meal_estimate, add_estimates, public_meal


class FreeEstimateTests(unittest.TestCase):
    def setUp(self):
        self.foods = {"kcal":400,"protein_g":20,"carbs_g":60,"fat_g":9}
        self.manual = {"mode":"manual","manual_nutrition":{"kcal":1200,"protein_g":50}}

    def test_food_estimate_uses_existing_calculator_and_averages_options(self):
        calculator=Mock(side_effect=[(self.foods,False),
                                     ({k:v*2 for k,v in self.foods.items()},True)])
        totals,pending=meal_estimate({"options":[{},{}]},calculator)
        self.assertEqual(totals,{k:v*1.5 for k,v in self.foods.items()})
        self.assertTrue(pending)

    def test_manual_estimate_does_not_double_count_foods(self):
        calculator=Mock(side_effect=AssertionError("must not calculate food estimates"))
        totals,pending=meal_estimate({"free_meal":self.manual,"options":[{"foods":[{}]}]},calculator)
        self.assertEqual(totals,{"kcal":1200.0,"protein_g":50.0,"carbs_g":None,"fat_g":None})
        self.assertFalse(pending)
        calculator.assert_not_called()
        self.assertEqual(add_estimates(self.foods,totals),
                         {"kcal":1600.0,"protein_g":70.0,"carbs_g":None,"fat_g":None})

    def test_hidden_foods_not_serialized_and_energy_remains_in_totals(self):
        reference=Mock(side_effect=AssertionError("hidden foods must never be serialized"))
        settings={**self.manual,"show_nutrition":False,"guidance":"Desfruta da refeição."}
        result=public_meal({"free_meal":settings},Mock(),reference)
        self.assertEqual(result["nutrition"]["kcal"],1200.0)
        self.assertFalse(result["show_nutrition"])
        self.assertNotIn("reference_options",result)
        self.assertEqual(result["guidance"],"Desfruta da refeição.")
        self.assertTrue(result["reference_only"])
        reference.assert_not_called()

    def test_visible_examples_are_explicitly_reference_only(self):
        reference=Mock(return_value=[{"items":[{"name":"Pão"}]}])
        result=public_meal({"options":[{}],"free_meal":{"show_foods":True}},
                           lambda option:(self.foods,False),reference)
        self.assertEqual(result["reference_options"][0]["items"][0]["name"],"Pão")
        self.assertTrue(result["reference_only"])
        self.assertTrue(result["estimated"])

if __name__=="__main__":
    unittest.main()
