# S6-2 hosted booking proof

MODE B, hosted work CANNOT run now.

## Diagnosed-and-owned closing

The enforced Cloud environment allowlist blocks the HTTPS CONNECT tunnel to both Netlify proof hosts and the preview Supabase host. David owns publishing the two Netlify host entries in the environment settings. Hosted booking acceptance stands at 0 of 18. No hosted step ran or is claimed. S6-3 owns the preview migration receipt and S6-4 owns publication of the candidate's exact Netlify Deploy Preview.

### First-action probe

At 15:59:25 CST on November 30, 2026, the engineer environment made one credential-free HTTPS `HEAD` request to `/` on each host, with TLS verification and no redirects. Curl exited 56 for each request. The proxy supplied each `403` during CONNECT.

`6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 21:59:25 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

`6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 21:59:25 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

`ferlxtisjxdvkjkgkqiy.supabase.co`

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Mon, 30 Nov 2026 21:59:25 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
```

The managed environment status reported `"observations_current":true` and these fields under `network_policy`.

```json
{
  "mode": "restricted",
  "state": "enforced",
  "allowed_hosts": [],
  "presets": ["package_managers"]
}
```

The effective list contained package-manager hosts and omitted all three probed hosts. The source configuration version matched the latest published configuration version. Preview Supabase reachability remains a separate prerequisite to sign-in and booking.

### David’s environment allowlist publish action

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

A fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

### One-pass verification package

[One-pass hosted booking verification](s6-2-one-pass-hosted-verification.md) pins the candidate and exact-head preview permalink, gives role-matched fixture and input sources, and specifies the ordered 18 observations and evidence form. The future operator first re-reads the matching provider publication and preview backend status. This round's record contains only the three transport probes.
