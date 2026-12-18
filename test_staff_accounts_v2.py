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
