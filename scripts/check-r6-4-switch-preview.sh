#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
switch_code=dcb24cf58d143264c666c551555d28f3233f3a73
preview_url=https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
expected_hash=2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f

if [[ $# -gt 1 || (${1-} != '' && ${1-} != --dry-run) ]]; then
  echo "Usage: $0 [--dry-run]" >&2
  exit 2
fi

git merge-base --is-ancestor "$switch_code" HEAD
git diff --quiet "$switch_code" -- portal/index.html portal/portal.js
actual_hash="$(git diff 79debed92925b920f9052d9c522a796bbf929223 "$switch_code" -- portal/index.html portal/portal.js | sha256sum | cut -d ' ' -f 1)"
if [[ $actual_hash != "$expected_hash" ]]; then
  echo 'Switch patch checksum mismatch.' >&2
  exit 1
fi

test -s docs/r6-4-switch-route-b.md
printf 'PASS switch_source=%s pack_head=%s patch_sha256=%s\n' "$switch_code" "$(git rev-parse HEAD)" "$actual_hash"
printf 'BOUNDARY first HTTPS request: curl --max-time 15 %s\n' "$preview_url"
if [[ ${1-} == --dry-run ]]; then
  printf 'DRY RUN stopped before HTTP. No deploy or fixture verification performed.\n'
  exit 0
fi

printf 'probe_utc=%s\n' "$(date -u +'%FT%TZ')"
set +e
probe="$(curl -sS --max-time 15 -o /dev/null -w '%{http_code} %{url_effective}' "$preview_url")"
status=$?
set -e
printf 'curl_exit=%d response=%s\n' "$status" "$probe"
if [[ $status != 0 || $probe != "200 $preview_url" ]]; then
  exit 1
fi

printf 'HTTP probe passed. Continue with deploy and fixture readback before browser sign-in.\n'
