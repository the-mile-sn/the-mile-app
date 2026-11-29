"""Real HTTP smoke checks against the WSGI app with an isolated temporary DB.

No Render credentials, athlete data, or production database are accessed.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from urllib.error import HTTPError
from urllib.request import urlopen
from http.server import HTTPServer
from threading import Thread

class ConsumptionHttpSmoke(unittest.TestCase):
    def test_player_consumption_endpoints_reject_anonymous_http_requests(self):
        with tempfile.TemporaryDirectory() as directory:
            env=os.environ.copy()
            env.update({"MILE_DATA_DIR":directory,"DATABASE_URL":"",
                        "MILE_SITE_ROLE":"both"})
            # The player-only startup enforces the production 58-plan readiness gate.\n            # Use the combined role here to test identical HTTP authentication\n            # without manufacturing or bypassing the published-plan roster.\n            # Run a separate interpreter: app reads its DB configuration on import.
            script=r'''
import json
import os
from wsgiref.simple_server import make_server, WSGIRequestHandler
from threading import Thread
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from wsgi import application
from app import connect, digest, password_hash
import time
with connect() as db:
 db.execute("INSERT INTO users(id,name,email,role,active) VALUES (?,?,?,?,1)",("synthetic","Smoke Player","smoke@example.invalid","player"))
 db.execute("UPDATE users SET username=?, password=? WHERE id=?",("smokeplayer",password_hash("smoke-passphrase-unique"),"synthetic"))
 db.execute("INSERT INTO sessions(token,user_id,csrf,expires) VALUES (?,?,?,?)",(digest("smoke-token"),"synthetic","smoke-csrf",int(time.time())+3600))
# Create a synthetic linked athlete and publish only a mocked source.
with connect() as db:
 db.execute("CREATE TABLE IF NOT EXISTS v2_athletes(id TEXT PRIMARY KEY,archived_at TEXT)")
 db.execute("CREATE TABLE IF NOT EXISTS v2_player_links(user_id TEXT,athlete_id TEXT)")
 db.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES (?,?,?)",("pilot-athlete","Synthetic Athlete",int(time.time())))
 db.execute("INSERT INTO v2_player_links(user_id,athlete_id,linked_at) VALUES (?,?,?)",("synthetic","pilot-athlete",int(time.time())))
 # Minimal isolated food catalogue for the authenticated search endpoint.
 db.execute("CREATE TABLE IF NOT EXISTS v2_food_library (id TEXT PRIMARY KEY, display_name TEXT, variant TEXT, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL, active INTEGER)")
 db.execute("INSERT INTO v2_food_library(id,display_name,variant,kcal,protein_g,carbs_g,fat_g,active) VALUES (?,?,?,?,?,?,?,?)",("rice","Arroz","net",100,2,20,1,1))
import app
from unittest.mock import patch
published={"draft_id":"published-test","color":"green","planned_color":"green","options":[{"option_ref":"option-test","foods":[{"id":"rice","grams":100}]}]}
library={"rice":{"id":"rice","active":1,"kcal":100,"protein_g":2,"carbs_g":20,"fat_g":1}}
app.consumption_source_v2.current_source=lambda *args,**kwargs: published
app.consumption_nutrition_v2.active_library=lambda *args,**kwargs: library
class Quiet(WSGIRequestHandler):
 def log_message(self,*args): pass
server=make_server("127.0.0.1",0,application,handler_class=Quiet)
thread=Thread(target=server.serve_forever,daemon=True)
thread.start()
try:
 base="http://127.0.0.1:"+str(server.server_port)
 cases=[
  ("/api/v2/player/consumption-records?start=2026-11-11&end=2026-11-11","GET"),
  ("/api/v2/player/consumption-options?date=2026-11-11&meal=lunch","GET"),
  ("/api/v2/player/consumption-foods?q=arroz","GET"),
  ("/api/v2/player/consumption-records","PUT")]
 for path,method in cases:
  req=Request(base+path,method=method)
  if method=="PUT":
   req.data=b"{}"
   req.add_header("Content-Type","application/json")
  try:
   with urlopen(req,timeout=8) as response: status=response.status
  except HTTPError as error: status=error.code
  assert status==401,(path,status)
  authenticated=Request(base+path,method=method)
  authenticated.add_header("Cookie","mile_session=smoke-token")
  if method=="PUT":
   authenticated.data=b"{}"
   authenticated.add_header("Content-Type","application/json")
   authenticated.add_header("X-CSRF-Token","smoke-csrf")
  try:
   with urlopen(authenticated,timeout=8) as response: linked_status=response.status
  except HTTPError as error: linked_status=error.code
  expected_linked=400 if method=="PUT" else 200
  assert linked_status==expected_linked,(path,linked_status,expected_linked)
 # Exercise real username/password login, not only a fabricated session.
 login=Request(base+"/api/login",data=json.dumps({"identifier":"smokeplayer","password":"smoke-passphrase-unique"}).encode(),
  method="POST",headers={"Content-Type":"application/json"})
 with urlopen(login,timeout=8) as response:
  assert response.status==200,response.status
  cookie=response.headers.get("Set-Cookie","")
  assert "mile_session=" in cookie,cookie
 # The synthetic linked player may record consumption without the retired pilot allowlist.
 payload={"date":"2026-11-11","meal":"lunch","option_ref":"option-test","status":"all"}
 req=Request(base+"/api/v2/player/consumption-records",data=json.dumps(payload).encode(),method="PUT",
  headers={"Cookie":"mile_session=smoke-token","Content-Type":"application/json","X-CSRF-Token":"smoke-csrf"})
 with urlopen(req,timeout=8) as response:
  assert response.status==200,response.status
 req=Request(base+"/api/v2/player/consumption-records?start=2026-11-11&end=2026-11-11",
  headers={"Cookie":"mile_session=smoke-token"})
 with urlopen(req,timeout=8) as response:
  saved=json.load(response)["records"]
 assert len(saved)==1,saved
 assert saved[0]["nutrition"]["kcal"]==100,saved
 # A second write replaces the same meal instead of creating a duplicate.
 payload["status"]="none"
 req=Request(base+"/api/v2/player/consumption-records",data=json.dumps(payload).encode(),method="PUT",
  headers={"Cookie":"mile_session=smoke-token","Content-Type":"application/json","X-CSRF-Token":"smoke-csrf"})
 with urlopen(req,timeout=8) as response:
  assert response.status==200,response.status
 req=Request(base+"/api/v2/player/consumption-records?start=2026-11-11&end=2026-11-11",
  headers={"Cookie":"mile_session=smoke-token"})
 with urlopen(req,timeout=8) as response:
  updated=json.load(response)["records"]
 assert len(updated)==1,updated
 assert updated[0]["status"]=="none",updated
 assert updated[0]["nutrition"]["kcal"]==0,updated
 # «Não comi esta refeição»: whole-meal record with no option, replacing the same row.
 skip={"date":payload["date"],"meal":payload["meal"],"event_id":"","skipped":True,"status":"none"}
 req=Request(base+"/api/v2/player/consumption-records",data=json.dumps(skip).encode(),method="PUT",
  headers={"Cookie":"mile_session=smoke-token","Content-Type":"application/json","X-CSRF-Token":"smoke-csrf"})
 with urlopen(req,timeout=8) as response:
  assert response.status==200,response.status
 req=Request(base+"/api/v2/player/consumption-records?start=2026-11-11&end=2026-11-11",
  headers={"Cookie":"mile_session=smoke-token"})
 with urlopen(req,timeout=8) as response:
  skipped=json.load(response)["records"]
 assert len(skipped)==1,skipped
 assert skipped[0]["status"]=="none" and skipped[0]["option_ref"] is None,skipped
 assert skipped[0]["prescription"]["skipped"] is True and skipped[0]["prescription"]["option"] is None,skipped
 assert skipped[0]["nutrition"]["kcal"]==0 and skipped[0]["consumed_foods"]==[],skipped
 # A skipped record cannot carry an option.
 bad=dict(skip,option_ref=payload["option_ref"])
 req=Request(base+"/api/v2/player/consumption-records",data=json.dumps(bad).encode(),method="PUT",
  headers={"Cookie":"mile_session=smoke-token","Content-Type":"application/json","X-CSRF-Token":"smoke-csrf"})
 try:
  urlopen(req,timeout=8);raise AssertionError("skipped with option accepted")
 except HTTPError as exc:
  assert exc.code==400,exc.code
 # A partial record must preserve the fractional nutrition and stay a single row.
 payload["status"]="partial"
 payload["edits"]=[{"index":0,"consumed":True,"grams":50}]
 req=Request(base+"/api/v2/player/consumption-records",data=json.dumps(payload).encode(),method="PUT",
  headers={"Cookie":"mile_session=smoke-token","Content-Type":"application/json","X-CSRF-Token":"smoke-csrf"})
 with urlopen(req,timeout=8) as response:
  assert response.status==200,response.status
 req=Request(base+"/api/v2/player/consumption-records?start=2026-11-11&end=2026-11-11",
  headers={"Cookie":"mile_session=smoke-token"})
 with urlopen(req,timeout=8) as response:
  partial=json.load(response)["records"]
 assert len(partial)==1,partial
 assert partial[0]["status"]=="partial",partial
 assert partial[0]["nutrition"]["kcal"]==50,partial
 # Deleting a saved meal must leave the prescription untouched and no record.
 req=Request(base+"/api/v2/player/consumption-records",data=json.dumps({"date":"2026-11-11","meal":"lunch"}).encode(),method="DELETE",
  headers={"Cookie":"mile_session=smoke-token","Content-Type":"application/json","X-CSRF-Token":"smoke-csrf"})
 with urlopen(req,timeout=8) as response:
  assert json.load(response)["deleted"] is True
 req=Request(base+"/api/v2/player/consumption-records?start=2026-11-11&end=2026-11-11",
  headers={"Cookie":"mile_session=smoke-token"})
 with urlopen(req,timeout=8) as response:
  assert json.load(response)["records"]==[]

finally:
 server.shutdown()
'''
            result=subprocess.run([sys.executable,"-c",script],cwd=os.path.dirname(__file__),
                env=env,capture_output=True,text=True,timeout=90)
            self.assertEqual(result.returncode,0,result.stdout+"\n"+result.stderr)

if __name__=="__main__":
    unittest.main()
