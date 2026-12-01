# S11-2 opening gate

**MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.**

## Required surface and readback

The publication check requires the HOSTED PREVIEW provider control plane and a build receipt from the exact named preview host only when the provider confirms publication. The preview database route check requires a direct HOSTED PREVIEW request to the preview project's own hostname. The candidate identity comes from GitHub.

GitHub PR #160 reports open, draft, mergeable, head `93be693f7890cf553fb70293ca43dcef34361ead`. Its current base is main at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The exact-head GitHub combined status returned:

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

Netlify `get_deploy` for the ID in that GitHub status returned these publication fields verbatim:

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "review_id": 160,
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "context": "deploy-preview",
  "state": "error",
  "published_at": null,
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "summary": {"status":"unavailable","messages":[]}
}
```

The Netlify site list showed this exact deploy first and `"hasActiveDeploys":false`. Its deploy detail omits variable-binding state. The next10 record documented the missing Deploy Previews Builds binding `RVA_R12_PREVIEW_PUBLISHABLE_KEY` by name. The Cloud runtime reports that variable as `ready` within Cloud. David owns action board item 11 for the Netlify build binding and rebuild. Publication did not occur, so the conditional `/scheduling-build.json` check on `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` did not run.

The direct preview Supabase probe was:

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

The command exited 56 and returned:

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

This gate independently blocks hosted preview database work. The Managed Cloud Environment administrator owns restoring the exact preview Supabase route and verifying the enforced policy. The hosted proof stands at 0/18 carried and 0/24 total.
