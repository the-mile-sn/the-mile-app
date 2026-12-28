"""Equipas · Menus e refeições: semanal, modelos de guidelines por nutricionista, regras e estágios."""
import base64
import io
import unittest

from PIL import Image

import test_app as fixtures
import app
import team_meals_v2


class TeamMealsTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        made = self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-19"})
        self.tid = made["body"]["id"]
        self.base = "/api/v2/team-reports/" + self.tid + "/meals"

    def second_admin(self):
        other = fixtures.Client()
        with app.connect() as c:
            uid = c.execute("SELECT id FROM users WHERE email=?", ("raquelgomes@themile.pt",)).fetchone()["id"]
            link = app.activation(c, uid)
        self.assertEqual(other.activate(link)["status"], 200)
        return other

    def test_week_base_and_lunch_parts(self):
        r = self.admin.request(self.base + "/base", "PUT", {"items": [{"text": "Pão variado"}, {"text": "Fruta da época"}]})
        self.assertEqual(r["status"], 200, r)
        days = {"2026-12-23": {"breakfast": [{"text": "Panquecas de aveia"}],
                               "lunch": {"soup": [{"text": "Sopa de legumes"}], "veg": [{"text": "Brócolos"}], "dessert": [{"text": "Fruta"}]}}}
        r = self.admin.request(self.base + "/week/2026-12-23", "PUT", {"days": days})
        self.assertEqual(r["status"], 200, r)
        self.assertEqual(r["body"]["week_start"], "2026-12-21")
        d = self.admin.request(self.base + "/week?date=2026-12-24")["body"]
        self.assertEqual([i["text"] for i in d["base"]], ["Pão variado", "Fruta da época"])
        day = d["days"]["2026-12-23"]
        self.assertEqual(day["breakfast"][0]["text"], "Panquecas de aveia")
        self.assertEqual(day["lunch"]["veg"][0]["text"], "Brócolos")
        self.assertEqual(d["lunch_parts"], ["soup", "meat", "fish", "sides", "salads", "veg", "dessert"])
        bad = self.admin.request(self.base + "/week/2026-12-23", "PUT", {"days": {"2027-01-05": {}}})
        self.assertEqual(bad["status"], 400)
        r = self.admin.request(self.base + "/week/2026-12-21/copy", "POST", {"target": "2026-12-28"})
        self.assertEqual(r["status"], 200, r)
        nxt = self.admin.request(self.base + "/week?date=2026-12-28")["body"]
        self.assertIn("2026-12-30", nxt["days"])

    def test_templates_belong_to_their_nutritionist(self):
        first = self.admin.request(self.base + "/templates")["body"]["templates"]
        self.assertEqual([t["name"] for t in first], ["Modelo The Mile"])
        tm = first[0]
        self.assertTrue(tm["is_default"])
        self.assertEqual(len(tm["data"]["sections"]), 4)
        self.assertEqual([len(s["items"]) for s in tm["data"]["sections"]], [7, 5, 2, 11])
        img = tm["data"]["sections"][3]["items"][-1]
        self.assertEqual(img["type"], "image")
        self.assertEqual(self.admin.request(self.base + "/images/" + img["image"])["status"], 200)
        self.assertEqual(tm["data"]["contact"]["email"], "filipesousa@themile.pt")
        data = {"intro": "Orientações.", "sections": [{"title": "Sopas", "items": [
            {"type": "point", "text": "Sem estrugido."}, {"type": "note", "text": "Nota neutra."}]}],
                "contact": {"name": "Nutricionista A", "email": "a@x.pt"}}
        r = self.admin.request(self.base + "/templates", "POST", {"name": "Estágio padrão", "data": data})
        self.assertEqual(r["status"], 201, r)
        mine = self.admin.request(self.base + "/templates")["body"]["templates"]
        self.assertEqual(sorted(t["name"] for t in mine), ["Estágio padrão", "Modelo The Mile"])
        made = [t for t in mine if t["name"] == "Estágio padrão"][0]
        self.assertEqual(made["data"]["sections"][0]["items"][1]["type"], "note")
        # Apagado, o Modelo The Mile não volta.
        self.assertEqual(self.admin.request(self.base + "/templates/" + tm["id"], "DELETE")["status"], 200)
        self.assertEqual([t["name"] for t in self.admin.request(self.base + "/templates")["body"]["templates"]], ["Estágio padrão"])
        other = self.second_admin()
        theirs = other.request(self.base + "/templates")["body"]["templates"]
        self.assertEqual([t["name"] for t in theirs], ["Modelo The Mile"])
        denied = other.request(self.base + "/templates/" + r["body"]["id"], "PUT", {"name": "X", "data": data})
        self.assertEqual(denied["status"], 404)
        # Outra equipa tem o seu próprio Modelo The Mile, sem os modelos desta.
        t2 = self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-17"})["body"]["id"]
        self.assertEqual([t["name"] for t in self.admin.request("/api/v2/team-reports/" + t2 + "/meals/templates")["body"]["templates"]], ["Modelo The Mile"])

    def test_rules_suggest_times_from_kickoff(self):
        rules = self.admin.request(self.base + "/rules")["body"]
        self.assertTrue(rules["is_default"])
        got = team_meals_v2.suggest(rules["rules"], "18:00")
        self.assertEqual(got[("lunch", 0)], "14:30")
        self.assertEqual(got[("breakfast", 0)], "10:00")
        self.assertEqual(got[("dinner", -1)], "20:00")
        bad = self.admin.request(self.base + "/rules", "PUT", {"rules": [{"meal": "lunch", "day": 0, "mode": "before", "value": "x"}]})
        self.assertEqual(bad["status"], 400)

    def test_camp_round_trip_and_image(self):
        payload = {"match_date": "2027-01-09", "match_time": "18:00", "opponent": "Sporting CP", "round_label": "J34", "hotel": "Hotel",
                   "data": {"meals": [
                       {"day": "2027-01-08", "type": "dinner", "time": "20:00", "place": "Sala de refeições", "blocks": [
                           {"kind": "buffet", "title": "Dispor em buffet", "items": [{"type": "section", "text": "Guarnições"}, {"text": "Arroz basmati"}]}]},
                       {"day": "2027-01-09", "type": "lunch", "time": "14:30", "blocks": []}],
                       "layout": "compact", "parts": [["cover", False], ["guidelines", True], ["schedule", True], ["meals", True], ["contacts", True]]}}
        r = self.admin.request(self.base + "/camps", "POST", payload)
        self.assertEqual(r["status"], 201, r)
        camp = self.admin.request(self.base + "/camps/" + r["body"]["id"])["body"]
        self.assertEqual(camp["data"]["layout"], "compact")
        self.assertEqual(camp["data"]["meals"][0]["blocks"][0]["items"][0]["type"], "section")
        self.assertIn({"meal": "lunch", "day": 0, "time": "14:30"}, camp["suggested"])
        payload["data"]["days"] = ["2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"]
        payload["data"]["meals"].append({"day": "2027-01-10", "type": "psnack", "time": "16:00", "blocks": []})
        r2 = self.admin.request(self.base + "/camps/" + r["body"]["id"], "PUT", payload)
        self.assertEqual(r2["status"], 200, r2)
        self.assertEqual(r2["body"]["data"]["days"], ["2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"])
        self.assertEqual(r2["body"]["data"]["meals"][-1]["type"], "psnack")
        bad = dict(payload, match_time="25:00")
        self.assertEqual(self.admin.request(self.base + "/camps", "POST", bad)["status"], 400)
        buf = io.BytesIO()
        Image.new("RGB", (40, 30), (200, 100, 50)).save(buf, format="PNG")
        r = self.admin.request(self.base + "/images", "POST", {"image": base64.b64encode(buf.getvalue()).decode()})
        self.assertEqual(r["status"], 201, r)
        img = self.admin.request(self.base + "/images/" + r["body"]["id"])
        self.assertEqual(img["status"], 200)
        self.assertTrue(img["headers"]["Content-Type"].startswith("image/"))
        self.assertEqual(self.admin.request(self.base + "/games")["body"]["games"], [])

    def test_games_come_from_the_squad_calendar(self):
        import microcycles_v2
        r = self.admin.request("/api/v2/team-reports/" + self.tid + "/new-player", "POST",
                               {"name": "Tomás Reis", "sex": "M", "ethnicity": "none", "birth_date": "2008-03-01",
                                "height_cm": 178, "position": "GR", "started_on": "2026-07-01"})
        self.assertEqual(r["status"], 201, r)
        with app.connect() as c:
            microcycles_v2.add_match(c, r["body"]["id"], "2099-01-09", "18:00", "Sporting CP", "away")
            c.commit()
        g = self.admin.request(self.base + "/games")["body"]["games"]
        self.assertEqual(len(g), 1)
        self.assertEqual((g[0]["match_date"], g[0]["match_time"], g[0]["opponent"]), ("2099-01-09", "18:00", "Sporting CP"))


    def test_team_game_and_training_from_overview(self):
        r = self.admin.request("/api/v2/team-reports/" + self.tid + "/new-player", "POST",
                               {"name": "Tomás Reis", "sex": "M", "ethnicity": "none", "birth_date": "2008-03-01",
                                "height_cm": 178, "position": "GR", "started_on": "2026-07-01"})
        self.assertEqual(r["status"], 201, r)
        cal = "/api/v2/team-reports/" + self.tid + "/calendar"
        g = self.admin.request(cal, "POST", {"kind": "game", "date": "2099-01-09", "time": "18:00", "opponent": "Sporting CP", "venue": "away"})
        self.assertEqual(g["status"], 201, g)
        self.assertEqual(g["body"]["created"], 1)
        again = self.admin.request(cal, "POST", {"kind": "game", "date": "2099-01-09", "time": "18:00"})
        self.assertEqual(again["body"]["skipped"], ["Tomás Reis"])
        t = self.admin.request(cal, "POST", {"kind": "training", "date": "2099-01-08", "session": "morning", "title": "Treino"})
        self.assertEqual(t["body"]["created"], 1, t)
        games = self.admin.request(self.base + "/games")["body"]["games"]
        self.assertEqual(games[0]["opponent"], "Sporting CP")
        ag = self.admin.request("/api/v2/team-reports/" + self.tid + "/agenda?date=2099-01-08&days=3")["body"]["items"]
        kinds = {i["kind"]: i for i in ag}
        self.assertEqual(kinds["game"]["title"], "Jogo · Sporting CP (fora)")
        self.assertEqual(kinds["training"]["moment"], "Manhã")
        d = self.admin.request(cal, "DELETE", kinds["game"]["ref"])
        self.assertEqual(d["body"]["deleted"], 1)
        self.assertEqual(self.admin.request(self.base + "/games")["body"]["games"], [])
        bad = self.admin.request(cal, "POST", {"kind": "game", "date": "2001-01-01"})
        self.assertEqual(bad["status"], 400)


    def test_meal_models_seeded_and_owned(self):
        mm = self.base + "/meal-models"
        models = self.admin.request(mm)["body"]["models"]
        self.assertEqual([m["name"] for m in models], ["Pequeno-almoço MD", "Snack da manhã MD", "Almoço MD (pré-jogo)", "Jantar MD-1", "Ceia MD-1"])
        dinner = [m for m in models if m["name"] == "Jantar MD-1"][0]
        self.assertEqual(dinner["meal_type"], "dinner")
        self.assertEqual([b["kind"] for b in dinner["data"]["blocks"]], ["table", "serve", "buffet", "buffet"])
        sup = [m for m in models if m["meal_type"] == "supper"][0]
        self.assertEqual(sup["data"]["place"], "Quarto do departamento médico")
        r = self.admin.request(mm, "POST", {"name": "Jantar MD", "meal_type": "dinner", "data": {"place": "", "blocks": [
            {"kind": "buffet", "title": "Buffet livre", "items": [{"type": "section", "text": "Pizzas"}, {"text": "Pizza margherita", "note": "massa fina"},
                                                              {"type": "note", "text": "Repor sempre"}, {"type": "instruction", "text": "Servir quente"}, {"type": "section", "text": ""}]}]}})
        self.assertEqual(r["status"], 201, r)
        saved = [m for m in self.admin.request(mm)["body"]["models"] if m["id"] == r["body"]["id"]][0]
        self.assertEqual([i["type"] for i in saved["data"]["blocks"][0]["items"]], ["section", "item", "note", "instruction"])
        self.assertEqual(self.admin.request(mm + "/" + r["body"]["id"], "PUT", {"name": "Jantar MD", "meal_type": "dinner", "data": {"blocks": []}})["status"], 200)
        self.assertEqual(self.admin.request(mm, "POST", {"name": "X", "meal_type": "brunch", "data": {}})["status"], 400)
        other = self.second_admin()
        self.assertNotIn("Jantar MD", [m["name"] for m in other.request(mm)["body"]["models"]])
        self.assertEqual(other.request(mm + "/" + r["body"]["id"], "DELETE")["status"], 404)
        # Apagados, os modelos The Mile não voltam.
        self.assertEqual(self.admin.request(mm + "/" + dinner["id"], "DELETE")["status"], 200)
        self.assertNotIn("Jantar MD-1", [m["name"] for m in self.admin.request(mm)["body"]["models"]])


    def test_library_seeded_categorised_and_owned(self):
        lib = self.base + "/library"
        body = self.admin.request(lib)["body"]
        items = body["items"]
        self.assertEqual(len(items), 79)
        by = {i["text"]: i for i in items}
        self.assertEqual(by["Broa de milho e seleção de pão fresco: trigo, centeio, rústico, mistura e de água"]["category"], "Pão e entradas")
        self.assertEqual(by["Arroz basmati"]["category"], "Guarnições")
        self.assertEqual(by["Frutos silvestres (incluir morangos, mirtilos e framboesas)"]["note"], "mínimo de 3 kg no total")
        self.assertIn("Outros", body["categories"])
        r = self.admin.request(lib, "POST", {"kind": "note", "text": "Repor sempre que acabar", "category": "Outros"})
        self.assertEqual(r["status"], 201, r)
        again = self.admin.request(lib, "POST", {"kind": "note", "text": "repor sempre que acabar"})
        self.assertEqual(again["body"]["id"], r["body"]["id"])
        self.assertEqual(self.admin.request(lib + "/" + r["body"]["id"], "PUT", {"kind": "instruction", "text": "Repor sempre", "category": "Outros"})["status"], 200)
        self.assertEqual(self.admin.request(lib, "POST", {"kind": "item", "text": ""})["status"], 400)
        other = self.second_admin()
        self.assertEqual(other.request(lib + "/" + r["body"]["id"], "DELETE")["status"], 404)
        self.assertNotIn("Repor sempre", [i["text"] for i in other.request(lib)["body"]["items"]])
        self.assertEqual(self.admin.request(lib + "/" + r["body"]["id"], "DELETE")["status"], 200)


if __name__ == "__main__":
    unittest.main()
