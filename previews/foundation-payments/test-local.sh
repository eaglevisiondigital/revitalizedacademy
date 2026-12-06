#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

container=$(docker run -d --rm -p 127.0.0.1::5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=rva_foundation_preview \
  "${RVA_FOUNDATION_PREVIEW_PG_IMAGE:-postgres:17-alpine}")
trap 'docker stop "$container" >/dev/null' EXIT

port=$(docker port "$container" 5432/tcp)
for attempt in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d rva_foundation_preview >/dev/null; then
    RVA_FOUNDATION_PREVIEW_PGPORT="${port##*:}" node --test tests/backend/foundation-payments-preview.test.mjs
    exit
  fi
  sleep 1
done
echo 'Disposable PostgreSQL did not start' >&2
exit 1
