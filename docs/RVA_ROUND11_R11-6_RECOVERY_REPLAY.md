# Round 11 portal password-reset replay

The tested behavior is on [R10-6 `20e27ed1a10ec47efefe48f9a7e1c52cd0717f61`](https://github.com/eaglevisiondigital/revitalizedacademy/commit/20e27ed1a10ec47efefe48f9a7e1c52cd0717f61). The opening network target is `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/`. Netlify reports that PR #92 historical deploy at `af1070f8b969960141b0183fce98e1b403f8b9b2`; its source uses production Auth and lacks the corrected portal flow. Use only anonymous connectivity diagnostics at that host. The exact corrected hosted candidate, verified intentionally passwordless synthetic fixture, and private preview Auth callback and capture settings remain open. [Readback and local provider evidence](RVA_ROUND11_R11-6_EVIDENCE.md).

## Route A staging and network boundary

1. Run `node --check portal/portal.js` and `node --test tests/portal-password-recovery.cjs tests/environment.cjs tests/staff-email-reconciliation.cjs` from the handoff worktree. Verify the built `portal/index.html` and `portal/password-reset.html` load `/runtime-config.js` before `/js/environment.js`. The fresh dry run recorded 41 tests passed and both page order checks passed.
2. **First HTTPS boundary:** anonymous GET `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/`. Secondary diagnostic GET `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health`. Record transport code and origin status. Both returned `curl_exit=56 origin_http=000 connect_http=403`.
3. After a compatible immutable candidate is pinned, use the Route B bound runtime and fixture checks and execute its ordered browser steps. Record the first missing precondition if they cannot be verified. The historical host is a diagnostic target only.

## Route B ordered browser replay

1. Read the corrected deploy's recorded immutable source, public `/runtime-config.js` and matching deploy origins before opening an Auth session. The required project is `ferlxtisjxdvkjkgkqiy` and expected callback is `/portal/password-reset.html` at the exact approved review origin. Read back that exact callback in preview Auth URL configuration and verify a capture-only email or private artifact path before making a request. Both the matching immutable candidate and callback/capture readback remain missing at this revision.
2. In the [approved preview Auth project](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users) verify one confirmed `rva-r9-7-passwordless@example.invalid` fixture whose confirmation is attributable to a magic link and whose password-presence readback is false. Confirm zero `rva-r9-7-passwordless-control@example.invalid` rows. The opening readback returned zero for both addresses.
3. In a fresh session at the corrected candidate's `/portal/` enter the exact fixture email and select **Forgot your password?**. Capture the browser request origin and status, generic acknowledgement, timestamp, and attributable preview recovery event count or redacted event reference.
4. Verify one matching private capture or artifact. Open the recovery link privately and confirm **Choose a New Password** on the exact preview callback. Set a synthetic password. Capture the update response status and read back password existence as a boolean. Open a fresh session and sign in with the exact fixture email and new synthetic password. Capture successful preview Auth sign-in tied to the same exact fixture identity.
5. In another fresh session submit the wrong-email control. Capture the same acknowledgement and verify zero new attributable recovery events, captured messages and Auth rows. Keep all passwords, links and Auth tokens private.

| Hosted step | Round 11 disposition |
| --- | --- |
| Compatible isolated deploy, callback and mail evidence | NOT REACHED |
| Confirmed initially passwordless synthetic fixture | Absent in preview Auth readback |
| Exact-email hosted recovery request and matching private capture | NOT REACHED |
| Callback and password update | NOT REACHED |
| Fresh password sign-in | NOT REACHED |
| Wrong-email negative control | NOT REACHED |

The local provider chain reproduced the R9-7 results on the corrected source. Hosted replay is a hosted proof run awaiting the allowlist step. The pack remains below the one-pass standard while the exact immutable candidate, fixture and private callback/capture inputs are missing. [R11-6 evidence and register](RVA_ROUND11_R11-6_EVIDENCE.md).
