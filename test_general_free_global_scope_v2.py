"""The global rollout is explicit, reversible and independent of plan publication."""
import unittest
from unittest.mock import patch
import general_free_rollout_v2 as scope


class GeneralFreeRolloutTests(unittest.TestCase):
    def test_production_defaults_closed(self):
        with patch.dict("os.environ", {"RENDER_SERVICE_ID": "test"}, clear=True):
            self.assertFalse(scope.eligible("a1"))
            self.assertEqual(scope.filter_colors("a1", ["blue", "general", "free"]), ["blue"])

    def test_pilot_stays_exact_and_case_sensitive(self):
        with patch.dict("os.environ", {"RENDER_SERVICE_ID": "test", scope.SCOPE_KEY: "a1, a2"}, clear=True):
            self.assertTrue(scope.eligible("a1"))
            self.assertTrue(scope.eligible("a2"))
            self.assertFalse(scope.eligible("A1"))
            self.assertFalse(scope.eligible("a3"))
            with self.assertRaisesRegex(ValueError, "special_plan_rollout_pending"):
                scope.require_plan("a3", "Plano livre")
            with self.assertRaisesRegex(ValueError, "invalid_color"):
                scope.require_color("a3", "general")

    def test_explicit_global_rollout_and_reversal(self):
        env = {"RENDER_SERVICE_ID": "test", scope.SCOPE_KEY: "a1", scope.ALL_KEY: "1"}
        with patch.dict("os.environ", env, clear=True):
            for athlete in ("a1", "a2", "future-athlete"):
                self.assertTrue(scope.eligible(athlete))
                self.assertEqual(scope.filter_colors(athlete, ["blue", "general", "free"]), ["blue", "general", "free"])
                scope.require_plan(athlete, "Plano geral")
                scope.require_plan(athlete, "Plano livre")
            for invalid in (None, "", " "):
                self.assertFalse(scope.eligible(invalid))
            with patch.dict("os.environ", {scope.ALL_KEY: "0"}):
                self.assertTrue(scope.eligible("a1"))
                self.assertFalse(scope.eligible("a2"))

    def test_invalid_global_value_does_not_open_scope(self):
        for value in ("true", "*", "", "yes"):
            with patch.dict("os.environ", {"RENDER_SERVICE_ID": "test", scope.ALL_KEY: value}, clear=True):
                self.assertFalse(scope.eligible("a1"))
                scope.require_plan("a1", "Plano azul")
                scope.require_color("a1", "blue")


if __name__ == "__main__":
    unittest.main()
