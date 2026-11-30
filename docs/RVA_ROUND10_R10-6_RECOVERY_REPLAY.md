# Round 10 portal password recovery replay

The Round 10 branch carries the runtime-bound exact-email recovery behavior from [the Round 9 fix](https://github.com/eaglevisiondigital/revitalizedacademy/commit/a517742fa7742a799e5714bc46164edff4f8abf1) into the migration line. [Round 9 provider baseline and replay](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35/docs/R9-7-PORTAL-RECOVERY-ROUTES.md).

## Route A

1. Verify the branch head and run `node --check portal/portal.js` and `node --test tests/portal-password-recovery.cjs tests/environment.cjs tests/staff-email-reconciliation.cjs`. Verify the built `/portal/` and `/portal/password-reset.html` inject `/runtime-config.js` and `/js/environment.js` in that order.
2. The first network boundary is an anonymous GET of `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/`. Record transport and document status. `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` is the second anonymous connectivity check. The historical Office host is only a connectivity target. It serves source `af1070f8b969960141b0183fce98e1b403f8b9b2`, which lacks this source fix and binds production Auth.
3. Open the real candidate from [the portal pack](RVA_ROUND10_R10-6_PORTAL_PACK.md). Capture its immutable deploy ID, tested source, exact Web host and preview project binding. Require `ferlxtisjxdvkjkgkqiy` and a callback whose origin matches the reviewed runtime configuration. Read the preview Auth URL configuration to confirm that exact `/portal/password-reset.html` callback. Verify a capture-only mail path or artifact-only mechanism for these fixtures. Stop before sign-in or reset until all conditions are verified.

## Route B and browser chain

1. In the approved browser session, open the same connectivity target and then the verified actual deploy entry from Route A step 3. Compare the built runtime config and project for the exact deploy, then confirm its configured recovery URL in preview Auth.
2. In preview Auth read back `rva-r9-7-passwordless@example.invalid` as one email-confirmed fixture with no password credential and an attributable magic-link confirmation. Read back `rva-r9-7-passwordless-control@example.invalid` as zero users. Verify capture is private and that no message leaves the preview transport. Keep recovery links, tokens and credential values private.
3. On `/portal/`, enter the exact fixture email and select **Forgot your password?**. Capture the generic acknowledgement, request origin and status for `/auth/v1/recover`, the timestamp, and the preview recovery event count or redacted event reference.
4. Verify a matching capture record or preview-only artifact. Open the original artifact privately, verify **Choose a New Password** at the configured preview callback, set a synthetic password and record the update status and resulting credential presence as a boolean. Open a new session and use the exact email and password. Record successful preview Auth sign-in and exact synthetic fixture identity.
5. Submit the wrong-email control in a fresh session. Verify the same acknowledgement and zero new matching recovery events, messages and Auth rows. Record per-step results and stop at the first missing entry gate.

The branch passed focused local recovery tests and local runtime readback. The hosted replay reached no origin. The exact and control fixture readback was zero, and the exact redirect and capture configuration remain unverified. This pack is below one-pass readiness. [Round 10 evidence](RVA_ROUND10_R10-6_EVIDENCE.md).
