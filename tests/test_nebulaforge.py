"""Automated tests for NebulaForge server, packaging, and web assets."""

from __future__ import annotations

import json
import sys
import tempfile
import threading
import unittest
import urllib.request
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

import server  # noqa: E402


class TestNebulaForgeServer(unittest.TestCase):
    """Verify HTTP server endpoints, static asset integrity, and ZIP packaging."""

    def test_required_assets_present_and_offline_ready(self) -> None:
        index_html = (ROOT_DIR / "web" / "index.html").read_text(encoding="utf-8")
        self.assertIn("NebulaForge", index_html)
        self.assertNotIn("https://", index_html)
        self.assertNotIn("http://", index_html)

        for rel in server.RELEASE_FILES:
            self.assertTrue((ROOT_DIR / rel).is_file(), f"Missing release file: {rel}")

    def test_http_endpoints(self) -> None:
        httpd = server.create_server(host="127.0.0.1", port=0)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()

        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                payload = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(payload["status"], "ok")
                self.assertEqual(payload["app"], "NebulaForge")
                self.assertEqual(payload["version"], server.VERSION)

            for path in ("/", "/styles.css", "/physics.js", "/audio.js", "/app.js"):
                with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    body = resp.read().decode("utf-8")
                    self.assertGreater(len(body), 50)
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_build_release_zip(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            out_zip = Path(tmpdir) / "nebulaforge-test.zip"
            built = server.build_release_zip(output_path=out_zip)
            self.assertEqual(built, out_zip)
            self.assertTrue(out_zip.is_file())

            with zipfile.ZipFile(out_zip, "r") as zf:
                names = set(zf.namelist())
                prefix = f"nebulaforge-v{server.VERSION}"
                for rel in server.RELEASE_FILES:
                    self.assertIn(f"{prefix}/{rel}", names)


if __name__ == "__main__":
    unittest.main()
