# Scheduled member email

## Route and scope

An agreement status change to `signed` runs `private.notify_client_agreement_status`. For a linked user it inserts the `agreement_signed` member notification titled “Agreement completed”. The existing `private.queue_notification_delivery` trigger checks program-update preferences, calculates the due time including quiet hours and queues the Resend email. See the functions in `supabase/baselines/2026-09-26/schema.sql`.

The original `notification-delivery` Edge entry point depended on an active, onboarded owner or administrator submitting `process`. The repository provided no recurring caller. A queued row may therefore remain at zero attempts indefinitely. The new schedule handles general member email. The staff processing action is limited to existing SMS behavior to prevent an email race or a manual release of historical mail. Provider status remains staff-only.

A private primary enrollment invitation uses the staff-triggered `client-lifecycle-delivery` Edge function called from `portal/portal-agreements.js`. Its job carries a `client_agreement_id`. A secondary signer job carries a `signer_invitation_id`. Both are excluded from general delivery. The primary invitation is generated at agreement send time by `20261007224150_production_client_lifecycle_v1.sql`. The private handler requires production bindings and a scoped staff caller. No general queue wake can issue or reissue one.

## Existing signed enrollments

The original primary signup route permits only a current sent or viewed agreement. A signed agreement cannot be reissued to create another signup invitation. The draft adds a separate **Send Account Invitation** action in Program & Next Steps for a signed, unclaimed enrollment. It leaves agreement preparation locked.

The owner or administrator confirms the displayed email. The `issue_signed_account_invitation` RPC rechecks finance permission, contact scope, the specific activation, membership, agreement, recipient and unclaimed access under lock. A 72-hour token is hashed in a private table. Only the restricted delivery job temporarily carries the raw link. Issuing again invalidates its predecessor and a one-minute cooldown prevents repeated clicks. The agreement, acceptance and ledger are untouched.

The portal passes the returned agreement ID to the existing `client-lifecycle-delivery` function. Its service-only claim checks the current invitation. The provider response is recorded through the existing finish RPC which redacts a successfully dispatched private body. The general scheduler cannot pick up either type of invitation.

For new signup, `member-enrollment-signup` checks a private account invitation only when no original journey link matches. The service verifies the token hash, provider receipt, active recipient and enrollment before requesting email confirmation. Confirmation still uses its direct Resend path. Existing verified members can sign in directly through the invitation. The enrollment claim RPC requires the verified Auth user, the same server-linked profile and contact, and a current, unconsumed link. It consumes the link once and calls the existing lifecycle refresh. Payment and other access gates remain in force. A conflicting account or contact requires identity review.

Release the migration `20261231171759_signed_enrollment_account_invitation.sql`, both updated Edge functions and the portal action together under the applicable release approval. The private worker still requires production bindings. Hosted TEST uses an isolated synthetic mailbox instead of overriding that restriction.

## Operator controls for a future authorized rollout

Migration `20261231170207_scheduled_notification_delivery.sql` creates the scheduler functions and a disabled settings record. It installs no timer, changes no existing jobs and sends no mail. Deployment and enablement are separate decisions.

1. Check the target project and its existing `pg_cron` and `pg_net` extensions. The DBA running the timer must have access to the private tables and scheduler functions. Keep the existing Edge gateway setting for `notification-delivery`. The function verifies staff authorization or consumes the short-lived database ticket through service-only RPCs.
2. Release the migration and matching Edge code under the applicable release approval. Check `RVA_ENVIRONMENT`, `SUPABASE_URL`, `RVA_APP_ORIGIN`, the service credential, `RESEND_API_KEY` and `REVITALIZED_EMAIL_FROM`. Staging also requires synthetic payment mode and an explicit synthetic email allowlist. Keep `RVA_NOTIFICATION_SCHEDULE_ENABLED` unset or false until the target and provider are verified.
3. Under explicit approval, the DBA calls `private.install_notification_schedule()` once. It registers `rva-notification-delivery` every minute. An existing job of that name causes an error. Verify the intended project and cron owner before enabling.
4. Enable the Edge flag with the exact string `true`. For the singleton in `private.notification_dispatch_settings`, set the target project's 20-letter `project_ref`, an approved future UTC `cutover` and `enabled=true` together. Backdating is rejected. Both the notification and its delivery job must have been created at or after the cutoff. Historical mail requires a separate explicit decision from DT.
5. Monitor `cron.job_run_details`, HTTP response status and fresh job counts by status, without logging tickets, addresses or bodies. A successful cron invocation alone says nothing about provider acceptance. A nonempty provider ID records acceptance. Inbox delivery requires separate provider evidence.

Set the database switch to false to stop new claims and invalidate outstanding tickets. Disable the Edge flag too. Already claimed requests may finish. Resuming requires a fresh cutover. Review unresolved earlier attempts separately. Never reset attempt counts or move old jobs into the new window.

## Processing safeguards

The timer serializes wake creation and posts a single-use ticket via `pg_net` after commit. It contains no provider key, user identity, recipient or message. A ticket expires after 50 seconds. The Edge handler rejects browser-originated scheduled requests and caller-supplied extra fields. Only a valid ticket allows the service to lock up to five eligible rows using `SKIP LOCKED`. A general email must still match the user's verified address and be due. Each attempt has a unique lease. Stale acknowledgments and replayed tickets cannot complete it.

Ambiguous provider responses retain the lease for retry after two minutes. Retries keep the original delivery job ID as the Resend idempotency key suffix. After three attempts or 23 hours the scheduler flags unresolved outcomes for review. A permanent provider rejection records failure. A missing or malformed acceptance never records success.

## Verification

Run the focused local checks with Node 24 and a disposable local Postgres instance containing the standard Supabase roles.

```sh
node --test tests/notification-dispatch.test.mjs tests/signed-account-invitation.test.mjs
node scripts/backend/notification-sql-test.cjs | psql -Xq -v ON_ERROR_STOP=1
```

The worker test runs the real Edge mail logic against a loopback HTTP capture. The SQL test exercises the eligibility rules, privilege grants, expiry, single-use tickets, lease rotation and completion inside a rolled-back transaction. Neither uses an external provider.

For an approved simulation on TEST project `ferlxtisjxdvkjkgkqiy` only, the following commands print SQL for separate execution in the selected TEST database. They make no connection themselves.

```sh
node scripts/backend/notification-proof.cjs setup
node scripts/backend/notification-proof.cjs verify
node scripts/backend/notification-proof.cjs cleanup
```

Setup creates isolated fixture schemas and a namespaced minute timer. It copies the repository agreement, preference and queue triggers and the migration's scheduler and claim logic. The only transport is a database mailbox constrained to the exact synthetic recipient, subject and body. No existing application tables, Auth accounts, provider credentials or Edge deployments participate. A synthetic agreement transition queues one event. Wait for a scheduled minute boundary before verification. Confirm a successful cron end time, one message, one attempt, a matching receipt and zero open tickets or leases. Repeat verification after another tick to check for duplicates. Run cleanup even after a failed check and confirm both the timer and schemas are absent.

This simulation tests automatic scheduling through a simulated mailbox. The separate loopback test exercises Edge request construction and acceptance handling. Neither proves hosted Edge connectivity or Resend delivery.

For the separate signed-account simulation, use one TEST rollback transaction containing the account-invitation migration, `supabase/tests/intensive/fixtures.sql` and `supabase/tests/intensive/signed-invitation.sql` with the synthetic Foundations fixture prerequisites. The test reconstructs an unclaimed state on its own synthetic signed enrollment, claims through the private delivery RPC, captures one email in a constrained temporary mailbox and supplies that receipt through the normal finish RPC. It verifies body redaction, denied wrong and unverified identities, a single successful verified claim, unchanged agreement and acceptance snapshots and the unpaid access gate. The test returns no link, address or token. Roll back the entire transaction.
