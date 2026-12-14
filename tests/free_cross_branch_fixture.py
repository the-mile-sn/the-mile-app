"""Compare the two staged readers with a shared synthetic publication fixture."""
import json
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tests.test_food_plan_player_v2 import PlayerPlanPublicationTests, plan, meal, opt, f
import food_plan_player_v2 as player
import microcycles_v2

day="2026-12-25"
general=plan("Plano geral",[meal("Pequeno almoço",opt(f("bread",100)),opt(f("bread",200)))])
food_meal=meal("Lanche",opt(f("bread",80),f("fruit",100,alternative_to=0)),opt(f("bread",120)))
food_meal["free_meal"]={"mode":"foods","show_foods":False}
manual_meal=meal("Almoço",opt(f("bread",100)))
manual_meal["free_meal"]={"mode":"manual","manual_nutrition":{"kcal":1200,"protein_g":50},"show_foods":False,"show_nutrition":False}
free=plan("Plano livre",[manual_meal,food_meal])
blue=plan("Plano azul",[meal("Almoço",opt(f("bread",200)))])
peri=plan("Plano Peri-treino",[meal("Pós-treino",opt(f("fruit",100)))])
rows=[("general",general),("free",free),("blue",blue),("peri",peri)]
colors={day:{"breakfast":{"color":"general"},"lunch":{"color":"free"},"snack":{"color":"free"}}}
event={"id":"t1","kind":"training","event_date":day,"session":"morning","post_override":"auto"}
fixture=PlayerPlanPublicationTests()
fixture.setUp()
try:
    for ident,content in rows:
        fixture.add(content,ident)
    with patch.dict(player.COLORS,{"general":"Plano geral"}),patch.object(microcycles_v2,"COLORS",tuple(dict.fromkeys((*microcycles_v2.COLORS,"general","free")))),patch("free_plan_v2.ENABLED",True):
        payload=player.player_plans(fixture.c,"a1")
        events=player.player_peri_days(fixture.c,"a1",day,day,events=[event],matches=[])
    foods=[dict(row) for row in fixture.c.execute("SELECT * FROM v2_food_library")]
finally:
    fixture.c.close()
admin_code=r"""
import json,sqlite3,sys
from unittest.mock import patch
import food_plan_calendar_bridge_v2 as bridge
data=json.load(sys.stdin)
c=sqlite3.connect(":memory:")
c.row_factory=sqlite3.Row
c.execute("CREATE TABLE v2_food_library(id TEXT,display_name TEXT,variant TEXT,edible_fraction REAL,kcal REAL,protein_g REAL,carbs_g REAL,fat_g REAL,active INTEGER)")
for food in data["foods"]:
    c.execute("INSERT INTO v2_food_library VALUES(:id,:display_name,:variant,:edible_fraction,:kcal,:protein_g,:carbs_g,:fat_g,:active)",food)
drafts={value["plan_type"]:[{"id":ident,"draft":value,"updated_at":100,"publication_state":"published"}] for ident,value in data["rows"]}
with patch.dict(bridge.COLOR_TYPES,{"general":"Plano geral","free":"Plano livre"}),patch.object(bridge,"available_drafts",return_value=drafts),patch("plan_recipe_links_v2.recipe_catalog",return_value={}):
    result=bridge.resolve(c,"a1",data["colors"],events=[data["event"]],include_color_previews=True)
print(json.dumps(result,allow_nan=False))
c.close()
"""
admin=json.loads(subprocess.check_output([sys.executable,"-c",admin_code],cwd=ROOT/"admin-free-parity",input=json.dumps({"rows":rows,"foods":foods,"colors":colors,"event":event}),text=True))
print(json.dumps({"day":day,"colors":colors,"player":payload,"peri":events,"admin":admin},allow_nan=False))
