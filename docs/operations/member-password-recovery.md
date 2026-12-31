# Member password recovery for DT

## What to do now

The December 11 UTC failures ran on `member-password-reset` v9. The contact, eligible access and Auth lookups succeeded. The handler returned a generic success without calling Auth link generation. The confirmed-email gate on the original main branch rejects released trials that have a confirmation on file but have never finished verification. Those clients got signup confirmations, not password resets.

The production function inspected on December 15 was **v10**, updated December 11 at 12:00 UTC. Its two recovery files match `dcad165` in #321. It already allows this limited case. No later matching attempts were visible for the two reported clients. The production roster had 18 released, unconfirmed accounts meeting the old exclusion. This is exposure to the old gate, not 18 recorded complaints. **No data backfill is needed.** Do not pre-confirm emails, edit identities, waive additional requirements, activate memberships or create passwords for clients.

1. In the owner session open [ReVitalized Academy](https://supabase.com/dashboard/project/voalfpxiyznnqfcqcymd). Confirm the project ref is exactly `voalfpxiyznnqfcqcymd`. In **Edge Functions → member-password-reset**, check the deployed version. For the immediate procedure verify v10 and the released-trial exception in `canRecover`, or verify the reviewed replacement is live. Stop if the ref or deployed logic differs unexpectedly.
2. Start with the first reported person, then the second. Use the private roster in the task thread. Run the read-only query below in **SQL Editor → New query**. Compare the contact and Auth email exactly with the address the client independently confirms. Expect one row per person, both counts equal to 1, an eligible access state, a matched profile, no hold or ban and a prior confirmation. Check **Resend → Suppressions** for that address. If the identity is ambiguous, blocked, has a different address or is no longer in the expected state, investigate before sending. Do not bypass a suppression.
3. **On v10 today**, open [Member Access](https://revitalizedacademy.com/member/) in a separate signed-out window. Select **Forgot Your Password?**, enter the verified account email, and click **Email My Reset Link** once. The member can do this themselves. Do not use staff login recovery. The generic confirmation only acknowledges receipt of the request.
4. **Once the PR is released**, the alternative for staff is [Portal](https://revitalizedacademy.com/portal/) → **People → Directory**. Search for the verified address, open the correct contact and click **Send password reset** once. The action is restricted to active, onboarded or waived staff with `crm.view`, `crm.manage` and access to this person. Read the result below the actions. The server selects the destination and checks the linked Auth identity on each attempt. After a failure, reopen the record before retrying. Use only one route per attempt.
5. Record the request time in UTC. In **Resend → Emails**, filter by the exact recipient and look for **Reset your ReVitalized Academy member password** after that time. Verify **Delivered**, then confirm receipt with the client. A signup confirmation, an HTTP 200 or sender acceptance alone is insufficient. Never copy a link or credential into a ticket or open a client’s link yourself.
6. Have the client open the **newest** message, choose **Change My Password**, verify the host and path are `https://revitalizedacademy.com/member/password-reset.html`, select **Continue** on the updated reset page, enter and confirm a new password of at least 10 characters, then choose **Save New Password**. After the success message, have the client sign in at **Member Access → Sign In** with the new password. Do not ask for the password. Pending agreements or onboarding may still appear.
7. In **Authentication → Users**, look up that address again. Verify email confirmation and a new last sign-in after the request. Ask the client to confirm a fresh password sign-in after closing the recovery window. The OTP exchange can itself update the sign-in timestamp. Record success only when the fresh password sign-in is confirmed. Repeat for the second client. For the other accounts, recheck the roster and use the same procedure individually when recovery is needed. Avoid a blanket resend that could invalidate links already in use.

### Refresh the affected roster

Run this SELECT only inside the owner session. Keep the result private. Successful clients leave this list when confirmed. A missing row requires checking the current account state, and does not prove success.

```sql
select c.first_name, c.last_name, c.email, u.email as auth_email,
       c.email = u.email as exact_email, a.status,
       u.confirmation_sent_at, u.recovery_sent_at, u.last_sign_in_at,
       (select count(*) from public.contacts d
         where lower(trim(d.email)) = lower(trim(c.email))) as contacts,
       (select count(*) from auth.users d
         where lower(trim(d.email)) = lower(trim(c.email))) as identities,
       exists (select from public.profiles p
                where p.contact_id = c.id and p.user_id = u.id) as profile_matches,
       count(*) over () as remaining
from public.contacts c
join public.client_access a on a.contact_id = c.id
join auth.users u on u.id = a.user_id
where a.status in ('ready','invited','onboarding','active','payment_suspended')
  and u.email_confirmed_at is null and u.confirmation_sent_at is not null
  and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  and u.raw_app_meta_data->'rva_trial_reserved' = 'false'::jsonb
  and u.raw_app_meta_data->'rva_trial_confirm_before_invite' = 'false'::jsonb
  and jsonb_typeof(u.raw_app_meta_data->'rva_trial_reservation_id') = 'string'
  and trim(u.raw_app_meta_data->>'rva_trial_reservation_id') <> ''
order by c.last_name, c.first_name;
```

### Reading the directory warning

The 24-hour total counts requests, including retries and pending attempts older than two minutes. “Unmatched” counts only `no_match`. The submitted address matched zero contact emails after case and space normalization. Ask the member to check the address used at enrollment. The journal does not store the unmatched address. The warning cannot identify who requested a reset or tell whether an accepted message arrived or a password was changed.

### If a request fails

- Wait at least 60 seconds between requests. Both routes share six attempts per address and 100 total in an hour. After repeated attempts, wait for the hour window to clear. A fresh token may invalidate a previous link.
- On v10 check **Edge Functions → member-password-reset → Invocations**, Auth logs and Resend for the UTC time. On the new release reopen the contact for the last outcome. The owner/admin People view also counts failures and unmatched requests over 24 hours. Invalid and limited public attempts are counted without identifying the address. The in-app journal starts with this release.
- For identity or eligibility errors, recheck the link, contact scope, access state, Auth confirmation and reservation flags. For a link-generation failure, check Auth availability. For a sender failure, stale pending result or missing audit completion, check Resend before retrying. If accepted but undelivered, inspect delivery events, bounce and suppression, and ask the client to check spam. Escalate unresolved issues with the UTC time and sanitized outcome.
- After release, the owner can inspect the last day of requests with the query below. A null actor denotes self-service. A pending entry older than two minutes has an unknown outcome. Provider delivery and password completion are verified separately.

```sql
select r.requested_at, r.actor_id, r.contact_id, r.outcome, r.requests
from private.member_recovery_attempts r
where r.requested_at >= now() - interval '24 hours'
order by r.requested_at desc;
```

## Release and rollback for the authorized operator

This PR has no production execution step. The owner procedure above works on the observed v10. For a separately authorized release, reconcile the actual migration history first. Apply only [the reviewed forward migration](../../supabase/migrations/20261216005000_member_recovery_audit.sql), then release the `member-password-reset` Edge bundle with its shared environment helper. Keep the public gateway setting and strict production origin. Auth verifies staff tokens inside the function. Finally ship the reviewed portal overlay with its versioned module and refresh the help entry. Confirm one module is loaded and the scoped status and summary RPCs work. Never publish the repository root.

If the replacement fails, remove the new portal entry first and restore the previously verified v10 Edge bundle. Leave the additive journal and its permissions intact to retain audit evidence. Do not restore the old confirmed-only handler or roll back client account changes.

## Reproduce the proof

Run the project regression commands and `npm run test:client-lifecycle`. In the isolated test environment with Node 24, Playwright, a disposable loopback PostgreSQL 17 cluster and the approved preview keys available, use this command.

```sh
PGOPTIONS='-c timezone=UTC' RVA_RECOVERY_PREVIEW_PROOF=1 npm run test:backend
```

The opt-in [Chromium proof](../../tests/backend/member-recovery-browser.cjs) requires `RVA_PR277_PREVIEW_SERVICE_ROLE_KEY` bound to the fixed preview ref and `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. It never loads production pages over the network. It creates synthetic Auth users, exercises the actual recovery handler with local SQL and preview Auth, captures the Resend request in memory, loads the repository reset page and checks password sign-in and replay denial. Portal session scaffolding and enrollment contents are fixtures. The test deletes its preview Auth users and rolls back local data. It does not establish real-world email delivery.
