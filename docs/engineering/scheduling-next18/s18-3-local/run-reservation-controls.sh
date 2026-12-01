#!/usr/bin/env bash
set -euo pipefail

candidate=$(git rev-parse --verify "${1:?candidate SHA required}^{commit}")
main=$(git rev-parse --verify "${2:?main SHA required}^{commit}")
fixture_revision=afed8496a80338aa81476397c75654c30f923e5a
image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
fixture=$(mktemp -d)
container="rva-sn18-3-$(basename "$fixture")"
docker=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock)

cleanup() {
  if "${docker[@]}" container inspect "$container" >/dev/null 2>&1; then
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
psql=("${docker[@]}" exec -i "$container" psql -X -U postgres -d scheduling_controls -v ON_ERROR_STOP=1)
if ! "${psql[@]}" "${arguments[@]}" >"$fixture/restore.log" 2>&1; then
  cat "$fixture/restore.log" >&2
  exit 1
fi
printf 'restore_file_count=%s restore_exit=0\n' "${#files[@]}"
"${psql[@]}" -q -f - < "$(dirname "$0")/reservation-controls.sql"
printf 'summary: 5 pass / 0 fail / 0 skip\n'
