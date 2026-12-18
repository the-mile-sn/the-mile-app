"""Contas de nutricionista (fase 2, parte 1): criadas sem acesso a nada.

Todas as rotas do backoffice recusam estas contas até cada zona ser aberta e testada."""
import sqlite3
import unittest

import test_app as fixtures
from test_app import Client
import app
import staff_accounts_v2 as staff


class StaffAccountsTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin

    def create(self, email="juliana@example.pt", **extra):
        r = self.admin.request("/api/v2/admin/team/nutritionists", "POST",
                               {"name": "Juliana Leiras", "email": email, **extra})
        self.assertEqual(r["status"], 201, r)
        return r["body"]

    def nutritionist(self):
        made = self.create()
        client = Client()
        self.assertEqual(client.activate(made["activation_url"])["status"], 200)
        return made["id"], client

    def test_account_is_created_with_no_access(self):
        uid, nutri = self.nutritionist()
        me = nutri.request("/api/me")["body"]["user"]
        self.assertEqual(me["role"], "nutritionist")
        self.assertEqual(set(me["access"].values()), {"none"})
        # Entrar outra vez pelo email.
        again = Client()
        self.assertEqual(again.request("/api/login", "POST", {"identifier": "juliana@example.pt",
                                                                "password": "private-password-123"})["status"], 200)
        team = self.admin.request("/api/v2/admin/team")["body"]["accounts"]
        row = [a for a in team if a["id"] == uid][0]
        self.assertTrue(row["activated"])

    def test_every_backoffice_route_refuses_the_account(self):
        _, nutri = self.nutritionist()
        nutri.request("/api/me")
        for path, method in [
                ("/api/players", "GET"), ("/api/admins", "GET"), ("/api/v2/athletes", "GET"),
                ("/api/v2/admin/players-overview", "GET"), ("/api/v2/admin/consult-clients", "GET"),
                ("/api/v2/admin/consultations", "GET"), ("/api/v2/admin/appointments/catalog", "GET"),
                ("/api/v2/admin/appointments/bookings", "GET"), ("/api/v2/admin/team", "GET"),
                ("/api/v2/admin/team-links", "GET"), ("/api/v2/admin/dashboard", "GET"),
                ("/api/v2/recipes", "GET"), ("/api/v2/food-library", "GET"), ("/api/documents", "GET"),
                ("/api/v2/admin/chat/inbox", "GET"), ("/api/v2/admin/work/tasks", "GET"),
                ("/api/v2/body-assessments/people", "GET"), ("/api/v2/admin/forms", "GET"),
                ("/api/v2/admin/consult-clients", "POST"), ("/api/players", "POST"),
                ("/api/v2/admin/team/nutritionists", "POST"), ("/api/admins", "POST")]:
            r = nutri.request(path, method, {})
            self.assertEqual(r["status"], 403, (path, method, r["status"]))
        # Pode terminar sessão.
        self.assertEqual(nutri.request("/api/logout", "POST", {})["status"], 200)

    def test_access_is_validated_and_only_admins_change_it(self):
        uid, nutri = self.nutritionist()
        base = f"/api/v2/admin/team/nutritionists/{uid}"
        self.assertEqual(self.admin.request(base, "PUT", {"access": {"consultas": "todas"}})["status"], 400)
        self.assertEqual(self.admin.request(base, "PUT", {"access": {"zona": "own"}})["status"], 400)
        ok = self.admin.request(base, "PUT", {"access": {"consultas": "own", "avaliacoes": "all", "criar": "consulta"}})
        self.assertEqual(ok["status"], 200, ok)
        access = [a for a in ok["body"]["accounts"] if a["id"] == uid][0]["access"]
        self.assertEqual((access["consultas"], access["avaliacoes"], access["criar"], access["planeamento"]),
                         ("own", "all", "consulta", "none"))
        self.assertEqual(nutri.request("/api/me")["body"]["user"]["access"]["avaliacoes"], "all")
        self.assertEqual(nutri.request(base, "PUT", {"access": {"consultas": "all"}})["status"], 403)

    def test_deactivated_account_cannot_sign_in(self):
        uid, nutri = self.nutritionist()
        self.assertEqual(self.admin.request(f"/api/v2/admin/team/nutritionists/{uid}", "PUT", {"active": False})["status"], 200)
        self.assertIsNone(nutri.request("/api/me")["body"]["user"])
        again = Client()
        self.assertEqual(again.request("/api/login", "POST", {"identifier": "juliana@example.pt",
                                                                "password": "private-password-123"})["status"], 401)

    def test_create_validation_and_professional_link(self):
        self.assertEqual(self.admin.request("/api/v2/admin/team/nutritionists", "POST", {"name": "J", "email": "x"})["status"], 400)
        self.create()
        self.assertEqual(self.admin.request("/api/v2/admin/team/nutritionists", "POST",
                                            {"name": "Outra", "email": "JULIANA@example.pt"})["status"], 409)
        cat = self.admin.request("/api/v2/admin/appointments/catalog")["body"]
        prof = self.admin.request("/api/v2/admin/appointments/professionals", "POST", {
            "name": "Beatriz Gandra", "email": "bea-agenda@example.pt", "active": True,
            "presencial_enabled": True, "online_enabled": True, "service_ids": [cat["services"][0]["id"]]})["body"]["id"]
        made = self.create(email="bea@example.pt", professional_id=prof)
        accounts = self.admin.request("/api/v2/admin/team")["body"]["accounts"]
        self.assertEqual([a["professional_id"] for a in accounts if a["id"] == made["id"]], [prof])
        link = self.admin.request(f"/api/v2/admin/team/nutritionists/{made['id']}/activation", "POST", {})
        self.assertIn("activate=", link["body"]["activation_url"])

    def test_role_constraint_upgrade_keeps_users(self):
        c = sqlite3.connect(":memory:")
        c.row_factory = sqlite3.Row
        c.execute("CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, "
                  "role TEXT NOT NULL CHECK(role IN ('admin','player','chef')), password TEXT, active INTEGER NOT NULL DEFAULT 1)")
        c.execute("CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id))")
        c.execute("INSERT INTO users VALUES('a','A','a@x.pt','admin',NULL,1)")
        c.execute("INSERT INTO sessions VALUES('t','a')")
        c.commit()
        staff.enable_role(c)
        staff.enable_role(c)  # repetível
        c.execute("INSERT INTO users VALUES('n','N','n@x.pt','nutritionist',NULL,1)")
        self.assertEqual(c.execute("SELECT count(*) FROM users").fetchone()[0], 2)
        with self.assertRaises(sqlite3.IntegrityError):
            c.execute("INSERT INTO users VALUES('z','Z','z@x.pt','outro',NULL,1)")


if __name__ == "__main__":
    unittest.main()


class StaffConsultationsTests(unittest.TestCase):
    """Parte 2a: a nutricionista vê só as suas consultas."""
    def setUp(self):
        from datetime import datetime, timedelta
        from zoneinfo import ZoneInfo
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        appt = "/api/v2/admin/appointments"
        cat = self.admin.request(appt + "/catalog")["body"]
        service = next(s for s in cat["services"] if s["duration_minutes"] == 45)
        day = (datetime.now(ZoneInfo("Europe/Lisbon")).date() + timedelta(days=2)).isoformat()
        self.pids, self.bookings = [], []
        for name, email, client, cemail in [("Juliana Agenda", "jul-ag@test.invalid", "Cliente Juliana", "cj@example.pt"),
                                            ("Outra Agenda", "out-ag@test.invalid", "Cliente Outra", "co@example.pt")]:
            pid = self.admin.request(appt + "/professionals", "POST", {
                "name": name, "email": email, "active": True, "presencial_enabled": True,
                "online_enabled": True, "service_ids": [service["id"]]})["body"]["id"]
            self.admin.request(appt + "/availability", "POST", {"professional_id": pid, "date": day, "start": "09:00", "end": "13:00"})
            b = self.admin.request(appt + "/bookings", "POST", {
                "professional_id": pid, "service_id": service["id"], "mode": "online", "date": day,
                "start": "09:00", "customer_name": client, "customer_email": cemail})
            self.assertEqual(b["status"], 201, b)
            self.pids.append(pid); self.bookings.append(b["body"]["id"])
        made = self.admin.request("/api/v2/admin/team/nutritionists", "POST", {
            "name": "Juliana Leiras", "email": "juliana@example.pt", "professional_id": self.pids[0],
            "access": {"consultas": "own"}})["body"]
        self.uid = made["id"]
        self.nutri = Client()
        self.nutri.activate(made["activation_url"])
        ws = self.admin.request("/api/v2/admin/consultations")["body"]
        self.clients = {x["client_name"]: x["client_id"] for x in ws["upcoming"]}

    def set_access(self, **access):
        r = self.admin.request(f"/api/v2/admin/team/nutritionists/{self.uid}", "PUT", {"access": access})
        self.assertEqual(r["status"], 200, r)
        self.nutri.request("/api/me")

    def test_only_her_clients_and_bookings(self):
        ws = self.nutri.request("/api/v2/admin/consultations")
        self.assertEqual(ws["status"], 200, ws)
        self.assertEqual([x["client_name"] for x in ws["body"]["upcoming"]], ["Cliente Juliana"])
        self.assertEqual([x["name"] for x in ws["body"]["clients"]], ["Cliente Juliana"])
        mine, other = self.clients["Cliente Juliana"], self.clients["Cliente Outra"]
        base = "/api/v2/admin/consultations"
        self.assertEqual(self.nutri.request(f"{base}/clients/{mine}")["status"], 200)
        for path in (f"{base}/clients/{other}", f"{base}/clients/{other}/past-notes", f"{base}/clients/{other}/anamnesis",
                     f"{base}/bookings/manual/{self.bookings[1]}"):
            self.assertEqual(self.nutri.request(path)["status"], 404, path)
        self.assertEqual(self.nutri.request(f"{base}/clients/{other}/form", "POST", {})["status"], 404)
        self.assertEqual(self.nutri.request(f"{base}/bookings/manual/{self.bookings[1]}/start", "POST", {})["status"], 404)
        # A sua consulta: começar, guardar e fechar.
        started = self.nutri.request(f"{base}/bookings/manual/{self.bookings[0]}/start", "POST", {})
        self.assertEqual(started["status"], 200, started)
        sid, version = started["body"]["session"]["id"], started["body"]["session"]["version"]
        saved = self.nutri.request(f"{base}/sessions/{sid}", "PUT", {"version": version, "note_text": "Ok."})
        self.assertEqual(saved["status"], 200, saved)
        self.assertEqual(self.nutri.request(f"{base}/sessions/{sid}", "DELETE", {})["status"], 403)
        # A sessão de outra cliente não abre.
        other_s = self.admin.request(f"{base}/bookings/manual/{self.bookings[1]}/start", "POST", {})["body"]["session"]
        self.assertEqual(self.nutri.request(f"{base}/sessions/{other_s['id']}", "PUT", {"version": other_s["version"], "note_text": "x"})["status"], 404)
        self.assertEqual(self.nutri.request(f"{base}/sessions/{other_s['id']}/close", "POST", {"version": other_s["version"]})["status"], 404)
        # Fotografia: só dos seus perfis.
        with app.connect() as c:
            other_aid = c.execute("SELECT athlete_id FROM consult_clients WHERE id=?", (other,)).fetchone()["athlete_id"]
        if other_aid:
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{other_aid}/photo")["status"], 404)
        self.assertEqual(self.nutri.request("/api/v2/athletes/x/profile")["status"], 403)
        # Gestão de clientes continua fechada.
        self.assertEqual(self.nutri.request("/api/v2/admin/consult-clients")["status"], 403)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/{mine}")["status"], 403)

    def test_team_assignment_also_counts(self):
        other = self.clients["Cliente Outra"]
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consultations/clients/{other}")["status"], 404)
        import consult_app_link_v2
        with app.connect() as c:
            c.execute("UPDATE consult_clients SET status='confirmed' WHERE id=?", (other,))
            consult_app_link_v2.ensure_profile(c, other, "system")
            aid = c.execute("SELECT athlete_id FROM consult_clients WHERE id=?", (other,)).fetchone()["athlete_id"]
            c.commit()
        self.assertTrue(aid)
        if aid:
            team = self.admin.request(f"/api/v2/athletes/{aid}/care-team")["body"]
            self.admin.request(f"/api/v2/athletes/{aid}/care-team", "PUT", {
                "primary_id": team["primary_id"], "additional_ids": team["additional_ids"] + ["p:" + self.pids[0]],
                "expected_primary_id": team["primary_id"], "expected_additional_ids": team["additional_ids"]})
            self.assertEqual(self.nutri.request(f"/api/v2/admin/consultations/clients/{other}")["status"], 200)

    def test_access_levels(self):
        self.set_access(consultas="none")
        self.assertEqual(self.nutri.request("/api/v2/admin/consultations")["status"], 403)
        self.set_access(consultas="all")
        names = [x["client_name"] for x in self.nutri.request("/api/v2/admin/consultations")["body"]["upcoming"]]
        self.assertEqual(sorted(names), ["Cliente Juliana", "Cliente Outra"])
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consultations/clients/{self.clients['Cliente Outra']}")["status"], 200)
