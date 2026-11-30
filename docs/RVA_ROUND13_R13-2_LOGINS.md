# Round 13 Advocate Office login evidence

**Partial. Production release gated. Notification items 1 and 3 NOT PROVEN.**

The release candidate is [draft PR #163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) at GitHub head `ae1da9798c26b0ba9af1c711eb638042ae881009`. R13-2 adds this evidence and the release procedure to that lineage. The starting register documents the inherited checks and the local-session records still missing. [R13-1 reconciliation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/47488e3927b77c3d4c3a4c5624f749a2d4f111d3/docs/RVA_ROUND13_R13-1_RECONCILIATION.md)

## Release gates

| Gate | Evidence and disposition |
| --- | --- |
| Complete frontend and server package | **Diagnosed and owned.** The pinned static receipt says `candidate_files=487, unchanged_files=486, changes=1, added_files=[], removed_files=[]`. The amended `portal/portal-staff-onboarding.js` hash matches `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`. The R12 DT receipt says `function_digests_matching=15, schedules=3`. Netlify `get_deploy` independently returned `context=production, state=ready, locked=true, has_source_zip=false` and the live inventory of 15 functions and 3 schedules. The retained archive and server bundles are in private release custody. Release engineering and the release custodian own staging those bytes together and running the release inventory comparison below. |
| Two hosted NDA screen checks | **Diagnosed and owned.** Preview SQL returned `table_select=false, staff_rls=true, staff_rpc_allowed=true, staff_rpc_security_definer=false, nda_view_select=true, effective_select_columns={}`. The staff lookup is an invoker RPC and lacks the underlying read. The prior approval applies to the local session's temporary five-column preview procedure. That session, via David, owns returning the grant and revocation receipt and the two hosted screen observations. The current ACL confirms zero effective columns. It does not establish whether a grant was previously applied and removed. |
| Hosted three-pattern Office session | **PASS on the inherited isolated preview.** R13-1 pinned `dt-signed-in.json` on #163 and Netlify `get_deploy` returned `6b0d7f3eac2b1998e8274e29, state=ready, context=deploy-preview, branch=r12g2-recovery, published_at=null`. The Chromium receipt records `eligible auth=200, session=200, exact_subject_envelope=true, office_visible=true`; `unsigned auth=200, session=403, office_visible=false`; `signed_role_pending auth=200, session=403, office_visible=false`; `active_test_sessions=0`. Both negative rows record `nda_screen_verified=false`. |
| Direct preview access | **Diagnosed and owned.** The probes below reproduced the allowlist gap. The managed environment owner owns confirming enforced egress for the exact hosts. Preview SQL metadata was reachable through the connector. The separate preview project metadata lookup returned `NotFoundException: Project not found`. |

[Static parity receipt](deployment-evidence/2026-11-30-office-recovery/static-parity.json) · [Function custody receipt](deployment-evidence/2026-11-30-office-recovery/dt-continuation.json) · [Hosted Chromium receipt](deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json)

```text
$ curl -sS --max-time 15 -o /dev/null -w 'url=%{url_effective} http=%{http_code} connect=%{http_connect}\n' "$url"
curl: (56) CONNECT tunnel failed, response 403
url=https://r12g2-recovery--revitalizedacademy.netlify.app/portal/?workspace=affiliate http=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
url=https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/portal/ http=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
url=https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health http=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
url=https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ http=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
url=https://revitalizedacademy.com/api/affiliate-office/session http=000 connect=403
curl: (56) CONNECT tunnel failed, response 403
url=https://revitalizedacademy.com/portal/portal-staff-onboarding.js http=000 connect=403
```

## Release preparation for exception 3a

The candidate side is pinned to `ae1da9798c26b0ba9af1c711eb638042ae881009`. The published pointer and recovery reference both read `6b08f18e7db6bef5873e5d1e`. The release stays gated until the prior private artifact bytes and the hosted NDA receipts are available to the release engineer.

1. Recover the exact locked static archive in private release custody. Use a fresh extraction and output directory. The checked-in prepare step creates a static candidate and an explicit one-file delta receipt. Run the archive-backed Office tests against the same extraction before creating a release package.

   ```bash
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   node scripts/prepare-office-static.cjs --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```

2. Pair the candidate static payload with all 15 retained, exact function bundles and the existing function route and schedule configuration. Compare every function digest in the prepublication inventory to Netlify's locked deploy inventory. Match the three schedule name and cron pairs, effective headers and redirects, runtime contexts, and the frontend manifest. The current scheduler read returned `payment-worker=* * * * *`, `health-hope-live-worker=* * * * *`, and `health-hope-live-retention=* * * * *`. The inherited isolated Office preview contains one function and zero schedules and is unsuitable as the release payload.

3. Under the approved local preview procedure, record that the unsigned NDA opens the correct review UI while Office access is denied, and that the signed NDA with a pending role shows a signed NDA and the separate workspace check while Office access is denied. Also record the eligible case with the accurate copy applicable to its state and the subject-bound Office session. Capture grant revocation and zero live fixture sessions at the end. If the candidate tested in the prior Chromium run differs, repeat the three hosted synthetic cases against the actual assembled candidate in an isolated preview context.

4. After the prior steps pass, the release operator uses the original verified complete-package upload path to prepare an unpublished deploy for the production site and re-reads its whole inventory. Publish only that reviewed complete deploy under exception 3a. Re-read the new current pointer, lock state, function digests, schedules, routing, and read-only role behavior. Record a real account holder's normal Office session and UI against that exact deploy. A release failure before publication leaves the original pointer current. For a postpublication regression, retain the verified original 487-file payload and all 15 original bundles as the recovery package, and use the same complete-package release mechanism to publish those verified bytes and compare the result to `6b08f18e7db6bef5873e5d1e`. Release engineering owns the original upload receipt and exact transport details in private custody. [Pinned baseline](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

This round's release step did not run. Netlify project readback reports `currentDeploy.id=6b08f18e7db6bef5873e5d1e, state=ready`. The prior archive documents the existing production script text, “Access remains restricted until Justyn approves your role and permissions.” The candidate replaces that wording with “Workspace access is checked separately.” The unchanged production pointer still carries the inherited wording defect. The current direct script probe stopped at the proxy and could not independently fetch the live text. [Recovered candidate and wording delta](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163)

## Read-only production verification and login paths

The production Supabase connector ran `BEGIN READ ONLY` and `ROLLBACK` around scoped joins of `auth.users`, `private.affiliate_memberships`, `public.referral_profiles`, and the linked NDA acceptance where needed. The current platform source shows that `affiliate_friday_operation` checks the caller's confirmed live session and existing membership and template authority. SQL evaluated the read-only membership, policy and referral authority predicates for the scoped rows. The redacted results were `10/10 exists; 10/10 confirmed; 9/9 active memberships; 9/9 current authority=true; 9/9 policy template=true; 9/9 referral authority=true; 2/2 active Owner staff rows with co-founder NDA exemption; migration_matches=1`. Individual account evidence is held in the private handoff report.

Netlify `get_counts` on branch `main`, method `GET`, URL `https://revitalizedacademy.com/api/affiliate-office/session`, November 30 00:00–12:25 CST, returned `200=50, 403=6, 499=1`. The response has no account correlation or UI evidence. All nine account-holder Office render receipts remain open. Release engineering owns collecting evidence from authorized ordinary sessions, including deploy, time, subject-bound response outcome and dashboard rendering. A previously affected advocate's ordinary sign-in on the corrected production build can close notification item 1. No outreach occurred. [Round 12 login evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/164)

## Password recovery

The R9-7 provider replay used local GoTrue and Mailpit. It recorded an exact-address recovery event and one captured message, a recovery HTTP 303, a password update HTTP 200 and a fresh password sign-in HTTP 200. The wrong-address control returned the generic acknowledgement with zero recovery events and zero captured messages. The fresh Round 13 execution of the pinned #153 local mock suite returned `tests 4, pass 4, fail 0, skipped 0`, including `request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1`. [R9-7 provider evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) · [Pinned #153 source](https://github.com/eaglevisiondigital/revitalizedacademy/pull/153)

A focused local pass through the current #163 click handler with two reserved synthetic inputs returned `Exact input normalized=true, mock capture count=1`, `Wrong input preserved=true, mock capture delta=0, shared acknowledgement=true`, and `Git source: login Auth=production, reset callback=production, reset Auth=production, network requests=0`. Both the current login and reset files matched the locked static manifest. The isolated Office preview excludes the reset page. The preview recovery owner needs the corrected #153-style runtime binding and dedicated reset page on an immutable preview, a confirmed synthetic passwordless account, the preview callback and a verified capture-only mail route. The hosted exact and wrong-address flow against that candidate remains **diagnosed and owned**. No recovery request used a real address in this round.

The #164 historical production record reports a November 29 accepted recovery request, recovery-classified HTTP 303, successful account updates and a password credential present. The fresh read confirms `confirmed=true, password_present=true, recovery_sent_marker_present=false, membership=no membership, current_authority=false`. The historical delivery receipt remains a **named record gap** with the mail provider. The separate unsigned NDA remains with the account holder. [Round 12 recovery evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/164)

## Local checks

`npm run test:locked-static` returned `Ran 15 tests` and `OK`. The non-archive six-suite Office and one-suite preview-builder run returned `tests 50, pass 49, fail 0, skipped 1`. The skipped test needs the locked static input. A separate attempt including `tests/recovered-staff-onboarding.cjs` returned `tests 48, pass 47, fail 1, skipped 0` with `Recover the locked deploy first, or set RVA_RECOVERED_STATIC_DIR to its extracted static directory.` This is the same private archive custody item in the release gates. The release custodian and release engineer own furnishing that input and running the full archive-backed suite once.

Notification item 1 is **NOT PROVEN**. Notification item 3 is **NOT PROVEN**. The record supports nine current eligibility checks and historical recovery activity. Current account-holder Office rendering, the external delivery receipt and the hosted recovery acceptance remain open.
