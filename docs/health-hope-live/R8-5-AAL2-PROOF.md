# Round 8 Founder Roadmap proof

Source under review is `92bba5b08dd7d108c9100b9bf742ff5a88cc2740`. The [Round 8 verification](R8-5-VERIFICATION.md) records the local Content Library result. This hosted pack is incomplete on both routes.

| Checked immutable candidate | Netlify source | Git source inspection |
| --- | --- | --- |
| `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | `af1070f8b969960141b0183fce98e1b403f8b9b2` | `portal/portal-shell.js` lacks the top-level Content Library entry |
| `6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app` | `5016efd66f064ad8b1610a205ee75e5563233aec` | Same gap |

Neither candidate contains the verified placement. The R8-2 Auth read-back returned zero matches for reserved synthetic alias `rva-r4-2-mfa@example.invalid`. No matching preview sample grant or URL is established. A proven preview binding to `ferlxtisjxdvkjkgkqiy`, an eligible staff fixture, and a synthetic sample grant with exact URL and title are required. The candidate URLs are network probes.

## Route A dry run

The local DOM regression passed 1/1. The Git source and preview Auth checks above failed the exact-input requirement. The first hosted boundary is HTTPS CONNECT to the immutable preview portal. The dry run stopped at the unauthenticated probe and obtained:

```text
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
```

## Hosted evidence sequence

Route A uses the engineer's authenticator for the exact preview fixture. Route B requires a **fresh preview-only fixture** whose enrollment can be completed inside DT's browser during the run. An engineer-enrolled fixture supports Route A only. The fresh fixture is currently unavailable.

1. On the immutable preview bound to the isolated project, open the exact synthetic sample URL as the verified staff fixture. Capture the deployment ID, source SHA, project binding, fixture alias, and the closed sample with the authenticator prompt visible.
2. Verify the authenticator. In Route B, first enroll it within DT's browser. Capture the AAL2 result and desktop and 375 CSS pixel layouts with all actions inside their containers. Verification must finish without an error. Keep setup information, credentials and one-time codes out of the record.
3. Open the same sample. Record its visible synthetic title, request status and request ID if present.
4. In the same preview navigate to `/portal/#content-library`. Capture the selected top-level **Content Library** tab and its **Courses** and **Knowledge Base** controls. Open **Knowledge Base** and capture the management dialog without its content. Close it, open **Programs > Content Library** and capture the same panel.
