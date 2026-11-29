# R4-2 Route A acceptance pass

Run this pass in one engineer session. Use the exact ordered browser checks in [Route B](RVA_ROUND4_R4-2_ROUTE_B.md) with the engineer browser in place of DT's browser. Use the same fixtures and evidence form. Begin with the following preflight from the engineer environment.

```sh
pinned=https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app
alias=https://deploy-preview-81--revitalizedacademy.netlify.app
for origin in "$pinned" "$alias"; do
  for route in /portal/ /runtime-config.js; do
    curl --silent --show-error --max-time 15 --output /dev/null       --write-out '%{url_effective} %{http_code}\n' "$origin$route"
  done
done
curl --silent --show-error --max-time 15 --output /dev/null   --write-out '%{url_effective} %{http_code}\n'   https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

Record timestamp (CT), each URL, curl exit/status and exact stderr. The preview release administrator verifies that deploy `6b0c1db9d084eddf86eb6790` remains a deploy-preview of `5016efd66f064ad8b1610a205ee75e5563233aec`. Use the verified alias for browser sign-in because it is the accepted fallback origin in the branch build. The immutable URL is useful for reachability and deploy identity.

If the browser cannot fetch the alias and its runtime config, record all nine cases as not reached. If the runtime config binds a different Supabase project, record its project ref and end the run before authentication. If the project matches but fixture verification fails, record the unavailable fixtures and continue only with cases whose fixture and backend preflight passed. Run every remaining reachable case in the order in Route B and preserve evidence even if an earlier feature failed. Close the one-pass run by completing its nine-row evidence form. This acceptance is hosted only.
