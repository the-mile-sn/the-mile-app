"""Regression coverage for isolated free-plan draft settings."""
import copy
import unittest

from food_plan_drafts_v2 import PLAN_TYPES, validate
from free_plan_v2 import validate_settings


def draft(kind="Plano livre", settings=None):
    meal = {"name": "Almoço", "options": [
        {"title": "", "foods": [{"id": "food-1", "grams": 100}], "notes": []}]}
    if settings is not None:
        meal["free_meal"] = settings
    return {"name": "Teste", "plan_type": kind, "meals": [meal]}


class FreePlanDraftTests(unittest.TestCase):
    def test_existing_types_have_unchanged_shape(self):
        for kind in PLAN_TYPES:
            if kind == "Plano livre":
                continue
            with self.subTest(kind=kind):
                old = validate(draft(kind))
                self.assertNotIn("free_meal", old["meals"][0])
                self.assertEqual(old, validate(old))

    def test_food_mode_default_and_idempotence(self):
        original = draft()
        snapshot = copy.deepcopy(original)
        clean = validate(original)
        self.assertEqual(original, snapshot)
        self.assertEqual(clean["meals"][0]["free_meal"],
                         {"mode": "foods", "show_foods": False,
                          "show_nutrition": True, "guidance": ""})
        self.assertEqual(clean, validate(clean))
        self.assertEqual(clean["meals"][0]["options"][0]["foods"],
                         [{"id": "food-1", "grams": 100.0}])

    def test_manual_estimate_and_independent_visibility(self):
        clean = validate(draft(settings={
            "mode": "manual", "show_foods": True, "show_nutrition": False,
            "guidance": "  Orientações  ", "manual_nutrition": {
                "kcal": 1200, "protein_g": 50}}))
        settings = clean["meals"][0]["free_meal"]
        self.assertEqual(settings["manual_nutrition"],
                         {"kcal": 1200.0, "protein_g": 50.0,
                          "carbs_g": None, "fat_g": None})
        self.assertTrue(settings["show_foods"])
        self.assertFalse(settings["show_nutrition"])
        self.assertEqual(settings["guidance"], "Orientações")
        self.assertEqual(clean, validate(clean))

    def test_invalid_manual_values(self):
        for invalid in (None, True, "1200", -1, float("nan"), float("inf"), 100001):
            with self.subTest(invalid=invalid):
                with self.assertRaisesRegex(ValueError, "invalid_free_estimate"):
                    validate_settings({"mode": "manual", "manual_nutrition": {"kcal": invalid}})

    def test_invalid_flags_and_mode(self):
        for value in (0, "false", None):
            with self.assertRaisesRegex(ValueError, "invalid_free_visibility"):
                validate_settings({"show_foods": value})
        with self.assertRaisesRegex(ValueError, "invalid_free_estimate_mode"):
            validate_settings({"mode": "other"})

    def test_food_mode_does_not_store_manual_estimate(self):
        self.assertNotIn("manual_nutrition", validate_settings({
            "mode": "foods", "manual_nutrition": {"kcal": 900}}))

    def test_existing_meal_types_and_optional_meals(self):
        for name in ("Pequeno almoço", "Almoço", "Lanche", "Jantar", "Ceia", "Intermédia", "Principal"):
            value = draft()
            value["meals"][0]["name"] = name
            self.assertEqual(len(validate(value)["meals"]), 1)


if __name__ == "__main__":
    unittest.main()
