# S12-2 opening gate

**MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.**

## Evidence surfaces

HOSTED PREVIEW provider metadata establishes publication for the exact GitHub candidate. The designated preview's build receipt is conditional on publication at that head. The Supabase route check requires the preview project's own hostname.

GitHub PR #160 is open, draft, and mergeable. Its head `93be693f7890cf553fb70293ca43dcef34361ead` matched both the pull request ref and candidate branch returned by `git ls-remote origin refs/pull/160/head refs/heads/codex/rva-r12-6`. GitHub's combined status on that commit returned:

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

Netlify's project-scoped deploy lookup for the ID in the exact-head status returned these gate fields verbatim:

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "published_at": null,
  "review_id": 160,
  "context": "deploy-preview",
  "branch": "codex/rva-r12-6",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "summary": {"status":"unavailable","messages":[]},
  "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160"
}
```

The deploy detail does not expose the state of `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in Netlify Builds > Deploy Previews. The preceding scheduling record identifies the missing binding. David's existing action board item 11 carries the steps below. The resulting published deploy receipt and matching `/scheduling-build.json` are the closing evidence.

1. In Netlify, open the revitalizedacademy project.
2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
3. Rebuild the PR #160 deploy preview.

The build-receipt request to `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/scheduling-build.json` was not run because the exact candidate is unpublished.

The direct preview database probe was:

```sh
curl --silent --show-error --max-time 20 --output /dev/null --write-out 'http_code=%{http_code}\nhttp_connect=%{http_connect}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

It exited 56 and returned:

```text
curl: (56) CONNECT tunnel failed, response 403
http_code=000
http_connect=403
```

The Managed Cloud Environment administrator owns restoring direct access to the exact preview Supabase route and verifying the enforced policy. This is a separate hosted blocker. Hosted acceptance stands at 0 of 18 carried steps and 0 of 24 total, all unrun.
