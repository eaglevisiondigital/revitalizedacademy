"""Integrity tests for recovery of a private, exact Netlify static snapshot."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest
import warnings
from zipfile import ZIP_STORED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "recover-locked-deploy.py"
REFERENCE_MANIFEST = ROOT / "config" / "locked-deploy-6b08f18e7db6bef5873e5d1e.json"


class LockedDeployRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="rva-recovery-test-")
        self.addCleanup(self.temporary.cleanup)
        self.work = Path(self.temporary.name)
        self.archive = self.work / "snapshot.zip"
        self.manifest_path = self.work / "manifest.json"
        self.output = self.work / "recovered"
        self.payloads = {
            "portal/index.html": b"<html>Synthetic recovery fixture</html>\n",
            "runtime-config.js": b"window.RVA_PUBLIC_CONFIG={environment:'local'};\n",
        }
        self.entries = [("portal/", b"")] + list(self.payloads.items())
        self.write_archive(self.entries)
        self.manifest = {
            "schema_version": 1,
            "deploy_id": "6b08f18e7db6bef5873e5d1e",
            "archive_sha256": "",
            "archive_bytes": 0,
            "file_count": len(self.payloads),
            "directory_count": 1,
            "total_bytes": sum(len(value) for value in self.payloads.values()),
            "directories": ["portal"],
            "files": [
                {"path": name, "bytes": len(value), "sha256": hashlib.sha256(value).hexdigest()}
                for name, value in sorted(self.payloads.items())
            ],
        }
        self.refresh_archive_binding()

    def write_archive(self, entries):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with ZipFile(self.archive, "w", compression=ZIP_STORED) as archive:
                for entry in entries:
                    name, data = entry[:2]
                    mode = entry[2] if len(entry) == 3 else (
                        stat.S_IFDIR | 0o700 if name.endswith("/") else stat.S_IFREG | 0o600
                    )
                    info = ZipInfo(name)
                    info.create_system = 3
                    info.external_attr = mode << 16
                    archive.writestr(info, data)

    def save_manifest(self):
        self.manifest_path.write_text(json.dumps(self.manifest, sort_keys=True) + "\n")

    def refresh_archive_binding(self):
        data = self.archive.read_bytes()
        self.manifest["archive_sha256"] = hashlib.sha256(data).hexdigest()
        self.manifest["archive_bytes"] = len(data)
        self.save_manifest()

    def run_cli(self, *arguments):
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--manifest", str(self.manifest_path), *map(str, arguments)],
            text=True,
            capture_output=True,
            check=False,
            timeout=15,
        )

    def extract(self):
        return self.run_cli("--archive", self.archive, "--output", self.output)

    def assert_rejected(self, result, message):
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        error = json.loads(result.stderr)
        self.assertEqual(error["status"], "error")
        self.assertIn(message, error["error"])

    def test_reference_manifest_locks_exact_known_deploy(self):
        reference = json.loads(REFERENCE_MANIFEST.read_text())
        self.assertEqual(reference["deploy_id"], "6b08f18e7db6bef5873e5d1e")
        self.assertEqual(reference["archive_sha256"], "8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5")
        self.assertEqual(reference["archive_bytes"], 149054638)
        self.assertEqual(reference["file_count"], 487)
        self.assertEqual(reference["directory_count"], 29)
        self.assertEqual(reference["total_bytes"], 148984420)
        self.assertEqual(len(reference["files"]), 487)
        self.assertEqual(len({item["path"] for item in reference["files"]}), 487)
        self.assertEqual(sum(item["bytes"] for item in reference["files"]), 148984420)
        portal = next(item for item in reference["files"] if item["path"] == "portal/index.html")
        self.assertEqual(portal["sha256"], "9dc05ac090de42b59c8675b0259cc8898949ccb9b46e20f17318a04984cd5871")

    def test_exact_snapshot_extracts_and_verifies_with_deterministic_evidence(self):
        result = self.extract()
        self.assertEqual(result.returncode, 0, result.stderr)
        evidence = json.loads(result.stdout)
        self.assertEqual(evidence["status"], "extracted")
        self.assertTrue(evidence["archive_verified"])
        self.assertEqual(evidence["file_count"], 2)
        self.assertEqual(evidence["directory_count"], 1)
        self.assertEqual(evidence["total_bytes"], self.manifest["total_bytes"])
        self.assertEqual(evidence["trusted_archive_sha256"], self.manifest["archive_sha256"])
        for name, payload in self.payloads.items():
            self.assertEqual((self.output / name).read_bytes(), payload)
        first = self.run_cli("--verify-dir", self.output)
        second = self.run_cli("--verify-dir", self.output)
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(first.stdout, second.stdout)
        self.assertFalse(json.loads(first.stdout)["archive_verified"])
        self.assertEqual(json.loads(first.stdout)["status"], "verified")

    def test_archive_digest_drift_is_rejected_before_output_creation(self):
        with self.archive.open("ab") as source:
            source.write(b"unapproved-change")
        self.assert_rejected(self.extract(), "Archive digest or size")
        self.assertFalse(self.output.exists())

    def test_file_digest_drift_is_rejected_even_when_zip_digest_matches(self):
        self.manifest["files"][0]["sha256"] = "0" * 64
        self.save_manifest()
        self.assert_rejected(self.extract(), "payload integrity mismatch")
        self.assertFalse(self.output.exists())

    def test_existing_output_is_never_overwritten(self):
        self.output.mkdir()
        sentinel = self.output / "keep.txt"
        sentinel.write_text("Preserve existing work")
        self.assert_rejected(self.extract(), "Output already exists")
        self.assertEqual(sentinel.read_text(), "Preserve existing work")
        self.assertEqual(list(self.output.iterdir()), [sentinel])

    def test_unsafe_archive_paths_are_rejected(self):
        for name in ("../escaped.txt", "/absolute.txt", "C:/drive.txt", "portal\\escape.txt", "portal//duplicate.txt", "portal/./dot.txt"):
            with self.subTest(name=name):
                self.write_archive(self.entries + [(name, b"malicious")])
                self.refresh_archive_binding()
                self.assert_rejected(self.extract(), "Unsafe or ambiguous relative path")
                self.assertFalse(self.output.exists())
        self.assertFalse((self.work / "escaped.txt").exists())

    def test_archive_symlink_is_rejected(self):
        entries = [entry for entry in self.entries if entry[0] != "portal/index.html"]
        entries.append(("portal/index.html", self.payloads["portal/index.html"], stat.S_IFLNK | 0o777))
        self.write_archive(entries)
        self.refresh_archive_binding()
        self.assert_rejected(self.extract(), "symlink or special file rejected")
        self.assertFalse(self.output.exists())

    def test_duplicate_archive_entry_is_rejected(self):
        self.write_archive(self.entries + [("runtime-config.js", self.payloads["runtime-config.js"])])
        self.refresh_archive_binding()
        self.assert_rejected(self.extract(), "Duplicate or colliding archive path")
        self.assertFalse(self.output.exists())

    def test_missing_and_extra_archive_entries_are_rejected(self):
        cases = (
            (self.entries[:-1], "file or directory set does not match"),
            (self.entries + [("extra.txt", b"unexpected")], "does not match manifest"),
            (self.entries + [("extra/", b"")], "file or directory set does not match"),
        )
        for entries, message in cases:
            with self.subTest(message=message, count=len(entries)):
                self.write_archive(entries)
                self.refresh_archive_binding()
                self.assert_rejected(self.extract(), message)
                self.assertFalse(self.output.exists())

    def test_crc_corruption_is_rejected_even_after_archive_rebinding(self):
        with ZipFile(self.archive) as source:
            info = source.getinfo("portal/index.html")
            offset = info.header_offset + 30 + len(info.filename.encode()) + len(info.extra)
        data = bytearray(self.archive.read_bytes())
        data[offset] ^= 1
        self.archive.write_bytes(data)
        self.refresh_archive_binding()
        self.assert_rejected(self.extract(), "Bad CRC")
        self.assertFalse(self.output.exists())

    def test_existing_directory_detects_modified_missing_and_extra_files(self):
        self.assertEqual(self.extract().returncode, 0)
        target = self.output / "portal/index.html"
        original = target.read_bytes()
        target.write_bytes(b"unapproved")
        self.assert_rejected(self.run_cli("--verify-dir", self.output), "File integrity mismatch")
        target.unlink()
        self.assert_rejected(self.run_cli("--verify-dir", self.output), "missing manifest")
        target.write_bytes(original)
        (self.output / "unexpected.txt").write_text("extra")
        self.assert_rejected(self.run_cli("--verify-dir", self.output), "Unexpected file")

    def test_existing_directory_does_not_follow_file_symlinks(self):
        self.assertEqual(self.extract().returncode, 0)
        target = self.output / "portal/index.html"
        outside = self.work / "outside.html"
        outside.write_bytes(target.read_bytes())
        target.unlink()
        target.symlink_to(outside)
        self.assert_rejected(self.run_cli("--verify-dir", self.output), "Symlink rejected")
        self.assertEqual(outside.read_bytes(), self.payloads["portal/index.html"])

    def test_symlink_output_ancestor_is_rejected(self):
        actual_parent = self.work / "actual"
        actual_parent.mkdir()
        linked_parent = self.work / "linked"
        linked_parent.symlink_to(actual_parent, target_is_directory=True)
        result = self.run_cli("--archive", self.archive, "--output", linked_parent / "output")
        self.assert_rejected(result, "Symlink paths are not accepted")
        self.assertEqual(list(actual_parent.iterdir()), [])

    def test_existing_directory_extra_empty_directory_is_rejected(self):
        self.assertEqual(self.extract().returncode, 0)
        (self.output / "unexpected").mkdir()
        self.assert_rejected(self.run_cli("--verify-dir", self.output), "Unexpected directory")

    def test_manifest_unsafe_path_and_duplicate_path_are_rejected(self):
        original = self.manifest["files"][0]["path"]
        self.manifest["files"][0]["path"] = "../outside"
        self.save_manifest()
        self.assert_rejected(self.extract(), "Unsafe or ambiguous relative path")
        self.manifest["files"][0]["path"] = original
        self.manifest["files"].append(dict(self.manifest["files"][0]))
        self.save_manifest()
        self.assert_rejected(self.extract(), "Duplicate manifest file path")
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
