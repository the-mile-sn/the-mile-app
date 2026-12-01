"""Modo do cliente (acompanhamento/wellness): por defeito acompanhamento,
editável só no perfil do backoffice, sem mexer em mais nada da conta."""
import pathlib
import sqlite3
import unittest

from test_app import Client, app
import microcycles_v2


class ServiceModeSchemaTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        microcycles_v2.initialize(self.c)

    def tearDown(self):
        self.c.close()

    def test_existing_and_new_athletes_default_to_acompanhamento(self):
        self.c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('a','A',1)")
        self.c.execute("UPDATE v2_athletes SET service_mode='wellness' WHERE id='a'")
        self.c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('b','B',1)")
        microcycles_v2.initialize(self.c)  # rerun on startup keeps saved values
        modes = dict(self.c.execute("SELECT id,service_mode FROM v2_athletes").fetchall())
        self.assertEqual(modes, {"a": "wellness", "b": "acompanhamento"})

    def test_unknown_values_count_as_acompanhamento(self):
        self.assertEqual(microcycles_v2.normalize_service_mode("wellness"), "wellness")
        for value in (None, "", "Wellness", "outro"):
            self.assertEqual(microcycles_v2.normalize_service_mode(value), "acompanhamento")


class ServiceModeProfileTests(unittest.TestCase):
    def setUp(self):
        for p in app.DATA.glob('pdfs/*'): p.unlink()
        (app.DATA/'mile.sqlite3').unlink(missing_ok=True)
        app.initialize()
        self.admin = Client()
        with app.connect() as c:
            uid = c.execute('SELECT id FROM users WHERE email=?', ('filipesousa@themile.pt',)).fetchone()['id']
            link = app.activation(c, uid)
        self.assertEqual(self.admin.activate(link)['status'], 200)

    def test_profile_reads_saves_and_preserves_mode(self):
        created = self.admin.request('/api/v2/athletes', 'POST', {'name': 'Cliente Wellness', 'username': 'wellnesstest', 'password': 'password-secure-123', 'sex': 'F', 'weight_kg': 64})
        self.assertEqual(created['status'], 201, created)
        base = '/api/v2/athletes/'+created['body']['athlete']['id']+'/profile'
        self.assertEqual(self.admin.request(base)['body']['details']['service_mode'], 'acompanhamento')
        core = {'name': 'Cliente Wellness', 'weight_kg': 64, 'height_cm': None, 'profile_notes': '', 'sex': 'F'}
        saved = self.admin.request(base, 'PUT', {**core, 'service_mode': 'wellness'})
        self.assertEqual(saved['status'], 200, saved)
        self.assertEqual(saved['body']['athlete']['service_mode'], 'wellness')
        # Formulários que não enviam o modo não o apagam.
        self.assertEqual(self.admin.request(base, 'PUT', core)['status'], 200)
        self.assertEqual(self.admin.request(base)['body']['details']['service_mode'], 'wellness')
        invalid = self.admin.request(base, 'PUT', {**core, 'service_mode': 'consulta'})
        self.assertEqual(invalid['status'], 400)
        self.assertEqual(self.admin.request(base)['body']['details']['service_mode'], 'wellness')
        self.assertEqual(self.admin.request(base, 'PUT', {**core, 'service_mode': 'acompanhamento'})['status'], 200)
        self.assertEqual(self.admin.request(base)['body']['details']['service_mode'], 'acompanhamento')

    def test_settings_switch_sends_mode(self):
        dashboard = pathlib.Path("static/admin-dashboard.js").read_text()
        self.assertIn('title:"Modo Wellness"', dashboard)
        self.assertIn('enabled:athlete.service_mode==="wellness"', dashboard)
        self.assertIn('const serviceMode=flags.wellness_mode?"wellness":"acompanhamento";', dashboard)
        self.assertIn("service_mode:serviceMode", dashboard)
        self.assertNotIn("...flags\n    })});", dashboard)


if __name__ == '__main__':
    unittest.main()
