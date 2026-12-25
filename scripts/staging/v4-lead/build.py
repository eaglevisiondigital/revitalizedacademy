"""Build only the synthetic lead site, from a reviewed lead projection."""
from pathlib import Path
import argparse
import hashlib
import json
import os

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
LEAD_HASH = '9529cd50e82cb532e41d555c94222858bd142acacfa24f2860c6cd556572cd6f'


def make(source, destination):
    if destination.resolve().is_relative_to(ROOT) or source.resolve().is_relative_to(destination.resolve()):
        raise ValueError('Provide a new isolated output directory outside the repo and fixture')
    data = source.read_bytes()
    if hashlib.sha256(data).hexdigest() != LEAD_HASH:
        raise ValueError('Only the exact synthetic projection is permitted')
    fonts = ROOT / 'assets/fonts/noto-sans'
    assets = {name: HERE / name for name in ('index.html', 'styles.css', 'view.js', 'panorama.svg', '_headers')}
    assets.update({'logo.png': ROOT / 'assets/images/revitalized-logo-dark-approved.png',
                   'noto.woff2': fonts / 'noto-sans-latin-wght-normal.woff2', 'ofl.txt': fonts / 'ofl.txt'})
    result = {'lead.json': data}
    for name, file in assets.items():
        if not file.is_file() or file.is_symlink():
            raise ValueError('Missing or linked asset')
        result[name] = file.read_bytes()
    destination.mkdir(mode=0o700, exist_ok=False)
    for name, raw in result.items():
        (destination / name).write_bytes(raw)
    return {name: hashlib.sha256(raw).hexdigest() for name, raw in result.items()}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('lead', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    print(json.dumps(make(args.lead, args.destination), indent=2))
