# Round 11 Advocate Office hosted rerun after the allowlist save

DT reported that the exact host was added and saved at 8:59 p.m. CST on November 29, 2026. The Route A rerun used the [PR #151 evidence head](https://github.com/eaglevisiondigital/revitalizedacademy/commit/2ae632f37f7aaba8a88b1a150942b2e5cc5fb234) and the same immutable PR #92 reference, deploy `6b0c1f0ebd18819b88c1e767` at source `af1070f8b969960141b0183fce98e1b403f8b9b2`.

At 8:59 p.m. CST the running environment reported a current observation, desired and observed spec revision `1`, restricted mode, enforced state, `allowed_hosts: []` and the `package_managers` preset. The editor save had been reported separately. The running environment's allowlist still did not contain the host at this read.

The Route A dry run exited 0. It reached the first request boundary at 8:59:57 p.m. CST, `GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate`. The exact GET through the configured proxy returned exit 56:

```text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

A follow-up control-plane read at 9:00:17 p.m. CST again showed the same current enforced revision and empty list. The exact GET repeated at 9:00:23 p.m. CST returned the same exit 56, origin HTTP 000 and CONNECT 403.

The tunnel response contains no origin HTTP response or Netlify request ID. Hosted replay stopped at the GET with 0/15 function outcomes and 0/2 login outcomes. The [previously recorded candidate, fixture and release artifact gaps](round11-r11-5-office-evidence.md) still apply. The required full hosted acceptance and exact unpublished candidate parity remain open.
