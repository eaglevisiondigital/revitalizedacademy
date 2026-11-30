# Round 9 portal recovery verification

The code under test is `a517742fa7742a799e5714bc46164edff4f8abf1`. The named preview project is `ferlxtisjxdvkjkgkqiy`. The historical connectivity target is Netlify deploy `6b0c1f0ebd18819b88c1e767`, source `af1070f8b969960141b0183fce98e1b403f8b9b2`, at `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/`. The historical source has production Auth binding and lacks the fix. No isolated immutable deploy of the fix, verified capture route, or hosted fixture exists in the Round 9 evidence. The current proof stops at the boundary or failed preflight.

## Fixture staging evidence

The repeatable local provider sequence used supported Auth Admin `generateLink` with type `invite` to create an unconfirmed fixture without a password, followed by type `magiclink` for the same existing fixture. Redeeming the Magic Link confirmed the address. The required preview readback is one exact fixture row with confirmed email and an unset password credential, corroborated by that magic-link event. This staging must already exist before the hosted browser checklist begins. Preview readback found zero matching rows.

## Route A

1. From the branch root, run `git merge-base --is-ancestor a517742fa7742a799e5714bc46164edff4f8abf1 HEAD`, `node --check portal/portal.js` and `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/portal-password-recovery.cjs tests/staff-session-runtime.cjs`. Record the exact commit and test counts. This is the same local branch staging preflight used for the evidence record.
2. The first network step is the anonymous portal document GET. Record proxy CONNECT, origin status, effective URL and curl exit status. A second connectivity-only GET establishes access to the preview Auth host. Neither GET requests a reset.

   ~~~sh
   curl --max-time 12 -sS -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} URL=%{url_effective}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/
   curl --max-time 12 -sS -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} URL=%{url_effective}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
   ~~~

3. Use the ordered acceptance steps below after verifying all exact hosted inputs. Shared evidence contains status, timestamps, counts, fixture identifiers and redacted event references.

## Route B and shared browser acceptance

1. Open the exact portal connectivity URL above in a private window. Capture final URL and document status. Check Netlify deploy identity, source SHA and the browser-facing `/runtime-config.js` and recovery page. Require immutable hosted source containing the fix, `ferlxtisjxdvkjkgkqiy.supabase.co` as the Auth origin, and the exact same deploy origin plus `/portal/password-reset.html` as the recovery callback. The historical deploy fails code and source-binding preflight. Stop before authentication if any check fails.
2. In the approved preview dashboard, read Auth URL Configuration and capture the exact callback allowlist entry. Verify the designated capture-only mail route handles `rva-r9-7-passwordless@example.invalid` and cannot deliver externally. Record configured capture transport and project ID. Confirm the existing exact fixture has one Auth row, `email_confirmed=true`, `password_credential_set=false` and traceable magic-link confirmation. The exact negative-control address is `rva-r9-7-passwordless-control@example.invalid`, reserved for this case. It must have zero Auth rows. Capture those counts and the redacted confirmation event. Stop at missing inputs.
3. In the fresh portal window, enter `rva-r9-7-passwordless@example.invalid` and select **Forgot your password?**. Capture the app acknowledgement and the `POST /auth/v1/recover` request origin and status. Expect a 2xx response and “If that email is on file, a reset link will be sent. Open the link to choose a new password.” In preview Auth readback, capture the recorded recovery timestamp and the matching recovery audit event for this fixture. Keep the credential and request payload out of the evidence.
4. Read the preview capture system’s result for the same synthetic address and timestamp. Record the delivery-to-capture record and its redacted identifier. If the verified environment produces a recovery artifact without a delivery path, name the exact mail configuration and record the original generated artifact’s existence privately. Require an artifact from the app request to continue.
5. Open only the original captured recovery artifact in a fresh private window. Verify the URL origin is the approved preview and the visible heading is **Choose a New Password**. Enter a new private synthetic password twice and submit. Capture the Auth update status, **Password changed successfully**, and the preview readback `password_credential_set=true`. Remove cookies, password entries and URL tokens from evidence.
6. In another fresh browser session, sign in to the same preview portal using the exact synthetic email and new password. Capture `POST /auth/v1/token?grant_type=password` status, Auth session presence and whether that session is for the exact synthetic identity. Record any later workspace permission result separately.
7. In a fresh private window, submit the wrong-email control from step 2 through the same button. Capture response status and the identical app acknowledgement. Verify zero new matching Auth recovery events, zero new captured messages and zero account rows for the control. Telemetry comparison starts at the checkpoint just before this request.
8. Record PASS or FAIL and the observed layer for each hosted step. Store only redacted evidence. The local proof and configuration status are in the [Round 9 execution record](R9-7-PORTAL-RECOVERY-EVIDENCE.md).
