"""Convite de administrador (19/12/2026): emails com a letra «s» eram recusados (expressão mal escrita)."""
import unittest

import test_app as fixtures


class AdminInviteTests(unittest.TestCase):
    def setUp(self):
        self.portal = fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin = self.portal.admin

    def test_invite_accepts_ordinary_emails_and_rejects_bad_ones(self):
        ok = self.admin.request("/api/admins", "POST", {"name": "Sara Sousa", "email": "sara.sousa@themile.pt"})
        self.assertIn(ok["status"], (200, 201), ok)
        self.assertTrue(ok["body"]["activation_url"])
        for bad in ("sem-arroba", "a b@x.pt", "x@semponto"):
            r = self.admin.request("/api/admins", "POST", {"name": "Teste", "email": bad})
            self.assertEqual(r["status"], 400, bad)


if __name__ == "__main__":
    unittest.main()
