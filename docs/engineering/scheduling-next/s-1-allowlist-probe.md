# S-1 · Effective preview allowlist

Hosted work CANNOT run now.

## Effective policy and verbatim HTTPS probes

The current Cloud Environment status returned these fields:

```json
{
  "observations_current": true,
  "spec_revision": "1",
  "observed_spec_revision": "1",
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": ["package_managers"]
  }
}
```

The exact and wildcard match of the returned `effective_allowed_hosts` against the probed hosts returned `[]`. The attachment records grants in a different task. The current status and these requests establish the state for this environment.

Each probe ran in the current engineer environment with inherited proxy and TLS settings, without credentials or redirect following. The command was `curl -sS --max-time 20 -I -o /dev/null -w '%{http_version} %{response_code}\n' "https://$host/"`. Each command exited 56. The CONNECT failure stopped the request before an origin response.

### Bundle-named preview · `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

### Candidate-related PR #160 staging alias · `deploy-preview-160--revitalizedacademy-staging.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

### Supabase preview · `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

### General R12 task host · `r12g2-recovery--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

### General R12 task host · `6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

### Additional probe of the conventional non-staging alias · `deploy-preview-160--revitalizedacademy.netlify.app`

No candidate association for this hostname was established.

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

## Candidate deployment identity

The R12 acceptance and SF-3 follow-up records point to `deploy-preview-160--revitalizedacademy-staging.netlify.app` as the mutable alias for PR #160. The opening PR head was `afed8496a80338aa81476397c75654c30f923e5a`. Netlify's `get_deploy` for the attachment's ID independently returned these fields:

```json
{
  "id": "6b0c1f0ebd18819b88c1e767",
  "state": "ready",
  "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
  "review_id": 92,
  "branch": "codex/rva-h13-advocate-office-recovery",
  "context": "deploy-preview",
  "links": {
    "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
    "alias": "https://deploy-preview-92--revitalizedacademy.netlify.app",
    "branch": null
  }
}
```

[Netlify deploy receipt](https://app.netlify.com/sites/ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06/deploys/6b0c1f0ebd18819b88c1e767) · [GitHub PR #92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) · [Candidate alias source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bd41da9ac7436a1e092a33944379c9b176e266c2/docs/engineering/scheduling-followup/sf-3-hosted-proof.md#part-a--effective-allowlist-and-preview-identity)

The Netlify connector located `revitalizedacademy-staging` at site ID `071b252e-a922-4846-a784-8dca1edad377`. Its five latest entries were all reported as `codex/staging · production` for the separate staging site. Their IDs were `6b0ad81ef4fc0d27e3300010`, `6b0ad8074d52b5a1c0a36d71`, `6b0ad6ec62b22da7f690f260`, `6b0ad5e5b92afcdc80e78ad5`, and `6b0ad5b515f4886f46b28180`. The GitHub combined legacy status result for the opening head was `{"statuses":[]}`. Its Git subject is `[skip netlify] Record preview migration read-back and final hosted blocker`. [Staging Netlify deploy list](https://app.netlify.com/sites/071b252e-a922-4846-a784-8dca1edad377/deploys) · [Candidate commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/afed8496a80338aa81476397c75654c30f923e5a)

**Named record gap — immutable candidate host.** The Netlify deployment receipt matching the full candidate SHA and preview Supabase ref is missing from the available records. The scheduling preview deployment owner, S-3/R12-6, holds or must obtain the matching provider deploy ID, commit, exact immutable hostname, and runtime binding. S-3's live target is that verified immutable preview for the current PR #160 candidate, including the S-4 successor if it becomes the candidate. David's packaged settings action publishes the attachment's explicit PR #92 hostname. If the exact candidate hostname needs a grant, the environment publisher must publish that hostname as well, followed by a fresh probe from the engineer environment.
