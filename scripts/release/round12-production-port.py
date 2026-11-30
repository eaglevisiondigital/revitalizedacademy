#!/usr/bin/env python3
"""Generate a feature-only Round 12 patch against the opening production head."""

import argparse
import json
from pathlib import Path
import re
import subprocess


PRODUCTION_HEAD = '79debed92925b920f9052d9c522a796bbf929223'
H9_PREDECESSOR = '8dc2e5bb64fd6294c07d9fcfc8f3d9d05f63bc19'
PORTAL_INDEX = 'portal/index.html'
PRODUCTION_MANIFEST = 'config/production-public-files.json'
PRODUCTION_BUILD = 'scripts/build-production-vitality.cjs'
PORTAL_ASSETS = {
    'portal/portal-advocate-booking.css',
    'portal/portal-advocate-booking.js',
    'portal/portal-scheduling-setup.css',
    'portal/portal-scheduling-setup.js',
    'portal/scheduling-session.js',
    'portal/scheduling.html',
}
PROTECTED_PATHS = ('netlify.toml', 'netlify/', 'portal/portal.js', 'portal/portal-permissions.js',
                   'portal/portal-staff-onboarding.js', 'js/environment.js', 'package.json', 'package-lock.json')
SCRIPT_TAG = re.compile(r'^\s*<script defer src="([^"?]+)\?[^\"]+"></script>\s*$', re.M)
CONFLICT = re.compile(r'^<<<<<<< ours\n(.*?)^=======\n(.*?)^>>>>>>> theirs\n', re.M | re.S)
EXPECTED_CONFLICTS = {
    ('portal-action-center.js', 'portal-work-desk.js', 'portal-client-foundation.js', 'portal-coaching.js', 'portal-wellness.js'):
        (('portal-action-center.js', 'portal-work-desk.js', 'portal-client-foundation.js', 'portal-coaching.js',
          'portal-wellness.js', 'portal-nutrition-review.js'), {'portal-work-desk.js', 'portal-coaching.js'}),
    ('portal-staff-onboarding.js', 'portal-shell.js', 'portal-recipe-builder.js', 'portal-content-composition.js'):
        (('portal-staff-onboarding.js', 'portal-shell.js'), {'portal-shell.js'}),
    ('portal-agreements.js', 'portal-client-lifecycle.js', 'portal-payment-requests.js', 'portal-coach-capacity.js',
     'portal-staff-onboarding.js', 'portal-shell.js', 'portal-recipe-builder.js', 'portal-content-composition.js'):
        (('portal-agreements.js', 'portal-coach-capacity.js', 'portal-staff-onboarding.js', 'portal-shell.js'),
         {'portal-coach-capacity.js', 'portal-shell.js'}),
}


def git(repo, *args, check=True, data=None):
    command = ['git', '-C', str(repo), *args]
    return subprocess.run(command, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=check)


def portal_index_conflicts(path):
    def resolve(match):
        ours = match.group(1).splitlines(keepends=True)
        theirs = match.group(2).splitlines(keepends=True)
        ours_tags = [SCRIPT_TAG.fullmatch(line) for line in ours]
        theirs_tags = [SCRIPT_TAG.fullmatch(line) for line in theirs]
        if any(tag is None for tag in ours_tags + theirs_tags):
            raise ValueError('Unexpected HTML conflict in the staff portal')
        our_files = tuple(tag.group(1) for tag in ours_tags)
        their_files = tuple(tag.group(1) for tag in theirs_tags)
        expected = EXPECTED_CONFLICTS.get(our_files)
        if expected is None or expected[0] != their_files:
            raise ValueError(f'Unexpected staff portal script conflict for {our_files}')
        replacement = {tag.group(1): line for tag, line in zip(theirs_tags, theirs)}
        print('Resolved staff portal script tags for ' + ', '.join(sorted(expected[1])))
        return ''.join(replacement[file] if file in expected[1] else line for file, line in zip(our_files, ours))

    text = CONFLICT.sub(resolve, path.read_text())
    if re.search(r'^(<<<<<<<|=======|>>>>>>>)', text, re.M):
        raise ValueError('Unrecognized conflict remains in the staff portal')
    path.write_text(text)


def update_build(target, assets):
    manifest = target / PRODUCTION_MANIFEST
    files = json.loads(manifest.read_text())
    for asset in sorted(assets - set(files)):
        index = next((index for index, name in enumerate(files) if name.startswith('portal/') and name > asset), None)
        if index is None:
            index = max(index for index, name in enumerate(files) if name.startswith('portal/')) + 1
        files.insert(index, asset)
    manifest.write_text(json.dumps(files, indent=2) + '\n')

    build = target / PRODUCTION_BUILD
    original = "if (file === 'consult.html' || file === 'portal/index.html') {"
    replacement = "if (file === 'consult.html' || file === 'portal/index.html' || file === 'portal/scheduling.html') {"
    source = build.read_text()
    if source.count(original) != 1:
        raise ValueError('Unexpected runtime-injection condition in the production build')
    build.write_text(source.replace(original, replacement))


def restore_coach_capacity(target):
    path = target / 'portal/portal-coaching.js'
    source = path.read_text()
    notes = ('client.from("coaching_session_notes").select("*").eq("contact_id", contactId)'
             '.order("created_at", { ascending: false }).limit(20)')
    original = f'{notes}\n    ]);'
    request = 'client.from("admin_coach_capacity").select("*")'
    if request in source:
        return
    if source.count(original) != 1 or 'coachCapacity = capacityResult.data || [];' not in source:
        raise ValueError('Unexpected coach capacity loader in the production portal')
    path.write_text(source.replace(original, f'{notes},\n      {request}\n    ]);'))
    print('Restored the H9 capacity request required by the production coaching loader')


def apply_port(repo, candidate, target, assets, sql_paths):
    git(repo, 'worktree', 'add', '--detach', str(target), PRODUCTION_HEAD)
    patch = git(repo, 'diff', '--binary', H9_PREDECESSOR, candidate, '--', 'portal/', *sql_paths).stdout
    application = git(target, 'apply', '--3way', check=False, data=patch)
    if application.returncode:
        conflicts = git(target, 'diff', '--name-only', '--diff-filter=U').stdout.decode().splitlines()
        if conflicts != [PORTAL_INDEX]:
            raise ValueError(application.stderr.decode().strip())
        portal_index_conflicts(target / PORTAL_INDEX)
        git(target, 'add', PORTAL_INDEX)
    restore_coach_capacity(target)
    update_build(target, assets)
    git(target, 'diff', 'HEAD', '--check')
    git(target, 'diff', 'HEAD', '--exit-code', '--', *PROTECTED_PATHS)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, required=True, help='Local clone containing both exact Git heads')
    parser.add_argument('--candidate', required=True, help='Full verified R12-6 commit SHA')
    parser.add_argument('--target', type=Path, required=True, help='New directory for the disposable detached worktree')
    parser.add_argument('--output', type=Path, required=True, help='New output file for the production patch')
    parser.add_argument('--rollback', action='append', required=True, help='Exact rollback SQL path in the candidate, repeat for each migration')
    args = parser.parse_args()
    repo, target, output = args.repo.resolve(), args.target.resolve(), args.output.resolve()
    if target.exists() or output.exists():
        parser.error('Target directory and output patch must be new paths')
    if not re.fullmatch(r'[0-9a-f]{40}', args.candidate):
        parser.error('Provide the full Git-verified R12-6 SHA')
    if any(not re.fullmatch(r'(?:supabase|docs)/[A-Za-z0-9_.\/-]+\.sql', path) or '..' in Path(path).parts for path in args.rollback):
        parser.error('Provide the repository-relative rollback SQL paths')

    try:
        git(repo, 'merge-base', '--is-ancestor', H9_PREDECESSOR, args.candidate)
        changed = git(repo, 'diff', '--name-status', '--no-renames', H9_PREDECESSOR, args.candidate, '--',
                      'portal/', 'supabase/migrations/', *args.rollback).stdout.decode().splitlines()
        changes = {}
        for line in changed:
            status, path = line.split('\t', 1)
            changes[path] = status
        if any(status not in {'A', 'M'} for status in changes.values()):
            raise ValueError('Release scope contains an unexpected rename or deletion')
        assets = {path for path, status in changes.items() if status == 'A' and path.startswith('portal/')}
        if PORTAL_ASSETS - assets or any(Path(path).suffix not in {'.html', '.css', '.js'} for path in assets):
            raise ValueError('The candidate is missing scheduling assets or contains an unexpected new portal path')
        migrations = sorted(path for path, status in changes.items() if path.startswith('supabase/migrations/')
                            and status == 'A' and path.endswith('.sql'))
        if not migrations or any(changes.get(path) != 'A' or path in migrations for path in args.rollback):
            raise ValueError('The candidate must contain forward migrations and their separate rollback SQL files')
        if sorted(Path(path).name for path in migrations) != sorted(Path(path).name for path in args.rollback):
            raise ValueError('Provide one corresponding rollback SQL file for each forward migration')
        prior_migrations = [path for path, status in changes.items()
                            if path.startswith('supabase/migrations/') and status != 'A']
        if prior_migrations:
            raise ValueError('The candidate modifies a pre-existing migration')

        apply_port(repo, args.candidate, target, assets, [*migrations, *args.rollback])
        output.write_bytes(git(target, 'diff', '--binary', 'HEAD').stdout)
        print(f'Candidate {args.candidate} ported onto {PRODUCTION_HEAD}')
        print(f'Forward migrations: {", ".join(migrations)}')
        print(f'Rollbacks: {", ".join(reversed(sorted(args.rollback)))}')
        print(f'Patch: {output}')
    except (ValueError, subprocess.CalledProcessError) as error:
        if isinstance(error, subprocess.CalledProcessError) and error.stderr:
            parser.exit(1, error.stderr.decode().strip() + '\n')
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
