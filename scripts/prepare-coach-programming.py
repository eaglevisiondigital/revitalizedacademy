#!/usr/bin/env python3
"""Prepare only the coach programming assets from the verified serving source."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "config" / "coach-programming"


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def prepare(baseline, output):
    files = json.loads((PACKAGE / "manifest.json").read_text())["files"]
    if output.exists():
        raise ValueError("Choose a new output directory")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        tree = Path(scratch) / "static"
        for name, hashes in files.items():
            source = baseline / name
            if hashes["before"] is None:
                if source.exists():
                    raise ValueError(f"Expected a new static asset at {name}")
                source = ROOT / name
            elif not source.is_file() or sha256(source) != hashes["before"]:
                raise ValueError(f"Serving source has changed at {name}")

            target = tree / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)

        # git apply can operate on plain files. Keep any enclosing source worktree out.
        subprocess.run(
            ["git", "apply", "--whitespace=nowarn", str(PACKAGE / "serving-source.patch")],
            cwd=tree, check=True, env={**os.environ, "GIT_CEILING_DIRECTORIES": scratch},
        )
        if {p.relative_to(tree).as_posix() for p in tree.rglob("*") if p.is_file()} != set(files):
            raise ValueError("Unexpected paths in the prepared overlay")
        for name, hashes in files.items():
            if sha256(tree / name) != hashes["after"]:
                raise ValueError(f"Candidate checksum mismatch at {name}")
        tree.rename(output)
    print(f"Verified {len(files)} coaching assets in {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, help="verified static files from the release being patched")
    parser.add_argument("output", type=Path, help="new output directory for the changed assets")
    args = parser.parse_args()
    prepare(args.baseline.resolve(), args.output.resolve())
