"""Free meal consumption is deliberately separate from planned estimates."""
import unittest
from contextlib import ExitStack
from unittest.mock import patch
import consumption_source_v2 as source
from consumption_nutrition_v2 import calculate_free_consumption


class FreeActualConsumptionTests(unittest.TestCase):
    def setUp(self):
        self.library = {
            "bread": {"active": 1, "variant": "edible", "kcal": 250,
                      "protein_g": 10, "carbs_g": 50, "fat_g": 2},
            "fruit": {"active": 1, "variant": "gross", "edible_fraction": .5,
                      "kcal": 80, "protein_g": 2, "carbs_g": 18, "fat_g": 0},
            "archived": {"active": 0},
        }

    def test_only_explicitly_logged_foods_count(self):
        result = calculate_free_consumption(self.library, "partial", additional=[
            {"id": "bread", "grams": 100}, {"id": "fruit", "grams": 200}])
        self.assertEqual(result["nutrition"], {"kcal": 330, "protein_g": 12,
                                              "carbs_g": 68, "fat_g": 2})
        self.assertEqual([item["id"] for item in result["foods"]], ["bread", "fruit"])
        self.assertTrue(all(item["additional"] for item in result["foods"]))

    def test_cannot_mark_reference_meal_as_consumed(self):
        with self.assertRaisesRegex(ValueError, "invalid_free_consumption_status"):
            calculate_free_consumption(self.library, "all")
        for empty in (None, []):
            with self.assertRaisesRegex(ValueError, "free_consumption_requires_food"):
                calculate_free_consumption(self.library, "partial", additional=empty)

    def test_only_explicit_skip_has_zero_nutrition(self):
        result = calculate_free_consumption(self.library, "none")
        self.assertEqual(result["foods"], [])
        self.assertTrue(all(value == 0 for value in result["nutrition"].values()))
        with self.assertRaisesRegex(ValueError, "unexpected_edits"):
            calculate_free_consumption(self.library, "none",
                                      additional=[{"id": "bread", "grams": 100}])

    def test_rejects_untrusted_macros_and_invalid_foods(self):
        for item, error in [
            ({"id": "bread", "grams": 100, "kcal": 1200}, "invalid_additional_food"),
            ({"id": "unknown", "grams": 100}, "food_unavailable"),
            ({"id": "archived", "grams": 100}, "food_unavailable"),
            ({"id": "bread", "grams": 0}, "invalid_additional_quantity"),
            ({"id": "bread", "grams": -1}, "invalid_quantity"),
            ({"id": "bread", "grams": True}, "invalid_quantity"),
        ]:
            with self.subTest(item=item), self.assertRaisesRegex(ValueError, error):
                calculate_free_consumption(self.library, "partial", additional=[item])


class FreeSourceIsolationTests(unittest.TestCase):
    def test_existing_option_endpoint_never_resolves_free_reference_foods(self):
        for planned, selected in [("free", None), ("free", "blue"), ("blue", "free")]:
            with self.subTest(planned=planned, selected=selected), ExitStack() as stack:
                stack.enter_context(patch("microcycles_v2.get_model", return_value={"classifications": []}))
                stack.enter_context(patch("microcycles_v2.list_matches", return_value=[]))
                stack.enter_context(patch("calendar_v2.classify_range", return_value=[]))
                stack.enter_context(patch("calendar_v2.effective_days", return_value=[]))
                stack.enter_context(patch("calendar_v2.effective_colors", return_value={
                    "2026-12-25": {"lunch": {"color": planned}}}))
                stack.enter_context(patch.dict(source.plans.COLORS, {"free": "Plano livre"}))
                read = stack.enter_context(patch.object(source.plans, "_approved",
                    side_effect=AssertionError("reference foods must not be read")))
                self.assertIsNone(source.current_source(None, "a", "2026-12-25",
                                                       "lunch", consumed_color=selected))
                read.assert_not_called()


if __name__ == "__main__":
    unittest.main()
