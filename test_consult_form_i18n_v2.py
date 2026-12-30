"""Formulário em PT/EN/ES (29/12/2026)."""
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import consult_form_i18n_v2 as i18n
import consult_forms_v2 as forms
import test_app as fixtures
import test_consult_forms_v2 as forms_test


class TranslationTests(unittest.TestCase):
    SAME = {"es": {"Alergias", "Alimentos preferidos", "Ciclo menstrual", "Sexo"}, "en": set()}

    def test_every_question_and_option_has_en_and_es(self):
        for lang in ("en", "es"):
            translated = i18n.steps(forms.STEPS, lang)
            self.assertEqual([f["id"] for s in translated for f in s["fields"]],
                             [f["id"] for s in forms.STEPS for f in s["fields"]])
            for step, original in zip(translated, forms.STEPS):
                for f, o in zip(step["fields"], original["fields"]):
                    self.assertEqual([k for k, _ in f.get("options", [])], [k for k, _ in o.get("options", [])])
            labels = {f["label"] for s in forms.STEPS for f in s["fields"]}
            missing = sorted(labels - set(i18n.TEXT[lang]) - self.SAME[lang])
            self.assertEqual(missing, [], lang)

    def test_portuguese_is_untouched(self):
        self.assertIs(i18n.steps(forms.STEPS, "pt"), forms.STEPS)


class LanguageSavedTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict("os.environ", forms_test.CONFIG)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        created = self.admin.request("/api/v2/athletes", "POST", {
            "name": "Ana Lima", "username": "analimalang", "password": "password-secure-123", "sex": "F", "weight_kg": 60})
        self.aid = created["body"]["athlete"]["id"]
        self.public = fixtures.Client()

    def call(self, sub, token, method="GET", body=None):
        return self.public.request(forms_test.PROXY + sub + "?" + forms_test.ConsultFormsTests.signed(self, t=token),
                                   method, body, csrf=False)

    def test_language_is_kept_with_the_link(self):
        link = self.admin.request("/api/v2/athletes/" + self.aid + "/ficha/form", "POST", {})["body"]["form"]["link"]
        token = parse_qs(urlparse(link).query)["t"][0]
        view = self.call("/dados", token)["body"]
        self.assertEqual(view["lang"], "pt")
        self.assertEqual(view["sex"], "F")
        self.assertEqual(self.call("/guardar", token, "POST", {"answers": {}, "step": 0, "lang": "es"})["status"], 200)
        view = self.call("/dados", token)["body"]
        self.assertEqual(view["lang"], "es")
        self.assertEqual(view["steps"][0]["fields"][0]["label"], "Fecha de nacimiento")
        self.call("/guardar", token, "POST", {"answers": {}, "step": 0, "lang": "xx"})
        self.assertEqual(self.call("/dados", token)["body"]["lang"], "es")
        ficha = self.admin.request("/api/v2/athletes/" + self.aid + "/ficha")["body"]
        self.assertEqual(ficha["form"]["lang"], "es")

    def test_followup_form_does_not_ask_who_it_is_for(self):
        link = self.admin.request("/api/v2/athletes/" + self.aid + "/ficha/form", "POST", {})["body"]["form"]["link"]
        token = parse_qs(urlparse(link).query)["t"][0]
        view = self.call("/dados", token)["body"]
        ids = [f["id"] for f in view["steps"][0]["fields"]]
        self.assertNotIn("for_whom", ids)
        self.assertNotIn("attendee_name", ids)
        self.assertNotIn("relation", ids)
        self.assertNotIn("full_name", ids)
        self.assertNotIn("occupation", ids)
        self.assertEqual(ids[:3], ["birth_date", "sex", "city"])
        self.assertEqual(view["answers"], {})
        # Abrir e carregar em Começar (guarda sem respostas) não esconde as boas-vindas na próxima visita.
        self.call("/guardar", token, "POST", {"answers": {}, "step": 1})
        self.assertEqual(self.call("/dados", token)["body"]["answers"], {})
        answers = {k: v for k, v in forms_test.ANSWERS.items() if k not in ("for_whom", "full_name")}
        sent = self.call("/enviar", token, "POST", {"answers": answers, "step": 0})
        self.assertEqual(sent["status"], 200, sent)
        ficha = self.admin.request("/api/v2/athletes/" + self.aid + "/ficha")["body"]
        self.assertEqual(ficha["form"]["answers"]["for_whom"], "self")
        self.assertEqual(ficha["form"]["status"], "submitted")


if __name__ == "__main__":
    unittest.main()
