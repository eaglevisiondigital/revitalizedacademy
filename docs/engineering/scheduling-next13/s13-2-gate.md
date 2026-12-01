# S13-2 gate record

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

## Required surface and first checks

The publication record is Netlify provider evidence for the HOSTED PREVIEW. The build marker requires a direct response from the designated HOSTED PREVIEW, conditional on a published exact-head deploy. Route connectivity requires a direct HOSTED PREVIEW probe of the preview Supabase project. Neither a local result nor a result from an older deploy establishes publication.

The 04:38 CST GitHub PR read returned the following fields.

```json
{
  "number": 160,
  "state": "open",
  "merged": false,
  "mergeable": true,
  "draft": true,
  "base": "main",
  "base_sha": "79debed92925b920f9052d9c522a796bbf929223",
  "head": "codex/rva-r12-6",
  "head_sha": "93be693f7890cf553fb70293ca43dcef34361ead"
}
```

GitHub's combined status for that SHA returned this result.

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

The site-scoped Netlify provider lookup returned these fields for that exact deploy.

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "branch": "codex/rva-r12-6",
  "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160",
  "published_at": null,
  "context": "deploy-preview",
  "summary": {
    "status": "unavailable",
    "messages": []
  }
}
```

The provider record exposes no build-variable binding field. The prior-round name-only Netlify binding evidence is quoted in the current PR description. The Cloud runtime binding is independently reported by name as `RVA_R12_PREVIEW_PUBLISHABLE_KEY` with state `ready`. The Netlify deploy and Cloud runtime are different build environments.

The provider record for the designated hostname `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` identifies the release engineering mismatch.

```json
{
  "id": "6b0c1f0ebd18819b88c1e767",
  "review_id": 92,
  "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
  "links": {
    "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
    "alias": "https://deploy-preview-92--revitalizedacademy.netlify.app"
  }
}
```

The prerequisite to fetch `/scheduling-build.json` was unmet. Scheduling Release Engineering owns reconciliation of the approved exact-head preview origin and matching build marker. The direct connectivity check used the designated preview project.

```sh
curl -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
000
```

Curl exited 56. Managed Cloud Environment administration owns restoring direct access to `ferlxtisjxdvkjkgkqiy.supabase.co`. This is a separate hosted blocker from David's Netlify action.

## Existing David action-board item 11

1. Open the revitalizedacademy project in Netlify.
2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
3. Rebuild the PR #160 deploy preview.
4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

Hosted verification remains at **0/18 carried and 0/24 total**. All 24 steps were unrun.

[GitHub PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [Netlify exact-head provider deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)
