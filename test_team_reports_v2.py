"""Equipas: plantel, avaliações coletivas e visão geral sobre a tabela comum de avaliações."""
import unittest

import app
import test_app as fixtures

FULL = {"weight_kg": 72.4, "height_cm": 178, "subscapular": 9, "triceps": 7, "biceps": 3.5,
        "suprailiac": 8, "supraspinal": 6, "abdominal": 10, "thigh": 9, "calf": 5,
        "arm_relaxed": 31, "thigh_mid": 56, "calf_girth": 38, "thigh_mid_left": 55}


class TeamReportsTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        made = self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-19"})
        self.assertEqual(made["status"], 201, made)
        self.tid = made["body"]["id"]
        self.base = "/api/v2/team-reports/" + self.tid

    def new_player(self, name="Tomás Reis", position="MED", **extra):
        payload = {"name": name, "sex": "M", "ethnicity": "none", "birth_date": "2008-03-01",
                   "height_cm": 178, "position": position, "started_on": "2026-07-01",
                   "arm_distance": 33, "thigh_distance": 41.4, **extra}
        r = self.admin.request(self.base + "/new-player", "POST", payload)
        self.assertEqual(r["status"], 201, r)
        return r["body"]["id"]

    def assess(self, aid, day, measures=FULL, status="published"):
        r = self.admin.request("/api/v2/body-assessments", "POST",
                               {"person": "a:" + aid, "assessed_on": day, "measures": measures, "status": status})
        self.assertEqual(r["status"], 200, r)
        return r["body"]["assessment"]

    def test_new_player_points_are_half_of_the_distances(self):
        aid = self.new_player()
        with app.connect() as c:
            row = c.execute("SELECT arm_point,thigh_point,field_position FROM v2_athletes WHERE id=?", (aid,)).fetchone()
        self.assertEqual((row["arm_point"], row["thigh_point"], row["field_position"]), (16.5, 20.7, "MED"))
        person = self.admin.request("/api/v2/body-assessments/person?key=a:" + aid)["body"]["person"]
        self.assertEqual((person["arm_point_cm"], person["thigh_point_cm"]), (16.5, 20.7))
        self.assertEqual(person["birth_date"], "2008-03-01")

    def test_points_round_half_up_and_position_can_wait(self):
        aid = self.new_player("Sem Posição", None, arm_distance="36,3", thigh_distance=45.5)
        with app.connect() as c:
            row = c.execute("SELECT arm_point,thigh_point,field_position FROM v2_athletes WHERE id=?", (aid,)).fetchone()
        self.assertEqual((row["arm_point"], row["thigh_point"], row["field_position"]), (18.2, 22.8, None))

    def test_emblem_errors_are_clear_and_large_images_are_reduced(self):
        import base64, io
        from PIL import Image
        bad = self.admin.request(self.base, "PUT", {"club": "FC Exemplo", "name": "Sub-19", "emblem": "bm90LWFuLWltYWdl"})
        self.assertEqual((bad["status"], bad["body"].get("error")), (400, "invalid_emblem"))
        buf = io.BytesIO(); Image.new("RGB", (2600, 2600), "white").save(buf, format="PNG")
        ok = self.admin.request(self.base, "PUT", {"club": "FC Exemplo", "name": "Sub-19", "emblem": base64.b64encode(buf.getvalue()).decode()})
        self.assertEqual(ok["status"], 200, ok)
        stored = self.admin.request(self.base)["body"]["team"]["image_base64"]
        with Image.open(io.BytesIO(base64.b64decode(stored))) as im:
            self.assertEqual(im.size, (512, 512))

    def test_only_the_five_field_positions_are_accepted(self):
        r = self.admin.request(self.base + "/new-player", "POST", {
            "name": "Rui", "sex": "M", "ethnicity": "none", "birth_date": "2008-03-01", "height_cm": 178,
            "position": "MC", "started_on": "2026-07-01"})
        self.assertEqual(r["status"], 400, r)

    def test_old_positions_are_converted(self):
        aid = self.new_player("Rui Lopes", None)
        with app.connect() as c:
            c.execute("UPDATE v2_athletes SET field_position='MOC' WHERE id=?", (aid,))
            import team_reports_v2
            team_reports_v2.initialize(c)
            self.assertEqual(c.execute("SELECT field_position FROM v2_athletes WHERE id=?", (aid,)).fetchone()["field_position"], "MED")

    def test_overview_uses_common_assessments_and_individual_cutoffs(self):
        a = self.new_player("Tomás Reis", "GR")
        b = self.new_player("João Correia", "MED")
        pending = self.new_player("Lucas Mendes", "AV")
        for name, start, end in [("Setembro", "2026-09-15", "2026-09-17"), ("Novembro", "2026-11-24", "2026-11-26")]:
            r = self.admin.request(self.base + "/moments", "POST", {"name": name, "start": start, "end": end})
            self.assertEqual(r["status"], 201, r)
        self.assess(a, "2026-09-15")
        self.assess(a, "2026-11-24", {**FULL, "weight_kg": 74})
        record = self.assess(b, "2026-11-25")
        self.assess(pending, "2026-11-26", status="draft")
        # A tabela antiga não é usada: apagá-la não muda nada.
        with app.connect() as c:
            c.execute("DELETE FROM v2_body_assessments")
            c.commit()
        r = self.admin.request(self.base + "/overview")
        self.assertEqual(r["status"], 200, r)
        data = r["body"]
        self.assertEqual([m["name"] for m in data["evolution"]], ["Setembro", "Novembro"])
        self.assertEqual(data["moments"][-1]["id"], data["current"])
        players = {p["name"]: p for p in data["players"]}
        self.assertEqual(players["Lucas Mendes"]["status"], "draft")
        self.assertIsNone(players["Lucas Mendes"]["values"])
        joao = players["João Correia"]
        self.assertEqual(joao["values"]["sum_8"], record["results"]["sum8"])
        self.assertEqual(joao["values"]["body_fat"], record["results"]["fat_pct"])
        self.assertEqual((joao["group"], players["Tomás Reis"]["group"], players["Lucas Mendes"]["group"]), ("MED", "GR", "AV"))
        self.assertEqual(players["Tomás Reis"]["previous"]["weight"], 72.4)
        # Cor = pontos de corte de cada jogador (guarda-redes com +5 mm na sugestão).
        self.assertNotEqual(players["Tomás Reis"]["cutoffs"], joao["cutoffs"])
        now = data["evolution"][-1]
        self.assertEqual((now["eligible"], now["assessed"], now["drafts"]), (3, 2, 1))
        self.assertEqual(now["metrics"]["weight"]["n"], 2)
        self.assertEqual(sum(now["categories"]), 2)
        # Média de cada prega no plantel (boneco do resumo do relatório).
        self.assertEqual(now["skinfolds"]["triceps"], 7.0)
        self.assertEqual(set(now["skinfolds"]), {"subscapular", "triceps", "biceps", "suprailiac", "supraspinal", "abdominal", "thigh", "calf"})
        # Evolução da soma de 8 pregas: GR primeiro, uma célula por avaliação coletiva com dados.
        hist = data["sum8_history"]
        self.assertEqual([h["name"] for h in hist], ["Tomás Reis", "João Correia"])
        self.assertEqual(len(hist[0]["values"]), 2)
        self.assertEqual(list(hist[1]["values"].values())[0]["sum_8"], record["results"]["sum8"])
        older = self.admin.request(self.base + "/overview?moment=" + data["moments"][0]["id"])["body"]
        self.assertIsNone(older["compare"])
        self.assertEqual(len([p for p in older["players"] if p["values"]]), 1)

    def test_moment_edit_delete_and_membership_exit(self):
        aid = self.new_player()
        r = self.admin.request(self.base + "/moments", "POST", {"name": "Nov", "start": "2026-11-24", "end": "2026-11-26"})
        mid = r["body"]["id"]
        self.assertEqual(self.admin.request(self.base + "/moments/" + mid, "PUT",
                                            {"name": "Novembro", "start": "2026-11-23", "end": "2026-11-27"})["status"], 200)
        self.assess(aid, "2026-11-27")
        out = self.admin.request(self.base + "/members/" + aid, "PUT", {"started_on": "2026-07-01", "ended_on": "2026-11-25"})
        self.assertEqual(out["status"], 200, out)
        data = self.admin.request(self.base + "/overview")["body"]
        # Avaliado depois de sair do plantel: elegível no intervalo, mas não conta.
        self.assertEqual(data["players"][0]["status"], "pending")
        self.assertIsNone(data["players"][0]["values"])
        self.assertEqual(self.admin.request(self.base + "/moments/" + mid, "DELETE")["status"], 200)
        self.assertEqual(self.admin.request(self.base + "/overview")["body"]["evolution"], [])
        # A avaliação continua na ficha do jogador.
        person = self.admin.request("/api/v2/body-assessments/person?key=a:" + aid)["body"]
        self.assertEqual(len(person["assessments"]), 1)

    def test_team_cutoffs_per_position_with_effective_dates(self):
        gr = self.new_player("Tomás Reis", "GR")
        mc = self.new_player("João Correia", "MED")
        self.admin.request(self.base + "/moments", "POST", {"name": "Set", "start": "2026-09-15", "end": "2026-09-17"})
        self.admin.request(self.base + "/moments", "POST", {"name": "Nov", "start": "2026-11-24", "end": "2026-11-26"})
        for aid in (gr, mc):
            self.assess(aid, "2026-09-15")
            self.assess(aid, "2026-11-24")
        sum8 = self.admin.request(self.base + "/overview")["body"]["players"][0]["values"]["sum_8"]
        # Sem pontos de corte da equipa: usa os da ficha.
        before = self.admin.request(self.base + "/overview")["body"]
        self.assertEqual({p["cutoffs_from"] for p in before["players"]}, {"person"})
        # Equipa: MC com corte vermelho abaixo da soma (a partir de outubro); GR com tudo acima.
        bad = self.admin.request(self.base + "/cutoffs", "PUT", {"effective_on": "2026-10-01", "positions": {
            "MED": {"dark_max": 50, "yellow_min": 40, "red_min": 60}}})
        self.assertEqual(bad["status"], 400, bad)
        r = self.admin.request(self.base + "/cutoffs", "PUT", {"effective_on": "2026-10-01", "positions": {
            "MED": {"dark_max": sum8 - 6, "yellow_min": sum8 - 4, "red_min": sum8 - 2},
            "GR": {"dark_max": sum8 + 10, "yellow_min": sum8 + 20, "red_min": sum8 + 30}}})
        self.assertEqual(r["status"], 200, r)
        self.assertEqual(r["body"]["current"]["MED"]["red_min"], sum8 - 2)
        self.assertIsNone(r["body"]["current"]["DC"])
        data = self.admin.request(self.base + "/overview")["body"]
        players = {p["name"]: p for p in data["players"]}
        self.assertEqual((players["João Correia"]["category"], players["Tomás Reis"]["category"]), (3, 0))
        self.assertEqual(players["João Correia"]["cutoffs_from"], "team")
        self.assertEqual(data["evolution"][-1]["categories"], [1, 0, 0, 1])
        # Em setembro ainda não estavam em vigor: setembro usa os da ficha.
        self.assertNotEqual(players["João Correia"]["previous_category"], 3)
        # A ficha individual não muda.
        person = self.admin.request("/api/v2/body-assessments/person?key=a:" + mc)["body"]["person"]
        self.assertFalse(person["cutoffs_custom"])


    def test_player_profile_can_be_edited_from_the_team(self):
        aid = self.new_player("Tomás Reis", None)
        r = self.admin.request(self.base + "/players/" + aid, "PUT",
            {"name": "Tomás Reis Silva", "sex": "M", "ethnicity": "none", "birth_date": "2007-05-02",
             "position": "GR", "height_cm": "181", "arm_distance": "34,5", "thigh_distance": 40})
        self.assertEqual(r["status"], 200, r)
        m = [x for x in self.admin.request(self.base + "/members")["body"]["members"] if x["athlete_id"] == aid][0]
        self.assertEqual((m["name"], m["field_position"], m["position"], m["birth_date"], m["height_cm"]),
                         ("Tomás Reis Silva", "GR", "GR", "2007-05-02", 181))
        self.assertEqual((m["arm_point"], m["thigh_point"], m["arm_distance"]), (17.3, 20.0, 34.5))
        bad = self.admin.request(self.base + "/players/" + aid, "PUT", {"name": "X", "sex": "M", "birth_date": "2007-05-02"})
        self.assertEqual(bad["status"], 400)
        other = self.admin.request(self.base + "/players/nope", "PUT", {"name": "Tomás", "sex": "M", "birth_date": "2007-05-02"})
        self.assertEqual(other["status"], 404)


if __name__ == "__main__":
    unittest.main()
