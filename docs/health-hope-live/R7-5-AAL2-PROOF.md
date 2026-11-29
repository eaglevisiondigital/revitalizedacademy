# Round 7 preview proof for Founder Roadmap AAL2 and Content Library

Source reviewed at `0d77da75b74470469c26dc7cbaae107a3b5dfe2e`. The [local Content Library regression](R7-5-VERIFICATION.md) passed. The first network step is HTTPS CONNECT to the immutable preview. The authorized probe URLs reached this boundary:

```text
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
```

**One-pass result: incomplete.** No probe URL was established as an immutable candidate bound to preview Supabase project `ferlxtisjxdvkjkgkqiy` and containing the inspected source. R7-2 reported zero preview Auth rows for the reserved alias `rva-r4-2-mfa@example.invalid`. The exact synthetic sample URL and matching preview grant remain unestablished. An authenticated route is not runnable from this pack alone.

## Route A

After the input blockers are resolved, use the isolated deployment and exact synthetic staff fixture with a preview sample grant and the engineer's test authenticator. Capture the deployment ID, source SHA, project binding, nonsecret fixture identifier, and sample title. Open the sample URL, confirm the sample remains protected at the authenticator gate, verify the session reaches AAL2, and capture the controls at desktop and 375 CSS pixels with no overflow or error. Open the exact same sample URL and record successful status, rendered synthetic title, and request ID if present. On the same preview go to `/portal/#content-library`, capture the selected top-level **Content Library** tab and **Knowledge Base** and **Courses** controls, then capture the opened management dialog and the Programs shortcut to the same panel. Exclude credentials, tokens, setup material and one-time codes from all evidence.

## Route B

Use the same isolated preview deployment and the same ordered assertions and capture points as Route A. Route B requires a fresh synthetic staff fixture with the exact preview sample grant whose authenticator enrollment DT can complete in DT's browser during the run. The existing alias is absent and no such fixture has been verified. A fixture enrolled with an engineer-held authenticator supports Route A only. No Route B run or hosted acceptance was recorded.
