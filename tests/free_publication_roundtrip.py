"""Real Admin publication -> Player reader/consumption against a disposable SQLite database."""
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import food_plan_player_v2 as player
import consumption_records_v2 as records
import free_consumption_service_v2 as service
from contextlib import ExitStack

FLAGS = {key:"1" for key in (
    "MILE_GENERAL_PLAN_ENABLED","MILE_FREE_PLAN_ENABLED",
    "MILE_GENERAL_FREE_HISTORY_ENABLED","MILE_FREE_PUBLICATION_ENABLED",
    "MILE_FREE_CONSUMPTION_ENABLED","MILE_FREE_ESTIMATE_CONFIRM_ENABLED",
    "MILE_FREE_CONFIRM_UI_ENABLED","MILE_FREE_EDIT_UI_ENABLED",
    "MILE_FREE_MEAL_MENU_UI_ENABLED","MILE_FREE_COLOR_SWITCH_ENABLED")}
ADMIN = r"""
import json,sqlite3,sys
from datetime import datetime
from zoneinfo import ZoneInfo
from unittest.mock import patch
import food_plan_drafts_v2 as drafts
import food_plan_publications_v2 as pub
import food_plan_calendar_bridge_v2 as bridge
c=sqlite3.connect(sys.argv[1])
c.row_factory=sqlite3.Row
phase=sys.argv[2]
def publish(ident,day):
    with patch.object(pub.time,"time",return_value=int(datetime(2026,12,day,12,tzinfo=ZoneInfo("Europe/Lisbon")).timestamp())):
        pub.publish(c,ident)
if phase=="first":
    drafts.initialize(c)
    pub.initialize(c)
    def create(kind,meals):
        return drafts.save(c,{"name":"Synthetic","athlete_id":"a1","player_id":"u1","plan_type":kind,"meals":meals})
    general=create("Plano geral",[{"name":"Pequeno almoço","options":[{"foods":[{"id":"bread","grams":100}],"notes":[]}]}])
    free=create("Plano livre",[{"name":"Almoço","options":[{"foods":[],"notes":[]}],
        "free_meal":{"mode":"manual","manual_nutrition":{"kcal":1200,"protein_g":50},"show_foods":False,"show_nutrition":False}}])
    publish(general,24)
    publish(free,24)
    updated=drafts.get(c,free)
    updated["meals"][0]["free_meal"]["manual_nutrition"]["kcal"]=1500
    drafts.save(c,updated)
else:
    current=pub.published_for_athlete(c,"a1")["Plano livre"][0]
    publish(current["id"],26)
days=["2026-12-23","2026-12-25","2026-12-26"]
colors={day:{"breakfast":{"color":"general"},"lunch":{"color":"free"}} for day in days}
result=bridge.resolve(c,"a1",colors,include_color_previews=True)
c.commit()
print(json.dumps(result,allow_nan=False))
c.close()
"""
def main():
    from tests.test_food_plan_player_v2 import PlayerPlanPublicationTests
    fixture=PlayerPlanPublicationTests()
    fixture.setUp()
    with tempfile.TemporaryDirectory() as directory:
        path=Path(directory)/"synthetic.sqlite3"
        c=sqlite3.connect(path)
        fixture.c.backup(c)
        fixture.c.close()
        c.row_factory=sqlite3.Row
        c.executescript("""
            ALTER TABLE v2_athletes ADD COLUMN name TEXT DEFAULT 'Synthetic';
            CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT);
            INSERT INTO users VALUES('u1','player'),('u2','player');
            CREATE TABLE v2_plan_publications(id TEXT PRIMARY KEY);
        """)
        c.commit()
        c.close()
        def admin(phase):
            return json.loads(subprocess.check_output(
                [sys.executable,"-c",ADMIN,str(path),phase],
                cwd=ROOT/"admin-free-parity",env={**os.environ,**FLAGS},text=True))
        first=admin("first")
        c=sqlite3.connect(path)
        c.row_factory=sqlite3.Row
        records.initialize(c)
        day="2026-12-25"
        body={"free_meal":True,"date":day,"meal":"lunch","status":"all"}
        with ExitStack() as stack:
            stack.enter_context(patch.dict(os.environ,FLAGS))
            stack.enter_context(patch("free_plan_v2.ENABLED",True))
            stack.enter_context(patch.object(player,"GENERAL_PLAN_ENABLED",True))
            stack.enter_context(patch("microcycles_v2.get_model",return_value={"classifications":[]}))
            stack.enter_context(patch("microcycles_v2.list_matches",return_value=[]))
            stack.enter_context(patch("calendar_v2.classify_range",return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_days",return_value=[]))
            stack.enter_context(patch("calendar_v2.effective_colors",return_value={
                d:{"lunch":{"color":"free"}} for d in ("2026-12-23",day,"2026-12-26")}))
            assert player.free_plan(c,"a1",day=day)["meals"]["lunch"]["nutrition"]["kcal"]==1200
            assert first["days"][day]["nutrition"]["kcal"]==1450
            assert service.save(c,"a1",body)["saved"]
            before,=records.read_range(c,"a1",day,day)
            c.commit()
            second=admin("second")
            for d,expected in ((day,1200),("2026-12-26",1500)):
                value=player.dated_special_plans(c,"a1",[d])[d]
                meal=value["free_meals"]["lunch"]
                assert meal["nutrition"]["kcal"]==expected
                assert meal["nutrition"]["carbs_g"] is None
                assert "reference_options" not in meal
                assert value["general_options"]["breakfast"][0]["totals"]["kcal"]==250
                assert second["days"][d]["nutrition"]["kcal"]==expected+250
                assert second["dated_color_previews"][d]["free"]["lunch"]["nutrition"]==meal["nutrition"]
            assert player.free_plan(c,"a1",day="2026-12-23") is None
            assert player.free_plan(c,"a2",day=day) is None
            assert records.read_range(c,"a1",day,day)==[before]
            assert service.save(c,"a1",{**body,"date":"2026-12-26"})["saved"]
            old,new=records.read_range(c,"a1",day,"2026-12-26")
            assert old==before and new["nutrition"]["kcal"]==1500
            assert new["consumed_foods"]==[]
            assert records.read_range(c,"a2",day,"2026-12-26")==[]
        c.close()
    print("Admin publication, dated player reader and consumption roundtrip passed")

if __name__=="__main__":
    main()
