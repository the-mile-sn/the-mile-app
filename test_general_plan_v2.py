import unittest
from unittest.mock import patch
import food_plan_player_v2 as player
from general_plan_v2 import general_fallback
from datetime import datetime
from zoneinfo import ZoneInfo

STAMP=int(datetime(2026,12,13,12,tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())


class GeneralPlanTests(unittest.TestCase):
    def fallback(self, **kw):
        values=dict(day="2026-12-13",classification=None,
                    model_row={"configured":False,"meals":{}},manual={},
                    available_slots=("lunch","dinner"),published_at=STAMP,
                    service_mode="acompanhamento")
        values.update(kw)
        return general_fallback(**values)

    def test_unconfigured_offseason_and_consultation(self):
        for mode in ("acompanhamento","consulta","wellness"):
            self.assertEqual(self.fallback(service_mode=mode),
                             {"lunch":"general","dinner":"general"})

    def test_model_and_manual_decisions_are_preserved(self):
        self.assertEqual(self.fallback(model_row={"configured":True,"meals":{}}),{})
        self.assertEqual(self.fallback(model_row={"configured":False,"meals":{"lunch":"blue"}}),{})
        self.assertEqual(self.fallback(manual={"lunch":"none","dinner":"yellow"}),{})
        self.assertEqual(self.fallback(manual={"lunch":"none"}),{"dinner":"general"})

    def test_never_infer_competitive_or_past_prescriptions(self):
        self.assertEqual(self.fallback(classification="MD-1"),{})
        self.assertEqual(self.fallback(day="2026-12-12"),{})
        self.assertEqual(self.fallback(available_slots=()),{})

    @patch.object(player,"_approved",return_value={})
    def test_no_general_plan_returns_none(self, approved):
        self.assertIsNone(player.general_plan(None,"a"))
        approved.assert_called_once_with(None,"a",include_general=True)

    @patch.object(player,"_plan_recipe_catalog",return_value={})
    @patch.object(player,"_library",return_value={})
    @patch.object(player,"_validated_options",return_value=[{"totals":{"kcal":400}}])
    def test_reads_explicit_snapshot_only(self, validate, library, recipes):
        entry={"draft_id":"draft","published_at":STAMP,"content":{"meals":[{"name":"Almoço"}]}}
        with patch.object(player,"_approved",return_value={"Plano geral":entry}):
            value=player.general_plan(None,"a")
        self.assertEqual(value["options"]["lunch"][0]["source_draft_id"],"draft")
        self.assertEqual(value["options"]["dinner"],[])
        self.assertEqual(value["published_at"],STAMP)


if __name__=="__main__":
    unittest.main()
