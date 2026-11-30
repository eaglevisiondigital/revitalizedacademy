# Round 9 Founder AAL2 and Content Library proof routes

## Staging result

**Both routes are incomplete.** The source inspected is `5cb73e74801a5b92b67fafb5d1b5b89494a83ed5` on the Founder line. Its Content Library regression passed. Its tree lacks `portal/portal-roadmap-saved-review.js`; the historical copy at `c93d1ae0bfee91399e289255f61ca38ee937b522` is explicitly production-only and cannot run as a preview fixture. The current linked preview guard also selects `bvooallokgfktssadsrv`, outside the approved fixtures project `ferlxtisjxdvkjkgkqiy`. The exact tested immutable preview containing both surfaces and the approved binding is missing.

| Read-only candidate checked | Netlify source | Source and project result |
| --- | --- | --- |
| `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | `af1070f8b969960141b0183fce98e1b403f8b9b2` | Ready deploy preview. Source lacks Content Library and the protected saved-review module. |
| `6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app` | `5016efd66f064ad8b1610a205ee75e5563233aec` | Ready deploy preview. Both surfaces are missing from source, no functions listed, and the source preview guard binds another staging project. |
| `deploy-preview-81--revitalizedacademy.netlify.app` | Same preview lineage as the preceding deploy | Probe only. |

Preview SQL returned no Auth rows across `rva-r4-2-mfa@example.invalid` (Route A shared fixture alias) and `rva-r9-5-route-b@example.invalid` (fresh Route B reservation), no direct review grant, and no fictional scope. R9-2 independently confirmed zero Auth matches for the shared alias and unavailable supported Auth Admin transport. The Supabase Auth health endpoint also failed before origin. A one-pass pack needs a matching immutable build, the exact safe sample URL and title, a synthetic grant, and a usable Auth identity for each route. Auth fixture creation must use the supported preview mechanism. A Netlify deploy write is unavailable through the configured connector. No successful preview change or hosted proof is recorded.

## Route A staging dry run

1. Local source inspection passed for the top-level Content Library and Programs shortcut, failed for the saved-review module, and identified the wrong linked-preview project. The explicit local artifact built 321 files and contained the top-level Content Library. The local DOM proof passed `1/1` and JavaScript syntax passed `81/81`.
2. Netlify metadata and preview SQL read-back ran. Active synthetic AAL2 fixture and eligible direct sample grant counts were zero. No sample title or URL was established on an eligible candidate.
3. The first hosted boundary was `curl --max-time 10` to the first approved immutable `/portal/` URL. The dry-run probe had no session or fixture data. Two authorized fallback hosts and the preview Auth health endpoint had the same boundary error.

```text
https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ origin=000 connect=403
https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health origin=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
```

The route stops at the preflight checks above until its inputs are in the record. After its exact immutable URL and eligible sample grant are verified, Route A uses the engineer-controlled preview Auth fixture and authenticator with the following evidence sequence.

## Route B DT browser request pack

DT must be able to enroll `rva-r9-5-route-b@example.invalid` inside DT's own browser during the run. It must be a fresh preview-only identity with the eligible staff role, exact synthetic grant, and no shared or pre-enrolled factor. The route is unavailable until that condition is verified. A pre-enrolled engineer-only fixture can support Route A once its prerequisites land.

## Ordered hosted evidence sequence

Apply the same sequence for each route once all its inputs above are confirmed. Keep session tokens, authenticator setup material, QR codes, one-time codes, private records, and unrelated browser content outside the evidence.

1. Open the matched immutable preview staff portal. Record deploy ID, exact source SHA, exact preview origin and `ferlxtisjxdvkjkgkqiy` binding. Sign in as the role-appropriate preview fixture. Verify the synthetic sample remains closed and show the authenticator prompt with setup material hidden.
2. Route B enrolls the fixture's factor within the current DT browser session. Route A uses the engineer-controlled fixture's factor. Perform the normal authenticator check in each route, and capture AAL2 as a redacted assurance label plus verification request status. Verify no UI error, usable controls entirely inside the prompt, and no horizontal overflow at desktop and 375 CSS pixel width.
3. Open the predeclared synthetic saved Roadmap from the authenticated review workspace. Capture visible synthetic title, accessible saved-document content, cited-feedback controls, request status and request ID where exposed. Verify none of the output is from a real record. A session error, missing launcher, empty grant list or overflow fails the sample check.
4. Open `/portal/#content-library` on that same immutable origin. Capture the selected top-level **Content Library** tab, the **Courses** tool and the **Knowledge Base** button. Open **Knowledge Base** and capture its management dialog perimeter/header with content omitted. Close it and follow **Programs > Content Library**. Capture the same panel and dialog launcher to verify the shortcut.

## Acceptance record

Record route, date and time, deploy and source identifiers, project binding, synthetic fixture alias and sample title, pass or fail per step, redacted captures at the evidence points, and applicable status and request ID. The current candidate, Auth and sample gaps are independent of the network allowlist. The dry run above establishes the connection boundary and the missing inputs. It provides no hosted pass for either check.
