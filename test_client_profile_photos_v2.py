import pathlib
import sqlite3
import unittest
import athlete_profile_photo_v2 as photos
import microcycles_v2


class ClientProfilePhotos(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:")
        self.c.row_factory=sqlite3.Row
        self.c.execute("PRAGMA foreign_keys=ON")
        self.c.execute("CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT, photo BLOB, photo_mime TEXT)")
        microcycles_v2.initialize(self.c)
        self.c.executemany("INSERT INTO v2_athletes(id,name,created_at) VALUES(?,?,1)",[("a","Client A"),("b","Client B")])
        self.c.commit()

    def tearDown(self):
        self.c.close()

    def test_unlinked_upload_replace_and_metadata(self):
        photos.save_pending(self.c,"a",b"old","image/png")
        photos.save_pending(self.c,"a",b"new","image/webp")
        self.assertEqual(bytes(photos.get(self.c,"a")["photo"]),b"new")
        self.assertTrue(photos.has_pending(self.c,"a"))
        self.assertEqual(photos.pending_ids(self.c),{"a"})
        self.assertIsNone(photos.get(self.c,"b"))
        self.assertEqual(self.c.execute("SELECT count(*) FROM users").fetchone()[0],0)
        microcycles_v2.initialize(self.c)
        self.assertEqual(bytes(photos.get(self.c,"a")["photo"]),b"new")

    def test_link_moves_photo_and_preserves_other_account(self):
        photos.save_pending(self.c,"a",b"client","image/png")
        self.c.execute("INSERT INTO users VALUES('u','player',NULL,NULL)")
        self.c.execute("INSERT INTO users VALUES('existing','player',?,'image/jpeg')",(b"existing",))
        self.c.execute("INSERT INTO v2_player_links VALUES('u','a',1)")
        photos.attach_to_account(self.c,"a","u")
        self.assertFalse(photos.has_pending(self.c,"a"))
        self.assertEqual(self.c.execute("SELECT photo,photo_mime FROM users WHERE id='u'").fetchone()[:],(b"client","image/png"))
        self.assertEqual(self.c.execute("SELECT photo FROM users WHERE id='existing'").fetchone()[0],b"existing")

    def test_archived_and_wrong_account_do_not_expose_or_move(self):
        photos.save_pending(self.c,"a",b"private","image/png")
        self.c.execute("UPDATE v2_athletes SET archived_at=1 WHERE id='a'")
        self.assertIsNone(photos.get(self.c,"a"))
        self.c.execute("INSERT INTO users VALUES('wrong','player',NULL,NULL)")
        photos.attach_to_account(self.c,"a","wrong")
        self.assertTrue(photos.has_pending(self.c,"a"))
        self.assertIsNone(self.c.execute("SELECT photo FROM users WHERE id='wrong'").fetchone()[0])

    def test_existing_linked_photo_not_overwritten(self):
        photos.save_pending(self.c,"a",b"pending","image/png")
        self.c.execute("INSERT INTO users VALUES('u','player',?,'image/jpeg')",(b"existing",))
        self.c.execute("INSERT INTO v2_player_links VALUES('u','a',1)")
        photos.attach_to_account(self.c,"a","u")
        self.assertEqual(self.c.execute("SELECT photo FROM users").fetchone()[0],b"existing")
        self.assertIsNone(photos.get(self.c,"a"))

    def test_private_route_and_ui_contract(self):
        app=pathlib.Path("app.py").read_text()
        route=app.split("and path.endswith('/profile-photo')",1)[1].split("and path.endswith('/profile')",1)[0]
        self.assertIn("admin(user)",route)
        self.assertIn("athlete_profile_photo_v2.get",route)
        self.assertIn("athlete_profile_photo_v2.attach_to_account(c,aid,uid)",app)
        self.assertIn("athlete_profile_photo_v2.attach_to_account",pathlib.Path("consult_app_link_v2.py").read_text())
        js=pathlib.Path("static/admin-dashboard.js").read_text()
        self.assertIn("photoControl.disabled=!playerDetails;",js)
        self.assertIn("/profile-photo?thumb=1",js)
