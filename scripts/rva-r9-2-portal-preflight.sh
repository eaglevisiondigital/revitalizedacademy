#!/usr/bin/env bash
set -euo pipefail

readonly migration=5016efd66f064ad8b1610a205ee75e5563233aec
readonly immutable=https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app
readonly review=https://deploy-preview-81--revitalizedacademy.netlify.app
readonly approval=https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
readonly auth=https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health

mode=${1:-}
case "$mode" in
  --dry-run|--probe) ;;
  *) printf 'Usage: bash %s --dry-run|--probe\n' "$0" >&2; exit 64 ;;
esac

command -v curl >/dev/null
git cat-file -e "$migration^{commit}"
printf 'Verified local migration object %s\n' "$migration"

urls=("$immutable/portal/" "$immutable/runtime-config.js" "$review/portal/" "$review/member/" "$review/runtime-config.js" "$approval/portal/" "$auth")
printf 'Prepared GET %s\n' "${urls[@]}"

if [[ "$mode" == --dry-run ]]; then
  printf 'STOP before first HTTPS GET %s\n' "${urls[0]}"
  exit 0
fi

failed=0
for url in "${urls[@]}"; do
  status=0
  transport=$(curl --silent --show-error --max-time 15 --output /dev/null --write-out 'origin_http=%{http_code} connect_http=%{http_connect}' "$url") || status=$?
  printf 'GET %s curl_exit=%s %s\n' "$url" "$status" "$transport"
  if [[ "$status" == 0 && "$transport" == origin_http=2* ]]; then
    continue
  fi
  if [[ "$status" == 0 && "$url" == "$auth" && "$transport" == origin_http=401* ]]; then
    continue
  fi
  failed=1
done
if [[ "$failed" == 1 ]]; then
  printf 'Network preflight failed. No hosted browser case was reached.\n' >&2
fi
exit "$failed"
