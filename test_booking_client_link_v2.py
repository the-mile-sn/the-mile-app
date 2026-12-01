"""Marcar consulta a partir de um cliente (01/12/2026): a marcação interna fica
logo ligada ao perfil de Consulta, mesmo sem email nem coincidência de nome."""
import pathlib
import unittest

import test_appointments_bookings_v2 as base_tests


class BookingClientLinkTests(unittest.TestCase):
    def setUp(self):
        self.base = base_tests.ManualBookingsTests(methodName="setUp")
        self.base.setUp()
        self.admin = self.base.admin

    def tearDown(self):
        self.base.portal.tearDown()

    def test_booking_from_consult_client_is_linked_even_without_email(self):
        cid = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'Marta Consulta'})['body']['id']
        made = self.base.req("/bookings", "POST", self.base.payload(customer_email="", customer_name="Outro nome",
                                                                    consult_client_id=cid))
        self.assertEqual(made["status"], 201, made)
        self.assertEqual(made["body"]["consult_client_id"], cid)
        client = self.admin.request('/api/v2/admin/consult-clients/'+cid)['body']
        self.assertEqual([b["id"] for b in client["bookings"]], [made["body"]["id"]])

    def test_unknown_client_cancels_the_booking(self):
        bad = self.base.req("/bookings", "POST", self.base.payload(consult_client_id="nao-existe"))
        self.assertEqual(bad["status"], 404)
        self.assertEqual(self.base.req("/bookings?from=2000-01-01&to=2100-01-01&status=all")["body"].get("bookings", []), [])

    def test_athlete_gets_consult_profile_for_booking_and_stays_acompanhamento(self):
        created = self.admin.request('/api/v2/athletes', 'POST', {'name': 'Rui Jogador', 'username': 'ruijogador',
                                                                  'password': 'password-secure-123', 'sex': 'M', 'weight_kg': 75})
        aid = created['body']['athlete']['id']
        first = self.admin.request('/api/v2/athletes/'+aid+'/consult-profile', 'POST', {})
        self.assertEqual(first['status'], 200, first)
        again = self.admin.request('/api/v2/athletes/'+aid+'/consult-profile', 'POST', {})
        self.assertEqual(again['body']['consult_client_id'], first['body']['consult_client_id'])
        details = self.admin.request('/api/v2/athletes/'+aid+'/profile')['body']['details']
        self.assertEqual(details['service_mode'], 'acompanhamento')
        self.assertEqual(details['consult_client_id'], first['body']['consult_client_id'])

    def test_ui_contract(self):
        bookings = pathlib.Path("static/admin-appointments-bookings.js").read_text()
        consult = pathlib.Path("static/admin-consult-clients.js").read_text()
        dashboard = pathlib.Path("static/admin-dashboard.js").read_text()
        self.assertIn('get("client")', bookings)
        self.assertIn("data.consult_client_id=linkedClient.id", bookings)
        self.assertIn('"/admin-appointments?new=1&client="', consult)
        self.assertIn('"/consult-profile"', dashboard)


if __name__ == "__main__":
    unittest.main()
