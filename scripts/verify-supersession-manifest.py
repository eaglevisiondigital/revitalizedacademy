"""Check a recovered locked manifest and emit a six-file overlay manifest offline.

Usage: python3 scripts/verify-supersession-manifest.py BASE.json LOCKED_DIR OVERLAY_DIR NEW.json
Run scripts/prepare-signed-supersession.cjs first. This tool cannot publish.
"""
import hashlib
import json
import sys
from pathlib import Path

BASE = '6db565c9c2251f9e287393029af6de5bceb38577771818835b2f7a3f4d48a675'
APPROVED = {
    'member/index.html', 'member/onboarding/index.html', 'member/onboarding/onboarding.js',
    'portal/index.html', 'portal/portal-client-lifecycle.js', 'portal/portal-payment-requests.js',
}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def digest(files):
    return hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()


def main(base, locked, overlay, output):
    files = json.loads(base.read_text())
    require(digest(files) == BASE and len(files) == 718, 'Review changed locked deployment')
    patches = {p.relative_to(overlay).as_posix() for p in overlay.rglob('*') if p.is_file()}
    require(patches == APPROVED and not any(p.is_symlink() for p in overlay.rglob('*')), 'Unexpected overlay')
    proof = Path(__file__).resolve().parents[1] / 'docs/engineering/signed-supersession/interval6/events.json'
    reviewed = json.loads(proof.read_text())[0]
    sql = Path(__file__).resolve().parents[1] / 'supabase/migrations' / reviewed['migration_filename']
    require(hashlib.sha256(sql.read_bytes()).hexdigest() == reviewed['checkout_migration_sha256'], 'Migration drift')
    for name in sorted(APPROVED):
        key = '/' + name
        # Netlify file identifiers use SHA-1. Verify the reviewed bytes with SHA-256 as well.
        require(hashlib.sha1((locked / name).read_bytes()).hexdigest() == files[key], 'Changed input ' + name)
        data = (overlay / name).read_bytes()
        require(hashlib.sha256(data).hexdigest() == reviewed['assets'][name], 'Unverified output ' + name)
        replacement = hashlib.sha1(data).hexdigest()
        require(replacement != files[key], 'Missing overlay ' + name)
        files[key] = replacement
    with output.open('x') as destination:
        json.dump(files, destination, sort_keys=True, indent=2)
    print(json.dumps(dict(locked_deploy='6b1ef661709d1e2115b49331', baseline_sha256=BASE,
                          files=len(files), unchanged=len(files)-len(patches),
                          overlay=sorted(patches), manifest_sha256=digest(files),
                          published=False), indent=2))


if __name__ == '__main__':
    require(len(sys.argv) == 5, __doc__)
    main(*map(Path, sys.argv[1:]))
