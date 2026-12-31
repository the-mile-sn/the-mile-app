"""Embalagem na base geral: preenchimento único, gravação e início nas equipas."""
import sqlite3
import unittest

import app
import supplement_packages_v2 as packages
import supplements_v2
import test_app as fixtures


class SupplementPackageTests(unittest.TestCase):
    def old_library(self):
        c = sqlite3.connect(":memory:")
        c.row_factory = sqlite3.Row
        c.execute("""CREATE TABLE v2_supplement_library(id TEXT PRIMARY KEY, name TEXT NOT NULL, dose TEXT NOT NULL, moment TEXT NOT NULL,
            rule TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', timing_text TEXT NOT NULL DEFAULT '', image_data TEXT NOT NULL DEFAULT '')""")
        for i, name in enumerate(("Creatina (6d)", "ómega-3  (6D) ", "Creatina", "Outro produto")):
            c.execute("INSERT INTO v2_supplement_library(id,name,dose,moment,rule) VALUES(?,?,'5 g','','daily')", (str(i), name))
        return c

    def test_known_sizes_enter_once_and_never_come_back(self):
        c = self.old_library()
        supplements_v2.library_init(c)
        got = {r["id"]: (r["package_kind"], r["package_size"], r["package_unit"]) for r in supplements_v2.library_list(c)}
        self.assertEqual(got, {"0": ("saco", 300, "g"), "1": ("caixa", 90, "cáps."), "2": ("", None, ""), "3": ("", None, "")})
        supplements_v2.library_save(c, {"id": "0", "name": "Creatina (6d)", "dose": "5 g", "package_size": ""})
        supplements_v2.library_init(c)
        self.assertIsNone(supplements_v2.library_get(c, "0")["package_size"])

    def test_known_table_is_valid(self):
        for name, (kind, size, unit) in packages.KNOWN.items():
            self.assertEqual(packages.parse({"package_kind": kind, "package_size": size, "package_unit": unit}), (kind, size, unit), name)

    def test_save_keeps_or_rejects(self):
        c = self.old_library()
        supplements_v2.library_init(c)
        supplements_v2.library_save(c, {"id": "0", "name": "Creatina (6d)", "dose": "3 g"})  # pedido antigo, sem embalagem
        self.assertEqual(supplements_v2.library_get(c, "0")["package_size"], 300)
        supplements_v2.library_save(c, {"id": "0", "name": "Creatina (6d)", "dose": "3 g", "package_kind": "frasco", "package_size": "2,5", "package_unit": "g"})
        self.assertEqual(supplements_v2.library_get(c, "0")["package_size"], 2.5)
        for bad in ({"package_size": "0"}, {"package_size": "abc"}, {"package_size": "nan"}, {"package_size": True}, {"package_size": 5, "package_unit": "kg"},
                    {"package_size": 5, "package_unit": "g", "package_kind": "pote"}, {"package_size": 2.5, "package_unit": "cáps."}):
            with self.assertRaises(ValueError, msg=bad):
                supplements_v2.library_save(c, {"id": "0", "name": "Creatina (6d)", "dose": "3 g", "package_unit": "g", **bad})

    def test_api_and_team_start_from_the_library(self):
        portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        portal.setUp()
        call = portal.admin.request
        r = call("/api/v2/supplement-library", "POST", {"name": "Omega X", "dose": "2 cápsulas", "package_kind": "caixa", "package_size": "120", "package_unit": "comp."})
        self.assertEqual(r["status"], 200, r["body"])
        sid = r["body"]["id"]
        r = call("/api/v2/supplement-library", "POST", {"name": "Y", "dose": "1", "package_size": "-1", "package_unit": "g"})
        self.assertEqual((r["status"], r["body"]["error"]), (400, "invalid_package_size"))
        mixed = call("/api/v2/supplement-library", "POST", {"name": "Gotas Z", "dose": "5 g", "package_size": "190", "package_unit": "gotas"})["body"]["id"]
        tid = call("/api/v2/team-reports", "POST", {"club": "FC Exemplo", "name": "Sub-19"})["body"]["id"]
        for s in (sid, mixed):
            r = call(f"/api/v2/team-reports/{tid}/supply/stock", "POST", {"supplement_id": s, "packages": 1, "reason": "Já tínhamos"})
            self.assertIn(r["status"], (200, 201), r["body"])
        p = {x["supplement_id"]: x for x in r["body"]["products"]}
        self.assertEqual([p[sid][k] for k in ("package_kind", "package_size", "unit", "dose")], ["caixa", 120, "comp.", 2])
        self.assertEqual([p[mixed][k] for k in ("package_kind", "package_size", "unit", "dose")], ["embalagem", 190, "gotas", None])


if __name__ == "__main__":
    unittest.main()
