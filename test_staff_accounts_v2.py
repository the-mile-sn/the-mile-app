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
    AGENDA = False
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
        self.assertEqual(self.nutri.request("/api/v2/athletes/x/profile")["status"], 404)
        # Em Clientes só aparecem as suas (parte 2f).
        listed = self.nutri.request("/api/v2/admin/consult-clients")["body"]["clients"]
        self.assertEqual([x["name"] for x in listed], ["Cliente Juliana"])
        # A ficha de consulta das suas clientes abre em Clientes (parte 2f).
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/{mine}")["status"], 200)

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


class StaffAgendaTests(StaffConsultationsTests):
    """Parte 2b: Agenda só da sua profissional."""
    AGENDA = True
    APPT = "/api/v2/admin/appointments"

    def setUp(self):
        super().setUp()
        self.set_access(consultas="own", agenda="own")
        from datetime import datetime, timedelta
        from zoneinfo import ZoneInfo
        self.day = (datetime.now(ZoneInfo("Europe/Lisbon")).date() + timedelta(days=2)).isoformat()
        cat = self.admin.request(self.APPT + "/catalog")["body"]
        self.service = next(s for s in cat["services"] if s["duration_minutes"] == 45)

    def test_agenda_only_hers(self):
        A = self.APPT
        self.set_access(consultas="own", agenda="none")
        self.assertEqual(self.nutri.request(A + "/bookings?from=" + self.day + "&to=" + self.day)["status"], 403)
        self.set_access(consultas="own", agenda="own")
        rows = self.nutri.request(f"{A}/bookings?from={self.day}&to={self.day}&professional_id={self.pids[1]}")
        self.assertEqual(rows["status"], 200, rows)
        self.assertEqual({b["professional_id"] for b in rows["body"]["bookings"]}, {self.pids[0]})
        self.assertEqual(self.nutri.request(A + "/catalog")["status"], 200)
        q = f"service_id={self.service['id']}&mode=online&date={self.day}"
        self.assertEqual(self.nutri.request(f"{A}/slots-preview?professional_id={self.pids[1]}&{q}")["status"], 404)
        self.assertEqual(self.nutri.request(f"{A}/slots-preview?professional_id={self.pids[0]}&{q}")["status"], 200)
        self.assertEqual(self.nutri.request(f"{A}/slots-preview?professional_id={self.pids[0]}&any_professional=1&{q}")["status"], 403)
        new = {"professional_id": self.pids[1], "service_id": self.service["id"], "mode": "online",
               "date": self.day, "start": "10:00", "customer_name": "Nova", "customer_email": "nova@example.pt"}
        self.assertEqual(self.nutri.request(A + "/bookings", "POST", new)["status"], 404)
        new["professional_id"] = self.pids[0]
        self.assertEqual(self.nutri.request(A + "/bookings", "POST", {**new, "consult_client_id": self.clients["Cliente Outra"]})["status"], 404)
        made = self.nutri.request(A + "/bookings", "POST", {**new, "consult_client_id": self.clients["Cliente Juliana"]})
        self.assertEqual(made["status"], 201, made)
        # Ações: as suas sim, as de outra não; eliminar de vez e configuração não.
        mine, other = self.bookings
        self.assertEqual(self.nutri.request(f"{A}/bookings/{mine}/note", "POST", {"source": "manual", "note": "Trazer análises"})["status"], 200)
        self.assertEqual(self.nutri.request(f"{A}/bookings/{mine}/history?source=manual")["status"], 200)
        self.assertEqual(self.nutri.request(f"{A}/bookings/{other}/note", "POST", {"source": "manual", "note": "x"})["status"], 404)
        self.assertEqual(self.nutri.request(f"{A}/bookings/{other}/history?source=manual")["status"], 404)
        self.assertEqual(self.nutri.request(f"{A}/bookings/{mine}", "DELETE", {})["status"], 403)
        self.assertEqual(self.nutri.request(f"{A}/bookings/{mine}", "PUT", {"professional_id": self.pids[1], "date": self.day, "start": "11:00"})["status"], 404)
        for path, method in [("/services", "POST"), ("/professionals", "POST"),
                             ("/rules", "GET"), ("/google/status", "GET"), ("/checkout/status", "GET"),
                             (f"/professionals/{self.pids[0]}", "PUT")]:
            self.assertEqual(self.nutri.request(A + path, method, {})["status"], 403, path)
        # Ligar a marcação à sua cliente (a partir de Consultas).
        link = "/api/v2/admin/consult-clients/link"
        self.assertEqual(self.nutri.request(link, "POST", {"kind": "manual", "booking_id": made["body"]["id"], "client_id": self.clients["Cliente Outra"]})["status"], 404)
        self.assertEqual(self.nutri.request(link, "POST", {"kind": "manual", "booking_id": other, "client_id": self.clients["Cliente Juliana"]})["status"], 404)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/{self.clients['Cliente Juliana']}")["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/{self.clients['Cliente Outra']}")["status"], 404)
        self.assertEqual(self.nutri.request("/api/v2/admin/consult-clients")["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/{self.clients['Cliente Outra']}", "PUT", {})["status"], 404)

    def test_own_availability(self):
        A = self.APPT
        mine, other = self.pids[0], self.pids[1]
        period = {"date": self.day, "start": "18:00", "end": "19:00"}
        self.assertEqual(self.nutri.request(A + "/availability", "POST", {**period, "professional_id": other})["status"], 404)
        made = self.nutri.request(A + "/availability", "POST", {**period, "professional_id": mine})
        self.assertEqual(made["status"], 201, made)
        block = self.nutri.request(A + "/blocks", "POST", {"date": self.day, "start": "20:00", "end": "21:00", "professional_id": mine})
        self.assertEqual(block["status"], 201, block)
        theirs = self.admin.request(A + "/blocks", "POST", {"date": self.day, "start": "20:00", "end": "21:00", "professional_id": other})
        self.assertEqual(theirs["status"], 201, theirs)
        self.assertEqual(self.nutri.request(f"{A}/blocks/{theirs['body']['id']}", "DELETE", {})["status"], 404)
        self.assertEqual(self.nutri.request(f"{A}/blocks/{block['body']['id']}", "DELETE", {})["status"], 200)
        self.assertEqual(self.nutri.request(f"{A}/availability/{made['body']['id']}", "DELETE", {})["status"], 200)
        self.assertEqual(self.nutri.request(A + "/availability/copy", "POST", {"professional_id": other, "source_date": self.day, "target_date": self.day, "days": 1})["status"], 404)
        self.assertEqual(self.nutri.request(f"{A}/schedule?professional_id={other}&from={self.day}&to={self.day}")["status"], 404)
        self.assertEqual(self.nutri.request(f"{A}/schedule?professional_id={mine}&from={self.day}&to={self.day}")["status"], 200)

    def test_own_without_professional_sees_nothing(self):
        self.admin.request(f"/api/v2/admin/team/nutritionists/{self.uid}", "PUT", {"professional_id": None})
        self.assertEqual(self.nutri.request(self.APPT + "/bookings?from=" + self.day + "&to=" + self.day)["status"], 403)

    # Os testes da classe-mãe correm também aqui, com a Agenda aberta.


class StaffAssessmentsTests(StaffConsultationsTests):
    """Parte 2c: Avaliações — «Todas» (todas as pessoas, também jogadores) ou «Só as suas»."""
    B = "/api/v2/body-assessments"

    def setUp(self):
        super().setUp()
        with app.connect() as c:   # um jogador de acompanhamento (sem ligação à nutricionista)
            c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('jog-avaliacao','Jogador Avaliação',1)")
            c.commit()
        self.athlete = "jog-avaliacao"
        self.mine, self.other = "c:" + self.clients["Cliente Juliana"], "c:" + self.clients["Cliente Outra"]

    def new(self, who, person, day):
        return who.request(self.B, "POST", {"person": person, "assessed_on": day, "measures": {"weight_kg": 70}})

    def test_none_is_closed(self):
        self.assertEqual(self.nutri.request(self.B)["status"], 403)
        self.assertEqual(self.nutri.request(self.B + "/people?q=")["status"], 403)

    def test_own_only_her_people(self):
        self.set_access(consultas="own", avaliacoes="own")
        theirs = self.new(self.admin, self.other, "2026-01-02")
        self.assertEqual(theirs["status"], 200, theirs)
        made = self.new(self.nutri, self.mine, "2026-01-03")
        self.assertEqual(made["status"], 200, made)
        self.assertEqual(self.new(self.nutri, self.other, "2026-01-04")["status"], 404)
        listed = self.nutri.request(self.B)["body"]
        self.assertEqual({i["person"] for i in listed["items"]}, {self.mine})
        people = {p["key"] for p in self.nutri.request(self.B + "/people?q=cliente")["body"]["people"]}
        self.assertEqual(people, {self.mine})
        self.assertEqual(self.nutri.request(self.B + "/person?key=" + self.mine)["status"], 200)
        self.assertEqual(self.nutri.request(self.B + "/person?key=" + self.other)["status"], 404)
        tid = theirs["body"]["assessment"]["id"]
        self.assertEqual(self.nutri.request(f"{self.B}/{tid}")["status"], 404)
        self.assertEqual(self.nutri.request(f"{self.B}/{tid}/delete", "POST", {})["status"], 404)
        self.assertEqual(self.nutri.request(f"{self.B}/person/cutoffs?key={self.other}", "PUT", {"reset": True})["status"], 404)
        self.assertEqual(self.nutri.request(self.B + "/preview", "POST", {"person": self.other, "measures": {}})["status"], 404)
        if self.athlete:
            self.assertEqual(self.nutri.request(self.B + "/person?key=a:" + self.athlete)["status"], 404)
        mid = made["body"]["assessment"]
        upd = self.nutri.request(f"{self.B}/{mid['id']}", "PUT", {"version": mid["version"], "measures": {"weight_kg": 71}})
        self.assertEqual(upd["status"], 200, upd)
        self.assertEqual(self.nutri.request(self.B + "/review")["status"], 403)
        self.assertEqual(self.nutri.request(self.B + "/review/apply", "POST", {"confirmation": "APLICAR_RECALCULO"})["status"], 403)

    def test_all_includes_players_without_their_ficha(self):
        self.set_access(consultas="own", avaliacoes="all")
        self.assertEqual(self.new(self.nutri, self.other, "2026-01-05")["status"], 200)
        if self.athlete:
            made = self.new(self.nutri, "a:" + self.athlete, "2026-01-06")
            self.assertEqual(made["status"], 200, made)
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{self.athlete}/photo")["status"] in (200, 404), True)
            # A ficha e o planeamento do jogador continuam fechados.
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{self.athlete}/profile")["status"], 404)
        self.assertEqual(self.nutri.request(self.B + "/review")["status"], 403)


class StaffPlansTests(StaffConsultationsTests):
    """Parte 2d: Planos — «Só os seus» (perfis da sua Equipa e das suas clientes) ou «Todos»."""
    D = "/api/v2/food-plan-drafts"

    def setUp(self):
        super().setUp()
        with app.connect() as c:
            for aid, name in (("perfil-meu", "Perfil Meu"), ("perfil-outro", "Perfil Outro")):
                c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES(?,?,1)", (aid, name))
            c.execute("INSERT INTO v2_client_team(athlete_id,member_id,is_primary,assigned_at,assigned_by) VALUES('perfil-meu',?,1,1,'t')",
                      (self.uid,))
            import food_plan_publications_v2
            food_plan_publications_v2.initialize(c)   # no backoffice real é criado ao arrancar
            c.commit()

    def save(self, who, athlete, ident=None):
        body = {"name": "x", "plan_type": "Plano geral", "athlete_id": athlete, "meals": []}
        if ident:
            body["id"] = ident
        return who.request(self.D, "POST", body)

    def test_none_is_closed(self):
        for path in (self.D, "/api/v2/food-library", "/api/v2/recipes"):
            self.assertEqual(self.nutri.request(path)["status"], 403, path)
        # A lista de perfis abre com Clientes (Consultas), só com as suas pessoas.
        roster = {a["id"] for a in self.nutri.request("/api/v2/athletes")["body"]["athletes"]}
        self.assertNotIn("perfil-outro", roster)

    def test_own_only_her_profiles(self):
        self.set_access(consultas="own", planos="own")
        theirs = self.save(self.admin, "perfil-outro")
        self.assertEqual(theirs["status"], 200, theirs)
        mine = self.save(self.nutri, "perfil-meu")
        self.assertEqual(mine["status"], 200, mine)
        self.assertEqual(self.save(self.nutri, "perfil-outro")["status"], 404)
        # Não pode «apanhar» um plano de outra pessoa mudando o perfil no pedido.
        self.assertEqual(self.save(self.nutri, "perfil-meu", theirs["body"]["id"])["status"], 404)
        listed = self.nutri.request(self.D)["body"]["drafts"]
        self.assertEqual({d["athlete_id"] for d in listed}, {"perfil-meu"})
        roster = {a["id"] for a in self.nutri.request("/api/v2/athletes")["body"]["athletes"]}
        self.assertIn("perfil-meu", roster)
        self.assertNotIn("perfil-outro", roster)
        tid = theirs["body"]["id"]
        for path, method in ((f"{self.D}/{tid}", "GET"), (f"{self.D}/{tid}", "DELETE"), (f"{self.D}/{tid}/pdf", "GET"),
                             (f"{self.D}/{tid}/publish", "POST")):
            self.assertEqual(self.nutri.request(path, method, {} if method != "GET" else None)["status"], 404, path)
        self.assertEqual(self.nutri.request(f"{self.D}/{mine['body']['id']}")["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/perfil-outro/reference-weights?start=2026-01-01&end=2026-01-01")["status"], 404)
        self.assertEqual(self.nutri.request("/api/v2/food-library")["status"], 200)
        self.assertNotEqual(self.nutri.request("/api/v2/food-library", "POST", {})["status"], 403)   # biblioteca partilhada
        self.assertEqual(self.nutri.request("/api/v2/recipes")["status"], 200)
        self.assertEqual(self.nutri.request(self.D + "/post-training-transfer", "POST", {})["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/athletes", "POST", {})["status"], 403)
        self.assertEqual(self.nutri.request(f"{self.D}/{mine['body']['id']}", "DELETE", {})["status"], 200)

    def test_all_sees_every_plan(self):
        self.set_access(consultas="own", planos="all")
        self.assertEqual(self.save(self.admin, "perfil-outro")["status"], 200)
        self.assertEqual(self.save(self.nutri, "perfil-outro")["status"], 200)
        listed = {d["athlete_id"] for d in self.nutri.request(self.D)["body"]["drafts"]}
        self.assertEqual(listed, {"perfil-outro"})
        self.assertEqual(self.nutri.request(self.D + "/post-training-transfer", "POST", {})["status"], 403)


class StaffClientsTests(StaffConsultationsTests):
    """Parte 2f: Clientes e ficha — só as suas pessoas; Equipa bloqueada; app conforme acesso."""

    def setUp(self):
        super().setUp()
        import consult_app_link_v2
        with app.connect() as c:
            for name in ("Cliente Juliana", "Cliente Outra"):
                c.execute("UPDATE consult_clients SET status='confirmed' WHERE id=?", (self.clients[name],))
                consult_app_link_v2.ensure_profile(c, self.clients[name], "t")
            c.commit()
            self.aid = {n: c.execute("SELECT athlete_id FROM consult_clients WHERE id=?", (self.clients[n],)).fetchone()["athlete_id"]
                        for n in ("Cliente Juliana", "Cliente Outra")}

    def test_clients_list_and_ficha(self):
        mine, other = self.aid["Cliente Juliana"], self.aid["Cliente Outra"]
        self.assertTrue(mine and other)
        overview = self.nutri.request("/api/v2/admin/players-overview?scope=all")
        self.assertEqual(overview["status"], 200, overview)
        self.assertEqual({p["id"] for p in overview["body"]["players"]}, {mine})
        self.assertEqual(self.nutri.request("/api/v2/admin/chefs")["body"]["chefs"], [])
        for part in ("profile", "care-team", "access", "microcycles"):
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/{part}")["status"], 200, part)
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{other}/{part}")["status"], 404, part)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/care-team", "PUT", {})["status"], 403)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/archive", "POST", {"confirmation": "ARQUIVAR"})["status"], 403)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/profile", "PUT", {"service_mode": "acompanhamento"})["status"], 403)
        # Acesso à app: só com a zona «Acesso à app».
        creds = {"username": "clientejuliana", "password": "pass-secure-1234"}
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/access", "POST", creds)["status"], 403)
        self.set_access(consultas="own", app="own")
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{other}/access", "POST", creds)["status"], 404)
        made = self.nutri.request(f"/api/v2/athletes/{mine}/access", "POST", creds)
        self.assertEqual(made["status"], 201, made)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/access", "PUT", {"active": False})["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/access", "PUT", {"active": True})["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/password-reset", "POST", {"password": "outra-pass-segura-1"})["status"], 200)
        # «Entrar na app» (só leitura) da sua cliente.
        uid = made["body"]["access"]["id"]
        self.assertEqual(self.nutri.request("/api/admin/player-preview", "POST", {"user_id": uid})["status"], 200)
        # Gestão do perfil continua com os administradores.
        cid = self.clients["Cliente Juliana"]
        for path in (f"/api/v2/admin/consult-clients/{cid}/archive", f"/api/v2/admin/consult-clients/{cid}/merge",
                     f"/api/v2/admin/consult-clients/{cid}/app-link", "/api/v2/admin/consult-clients/unassigned"):
            self.assertEqual(self.nutri.request(path, "POST" if "unassigned" not in path else "GET", {} if "unassigned" not in path else None)["status"], 403, path)
        row = self.nutri.request(f"/api/v2/admin/consult-clients/{cid}")["body"]
        version = row.get("version") or row.get("client", {}).get("version")
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/{cid}", "PUT",
                                            {"version": version, "active_professional_id": self.pids[1]})["status"], 403)

    def test_create_client_is_hers(self):
        new = {"name": "Nova Juliana", "email": "nova.j@example.pt"}
        self.assertEqual(self.nutri.request("/api/v2/admin/consult-clients", "POST", new)["status"], 403)
        self.set_access(consultas="own", criar="consulta")
        made = self.nutri.request("/api/v2/admin/consult-clients", "POST", {**new, "active_professional_id": self.pids[1]})
        self.assertEqual(made["status"], 201, made)
        with app.connect() as c:
            row = c.execute("SELECT active_professional_id FROM consult_clients WHERE id=?", (made["body"]["id"],)).fetchone()
        self.assertEqual(row["active_professional_id"], self.pids[0])
        names = [x["name"] for x in self.nutri.request("/api/v2/admin/consult-clients")["body"]["clients"]]
        self.assertIn("Nova Juliana", names)
        self.assertIn(made["body"]["athlete_id"],
                      {p["id"] for p in self.nutri.request("/api/v2/admin/players-overview")["body"]["players"]})


class StaffPlanningTests(unittest.TestCase):
    """Parte 2g: Planeamento (acompanhamentos, formulários, mensagens) dos jogadores atribuídos."""

    def setUp(self):
        import os
        from unittest.mock import patch
        import chat_messaging_v2 as chat
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        with app.connect() as c:
            chat.initialize(c)
        self.aids = []
        for name, user in (("Jogador Meu", "jogadormeu"), ("Jogador Outro", "jogadoroutro")):
            r = self.admin.request("/api/v2/athletes", "POST", {"name": name, "username": user,
                                   "password": "athlete-password-123", "sex": "M", "weight_kg": 72})
            self.assertEqual(r["status"], 201, r)
            self.aids.append(r["body"]["athlete"]["id"])
        made = self.admin.request("/api/v2/admin/team/nutritionists", "POST", {
            "name": "Beatriz Gandra", "email": "beatriz@example.pt", "access": {"planeamento": "own", "acompanhamentos": "own"}})["body"]
        self.uid = made["id"]
        self.nutri = Client()
        self.nutri.activate(made["activation_url"])
        with app.connect() as c:
            c.execute("INSERT INTO v2_client_team(athlete_id,member_id,is_primary,assigned_at,assigned_by) VALUES(?,?,1,1,'t')",
                      (self.aids[0], self.uid))
            c.commit()
        self.cids = []
        for i, aid in enumerate(self.aids):
            chef = self.admin.request("/api/v2/admin/chefs", "POST", {"name": f"Chef {i}", "username": f"chefplan{'ab'[i]}x",
                                      "password": "chef-password-123", "athlete_id": aid, "language": "pt"})
            self.assertEqual(chef["status"], 201, chef)
            with app.connect() as c:
                cid = chat.get_or_create_chef_conversation(c, chef["body"]["chef"]["id"])
                chat.send_message(c, cid, chef["body"]["chef"]["id"], "Olá", f"k{i}")
                c.commit()
            self.cids.append(cid)
        self.env = patch.dict(os.environ, {"MILE_CHAT_API_ENABLED": "1"})
        self.env.start()
        self.addCleanup(self.env.stop)

    def set_access(self, **access):
        self.assertEqual(self.admin.request(f"/api/v2/admin/team/nutritionists/{self.uid}", "PUT", {"access": access})["status"], 200)

    def test_only_assigned_players(self):
        mine, other = self.aids
        for part in ("microcycles", "monitoring", "supplements"):
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/{part}")["status"], 200, part)
            self.assertEqual(self.nutri.request(f"/api/v2/athletes/{other}/{part}")["status"], 404, part)
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/archive", "POST", {"confirmation": "ARQUIVAR"})["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/food-library")["status"], 200)
        self.assertEqual(self.nutri.request("/api/v2/supplement-library")["status"], 200)
        self.assertNotEqual(self.nutri.request("/api/v2/supplement-library", "POST", {})["status"], 403)   # biblioteca partilhada
        self.assertEqual(self.nutri.request("/api/v2/supplement-library/x", "DELETE", {})["status"], 403)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/chef-activity?athlete_id={mine}")["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/chef-activity?athlete_id={other}")["status"], 404)
        self.assertEqual(self.nutri.request("/api/v2/admin/chef-activity?pending=1")["status"], 403)
        roster = {a["id"] for a in self.nutri.request("/api/v2/athletes")["body"]["athletes"]}
        self.assertEqual(roster, {mine})
        self.set_access(planeamento="none", acompanhamentos="own")
        self.assertEqual(self.nutri.request(f"/api/v2/athletes/{mine}/monitoring")["status"], 403)

    def test_messages_only_her_players(self):
        mine_c, other_c = self.cids
        self.assertEqual(self.nutri.request("/api/v2/admin/chat")["status"], 403)
        self.set_access(planeamento="own", acompanhamentos="own", mensagens="own")
        inbox = self.nutri.request("/api/v2/admin/chat")
        self.assertEqual(inbox["status"], 200, inbox)
        self.assertEqual([x["id"] for x in inbox["body"]["assigned"]], [mine_c])
        self.assertEqual(self.nutri.request("/api/v2/admin/chat/open", "POST", {"conversation_id": other_c})["status"], 404)
        self.assertEqual(self.nutri.request("/api/v2/admin/chat/open", "POST", {"conversation_id": mine_c})["status"], 200)
        msgs = self.nutri.request("/api/v2/admin/chat/messages?conversation_id=" + mine_c)
        self.assertEqual(msgs["status"], 200, msgs)
        self.assertEqual(msgs["body"]["messages"][0]["body"], "Olá")
        self.assertEqual(self.nutri.request("/api/v2/admin/chat/messages?conversation_id=" + other_c)["status"], 404)
        sent = self.nutri.request("/api/v2/admin/chat/messages", "POST", {"conversation_id": mine_c, "body": "Combinado", "client_key": "b1"})
        self.assertEqual(sent["status"], 201, sent)
        self.assertEqual(self.nutri.request("/api/v2/admin/chat/assign", "POST", {"conversation_id": other_c, "staff_id": self.uid})["status"], 403)
        # Deixa de estar atribuída: deixa de ver.
        with app.connect() as c:
            c.execute("DELETE FROM v2_client_team WHERE member_id=?", (self.uid,))
            c.commit()
        self.assertEqual(self.nutri.request("/api/v2/admin/chat/messages?conversation_id=" + mine_c)["status"], 404)


class StaffLibraryTests(StaffPlanningTests):
    """Bibliotecas partilhadas: as nutricionistas adicionam e editam; eliminar e lotes só administradores."""

    def test_library_add_edit(self):
        foods = self.nutri.request("/api/v2/food-library")
        self.assertEqual(foods["status"], 200)
        self.assertNotEqual(self.nutri.request("/api/v2/food-library", "POST", {})["status"], 403)
        self.assertNotEqual(self.nutri.request("/api/v2/supplement-library", "POST", {})["status"], 403)
        self.assertNotEqual(self.nutri.request("/api/v2/recipes", "POST", {})["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/supplement-library/x", "DELETE", {})["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/food-library/import", "POST", {})["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/dishes/import", "POST", {})["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/supplement-library/transfer")["status"], 403)
        self.set_access(planeamento="none", planos="none", acompanhamentos="own")
        self.assertEqual(self.nutri.request("/api/v2/food-library")["status"], 403)
        self.assertEqual(self.nutri.request("/api/v2/food-library", "POST", {})["status"], 403)


class StaffHomeTests(StaffPlanningTests):
    """Parte 2h: Início — só as suas pessoas; reuniões da equipa visíveis, só leitura."""

    def test_home(self):
        from datetime import date
        today = date.today().isoformat()
        monday = date.fromordinal(date.today().toordinal() - date.today().weekday()).isoformat()
        dash = self.nutri.request(f"/api/v2/admin/dashboard?week={monday}")
        self.assertEqual(dash["status"], 200, dash)
        self.assertEqual({p["id"] for p in dash["body"]["players"]} - {self.aids[0]}, set())
        self.assertEqual(self.nutri.request(f"/api/v2/admin/dashboard/activity?date={today}")["status"], 200)
        made = self.admin.request("/api/v2/admin/work/events", "POST", {"date": today, "start": "10:00", "end": "11:00",
                                  "title": "Reunião de equipa", "kind": "meeting"})
        self.assertEqual(made["status"], 201, made)
        events = self.nutri.request(f"/api/v2/admin/work/events?from={today}&to={today}")
        self.assertEqual(events["status"], 200, events)
        self.assertIn("Reunião de equipa", [e["title"] for e in events["body"]["events"]])
        # Reunião de outra pessoa: só leitura.
        eid = made["body"]["event"]["id"]
        self.assertEqual(self.nutri.request(f"/api/v2/admin/work/events/{eid}", "PUT", {"version": 1, "title": "x"})["status"], 403)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/work/events/{eid}", "DELETE", {"version": 1})["status"], 403)
        # Os seus eventos e as suas tarefas.
        own = self.nutri.request("/api/v2/admin/work/events", "POST", {"date": today, "start": "12:00", "end": "13:00",
                                 "title": "Estudo de casos", "kind": "meeting", "responsible_id": "outra-pessoa"})
        self.assertEqual(own["status"], 201, own)
        self.assertEqual(own["body"]["event"]["responsible_id"], self.uid)
        ev = own["body"]["event"]
        self.assertEqual(self.nutri.request(f"/api/v2/admin/work/events/{ev['id']}", "PUT",
                         {"version": ev["version"], "date": today, "start": "12:00", "end": "13:30", "title": "Estudo", "kind": "meeting"})["status"], 200)
        admin_task = self.admin.request("/api/v2/admin/work/tasks", "POST", {"title": "Tarefa da Raquel"})
        self.assertEqual(admin_task["status"], 201, admin_task)
        task = self.nutri.request("/api/v2/admin/work/tasks", "POST", {"title": "Ligar à cliente"})
        self.assertEqual(task["status"], 201, task)
        titles = [t["title"] for t in self.nutri.request("/api/v2/admin/work/tasks")["body"]["tasks"]]
        self.assertEqual(titles, ["Ligar à cliente"])
        self.assertEqual(self.nutri.request(f"/api/v2/admin/work/tasks/{admin_task['body']['task']['id']}", "PUT", {"version": 1, "title": "x"})["status"], 404)
        t = task["body"]["task"]
        self.assertEqual(self.nutri.request(f"/api/v2/admin/work/tasks/{t['id']}", "PUT", {"version": t["version"], "title": "Ligar", "status": "done"})["status"], 200)
        self.assertEqual(self.nutri.request(f"/api/v2/admin/consult-clients/birthdays?date={today}")["status"], 200)
