# S5-2 hosted booking proof

MODE B, hosted work CANNOT run now.

## Diagnosed-and-owned closing

Environment configuration blocked access to both hosted proof surfaces. Hosted booking proof completed 0 of 18 steps. No hosted step was run or claimed. The preview Supabase probe also hit the environment denial. S5-3 owns the preview migration receipt and its clearing action.

### First action probe

On November 30, 2026, the engineer environment sent an HTTPS `HEAD` request to `/` on each listed host with TLS verification on, no credentials, and no redirects. Curl used the environment’s configured proxy. The `403` status lines came from the CONNECT tunnel.

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
ferlxtisjxdvkjkgkqiy.supabase.co
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

The managed environment status quoted `"observations_current":true` and the following fields under `network_policy`.

```json
{
  "mode": "restricted",
  "state": "enforced",
  "allowed_hosts": [],
  "presets": ["package_managers"]
}
```

None of the three probed hosts appeared in `effective_allowed_hosts`. The observed configuration version matched the latest published configuration version.

### David’s environment allowlist publish action

David owns the environment allowlist publish action.

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

A fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.
