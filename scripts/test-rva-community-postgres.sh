#!/usr/bin/env bash
set -euo pipefail

if (( $# < 2 )); then
  printf 'Usage: bash %s PLATFORM_FIXTURE MIGRATION [SQL_FILE ...]\n' "$0" >&2
  exit 2
fi
for file in "$@"; do
  if [[ ! -f "$file" ]]; then
    printf 'SQL file not found: %s\n' "$file" >&2
    exit 2
  fi
done

container="rva-community-pg-$$-$RANDOM"
docker run --detach --rm --name "$container" --network none \
  --env POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine >/dev/null
trap 'docker stop "$container" >/dev/null 2>&1 || true' EXIT

for ((attempt = 1; attempt <= 30; attempt++)); do
  if docker exec "$container" pg_isready --quiet --host 127.0.0.1 --username postgres; then
    break
  fi
  if (( attempt == 30 )); then
    docker logs "$container" >&2
    exit 1
  fi
  sleep 1
done

docker exec "$container" psql -XAt --username postgres --command 'SHOW server_version'
for file in "$@"; do
  printf 'Running %s\n' "${file##*/}"
  docker exec --interactive "$container" psql -X --quiet --username postgres \
    --set ON_ERROR_STOP=1 < "$file"
done
