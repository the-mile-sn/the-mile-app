"""Equipas · Suplementação: stock em embalagens, encomendas por partes e anulações."""
import unittest

import test_app as fixtures
import app
import supplements_v2
import team_supply_v2 as supply


class TeamSupplyTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        self.tid, self.other = (self.ok(self.admin.request("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": n}))["id"] for n in ("Sub-19", "Sub-17"))
        with app.connect() as c:
            self.sid = {k: supplements_v2.library_save(c, {"name": n, "dose": d}) for k, n, d in
                        (("crea", "Creatina Marca A", "5 g por dia"), ("omega", "Ómega-3 Marca B", "2 cápsulas"), ("misc", "Suplemento livre", "Conforme protocolo"))}
            c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('at1','Jogador Um','2026-01-01')")
            supply_team = __import__("team_reports_v2")
            supply_team.add_membership(c, self.tid, "at1", "2026-07-01")

    def ok(self, r):
        self.assertIn(r["status"], (200, 201), r["body"])
        return r["body"]

    def call(self, path="", method="GET", body=None, team=None):
        return self.admin.request("/api/v2/team-reports/" + (team or self.tid) + "/supply" + path, method, body)

    def bad(self, code, *args, status=400, **kw):
        r = self.call(*args, **kw)
        self.assertEqual((r["status"], r["body"].get("error")), (status, code), r["body"])

    def pack(self, key="crea", team=None, **over):
        return self.ok(self.call("/products/" + self.sid[key], "PUT", {"package_kind": "frasco", "package_size": "500", "price": "24,50", **over}, team=team))

    def product(self, view, key="crea"):
        return next(p for p in view["products"] if p["supplement_id"] == self.sid[key])

    def order(self, n=6, **over):
        self.pack()
        return self.ok(self.call("/orders", "POST", {"ordered_on": "2026-12-29", "expected_on": "2027-01-04", "supplier": "Fornecedor X",
                                                     "lines": [{"supplement_id": self.sid["crea"], "packages": n}], **over}))

    def test_dose_suggestions_never_guess(self):
        self.assertEqual(supply.parse_dose("5 g por dia"), (5.0, "g"))
        self.assertEqual(supply.parse_dose("2 cápsulas ao almoço"), (2.0, "cáps."))
        self.assertEqual(supply.parse_dose("1 comprimido"), (1.0, "cáps."))
        self.assertEqual(supply.parse_dose("2,5 g"), (2.5, "g"))
        self.assertEqual(supply.parse_dose("200 mg"), (None, None))
        self.assertEqual(supply.parse_dose("Conforme protocolo"), (None, None))

    def test_partial_receipts_and_stock(self):
        view = self.order()
        self.assertEqual((self.product(view)["stock"], self.product(view)["incoming"], self.product(view)["incoming_on"]), (0, 6, "2027-01-04"))
        line, oid = view["orders"][0]["lines"][0]["id"], view["orders"][0]["id"]
        self.assertEqual(view["orders"][0]["lines"][0]["price_cents"], 2450)
        view = self.ok(self.call(f"/orders/{oid}/receive", "POST", {"lines": [{"id": line, "packages": 4, "lot": "L1", "expires_on": "3/2028"}]}))
        p = self.product(view)
        self.assertEqual((p["stock"], p["incoming"], p["expires_on"]), (4, 2, "2028-03"))
        self.bad("supply_receipt_too_many", f"/orders/{oid}/receive", "POST", {"lines": [{"id": line, "packages": 3}]})
        self.bad("empty_supply_receipt", f"/orders/{oid}/receive", "POST", {"lines": [{"id": line, "packages": 0}]})
        self.bad("supply_order_received", f"/orders/{oid}", "DELETE")
        # Um erro a meio não deixa nada gravado.
        self.bad("invalid_supply_expiry", f"/orders/{oid}/receive", "POST", {"lines": [{"id": line, "packages": 2, "expires_on": "13/2028"}]})
        self.assertEqual(self.product(self.ok(self.call()))["stock"], 4)
        # Mudar o preço não altera a encomenda já feita.
        view = self.pack(price="30")
        self.assertEqual(view["orders"][0]["lines"][0]["price_cents"], 2450)
        # Anular a receção devolve as embalagens à encomenda.
        view = self.ok(self.call("/moves/" + view["moves"][0]["id"], "DELETE"))
        self.assertEqual((self.product(view)["stock"], self.product(view)["incoming"]), (0, 6))
        self.assertEqual(self.ok(self.call(f"/orders/{oid}", "DELETE"))["orders"], [])

    def test_exit_by_package_and_undo(self):
        self.pack()
        body = {"supplement_id": self.sid["crea"], "packages": 2, "reason": "Oferta ou amostra", "expires_on": "03/2028"}
        view = self.ok(self.call("/stock", "POST", body))
        pid = self.product(view)["id"]
        view = self.ok(self.call("/exits", "POST", {"product_id": pid}))
        self.assertEqual((self.product(view)["stock"], view["moves"][0]["packages"], view["moves"][0]["reason"]), (1, -1, "Embalagem vazia"))
        out = view["id"]
        self.bad("supply_not_enough", "/exits", "POST", {"product_id": pid, "packages": 2})
        self.bad("supply_undo_used", "/moves/" + view["moves"][1]["id"], "DELETE")
        self.assertEqual(self.product(self.ok(self.call("/moves/" + out, "DELETE")))["stock"], 2)
        view = self.ok(self.call("/exits", "POST", {"product_id": pid, "packages": 2, "reason": "Entregue a jogador", "athlete_id": "at1"}))
        self.assertEqual((self.product(view)["stock"], view["moves"][0]["athlete"], self.product(view)["expires_on"]), (0, "Jogador Um", ""))
        self.assertTrue(self.product(view)["used"])  # a zero, continua na lista
        self.bad("unknown_athlete", "/exits", "POST", {"product_id": pid, "athlete_id": "xx"}, status=404)

    def test_validation(self):
        self.bad("incomplete_supply_product", "/orders", "POST", {"ordered_on": "2026-12-29", "lines": [{"supplement_id": self.sid["misc"], "packages": 1}]})
        self.assertEqual(self.ok(self.call())["products"], [])
        self.pack()
        line = {"supplement_id": self.sid["crea"], "packages": 1}
        self.bad("duplicate_supply_line", "/orders", "POST", {"ordered_on": "2026-12-29", "lines": [line, line]})
        self.bad("empty_supply_order", "/orders", "POST", {"ordered_on": "2026-12-29", "lines": []})
        self.bad("supply_expected_before", "/orders", "POST", {"ordered_on": "2026-12-29", "expected_on": "2026-12-28", "lines": [line]})
        self.bad("invalid_date", "/orders", "POST", {"ordered_on": "ontem", "lines": [line]})
        for n in (0, -1, 1.5, "abc", True, "nan", None):
            self.bad("invalid_supply_packages", "/stock", "POST", {**line, "packages": n})
        self.bad("invalid_supply_size", "/stock", "POST", {"supplement_id": self.sid["misc"], "packages": 1})
        self.bad("unknown_supplement", "/stock", "POST", {"supplement_id": "nao", "packages": 1}, status=404)
        self.assertEqual(self.ok(self.call())["orders"], [])

    def test_teams_are_isolated(self):
        view = self.order()
        oid, pid = view["orders"][0]["id"], self.product(view)["id"]
        empty = self.ok(self.call(team=self.other))
        self.assertEqual((empty["products"], empty["orders"], empty["moves"]), ([], [], []))
        self.assertEqual(len(empty["library"]), 3)
        self.bad("unknown_supply_order", f"/orders/{oid}", "DELETE", team=self.other, status=404)
        self.bad("unknown_supply_product", "/exits", "POST", {"product_id": pid}, team=self.other, status=404)
        self.bad("unknown_team", team="nada", status=404)
        self.assertIsNone(self.product(self.pack(team=self.other, price=""), "crea")["price_cents"])

    def test_deleted_library_item_keeps_history(self):
        self.order()
        self.assertEqual(self.admin.request("/api/v2/supplement-library/" + self.sid["crea"], "DELETE")["status"], 200)
        view = self.ok(self.call())
        self.assertEqual(self.product(view)["name"], "Creatina Marca A")

    def test_requires_admin(self):
        self.assertIn(fixtures.Client().request("/api/v2/team-reports/" + self.tid + "/supply")["status"], (401, 403))


if __name__ == "__main__":
    unittest.main()
