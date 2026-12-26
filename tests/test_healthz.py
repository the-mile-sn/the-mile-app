import io
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import app


def call(path, method="GET"):
    out = {}

    def start_response(status, headers):
        out["status"] = status
        out["headers"] = dict(headers)

    body = b"".join(app.application({
        "REQUEST_METHOD": method, "PATH_INFO": path, "wsgi.input": io.BytesIO(),
        "SERVER_NAME": "test", "SERVER_PORT": "80", "wsgi.url_scheme": "http",
    }, start_response))
    return out["status"], out["headers"], body


class HealthCheckTests(unittest.TestCase):
    def test_ok_when_database_answers(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(app, "DATA", Path(tmp)), \
                mock.patch.object(app, "DATABASE_URL", ""):
            status, headers, body = call("/healthz")
        self.assertTrue(status.startswith("200"))
        self.assertEqual(body, b'{"ok": true}')
        self.assertEqual(headers.get("Cache-Control"), "no-store")

    def test_503_when_database_fails(self):
        with mock.patch.object(app, "connect", side_effect=RuntimeError("db down")), \
                self.assertLogs(level="ERROR"):
            status, _, body = call("/healthz")
        self.assertTrue(status.startswith("503"))
        self.assertEqual(body, b'{"ok": false}')

    def test_only_get_and_head(self):
        status, _, _ = call("/healthz", method="POST")
        self.assertFalse(status.startswith("200"))


if __name__ == "__main__":
    unittest.main()
