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
    with patch.dict(__import__("os").environ, {"MILE_GENERAL_FREE_PILOT_ATHLETE_IDS":"a2"}):
        for ident in (general,free):
            try:
                publish(ident,24)
                raise AssertionError("Out-of-scope publication accepted")
            except ValueError as exc:
                assert str(exc)=="special_plan_rollout_pending"
        blocked=bridge.resolve(c,"a1",{"2026-12-25":{"lunch":{"color":"free"}}},include_color_previews=True)
        assert not {"general","free"}.intersection(blocked["color_previews"])
        assert "Plano livre" not in blocked["available_plan_types"]
        assert "Plano geral" not in blocked["available_plan_types"]
    # A legacy General snapshot existed before the new feature. Its owner
    # must be able to update it without activating a new color or recording history.
    legacy=drafts.save(c,{"name":"Legacy synthetic","athlete_id":"a2","player_id":"u2","plan_type":"Plano geral",
        "meals":[{"name":"Pequeno almoço","options":[{"foods":[{"id":"bread","grams":100}],"notes":[]}]}]})
    with patch.dict(__import__("os").environ, {"MILE_GENERAL_FREE_PILOT_ATHLETE_IDS":"a2","MILE_GENERAL_FREE_HISTORY_ENABLED":"0"}):
        publish(legacy,24)
    with patch.dict(__import__("os").environ, {"MILE_GENERAL_FREE_PILOT_ATHLETE_IDS":"a1"}):
        assert pub.legacy_general_drafts(c).get(legacy)=="a2"
        revised=drafts.get(c,legacy)
        revised["meals"][0]["options"][0]["foods"][0]["grams"]=120
        drafts.save(c,revised)
        publish(legacy,25)
        assert not c.execute("SELECT 1 FROM v2_general_free_publication_history WHERE athlete_id='a2'").fetchone()
        legacy_preview=bridge.resolve(c,"a2",{"2026-12-25":{"breakfast":{"color":"general"}}},include_color_previews=True)
        assert "general" not in legacy_preview["color_previews"]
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
            with patch.dict(os.environ,{"MILE_GENERAL_FREE_PILOT_ATHLETE_IDS":"a2"}):
                assert player.free_plan(c,"a1",day=day) is None
                assert player.general_plan(c,"a1",day=day) is None
                assert player.dated_special_plans(c,"a1",[day]) is None
                assert service.save(c,"a1",body) is None
                assert records.read_range(c,"a1",day,"2026-12-26")==[old,new]
            from general_free_rollout_v2 import eligible, filter_colors, require_color
            with patch.dict(os.environ,{"MILE_GENERAL_FREE_PILOT_ATHLETE_IDS":"a1"}):
                assert eligible("a1") and not eligible("a2")
                assert player.general_plan(c,"a2",day=day) is None
                assert filter_colors("a2",["blue","free","general"])==["blue"]
                try:
                    require_color("a2","free")
                    raise AssertionError("Out-of-scope assignment accepted")
                except ValueError as exc:
                    assert str(exc)=="invalid_color"
            with patch.dict(os.environ,{"RENDER_SERVICE_ID":"synthetic-render"}):
                os.environ.pop("MILE_GENERAL_FREE_PILOT_ATHLETE_IDS",None)
                assert not eligible("a1")
        c.close()
    print("Admin publication, dated player reader and consumption roundtrip passed")

if __name__=="__main__":
    main()
