"""Authenticated player language preference; no UI or layout dependency.

The player's preferred language belongs to their own session, never to a
client-supplied athlete ID. Default remains pt-PT. This module does not touch
translations, prescriptions, or account permissions. The player's explicit choice
always overrides the separate initial language configured in the backoffice.
"""


LANGUAGES = ("pt", "en", "es")


def initialize(c):
    import player_language_defaults_v2
    player_language_defaults_v2.initialize(c)
    c.execute("""CREATE TABLE IF NOT EXISTS v2_player_language_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id),
        language TEXT NOT NULL DEFAULT 'pt' CHECK(language IN ('pt','en','es'))
    )""")
    player_language_defaults_v2.allow_languages(c, "v2_player_language_preferences")


def get(c, user_id):
    row = c.execute(
        "SELECT language FROM v2_player_language_preferences WHERE user_id=?",
        (user_id,)).fetchone()
    if row and row["language"] in LANGUAGES:
        return row["language"]
    # No player choice yet: use the backoffice's initial default (PT by default).
    import player_language_defaults_v2
    return player_language_defaults_v2.get(c,user_id) or "pt"


def set_language(c, user_id, language):
    if language not in LANGUAGES:
        raise ValueError("invalid_language")
    c.execute("""INSERT INTO v2_player_language_preferences(user_id,language)
        VALUES(?,?) ON CONFLICT(user_id) DO UPDATE
        SET language=excluded.language""",(user_id,language))
    return language

def selection_available(c, user_id=None):
    """Gate the existing language control by feature flags and optional pilot user."""
    import os
    if (os.environ.get("MILE_PLAYER_LANGUAGE_SELECTION_ENABLED") != "1"
            or os.environ.get("MILE_APP_TRANSLATIONS_ENABLED") != "1"):
        return False
    # When this variable is present, the pilot fails closed for missing,
    # empty or unlisted usernames. Do not infer eligibility from a client input.
    if "MILE_PLAYER_I18N_PILOT_USERNAMES" in os.environ:
        allowed = {
            username.strip().casefold()
            for username in os.environ["MILE_PLAYER_I18N_PILOT_USERNAMES"].split(",")
            if username.strip()
        }
        if not user_id or not allowed:
            return False
        row = c.execute(
            "SELECT username FROM users WHERE id=? AND role='player' AND active=1",
            (user_id,)
        ).fetchone()
        if not row or not row["username"] or row["username"].casefold() not in allowed:
            return False
    import app_content_i18n_v2
    return app_content_i18n_v2.translation_store_available(c)


def spanish_available(c, user_id):
    """Espanhol em piloto: só para os utilizadores em MILE_PLAYER_ES_USERNAMES
    («*» abre a todos). Sem a variável, ninguém vê espanhol."""
    import os
    raw = os.environ.get("MILE_PLAYER_ES_USERNAMES", "").strip()
    if not raw:
        return False
    if raw == "*":
        return True
    allowed = {u.strip().casefold() for u in raw.split(",") if u.strip()}
    row = c.execute("SELECT username FROM users WHERE id=? AND active=1",
                    (user_id,)).fetchone() if user_id else None
    return bool(row and row["username"] and row["username"].casefold() in allowed)


def presentation_language(c, user_id):
    """Never show a mixed-language UI while the content source is unavailable."""
    language = get(c, user_id) if selection_available(c, user_id) else "pt"
    if language == "es" and not spanish_available(c, user_id):
        return "pt"
    return language
