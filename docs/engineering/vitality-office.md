# Vitality Roadmap to Advocate Office

## What changed

The browser on main went straight to the Edge function. The locked site already included a referral route and a verified Edge wrapper outside that checkout. The checked-in client and reviewed release list now keep that route. Only the same-origin start proxy can read the HttpOnly cookie. The Edge function verifies the signature, time, action and request body. It supplies the verified hash separately as `p_touch_hash`. Submitted answers and self-reported referral details cannot authorize Office access.

The deployed database froze the first pin at start and converted it on verified completion. A new CRM lead is now visible at the first accepted start when a current referral is present. Eligibility for early visibility requires a successful contact insert **and** a new draft in that transaction. Email verification is a separate later step. Existing contacts still require verified completion. Office visibility never gives an advocate assessment answers, credentials or staff CRM assignment.

## December 31 candidate reconciliation

The dispatcher summary described a new contact and draft, a pin, an assigned conversion and an Office owner in the intake transaction. The archived worktree was unavailable for a byte comparison. This migration implements that sequence using the deployed definitions. It replaces no Office tables, imports no click history and requires no staff assignment function.

| Candidate assumption | Verified database contract |
|---|---|
| Touch hash | `private.affiliate_touches.token_hash`. The pin stores the resolved `touch_id`. |
| Draft ID on the referral | `source_record_id` is the new draft UUID on both the pin and the conversion. The source surface is `vitality-roadmap`. |
| Issuer | The issued touch's `affiliate_user_id` and `referral_profile_id` must match the current membership. Existing approval, policy, profile, training, account and expiry checks apply. |
| Conversion | The pin, contact, surface and source identify the receipt. A new assignment uses state `assigned`. The Office row links its `first_conversion_id` to the receipt. |
| Assignment | The owner key is the advocate's user ID. The existing Office list selects its owned CRM contacts. The CRM staff assignee and sales rep are separate. |
| Duplicate starts | The original intake serializes the normalized email. The first pin is frozen even if empty. The same owner lock and unique keys protect conversion. A failed insert rolls back the entire start. |

## Release checks for DT

1. Confirm TEST has the same Office and Vitality schema. Check the migration ledger for version `20261231105839`. This environment-specific migration is outside the baseline migration runner. Its five function body checks stop on drift. Compare definitions before proceeding if any check fails. Save the three existing command definitions for rollback.
2. Apply `supabase/environment-migrations/advocate-office/20261231105839_vitality_verified_referral.sql` as one migration in the approved environment. Never install the disposable database fixture. No historical repair is included.
3. Verify the existing referral proxy and the Edge function use the same configured signing secret and have `RVA_AFFILIATE_REFERRALS_ENABLED=true`. Keep the public referral flag enabled. Deploy the reviewed `vitality-resume` Edge and the site package containing the checked-in resume client. A proxy start with a touch must fail visibly if the Edge flag is off. Do not publish a production package to TEST. The dedicated preview requires its own origin, deployment ID, preview settings and synthetic providers.
4. Verify a fresh synthetic link on TEST, the first start, the owner's My contacts list, a different advocate's empty view, then completion with one receipt. The authenticated Office list is the attribution check. Do not infer ownership from Sales Rep or Assigned.
5. If a rollback is required, restore the three saved functions, the previous Edge version and the matching site package under release control. Leave historical pins, receipts, owners and contacts intact. Do not reroute a failed referred start to direct intake.

## Local proof

Run `npm test`, `npm run test:backend` on disposable PostgreSQL, and `npm run test:office-recovery`. With local Playwright and Chromium, run `node --test tests/vitality-referral-browser.cjs`. The optional pinned-asset comparison takes a local snapshot directory in `RVA_VITALITY_SNAPSHOT`.

The PostgreSQL walk in `tests/backend/vitality-office.test.cjs` executes an issued link, the proxy, the Edge handler, the intake commands, the Office RPC and the Office UI, then completes the assessment. HTTP and email providers and the sign-in provider are simulated locally. The local Office table contracts and function bodies come from catalog reads. Identity, active policy, signed NDA, membership and contact data are synthetic. Only the unrelated staff onboarding callback is disabled during synthetic NDA seeding and restored before testing. No delivery or remote write is needed.
