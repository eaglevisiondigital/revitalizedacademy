# S15-2 preview publication gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder (no published preview at the candidate head).

## Opening evidence

The required surfaces were live GitHub refs and exact-head status, Netlify site-scoped deploy metadata, and the direct HOSTED PREVIEW route to the preview Supabase project. The build marker check requires an exact-head published deploy.

From the repository, `git ls-remote origin refs/pull/160/head refs/heads/main` returned:

```text
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

GitHub combined status for that commit returned:

```json
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}
```

Netlify's latest-deploy list returned `"hasActiveDeploys":false` and put the same scheduling deploy first. Its site-scoped deploy lookup returned these fields verbatim. [Netlify exact-head deploy][deploy]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "name": "revitalizedacademy",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "branch": "codex/rva-r12-6",
  "published_at": null,
  "context": "deploy-preview",
  "summary": {"status":"unavailable","messages":[]}
}
```

The deploy metadata exposes no binding state for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The stage-level error and the exact-command build transcript remain separate evidence. Netlify project maintenance owns the transcript gap for build `6b0e7d6e8dbb5c8f46eb8ff8`. The conditional `/scheduling-build.json` check was unrun because the provider has no publication at this head. [Prior binding and build record][s14-4]

Provider metadata for the bundle-designated host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned:

```json
{"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
```

The established owner action stands: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” [Origin provider metadata][origin] · [Next14 origin mismatch][s14-4]

Direct HOSTED PREVIEW route probe for the approved preview Supabase host:

```sh
curl --silent --show-error --max-time 12 --output /dev/null --write-out 'HTTP %{http_code} CONNECT %{http_connect}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

The probe exited 56. The Managed Cloud Environment admin owns restoring direct access to the preview Supabase host and verifying an origin response. This route refusal is separate from David's action. The deploy and route readings are current gate evidence. They carry forward both blockers from Next14. [Next14 gate][s14-2]

## David action board item 11

1. Open the revitalizedacademy project in Netlify.
2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
3. Rebuild the PR #160 deploy preview.
4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[s14-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-gate.md
[s14-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md
