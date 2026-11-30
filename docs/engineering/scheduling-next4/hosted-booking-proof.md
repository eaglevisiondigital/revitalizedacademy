# Scheduling Next Round 4 · S4-2 hosted booking proof

MODE B, hosted work CANNOT run now.

## Opening probe and diagnosed-and-owned closing

On November 30, 2026, the round's opening execution sent one unauthenticated HTTPS HEAD request to `/` on each host. The command used `curl -sS -I --max-time 15`, inherited the environment's proxy and TLS settings, and displayed the HTTP status and curl error. Each command exited with status 56.

`6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

`6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

`ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

The effective Cloud environment network configuration blocked the tunnels. The environment status reported these fields:

```json
{
  "observations_current": true,
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": ["package_managers"]
  }
}
```

The reported `effective_allowed_hosts` contained none of the three hostnames above. The connection failures came from the Cloud proxy before reaching the preview services.

**Owner:** David, the environment configuration owner. The host allowance is the remaining action for this handoff. Mode B hosted booking acceptance has 0 of 18 steps executed and no hosted results to claim.

## David's allowlist action

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

Verify afterward with a fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.
