# S16-2 preview gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

| Evidence requirement stated before the check | Actual surface |
| --- | --- |
| Read live PR #160 candidate and main refs from GitHub. | GitHub |
| Read PR #160 Deploy Preview at the exact head and retrieve its build receipt only for a published deploy. | HOSTED PREVIEW provider metadata |
| Check access to the designated preview Supabase hostname. | HOSTED PREVIEW route |

## GitHub refs

`git ls-remote origin refs/pull/160/head refs/heads/main refs/heads/codex/rva-sn16-2` returned:

```text
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

GitHub combined status at the candidate returned:

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

## Netlify Deploy Preview

Netlify Get Deploy returned these fields on deploy `6b0e7d6e8dbb5c8f46eb8ffa`:

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview"}
```

Netlify Open Deployments returned the same candidate-branch deploy as the newest site deploy, with `"state":"error"`, `"deployUrl":null` and `"hasActiveDeploys":false`. The deploy receipt exposes no binding state for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Publication is the prerequisite for requesting the matching `/scheduling-build.json` from `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. That prerequisite was unmet and the receipt check did not run.

David's action-board item 11 records the gate closure steps. In the `revitalizedacademy` Netlify project, set the `RVA_R12_PREVIEW_PUBLISHABLE_KEY` variable for Builds > Deploy Previews using the same preview publishable key already configured in Codex. Rebuild PR #160's Deploy Preview and record the published deploy and its matching build receipt. Scheduling Release Engineering owns the approved origin and receipt reconciliation carried from S15-4.

[Netlify deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

## Preview Supabase route

`curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co` returned:

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
curl exit 56
```

DIAGNOSED-AND-OWNED. The Managed Cloud Environment admin owns restoring the direct route and verifying an origin response for preview project `ferlxtisjxdvkjkgkqiy`. This result is gate state. Hosted acceptance remained 0/18 carried and 0/24 total at the check. All 24 steps were unrun.
