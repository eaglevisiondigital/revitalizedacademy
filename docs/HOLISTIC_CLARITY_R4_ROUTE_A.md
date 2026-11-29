# Holistic Clarity Module 1 Route A

The engineer environment opens the hosted check at https://deploy-preview-81--revitalizedacademy.netlify.app/member/. The second recorded preview is https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/. Only use the preview identified by the import manifest as connected to preview Supabase project `ferlxtisjxdvkjkgkqiy` and carrying the imported draft. Read-only HEAD probes to both paths on 2026-11-29 at 12:22 PM CT returned Envoy HTTP 403 during CONNECT, with curl exit 56.

One-pass acceptance sequence:

1. Probe the manifest's preview URL with `curl -sSI --connect-timeout 8 --max-time 12 URL`. Record timestamp, URL, transport exit, HTTP status and whether a browser reaches the ReVitalized member sign-in. A proxy or preview protection error means transport is blocked.
2. Confirm the import manifest names the deployed preview URL and deploy ID, the Module 1 source lesson list in order, the expected link type for each lesson, and the preview-only member fixture enrolled in Holistic Clarity. Record these identifiers without credentials. If any of these inputs are missing, record the missing input and stop. A 200 from the preview is reachability evidence only.
3. Run the [browser procedure](./HOLISTIC_CLARITY_R4_ROUTE_B.md) on the identified preview with the enrolled fixture. A single execution covers the Module 1 course and all imported lesson layouts at both viewport sizes. Attach the screenshots, match results for source title and order, and link results to the acceptance record.
4. Record overall PASS only when every applicable render check passes, FAIL for a reached check that differs from the expected state, and BLOCKED with the exact reason for any prerequisite or unreached check.

Acceptance record fields: time CT, URL, deploy ID, preview project, fixture ID, manifest reference, viewport, lesson title, expected and actual state, screenshot, result. This round has no manifest or enrolled Module 1 fixture because all 44 source slots await transport.
