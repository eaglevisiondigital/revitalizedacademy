"""Build the exact synthetic projection on this preview branch only."""
import os
import shutil
import tempfile
from pathlib import Path

from build import HERE, ROOT, make

if __name__ == '__main__':
    if (os.getenv('CONTEXT') not in ('deploy-preview', 'branch-deploy') or
            os.getenv('HEAD') != 'codex/v4-lead-preview-20261224'):
        raise SystemExit('This demonstration is for the isolated preview only.')
    with tempfile.TemporaryDirectory() as scratch:
        source = Path(scratch) / 'public'
        hashes = make(HERE / 'synthetic.json', source)
        shutil.copytree(source, ROOT / 'v4-lead-dist')
        for asset, digest in hashes.items():
            print(digest, asset)
