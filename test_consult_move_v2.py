"""Mudar uma marcação de ficha e juntar fichas (18/12/2026): o registo da consulta, a avaliação
e o formulário vão com a pessoa certa, e nada é apagado."""
import unittest
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import test_app as fixtures

MEASURES = {"weight_kg": 63}


class ConsultMoveTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin
        self.appt = "/api/v2/admin/appointments"
        self.cc = "/api/v2/admin/consult-clients"
        self.cs = "/api/v2/admin/consultations"
        cat = self.admin.request(self.appt + "/catalog")["body"]
        self.service = next(s for s in cat["services"] if s["duration_minutes"] == 45)
        prof = self.admin.request(self.appt + "/professionals", "POST", {
            "name": "Prof Mover", "email": "prof-mover@test.invalid", "active": True,
            "presencial_enabled": True, "online_enabled": True, "service_ids": [self.service["id"]]})
        self.pid = prof["body"]["id"]
        self.day = (datetime.now(ZoneInfo("Europe/Lisbon")).date() + timedelta(days=2)).isoformat()
        self.admin.request(self.appt + "/availability", "POST", {
            "professional_id": self.pid, "date": self.day, "start": "09:00", "end": "13:00"})

    def book(self, start, email, name):
        r = self.admin.request(self.appt + "/bookings", "POST", {
            "professional_id": self.pid, "service_id": self.service["id"], "mode": "online",
            "date": self.day, "start": start, "customer_name": name, "customer_email": email})
        self.assertEqual(r["status"], 201, r)
        return r["body"]["id"]

    def client_of(self, booking):
        ws = self.admin.request(self.cs)["body"]
        return next(u["client_id"] for u in ws["upcoming"] if u["booking_id"] == booking)

    def session_with_assessment(self, booking, note):
        r0 = self.admin.request(f"{self.cs}/bookings/manual/{booking}/start", "POST", {})
        self.assertEqual(r0["status"], 200, r0)
        s = r0["body"]["session"]
        self.admin.request(f"{self.cs}/sessions/{s['id']}", "PUT", {"version": s["version"], "note_text": note})
        r = self.admin.request(f"{self.cs}/sessions/{s['id']}/assessment", "PUT", {"measures": MEASURES})
        self.assertEqual(r["status"], 200, r)
        return s["id"]

    def view(self, client_id):
        v = self.admin.request(f"{self.cs}/clients/{client_id}")
        self.assertEqual(v["status"], 200, v)
        return v["body"]

    def test_move_one_booking_takes_its_session_and_assessment(self):
        b1 = self.book("09:00", "mae@example.pt", "Irmã Um")
        b2 = self.book("10:00", "mae@example.pt", "Irmã Um")
        src = self.client_of(b1)
        self.assertEqual(self.client_of(b2), src)
        sid = self.session_with_assessment(b2, "Nota da irmã dois")
        other = self.admin.request(self.cc, "POST", {"name": "Irmã Dois"})["body"]["id"]
        moved = self.admin.request(self.cc + "/link", "POST", {"kind": "manual", "booking_id": b2, "client_id": other})
        self.assertEqual(moved["status"], 200, moved)
        dst_view = self.view(other)
        item = next(u for u in dst_view["upcoming"] if u["booking_id"] == b2)
        self.assertEqual(item["session_id"], sid)
        self.assertEqual(len(dst_view["assessments"]), 1)
        src_view = self.view(src)
        self.assertEqual([u["booking_id"] for u in src_view["upcoming"]], [b1])
        self.assertEqual(src_view["assessments"], [])
        events = self.admin.request(f"{self.cc}/{src}")["body"]["events"]
        self.assertIn("booking_moved", [e["action"] for e in events])

    def test_move_refused_when_target_has_assessment_that_day(self):
        b1 = self.book("09:00", "um@example.pt", "Pessoa Um")
        b2 = self.book("10:00", "dois@example.pt", "Pessoa Dois")
        self.client_of(b1)   # liga as marcações às fichas
        self.session_with_assessment(b1, "Um")
        self.session_with_assessment(b2, "Dois")
        target = self.client_of(b2)
        r = self.admin.request(self.cc + "/link", "POST", {"kind": "manual", "booking_id": b1, "client_id": target})
        self.assertEqual(r["status"], 400, r)
        self.assertEqual(r["body"]["error"], "assessment_same_day")
        self.assertNotEqual(self.client_of(b1), target)   # nada mudou

    def test_merge_keeps_session_assessment_and_form(self):
        b1 = self.book("09:00", "rita@example.pt", "Rita Sousa")
        src = self.client_of(b1)
        sid = self.session_with_assessment(b1, "Nota importante")
        import app as appmod, consult_forms_v2
        with appmod.connect() as c:
            consult_forms_v2.ensure(c, src, "test")
            c.execute("UPDATE consult_forms SET status='submitted' WHERE client_id=?", (src,))
            c.commit()
        target = self.admin.request(self.cc, "POST", {"name": "Rita Sousa", "email": "rita.nova@example.pt"})["body"]["id"]
        with appmod.connect() as c:
            consult_forms_v2.ensure(c, target, "test")   # destino com formulário por preencher
            c.commit()
        r = self.admin.request(f"{self.cc}/{src}/merge", "POST", {"target_id": target})
        self.assertEqual(r["status"], 200, r)
        v = self.view(target)
        item = next(u for u in v["upcoming"] if u["booking_id"] == b1)
        self.assertEqual(item["session_id"], sid)
        self.assertEqual(len(v["assessments"]), 1)
        self.assertEqual(v["form"]["status"], "submitted")
        with appmod.connect() as c:   # o formulário por preencher não foi apagado: ficou no perfil arquivado
            self.assertEqual(c.execute("SELECT COUNT(*) n FROM consult_forms WHERE client_id IN (?,?)", (src, target)).fetchone()["n"], 2)

    def test_repair_moves_records_left_by_older_merges(self):
        b1 = self.book("09:00", "antiga@example.pt", "Ficha Antiga")
        src = self.client_of(b1)
        sid = self.session_with_assessment(b1, "Registo antigo")
        target = self.admin.request(self.cc, "POST", {"name": "Ficha Antiga"})["body"]["id"]
        self.assertEqual(self.admin.request(f"{self.cc}/{src}/merge", "POST", {"target_id": target})["status"], 200)
        import app as appmod, consult_clients_v2
        with appmod.connect() as c:   # como ficava antes da correção
            c.execute("UPDATE consult_sessions SET client_id=? WHERE id=?", (src, sid))
            c.execute("UPDATE body_assessments SET consult_client_id=? WHERE consult_session_id=?", (src, sid))
            c.commit()
        self.assertIsNone(next(u for u in self.view(target)["upcoming"] if u["booking_id"] == b1)["session_id"])
        with appmod.connect() as c:
            self.assertEqual(consult_clients_v2.repair_merged(c), 1)
            self.assertEqual(consult_clients_v2.repair_merged(c), 0)   # repetível
            c.commit()
        v = self.view(target)
        self.assertEqual(next(u for u in v["upcoming"] if u["booking_id"] == b1)["session_id"], sid)
        self.assertEqual(len(v["assessments"]), 1)


if __name__ == "__main__":
    unittest.main()
