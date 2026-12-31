# Agreement signup and signature

## Failure and evidence

A resend updates the same agreement. The older journey link can remain active for 30 days while its delivery timestamp no longer matches the current agreement. The production v1 signup handler acknowledged a failed reservation with HTTP 200 and `ok:true`. The page displayed a confirmation prompt even though Auth generation and mail were skipped.

During the incident, three signup requests filtered on the same earlier delivery timestamp after a resend. Each passed the contact and delivery checks and received an empty agreement result. There was no Auth user for the recipient. Password sign-in subsequently failed before any claim or review. The Edge runtime and the browser use the same Supabase project. Password sign-in receives no agreement identifier.

## Flow

1. In `portal/portal-agreements.js`, `assignAgreement` and `sendAgreement` call `assign_enrollment_agreement` or `issue_client_agreement`. The trigger `private.queue_primary_client_agreement_email` in `supabase/migrations/20261007224150_production_client_lifecycle_v1.sql` queues the delivery. When a claim is needed, it appends the private enrollment fragment to `/member/onboarding/`.
2. In `supabase/functions/client-lifecycle-delivery/`, `handler.ts` validates the job in `createHandler`. The `send` dependency in `index.ts` renders the review link and sends through Resend.
3. `member/onboarding/index.html` loads `onboarding.js`. It removes private fragments immediately. The Create My Account listener sends invitations to `member-enrollment-signup`. The login listener uses `checkInvitation` before `signInWithPassword`. The primary recipient hint requires an active token, unique accepted delivery and current matching agreement, contact, membership and activation.
4. In `supabase/functions/member-enrollment-signup/`, `handler.ts:createHandler` hashes the token, `index.ts:reserve` calls `eligibility.ts:eligible`, and `generate` verifies the chosen password with Auth before `mail` sends the link built by `confirmation`. A superseded invitation cannot authorize a replacement agreement. Only an accepted primary confirmation reaches the sent state. Secondary responses remain neutral.
5. `openAccount` exchanges the confirmation with `verifyOtp`. In the new tab, `load` verifies the user, calls `claim_onboarding_enrollment` or `redeem_secondary_signer_invitation`, and reads `my_onboarding_context`. `presentAgreements` and `renderAgreement` open the pending document and submit the signer role and displayed hash to `sign_client_agreement_atomic`. A refreshed context determines access.
6. Forgot Your Password invokes `supabase/functions/member-password-reset/index.ts` and `handler.ts`. The `begin_member_recovery` RPC and `canRecover` require an eligible existing identity. The released-trial exception does not create missing accounts. Recovery and payment rules are unchanged.

## Verification boundary

The hosted TEST branch lacked the production signup function. Its delivery configuration names the production origin. A rollback-only synthetic fixture exercised the TEST queue and resend. A synthetic Resend sink received a local-origin review link. The deployed UI and handler were replayed locally with fixture responses and password sign-in against TEST. Both addresses produced “Invalid login credentials” after the skipped signup. Direct TEST Auth signup persisted both control identities with passwords and returned “Email not confirmed” on sign-in before verification.

Run `node --test tests/agreement-sign-flow.cjs tests/production-client-lifecycle.cjs tests/member-password-recovery.cjs` with Node 24. The new coverage uses simulated provider, Auth and RPC responses through signature. The backend suite exercises actual PostgreSQL permissions and claims. A fully hosted confirmation and signing walk remains outstanding.

The deployed signup function and OTP entry path were absent from main. Keep the Edge and browser changes together. The release builder preserves the locked account and payment logic. Before any separately authorized release, verify the packaged page on a nonproduction deployment with the matching Edge version and a controlled inbox. Do not use an older link after a resend.

## Hosted TEST acceptance on 2026-12-31

[Chrome walk and signature](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/52967331819/job/163994718156) passed at 985481dce3fbce5a45fb455f340f826120f51f89 on deploy 6b364eddb4d6c743168c8be6. The initial and resent links went to a Resend test sink. The isolated TEST confirmation mailbox accepted only the synthetic delivery and trusted only the designated CI run. The runner observed superseded and wrong-email refusals, then opened the confirmation, returned to review, signed out and signed back in with the signup password. It checked the exact synthetic text and agreement ID, submitted one signature, and observed Agreement Signed. A separate TEST database check confirmed the verified account, cleared claim and one accepted primary signature with the rendered hash at 12:53:01 UTC.

The one-run job and temporary mailbox were removed after the walk. The retained preview check uses an unavailable invitation and no private data. The production package keeps the locked login and payment behavior outside the invitation handlers.
