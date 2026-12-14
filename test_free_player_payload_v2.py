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

    def test_draft_is_not_returned(self):
        self.c.execute("UPDATE v2_food_plan_editor_publications SET state='transitional' WHERE draft_id='free'")
        self.assertNotIn("free_meals",self.payload())


if __name__=="__main__":
    unittest.main()
