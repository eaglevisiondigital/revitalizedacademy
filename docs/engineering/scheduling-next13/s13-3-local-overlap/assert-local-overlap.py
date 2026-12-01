import subprocess
import sys
import time

CONTAINER = sys.argv[1]
PSQL = [
    'env', '-u', 'DOCKER_HOST', '-u', 'DOCKER_CONTEXT', '-u', 'DOCKER_TLS',
    '-u', 'DOCKER_TLS_VERIFY', '-u', 'DOCKER_CERT_PATH', 'docker',
    '--host=unix:///var/run/docker.sock', 'exec', '-i', CONTAINER, 'psql', '-X',
    '-U', 'postgres', '-d', 'sn13_overlap', '-v', 'ON_ERROR_STOP=1', '-v',
    'VERBOSITY=verbose', '-A', '-t', '-q',
]
HOST = '00000000-0000-4000-8000-000000001301'
BOOKER = '00000000-0000-4000-8000-000000001302'
WINNER = '00000000-0000-4000-8000-000000001311'
LOSER = '00000000-0000-4000-8000-000000001312'
BOUNDARY = '00000000-0000-4000-8000-000000001313'


def run(sql, app='sn13_inspector'):
    return subprocess.run(
        PSQL, input=f"SET application_name = '{app}';\n{sql}\n",
        check=True, capture_output=True, text=True, timeout=20,
    ).stdout.strip()


def insert(fixture_id, start_time):
    return f"""
    INSERT INTO public.scheduling_bookings (
      id, purpose_id, purpose_title, host_user_id, host_name, advocate_user_id,
      starts_at, ends_at, occupied_start, occupied_end, time_zone, status,
      client_name, client_email
    )
    SELECT '{fixture_id}', purpose.id, purpose.title, '{HOST}', 'S13 synthetic host', '{BOOKER}',
           '{start_time}'::timestamptz, '{start_time}'::timestamptz + interval '30 minutes',
           '{start_time}'::timestamptz - interval '30 minutes',
           '{start_time}'::timestamptz + interval '30 minutes', 'UTC', 'scheduled',
           '{fixture_id}', 's13-synthetic-client@example.invalid'
    FROM public.scheduling_purposes purpose
    WHERE purpose.purpose_key = 'three_way_call'
    RETURNING id;
    """


def open_psql():
    return subprocess.Popen(
        PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True,
    )


def send(process, sql):
    process.stdin.write(f'{sql}\n')
    process.stdin.flush()


setup = run(f"""
INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES ('{HOST}', 's13-synthetic-host@example.invalid', now()),
       ('{BOOKER}', 's13-synthetic-booker@example.invalid', now());
SELECT current_setting('server_version'), to_regclass('public.scheduling_bookings'),
       coalesce(to_regclass('public.appointments')::text, '<NULL>');
SELECT c.conname, pg_get_constraintdef(c.oid), am.amname, i.indisvalid, i.indisexclusion
FROM pg_constraint c
JOIN pg_index i ON i.indexrelid = c.conindid
JOIN pg_class index_relation ON index_relation.oid = i.indexrelid
JOIN pg_am am ON am.oid = index_relation.relam
WHERE c.conrelid = 'private.scheduling_host_reservations'::regclass
  AND c.conname = 'scheduling_host_no_overlap';
""")
assert 'scheduling_bookings|<NULL>' in setup, setup
assert '|gist|t|t' in setup, setup
print(setup, flush=True)

start_time = '2030-01-03 15:00:00 UTC'
winner = open_psql()
loser = open_psql()
try:
    send(winner, f"""
      SET application_name = 'sn13_overlap_winner';
      SET idle_in_transaction_session_timeout = '20s';
      BEGIN;
      {insert(WINNER, start_time)}
    """)
    winner_id = winner.stdout.readline().strip()
    assert winner_id == WINNER, winner_id
    print(f'PASS first transaction inserted booking {winner_id}; commit withheld', flush=True)

    send(loser, f"""
      SET application_name = 'sn13_overlap_loser';
      SET statement_timeout = '15s';
      BEGIN;
      {insert(LOSER, start_time)}
    """)
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        wait_event = run("""
          SELECT waiter.wait_event_type || '|' || waiter.wait_event || '|winner_blocks_loser='
                 || (holder.pid = ANY(pg_blocking_pids(waiter.pid)))::text
          FROM pg_stat_activity waiter
          CROSS JOIN pg_stat_activity holder
          WHERE waiter.application_name = 'sn13_overlap_loser'
            AND holder.application_name = 'sn13_overlap_winner';
        """)
        if wait_event == 'Lock|transactionid|winner_blocks_loser=true':
            break
        time.sleep(0.1)
    else:
        raise AssertionError(f'No transaction lock observed: {wait_event}')
    print(f'PASS second transaction waited for first: {wait_event}', flush=True)

    send(winner, "COMMIT;\nSELECT 'winning transaction committed';\n\\q")
    winner_status = winner.stdout.readline().strip()
    assert winner_status == 'winning transaction committed', winner_status
    assert winner.wait(timeout=10) == 0
    print(winner_status, flush=True)

    loser_output = loser.communicate(timeout=10)[0].strip()
    assert loser.returncode == 3, loser_output
    assert '23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"' in loser_output, loser_output
    print(loser_output, flush=True)
    print(f'PASS competing same-slot insert rejected; psql_exit={loser.returncode}', flush=True)
finally:
    for process in (winner, loser):
        if process.poll() is None:
            process.kill()
            process.wait(timeout=5)

boundary_id = run(insert(BOUNDARY, '2030-01-03 16:00:00 UTC'))
assert boundary_id == BOUNDARY, boundary_id
print(f'PASS same-host non-conflicting boundary accepted: {boundary_id}', flush=True)

counts = run(f"""
SELECT
  (SELECT count(*) FROM public.scheduling_bookings WHERE id IN ('{WINNER}', '{LOSER}')),
  (SELECT count(*) FROM private.scheduling_host_reservations
    WHERE source = 'scheduling_bookings' AND source_id IN ('{WINNER}', '{LOSER}')),
  (SELECT count(*) FROM public.scheduling_bookings WHERE id = '{LOSER}'),
  (SELECT count(*) FROM private.scheduling_host_reservations
    WHERE source = 'scheduling_bookings' AND source_id = '{LOSER}'),
  (SELECT count(*) FROM public.scheduling_bookings WHERE id = '{BOUNDARY}'),
  (SELECT count(*) FROM private.scheduling_host_reservations
    WHERE source = 'scheduling_bookings' AND source_id = '{BOUNDARY}');
""")
assert counts == '1|1|0|0|1|1', counts
print('competing_slot_bookings|competing_slot_reservations|rejected_id_bookings|rejected_id_reservations|boundary_bookings|boundary_reservations')
print(counts)
print('PASS rejected insert left neither a duplicate booking nor a reservation')
print('summary: 5 pass / 0 fail / 0 skip')
