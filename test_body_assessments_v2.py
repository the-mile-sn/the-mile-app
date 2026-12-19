"""Avaliações: tabela comum, cálculos sempre automáticos e transição da tabela antiga."""
import json
import unittest

import app
import body_assessments_v2 as ba
import monitoring_v2
import test_app as fixtures

FULL = {"weight_kg": 72.4, "height_cm": 178, "subscapular": 9, "triceps": 7, "biceps": 3.5,
        "suprailiac": 8, "supraspinal": 6, "abdominal": 10, "thigh": 9, "calf": 5,
        "arm_relaxed": 31, "thigh_mid": 56, "calf_girth": 38, "thigh_mid_left": 55}
LEGACY = {"weight": 72.4, "height": 1.78, "back": 9, "triceps": 7, "biceps": 3.5, "suprailiac": 8,
          "supraspinal": 6, "abdominal_skin": 10, "thigh_skin": 9, "calf_skin": 5,
          "arm_right_relaxed": 31, "thigh_right": 56, "calf_right": 38,
          "sum_8": 57.5, "body_fat": 11.9, "muscle_index": 12.0, "arm_muscle": 28.8}


class BodyAssessmentsTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        created = self.admin.request("/api/v2/athletes", "POST", {
            "name": "Rui Guarda", "username": "ruiguarda", "password": "password-secure-123",
            "sex": "M", "weight_kg": 72})
        self.assertEqual(created["status"], 201, created)
        self.aid = created["body"]["athlete"]["id"]
        saved = self.admin.request("/api/v2/athletes/" + self.aid + "/profile", "PUT", {
            "name": "Rui Guarda", "weight_kg": 72, "height_cm": 178, "profile_notes": "", "sex": "M",
            "field_position": "GR", "birth_date": "2000-03-01", "ethnicity": "african"})
        self.assertEqual(saved["status"], 200, saved)
        self.key = "a:" + self.aid

    def req(self, suffix="", method="GET", payload=None):
        return self.admin.request("/api/v2/body-assessments" + suffix, method, payload)

    def legacy_rows(self):
        with app.connect() as c:
            return {r["assessed_on"]: json.loads(r["measurements"]) for r in c.execute(
                "SELECT assessed_on,measurements FROM v2_body_assessments WHERE athlete_id=?", (self.aid,)).fetchall()}

    def seed_legacy(self):
        """Avaliação antiga (com resultados escritos à mão) copiada no arranque."""
        with app.connect() as c:
            c.execute("""INSERT INTO v2_body_assessments(id,athlete_id,assessed_on,measurements,averages,
                formula_note,status,created_at) VALUES('old1',?,?,?,'{}','* Média de 4','published',1)""",
                      (self.aid, "2026-01-10", json.dumps(LEGACY)))
            c.execute("DELETE FROM body_assessment_state WHERE key=?", (ba.STATE_COPIED,))
            ba.initialize(c)
            ba.initialize(c)  # repetível

    def test_profile_ethnicity_and_locked_equations(self):
        view = self.req("/person?key=" + self.key)
        self.assertEqual(view["status"], 200, view)
        person = view["body"]["person"]
        self.assertEqual((person["sex"], person["ethnicity"], person["default_equation"]), ("M", "african", "media4"))
        # Guarda-redes: +5 mm em cada ponto de corte.
        self.assertEqual(person["cutoffs"], {"dark_max": 50, "yellow_min": 60, "red_min": 65})
        eqs = {e["key"]: e for e in view["body"]["equations"]}
        self.assertTrue(eqs["media4"]["available"])
        self.assertEqual(eqs["slaughter"]["reason"], "dos 8 aos 18 anos")
        self.assertEqual(eqs["brook"]["reason"], "até aos 11 anos")
        self.assertEqual(self.admin.request("/api/v2/athletes/" + self.aid + "/profile")["body"]["details"]["ethnicity"],
                         "african")

    def test_legacy_copy_review_and_apply(self):
        self.seed_legacy()
        listing = self.req("?q=rui")["body"]
        self.assertEqual(listing["total"], 1)
        item = listing["items"][0]
        self.assertEqual((item["kind"], item["source"], item["incomplete"]), ("athlete", "legacy", False))
        record = self.req("/" + item["id"])["body"]["assessment"]
        self.assertEqual(record["measures"]["height_cm"], 178)  # m → cm
        self.assertNotIn("body_fat", record["measures"])  # só medições diretas
        self.assertEqual(record["equation"], "media4")
        self.assertIsNotNone(record["results"]["fat_pct"])
        review = self.req("/review")["body"]
        self.assertTrue(review["pending"])
        self.assertEqual(review["changes"][0]["name"], "Rui Guarda")
        self.assertIn("body_fat", [d["key"] for d in review["changes"][0]["diffs"]])
        # Antes de aplicar, a app continua a ver os valores antigos.
        self.assertEqual(self.legacy_rows()["2026-01-10"]["body_fat"], 11.9)
        self.assertEqual(self.req("/review/apply", "POST", {})["status"], 400)
        applied = self.req("/review/apply", "POST", {"confirmation": "APLICAR_RECALCULO"})
        self.assertEqual(applied["status"], 200, applied)
        self.assertFalse(applied["body"]["pending"])
        row = self.legacy_rows()["2026-01-10"]
        self.assertEqual(row["body_fat"], record["results"]["fat_pct"])
        self.assertEqual(row["height"], 1.78)
        self.assertEqual(row["sum_8"], 57.5)

    def test_apply_recalc_is_not_a_notification_update(self):
        from unittest import mock
        import notification_capture_v2
        self.seed_legacy()
        with mock.patch.object(notification_capture_v2, "after") as after:
            applied = self.req("/review/apply", "POST", {"confirmation": "APLICAR_RECALCULO"})
        self.assertEqual(applied["status"], 200, applied)
        self.assertNotEqual(self.legacy_rows()["2026-01-10"]["body_fat"], 11.9)  # a app vê o recálculo
        after.assert_not_called()
        # Uma edição normal continua a contar como atualização.
        item = self.req("?q=rui")["body"]["items"][0]
        record = self.req("/" + item["id"])["body"]["assessment"]
        with mock.patch.object(notification_capture_v2, "after") as after:
            edited = self.req("/" + item["id"], "PUT", {"version": record["version"], "status": "draft"})
        self.assertEqual(edited["status"], 200, edited)
        after.assert_called()

    def test_person_view_growth_only_for_minors(self):
        made = self.req("", "POST", {"person": self.key, "assessed_on": "2026-11-20", "measures": FULL})
        self.assertEqual(made["status"], 200, made)
        view = self.req("/person?key=" + self.key)["body"]
        self.assertIsNone(view["growth"])  # adulto (nascido em 2000)
        with app.connect() as c:
            c.execute("UPDATE users SET birth_date='2012-05-01' WHERE id=(SELECT user_id FROM v2_player_links WHERE athlete_id=?)", (self.aid,))
            c.commit()
        growth = self.req("/person?key=" + self.key)["body"]["growth"]
        self.assertIsNotNone(growth)
        point = growth["points"][0]
        self.assertEqual(point["id"], made["body"]["assessment"]["id"])
        self.assertIsNotNone(point["bmi"]["percentile"])
        self.assertIsNone(point["wfa"])  # 14 anos: peso para a idade bloqueado
        self.assertFalse(growth["indicators"]["wfa"]["available"])

    def test_skinfold_colors_default_and_toggle(self):
        person = self.req("/person?key=" + self.key)["body"]["person"]
        self.assertTrue(person["skinfold_colors"])  # jogador: cores ligadas por defeito
        made = self.admin.request("/api/v2/admin/consult-clients", "POST", {"name": "Cliente Normal", "sex": "F"})
        self.assertEqual(made["status"], 201, made)
        ckey = "c:" + made["body"]["id"]
        client = self.req("/person?key=" + ckey)["body"]["person"]
        self.assertFalse(client["skinfold_colors"])  # cliente de consulta: desligadas
        on = self.req("/person/cutoffs?key=" + ckey, "PUT", {"colors": True})
        self.assertEqual(on["status"], 200, on)
        self.assertTrue(on["body"]["person"]["skinfold_colors"])
        self.assertTrue(on["body"]["person"]["skinfold_colors_custom"])
        back = self.req("/person/cutoffs?key=" + ckey, "PUT", {"colors": None})
        self.assertFalse(back["body"]["person"]["skinfold_colors"])
        self.assertEqual(self.req("/person/cutoffs?key=" + ckey, "PUT", {"colors": "sim"})["status"], 400)
        off = self.req("/person/cutoffs?key=" + self.key, "PUT", {"colors": False})
        self.assertFalse(off["body"]["person"]["skinfold_colors"])

    def test_rejects_year_typos(self):
        bad = self.req("", "POST", {"person": self.key, "assessed_on": "0004-05-01", "measures": FULL})
        self.assertEqual((bad["status"], bad["body"]["error"]), (400, "invalid_date"))

    def test_create_publish_rules_projection_and_reference_weight(self):
        missing = dict(FULL); missing.pop("calf")
        bad = self.req("", "POST", {"person": self.key, "assessed_on": "2026-11-20", "measures": missing,
                                    "status": "published"})
        self.assertEqual((bad["status"], bad["body"]["error"]), (400, "skinfolds_required"))
        draft = self.req("", "POST", {"person": self.key, "assessed_on": "2026-11-20", "measures": missing})
        self.assertEqual(draft["status"], 200, draft)
        a = draft["body"]["assessment"]
        self.assertEqual(a["results"]["missing_skinfolds"], ["calf"])
        dup = self.req("", "POST", {"person": self.key, "assessed_on": "2026-11-20", "measures": FULL})
        self.assertEqual(dup["status"], 409)
        published = self.req("/" + a["id"], "PUT", {"version": a["version"], "measures": FULL, "status": "published"})
        self.assertEqual(published["status"], 200, published)
        r = published["body"]["assessment"]["results"]
        self.assertIsNotNone(r["thigh_diff_pct"])
        row = self.legacy_rows()["2026-11-20"]
        self.assertEqual((row["body_fat"], row["back"], row["muscle_index"]), (r["fat_pct"], 9, r["smi"]))
        self.assertEqual(row["sum_perimeters"], r["girth_sum"])
        with app.connect() as c:
            legacy = c.execute("SELECT status,formula_note,averages FROM v2_body_assessments WHERE id=?",
                               (a["id"],)).fetchone()
            self.assertEqual((legacy["status"], legacy["formula_note"]), ("published", "* Média de 4"))
            self.assertEqual(json.loads(legacy["averages"])["avg_weight"], 72.4)
            ref = monitoring_v2.reference_weight(c, self.aid, "2026-11-25")
            self.assertEqual((ref["source"], ref["weight_kg"]), ("assessment", 72.4))
        stale = self.req("/" + a["id"], "PUT", {"version": a["version"], "measures": FULL})
        self.assertEqual(stale["status"], 409)
        gone = self.req("/" + a["id"] + "/delete", "POST", {})
        self.assertEqual(gone["status"], 200)
        self.assertNotIn("2026-11-20", self.legacy_rows())

    def test_female_player_defaults_to_evans(self):
        created = self.admin.request("/api/v2/athletes", "POST", {
            "name": "Ana Lateral", "username": "analateral", "password": "password-secure-123", "sex": "F", "weight_kg": 60})
        key = "a:" + created["body"]["athlete"]["id"]
        self.assertEqual(self.req("/person?key=" + key)["body"]["person"]["default_equation"], "evans")

    def test_preview_does_not_save(self):
        r = self.req("/preview", "POST", {"person": self.key, "assessed_on": "2026-11-01", "measures": FULL})
        self.assertEqual(r["status"], 200, r)
        self.assertEqual(r["body"]["assessment"]["age"], 26)
        self.assertIsNotNone(r["body"]["assessment"]["results"]["muscle_kg"])
        self.assertEqual(self.req()["body"]["total"], 0)

    def test_custom_cutoffs_and_reset(self):
        bad = self.req("/person/cutoffs?key=" + self.key, "PUT",
                       {"cutoffs": {"dark_max": 60, "yellow_min": 55, "red_min": 70}})
        self.assertEqual(bad["status"], 400)
        ok = self.req("/person/cutoffs?key=" + self.key, "PUT",
                      {"cutoffs": {"dark_max": 48, "yellow_min": 58, "red_min": 66}})
        self.assertEqual(ok["status"], 200, ok)
        self.assertTrue(ok["body"]["person"]["cutoffs_custom"])
        self.assertEqual(ok["body"]["person"]["cutoffs"]["yellow_min"], 58)
        reset = self.req("/person/cutoffs?key=" + self.key, "PUT", {"reset": True})
        self.assertEqual(reset["body"]["person"]["cutoffs"], {"dark_max": 50, "yellow_min": 60, "red_min": 65})

    def test_search_and_linking_consult_profile(self):
        self.req("", "POST", {"person": self.key, "assessed_on": "2026-10-01", "measures": {"weight_kg": 71}})
        cc = self.admin.request("/api/v2/admin/consult-clients", "POST", {
            "name": "Rui Guarda Consulta", "sex": "M", "birth_date": "2000-03-01", "height_cm": 178})
        self.assertIn(cc["status"], (200, 201), cc)
        cid = cc["body"].get("id") or cc["body"]["client"]["id"]
        made = self.req("", "POST", {"person": "c:" + cid, "assessed_on": "2026-10-15", "measures": {"weight_kg": 70}})
        self.assertEqual(made["status"], 200, made)
        people = self.req("/people?q=rui")["body"]["people"]
        self.assertEqual({p["key"] for p in people}, {self.key, "c:" + cid})
        with app.connect() as c:
            import consult_app_link_v2
            consult_app_link_v2.link(c, cid, self.aid, "admin")
        history = self.req("/person?key=c:" + cid)["body"]["assessments"]
        self.assertEqual([h["assessed_on"] for h in history], ["2026-10-01", "2026-10-15"])
        self.assertEqual(set(self.legacy_rows()), {"2026-10-01", "2026-10-15"})
        # Depois de ligadas, a pesquisa mostra uma só pessoa.
        self.assertEqual([p["key"] for p in self.req("/people?q=rui")["body"]["people"]], ["c:" + cid])

    def test_list_filters_like_a_spreadsheet(self):
        """Topos da tabela como filtros (19/12/2026): data, nome, tipo, estado e ordenação."""
        self.req("", "POST", {"person": self.key, "assessed_on": "2026-09-01", "measures": FULL, "status": "published"})
        self.req("", "POST", {"person": self.key, "assessed_on": "2026-11-01", "measures": {"weight_kg": 71}})
        cc = self.admin.request("/api/v2/admin/consult-clients", "POST", {"name": "Ana Consulta", "sex": "F"})
        cid = cc["body"].get("id") or cc["body"]["client"]["id"]
        self.req("", "POST", {"person": "c:" + cid, "assessed_on": "2026-10-01", "measures": {"weight_kg": 60}})
        dates = lambda q: [i["assessed_on"] for i in self.req("?" + q)["body"]["items"]]
        self.assertEqual(dates(""), ["2026-11-01", "2026-10-01", "2026-09-01"])
        self.assertEqual(dates("sort=date_asc"), ["2026-09-01", "2026-10-01", "2026-11-01"])
        self.assertEqual(dates("from=2026-09-15&to=2026-10-31"), ["2026-10-01"])
        self.assertEqual(dates("people=c:" + cid), ["2026-10-01"])
        self.assertEqual(dates("types=consulta"), ["2026-10-01"])
        self.assertEqual(dates("types=acompanhamento"), ["2026-11-01", "2026-09-01"])
        self.assertEqual(dates("types=acompanhamento,consulta"), ["2026-11-01", "2026-10-01", "2026-09-01"])
        self.assertEqual(dates("status=published"), ["2026-09-01"])
        self.assertEqual(dates("status=draft&types=acompanhamento"), ["2026-11-01"])
        self.assertEqual([i["name"] for i in self.req("?sort=name_asc")["body"]["items"]][0], "Ana Consulta")
        people = self.req("?people=c:" + cid)["body"]["people"]
        self.assertEqual({p["key"] for p in people}, {self.key, "c:" + cid})   # a lista de nomes não encolhe
        self.assertEqual(self.req("?from=2026-13-01")["status"], 400)


if __name__ == "__main__":
    unittest.main()

