import sqlite3
import unittest
from unittest.mock import patch
from datetime import datetime
from zoneinfo import ZoneInfo
import calendar_v2

STAMP = int(datetime(2026,12,13,12,tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())


class GeneralCalendarTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.addCleanup(self.c.close)
        self.c.row_factory = sqlite3.Row
        self.c.executescript("""
            CREATE TABLE v2_athletes(id TEXT, service_mode TEXT);
            INSERT INTO v2_athletes VALUES ('a','consulta');
            CREATE TABLE v2_day_meal_colors(athlete_id TEXT,meal_date TEXT,meal TEXT,color TEXT);
            INSERT INTO v2_day_meal_colors VALUES ('a','2026-12-13','dinner','none');
        """)
        self.model = {"classifications":[{"name":"Geral","configured":False,"meals":{}}]}
        self.days = [{"date":"2026-12-13","classification":None}]
        self.entry = {"Plano geral":[{"publication_state":"published","updated_at":STAMP,
            "draft":{"meals":[{"name":"Almoço","options":[{}]},{"name":"Jantar","options":[{}]}]}}]}

    def resolve(self, enabled, entries=None):
        with patch("general_plan_v2.ENABLED",enabled), patch("food_plan_calendar_bridge_v2.available_drafts",
                  return_value=self.entry if entries is None else entries) as read:
            result = calendar_v2.effective_colors(self.c,"a",self.days,self.model)
            if not enabled:
                read.assert_not_called()
        return result["2026-12-13"]

    def test_feature_off_keeps_original_contract(self):
        self.assertEqual(self.resolve(False)["lunch"],{"color":None,"source":"model"})

    def test_general_fallback_preserves_manual_none(self):
        result = self.resolve(True)
        self.assertEqual(result["lunch"],{"color":"general","source":"general","automatic_color":"general"})
        self.assertEqual(result["dinner"],{"color":None,"source":"manual","automatic_color":"general"})

    def test_existing_model_is_authoritative(self):
        self.model["classifications"][0]["configured"] = True
        self.model["classifications"][0]["meals"] = {"lunch":"orange"}
        self.assertEqual(self.resolve(True)["lunch"],{"color":"orange","source":"model","automatic_color":"orange"})

    def test_historical_general_fallback_uses_meals_of_each_version(self):
        import json
        import food_plan_history_v2 as history
        self.c.executescript("""
            ALTER TABLE v2_athletes ADD COLUMN archived_at BIGINT;
            CREATE TABLE v2_player_links(athlete_id TEXT,user_id TEXT);
            INSERT INTO v2_player_links VALUES ('a','u');
        """)
        history.initialize(self.c)
        def publication(day, name):
            plan={"plan_type":"Plano geral","athlete_id":"a","player_id":"u",
                  "meals":[{"name":name,"options":[{}]}]}
            return {"draft_id":"general","athlete_id":"a","plan_type":"Plano geral",
                    "state":"published","snapshot_json":json.dumps(plan),
                    "published_at":int(datetime(2026,12,day,12,
                    tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())}
        first, second = publication(13,"Almoço"), publication(15,"Lanche")
        history.record_transition(self.c,None,first)
        history.record_transition(self.c,first,second)
        self.days=[{"date":day,"classification":None}
                   for day in ("2026-12-12","2026-12-13","2026-12-15")]
        with patch.dict("os.environ",{"MILE_GENERAL_FREE_HISTORY_ENABLED":"1"}), \
                patch("general_plan_v2.ENABLED",True), \
                patch("food_plan_calendar_bridge_v2.available_drafts",return_value=self.entry):
            result=calendar_v2.effective_colors(self.c,"a",self.days,self.model)
        self.assertIsNone(result["2026-12-12"]["lunch"]["color"])
        self.assertEqual(result["2026-12-13"]["lunch"]["color"],"general")
        self.assertIsNone(result["2026-12-13"]["snack"]["color"])
        self.assertIsNone(result["2026-12-13"]["dinner"]["color"])
        self.assertIsNone(result["2026-12-15"]["lunch"]["color"])
        self.assertEqual(result["2026-12-15"]["snack"]["color"],"general")

    def test_unpublished_general_not_used(self):
        self.entry["Plano geral"][0]["publication_state"] = "transitional"
        self.assertIsNone(self.resolve(True)["lunch"]["color"])


if __name__ == "__main__":
    unittest.main()
