import hashlib
import re
import subprocess

CANDIDATE = '93be693f7890cf553fb70293ca43dcef34361ead'
MAIN = '1c685b61afc511e24e4e410a9ade2608c8790c0c'
PRIOR = '7c453ad845e21e6d75074579ae67104240e9c339'
PACKAGE = 'docs/engineering/scheduling-next12/s12-3-production-migration-set.md'
PINNED = {
    '20261130051859_round12_scheduling_rules.sql': 'c1c145e86c85a0009953d14ab35e5499dd7f8426',
    '20261130051918_round12_calendar_and_project_tasks.sql': '587eb30c69e5c8189d77ccf33a1cca61ba704f8e',
}


def git(*args):
    return subprocess.check_output(['git', *args])


def blob(revision, path):
    return git('cat-file', 'blob', f'{revision}:{path}')


diff = git('diff', '--name-status', MAIN, CANDIDATE, '--', 'supabase/migrations', 'supabase/rollbacks')
paths = []
for line in diff.decode().splitlines():
    change, path = line.split('\t')
    assert change == 'A', line
    paths.append(path)
for folder in ('migrations', 'rollbacks'):
    assert sum(path.startswith(f'supabase/{folder}/') for path in paths) == 9
assert {path.rsplit('/', 1)[-1] for path in paths[:9]} == {path.rsplit('/', 1)[-1] for path in paths[9:]}
print('Candidate/main SQL diff: 9 forward additions, 9 paired rollback additions')

package = blob(PRIOR, PACKAGE)
blocks = dict(re.findall(rb'^## (supabase/\S+\.sql)\n\n\[Verified source\][^\n]*\n\n~~~sql\n(.*?)^~~~\n', package, re.M | re.S))
assert set(blocks) == {path.encode() for path in paths}
candidate = {path: blob(CANDIDATE, path) for path in paths}
for path, sql in candidate.items():
    assert blocks[path.encode()] == sql, path
print('Standing Next12 package: 18/18 SQL bodies match candidate Git blobs, including final newlines')

pinned_count = 0
for path, sql in candidate.items():
    filename = path.rsplit('/', 1)[-1]
    if filename in PINNED:
        assert blob(PINNED[filename], path) == sql, path
        pinned_count += 1
assert pinned_count == 4
print('Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes')

appointments = re.compile(rb'\bpublic\s*\.\s*appointments\b', re.I)
matches = [path for path, sql in candidate.items() if appointments.search(sql)]
assert not matches, matches
print('Candidate package bodies containing public.appointments: 0/18')

for path, sql in candidate.items():
    print(f'{path} bytes={len(sql)} sha256={hashlib.sha256(sql).hexdigest()}')
