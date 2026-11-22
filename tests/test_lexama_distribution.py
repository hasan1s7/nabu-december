import contextlib
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.download_lexama_dictionary import EXPECTED_FILES, install, read_manifest, valid_file


class DictionaryDistributionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.body = b"dictionary fixture\x00\xff"
        self.record = {"bytes": len(self.body), "sha256": hashlib.sha256(self.body).hexdigest()}

    def test_manifest_rejects_paths_outside_dictionary(self):
        path = self.root / "manifest.json"
        files = {name: self.record for name in EXPECTED_FILES}
        files["../outside"] = files.pop("words-00.lexdb")
        path.write_text(json.dumps({"files": files}))
        with self.assertRaises(ValueError):
            read_manifest(path)

    def test_manual_install_verifies_bytes_and_keeps_valid_files_on_retry(self):
        source, dest = self.root / "download", self.root / "data"
        source.mkdir()
        (source / "words-00.lexdb").write_bytes(self.body)
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(install(dest, {"words-00.lexdb": self.record}, source_dir=source), 0)
            (source / "words-00.lexdb").unlink()
            self.assertEqual(install(dest, {"words-00.lexdb": self.record}, source_dir=source), 0)
        self.assertTrue(valid_file(dest / "words-00.lexdb", self.record))

    def test_invalid_download_does_not_replace_existing_file(self):
        source, dest = self.root / "download", self.root / "data"
        source.mkdir(); dest.mkdir()
        (source / "words-00.lexdb").write_bytes(b"bad")
        (dest / "words-00.lexdb").write_bytes(b"previous")
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(ValueError):
            install(dest, {"words-00.lexdb": self.record}, source_dir=source)
        self.assertEqual((dest / "words-00.lexdb").read_bytes(), b"previous")

    def test_verify_only_never_downloads_or_writes(self):
        dest = self.root / "absent"
        with patch("subprocess.run") as run, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(install(dest, {"words-00.lexdb": self.record}, verify_only=True), 1)
        run.assert_not_called()
        self.assertFalse(dest.exists())

    def test_symlink_is_not_followed(self):
        dest = self.root / "data"; dest.mkdir()
        outside = self.root / "outside"; outside.write_bytes(self.body)
        (dest / "words-00.lexdb").symlink_to(outside)
        with self.assertRaises(ValueError):
            install(dest, {"words-00.lexdb": self.record}, verify_only=True)
        self.assertEqual(outside.read_bytes(), self.body)


if __name__ == "__main__":
    unittest.main()
