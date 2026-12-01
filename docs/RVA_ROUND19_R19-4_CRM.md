# R19-4 Health Advocate CRM

**CARRIED.** Items (a)–(e) require signed-in hosted preview evidence. The portal and Auth opening probes stopped at the network proxy. The preview database connector provided a read-only catalog and fixture inventory. A new local regression test reproduced and verified a correction for stale counts and lost competition validation.

## Inherited record

The five CRM items are Justyn's direction from his November 30 call. His Basecamp input asks for the full contact record and follow-up history for advocates. The [R19-1 starting register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r19g-1-reconciliation/docs/operations/r19g-1-reconciliation-20261130.md) and the [R18-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/40c7362065d9485401ddb5299f2b447ab68e562b/docs/RVA_ROUND18_R18-4_CRM.md) map the drafts and carry all five hosted items. The November 29 Staff Referrals Breakdown and Leaderboard State task's full record remains a named gap held by the original staff referrals task owner.

| Surface | Relationship |
| --- | --- |
| People attribution and contact order, Referrals report and competition, CSV, static preview packaging, cache tests | **STACKS-UNVERIFIED** on R18-4 [#203](https://github.com/eaglevisiondigital/revitalizedacademy/pull/203) at `40c7362`, R17-4 [#199](https://github.com/eaglevisiondigital/revitalizedacademy/pull/199) at `0c40ebe`, R16-4 [#195](https://github.com/eaglevisiondigital/revitalizedacademy/pull/195) at `29ceaa7` and R15-4 [#188](https://github.com/eaglevisiondigital/revitalizedacademy/pull/188) at `3041e98`. The underlying implementation is from [#177](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177) and [#182](https://github.com/eaglevisiondigital/revitalizedacademy/pull/182). Hosted proof of the inherited implementation is open. |
| Office owned-contact details, follow-up history and wrapper copy | **STACKS-UNVERIFIED** on the #195 and #199 review overlays referenced by #203 and **INDEPENDENT** of #188 on this surface. The overlays target the recovery candidate [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163). The signed-in Office render and field inventory are open. |
| Preview assignment notification copy | **INDEPENDENT** of #188, #195, #199 and #203 for changes in this handoff. The copy-only plan from #182 awaits hosted, delivery-blocked acceptance. |

R15's focused **local** run `node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs` reported `13 pass / 0 fail / 0 skip`. Adding `tests/post-logout-module-guards.cjs` produced `17 pass / 1 fail / 0 skip`. Its inherited mismatch expected `portal.js?v=193` and `portal-staff-onboarding.js?v=145`. The R18 draft's observed versions were `nda-onboarding-20261015-crm` and `146`. R18-4 reports updating the assertions and its combined local result of `18 pass / 0 fail / 0 skip`. R18's hosted connector inventory found zero fixture markers, neither candidate report routine installed and the CRM acceptance record gap still open. No permission widening was reported there. [R15-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3041e9864e0c000b330168b19be45bc2a3474412/docs/RVA_ROUND15_R15-4_CRM.md) · [R18-4 report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/40c7362065d9485401ddb5299f2b447ab68e562b/docs/RVA_ROUND18_R18-4_CRM.md)

## Hosted preview opening evidence

The required surface for (a) and (b) is signed-in People on the hosted preview. Item (c) requires signed-in staff Referrals plus two separately authenticated fictional Office identities on the hosted preview. Item (d) requires the signed-in leaderboard on the hosted preview. Item (e) requires rendered Founder and staff portal, CSV and delivery-blocked notification evidence on the hosted preview. These checks bind to Supabase preview project `ferlxtisjxdvkjkgkqiy`.

```text
$ curl -sS --connect-timeout 8 --max-time 12 -o /dev/null -w 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-203--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
```

The `HTTP=000` result establishes that the gateway refused each CONNECT before the application responded. As [R18-4](https://github.com/eaglevisiondigital/revitalizedacademy/blob/40c7362065d9485401ddb5299f2b447ab68e562b/docs/RVA_ROUND18_R18-4_CRM.md) reported for the earlier portal origins and this Auth origin, the **allowlist gap** blocks signed-in hosted proof. Managed Environment Engineering owns verifying effective egress for the isolated portal and Auth origins. CRM Engineering owns the isolated staff account, two fictional advocates with distinct counts, tracked and Office intakes, organic lead, client, tied period, and fixture cleanup once the two paths are available. Existing records have unverified fictional provenance. No account, fixture or permission writes ran, and outbound delivery remained outside this handoff.

### Hosted preview database catalog

Read-only `supabase.execute_sql` against the exact preview project returned the following aggregate and catalog results. The query counted the existing Auth test-domain and profile synthetic-name markers, CRM contacts by record kind, assigned conversions by state, Office receipts by action and total membership, touch and Office-note rows. The catalog lookup used `to_regprocedure` for both draft RPC signatures and `pg_views` for the two legacy rankings.

```text
staff_advocate_attribution(uuid[]): false
staff_advocate_lead_page(date,date,timestamptz,uuid): false
fixture_auth_users=0 fixture_profiles=0
advocate_memberships_total=9 crm_contacts_total=16 assigned_conversions_total=2
office_intake_receipts_total=1 recorded_touch_rows=6 office_notes_total=2
legacy_rankings=["private.affiliate_activity_rankings","private.affiliate_earnings_rankings"]
```

The new source-level preview catalog read used `pg_get_functiondef` for `affiliate_friday_operation(text,jsonb,text)` and `staff_assign_existing_affiliate_contact(uuid,uuid)`. It tested the definition for the two action strings, an owned-lead table reference, and the old subject and body phrases.

```text
office_routines=["affiliate_friday_operation(text,jsonb,text)"]
office_actions_exist=true  (contacts.read and notes.list)
source_references_owned_leads=true
legacy_notice_subject_count=2 legacy_notice_office_phrase_count=2
```

This evidence establishes schema and presence of action branches. The signed-in portal, allowed profile fields and cross-advocate behavior still require fictional session evidence.

## Per-item disposition

| Item | Evidence and owner |
| --- | --- |
| (a) Original attribution | **Diagnosed-and-owned.** In the hosted preview catalog the candidate projection is absent. The local SQL candidate shares `private.advocate_lead_origins` between the People attribution and leaderboard. It joins the accepted touch, pinned form and original assigned conversion for tracked leads, and the server-side `contacts.create` receipt for Office intake. The local People rendering shows separate assignment and brought-in-by values before and after reassignment. CRM Engineering owns the hosted reproduction under the Source filter on the isolated pre-fix build, then the post-change list and record for tracked, Office, organic and reassigned cases. |
| (b) Contact profile | **Diagnosed-and-owned.** Local lead and client rendering places `contact-details-section` and `contact-notes-section` first, with the area in contact details. Coaching access, enrollment, payment requests, agreements and files are retained below. CRM Engineering owns signed-in lead and client preview render evidence. |
| (c) Per-advocate leads and history | **Diagnosed-and-owned.** The hosted catalog has the two Office action branches but lacks the staff lead report RPC. The draft separates staff role and contact scope and opens the same People drawer. The previously reviewed Office overlay reads the authorized contact payload and paginated Office follow-up notes. The Office payload's area and staff notes remain outside the reviewed field shape. R19 added zero row or field grants and relied on the existing own-lead gate. CRM Engineering owns distinct time-window counts for two fictional advocates, the staff full-profile open, the advocate own-contact read and history, and cross-advocate denial on the signed-in hosted portal. CRM Permissions owns mapping any additional fields or rows implicated by Justyn's input for David's confirmation before any expansion. |
| (d) Leaderboard | **Diagnosed-and-owned.** Hosted state is **partial**. Both legacy rankings views exist and the candidate lead report is absent. The draft uses original intake attribution, Today, This week, This month and custom dates, with a session-level named competition, date range and tracked metric. Local fictional scores `2, 2, 1` produced ranks `1, 1, 3`. R19 verified a local correction to stale counts and validation for overlapping requests. CRM Engineering owns the hosted range, tie and competition rendering. Justyn's 15% / 20% / 25% tier figures conflict with his 10% sales commission cap. The payout terms remain held for his consult with David. Candidate rates and configs were untouched. |
| (e) Naming | **Diagnosed-and-owned.** The draft renders the portal and CSV wording in the inventory below. The hosted catalog confirms two old notification subjects and two old body phrases. Office Notifications owns the candidate copy-only plan and a delivery-blocked check. CRM Engineering owns the hosted portal and CSV render. Office Release owns the wrapper render and Founder Restoration owns the remaining assets' rendered naming and export sweep. |

## Naming inventory

| Surface | Before and candidate wording |
| --- | --- |
| People list, Source filter, contact drawer, CSV import and export | `Affiliate Office` and `affiliate_office` render as `Health Advocate Office`. `affiliate` renders as `Health Advocate`. Import restores the existing stored keys. The local test output below confirms CSV presentation. |
| Referrals reporting and program management | `REFERRALS & AMBASSADORS` → `HEALTH ADVOCATE REFERRALS`. The candidate action is `Create Health Advocate referral program`. `Active Ambassadors` → `Active referral profiles`. |
| Recovered Office dashboard, links, follow-up history, footer, workspace label, denial and recent account copy | The #195 and #199 overlays carry `Your Health Advocate Dashboard`, `Health Advocate links`, `Follow-up history`, `Health Advocate Office` and `Health Advocate Office access is unavailable.` The existing internal route remains `/portal/?workspace=affiliate`. |
| Assignment email and in-app notice | `New affiliate lead assigned` → `New Health Advocate lead assigned`. `Affiliate Office` → `Health Advocate Office`. The reviewed copy plan is `supabase/preview-plans/r14g-4-assigned-lead-notification-copy.sql`. The hosted catalog counts show the plan still awaits preview application. |
| Other Founder assets | The remaining Founder archive and deployed rendering belong to Founder Restoration. The archive-backed inventory is open with that handoff. |

## Local evidence

The new targeted test ran first against the R18 CRM candidate with only the test applied. The prior report stayed populated during a new load. A pending period response replaced the validation from a blank competition name.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='Referrals clears stale counts' tests/staff-advocate-crm.cjs
Referrals report transition: {"initial":[3,3],"loading":[3,3],"rejected":[1,3,"2026-11-28 to 2026-11-28 · Central time"],"corrected":[1,3,"ReVitalize November"]}
tests 1 / pass 0 / fail 1 / skip 0
```

**Diagnosed-and-fixed locally.** `portal/portal-advocate-leads.js` now clears stale rows when a new load starts or validation fails. Every submitted competition reaches the same generation guard before validation, so an older response cannot replace the validation message. The portal loads the updated script with `portal-advocate-leads.js?v=2`.

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs
People before reassignment: [["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]] after: [["Other Staff","Synthetic Advocate A"]]
Profile: lead Austin, TX, US Synthetic Advocate A ["contact-details-section","contact-notes-section"]
Profile: client Hamilton, ON, CA Unassigned ["contact-details-section","contact-notes-section"]
Leaderboard ranks / score / today / yesterday / period: [["Synthetic Advocate A","1","2","1","1","2"],["Synthetic Advocate B","1","2","1","0","2"],["Synthetic Advocate C","3","1","1","0","1"]]
Competition result: [["Synthetic Advocate A","1","1","1","1","1"]]
Referrals report transition: {"initial":[3,3],"loading":[0,0],"rejected":[0,0,"Enter a competition name."],"corrected":[1,3,"ReVitalize November"]}
People CSV preview labels: ["Health Advocate Office","Health Advocate"] stored keys: ["affiliate_office","affiliate"]
CRM preview package: {"environment":"staging","projectRef":"ferlxtisjxdvkjkgkqiy","appOrigin":"https://crm-fixture--revitalizedacademy.netlify.app"} bound auth clients: 1 invalid bindings: 0
tests 19 / pass 19 / fail 0 / skip 0
```

The disposable PGlite 0.6.1 run loaded the existing `tests/backend/staff-advocate-crm.sql` fixture and `supabase/preview-plans/r13g-4-advocate-lead-report.sql`. It added one fictional Office receipt at the tracked fixture's timestamp. It called `staff_advocate_lead_page` with the time and ID of the first result, then counted the remaining rows. It called `staff_advocate_attribution` with the five fixture contacts and checked the staff scope after a local reassignment. A fixture advocate without staff permissions received both expected denials.

```text
$ node /workspace/work/r19g-4-tools/check-backend.mjs
staff time/ID cursor {"all":["Tied","Tracked","Office"],"afterTie":["Tracked","Office"]}
accepted source chain, organic/wrong-touch excluded [["11","Synthetic Advocate A"],["12","Synthetic Advocate B"],["15","Synthetic Advocate A"]]
scoped staff after reassignment [["Tied","Synthetic Advocate A"],["Tracked","Synthetic Advocate B"]]
advocate-only staff RPC clearance 42501 / 42501
local PostgreSQL fixture: 4 pass / 0 fail / 0 skip
```

Production remained untouched. The read-only project calls addressed preview, and the new code is for draft review.
