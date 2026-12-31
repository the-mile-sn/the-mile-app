"""Tradução automática (30/12/2026): idiomas ativos, memória, verificações e confirmação."""
import sqlite3
import unittest

import app_translation_auto_v2 as auto
import content_translations_v2 as store


def db():
    c = sqlite3.connect(":memory:")
    c.row_factory = sqlite3.Row
    c.execute("CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT, active INTEGER)")
    c.execute("INSERT INTO users VALUES('admin1','admin',1)")
    c.execute("CREATE TABLE v2_food_library(id TEXT, display_name TEXT, category TEXT, active INTEGER)")
    c.execute("""CREATE TABLE v2_supplement_library(id TEXT, name TEXT, dose TEXT, note TEXT,
                 timing_text TEXT, prescriptions_json TEXT)""")
    c.executemany("INSERT INTO v2_food_library VALUES(?,?,?,1)", [
        ("f1", "Arroz basmati cozido", "Cereais"), ("f2", "Arroz basmati cozido", "Cereais"),
        ("f3", "Iogurte grego 150 g", "Laticínios"), ("f4", "Pão de centeio", "Cereais")])
    c.execute("INSERT INTO v2_supplement_library VALUES('s1','Creatina','5 g','','Ao pequeno-almoço','[]')")
    store.initialize(c)
    auto.initialize(c)
    return c


ADMIN = {"id": "admin1", "role": "admin"}


class AutoTranslationTests(unittest.TestCase):
    def setUp(self):
        self.c = db()
        self.calls = []
        self.answers = {}

        def fake(items, language, terms):
            self.calls.append((language, [i["pt"] for i in items], terms))
            return {i["i"]: self.answers.get(i["pt"], ("ES " + i["pt"], "")) for i in items}
        auto.translate_batch = fake

    def test_inactive_language_is_refused(self):
        with self.assertRaises(ValueError):
            auto.run(self.c, "es", "admin1")

    def test_run_translates_checks_and_flags(self):
        auto.save_settings(self.c, ADMIN, {"languages": ["en", "es"], "auto": True,
                                            "confirm": {"supplement_doses": True, "plan_notes": True, "recipes": False}})
        auto.save_term(self.c, ADMIN, {"source_text": "Pão de centeio", "translations": {"es": "Pan de centeno"}})
        self.answers["Iogurte grego 150 g"] = ("Yogur griego 15 g", "")
        self.answers["Arroz basmati cozido"] = ("Arroz basmati cocido", "")
        result = auto.run(self.c, "es", "admin1")
        self.assertEqual(result["state"], "done")
        # Glossary exact match: not sent to Claude.
        sent = [t for _, texts, _ in self.calls for t in texts]
        self.assertNotIn("Pão de centeio", sent)
        # The same Portuguese is sent once per batch only when not yet in memory.
        view = auto.overview(self.c, ADMIN, "es")
        reasons = {x["source_text"]: x["reason"] for x in view["confirm"]}
        self.assertEqual(reasons["Iogurte grego 150 g"], "numbers")
        self.assertEqual(reasons["5 g"], "dose")
        self.assertEqual(reasons["Ao pequeno-almoço"], "dose")
        ok = store.resolve(self.c, entity_kind="food", entity_id="f1", field_path="display_name",
                           source_text="Arroz basmati cozido", language="es")
        self.assertEqual(ok, {"text": "Arroz basmati cocido", "status": "approved", "language": "es"})
        bad = store.resolve(self.c, entity_kind="food", entity_id="f3", field_path="display_name",
                            source_text="Iogurte grego 150 g", language="es")
        self.assertEqual(bad["language"], "pt")  # the app keeps Portuguese until confirmed
        # English untouched.
        self.assertEqual(self.c.execute("SELECT COUNT(*) FROM v2_content_translations WHERE language='en'").fetchone()[0], 0)
        # A second run sends nothing (flags wait for a person, the rest is approved).
        self.calls.clear()
        auto.run(self.c, "es", "admin1")
        self.assertEqual(self.calls, [])

    def test_memory_reuses_approved_text(self):
        auto.save_settings(self.c, ADMIN, {"languages": ["es"], "auto": True,
                                            "confirm": {"supplement_doses": False, "plan_notes": True, "recipes": False}})
        store.submit(self.c, entity_kind="food", entity_id="f1", field_path="display_name",
                     source_text="Arroz basmati cozido", translated_text="Arroz basmati cocido",
                     actor_id="admin1", language="es")
        store.approve(self.c, entity_kind="food", entity_id="f1", field_path="display_name",
                      source_text="Arroz basmati cozido", reviewer_id="admin1", language="es")
        auto.run(self.c, "es", "admin1")
        sent = [t for _, texts, _ in self.calls for t in texts]
        self.assertNotIn("Arroz basmati cozido", sent)
        row = self.c.execute("""SELECT status,approved_by FROM v2_content_translations
                                WHERE entity_id='f2' AND language='es'""").fetchone()
        self.assertEqual((row["status"], row["approved_by"]), ("approved", "auto:memory"))

    def test_confirm_and_low_risk(self):
        auto.save_settings(self.c, ADMIN, {"languages": ["es"], "auto": True,
                                            "confirm": {"supplement_doses": True, "plan_notes": True, "recipes": False}})
        self.answers["Iogurte grego 150 g"] = ("Yogur griego 15 g", "")
        auto.run(self.c, "es", "admin1")
        view = auto.overview(self.c, ADMIN, "es")
        item = next(x for x in view["confirm"] if x["reason"] == "numbers")
        with self.assertRaises(ValueError):
            auto.confirm(self.c, ADMIN, {"entity_kind": item["entity_kind"], "entity_id": item["entity_id"],
                                         "field_path": item["field_path"], "language": "es",
                                         "expected_source_hash": item["source_hash"],
                                         "translated_text": "Yogur griego 15 g"})
        auto.confirm(self.c, ADMIN, {"entity_kind": item["entity_kind"], "entity_id": item["entity_id"],
                                     "field_path": item["field_path"], "language": "es",
                                     "expected_source_hash": item["source_hash"],
                                     "translated_text": "Yogur griego 150 g"})
        self.assertEqual(auto.confirm_low_risk(self.c, ADMIN, {"language": "es"})["approved"], 2)
        self.assertEqual(auto.overview(self.c, ADMIN, "es")["kpi"]["flagged"], 0)

    def test_personal_plan_note_is_not_sent(self):
        f = {"field_kind": "plan:individual_note", "source_text": "Ligar à Dra. Joana antes do jogo", "personal": []}
        self.assertTrue(auto._looks_personal(f))
        f = {"field_kind": "plan:individual_note", "source_text": "Beber 500 ml de água", "personal": ["Marta"]}
        self.assertFalse(auto._looks_personal(f))
        f["source_text"] = "Marta: evitar lactose"
        self.assertTrue(auto._looks_personal(f))

    def test_settings_validation(self):
        with self.assertRaises(ValueError):
            auto.save_settings(self.c, ADMIN, {"languages": ["fr"], "auto": True,
                                                "confirm": {"supplement_doses": True, "plan_notes": True, "recipes": False}})
        with self.assertRaises(PermissionError):
            auto.save_settings(self.c, {"id": "x", "role": "nutritionist"}, {})


if __name__ == "__main__":
    unittest.main()


class AutoTranslationRoutesTests(unittest.TestCase):
    """WSGI: rotas só de administrador, com sessão e CSRF reais (SQLite descartável)."""
    def setUp(self):
        import os
        from unittest.mock import patch
        import test_app
        self.app = test_app.app
        self.patch = patch.dict(os.environ, {"MILE_BACKOFFICE_TRANSLATIONS_ENABLED": "1", "MILE_APP_TRANSLATIONS_ENABLED": "0"})
        self.patch.start()
        self.addCleanup(self.patch.stop)
        os.environ.pop("ANTHROPIC_API_KEY", None)
        test_app.PortalTest.setUp(self)
        with self.app.connect() as c:
            store.initialize(c)
            c.execute("""INSERT INTO v2_food_library
                (id,source_key,base_name,display_name,category,notes,variant,
                 edible_fraction,kcal,protein_g,carbs_g,fat_g,active,created_at,updated_at)
                VALUES ('food-test',NULL,'Arroz','Arroz branco','Cereais',
                        'Pesar cozido','plain',1,130,2.7,28.2,0.3,1,1,1)""")
            c.commit()

    def test_settings_overview_and_run_without_key(self):
        r = self.admin.request("/api/v2/admin/i18n/auto/settings")
        self.assertEqual(r["status"], 200)
        self.assertEqual(r["body"]["settings"]["languages"], ["en"])
        self.assertFalse(r["body"]["key_configured"])
        body = {"languages": ["en", "es"], "auto": True,
                "confirm": {"supplement_doses": True, "plan_notes": True, "recipes": False}}
        r = self.admin.request("/api/v2/admin/i18n/auto/settings", "POST", body)
        self.assertEqual(r["status"], 200)
        r = self.admin.request("/api/v2/admin/i18n/auto?language=es")
        self.assertEqual(r["status"], 200)
        self.assertGreaterEqual(r["body"]["kpi"]["missing"], 1)
        r = self.admin.request("/api/v2/admin/i18n/auto/run", "POST", {"language": "es"})
        self.assertEqual((r["status"], r["body"]["error"]), (400, "translation_key_missing"))
        r = self.admin.request("/api/v2/admin/i18n/auto/glossary", "POST",
                               {"source_text": "Verde preparação", "translations": {"en": "Preparation green", "es": "Verde preparación"}})
        self.assertEqual(r["status"], 200)
        r = self.admin.request("/api/v2/admin/i18n/auto/settings")
        self.assertEqual(r["body"]["glossary"][0]["translations"]["es"], "Verde preparación")

    def test_csrf_and_anonymous_are_refused(self):
        anon = __import__("test_app").Client()
        self.assertIn(anon.request("/api/v2/admin/i18n/auto/settings")["status"], (401, 403))
        r = self.admin.request("/api/v2/admin/i18n/auto/settings", "POST",
                               {"languages": ["en"], "auto": True, "confirm": {"supplement_doses": True, "plan_notes": True, "recipes": False}},
                               csrf=False)
        self.assertEqual(r["status"], 403)


class WatcherStartTests(unittest.TestCase):
    def test_watcher_starts_with_first_request_only_when_enabled_and_keyed(self):
        import os
        from unittest.mock import patch
        import app as app_module
        calls = []
        with patch.object(auto, "ensure_watcher", lambda connect: calls.append(connect)):
            with patch.dict(os.environ, {"MILE_BACKOFFICE_TRANSLATIONS_ENABLED": "1", "ANTHROPIC_API_KEY": ""}):
                app_module._start_translation_watcher()
            self.assertEqual(calls, [])
            with patch.dict(os.environ, {"MILE_BACKOFFICE_TRANSLATIONS_ENABLED": "0", "ANTHROPIC_API_KEY": "x"}):
                app_module._start_translation_watcher()
            self.assertEqual(calls, [])
            with patch.dict(os.environ, {"MILE_BACKOFFICE_TRANSLATIONS_ENABLED": "1", "ANTHROPIC_API_KEY": "x"}):
                app_module._start_translation_watcher()
            self.assertEqual(calls, [app_module.connect])


class PgConnectionCloseTests(unittest.TestCase):
    def test_pg_connection_can_be_closed(self):
        import app as app_module
        closed = []
        class Raw:
            def close(self): closed.append(True)
        app_module.PgConnection(Raw()).close()
        self.assertEqual(closed, [True])


class ReviewAndBatchTests(unittest.TestCase):
    def setUp(self):
        self.c = db()
        auto.save_settings(self.c, ADMIN, {"languages": ["en", "es"], "auto": True,
                                            "confirm": {"supplement_doses": False, "plan_notes": False, "recipes": False}})
        auto.translate_batch = lambda items, language, terms: {i["i"]: ("ES " + i["pt"], "") for i in items}
        auto.run(self.c, "es", "admin1")

    def test_batches_keep_entities_together(self):
        items = [{"entity_kind": "recipe", "entity_id": k, "n": n} for k, size in (("a", 3), ("b", 4), ("c", 9))
                 for n in range(size)]
        got = auto._batches(items, 5)
        self.assertEqual([[x["entity_id"] for x in b] for b in got],
                         [["a"] * 3, ["b"] * 4, ["c"] * 5, ["c"] * 4])
        self.assertTrue(all(len({x["entity_id"] for x in b}) == 1 for b in got))

    def test_context_is_the_entity_title(self):
        f = [x for x in auto.fields(self.c) if x["entity_kind"] == "supplement"]
        self.assertTrue(f and all(x["context"] == "Creatina" for x in f))

    def test_review_flags_suggestions_and_typos_and_keeps_current_until_confirmed(self):
        seen = []

        def fake(items, language, terms):
            seen.extend(items)
            out = {}
            for i in items:
                if i["pt"] == "Pão de centeio":
                    out[i["i"]] = ("Pan de centeno", "Tradução literal do original", "")
                if i["pt"] == "Arroz basmati cozido":
                    out[i["i"]] = ("", "", "Arroz basmati cozido.")
                if i["pt"] == "Iogurte grego 150 g":
                    out[i["i"]] = ("Yogur griego 15 g", "Números", "")  # numbers differ: ignored
            return out
        auto.review_batch = fake
        result = auto.review(self.c, "es", "admin1")
        self.assertEqual(result["state"], "done")
        self.assertTrue(all("current" in i for i in seen))
        view = auto.overview(self.c, ADMIN, "es")
        reasons = {(x["entity_id"], x["reason"]) for x in view["confirm"]}
        self.assertIn(("f4", "review"), reasons)
        self.assertIn(("f1", "source_typo"), reasons)
        self.assertNotIn("f3", {x["entity_id"] for x in view["confirm"]})
        self.assertEqual(view["review_job"]["state"], "done")
        # Current translation stays live until someone confirms.
        live = store.resolve(self.c, entity_kind="food", entity_id="f4", field_path="display_name",
                             source_text="Pão de centeio", language="es")
        self.assertEqual(live["text"], "ES Pão de centeio")
        # «Manter» closes the suggestion only.
        auto.dismiss(self.c, ADMIN, {"entity_kind": "food", "entity_id": "f1", "field_path": "display_name", "language": "es"})
        with self.assertRaises(LookupError):
            auto.dismiss(self.c, ADMIN, {"entity_kind": "food", "entity_id": "f1", "field_path": "display_name", "language": "es"})
        # A second review does not resend items already waiting.
        seen.clear()
        auto.review(self.c, "es", "admin1")
        self.assertNotIn("Pão de centeio", [i["pt"] for i in seen])


class BadAnswerTests(unittest.TestCase):
    def test_bad_answer_splits_the_batch_and_keeps_going(self):
        calls = []

        def flaky(items, language, terms):
            calls.append(len(items))
            if len(items) > 4:
                raise RuntimeError("translation_bad_answer")
            return {x["i"]: ("T" + x["pt"], "") for x in items}
        items = [{"i": n, "pt": str(n)} for n in range(10)]
        got = auto._ask(flaky, items, "es", [])
        self.assertEqual(sorted(got), list(range(10)))
        self.assertEqual(got[7][0], "T7")
        self.assertGreater(len(calls), 1)

    def test_other_errors_still_stop(self):
        def broken(items, language, terms):
            raise RuntimeError("translation_credits")
        with self.assertRaises(RuntimeError):
            auto._ask(broken, [{"i": 0, "pt": "x"}], "es", [])


class TextsTests(unittest.TestCase):
    def setUp(self):
        self.c = db()
        auto.save_settings(self.c, ADMIN, {"languages": ["en", "es"], "auto": True,
                                            "confirm": {"supplement_doses": False, "plan_notes": False, "recipes": False}})
        auto.translate_batch = lambda items, language, terms: {i["i"]: ("ES " + i["pt"], "") for i in items}
        auto.run(self.c, "es", "admin1")

    def test_lists_by_area_with_search_and_pages(self):
        got = auto.texts(self.c, ADMIN, "es", "food")
        self.assertTrue(got["items"] and all(i["entity_kind"] == "food" for i in got["items"]))
        self.assertTrue(all(i["text"].startswith("ES ") and i["state"] == "approved" for i in got["items"]))
        self.assertIn("food", [a["kind"] for a in got["areas"]])
        found = auto.texts(self.c, ADMIN, "es", "", "centeio")
        self.assertEqual([i["source_text"] for i in found["items"]], ["Pão de centeio"])
        none = auto.texts(self.c, ADMIN, "en", "food")
        self.assertTrue(all(i["state"] == "missing" and i["text"] == "" for i in none["items"]))
        with self.assertRaises(ValueError):
            auto.texts(self.c, ADMIN, "fr")
        with self.assertRaises(ValueError):
            auto.texts(self.c, ADMIN, "es", "nope")

    def test_default_settings_only_ask_on_doubts(self):
        self.assertFalse(any(auto.DEFAULT_SETTINGS["confirm"].values()))


class CheckedAtTests(unittest.TestCase):
    def test_overview_reports_last_automatic_check(self):
        c = db()
        auto._last_check = 1234
        try:
            self.assertEqual(auto.overview(c, ADMIN, "en")["checked_at"], 1234)
        finally:
            auto._last_check = None
