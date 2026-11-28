"""Real HTTP check of PUT /api/v2/player/menus/category with an isolated temporary DB."""
import os
import subprocess
import sys
import tempfile
import unittest


class PlayerMenuChangeHttp(unittest.TestCase):
    def test_player_changes_category_and_chef_and_player_see_mark(self):
        with tempfile.TemporaryDirectory() as directory:
            env = os.environ.copy()
            env.update({"MILE_DATA_DIR": directory, "DATABASE_URL": "", "MILE_SITE_ROLE": "both"})
            script = r'''
import json, time
from wsgiref.simple_server import make_server, WSGIRequestHandler
from threading import Thread
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from wsgi import application
from app import connect, digest
with connect() as db:
 db.execute("INSERT INTO users(id,name,email,role,active) VALUES (?,?,?,?,1)",("p1","Player","p@example.invalid","player"))
 db.execute("INSERT INTO sessions(token,user_id,csrf,expires) VALUES (?,?,?,?)",(digest("tok"),"p1","csrf",int(time.time())+3600))
 db.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES (?,?,?)",("a1","Athlete",int(time.time())))
 db.execute("INSERT INTO v2_player_links(user_id,athlete_id,linked_at) VALUES (?,?,?)",("p1","a1",int(time.time())))
 db.execute("INSERT INTO v2_weekly_menus(athlete_id,menu_date,meal,kind,value) VALUES (?,?,?,?,?)",("a1","2030-01-07","dinner","category","Carne branca"))
 db.execute("INSERT INTO v2_weekly_menus(athlete_id,menu_date,meal,kind,value) VALUES (?,?,?,?,?)",("a1","2020-01-07","dinner","category","Carne branca"))
class Quiet(WSGIRequestHandler):
 def log_message(self,*a): pass
server=make_server("127.0.0.1",0,application,handler_class=Quiet)
Thread(target=server.serve_forever,daemon=True).start()
base="http://127.0.0.1:"+str(server.server_port)
def call(path,method="GET",body=None,csrf="csrf"):
 req=Request(base+path,method=method)
 req.add_header("Cookie","mile_session=tok")
 if body is not None:
  req.data=json.dumps(body).encode();req.add_header("Content-Type","application/json");req.add_header("X-CSRF-Token",csrf)
 try:
  with urlopen(req,timeout=8) as r: return r.status,json.loads(r.read() or b"{}")
 except HTTPError as e: return e.code,{}
assert call("/api/v2/player/menus/category","PUT",{"menu_date":"2030-01-07","meal":"dinner","value":"Peixe magro"},csrf="bad")[0]==403
status,data=call("/api/v2/player/menus/category","PUT",{"menu_date":"2030-01-07","meal":"dinner","value":"Peixe magro"})
assert status==200 and data["menu"]["value"]=="Peixe magro",(status,data)
assert call("/api/v2/player/menus/category","PUT",{"menu_date":"2020-01-07","meal":"dinner","value":"Peixe magro"})[0]==400
assert call("/api/v2/player/menus/category","PUT",{"menu_date":"2030-01-08","meal":"dinner","value":"Peixe magro"})[0]==404
status,data=call("/api/v2/player/menus?start=2030-01-06&end=2030-01-12")
menu=[m for m in data["menus"] if m["meal"]=="dinner"][0]
assert status==200 and menu["value"]=="Peixe magro" and menu["changed_by_player"] and menu["original_value"]=="Carne branca",(status,data)
print("HTTP_OK")
'''
            result = subprocess.run([sys.executable, "-c", script], cwd=os.path.dirname(os.path.abspath(__file__)),
                                    env=env, capture_output=True, text=True, timeout=120)
            self.assertIn("HTTP_OK", result.stdout, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
