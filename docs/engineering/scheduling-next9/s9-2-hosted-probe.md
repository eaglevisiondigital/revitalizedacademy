# S9-2 hosted scheduling probe and closing

MODE B, hosted work CANNOT run now (the readback is still empty, or the probes still return CONNECT 403).

## Round-first readback and probe

The Cloud allowlist was treated as possibly published since the Round 8 readback. The Cloud Environment provider reported the following current values before the probe.

```json
{
  "environment_id": "ccarenv_b64_Y2NhcmVudl9lNzE2OWJjNGFhMjg4MTkxOTBhZTdlZDM3Y2ZiMTIzYw",
  "observations_current": true,
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": []
  }
}
```

The provider's `effective_allowed_hosts` included package-manager presets. All three probe hosts were absent. On November 30, 2026 at 20:06:37 CST, the runner sent one request per HTTPS root using the environment's normal HTTPS path and `curl -sS -I --connect-timeout 8 --max-time 15`. Each command exited 56. The returned HTTP line belongs to the rejected CONNECT, before a target response.

### `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 02:06:37 GMT
server: envoy
connection: close

```

### `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 02:06:37 GMT
server: envoy
connection: close

```

### `ferlxtisjxdvkjkgkqiy.supabase.co`

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 02:06:37 GMT
server: envoy
connection: close

```

## Diagnosed-and-owned closing

The enforced Cloud environment configuration blocks scheduling preview transport, as the readback and the three CONNECT failures show above. David owns the allowlist Publish action. The booking proof stands at **0/18**. No hosted step ran or is claimed.

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

As the next proof attempt's first action, run a fresh probe and readback from the engineer environment. Quote the non-empty allowed-hosts state and a status line instead of CONNECT 403.

## One-pass verification package

The standing package is [S8-2 one-pass hosted booking verification](../scheduling-next8/s8-2-one-pass-hosted-verification.md), originally published at [`c6acbdcc141775add328e18b30c49d52d14d46d4`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c6acbdcc141775add328e18b30c49d52d14d46d4/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md). The imported package matches the original byte for byte. Its SHA-256 is `f5850842550dbffb713d210f6333adc4a46eb3e3cedfd06ba5b992026f098fd2`. It carries the 18 ordered steps, exact fixture inputs and evidence form. The Round 8 probe and readback are [recorded separately](../scheduling-next8/s8-2-hosted-probe.md).

At the opening of this round, GitHub's `refs/pull/160/head` resolved to `629210135fc51db2b51797ad941467c0ddf90326`. Netlify provider metadata for deploy `6b0e1351a188bf3730108d1c` at that head reports `review_id: 160`, `context: deploy-preview`, `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. At run start, re-read the full candidate head and the preview deploy attached to that head as the package requires. Apply S9-3's preview migration receipt and index read-back in step 10 and S9-4's exact-head preview publication record as gates. If transport passes but the exact candidate preview is unpublished, use `MODE A, hosted proof blocked on exact-candidate Deploy Preview publication` under S9-4. If the receipt is open and the ordinary booking form rejects a conflicting fixture booking, quote the surface result and record `FAIL — surface rejection observed, index-backed protection unproven` with the S9-3 owner. Record any unreachable selected preview origin or preview backend against the Cloud environment configuration before authentication.
