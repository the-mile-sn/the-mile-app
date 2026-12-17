"""Consultas: listas, ficha e registo de cada consulta (Nota e Fecho)."""
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

import app
import test_app as fixtures


class ConsultSessionsTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        self.appt = "/api/v2/admin/appointments"
        self.base = "/api/v2/admin/consultations"
        cat = self.admin.request(self.appt + "/catalog")["body"]
        self.service = next(s for s in cat["services"] if s["duration_minutes"] == 45)
        prof = self.admin.request(self.appt + "/professionals", "POST", {
            "name": "Prof Sessões", "email": "prof-sessoes@test.invalid", "active": True,
            "presencial_enabled": True, "online_enabled": True, "service_ids": [self.service["id"]]})
        self.pid = prof["body"]["id"]
        self.day = (datetime.now(ZoneInfo("Europe/Lisbon")).date() + timedelta(days=2)).isoformat()
        self.admin.request(self.appt + "/availability", "POST", {
            "professional_id": self.pid, "date": self.day, "start": "09:00", "end": "13:00"})
        r = self.admin.request(self.appt + "/bookings", "POST", {
            "professional_id": self.pid, "service_id": self.service["id"], "mode": "online",
            "date": self.day, "start": "09:00", "customer_name": "Rita Sousa",
            "customer_email": "rita@example.pt"})
        self.booking = r["body"]["id"]

    def req(self, suffix="", method="GET", payload=None, **kw):
        return self.admin.request(self.base + suffix, method, payload, **kw)

    def test_workspace_start_save_and_close(self):
        ws = self.req()
        self.assertEqual(ws["status"], 200, ws)
        upcoming = ws["body"]["upcoming"]
        self.assertEqual([x["client_name"] for x in upcoming], ["Rita Sousa"])
        item = upcoming[0]
        self.assertIsNone(item["session_id"])
        started = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})
        self.assertEqual(started["status"], 200, started)
        session = started["body"]["session"]
        self.assertEqual(session["status"], "open")
        again = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})
        self.assertEqual(again["body"]["session"]["id"], session["id"])
        sid, version = session["id"], session["version"]
        bad = [{"version": version, "indicators": {"sleep": 6}},
               {"version": version, "indicators": {"mood": 3}},
               {"version": version, "objectives": ["x"] * 11},
               {"version": version, "next_weeks": 0},
               {"version": version, "next_action": "call"}]
        for payload in bad:
            self.assertEqual(self.req(f"/sessions/{sid}", "PUT", payload)["status"], 400, payload)
        ok = self.req(f"/sessions/{sid}", "PUT", {"version": version, "note_text": "Correu bem.",
                                                   "indicators": {"sleep": 4, "energy": 3},
                                                   "objectives": ["Lanche pré-treino", ""],
                                                   "next_weeks": 4, "next_action": "link"})
        self.assertEqual(ok["status"], 200, ok)
        self.assertEqual(self.req(f"/sessions/{sid}", "PUT", {"version": version, "note_text": "x"})["status"], 409)
        version = ok["body"]["version"]
        view = self.req(f"/bookings/manual/{self.booking}")["body"]["session"]
        self.assertEqual(view["indicators"], {"energy": 3, "sleep": 4})
        self.assertEqual(view["objectives"], ["Lanche pré-treino"])
        closed = self.req(f"/sessions/{sid}/close", "POST", {"version": version})
        self.assertEqual(closed["status"], 200, closed)
        self.assertEqual(self.req(f"/sessions/{sid}", "PUT", {"version": closed["body"]["version"], "note_text": "x"})["status"], 409)
        self.assertEqual(self.req(f"/sessions/{sid}/close", "POST", {"version": closed["body"]["version"]})["status"], 409)
        client_id = item["client_id"]
        detail = self.req(f"/clients/{client_id}")
        self.assertEqual(detail["status"], 200, detail)
        self.assertEqual(detail["body"]["closed"], 1)
        self.assertEqual(detail["body"]["history"][0]["note_text"], "Correu bem.")
        self.assertIsNone(detail["body"]["next"])

    def test_client_photo_reaches_consultations(self):
        import consult_app_link_v2 as link
        ws = self.req()["body"]
        client = ws["clients"][0]
        self.assertEqual(client["photo_url"], "")
        with app.connect() as c:
            c.execute("UPDATE consult_clients SET status='confirmed' WHERE id=?", (client["id"],))
            link.ensure_profile(c, client["id"], "system")
            aid = c.execute("SELECT athlete_id FROM consult_clients WHERE id=?", (client["id"],)).fetchone()["athlete_id"]
            link.save_athlete_photo(c, aid, b"x", "image/webp"); c.commit()
        url = [x for x in self.req()["body"]["clients"] if x["id"] == client["id"]][0]["photo_url"]
        self.assertEqual(url, "/api/v2/athletes/" + aid + "/photo?thumb=1")
        self.assertEqual(self.req(f"/clients/{client['id']}")["body"]["profile"]["photo_url"], url)

    def test_visit_kind_fix_changes_consultation_steps(self):
        item = self.req()["body"]["upcoming"][0]
        auto = item["first_visit"]
        r = self.admin.request(self.appt + f"/bookings/{self.booking}/visit-kind", "POST",
                               {"source": "manual", "first_visit": not auto})
        self.assertEqual(r["status"], 200, r)
        item = self.req()["body"]["upcoming"][0]
        self.assertEqual((item["first_visit"], item["first_visit_changed"]), (not auto, True))
        started = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]
        self.assertEqual(started["booking"]["first_visit"], not auto)
        view = self.req(f"/clients/{item['client_id']}")["body"]
        self.assertEqual(view["upcoming"][0]["first_visit"], not auto)

    def test_past_unclosed_consultation_stays_in_client_view(self):
        import consult_sessions_v2 as cs
        from datetime import date as real_date
        client_id = self.req()["body"]["upcoming"][0]["client_id"]
        later = real_date.fromisoformat(self.day) + timedelta(days=1)
        with app.connect() as c:
            view = cs.client_view(c, client_id, later)
        self.assertEqual(view["upcoming"], [])
        self.assertEqual([x["booking_id"] for x in view["pending"]], [self.booking])
        sid = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]["session"]
        closed = self.req(f"/sessions/{sid['id']}/close", "POST", {"version": sid["version"]})
        self.assertEqual(closed["status"], 200, closed)
        with app.connect() as c:
            view = cs.client_view(c, client_id, later)
        self.assertEqual(view["pending"], [])
        self.assertEqual(view["closed"], 1)
        # Fechar uma consulta confirma o perfil que veio do site.
        status = self.admin.request(f"/api/v2/admin/consult-clients/{client_id}", "GET")["body"]["status"]
        self.assertEqual(status, "confirmed")

    def test_closed_session_can_be_reopened_edited_and_never_discarded(self):
        client_id = self.req()["body"]["upcoming"][0]["client_id"]
        started = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]["session"]
        sid = started["id"]
        v = self.req(f"/sessions/{sid}", "PUT", {"version": started["version"], "note_text": "Primeira nota."})["body"]["version"]
        v = self.req(f"/sessions/{sid}/close", "POST", {"version": v})["body"]["version"]
        first_close = self.req(f"/bookings/manual/{self.booking}")["body"]["session"]["closed_at"]
        self.assertEqual(self.req(f"/sessions/{sid}/reopen", "POST", {"version": v - 1})["status"], 409)
        opened = self.req(f"/sessions/{sid}/reopen", "POST", {"version": v})
        self.assertEqual(opened["status"], 200, opened)
        v = opened["body"]["version"]
        self.assertEqual(self.req(f"/sessions/{sid}/reopen", "POST", {"version": v})["status"], 409)
        self.assertEqual(self.req(f"/sessions/{sid}", "DELETE")["status"], 409)
        v = self.req(f"/sessions/{sid}", "PUT", {"version": v, "note_text": "Nota corrigida."})["body"]["version"]
        self.assertEqual(self.req(f"/sessions/{sid}/close", "POST", {"version": v})["status"], 200)
        view = self.req(f"/bookings/manual/{self.booking}")["body"]["session"]
        self.assertEqual(view["status"], "closed")
        self.assertEqual(view["note_text"], "Nota corrigida.")
        self.assertEqual(view["closed_at"], first_close)
        self.assertIsNotNone(view["edited_at"])
        hist = self.req(f"/clients/{client_id}")["body"]["history"]
        self.assertIsNotNone(hist[0]["edited_at"])

    def test_assessment_saves_and_calculates_on_server(self):
        ws = self.req()
        client_id = ws["body"]["upcoming"][0]["client_id"]
        prof = self.admin.request("/api/v2/admin/consult-clients/" + client_id)["body"]
        self.admin.request("/api/v2/admin/consult-clients/" + client_id, "PUT",
                           {"version": prof["version"], "sex": "F", "birth_date": "1992-05-10", "height_cm": 165})
        sid = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]["session"]["id"]
        measures = {"weight_kg": 63, "subscapular": 12, "triceps": 16, "biceps": 6, "suprailiac": 14,
                    "supraspinal": 9, "abdominal": 18, "thigh": 22, "calf": 11,
                    "arm_relaxed": 27, "thigh_mid": 54, "calf_girth": 34.5}
        self.assertEqual(self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": {"weight_kg": 2}})["status"], 400)
        self.assertEqual(self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures, "equation": "nope"})["status"], 400)
        first = self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures})
        self.assertEqual(first["status"], 200, first)
        a = first["body"]["assessment"]
        self.assertEqual(a["measures"]["height_cm"], 165)  # vem do perfil
        self.assertEqual(a["results"]["equation"], "peterson")
        self.assertIsNotNone(a["results"]["fat_pct"])
        self.assertIsNotNone(a["results"]["muscle_kg"])
        stale = self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures, "version": 99})
        self.assertEqual(stale["status"], 409)
        again = self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures, "equation": "durnin", "version": a["version"]})
        self.assertEqual(again["body"]["assessment"]["results"]["equation"], "durnin")
        view = self.req(f"/bookings/manual/{self.booking}")["body"]
        self.assertEqual(view["assessment"]["equation"], "durnin")
        self.assertIn("peterson", [e["key"] for e in view["equations"]])
        self.assertIsNotNone(view["assessment"]["results"]["girth_sum"])
        # Pontos médios: medidos na 1.ª avaliação e guardados no perfil.
        bad_pts = self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures, "version": view["assessment"]["version"],
                                                                   "points": {"arm_point_cm": 500}})
        self.assertEqual(bad_pts["status"], 400)
        pts = self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures, "version": view["assessment"]["version"],
                                                               "equation": "durnin", "points": {"arm_point_cm": 16.5, "thigh_point_cm": "24,5"}})
        self.assertEqual(pts["status"], 200, pts)
        view = self.req(f"/bookings/manual/{self.booking}")["body"]
        self.assertEqual((view["client"]["arm_point_cm"], view["client"]["thigh_point_cm"]), (16.5, 24.5))
        media4 = [e for e in view["equations"] if e["key"] == "media4"][0]
        self.assertEqual((media4["available"], media4["reason"]), (False, "só para homens"))  # aparece bloqueada
        trend = self.req(f"/clients/{client_id}")["body"]["assessments"]
        self.assertEqual(trend[0]["weight_kg"], 63)
        version = self.req(f"/bookings/manual/{self.booking}")["body"]["session"]["version"]
        self.req(f"/sessions/{sid}/close", "POST", {"version": version})
        closed = self.req(f"/sessions/{sid}/assessment", "PUT", {"measures": measures, "version": again["body"]["assessment"]["version"]})
        self.assertEqual(closed["status"], 409)

    def test_phase3_fields_review_difficulties_materials_meal_notes(self):
        self.req()  # a lista liga a marcação à cliente
        started = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]
        sid, version = started["session"]["id"], started["session"]["version"]
        self.assertEqual(started["plans"], [])  # sem perfil ligado não há planos
        self.assertEqual(started["session"]["review"], {})
        self.assertEqual(started["session"]["materials"], [])
        bad = [{"version": version, "review": {"Fruta": "maybe"}},
               {"version": version, "review": ["Fruta"]},
               {"version": version, "difficulties": {"tags": ["sleepy"]}},
               {"version": version, "difficulties": {"other": 1}},
               {"version": version, "materials": [{"label": "Guia", "sent": "yes"}]},
               {"version": version, "materials": [{"label": "x"}] * 21},
               {"version": version, "meal_notes": {"": "x"}},
               {"version": version, "meal_notes": {"0:Almoço": "x" * 301}}]
        for payload in bad:
            self.assertEqual(self.req(f"/sessions/{sid}", "PUT", payload)["status"], 400, payload)
        ok = self.req(f"/sessions/{sid}", "PUT", {
            "version": version, "review": {"Comer fruta": "done", "Peixe 3x": "partial"},
            "difficulties": {"tags": ["travel", "time"], "text": "Jantares fora"},
            "materials": [{"label": "Guia de lanches", "sent": True}, {"label": " ", "sent": False}],
            "meal_notes": {"0:Pequeno-almoço": "Banana nos dias de treino", "1:Almoço": ""}})
        self.assertEqual(ok["status"], 200, ok)
        s = self.req(f"/bookings/manual/{self.booking}")["body"]["session"]
        self.assertEqual(s["review"], {"Comer fruta": "done", "Peixe 3x": "partial"})
        self.assertEqual(s["difficulties"], {"tags": ["time", "travel"], "text": "Jantares fora"})
        self.assertEqual(s["materials"], [{"label": "Guia de lanches", "sent": True}])
        self.assertEqual(s["meal_notes"], {"0:Pequeno-almoço": "Banana nos dias de treino"})

    def test_plan_notes_and_applied_marks(self):
        self.req()
        started = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]
        sid, version = started["session"]["id"], started["session"]["version"]
        self.assertIsNone(started["plan_athlete_id"])
        self.assertEqual(started["applied"], {})
        r = self.req(f"/sessions/{sid}", "PUT", {"version": version,
            "plan_changes": "- Acrescentar ceia nos dias de treino\n\nReduzir hidratos ao jantar",
            "meal_notes": {"Plano geral|0:Pequeno-almoço": "Banana nos dias de natação", "Plano Peri-treino|0:Pré-treino": "x"},
            "objectives": ["Peixe 3× por semana"]})
        self.assertEqual(r["status"], 200, r)
        # sem perfil ligado não há notas em Planos
        self.assertIsNone(self.req("/plan-notes?athlete_id=a1&plan_type=Plano%20geral")["body"]["notes"])
        self.assertEqual(self.req(f"/sessions/{sid}/applied", "POST", {"key": "x:bad", "applied": True})["status"], 400)
        self.assertEqual(self.req(f"/sessions/{sid}/applied", "POST", {"key": "m:Plano geral|0:Pequeno-almoço", "applied": "yes"})["status"], 400)
        self.assertEqual(self.req("/sessions/nope/applied", "POST", {"key": "s:Reduzir", "applied": True})["status"], 404)
        ok = self.req(f"/sessions/{sid}/applied", "POST", {"key": "s:Reduzir hidratos ao jantar", "applied": True})
        self.assertEqual(ok["body"]["applied"], {"s:Reduzir hidratos ao jantar": True})
        self.assertEqual(self.req(f"/bookings/manual/{self.booking}")["body"]["applied"], {"s:Reduzir hidratos ao jantar": True})
        off = self.req(f"/sessions/{sid}/applied", "POST", {"key": "s:Reduzir hidratos ao jantar", "applied": False})
        self.assertEqual(off["body"]["applied"], {})

    def test_open_session_can_be_discarded(self):
        self.req()
        started = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]["session"]
        self.req(f"/sessions/{started['id']}/assessment", "PUT", {"measures": {"weight_kg": 70}})
        gone = self.req(f"/sessions/{started['id']}", "DELETE")
        self.assertEqual(gone["status"], 200, gone)
        ws = self.req()["body"]
        self.assertIsNone(ws["upcoming"][0]["session_id"])
        self.assertEqual(self.req(f"/sessions/{started['id']}", "DELETE")["status"], 404)
        again = self.req(f"/bookings/manual/{self.booking}/start", "POST", {})["body"]["session"]
        self.assertIsNone(self.req(f"/bookings/manual/{self.booking}")["body"]["assessment"])
        self.req(f"/sessions/{again['id']}/close", "POST", {"version": again["version"]})
        self.assertEqual(self.req(f"/sessions/{again['id']}", "DELETE")["status"], 409)

    def test_unknown_booking_and_access(self):
        self.req()  # liga a marcação ao perfil
        self.assertEqual(self.req("/bookings/manual/" + "0" * 32 + "/start", "POST", {})["status"], 404)
        self.assertEqual(self.req("/bookings/other/x/start", "POST", {})["status"], 400)
        self.assertEqual(fixtures.Client().request(self.base)["status"], 401)
        self.assertEqual(self.req(f"/bookings/manual/{self.booking}/start", "POST", {}, csrf=False)["status"], 403)
        with patch.object(app, "SITE_ROLE", "player"):
            self.assertEqual(self.req()["status"], 404)
            self.assertEqual(self.admin.request("/admin-consultas")["status"], 404)



class ClientPlansTests(unittest.TestCase):
    def test_saved_and_published_plans_newest_first(self):
        import json, sqlite3
        import consult_sessions_v2 as cs
        c = sqlite3.connect(":memory:"); c.row_factory = sqlite3.Row
        c.executescript("""CREATE TABLE consult_clients(id TEXT, org_id TEXT, athlete_id TEXT);
            CREATE TABLE v2_food_plan_editor_publications(draft_id TEXT, athlete_id TEXT, plan_type TEXT,
                snapshot_json TEXT, published_at INTEGER, state TEXT);
            CREATE TABLE v2_food_plan_drafts(id TEXT, name TEXT, content TEXT, created_at INTEGER, updated_at INTEGER);
            CREATE TABLE v2_player_links(user_id TEXT, athlete_id TEXT);
            CREATE TABLE v2_food_library(id TEXT, display_name TEXT);""")
        c.execute("INSERT INTO consult_clients VALUES('c1','org','a1'),('c2','org',NULL)")
        c.execute("INSERT INTO v2_player_links VALUES('u1','a1')")
        c.execute("INSERT INTO v2_food_library VALUES('f1','Flocos de aveia')")
        meal = lambda n: {"meals": [{"name": n, "options": [{"title": "A", "foods": [{"id": "f1", "grams": 60}]}]}]}
        geral = {**meal("Pequeno-almoço"), "athlete_id": "a1", "plan_type": "Plano geral"}
        treino = {**meal("Pré-treino"), "player_id": "u1", "plan_type": "Plano Peri-treino"}
        outro = {**meal("Jantar"), "athlete_id": "a2", "plan_type": "Plano geral"}
        c.execute("INSERT INTO v2_food_plan_drafts VALUES('d1','x',?,1,10)", (json.dumps(geral),))
        c.execute("INSERT INTO v2_food_plan_drafts VALUES('d2','x',?,1,30)", (json.dumps(treino),))
        c.execute("INSERT INTO v2_food_plan_drafts VALUES('d3','x',?,1,40)", (json.dumps(outro),))
        c.execute("INSERT INTO v2_food_plan_editor_publications VALUES('d1','a1','Plano geral',?,20,'published')", (json.dumps(geral),))
        self.assertEqual(cs.client_plans(c, "c2", "org"), [])
        plans = cs.client_plans(c, "c1", "org")
        self.assertEqual([(p["draft_id"], p["plan_type"], p["published"]) for p in plans],
                         [("d2", "Plano Peri-treino", False), ("d1", "Plano geral", True)])
        self.assertEqual(plans[1]["meals"][0]["options"][0]["foods"], [{"qty": "60 g", "label": "Flocos de aveia"}])


class CurrentPlanTests(unittest.TestCase):
    def test_latest_published_plan_summary(self):
        import json, sqlite3
        import consult_sessions_v2 as cs
        c = sqlite3.connect(":memory:"); c.row_factory = sqlite3.Row
        c.executescript("""CREATE TABLE consult_clients(id TEXT, org_id TEXT, athlete_id TEXT);
            CREATE TABLE v2_food_plan_editor_publications(draft_id TEXT, athlete_id TEXT, plan_type TEXT,
                snapshot_json TEXT, published_at INTEGER, state TEXT);
            CREATE TABLE v2_food_plan_drafts(id TEXT, name TEXT, content TEXT, created_at INTEGER, updated_at INTEGER);
            CREATE TABLE v2_player_links(user_id TEXT, athlete_id TEXT);
            CREATE TABLE v2_food_library(id TEXT, display_name TEXT);""")
        c.execute("INSERT INTO consult_clients VALUES('c1','org','a1'),('c2','org',NULL)")
        c.execute("INSERT INTO v2_food_library VALUES('f1','Flocos de aveia')")
        old = {"meals": [{"name": "Antigo", "options": [{"foods": []}]}]}
        new = {"meals": [{"name": "Pequeno-almoço", "options": [
            {"title": "Papas", "foods": [{"id": "f1", "grams": 60}, {"display_name": "Banana", "display_quantity": "1 peça"}]},
            {"foods": [{"id": "f1", "grams": 40, "alternative_to": 0}]}]}]}
        c.execute("INSERT INTO v2_food_plan_editor_publications VALUES('d0','a1','Plano geral',?,10,'published')", (json.dumps(old),))
        c.execute("INSERT INTO v2_food_plan_editor_publications VALUES('d1','a1','Plano geral',?,20,'published')", (json.dumps(new),))
        self.assertIsNone(cs.current_plan(c, "c2", "org"))
        plan = cs.current_plan(c, "c1", "org")
        self.assertEqual(plan["draft_id"], "d1")
        meal = plan["meals"][0]
        self.assertEqual(meal["key"], "0:Pequeno-almoço")
        self.assertEqual(meal["options"][0]["title"], "Papas")
        self.assertEqual(meal["options"][0]["foods"], [{"qty": "60 g", "label": "Flocos de aveia"},
                                                       {"qty": "1 peça", "label": "Banana"}])
        self.assertEqual(meal["options"][1]["title"], "Opção 2")
        self.assertEqual(meal["options"][1]["foods"][0]["label"], "Ou Flocos de aveia")


class MergeInternalNotesTests(unittest.TestCase):
    def test_internal_note_moves_to_notes_once_with_backup(self):
        import sqlite3
        import consult_sessions_v2 as cs
        c = sqlite3.connect(":memory:"); c.row_factory = sqlite3.Row
        c.execute("CREATE TABLE consult_sessions(id TEXT, note_text TEXT, internal_note TEXT, version INTEGER)")
        c.executemany("INSERT INTO consult_sessions VALUES(?,?,?,?)", [
            ("a", "Correu bem.", "Pedi análises.", 3), ("b", "", "Só interna", 1), ("c", "Sem nota interna", "", 2)])
        cs._merge_internal_notes(c)
        rows = {r["id"]: dict(r) for r in c.execute("SELECT * FROM consult_sessions")}
        self.assertEqual(rows["a"], {"id": "a", "note_text": "Correu bem.\n\nPedi análises.", "internal_note": "", "version": 4})
        self.assertEqual(rows["b"]["note_text"], "Só interna")
        self.assertEqual(rows["c"], {"id": "c", "note_text": "Sem nota interna", "internal_note": "", "version": 2})
        backup = {r["session_id"]: dict(r) for r in c.execute("SELECT * FROM consult_internal_note_backup")}
        self.assertEqual(set(backup), {"a", "b"})
        self.assertEqual((backup["a"]["internal_note"], backup["a"]["note_text_before"], backup["a"]["version_before"]),
                         ("Pedi análises.", "Correu bem.", 3))
        # Correr outra vez não repete nada.
        c.execute("UPDATE consult_sessions SET internal_note='nova' WHERE id='a'")
        cs._merge_internal_notes(c)
        self.assertEqual(c.execute("SELECT note_text FROM consult_sessions WHERE id='a'").fetchone()[0], "Correu bem.\n\nPedi análises.")

if __name__ == "__main__":
    unittest.main()
