# S2-1 current preview allowlist

Hosted work CANNOT run now.

## Quoted HTTPS evidence

From `/workspace`, I ran one `curl -sS -I --max-time 15 https://<host>/` per host with inherited proxy and TLS configuration. All four commands exited 56. The response lines below are from the CONNECT proxy.

### Bundle-named scheduling host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

### Exact PR #160 deployment `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

### Preview Supabase `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

### Supplementary PR alias `deploy-preview-160--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

## Enforced Cloud Environment policy

The Cloud Environment status returned these selected fields for this instance.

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

Matching the four hostnames against `effective_allowed_hosts` for exact and wildcard entries returned `[]`.

## Provider-confirmed candidate identity and S2-3 target

Netlify returned the following metadata for the bundle-named host. [PR #92 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

```json
{
  "id": "6b0c1f0ebd18819b88c1e767",
  "review_id": 92,
  "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
  "context": "deploy-preview",
  "state": "ready",
  "links": {
    "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
    "alias": "https://deploy-preview-92--revitalizedacademy.netlify.app"
  }
}
```

Netlify returned the following metadata for the PR #160 exact-head deploy. [PR #160 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26) · [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)

```json
{
  "id": "6b0dbeff3a693f25d01bec26",
  "review_id": 160,
  "commit_ref": "b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1",
  "context": "deploy-preview",
  "state": "error",
  "published_at": null,
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "links": {
    "permalink": "https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app",
    "alias": "https://deploy-preview-160--revitalizedacademy.netlify.app"
  }
}
```

S2-3's target is the provider-confirmed immutable exact-head PR #160 deploy permalink. This attempt's permalink is `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`. A published S2-4 successor needs its own exact identity and fresh HTTPS status line before the live run. [Current candidate establishment](s2-1-establishment.md)
