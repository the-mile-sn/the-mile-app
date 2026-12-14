import unittest
import sqlite3
import calendar_v2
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

    def test_calendar_integration_is_opt_in_and_respects_manual_values(self):
        c=sqlite3.connect(":memory:")
        c.row_factory=sqlite3.Row
        self.addCleanup(c.close)
        c.executescript("""
            CREATE TABLE v2_athletes(id TEXT, service_mode TEXT);
            INSERT INTO v2_athletes VALUES ('a','consulta');
            CREATE TABLE v2_day_meal_colors(athlete_id TEXT,meal_date TEXT,meal TEXT,color TEXT);
            INSERT INTO v2_day_meal_colors VALUES ('a','2026-12-13','dinner','none');
        """)
        model={"classifications":[{"name":"Geral","configured":False,"meals":{}}]}
        days=[{"date":"2026-12-13","classification":None}]
        with patch("general_plan_v2.ENABLED",False), patch.object(player,"general_plan") as read:
            old=calendar_v2.effective_colors(c,"a",days,model)
            read.assert_not_called()
        self.assertIsNone(old["2026-12-13"]["lunch"]["color"])
        with patch("general_plan_v2.ENABLED",True), patch.object(player,"general_plan",
                return_value={"options":{"lunch":[{}],"dinner":[{}]},"published_at":STAMP}):
            new=calendar_v2.effective_colors(c,"a",days,model)
        self.assertEqual(new["2026-12-13"]["lunch"],{"color":"general","source":"general"})
        self.assertEqual(new["2026-12-13"]["dinner"],{"color":None,"source":"manual"})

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
