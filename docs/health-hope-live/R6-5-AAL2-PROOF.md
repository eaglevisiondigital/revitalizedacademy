# Round 6 AAL2 and Content Library proof

## Readiness result

The source snapshot checked is Round 5 head `cdc9e9675be542d9dbbb50d430b0b8d647840562`. Round 6 adds evidence and procedure files. PR #98's Content Library change is an ancestor of this source. The inspected portal URLs below are network probes and none is a verified proof candidate. Prior metadata puts deploy `6b0c1db9d084eddf86eb6790` at migration commit `5016efd66f064ad8b1610a205ee75e5563233aec` and preview 90 at pre-Content Library commit `abcf446d05fd4c100af3cb9300ba4252c3284e79`.

The authorized synthetic subject must have staff workspace access and an exact sample grant on `ferlxtisjxdvkjkgkqiy`. R6-2's preview Auth read-back found no user with reserved alias `rva-r4-2-mfa@example.invalid`. Neither a sample URL and grant for that identity nor a suitable candidate deployment bound to the isolated project was established. The Route A pack fails the one-pass input check. Route B additionally requires the fixture to enroll an authenticator inside DT's browser session, so a fixture with an authenticator enrolled by the engineer cannot be shared for that route. With an engineer-only authenticator the run is Route A only, subject to its other inputs being verified.

## Route A staging and boundary

Executed the local source evidence check in [the verification record](R6-5-VERIFICATION.md). The existing DOM regression resolves the exact panel, dialog target, and alternate navigation locally and passed 1/1. Inspected the candidate and fixture inputs above. The first hosted step is HTTPS CONNECT to the immutable, isolated deployment supplying the exact sample URL. Since no matching deployment was established, tested the boundary using the following candidate and Auth URLs without authentication:

```text
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-90--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
```

The dry run exercised the local check and the proxy boundary. It could not establish that the eventual hosted pass requires only network remediation.

## Ordered hosted steps for Routes A and B

The following read-only verification sequence is staged pending the exact inputs above. Route A uses the engineer's browser and its own verified preview fixture. Route B uses DT's existing authorized browser session and a fresh preview-only fixture whose authenticator DT enrolls in that session. Start with a clean profile for the test account on either route.

1. At the verified immutable sample URL, use the exact synthetic account with the sample grant. Log the deployment ID, source SHA, preview binding, nonsecret fixture identifier, and approved synthetic sample title.
2. At the sample entry gate, capture the visible authenticator prompt and the absence of the opened sample before verification. In Route B use the fresh account to complete authenticator enrollment in this browser session. In Route A verify with the account's preview authenticator. Capture the reported AAL2 result, then check the authenticator controls at desktop width and 375 CSS pixels. Every action must fit its container and verification must finish without an error. Capture both widths with setup materials and credentials excluded.
3. Open the same sample URL. Record the rendered synthetic sample title, URL and successful request status. Record the request ID if present. Exclude tokens, QR setup material, and one-time codes.
4. On the same deployment open `/portal/#content-library` in the authorized staff workspace. Capture the selected top-level **Content Library** tab and visible **Knowledge Base** and **Courses** controls. Select **Knowledge Base**, capture the open management dialog without displaying content, then close it. Select **Programs > Content Library** and capture the same panel with the same controls.
