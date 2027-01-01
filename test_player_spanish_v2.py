"""Spanish (es) pilot for the player app. Local SQLite only, no production data."""
import hashlib
import os
import sqlite3
import unittest
from unittest.mock import patch

import app_content_i18n_v2 as i18n
import player_language_defaults_v2 as defaults
import player_language_v2 as lang


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


FLAGS = {"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED": "1",
         "MILE_APP_TRANSLATIONS_ENABLED": "1"}


class SpanishPilotTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        self.c.execute("""CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT,
            role TEXT, active INTEGER)""")
        self.c.execute("""CREATE TABLE v2_content_translations(
            entity_kind TEXT, entity_id TEXT, field_path TEXT, language TEXT,
            source_hash TEXT, translated_text TEXT, status TEXT)""")
        self.c.executemany("INSERT INTO users VALUES (?,?,?,?)", [
            ("u-pilot", "pilotuser", "player", 1),
            ("u-other", "otheruser", "player", 1)])
        lang.initialize(self.c)
        self.c.commit()

    def tearDown(self):
        self.c.close()

    def _put(self, kind, entity_id, path, source, target, language):
        self.c.execute("INSERT INTO v2_content_translations VALUES (?,?,?,?,?,?,?)",
                       (kind, entity_id, path, language, digest(source), target,
                        "approved"))

    def test_spanish_is_closed_without_the_pilot_variable(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("MILE_PLAYER_ES_USERNAMES", None)
            self.assertFalse(lang.spanish_available(self.c, "u-pilot"))

    def test_spanish_pilot_list_and_wildcard(self):
        with patch.dict(os.environ, {"MILE_PLAYER_ES_USERNAMES": " PilotUser , x"}):
            self.assertTrue(lang.spanish_available(self.c, "u-pilot"))
            self.assertFalse(lang.spanish_available(self.c, "u-other"))
            self.assertFalse(lang.spanish_available(self.c, None))
        with patch.dict(os.environ, {"MILE_PLAYER_ES_USERNAMES": "*"}):
            self.assertTrue(lang.spanish_available(self.c, "u-other"))

    def test_saved_spanish_falls_back_to_portuguese_outside_the_pilot(self):
        lang.set_language(self.c, "u-other", "es")
        lang.set_language(self.c, "u-pilot", "es")
        env = dict(FLAGS, MILE_PLAYER_ES_USERNAMES="pilotuser")
        with patch.dict(os.environ, env), \
                patch.object(i18n, "translation_store_available", return_value=True):
            os.environ.pop("MILE_PLAYER_I18N_PILOT_USERNAMES", None)
            self.assertEqual(lang.presentation_language(self.c, "u-pilot"), "es")
            self.assertEqual(lang.presentation_language(self.c, "u-other"), "pt")

    def test_backoffice_initial_spanish_is_accepted(self):
        defaults.set_initial(self.c, "u-pilot", "es")
        self.assertEqual(defaults.get(self.c, "u-pilot"), "es")
        self.assertEqual(lang.get(self.c, "u-pilot"), "es")

    def test_allow_languages_is_a_noop_on_sqlite(self):
        defaults.allow_languages(self.c, "v2_player_language_preferences")
        lang.set_language(self.c, "u-pilot", "es")
        self.assertEqual(lang.get(self.c, "u-pilot"), "es")

    def test_spanish_content_uses_only_spanish_rows(self):
        self._put("recipe", "r1", "name", "Panquecas", "Pancakes", "en")
        self._put("recipe", "r1", "name", "Panquecas", "Tortitas", "es")
        item = {"id": "r1", "name": "Panquecas"}
        with patch.dict(os.environ, {"MILE_APP_TRANSLATIONS_ENABLED": "1"}):
            es = i18n.localise_recipe_summaries(self.c, [dict(item)], language="es")
            en = i18n.localise_recipe_summaries(self.c, [dict(item)], language="en")
            pt = i18n.localise_recipe_summaries(self.c, [dict(item)], language="pt")
        self.assertEqual(es[0]["name"], "Tortitas")
        self.assertEqual(en[0]["name"], "Pancakes")
        self.assertEqual(pt[0]["name"], "Panquecas")

    def test_spanish_content_without_a_row_stays_portuguese(self):
        self._put("recipe", "r1", "name", "Panquecas", "Pancakes", "en")
        with patch.dict(os.environ, {"MILE_APP_TRANSLATIONS_ENABLED": "1"}):
            es = i18n.localise_recipe_summaries(
                self.c, [{"id": "r1", "name": "Panquecas"}], language="es")
        self.assertEqual(es[0]["name"], "Panquecas")


if __name__ == "__main__":
    unittest.main()
