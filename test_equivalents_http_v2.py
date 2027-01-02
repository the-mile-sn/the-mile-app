import unittest

import app
import test_app as fx


class EquivalentsHttpTests(unittest.TestCase):
    def setUp(self):
        fixture = fx.PortalTest(methodName='test_v2_followup_details_and_birthday_do_not_change_access')
        fixture.setUp()
        self.admin = fixture.admin

    def test_library_dishes_and_client_basis(self):
        admin = self.admin
        lib = admin.request('/api/v2/equivalents?amount=170&basis=carbs')
        self.assertEqual(lib['status'], 200, lib)
        self.assertTrue(lib['body']['sources'])
        self.assertEqual(lib['body']['amount_g'], 170)
        with app.connect() as c:
            c.execute("INSERT INTO v2_dish_library(id,category,name_pt,name_en,image_filename) VALUES(?,?,?,?,?)",
                      ('dish-test-1', 'Carne', 'Frango com arroz e feijão', '', ''))
            c.commit()
        dishes = admin.request('/api/v2/equivalents/dishes')
        self.assertEqual(dishes['status'], 200)
        entry = dishes['body']['dishes']['dish-test-1']
        self.assertEqual(entry['status'], 'auto')
        self.assertEqual([s['name'] for s in entry['sources']], ['Arroz', 'Leguminosas'])
        arroz = entry['sources'][0]['source_id']
        saved = admin.request('/api/v2/equivalents/dishes/dish-test-1', 'PUT', {'sources': [{'source_id': arroz, 'share': 1}]})
        self.assertEqual(saved['status'], 200, saved)
        self.assertEqual(saved['body']['dish']['status'], 'manual')
        bad = admin.request('/api/v2/equivalents/dishes/dish-test-1', 'PUT', {'sources': [{'source_id': arroz, 'share': 0.4}]})
        self.assertEqual(bad['status'], 400)
        created = admin.request('/api/v2/athletes', 'POST', {'name': 'Cliente Equivalentes', 'username': 'clienteequiv', 'password': 'password-secure-123', 'sex': 'F', 'weight_kg': 60})
        self.assertEqual(created['status'], 201, created)
        aid = created['body']['athlete']['id']
        profile = admin.request('/api/v2/athletes/' + aid + '/profile')['body']['details']
        self.assertIsNone(profile['equivalents_basis'])
        self.assertEqual(profile['equivalents_basis_default'], 'carbs')
        r = admin.request('/api/v2/athletes/' + aid + '/equivalents-basis', 'PUT', {'basis': 'kcal'})
        self.assertEqual(r['body'], {'basis': 'kcal', 'effective': 'kcal'})
        self.assertEqual(admin.request('/api/v2/athletes/' + aid + '/equivalents-basis', 'PUT', {'basis': 'x'})['status'], 400)
        s = admin.request('/api/v2/equivalents/settings', 'PUT', {'round_step': 5, 'default_basis_consulta': 'carbs'})
        self.assertEqual(s['body']['settings']['round_step'], '5')
        player = fx.Client()
        self.assertEqual(player.request('/api/v2/equivalents')['status'], 401)


if __name__ == '__main__':
    unittest.main()
