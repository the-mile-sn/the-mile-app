"""Ficha do acompanhamento (29/12/2026): mesma anamnese das Consultas, notas nutricionais e avaliações."""
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import test_app as fixtures
import test_consult_forms_v2 as forms_test


class AthleteFichaTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict("os.environ", forms_test.CONFIG)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        created = self.admin.request("/api/v2/athletes", "POST", {
            "name": "Rui Guarda", "username": "ruiguardaficha", "password": "password-secure-123",
            "sex": "M", "weight_kg": 72})
        self.assertEqual(created["status"], 201, created)
        self.aid = created["body"]["athlete"]["id"]
        self.base = "/api/v2/athletes/" + self.aid + "/ficha"
        self.public = fixtures.Client()

    def signed(self, **extra):
        return forms_test.ConsultFormsTests.signed(self, **extra)

    def test_view_starts_empty(self):
        r = self.admin.request(self.base)
        self.assertEqual(r["status"], 200, r)
        body = r["body"]
        self.assertEqual(body["profile"]["name"], "Rui Guarda")
        self.assertIsNone(body["form"])
        self.assertIsNone(body["consult_client_id"])
        self.assertEqual(body["notes"], [])
        self.assertEqual(self.admin.request("/api/v2/athletes/nope/ficha")["status"], 404)

    def test_form_link_for_athlete_uses_the_same_public_form(self):
        r = self.admin.request(self.base + "/form", "POST", {})
        self.assertEqual(r["status"], 200, r)
        link = r["body"]["form"]["link"]
        self.assertEqual(self.admin.request(self.base + "/form", "POST", {})["body"]["form"]["link"], link)
        token = parse_qs(urlparse(link).query)["t"][0]
        view = self.public.request(forms_test.PROXY + "/dados?" + self.signed(t=token), csrf=False)
        self.assertEqual(view["status"], 200, view)
        self.assertEqual(view["body"]["first_name"], "Rui")
        self.assertEqual(view["body"]["kind"], "acompanhamento")
        self.assertIsNone(view["body"]["booking"])
        saved = self.public.request(forms_test.PROXY + "/guardar?" + self.signed(t=token), "POST",
                                    {"answers": {"allergies": "Amendoim"}, "step": 1}, csrf=False)
        self.assertEqual(saved["status"], 200, saved)
        ficha = self.admin.request(self.base)["body"]
        self.assertTrue(ficha["form"]["has_answers"])
        self.assertIn("Amendoim", str(ficha["form"]["care"]))

    def test_notes_add_edit_delete(self):
        added = self.admin.request(self.base + "/notes", "POST", {"body": "Mais hidratos no dia de jogo."})
        self.assertEqual(added["status"], 200, added)
        note = added["body"]["notes"][0]
        self.assertEqual(note["body"], "Mais hidratos no dia de jogo.")
        self.assertEqual(self.admin.request(self.base + "/notes", "POST", {"body": "  "})["status"], 400)
        edited = self.admin.request(self.base + "/notes/" + note["id"], "PUT", {"body": "Editada"})
        self.assertEqual(edited["body"]["notes"][0]["body"], "Editada")
        self.assertEqual(self.admin.request(self.base + "/notes/missing", "PUT", {"body": "x"})["status"], 404)
        gone = self.admin.request(self.base + "/notes/" + note["id"], "DELETE")
        self.assertEqual(gone["body"]["notes"], [])

    def test_form_moves_to_consult_profile_when_client_becomes_consulta(self):
        import app
        link = self.admin.request(self.base + "/form", "POST", {})["body"]["form"]["link"]
        with app.connect() as c:
            import consult_app_link_v2
            client_id = consult_app_link_v2.ensure_for_athlete(c, self.aid, "test")
            row = c.execute("SELECT client_id FROM consult_forms WHERE token=?",
                            (parse_qs(urlparse(link).query)["t"][0],)).fetchone()
        self.assertEqual(row["client_id"], client_id)
        ficha = self.admin.request(self.base)["body"]
        self.assertEqual(ficha["consult_client_id"], client_id)
        self.assertEqual(ficha["form"]["link"], link)


if __name__ == "__main__":
    unittest.main()
