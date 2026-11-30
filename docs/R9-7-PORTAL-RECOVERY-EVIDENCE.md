# Round 9 portal password recovery evidence

## Source and scope

The public **Forgot your password?** control on `/portal/` calls `supabase.auth.resetPasswordForEmail`. The source matches GitHub main `79debed92925b920f9052d9c522a796bbf929223`, PR #92’s historical preview deploy source `af1070f8b969960141b0183fce98e1b403f8b9b2`, and [PR #124](https://github.com/eaglevisiondigital/revitalizedacademy/pull/124) at `4c780069278bd3130d33d7883a6f0f4876ea73dd`. Round 9 starts from the latter’s branch `codex/rva-round8-office-20261129`. The developer-facing API contract pairs `resetPasswordForEmail` with a recovery callback and a password update. [Supabase recovery reference](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail)

[PR #126](https://github.com/eaglevisiondigital/revitalizedacademy/pull/126) at `0aaf0772b0535a2bfb26ff0fa8551aa4458da7e5` carries a different portal contract. Its `staff-password-reset` handler requires an active staff directory row before generating a link and uses its configured Resend path. The member recovery function has its own member-eligibility boundary. The reported Health Advocate incident uses the public portal recovery path as the code candidate. The evidence does not identify the URL or submitted address from the historical attempt.

## App defect and fix

The predecessor hardcoded the production Supabase project in the login and reset pages and hardcoded the production callback in the reset request. In an isolated preview this source would route the Auth operation or callback outside the test project. Commit `a517742fa7742a799e5714bc46164edff4f8abf1` uses the existing validated `RVA_ENV` binding and recovery URL in both pages, and wires the runtime scripts into the built reset page. Both pages decline to initialize Auth when that environment is unavailable. The success acknowledgement is the same for an accepted request on either email. The build retains its existing production mapping for the production host.

The focused regression tests failed against the unmodified source and passed against the fixed source. The established staff session tests also passed.

```text
Baseline #124: tests 4, pass 0, fail 4, BASELINE_EXIT=1
Fixed source and staff-session regression: tests 11, pass 11, fail 0
Local mock transport: request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1.
Wrong email: approved generic acknowledgement, mock recovery events 0, captured messages 0.
PASS built runtime scripts load on portal/index.html
PASS built runtime scripts load on portal/password-reset.html
{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
```

The build command generated files locally. The tests did not connect to production. No production access, changes or mail were performed.

## Local provider proof

The fixed portal and reset HTML ran with the pinned browser SDK `@supabase/supabase-js@2.57.4` against disposable loopback Supabase Auth `supabase/gotrue:v2.177.0` and Mailpit `axllent/mailpit:v1.26.0`. Auth and the mail capture transport were real local services. Browser DOM execution used jsdom. The harness restricted Auth traffic to loopback and handled unrelated staff RPCs locally. No external mail route was connected.

Supported local Auth Admin calls produced an unconfirmed invite and then a distinct Magic Link for the existing fixture. Redeeming the latter confirmed the fixture before the recovery run. Readback checked the confirmation timestamp and whether the password field was populated without retrieving its contents. The app click initiated the reset, and the audit count was measured against a checkpoint taken immediately before the app request. The captured link came from that app request. The exact sequence returned:

```text
GoTrue HTTP=200
LOCAL fixture: invited, confirmed=false and has_password=false; generateLink(magiclink) HTTP 200; verify type=magiclink HTTP 303; confirmed=true, has_password=false.
LOCAL exact email: POST /recover HTTP 200, user_recovery_requested=1, recovery_sent=true, Mailpit captured exactly 1 reset message.
LOCAL recovery: GET /verify HTTP 303; callback form opened; PUT /user HTTP 200; has_password=true.
LOCAL fresh password sign-in: POST /token?grant_type=password HTTP 200.
LOCAL wrong email: POST /recover HTTP 200; recovery events +0, captured messages +0; same acknowledgement: If that email is on file, a reset link will be sent. Open the link to choose a new password.
```

The wrong-email result came from the same 200 response at the Auth layer with zero new recovery events and captured messages. It reproduces no-enumeration behavior in the tested GoTrue version. The portal gives each accepted request the same acknowledgement. The evidence proves the mechanism on the corrected local candidate. The preview account and production incident require their own evidence. [Supabase Auth source](https://github.com/supabase/auth/tree/v2.177.0)

## Preview account and hosted chain

Read-only preview SQL, filtered to the two reserved fixture addresses, returned:

```json
[{"exact_user_rows":0,"wrong_user_rows":0,"confirmed_without_password":0}]
```

A preview Auth log query filtered to those fixture addresses returned `{"result":[{"matching_auth_records":0}]}`. This query occurred without a hosted test request. It is an opening observation, not evidence for the wrong-email control. The Supabase Management project read returned `NotFoundException: Project not found`. The current preview redirect allowlist and mail capture transport could not be observed through the connected tools. The first requires the exact immutable preview-origin recovery callback, and the latter requires a capture-only route for the synthetic inbox or independently verified artifact-only mode. No supported Auth account creation was performed against hosted preview.

The Cloud Environment snapshot reported `observations_current=true`, mode `restricted`, state `enforced`, `allowed_hosts=[]` and preset `package_managers`. Route A local preflight passed. Its first network step was an anonymous portal document GET. The unrelated historical deploy is a connectivity target only because its source lacks the fix and carries the production Auth binding.

```text
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 URL=https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 URL=https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

| Requested hosted proof | Result and layer |
| --- | --- |
| A. Confirmed magic-link fixture without password | Unverified. Preview Auth rows for the exact fixture and control are zero. Auth Admin access and fixture provisioning were unavailable. |
| B1. App request reached preview Auth | Unverified. Netlify document GET and preview Auth health GET stopped at proxy CONNECT 403 before origin. The available immutable candidate lacks the fix and targets the production Auth project. |
| B2. Recovery event | Unverified. No exact-email application request ran. The opening fixture-filtered query returned zero matching Auth records. |
| B3. Delivery or artifact | Unverified. No recovery event occurred and the preview mail transport is unknown. The recorded management error is `NotFoundException: Project not found`. |
| B4. Recovery callback and password completion | Unverified. No hosted recovery artifact or fixed preview callback was reached. |
| B5. Fresh password sign-in | Unverified. No hosted synthetic password was set. |
| C. Wrong-email hosted control | Unverified. No live control request ran. Local provider behavior describes this mechanism, and the historical account attempt remains unobserved. |

The [Route A and B pack](R9-7-PORTAL-RECOVERY-ROUTES.md) stages the exact connectivity candidate and the ordered steps and evidence fields. Its staging review verified zero fixtures and the candidate binding mismatch. The browser’s first boundary is the anonymous portal GET. The hosted procedure still fails the one-pass input requirement because the exact isolated deploy, confirmed fixture and preview capture path are absent or unverified.

The [DT statement](R9-7-DT-FIX-STATEMENT.md) preserves the exact-email reset instruction and the limits of the reported case evidence.

## Blocker register

```text
Portal forgot-password hosted chain and wrong-email control; R9-7; it is a hosted proof run awaiting the allowlist step
Portal recovery hosted candidate and fixture readiness; R9-7; the known immutable deploy binds production Auth and lacks the fixed code, and preview readback found zero exact and control fixture rows; supported preview Auth Admin provisioning and an immutable preview with the corrected source and binding remain unavailable
Portal recovery preview Auth and mail configuration; R9-7; preview management returned NotFoundException: Project not found, so the exact callback allowlist and capture-only mail path could not be read and no recovery artifact was produced; the run needs the corrected candidate's exact preview recovery URL and a verified synthetic capture route or artifact-only mode
```
