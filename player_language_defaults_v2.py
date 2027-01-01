"""Backoffice-owned initial language (never the player's own chosen preference).

Two services share this table; the backoffice writes the starting language,
the player app reads it only if no explicit player preference exists.
"""


LANGUAGES = ("pt", "en", "es")


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_player_language_defaults (
        user_id TEXT PRIMARY KEY REFERENCES users(id),
        language TEXT NOT NULL DEFAULT 'pt' CHECK(language IN ('pt','en','es'))
    )""")
    allow_languages(c, "v2_player_language_defaults")


def allow_languages(c, table):
    """Bases já existentes (Postgres): alarga o CHECK de língua para aceitar o espanhol.

    Corre à parte, com um tempo máximo de espera curto: se a tabela estiver ocupada,
    desiste sem bloquear o arranque e tenta de novo no arranque seguinte.
    """
    if not hasattr(c, "conn") or table not in (
            "v2_player_language_defaults", "v2_player_language_preferences",
            "v2_chef_links", "v2_chef_language_preferences"):
        return
    try:
        c.commit()
        rows = c.execute("""SELECT conname, pg_get_constraintdef(oid) AS def
            FROM pg_constraint WHERE conrelid=to_regclass(?) AND contype='c'""",
            (table,)).fetchall()
        old = [r["conname"] for r in rows if "language" in r["def"] and "'es'" not in r["def"]]
        if not old:
            return
        c.execute("SET LOCAL lock_timeout = '3s'")
        for name in old:
            c.execute('ALTER TABLE ' + table + ' DROP CONSTRAINT "' + name.replace('"', '') + '"')
        c.execute("ALTER TABLE " + table + " ADD CONSTRAINT " + table +
                  "_language_check CHECK (language IN ('pt','en','es'))")
        c.commit()
    except Exception:
        try:
            c.rollback()
        except Exception:
            pass


def get(c, user_id):
    if not user_id:
        return None
    row = c.execute(
        "SELECT language FROM v2_player_language_defaults WHERE user_id=?",
        (user_id,)).fetchone()
    return row["language"] if row and row["language"] in LANGUAGES else "pt"


def set_initial(c, user_id, language):
    if type(language) is not str or language not in LANGUAGES:
        raise ValueError("invalid_initial_language")
    c.execute("""INSERT INTO v2_player_language_defaults(user_id,language)
        VALUES(?,?) ON CONFLICT(user_id) DO UPDATE
        SET language=excluded.language""", (user_id, language))
    return language
