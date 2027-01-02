import json
import sqlite3
import unittest

import equivalents_player_v2 as eq


def db():
    c = sqlite3.connect(":memory:")
    c.row_factory = sqlite3.Row
    c.executescript("""
        CREATE TABLE v2_athletes(id TEXT PRIMARY KEY, service_mode TEXT, equivalents_basis TEXT);
        CREATE TABLE v2_food_library(id TEXT PRIMARY KEY, display_name TEXT, category TEXT, carbs_g REAL, kcal REAL, active INTEGER);
        CREATE TABLE v2_equivalent_settings(key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE v2_equivalent_sources(id TEXT PRIMARY KEY, group_key TEXT, name TEXT, cooked_food_id TEXT, raw_food_id TEXT,
            keywords TEXT, sort INTEGER, active INTEGER, created_at INTEGER, updated_at INTEGER);
        CREATE TABLE v2_equivalent_combos(id TEXT PRIMARY KEY, a_source_id TEXT, b_source_id TEXT, sort INTEGER, created_at INTEGER);
        CREATE TABLE v2_dish_library(id TEXT PRIMARY KEY, name_pt TEXT);
        CREATE TABLE v2_dish_carb_sources(dish_id TEXT PRIMARY KEY, status TEXT, sources TEXT, updated_by TEXT, updated_at INTEGER);
    """)
    c.executemany("INSERT INTO v2_food_library VALUES(?,?,?,?,?,1)", [
        ("ref", "Acompanhamentos (cozinhado)", "Acompanhamentos (cozinhado)", 31.9, 149.6),
        ("arroz", "Arroz, cozido", "Acompanhamentos (cozinhado)", 31.24, 138.8),
        ("arrozcru", "Arroz (em cru)", "Acompanhamentos (em cru)", 78.1, 347),
        ("leg", "Leguminosas", "Leguminosas", 13.77, 103),
        ("frango", "Frango", "Carne branca", 0, 110)])
    c.execute("INSERT INTO v2_equivalent_settings VALUES('default_basis_consulta','kcal')")
    c.executemany("INSERT INTO v2_equivalent_sources VALUES(?,?,?,?,?,?,?,?,0,0)", [
        ("s1", "acompanhamentos", "Arroz", "arroz", "arrozcru", "arroz", 0, 1),
        ("s2", "acompanhamentos", "Leguminosas", "leg", None, "feijão", 1, 1),
        ("s3", "acompanhamentos", "Antiga", "arroz", None, "", 2, 0)])
    c.execute("INSERT INTO v2_equivalent_combos VALUES('k','s1','s2',0,0)")
    c.executemany("INSERT INTO v2_dish_carb_sources VALUES(?,?,?,NULL,0)", [
        ("d1", "auto", json.dumps([{"source_id": "s1", "share": 0.5}, {"source_id": "s2", "share": 0.5}])),
        ("d2", "pending", "[]"), ("d3", "none", "[]")])
    c.execute("INSERT INTO v2_dish_library VALUES('d1','Alcatra grelhada com arroz basmati e feijão encarnado, servida com salada')")
    eq.initialize(c)
    c.executemany("INSERT INTO v2_athletes VALUES(?,?,?)", [("a1", "acompanhamento", None), ("a2", "consulta", None), ("a3", "consulta", "carbs")])
    return c


class PlayerEquivalentsTests(unittest.TestCase):
    def test_payload_for_player(self):
        out = eq.payload(db(), "a1", "en")
        self.assertEqual(out["basis"], "carbs")
        self.assertEqual([s["name"] for s in out["sources"]], ["Rice", "Pulses"])
        self.assertEqual(out["sources"][0]["raw"], {"carbs": 78.1, "kcal": 347.0})
        self.assertIn("ref", out["triggers"])
        self.assertIn("arroz", out["triggers"])
        self.assertNotIn("frango", out["triggers"])
        self.assertEqual(out["combos"], [["s1", "s2"]])
        self.assertEqual(set(out["dishes"]), {"d1", "d3"})
        self.assertTrue(out["dishes"]["d3"]["none"])

    def test_basis_follows_client_type_then_own_choice(self):
        c = db()
        self.assertEqual(eq.payload(c, "a2")["basis"], "kcal")
        self.assertEqual(eq.payload(c, "a3")["basis"], "carbs")

    def test_dish_words_protein_and_adjustments(self):
        c = db()
        out = eq.payload(c, "a1")
        d1 = out["dishes"]["d1"]
        self.assertEqual([i.get("label") for i in d1["sources"]], ["Arroz basmati", "Feijão encarnado"])
        self.assertEqual(d1["protein"], "Alcatra")
        self.assertIn("frango", out["proteins"])
        saved = eq.save_adjustment(c, "a1", {"date": "2099-01-05", "meal": "lunch", "dish_id": "d1", "grams": {"s1": 120, "s2": 120}}, "chef", "u")
        self.assertEqual(saved["by"], "chef")
        self.assertEqual(eq.payload(c, "a1")["adjustments"]["2099-01-05|lunch"]["grams"], {"s1": 120.0, "s2": 120.0})
        with self.assertRaises(ValueError):
            eq.save_adjustment(c, "a1", {"date": "2099-01-05", "meal": "lunch", "dish_id": "d1", "grams": {"s3": 10}}, "chef", "u")
        eq.save_adjustment(c, "a1", {"date": "2099-01-05", "meal": "lunch", "reset": True}, "player", "u")
        self.assertEqual(eq.payload(c, "a1")["adjustments"], {})
        self.assertNotIn("label", eq.payload(c, "a1", "en")["dishes"]["d1"]["sources"][0])

    def test_other_languages_use_the_approved_dish_name(self):
        import hashlib, os
        from unittest import mock
        c = db()
        c.execute("""CREATE TABLE v2_content_translations(entity_kind TEXT, entity_id TEXT, field_path TEXT,
            language TEXT, source_hash TEXT, translated_text TEXT, status TEXT)""")
        pt = c.execute("SELECT name_pt FROM v2_dish_library WHERE id='d1'").fetchone()["name_pt"]
        h = hashlib.sha256(pt.encode("utf-8")).hexdigest()
        for lang, text in (("en", "Grilled beef rump with basmati rice and red kidney beans"),
                           ("es", "Cadera de ternera a la plancha con arroz basmati y alubias rojas")):
            c.execute("INSERT INTO v2_content_translations VALUES('dish','d1','name_pt',?,?,?,'approved')", (lang, h, text))
        with mock.patch.dict(os.environ, {"MILE_APP_TRANSLATIONS_ENABLED": "1"}):
            en = eq.payload(c, "a1", "en")["dishes"]["d1"]
            es = eq.payload(c, "a1", "es")["dishes"]["d1"]
        self.assertEqual([i.get("label") for i in en["sources"]], ["Basmati rice", "Red kidney beans"])
        self.assertEqual(en["protein"], "Beef")
        self.assertEqual([i.get("label") for i in es["sources"]], ["Arroz basmati", "Alubias rojas"])
        self.assertEqual(es["protein"], "Ternera")
        # Sem tradução aprovada: nomes genéricos, como antes.
        self.assertNotIn("label", eq.payload(c, "a1", "en")["dishes"]["d1"]["sources"][0])

    def test_protein_is_the_first_meat_or_fish_with_its_cut(self):
        self.assertEqual(eq._protein("Bife do lombo, grelhado, servido com arroz"), "Bife do lombo")
        self.assertEqual(eq._protein("Arroz de pescada e miolo de camarão"), "Pescada e miolo de camarão")
        self.assertEqual(eq._protein("Tamboril e camarão salteados"), "Tamboril e camarão")
        self.assertEqual(eq._protein("Espetadas de peru e camarão com arroz"), "Peru e camarão")
        self.assertEqual(eq._protein("Salada de atum com massa integral, azeitonas e ovo cozido"), "Atum")
        self.assertEqual(eq._protein("Poke bowl de salmão - salmão fumado"), "Salmão")
        self.assertEqual(eq._protein("Prawn and squid stir-fry", eq.PROTEIN_WORDS["en"], "en"), "Prawn and squid")
        self.assertEqual(eq._protein("Grilled fillet steak, served with rice", eq.PROTEIN_WORDS["en"], "en"), "Fillet steak")
        self.assertEqual(eq._protein("Bolonhesa de carne de vaca com esparguete"), "Carne de vaca")
        self.assertEqual(eq._protein("Filetes de pescada no forno"), "Filetes de pescada")
        self.assertIsNone(eq._protein("Sushi (variado s/fritos)"))
        self.assertEqual(eq._protein("Shredded chicken breast with basmati rice", eq.PROTEIN_WORDS["en"]), "Chicken breast")

    def test_missing_tables_return_nothing(self):
        c = sqlite3.connect(":memory:")
        c.row_factory = sqlite3.Row
        self.assertIsNone(eq.payload(c, "a1"))


if __name__ == "__main__":
    unittest.main()
