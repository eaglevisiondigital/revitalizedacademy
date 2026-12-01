#!/usr/bin/env python3
"""Verify or recover the exact static snapshot from the locked Netlify deploy.

The source archive stays outside the repository. This program never fetches it,
changes an existing output directory, or treats static files as function bundles.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import shutil
import stat
import sys
from typing import BinaryIO
from zipfile import BadZipFile, ZipFile, ZipInfo


DEFAULT_MANIFEST = (
    Path(__file__).resolve().parents[1]
    / "config"
    / "locked-deploy-6b08f18e7db6bef5873e5d1e.json"
)
CHUNK_BYTES = 1024 * 1024
SHA256_PATTERN = re.compile(r"[0-9a-f]{64}\Z")


class RecoveryError(Exception):
    """An integrity or destination check failed without publishing file content."""


def hash_stream(source: BinaryIO) -> tuple[str, int]:
    digest = hashlib.sha256()
    size = 0
    while chunk := source.read(CHUNK_BYTES):
        digest.update(chunk)
        size += len(chunk)
    return digest.hexdigest(), size


def safe_relative_path(value: object) -> str:
    if not isinstance(value, str) or not value:
        raise RecoveryError("File paths must be nonempty relative strings")
    if (
        "\\" in value
        or ":" in value
        or any(ord(char) < 32 or ord(char) == 127 for char in value)
        or PurePosixPath(value).is_absolute()
        or PureWindowsPath(value).drive
        or any(part in ("", ".", "..") for part in value.split("/"))
    ):
        raise RecoveryError("Unsafe or ambiguous relative path")
    return value


def nonnegative_integer(value: object, label: str) -> int:
    if type(value) is not int or value < 0:
        raise RecoveryError(f"Invalid {label}")
    return value


def read_manifest(path: Path) -> tuple[dict, dict[str, dict], set[str], str]:
    raw = path.read_bytes()
    try:
        manifest = json.loads(raw)
    except (ValueError, UnicodeError) as error:
        raise RecoveryError("Manifest is not valid JSON") from error
    if not isinstance(manifest, dict) or manifest.get("schema_version") != 1:
        raise RecoveryError("Unsupported manifest schema")
    if not isinstance(manifest.get("deploy_id"), str) or not re.fullmatch(
        r"[0-9a-f]{24}", manifest["deploy_id"]
    ):
        raise RecoveryError("Invalid deploy ID")
    if not isinstance(manifest.get("archive_sha256"), str) or not SHA256_PATTERN.fullmatch(
        manifest["archive_sha256"]
    ):
        raise RecoveryError("Invalid trusted archive digest")
    archive_bytes = nonnegative_integer(manifest.get("archive_bytes"), "archive size")
    if not archive_bytes:
        raise RecoveryError("Archive size must be positive")
    listed = manifest.get("files")
    directory_list = manifest.get("directories")
    if not isinstance(listed, list) or not isinstance(directory_list, list):
        raise RecoveryError("Manifest must list files and directories")
    files = {}
    for item in listed:
        if not isinstance(item, dict):
            raise RecoveryError("Invalid file entry")
        name = safe_relative_path(item.get("path"))
        if name in files:
            raise RecoveryError("Duplicate manifest file path")
        size = nonnegative_integer(item.get("bytes"), "file size")
        digest = item.get("sha256")
        if not isinstance(digest, str) or not SHA256_PATTERN.fullmatch(digest):
            raise RecoveryError("Invalid file digest")
        files[name] = {"bytes": size, "sha256": digest}
    directories = set()
    for value in directory_list:
        name = safe_relative_path(value)
        if name in directories:
            raise RecoveryError("Duplicate manifest directory path")
        directories.add(name)
    if set(files) & directories:
        raise RecoveryError("Manifest file/directory path collision")
    for name in (*files, *directories):
        for parent in PurePosixPath(name).parents:
            if str(parent) == ".":
                continue
            if str(parent) not in directories:
                raise RecoveryError("Manifest directory closure is incomplete")
    if nonnegative_integer(manifest.get("file_count"), "file count") != len(files):
        raise RecoveryError("Manifest file count mismatch")
    if nonnegative_integer(manifest.get("directory_count"), "directory count") != len(directories):
        raise RecoveryError("Manifest directory count mismatch")
    if nonnegative_integer(manifest.get("total_bytes"), "total size") != sum(
        entry["bytes"] for entry in files.values()
    ):
        raise RecoveryError("Manifest total size mismatch")
    return manifest, files, directories, hashlib.sha256(raw).hexdigest()


def require_no_symlink_ancestors(path: Path) -> Path:
    """Reject link traversal, including in an explicitly selected local path."""
    absolute = Path(os.path.abspath(path))
    for part in (absolute, *absolute.parents):
        if part.is_symlink():
            raise RecoveryError("Symlink paths are not accepted")
    return absolute


def verify_existing_directory(root: Path, files: dict[str, dict], directories: set[str]) -> None:
    root = require_no_symlink_ancestors(root)
    if not root.is_dir():
        raise RecoveryError("Verification directory does not exist")
    found_files = set()
    found_directories = set()
    pending = [root]
    while pending:
        parent = pending.pop()
        with os.scandir(parent) as entries:
            for entry in entries:
                name = safe_relative_path(Path(entry.path).relative_to(root).as_posix())
                if entry.is_symlink():
                    raise RecoveryError(f"Symlink rejected: {name}")
                if entry.is_dir(follow_symlinks=False):
                    if name not in directories:
                        raise RecoveryError(f"Unexpected directory: {name}")
                    found_directories.add(name)
                    pending.append(Path(entry.path))
                elif entry.is_file(follow_symlinks=False):
                    if name not in files:
                        raise RecoveryError(f"Unexpected file: {name}")
                    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
                    with os.fdopen(os.open(entry.path, flags), "rb") as source:
                        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
                            raise RecoveryError(f"Nonregular file rejected: {name}")
                        digest, size = hash_stream(source)
                    if size != files[name]["bytes"] or digest != files[name]["sha256"]:
                        raise RecoveryError(f"File integrity mismatch: {name}")
                    found_files.add(name)
                else:
                    raise RecoveryError(f"Nonregular filesystem entry rejected: {name}")
    if found_files != set(files) or found_directories != directories:
        raise RecoveryError("Directory is missing manifest files or directories")


def inspect_zip_entries(archive: ZipFile, files: dict[str, dict], directories: set[str]) -> dict[str, ZipInfo]:
    found_files = {}
    found_directories = set()
    seen = set()
    for entry in archive.infolist():
        if entry.orig_filename != entry.filename:
            raise RecoveryError("Archive filename was truncated or normalized")
        name = safe_relative_path(entry.filename[:-1] if entry.is_dir() else entry.filename)
        if name in seen:
            raise RecoveryError("Duplicate or colliding archive path")
        seen.add(name)
        mode = stat.S_IFMT(entry.external_attr >> 16)
        if mode not in (0, stat.S_IFREG, stat.S_IFDIR):
            raise RecoveryError(f"Archive symlink or special file rejected: {name}")
        if (entry.is_dir() and mode == stat.S_IFREG) or (not entry.is_dir() and mode == stat.S_IFDIR):
            raise RecoveryError(f"Archive type mismatch: {name}")
        if entry.flag_bits & 1:
            raise RecoveryError("Encrypted archive entries are not supported")
        if entry.is_dir():
            if entry.file_size:
                raise RecoveryError("Archive directory contains data")
            found_directories.add(name)
        else:
            if name not in files or entry.file_size != files[name]["bytes"]:
                raise RecoveryError(f"Archive file does not match manifest: {name}")
            found_files[name] = entry
    if set(found_files) != set(files) or found_directories != directories:
        raise RecoveryError("Archive file or directory set does not match manifest")
    return found_files


def extract_archive(archive_path: Path, output: Path, manifest: dict, files: dict[str, dict], directories: set[str]) -> None:
    output = require_no_symlink_ancestors(output)
    if output.exists():
        raise RecoveryError("Output already exists; choose a fresh directory")
    if not output.parent.is_dir():
        raise RecoveryError("Output parent must already exist")
    archive_path = require_no_symlink_ancestors(archive_path)
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(archive_path, flags), "rb") as source:
        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
            raise RecoveryError("Archive input must be a regular file")
        digest, size = hash_stream(source)
        if digest != manifest["archive_sha256"] or size != manifest["archive_bytes"]:
            raise RecoveryError("Archive digest or size does not match the trusted manifest")
        source.seek(0)
        with ZipFile(source) as archive:
            members = inspect_zip_entries(archive, files, directories)
            # Verify every payload before creating the requested output directory.
            for name, entry in members.items():
                with archive.open(entry) as stream:
                    file_digest, file_size = hash_stream(stream)
                if file_digest != files[name]["sha256"] or file_size != files[name]["bytes"]:
                    raise RecoveryError(f"Archive payload integrity mismatch: {name}")
            output.mkdir(mode=0o700, exist_ok=False)
            try:
                for name in sorted(directories, key=lambda item: (item.count("/"), item)):
                    (output / name).mkdir(mode=0o700, exist_ok=False)
                for name, entry in members.items():
                    destination = output / name
                    require_no_symlink_ancestors(destination)
                    with archive.open(entry) as incoming, destination.open("xb") as outgoing:
                        shutil.copyfileobj(incoming, outgoing, length=CHUNK_BYTES)
                verify_existing_directory(output, files, directories)
            except BaseException:
                # Only this call's freshly created tree is eligible for cleanup.
                shutil.rmtree(output)
                raise


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--archive", type=Path, help="Exact private Netlify download ZIP")
    mode.add_argument("--verify-dir", type=Path, help="Existing extracted snapshot to verify")
    parser.add_argument("--output", type=Path, help="New extraction directory; must not exist")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    args = parser.parse_args(argv)
    if args.archive and args.output is None:
        parser.error("--archive requires --output")
    if args.verify_dir and args.output is not None:
        parser.error("--output is only valid with --archive")
    try:
        manifest, files, directories, manifest_digest = read_manifest(args.manifest)
        if args.archive:
            extract_archive(args.archive, args.output, manifest, files, directories)
        else:
            verify_existing_directory(args.verify_dir, files, directories)
        result = {
            "status": "extracted" if args.archive else "verified",
            "deploy_id": manifest["deploy_id"],
            "manifest_sha256": manifest_digest,
            "trusted_archive_sha256": manifest["archive_sha256"],
            "archive_verified": bool(args.archive),
            "file_count": len(files),
            "directory_count": len(directories),
            "total_bytes": manifest["total_bytes"],
        }
        print(json.dumps(result, sort_keys=True, separators=(",", ":")))
        return 0
    except (RecoveryError, OSError, BadZipFile, RuntimeError) as error:
        print(json.dumps({"status": "error", "error": str(error)}, sort_keys=True, separators=(",", ":")), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
