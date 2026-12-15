"""Private profile photos for athletes who do not yet have an app account.

Existing account photos remain in users. The pending photo is moved to the
newly linked account in the same transaction, without creating any accounts.
"""
def initialize(c):
    blob_type = "BYTEA" if hasattr(c, "conn") else "BLOB"
    c.execute("CREATE TABLE IF NOT EXISTS v2_athlete_profile_photos ("
              "athlete_id TEXT PRIMARY KEY REFERENCES v2_athletes(id), "
              "photo " + blob_type + " NOT NULL, photo_mime TEXT NOT NULL)")


def has_pending(c, athlete_id):
    return c.execute("SELECT 1 FROM v2_athlete_profile_photos WHERE athlete_id=?", (athlete_id,)).fetchone() is not None


def pending_ids(c):
    return {row["athlete_id"] for row in c.execute("SELECT athlete_id FROM v2_athlete_profile_photos").fetchall()}


def save_pending(c, athlete_id, photo, mime):
    c.execute("INSERT INTO v2_athlete_profile_photos(athlete_id,photo,photo_mime) VALUES(?,?,?) "
              "ON CONFLICT(athlete_id) DO UPDATE SET photo=excluded.photo,photo_mime=excluded.photo_mime",
              (athlete_id, photo, mime))


def get(c, athlete_id):
    return c.execute("""SELECT ph.photo,ph.photo_mime FROM v2_athlete_profile_photos ph
        JOIN v2_athletes a ON a.id=ph.athlete_id WHERE a.id=? AND a.archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM v2_player_links l WHERE l.athlete_id=a.id)""",
        (athlete_id,)).fetchone()


def attach_to_account(c, athlete_id, user_id):
    row = c.execute("SELECT photo,photo_mime FROM v2_athlete_profile_photos WHERE athlete_id=?", (athlete_id,)).fetchone()
    if not row:
        return
    # This helper is called only after the new account link is inserted.
    result = c.execute("""UPDATE users SET photo=?,photo_mime=? WHERE id=? AND role='player'
        AND photo IS NULL AND EXISTS (SELECT 1 FROM v2_player_links WHERE athlete_id=? AND user_id=?)""",
        (row["photo"], row["photo_mime"], user_id, athlete_id, user_id))
    if result.rowcount == 1:
        c.execute("DELETE FROM v2_athlete_profile_photos WHERE athlete_id=?", (athlete_id,))
