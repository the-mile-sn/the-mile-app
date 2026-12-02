import unittest
from team_statistics_v2 import describe, percentile_rank, overview, snapshot


class TeamStatisticsTests(unittest.TestCase):
    def test_empty_and_single(self):
        self.assertIsNone(describe([None])["mean"])
        self.assertIsNone(describe([42])["boxplot"])
        self.assertIsNone(describe([42])["sd"])

    def test_quartiles_and_missing(self):
        s = describe([10, 20, 30, 40, None, float("nan"), True])
        self.assertEqual(s["n"], 4)
        self.assertEqual(s["mean"], 25)
        self.assertEqual(s["boxplot"], [10, 17.5, 25, 32.5, 40])

    def test_ties(self):
        self.assertEqual(percentile_rank([10, 20, 20, 30], 20), 50)

    def test_equal_athlete_weight(self):
        s = overview({"a": [10, 10, 10], "b": [30]})
        self.assertEqual(s["all_assessments"]["mean"], 15)
        self.assertEqual(s["athlete_means"]["mean"], 20)

    def test_positions(self):
        s = snapshot([{"athlete_id": "a", "position": "GR", "value": 50},
                      {"athlete_id": "b", "position": "DC", "value": 40},
                      {"athlete_id": "c", "position": "DC", "value": 30}])
        self.assertEqual(s["squad"]["mean"], 40)
        self.assertEqual(s["positions"]["DC"]["mean"], 35)
        self.assertIsNone(s["individual"]["a"]["position_percentile"])
        self.assertEqual(s["individual"]["b"]["position_percentile"], 75)

    def test_duplicates(self):
        row = {"athlete_id": "a", "position": "GR", "value": 50}
        with self.assertRaises(ValueError):
            snapshot([row, row])


if __name__ == "__main__":
    unittest.main()
