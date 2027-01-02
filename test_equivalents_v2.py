import sqlite3
import unittest

import equivalents_v2 as eq
import food_library_v2
import microcycles_v2


def db():
    c = sqlite3.connect(":memory:")
    c.row_factory = sqlite3.Row
    food_library_v2.initialize(c)
    microcycles_v2.initialize(c)
    foods = [
        ("ref", "Acompanhamentos (cozinhado)", 31.0, 138.0),
        ("arroz", "Arroz, cozido", 31.24, 138.8), ("arrozcru", "Arroz (em cru)", 78.1, 347),
        ("basmati", "Arroz basmati, cozido", 28, 125),
        ("massa", "Massa, cozinhada", 29.5776, 149.76), ("massacru", "Arroz/Massa, em cru", 74.6, 353.5),
        ("bcoz", "Batata, cozida", 18.5, 87), ("bass", "Batata, assada", 30.4704, 142.83), ("bcru", "Batata (em cru)", 19.2, 90),
        ("bdass", "Batata doce, assada", 28.3, 123), ("bdcru", "Batata doce (em cru)", 20.1, 86),
        ("gno", "Gnocchi, cozido", 28.3, 133), ("gnocru", "Gnocchi, em cru", 32.566666, 153),
        ("leg", "Leguminosas (grão, feijão, lentilhas)", 13.766666, 103), ("legcru", "Feijão (3 variedades, em cru)", 47.3, 325),
    ]
    for ident, name, carbs, kcal in foods:
        c.execute("""INSERT INTO v2_food_library(id,source_key,base_name,display_name,category,notes,variant,edible_fraction,
            reference_g,kcal,protein_g,carbs_g,fat_g,active,created_at,updated_at) VALUES(?,?,?,?,?,'','plain',1,100,?,0,?,0,1,0,0)""",
                  (ident, ident, name, name, "Acompanhamentos (cozinhado)", kcal, carbs))
    for ident, name in (("d1", "Alcatra grelhada com arroz basmati e feijão encarnado"),
                        ("d2", "Bife de peru grelhado, servido com puré de batata-doce e feijão verde salteado"),
                        ("d3", "Polvo assado com batatas e molho de salsa"),
                        ("d4", "Camarão grelhado com rúcula e manga"),
                        ("d5", "Bife de peru com arroz, batatas rústicas e espinafres")):
        c.execute("INSERT INTO v2_dish_library(id,category,name_pt,name_en,image_filename) VALUES(?,?,?,?,?)",
                  (ident, "Carne", name, "", ""))
    c.execute("INSERT INTO v2_athletes(id,name) VALUES('a1','Ana')") if False else None
    eq.initialize(c)
    return c


class EquivalentsTests(unittest.TestCase):
    def test_rounding_rule(self):
        rule = eq.DEFAULT_SETTINGS
        self.assertEqual(eq.round_grams(41.6, rule), 40)
        self.assertEqual(eq.round_grams(47.5, rule), 50)
        self.assertEqual(eq.round_grams(161.5, rule), 160)
        self.assertEqual(eq.round_grams(2, rule), 5)

    def test_library_matches_the_team_reference_values(self):
        c = db()
        lib = eq.library(c, 100, "carbs")
        by = {s["name"]: s for s in lib["sources"]}
        self.assertEqual(by["Arroz"]["raw_g"], 40)
        self.assertEqual(by["Batata cozida"]["raw_g"], 160)
        self.assertEqual(by["Gnocchi"]["raw_g"], 100)
        self.assertEqual(by["Batata-doce assada"]["cooked_g"], 110)
        self.assertEqual(eq.library(c, 170, "carbs")["sources"][0]["cooked_g"], 170)
        self.assertEqual(len(lib["combos"]), 4)

    def test_energy_basis(self):
        c = db()
        by = {s["name"]: s for s in eq.library(c, 100, "kcal")["sources"]}
        self.assertEqual(by["Massa"]["cooked_g"], 90)

    def test_dish_detection(self):
        c = db()
        dishes = eq.dish_sources(c)
        names = lambda d: [i["name"] for i in dishes[d]["sources"]]
        self.assertEqual(dishes["d1"]["status"], "auto")
        self.assertEqual(names("d1"), ["Arroz basmati", "Leguminosas"])
        self.assertEqual([i["share"] for i in dishes["d1"]["sources"]], [0.5, 0.5])
        self.assertEqual(names("d2"), ["Batata-doce cozida"])  # feijão verde não conta
        self.assertEqual(dishes["d3"]["status"], "pending")  # batata sem preparação
        self.assertEqual(dishes["d4"]["status"], "pending")
        self.assertEqual(names("d5"), ["Arroz", "Batata assada"])

    def test_manual_choice_survives_rename_and_backfill(self):
        c = db()
        arroz = [s["id"] for s in eq.sources(c) if s["name"] == "Arroz"][0]
        bass = [s["id"] for s in eq.sources(c) if s["name"] == "Batata assada"][0]
        eq.save_dish(c, "d3", {"sources": [{"source_id": bass, "share": 1}]}, "u")
        eq.refresh_auto(c, "d3", "Polvo com arroz")
        self.assertEqual(eq.dish_sources(c)["d3"]["status"], "manual")
        eq.save_dish(c, "d4", {"none": True})
        self.assertEqual(eq.dish_sources(c)["d4"]["status"], "none")
        with self.assertRaises(ValueError):
            eq.save_dish(c, "d1", {"sources": [{"source_id": arroz, "share": 0.5}]})

    def test_removing_a_source_returns_its_dishes_to_pending(self):
        c = db()
        leg = [s["id"] for s in eq.sources(c) if s["name"] == "Leguminosas"][0]
        eq.remove_source(c, leg)
        self.assertEqual(eq.dish_sources(c)["d1"]["status"], "pending")


if __name__ == "__main__":
    unittest.main()
