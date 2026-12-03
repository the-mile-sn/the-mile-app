"""Percentis OMS 2007 (5–19 anos): valores conferidos com as tabelas oficiais da OMS."""
import unittest

import growth_who as g


class GrowthWhoTests(unittest.TestCase):
    def test_tables_loaded_with_who_ranges(self):
        self.assertEqual(g.month_range("bmi", "M"), (61, 228))
        self.assertEqual(g.month_range("hfa", "F"), (61, 228))
        self.assertEqual(g.month_range("wfa", "M"), (61, 120))  # peso só até aos 10 anos
        self.assertEqual(g.lms("bmi", "M", 61), (-0.7387, 15.2641, 0.0839))
        self.assertEqual(g.lms("hfa", "F", 228), (1.0, 163.1548, 0.04009))

    def test_percentiles_match_who_tables(self):
        # Tabela bmi-boys-perc (61 meses): P50 15,264 · P97 18,052 · P3 13,148
        self.assertAlmostEqual(g.reading("bmi", "M", 61, 15.2641)["z"], 0, places=2)
        p97 = g.reading("bmi", "M", 61, 18.052)
        self.assertAlmostEqual(p97["percentile"], 97, delta=0.1)
        self.assertAlmostEqual(g.reading("bmi", "M", 61, 13.148)["percentile"], 3, delta=0.1)
        # Tabela hfa-girls-perc (228 meses): P50 = M = 163,1548
        self.assertAlmostEqual(g.reading("hfa", "F", 228, 163.1548)["percentile"], 50, delta=0.1)

    def test_who_adjustment_beyond_3_sd(self):
        # bmi-boys-z (61 meses): SD3 = 20,166 · SD4 = 22,072 → com o ajuste da OMS, 22,072 dá z = 4
        self.assertAlmostEqual(g.reading("bmi", "M", 61, 22.072)["z"], 4.0, delta=0.01)
        self.assertAlmostEqual(g.reading("bmi", "M", 61, 20.166)["z"], 3.0, delta=0.01)
        # SD3neg = 12,118 · SD4neg = 11,204
        self.assertAlmostEqual(g.reading("bmi", "M", 61, 11.204)["z"], -4.0, delta=0.01)

    def test_age_in_months_and_limits(self):
        self.assertAlmostEqual(g.age_months("2010-01-01", "2015-02-01"), 61.01, places=2)
        self.assertIsNone(g.reading("bmi", "M", 48, 16))  # menos de 5 anos: fora da referência
        self.assertIsNone(g.reading("bmi", "M", 229.6, 22))  # 19 anos: fora
        self.assertIsNone(g.reading("wfa", "F", 132, 35))  # peso acima dos 10 anos: bloqueado
        self.assertIsNone(g.reading("bmi", "", 120, 18))  # sem sexo: não calcula
        self.assertIsNone(g.reading("bmi", "M", 120, None))  # sem valor: não calcula

    def test_classification(self):
        self.assertEqual(g.classify("bmi", 1.5)[1], "watch")
        self.assertEqual(g.classify("bmi", 2.1)[0], "Obesidade (> +2 DP)")
        self.assertEqual(g.classify("bmi", 0)[1], "ok")
        self.assertEqual(g.classify("hfa", -2.5)[0], "Baixa estatura (< −2 DP)")
        self.assertEqual(g.classify("hfa", 3.2)[1], "watch")
        self.assertEqual(g.classify("wfa", 2.5)[1], "watch")

    def test_for_person(self):
        rows = [{"id": "a1", "assessed_on": "2024-01-01", "weight_kg": 40, "height_cm": 150, "bmi": 40 / 1.5 ** 2},
                {"id": "a2", "assessed_on": "2025-01-01", "weight_kg": 46, "height_cm": 158, "bmi": 46 / 1.58 ** 2}]
        out = g.for_person("M", "2011-01-01", rows)
        self.assertEqual([p["id"] for p in out["points"]], ["a1", "a2"])
        self.assertIsNotNone(out["points"][1]["bmi"]["percentile"])
        self.assertFalse(out["indicators"]["wfa"]["available"])  # 13–14 anos: sem peso para a idade
        self.assertTrue(out["indicators"]["hfa"]["curves"])
        self.assertIsNone(g.for_person("M", "1990-01-01", rows))  # adulto
        self.assertIsNone(g.for_person("", "2011-01-01", rows))  # sem sexo


if __name__ == "__main__":
    unittest.main()
