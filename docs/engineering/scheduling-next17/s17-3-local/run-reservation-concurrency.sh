#!/usr/bin/env bash
set -euo pipefail

candidate=$(git rev-parse --verify "${1:?candidate SHA required}^{commit}")
main=$(git rev-parse --verify "${2:?main SHA required}^{commit}")
fixture_revision=afed8496a80338aa81476397c75654c30f923e5a
image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
fixture=$(mktemp -d)
container="rva-sn17-3-$(basename "$fixture")"
docker=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock)
container_created=false

cleanup() {
  if "$container_created"; then
    "${docker[@]}" rm -f "$container" >/dev/null
    printf 'disposable_container_removed=true\n'
  fi
  rm -rf -- "$fixture"
}
trap cleanup EXIT

git archive "$fixture_revision" tests/backend/platform.sql supabase/baselines/2026-09-26/schema.sql supabase/migrations |
  tar -x -C "$fixture"
mapfile -t forwards < <(git diff --diff-filter=A --name-only "$main" "$candidate" -- supabase/migrations)
[[ "${#forwards[@]}" -eq 9 ]]
for path in "${forwards[@]}"; do
  git cat-file blob "$candidate:$path" > "$fixture/$path"
done
printf 'candidate=%s main=%s fixture=%s candidate_forward_blob_overlays=%s\n' \
  "$candidate" "$main" "$fixture_revision" "${#forwards[@]}"

"${docker[@]}" run --detach --rm --network none --name "$container" \
  --env POSTGRES_HOST_AUTH_METHOD=trust --mount "type=bind,src=$fixture,dst=/fixture,readonly" "$image" >/dev/null
container_created=true
"${docker[@]}" inspect --format 'network={{.HostConfig.NetworkMode}} port_bindings={{json .HostConfig.PortBindings}} image={{.Config.Image}}' "$container"
for attempt in {1..60}; do
  if "${docker[@]}" exec "$container" sh -c '[ "$(cat /proc/1/comm)" = postgres ] && pg_isready -U postgres' >/dev/null; then
    break
  fi
  sleep 0.25
done
"${docker[@]}" exec "$container" createdb -U postgres scheduling_controls
mapfile -t migrations < <(cd "$fixture" && find supabase/migrations -maxdepth 1 -name '*.sql' | LC_ALL=C sort)
files=(tests/backend/platform.sql supabase/baselines/2026-09-26/schema.sql "${migrations[@]}")
arguments=()
for path in "${files[@]}"; do
  arguments+=(-f "/fixture/$path")
done
psql_options=(-X -U postgres -d scheduling_controls -v ON_ERROR_STOP=1)
psql=("${docker[@]}" exec -i "$container" psql "${psql_options[@]}")
if ! "${psql[@]}" "${arguments[@]}" >"$fixture/restore.log" 2>&1; then
  cat "$fixture/restore.log" >&2
  exit 1
fi
printf 'restore_file_count=%s restore_exit=0\n' "${#files[@]}"
"${psql[@]}" -q -f - < "$(dirname "$0")/reservation-concurrency.sql"

catalog=$("${psql[@]}" -Atc "
  SELECT pg_get_constraintdef(c.oid)
  FROM pg_constraint c
  JOIN pg_index i ON i.indexrelid = c.conindid
  JOIN pg_class index_relation ON index_relation.oid = i.indexrelid
  JOIN pg_am ON pg_am.oid = index_relation.relam
  WHERE c.conrelid = 'private.scheduling_host_reservations'::regclass
    AND c.conname = 'scheduling_host_no_overlap' AND c.contype = 'x'
    AND c.convalidated AND i.indisvalid AND i.indisexclusion AND pg_am.amname = 'gist'")
[[ "$catalog" == 'EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)' ]]
printf 'PASS valid GiST exclusion: %s\n' "$catalog"

pending=00000000-0000-4000-8000-000000001711
conflict=00000000-0000-4000-8000-000000001712
non_conflicting=00000000-0000-4000-8000-000000001713
pending_booker=00000000-0000-4000-8000-000000001702
instant_booker=00000000-0000-4000-8000-000000001703
slot='2030-01-03 15:00:00 UTC'
next_slot='2030-01-03 16:00:00 UTC'
mkfifo "$fixture/holder.input"
exec {holder_input}<>"$fixture/holder.input"
"${docker[@]}" exec --env PGAPPNAME=s17-pending -i "$container" psql "${psql_options[@]}" -Atq \
  <"$fixture/holder.input" >"$fixture/holder.log" 2>&1 {holder_input}>&- &
holder_pid=$!
printf "BEGIN;\nSELECT local_s17.insert_booking('%s','%s','%s','requested');\n" \
  "$pending" "$pending_booker" "$slot" >&"$holder_input"

wait_for_value() {
  local expected=$1 query=$2 result
  for attempt in {1..60}; do
    result=$("${psql[@]}" -Atc "$query")
    if [[ "$result" == "$expected" ]]; then
      return
    fi
    sleep 0.15
  done
  printf 'Timed out waiting for %s, last result %s\n' "$expected" "$result" >&2
  cat "$fixture/holder.log" >&2
  return 1
}
wait_for_value 1 "SELECT count(*) FROM pg_stat_activity
  WHERE application_name = 's17-pending' AND state = 'idle in transaction'"
rg -Fxq "$pending" "$fixture/holder.log"

"${docker[@]}" exec --env PGAPPNAME=s17-instant "$container" psql "${psql_options[@]}" \
  -v VERBOSITY=verbose -Atqc "SELECT local_s17.insert_booking('$conflict','$instant_booker','$slot','scheduled')" \
  >"$fixture/conflict.log" 2>&1 &
conflict_pid=$!
wait_for_value 1 "SELECT count(*) FROM pg_stat_activity contender
  JOIN pg_stat_activity holder ON holder.pid = ANY(pg_blocking_pids(contender.pid))
  WHERE contender.application_name = 's17-instant' AND holder.application_name = 's17-pending'
    AND contender.wait_event_type = 'Lock'"
printf 'PASS same-slot instant booking awaited the uncommitted pending request\n'

printf 'COMMIT;\n\\q\n' >&"$holder_input"
exec {holder_input}>&-
wait "$holder_pid"
conflict_exit=0
wait "$conflict_pid" || conflict_exit=$?
[[ "$conflict_exit" -ne 0 ]]
rg 'ERROR: +23P01:.*scheduling_host_no_overlap' "$fixture/conflict.log"
printf 'PASS same-slot instant booking rejected after request committed; psql exit=%s\n' "$conflict_exit"

accepted=$("${psql[@]}" -Atc   "SELECT local_s17.insert_booking('$non_conflicting','$instant_booker','$next_slot','scheduled')")
[[ "$accepted" == "$non_conflicting" ]]
printf 'PASS non-conflicting booking accepted: %s\n' "$accepted"

counts=$("${psql[@]}" -Atc "
  SELECT
    (SELECT count(*) FROM public.scheduling_bookings WHERE id = '$pending' AND status = 'requested'),
    (SELECT count(*) FROM private.scheduling_host_reservations
      WHERE occupied && tstzrange('$slot'::timestamptz - interval '30 minutes',
                                '$slot'::timestamptz + interval '30 minutes','[)')),
    (SELECT count(*) FROM public.scheduling_bookings WHERE id = '$conflict'),
    (SELECT count(*) FROM private.scheduling_host_reservations WHERE source_id = '$conflict'),
    (SELECT count(*) FROM private.scheduling_host_reservations WHERE source_id = '$non_conflicting')")
[[ "$counts" == '1|1|0|0|1' ]]
printf 'PASS pending bookings|same-slot reservations|rejected bookings|rejected reservations|adjacent reservations=%s\n' "$counts"
printf 'summary: 5 pass / 0 fail / 0 skip\n'
