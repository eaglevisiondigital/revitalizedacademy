#!/usr/bin/env bash
set -euo pipefail

candidate=93be693f7890cf553fb70293ca43dcef34361ead
main=1c685b61afc511e24e4e410a9ade2608c8790c0c
platform=afed8496a80338aa81476397c75654c30f923e5a
image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
fixture=$(mktemp -d)
container=rva-next13-s13-3-overlap
evidence=$(cd "$(dirname "$0")" && pwd)

docker=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock)
container_created=0
cleanup() {
  if [[ "$container_created" -eq 1 ]]; then
    "${docker[@]}" rm -f "$container" >/dev/null
    printf 'disposable_container_removed=%s\n' "$container"
  fi
  rm -rf -- "$fixture"
}
trap cleanup EXIT

git archive "$platform" tests/backend/platform.sql supabase/baselines/2026-09-26/schema.sql supabase/migrations | tar -x -C "$fixture"
mapfile -t forwards < <(git diff --name-only "$main" "$candidate" -- supabase/migrations)
[[ "${#forwards[@]}" -eq 9 ]]
for file in "${forwards[@]}"; do
  git cat-file blob "$candidate:$file" > "$fixture/$file"
  cmp "$file" "$fixture/$file"
done
printf 'candidate_forward_blob_overlays=%s\n' "${#forwards[@]}"

"${docker[@]}" run --detach --rm --network none --name "$container" \
  --env POSTGRES_HOST_AUTH_METHOD=trust --mount "type=bind,src=$fixture,dst=/fixture,readonly" "$image" >/dev/null
container_created=1
"${docker[@]}" inspect --format 'network={{.HostConfig.NetworkMode}} port_bindings={{json .HostConfig.PortBindings}} image={{.Config.Image}}' "$container"
for attempt in {1..40}; do
  if "${docker[@]}" exec "$container" sh -c '[ "$(cat /proc/1/comm)" = postgres ] && pg_isready -U postgres' >/dev/null; then
    break
  fi
  sleep 0.25
done
"${docker[@]}" exec "$container" createdb -U postgres sn13_overlap
mapfile -t migrations < <(cd "$fixture" && find supabase/migrations -maxdepth 1 -name '*.sql' | LC_ALL=C sort)
files=(tests/backend/platform.sql supabase/baselines/2026-09-26/schema.sql "${migrations[@]}")
arguments=()
for file in "${files[@]}"; do
  arguments+=(-f "/fixture/$file")
done
printf 'restore_file_count=%s\n' "${#files[@]}"
if ! "${docker[@]}" exec "$container" psql -X -U postgres -v ON_ERROR_STOP=1 -d sn13_overlap "${arguments[@]}" >"$fixture/restore.log" 2>&1; then
  cat "$fixture/restore.log" >&2
  exit 1
fi
printf 'restore_exit=0\n'
python "$evidence/assert-local-overlap.py" "$container"
