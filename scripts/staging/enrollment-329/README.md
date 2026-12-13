# PR 329 hosted enrollment checks

The branch and its two synthetic checkout refs use the existing guarded staging build on the [Netlify Deploy Preview](https://deploy-preview-329--revitalizedacademy.netlify.app). Only this context adds the four MK4 assets from commit `b085581e7aebed1c64e052dde7199f965af19c7e` and installs the TEST transport before publishing the runtime configuration. The staff, member and agreement scripts are unchanged. The production builder and public allowlist are unchanged.

## Data boundaries

The isolated application schemas on the non-default Supabase TEST branch are `rva329p`, `rva329p_private`, `rva329p_auth` and `rva329p_storage`. They use the resulting database definitions from the local migration run through #327 and #329, including both MK4 migrations. Only migration reference data and synthetic fixtures were loaded. Unrelated recovery, cache cleanup and health deletion functions were omitted. The transfer used additive DDL on new objects. Never replay this setup as a production migration.

The shared TEST Auth service authenticates the three new verified test logins. Its usual trigger creates default TEST contacts and profiles. Only the isolated copy holds their enrollment roles, contracts, schedules, audit trail and activation state. The API uses new `rva329_` invoker functions and read-only views. Access requires a matching verified test principal, row policies and normal staff or member authorization. There are no mail, production payment or live provider calls. The intake test opens the editable profile and leaves its answers blank.

## Acceptance

Netlify runs the post-deploy check only when the branch has the temporary, build-only `RVA329_ACCEPTANCE` fixture secret. The check validates the site, PR, deployment context, commit receipt and TEST origin. It runs Chromium against the published URL and uses the actual login forms. The browser accepts only the approved preview, TEST application calls and static dependencies. Each case records assertions, requests without headers or bodies, and selected screenshots of synthetic records. A short-lived write-only endpoint accepts those reports for private review. It cannot read records, submit a signature or apply a payment.

Full account access requires the normal eligibility checks, required agreement signatures and payment satisfaction. External receipts satisfy the payment check when the deposit threshold is met. Signing earlier leaves access pending. A later receipt reaching the threshold activates an otherwise eligible signed enrollment and releases its saved remainder schedule. Meeting the threshold first leaves the agreement pending. An installment schedule never creates a processor charge in this flow.

The CI check is specific to these fixtures. It does not replace the independent review or authorize a production release.
