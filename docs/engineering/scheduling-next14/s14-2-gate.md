# S14-2 preview publication gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder because no published preview stands at the candidate head.

## Gate evidence

The bundle-designated gate host is `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. The [S14-4 provider readback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md#preview-origin-mismatch) identifies that host with PR #92 and treats the exact-head PR #160 deploy as a separate, unpublished record. The 2026-12-01 starting check used the Netlify deploy record, GitHub exact-head status, and the direct preview Supabase route.

`git ls-remote origin refs/heads/codex/rva-r12-6` returned the live candidate:

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
```

Netlify get-deploy-for-site for site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` and [deploy 6b0e7d6e8dbb5c8f46eb8ffa](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa) returned the following record fields verbatim:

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
  "context": "deploy-preview"
}
```

The unfiltered latest Netlify deploy listing placed this deploy first and reported `"hasActiveDeploys":false`. GitHub's combined status at the exact commit reported:

```json
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}
```

The live deploy record does not expose the binding for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The [prior recorded build evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-gate.md) supplies the historical variable state. The build receipt check is conditional on publication, so there was no `/scheduling-build.json` result at this head.

Direct preview Supabase route, expected surface HOSTED PREVIEW:

```sh
curl --silent --show-error --max-time 20 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

The probe exited 56. The Managed Cloud Environment admin owns restoration of direct access to the designated preview Supabase host.

## David action board item 11

1. Open the revitalizedacademy project in Netlify.
2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
3. Rebuild the PR #160 deploy preview.
4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.
