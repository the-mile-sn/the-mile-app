"""Equipas · Pedidos: divisões, formulário, link público, extras e sorteio no fecho."""
import base64
import hashlib
import hmac
import io
import os
import time
import unittest
from datetime import datetime, timedelta
from unittest import mock
from urllib.parse import urlencode

from PIL import Image

import test_app as fixtures
import app
import appointments_shopify_bridge_v2 as bridge
import team_orders_email_v2 as orders_email
import team_orders_v2 as orders

SECRET = "synthetic-team-orders-secret-2026-never-live"
PROXY = "/api/v2/shopify/app-proxy/pedido"


class TeamOrdersTests(unittest.TestCase):
    def setUp(self):
        env = mock.patch.dict(os.environ, {"MILE_SHOPIFY_APP_SECRET": SECRET})
        env.start()
        self.addCleanup(env.stop)
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        self.tid = self.ok(self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-19"}))["id"]
        self.base = "/api/v2/team-reports/" + self.tid + "/orders"
        with app.connect() as c:
            for i, name in enumerate(("João Barros", "André Lopes", "Joana Pires")):
                c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES(?,?,?)", ("at%d" % i, name, "2026-01-01"))
                orders.teams.add_membership(c, self.tid, "at%d" % i, "2026-07-01")
        today = orders._local().date()
        self.when = {"title": "Deslocação J17", "deliver_on": (today + timedelta(days=5)).isoformat(), "deliver_time": "10:30",
                     "place": "Centro de treinos", "closes_on": (today + timedelta(days=3)).isoformat(), "closes_time": "12:00"}

    def ok(self, r):
        self.assertIn(r["status"], (200, 201), r["body"])
        return r["body"]

    def public(self, sub="", method="GET", body=None, client=None, **query):
        query.update({"shop": bridge._shop(), "path_prefix": os.environ.get("MILE_SHOPIFY_PROXY_PATH_PREFIX", bridge.PROXY_PATH_DEFAULT),
                      "timestamp": str(int(time.time())), "logged_in_customer_id": ""})
        material = "".join(sorted(k + "=" + str(v) for k, v in query.items())).encode()
        query["signature"] = hmac.new(SECRET.encode(), material, hashlib.sha256).hexdigest()
        return fixtures.Client().request(PROXY + sub + "?" + urlencode(query), method, body, csrf=False)

    def make(self, **over):
        fid = self.ok(self.admin.request(self.base, "POST", self.when))["id"]
        meals = [{"name": "Marmita", "options": [{"name": "Frango com arroz", "sides": "Brócolos", "allergens": ""}, {"name": "Salmão", "allergens": "peixe"}]},
                 {"name": "Snack", "options": [{"name": "Iogurte", "allergens": "leite"}, {"name": "Fruta"}]}]
        view = self.ok(self.admin.request(self.base + "/" + fid, "PUT", {**self.when, "meals": meals, **over}))
        self.fid, self.token = fid, view["form"]["url"].split("t=")[1]
        self.pick = {m["id"]: m["options"][0]["id"] for m in view["form"]["meals"]}
        return view

    def staff(self):
        divs = self.ok(self.admin.request(self.base))["divisions"]
        d = next(x for x in divs if x["name"] == "Staff 1")
        self.ok(self.admin.request(self.base + "/divisions/" + d["id"] + "/people", "POST", {"name": "Joaquim Dias"}))
        return d["id"]

    def test_default_divisions_and_management(self):
        divs = self.ok(self.admin.request(self.base))["divisions"]
        self.assertEqual([d["name"] for d in divs], list(orders.DIVISIONS))
        self.assertEqual([p["name"] for p in divs[0]["people"]], ["André Lopes", "Joana Pires", "João Barros"])
        new = self.ok(self.admin.request(self.base + "/divisions", "POST", {"name": "Formação"}))
        self.assertEqual(self.admin.request(self.base + "/divisions", "POST", {"name": "formacao"})["status"], 400)
        ids = [d["id"] for d in new["divisions"]]
        out = self.ok(self.admin.request(self.base + "/divisions", "PUT", {"ids": ids[-1:] + ids[:-1]}))
        self.assertEqual(out["divisions"][0]["name"], "Formação")
        added = self.ok(self.admin.request(self.base + "/divisions/" + new["id"] + "/people", "POST", {"name": "Rita"}))
        self.assertEqual(self.admin.request(self.base + "/divisions/" + new["id"], "DELETE")["status"], 400)
        self.ok(self.admin.request(self.base + "/people/" + added["id"], "DELETE"))
        self.ok(self.admin.request(self.base + "/divisions/" + new["id"], "DELETE"))
        self.assertEqual(self.admin.request(self.base + "/divisions/" + ids[0], "DELETE")["status"], 400)

    def test_public_link_last_answer_wins_and_names_stay_private(self):
        self.staff()
        self.make()
        self.assertEqual(fixtures.Client().request(PROXY + "/dados?t=" + self.token, csrf=False)["status"], 403)
        data = self.ok(self.public("/dados", t=self.token))
        self.assertEqual(data["state"], "open")
        self.assertNotIn("João", str(data))
        self.assertEqual(self.public("/dados", t="x" * 16)["status"], 404)
        self.assertEqual(self.ok(self.public("/nomes", t=self.token, q="j"))["names"], [])
        names = self.ok(self.public("/nomes", t=self.token, q="joao"))["names"]
        self.assertEqual([(n["name"], n["division"]) for n in names], [("João Barros", "Jogadores")])
        self.assertNotIn("at0", str(names))
        self.assertEqual(len(self.ok(self.public("/nomes", t=self.token, q="jo"))["names"]), 3)
        send = lambda **k: self.public("/enviar", "POST", k, t=self.token)
        self.assertEqual(send(key=names[0]["key"], choices={})["status"], 400)
        self.ok(send(key=names[0]["key"], choices=self.pick))
        meals = data["meals"]
        other = {m["id"]: m["options"][1]["id"] for m in meals}
        self.ok(send(key=names[0]["key"], choices=other, note="  sem   cebola "))
        view = self.ok(self.admin.request(self.base + "/" + self.fid))
        self.assertEqual(len(view["rows"]), 1)
        self.assertEqual((view["rows"][0]["choices"], view["rows"][0]["note"]), (other, "sem cebola"))
        # Nome escrito à mão que afinal existe conta como essa pessoa; um novo entra na divisão.
        squad = data["divisions"][0]["id"]
        self.ok(send(name="joao BARROS", division_id=squad, choices=self.pick))
        self.ok(send(name="Convidado", division_id=squad, choices=self.pick))
        self.ok(send(name="convidado", division_id=squad, choices=other))
        view = self.ok(self.admin.request(self.base + "/" + self.fid))
        self.assertEqual(sorted(r["name"] for r in view["rows"]), ["João Barros", "convidado"])

    def test_close_draws_once_and_admin_can_still_choose(self):
        self.staff()
        self.make()
        key = self.ok(self.public("/nomes", t=self.token, q="andre"))["names"][0]["key"]
        self.ok(self.public("/enviar", "POST", {"key": key, "choices": self.pick}, t=self.token))
        path = self.base + "/" + self.fid
        view = self.ok(self.admin.request(path + "/close", "POST"))
        draws = [r for r in view["rows"] if r["source"] == "draw"]
        self.assertEqual(len(draws), 3)
        self.assertTrue(all(r["name"].startswith("Extra ") and not r["key"] and r["division"] == "Extras" for r in draws))
        for r in draws:
            self.assertTrue(all(r["choices"].values()))
        self.assertEqual(self.ok(self.admin.request(path))["rows"], view["rows"])
        self.assertEqual(self.public("/enviar", "POST", {"key": key, "choices": self.pick}, t=self.token)["status"], 400)
        self.assertEqual(self.ok(self.public("/dados", t=self.token))["state"], "closed")
        # Quem entra depois na equipa não mexe num pedido já fechado.
        self.staff_again = self.ok(self.admin.request(self.base))["divisions"]
        d = next(x for x in self.staff_again if x["name"] == "Staff 2")
        self.ok(self.admin.request(self.base + "/divisions/" + d["id"] + "/people", "POST", {"name": "Novo"}))
        self.assertEqual(len(self.ok(self.admin.request(path))["rows"]), 4)
        missing = next(p for p in view["roster"] if not p["answered"])
        after = self.ok(self.admin.request(path + "/answers", "PUT", {"key": missing["key"], "choices": self.pick}))
        self.assertEqual(len([r for r in after["rows"] if r["source"] == "draw"]), 2)
        # Alargar o prazo desfaz o sorteio; desligar a opção também.
        form = view["form"]
        again = self.ok(self.admin.request(path, "PUT", {**form, **self.when}))
        self.assertFalse(again["form"]["closed"])
        self.assertEqual([r for r in again["rows"] if r["source"] == "draw"], [])
        self.ok(self.admin.request(path, "PUT", {**form, **self.when, "random": False}))
        off = self.ok(self.admin.request(path + "/close", "POST"))
        self.assertEqual([r for r in off["rows"] if r["source"] == "draw"], [])

    def test_extras_with_and_without_name(self):
        div = self.staff()
        self.make()
        path = self.base + "/" + self.fid
        meal = list(self.pick)[0]
        self.ok(self.admin.request(path + "/extras", "POST", {"qty": 2, "choices": {meal: self.pick[meal]}}))
        view = self.ok(self.admin.request(path + "/extras", "POST", {"name": "Luís Cardoso", "qty": 9, "division_id": div, "choices": self.pick}))
        self.assertEqual([(r["name"], r["division"]) for r in view["rows"]], [("Extra 1", "Extras"), ("Extra 2", "Extras"), ("Luís Cardoso", "Staff 1")])
        self.assertIsNone(view["rows"][0]["choices"][list(self.pick)[1]])
        self.assertEqual(self.admin.request(path + "/extras", "POST", {"choices": {}})["status"], 400)
        self.assertEqual(self.admin.request(path + "/extras", "POST", {"qty": 51, "choices": self.pick})["status"], 400)
        left = self.ok(self.admin.request(path + "/answers", "DELETE", {"key": view["rows"][0]["key"]}))
        self.assertEqual(len(left["rows"]), 2)
        # Uma opção já escolhida não se pode retirar.
        form = left["form"]
        form["meals"][0]["options"].pop(0)
        self.assertEqual(self.admin.request(path, "PUT", form)["body"]["error"], "order_option_in_use")

    def test_cover_shows_the_game_from_the_team_calendar(self):
        day = self.when["deliver_on"]
        with app.connect() as c:
            cols = {r[1] for r in c.execute("PRAGMA table_info(v2_match_events)").fetchall()}
            row = {"id": "g1", "athlete_id": "at0", "match_date": day, "match_time": "18:00", "opponent": "Casa Pia", "created_at": 1, "updated_at": 1}
            row = {k: v for k, v in row.items() if k in cols}
            c.execute("INSERT INTO v2_match_events(%s) VALUES(%s)" % (",".join(row), ",".join("?" * len(row))), tuple(row.values()))
        # Formulário antigo: o jogo só está no título; a hora vem do calendário.
        self.make(title="Jogo · Casa Pia")
        with app.connect() as c:
            data = orders._get(c, self.tid, self.fid)["data"]
            data.pop("game")
            c.execute("UPDATE v2_team_order_forms SET data_json=? WHERE id=?", (orders.json.dumps(data), self.fid))
        game = {"opponent": "Casa Pia", "date": day, "time": "18:00"}
        self.assertEqual(self.ok(self.public("/dados", t=self.token))["game"], game)
        # Guardar sem mexer no jogo mantém-no; a hora acompanha uma mudança no calendário.
        form = self.ok(self.admin.request(self.base + "/" + self.fid))["form"]
        self.assertEqual(self.ok(self.admin.request(self.base + "/" + self.fid, "PUT", form))["form"]["game"], game)
        with app.connect() as c:
            c.execute("UPDATE v2_match_events SET match_time='20:15'")
        self.assertEqual(self.ok(self.public("/dados", t=self.token))["game"]["time"], "20:15")
        self.assertIsNone(self.ok(self.admin.request(self.base + "/" + self.fid, "PUT", {**form, "game": None}))["form"]["game"])
        self.assertEqual(self.admin.request(self.base + "/" + self.fid, "PUT", {**form, "game": {"opponent": "X", "date": "ontem"}})["status"], 400)
        new = self.ok(self.admin.request(self.base, "POST", {**self.when, "copy_from": self.fid, "game": game}))["id"]
        self.assertEqual(self.ok(self.admin.request(self.base + "/" + new))["form"]["game"]["opponent"], "Casa Pia")

    def test_library_per_team_feeds_open_forms(self):
        lib, value = self.base + "/library", {"kcal": "535", "protein": "42,5", "carbs": 65, "fat": 12}
        new = self.ok(self.admin.request(lib, "POST", {"kind": "marmita", "name": "Frango com arroz", "allergens": "", "nutrition": value}))
        item = new["library"][0]
        self.assertEqual(item["nutrition"], {"kcal": 535, "protein": 42.5, "carbs": 65, "fat": 12})
        for bad, code in (({"nutrition": {"kcal": 500}}, "incomplete_order_nutrition"), ({"nutrition": {**value, "fat": "x"}}, "invalid_order_nutrition"),
                          ({"nutrition": {**value, "fat": -1}}, "invalid_order_nutrition"), ({"name": "frango com ARROZ"}, "duplicate_order_library"), ({"kind": "bebida"}, "invalid_order_kind")):
            r = self.admin.request(lib, "POST", {"kind": "marmita", "name": "Outro", **bad})
            self.assertEqual((r["status"], r["body"]["error"]), (400, code))
        plain = self.ok(self.admin.request(lib, "POST", {"kind": "snack", "name": "Fruta"}))
        self.assertIsNone(next(i for i in plain["library"] if i["id"] == plain["id"])["nutrition"])
        # Cada equipa tem a sua.
        other = self.ok(self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Outro", "name": "A"}))["id"]
        there = "/api/v2/team-reports/" + other + "/orders"
        self.assertEqual(self.ok(self.admin.request(there))["library"], [])
        self.assertEqual(self.admin.request(there + "/library/" + item["id"], "PUT", {**item, "name": "X"})["status"], 404)
        self.assertEqual(self.admin.request(there + "/library/" + item["id"], "DELETE")["status"], 404)
        # O formulário aberto segue a biblioteca; o fechado fica como estava.
        meals = [{"name": "Marmita", "options": [{"name": "antigo", "library_id": item["id"]}, {"name": "Prato sem biblioteca"}]}]
        view = self.make(meals=meals)
        self.assertEqual(view["form"]["meals"][0]["options"][0]["name"], "Frango com arroz")
        seen = lambda: self.ok(self.public("/dados", t=self.token))["meals"][0]["options"]
        self.assertEqual(seen()[0]["nutrition"]["kcal"], 535)
        self.assertIsNone(seen()[1]["nutrition"])
        self.ok(self.admin.request(lib + "/" + item["id"], "PUT", {**item, "nutrition": {**value, "kcal": 540}}))
        self.assertEqual(seen()[0]["nutrition"]["kcal"], 540)
        form = self.ok(self.admin.request(self.base + "/" + self.fid))["form"]
        self.ok(self.admin.request(self.base + "/" + self.fid, "PUT", {**form, "nutrition": False}))
        self.assertIsNone(seen()[0]["nutrition"])
        self.ok(self.admin.request(self.base + "/" + self.fid + "/close", "POST", {}))
        self.ok(self.admin.request(lib + "/" + item["id"], "PUT", {**item, "name": "Frango novo"}))
        old = lambda: self.ok(self.admin.request(self.base + "/" + self.fid))["form"]["meals"][0]["options"][0]
        self.assertEqual((old()["name"], old()["nutrition"]["kcal"]), ("Frango com arroz", 540))
        # Um formulário novo que aproveita o antigo leva a versão atual.
        copy = self.ok(self.admin.request(self.base, "POST", {**self.when, "copy_from": self.fid}))["id"]
        self.assertEqual(self.ok(self.admin.request(self.base + "/" + copy))["form"]["meals"][0]["options"][0]["name"], "Frango novo")
        self.ok(self.admin.request(lib + "/" + item["id"], "DELETE"))
        self.assertEqual(old()["name"], "Frango com arroz")
        self.assertEqual(self.ok(self.admin.request(lib + "/import", "POST", {}))["id"], 3)
        self.assertEqual(fixtures.Client().request(lib, "POST", {"kind": "snack", "name": "Y"})["status"], 401)

    def test_email_draft_carries_the_pdf(self):
        import email
        import email.policy
        from pypdf import PdfReader
        meals = [{"name": "Marmita", "options": [{"name": "Frango com arroz"}, {"name": "Salmão no forno"}, {"name": "Massa"}]}]
        view = self.make(meals=meals)
        url, meal = self.base + "/" + self.fid, view["form"]["meals"][0]
        ids = [o["id"] for o in meal["options"]]
        self.assertEqual((self.admin.request(url + "/email")["status"], self.admin.request(url + "/pdf")["status"]), (400, 400))
        self.ok(self.admin.request(url + "/extras", "POST", {"name": "Zé Convidado", "qty": 1, "choices": {meal["id"]: ids[1]}, "note": "sem sal"}))
        self.ok(self.admin.request(url + "/extras", "POST", {"qty": 50, "choices": {meal["id"]: ids[0]}}))
        info = self.ok(self.admin.request(url + "/email"))
        y, m, d = self.when["deliver_on"].split("-")
        self.assertRegex(info["subject"], "^Encomenda .+ - %s/%s/%s$" % (d, m, y))
        self.assertIn("- Frango com arroz: 50\n- Salmão no forno: 1\nTotal: 51", info["body"])
        self.assertNotIn("Massa", info["body"])
        with app.connect() as c:
            order = orders_email.data(c, self.tid, self.fid)
            raw = orders_email.eml(order, orders_email.pdf(order, lambda o: None))
        self.assertTrue(raw.isascii() and raw.startswith(b"X-Unsent: 1") and b"\r\n" not in raw)
        mail = email.message_from_bytes(raw, policy=email.policy.default)
        self.assertEqual(mail["Subject"], info["subject"])
        att = next(mail.iter_attachments())
        self.assertEqual(att.get_filename(), info["filename"])
        text = "\n".join(p.extract_text() for p in PdfReader(io.BytesIO(att.get_content())).pages)
        for want in ("Encomenda de refeições", "Zé Convidado", "sem sal", "Extra 50", "51 marmitas"):
            self.assertIn(want, text)
        self.assertEqual(fixtures.Client().request(url + "/pdf")["status"], 401)

    def test_validation_copy_and_photo(self):
        bad = {**self.when, "closes_on": (datetime.fromisoformat(self.when["deliver_on"]) + timedelta(days=1)).date().isoformat()}
        self.assertEqual(self.admin.request(self.base, "POST", bad)["status"], 400)
        fid = self.ok(self.admin.request(self.base, "POST", self.when))["id"]
        token = self.ok(self.admin.request(self.base + "/" + fid))["form"]["url"].split("t=")[1]
        self.assertEqual(self.ok(self.public("/dados", t=token))["state"], "not_ready")
        buf = io.BytesIO()
        Image.new("RGBA", (1600, 900), (200, 90, 40, 255)).save(buf, "PNG")
        img = self.ok(self.admin.request(self.base + "/images", "POST", {"image": base64.b64encode(buf.getvalue()).decode()}))["id"]
        view = self.make(meals=[{"name": "Marmita", "options": [{"name": "Caril", "image_id": img}]}])
        oid = view["form"]["meals"][0]["options"][0]["id"]
        photo = self.public("/foto", t=self.token, id=oid)
        self.assertEqual((photo["status"], photo["headers"]["Content-Type"]), (200, "image/webp"))
        self.assertEqual(self.public("/foto", t=self.token, id="deadbeef")["status"], 404)
        copy = self.ok(self.admin.request(self.base, "POST", {**self.when, "copy_from": self.fid}))["id"]
        self.assertEqual(self.ok(self.admin.request(self.base + "/" + copy))["form"]["meals"][0]["options"][0]["name"], "Caril")
        self.assertEqual(self.ok(self.admin.request(self.base))["used"][0]["name"], "Caril")
        self.assertEqual(fixtures.Client().request(self.base)["status"], 401)
        # Nomes compridos da biblioteca de ementas (até 200) guardam-se; juntar pratos um a um também.
        form = self.ok(self.admin.request(self.base + "/" + self.fid))["form"]
        for i in range(1, 6):
            form["meals"][0]["options"].append({"id": "prato00%d" % i, "name": ("Prato %d " % i) + "x" * 190})
            form = self.ok(self.admin.request(self.base + "/" + self.fid, "PUT", form))["form"]
        self.assertEqual(len(self.ok(self.public("/dados", t=self.token))["meals"][0]["options"]), 6)
        form["meals"][0]["options"][1]["name"] = "x" * 301
        self.assertEqual(self.admin.request(self.base + "/" + self.fid, "PUT", form)["body"]["error"], "order_text_too_long")
        # A capa do link é o emblema da equipa.
        self.assertFalse(self.ok(self.public("/dados", t=self.token))["emblem"])
        self.assertEqual(self.public("/emblema", t=self.token)["status"], 404)
        with app.connect() as c:
            orders.teams.save_emblem(c, self.tid, base64.b64encode(buf.getvalue()).decode())
        self.assertTrue(self.ok(self.public("/dados", t=self.token))["emblem"])
        self.assertEqual(self.public("/emblema", t=self.token)["headers"]["Content-Type"], "image/png")
        # Fundo branco recortado, branco de dentro intacto, e a cor escura do emblema no topo da capa.
        im = orders.Image.new("RGB", (400, 400), "white")
        d = orders.ImageDraw.Draw(im)
        d.ellipse((40, 40, 360, 360), fill=(240, 200, 40))
        d.rectangle((120, 120, 280, 280), fill=(25, 50, 110))
        d.rectangle((170, 170, 230, 230), fill="white")
        buf = io.BytesIO()
        im.save(buf, "PNG")
        with app.connect() as c:
            orders.teams.save_emblem(c, self.tid, base64.b64encode(buf.getvalue()).decode())
            png = orders.Image.open(io.BytesIO(orders.public_emblem(c, self.token)))
        self.assertEqual(png.getpixel((1, 1))[3], 0)
        self.assertEqual(png.getpixel((png.width // 2, png.height // 2)), (255, 255, 255, 255))
        color = self.ok(self.public("/dados", t=self.token))["color"]
        self.assertGreater(int(color[5:7], 16), int(color[1:3], 16) + 40)
        page = self.public("", t=self.token)
        self.assertEqual(page["status"], 200)


if __name__ == "__main__":
    unittest.main()
