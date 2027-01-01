"""Self-only language preference, inert until enabled and never a UI change."""
import unittest
from unittest.mock import patch

import test_app as fixtures
import app


class PlayerLanguageSecurityTests(unittest.TestCase):
    def setUp(self):
        self.fixture=fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.fixture.setUp()
        self.admin=self.fixture.admin
        self.players=[]
        for name in ("languageone","languagetwo"):
            created=self.admin.request("/api/v2/athletes","POST",{"name":"Teste idioma "+name})
            self.assertEqual(created["status"],201,created)
            athlete_id=created["body"]["athlete"]["id"]
            access=self.admin.request("/api/v2/athletes/"+athlete_id+"/access",
                "POST",{"username":name,"password":"password-for-language-123"})
            self.assertEqual(access["status"],201,access)
            user=fixtures.Client()
            login=user.request("/api/login","POST",
                {"identifier":name,"password":"password-for-language-123"})
            self.assertEqual(login["status"],200,login)
            self.assertEqual(user.request("/api/me")["status"],200)
            self.players.append(user)

    def tearDown(self):
        self.fixture.tearDown()

    def test_translation_readiness_has_no_http_route_in_any_role(self):
        # Render startup logs replace the former unreachable admin-only API.
        path="/api/v2/admin/translation-readiness"
        for value in ("0","1"):
            with patch.dict(app.os.environ,{"MILE_APP_TRANSLATION_DIAGNOSTIC":value}):
                self.assertEqual(self.admin.request(path)["status"],404)
                self.assertEqual(self.players[0].request(path)["status"],404)
                self.assertEqual(fixtures.Client().request(path)["status"],401)

    def test_spanish_pilot_is_per_user_and_falls_back_to_portuguese(self):
        first,second=self.players
        env={"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
             "MILE_APP_TRANSLATIONS_ENABLED":"1",
             "MILE_PLAYER_ES_USERNAMES":"languageone"}
        with patch.dict(app.os.environ,env), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            app.os.environ.pop("MILE_PLAYER_I18N_PILOT_USERNAMES",None)
            self.assertEqual(first.request("/api/v2/player/preferences")["body"]["languages"],
                             ["pt","en","es"])
            self.assertEqual(second.request("/api/v2/player/preferences")["body"]["languages"],
                             ["pt","en"])
            self.assertEqual(second.request("/api/v2/player/preferences",
                "PUT",{"language":"es"})["status"],400)
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"es"})["status"],200)
            self.assertEqual(first.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"es")
        # Pilot closed again: the saved Spanish choice shows Portuguese, never a mix.
        env.pop("MILE_PLAYER_ES_USERNAMES")
        with patch.dict(app.os.environ,env), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            app.os.environ.pop("MILE_PLAYER_ES_USERNAMES",None)
            self.assertEqual(first.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"pt")
            self.assertEqual(first.request("/api/v2/player/preferences")["body"]["language"],"pt")

    def test_pilot_username_gate_keeps_other_players_in_portuguese(self):
        first,second=self.players
        with patch.dict(app.os.environ,{
                "MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                "MILE_APP_TRANSLATIONS_ENABLED":"1",
                "MILE_PLAYER_I18N_PILOT_USERNAMES":" LaNgUaGeOnE "}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":True,"languages":["pt","en"]})
            self.assertEqual(second.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":False,"languages":["pt","en"]})
            self.assertEqual(second.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["status"],404)
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["status"],200)
            self.assertEqual(first.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"en")
            self.assertEqual(second.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"pt")
        # Even a previously saved 'en' preference must fall back to PT if
        # the account is later excluded from the allowed pilot.
        with patch.dict(app.os.environ,{
                "MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                "MILE_APP_TRANSLATIONS_ENABLED":"1",
                "MILE_PLAYER_I18N_PILOT_USERNAMES":"languagetwo"}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            self.assertEqual(first.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"pt")
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":False,"languages":["pt","en"]})
            self.assertEqual(second.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":True,"languages":["pt","en"]})
        with patch.dict(app.os.environ,{
                "MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                "MILE_APP_TRANSLATIONS_ENABLED":"1",
                "MILE_PLAYER_I18N_PILOT_USERNAMES":""}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            for client in (first,second):
                self.assertEqual(client.request("/api/v2/player/preferences")["body"],
                                 {"language":"pt","enabled":False,"languages":["pt","en"]})
                self.assertEqual(client.request("/api/v2/player/me")["body"]
                                 ["player"]["language"],"pt")

    def test_admin_initial_language_is_used_only_before_player_selection(self):
        first,second=self.players
        with app.connect() as c:
            first_id=c.execute("SELECT id FROM users WHERE username=?",("languageone",)).fetchone()["id"]
            second_id=c.execute("SELECT id FROM users WHERE username=?",("languagetwo",)).fetchone()["id"]
            import player_language_defaults_v2 as defaults
            defaults.set_initial(c,first_id,"en")
            self.assertEqual(defaults.get(c,first_id),"en")
            self.assertEqual(defaults.get(c,second_id),"pt")
            self.assertEqual(c.execute("SELECT COUNT(*) AS n FROM v2_player_language_preferences").fetchone()["n"],0)
            c.commit()
        with patch.dict(app.os.environ,{
                "MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                "MILE_APP_TRANSLATIONS_ENABLED":"1",
                "MILE_PLAYER_I18N_PILOT_USERNAMES":"languageone,languagetwo"}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                {"language":"en","enabled":True,"languages":["pt","en"]})
            self.assertEqual(second.request("/api/v2/player/preferences")["body"],
                {"language":"pt","enabled":True,"languages":["pt","en"]})
            self.assertEqual(first.request("/api/v2/player/me")["body"]["player"]["language"],"en")
            # Explicit player choice of PT overrides the admin EN default.
            self.assertEqual(first.request("/api/v2/player/preferences","PUT",{"language":"pt"})["status"],200)
            with app.connect() as c:
                import player_language_defaults_v2 as defaults
                defaults.set_initial(c,first_id,"en")
                self.assertEqual(defaults.get(c,first_id),"en")
                c.commit()
            self.assertEqual(first.request("/api/v2/player/preferences")["body"]["language"],"pt")
            self.assertEqual(first.request("/api/v2/player/me")["body"]["player"]["language"],"pt")
            self.assertEqual(second.request("/api/v2/player/preferences","PUT",{"language":"en"})["status"],200)
            self.assertEqual(second.request("/api/v2/player/me")["body"]["player"]["language"],"en")
        # Disabled release flags always preserve the safe Portuguese presentation.
        with patch.dict(app.os.environ,{"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"0"}):
            self.assertEqual(second.request("/api/v2/player/me")["body"]["player"]["language"],"pt")

    def test_english_food_search_is_authenticated_and_locale_scoped(self):
        first,second=self.players
        fake={"id":"food-test","display_name":"White rice","variant":"",
              "kcal":130,"protein_g":2.7,"carbs_g":28,"fat_g":0.3,
              "note":""}
        with patch.dict(app.os.environ,{
                "MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                "MILE_APP_TRANSLATIONS_ENABLED":"1"}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True), \
             patch("app_content_i18n_v2.search_approved_food_names",
                   return_value=[fake]) as resolver:
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["status"],200)
            response=first.request(
                "/api/v2/player/consumption-foods?q=white")
            self.assertEqual(response["status"],200,response)
            self.assertEqual(response["body"]["foods"],[fake])
            resolver.assert_called_once()
            resolver.reset_mock()
            other=second.request("/api/v2/player/consumption-foods?q=white")
            self.assertEqual(other["status"],200,other)
            resolver.assert_not_called()
            self.assertEqual(self.admin.request(
                "/api/v2/player/consumption-foods?q=white")["status"],403)
            self.assertEqual(fixtures.Client().request(
                "/api/v2/player/consumption-foods?q=white")["status"],401)

    def test_preference_is_self_only_default_pt_and_release_gated(self):
        first,second=self.players
        with patch.dict(app.os.environ,
                        {"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"0"}):
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":False,"languages":["pt","en"]})
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["status"],404)
            self.assertEqual(first.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"pt")
        with patch.dict(app.os.environ,
                        {"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                         "MILE_APP_TRANSLATIONS_ENABLED":"0"}):
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":False,"languages":["pt","en"]})
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["status"],404)
        with patch.dict(app.os.environ,
                        {"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                         "MILE_APP_TRANSLATIONS_ENABLED":"1"}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=False):
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":False,"languages":["pt","en"]})
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["status"],404)
        with patch.dict(app.os.environ,
                        {"MILE_PLAYER_LANGUAGE_SELECTION_ENABLED":"1",
                         "MILE_APP_TRANSLATIONS_ENABLED":"1"}), \
             patch("app_content_i18n_v2.translation_store_available",
                   return_value=True):
            self.assertEqual(first.request("/api/v2/player/preferences")["body"],
                             {"language":"pt","enabled":True,"languages":["pt","en"]})
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"},csrf=False)["status"],403)
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"fr"})["status"],400)
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en","athlete_id":"other"})["status"],400)
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"en"})["body"]["language"],"en")
            self.assertEqual(first.request("/api/v2/player/me")["body"]
                             ["player"]["language"],"en")
            self.assertEqual(second.request("/api/v2/player/preferences")["body"]
                             ["language"],"pt")
            with app.connect() as c:
                self.assertEqual(c.execute(
                    "SELECT COUNT(*) AS n FROM v2_player_language_preferences"
                    ).fetchone()["n"],1)
            self.assertEqual(first.request("/api/v2/player/preferences",
                "PUT",{"language":"pt"})["status"],200)
            self.assertEqual(first.request("/api/v2/player/preferences")["body"]
                             ["language"],"pt")
            self.assertEqual(fixtures.Client().request(
                "/api/v2/player/preferences")["status"],401)
            self.assertEqual(self.admin.request(
                "/api/v2/player/preferences")["status"],403)


if __name__ == "__main__":
    unittest.main()
