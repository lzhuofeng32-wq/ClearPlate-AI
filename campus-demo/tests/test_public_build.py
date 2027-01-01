"""Rebuild the public artifact without starting any service or touching live data."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PublicBuild(unittest.TestCase):
    def test_public_entrypoints_and_cache_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            dst = Path(tmp) / "site"
            cmd = [sys.executable, "-I", "-B", str(ROOT / "tools/build_public.py"),
                   str(ROOT), str(dst), "--revision", "a" * 40]
            subprocess.run(cmd, check=True, capture_output=True)
            manifest = json.loads((dst / "release.json").read_text())
            self.assertEqual(manifest["version"], (ROOT / "VERSION").read_text().strip())
            self.assertEqual(manifest["revision"], "a" * 40)
            for name, digest in manifest["sha256"].items():
                self.assertEqual(hashlib.sha256((dst / name).read_bytes()).hexdigest(), digest)
            for name in ["app.js", "index.html", "tour/index.html"]:
                document = (dst / name).read_text(encoding="utf-8")
                versioned = re.findall(r'''["']([A-Za-z0-9_./-]+)\?v=([a-f0-9]{12})["']''', document)
                self.assertTrue(versioned, name)
                for ref, key in versioned:
                    path = (dst / name).parent / ref
                    self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest()[:12], key, ref)
            viewer = (dst / "tour/index.html").read_text(encoding="utf-8")
            for part in ("upperReturn", "upperPay", "hall.bin?v=", "intro.mp4?v=", "createTrayRoute"):
                self.assertIn(part, viewer)
            app = (dst / "app.js").read_text(encoding="utf-8")
            for part in ("/ops/", "/plates/", "opAuthForm", "localPost("):
                self.assertNotIn(part, app)
            self.assertFalse(any((dst / name).exists() for name in
                                 ("backend", "tools", "var", "tests", ".git", "serve.py")))
            # Never build over an existing release directory.
            again = subprocess.run(cmd, capture_output=True)
            self.assertNotEqual(again.returncode, 0)
            self.assertIn(b"empty output directory", again.stderr)


if __name__ == "__main__":
    unittest.main()
