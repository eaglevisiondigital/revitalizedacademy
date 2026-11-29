#!/usr/bin/env bash
set -euo pipefail

pinned=https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app
alias=https://deploy-preview-81--revitalizedacademy.netlify.app
auth=https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
migration=5016efd66f064ad8b1610a205ee75e5563233aec
mode=${1:-}
case "$mode" in
  --dry-run|--probe) ;;
  *) printf 'Usage: bash %s --dry-run|--probe\n' "$0" >&2; exit 64 ;;
esac

command -v curl >/dev/null
git cat-file -e "$migration^{commit}"
printf 'Migration commit=%s pinned=%s alias=%s\n' "$migration" "$pinned" "$alias"
urls=("$pinned/portal/" "$pinned/runtime-config.js" "$alias/portal/" "$alias/runtime-config.js" "$auth")
printf 'Prepared GET %s\n' "${urls[@]}"

if [[ "$mode" == --dry-run ]]; then
  printf 'Stopped before the first HTTPS GET %s\n' "${urls[0]}"
  exit 0
fi

failed=0
for url in "${urls[@]}"; do
  status=0
  http=$(curl --silent --show-error --max-time 15 --output /dev/null --write-out '%{http_code}' "$url") || status=$?
  printf '%s HTTP=%s curl_exit=%s\n' "$url" "$http" "$status"
  if [[ "$url" == "$auth" && "$status" == 0 && "$http" == 401 ]]; then
    printf 'Preview Auth origin reached. The anonymous health probe was unauthorized.\n'
    continue
  fi
  if [[ "$status" != 0 || "$http" != 2[0-9][0-9] ]]; then
    failed=1
  fi
done

if [[ "$failed" == 1 ]]; then
  printf 'Network preflight failed. All nine hosted cases are NOT REACHED.\n' >&2
  exit 1
fi

printf 'HTTPS preflight completed. Continue to the runtime and fixture evidence checks before sign-in.\n'
